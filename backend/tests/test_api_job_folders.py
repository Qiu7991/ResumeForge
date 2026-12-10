# SPDX-License-Identifier: Apache-2.0
import sqlite3
from contextlib import closing

from app.dataset_registry import dataset_database_file
from app.models.job import Job
from app.services.data_backup import create_backup_archive
from app.services.datasets import import_dataset
from app.services.mcp_server.inputs import JobDetail, SearchJobs
from app.services.mcp_server.tools_jobs import get_job_detail, search_jobs


def _folder(client, name):
    response = client.post("/api/job-folders", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()["items"][-1]


def _job(client, title, **fields):
    response = client.post("/api/jobs", json={"title": title, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def test_create_rename_reorder_and_reject_invalid_names_or_orders(client):
    assert client.get("/api/job-folders").json() == {
        "all_count": 0,
        "uncategorized_count": 0,
        "items": [],
    }
    first = _folder(client, "  First folder \t")
    second = _folder(client, "Second folder")
    assert (first["name"], first["job_count"]) == ("First folder", 0)
    assert second["sort_order"] == first["sort_order"] + 1
    assert first["created_at"] and first["updated_at"]
    first_url = f"/api/job-folders/{first['id']}"
    for name in ("", " \n", "x" * 65):
        assert client.post("/api/job-folders", json={"name": name}).status_code == 422
        assert client.patch(first_url, json={"name": name}).status_code == 422
    assert client.post("/api/job-folders", json={"name": "First folder"}).status_code == 409
    assert client.patch(first_url, json={"name": "  Second folder "}).status_code == 409
    assert client.patch("/api/job-folders/1000", json={"name": "Missing"}).status_code == 404
    renamed = client.patch(first_url, json={"name": " New name "}).json()["items"][0]
    assert renamed["name"] == "New name"
    for folder_ids in ([first["id"]], [first["id"], first["id"]], [first["id"], 1000]):
        assert (
            client.put("/api/job-folders/reorder", json={"folder_ids": folder_ids}).status_code
            == 422
        )
    ordered = [second["id"], first["id"]]
    assert client.put("/api/job-folders/reorder", json={"folder_ids": ordered}).status_code == 200
    items = client.get("/api/job-folders").json()["items"]
    assert [(x["id"], x["sort_order"]) for x in items] == list(zip(ordered, [1, 2], strict=True))


def test_live_counts_and_delete_detach_trashed_jobs_before_restore(client, db_session):
    folder_id = _folder(client, "Folder")["id"]
    live = _job(client, "Live", folder_id=folder_id)["id"]
    trashed = _job(client, "Trashed", folder_id=folder_id)["id"]
    _job(client, "Uncategorized")
    assert client.delete(f"/api/jobs/{trashed}").status_code == 204
    counters = client.get("/api/job-folders").json()
    assert (
        counters["all_count"],
        counters["uncategorized_count"],
        counters["items"][0]["job_count"],
    ) == (2, 1, 1)
    assert client.delete(f"/api/job-folders/{folder_id}").json() == {
        "all_count": 2,
        "uncategorized_count": 2,
        "items": [],
    }
    assert client.delete(f"/api/job-folders/{folder_id}").status_code == 404
    row = db_session.get(Job, trashed)
    assert row is not None and row.deleted_at is not None and row.folder_id is None
    assert client.get(f"/api/jobs/{live}").json()["folder_id"] is None
    assert client.post(f"/api/trash/job/{trashed}/restore").status_code == 204
    assert client.get(f"/api/jobs/{trashed}").json()["folder_id"] is None


def test_folder_filter_is_shared_by_list_ids_and_deep_link(client):
    folder = _folder(client, "Target")
    elsewhere = _folder(client, "Elsewhere")
    first = _job(client, "A match", folder_id=folder["id"])
    second = _job(client, "B match", folder_id=folder["id"])
    unfiled = _job(client, "A unfiled")
    other = _job(client, "A other", folder_id=elsewhere["id"])
    trashed = _job(client, "A trashed", folder_id=folder["id"])
    assert client.delete(f"/api/jobs/{trashed['id']}").status_code == 204
    assert (first["folder_id"], first["folder_name"]) == (folder["id"], "Target")
    params = {"folder_id": folder["id"], "sort": "title_asc", "page_size": 1}
    page = client.get("/api/jobs", params={**params, "page": 2}).json()
    assert page["total"] == 2
    assert [(item["id"], item["folder_name"]) for item in page["items"]] == [
        (second["id"], "Target")
    ]
    assert client.get(
        "/api/jobs/ids", params={"folder_id": folder["id"], "sort": "title_asc"}
    ).json() == [first["id"], second["id"]]
    assert client.get(f"/api/jobs/{second['id']}/position", params=params).json() == {
        "position": 2,
        "page": 2,
        "total": 2,
    }
    assert client.get(f"/api/jobs/{other['id']}/position", params=params).json() is None
    assert client.get("/api/jobs/ids", params={"folder_id": 0}).json() == [unfiled["id"]]
    assert (
        client.get("/api/jobs", params={"folder_id": 0}).json()["items"][0]["id"] == unfiled["id"]
    )
    assert (
        client.get(f"/api/jobs/{unfiled['id']}/position", params={"folder_id": 0}).json()["total"]
        == 1
    )
    assert set(client.get("/api/jobs/ids").json()) == {
        first["id"],
        second["id"],
        unfiled["id"],
        other["id"],
    }
    assert client.get("/api/jobs", params={"folder_id": -1}).status_code == 422


def test_edit_and_batch_move_updates_only_live_jobs(client, db_session):
    source = _folder(client, "Source")["id"]
    target = _folder(client, "Target")["id"]
    live = _job(client, "Live", folder_id=source)["id"]
    trashed = _job(client, "Trashed", folder_id=source)["id"]
    assert client.delete(f"/api/jobs/{trashed}").status_code == 204
    assert client.post("/api/jobs", json={"title": "Invalid", "folder_id": 1000}).status_code == 404
    url = f"/api/jobs/{live}"
    assert client.put(url, json={"title": "Edited"}).json()["folder_id"] == source
    assert client.put(url, json={"folder_id": 1000}).status_code == 404
    assert client.put(url, json={"folder_id": None}).json()["folder_name"] is None
    batch_url = "/api/jobs/batch-folder"
    assert client.post(batch_url, json={"job_ids": [live], "folder_id": 1000}).status_code == 404
    assert (
        client.post(batch_url, json={"job_ids": [live] * 5001, "folder_id": None}).status_code
        == 422
    )
    assert client.post(
        batch_url, json={"job_ids": [trashed, live, live, 1000], "folder_id": target}
    ).json() == {"updated": 1}
    assert client.get(url).json()["folder_name"] == "Target"
    row = db_session.get(Job, trashed)
    assert row is not None and row.folder_id == source
    assert client.post(batch_url, json={"job_ids": [live], "folder_id": None}).json() == {
        "updated": 1
    }
    assert client.get(url).json()["folder_id"] is None


def test_candidate_import_folders_apply_to_new_jobs_only(client):
    folder = _folder(client, "Imported")
    existing = _job(client, "Existing", company="Example Studio")
    candidate_ids = []
    for title in ("Existing", "New role"):
        response = client.post(
            "/api/candidate-jobs", json={"title": title, "company": "Example Studio"}
        )
        candidate_ids.append(response.json()["id"])
    url = "/api/candidate-jobs/import"
    assert (
        client.post(url, json={"candidate_ids": candidate_ids, "folder_id": 1000}).status_code
        == 404
    )
    response = client.post(url, json={"candidate_ids": candidate_ids, "folder_id": folder["id"]})
    assert response.status_code == 200, response.text
    assert [result["outcome"] for result in response.json()["results"]] == ["duplicate", "imported"]
    assert client.get(f"/api/jobs/{existing['id']}").json()["folder_id"] is None
    new_id = response.json()["results"][1]["job_id"]
    assert client.get(f"/api/jobs/{new_id}").json()["folder_id"] == folder["id"]


def test_backup_import_and_read_only_mcp_keep_folder_membership(client, db_session, tmp_path):
    folder_id = _folder(client, "Reviewed")["id"]
    job_id = _job(client, "Example role", folder_id=folder_id)["id"]
    _job(client, "Uncategorized role")
    listed = search_jobs(db_session, SearchJobs(folder_id=folder_id))
    assert [(item["id"], item["folder_id"], item["folder_name"]) for item in listed["items"]] == [
        (job_id, folder_id, "Reviewed")
    ]
    assert search_jobs(db_session, SearchJobs())["total"] == 2
    assert search_jobs(db_session, SearchJobs(folder_id=0))["items"][0]["folder_name"] is None
    details = get_job_detail(db_session, JobDetail(job_id=job_id))
    assert (details["folder_id"], details["folder_name"]) == (folder_id, "Reviewed")

    bind = db_session.get_bind()
    archive = create_backup_archive(bind, tmp_path / "export")
    restored = import_dataset(archive, "Folder backup", bind, tmp_path / "import")
    restored_database = dataset_database_file(restored["id"])
    with closing(sqlite3.connect(f"{restored_database.as_uri()}?mode=ro", uri=True)) as connection:
        assert connection.execute("SELECT id, name FROM job_folder").fetchall() == [
            (folder_id, "Reviewed")
        ]
        assert connection.execute(
            "SELECT folder_id FROM job WHERE id = ?", (job_id,)
        ).fetchone() == (folder_id,)
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
