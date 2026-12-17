# SPDX-License-Identifier: Apache-2.0

import pytest
from app.models.job import Job
from app.models.material import CandidateJob
from app.services.job.job_service import find_job_by_identity
from app.services.trash import soft_delete


def test_force_stage_reuses_live_pending_url_and_marks_it_for_exact_dedup(client, db_session):
    url = "https://example.com/new"
    previous = CandidateJob(title="Platform Engineer (Remote)", company="Example", source_url=url)
    db_session.add(previous)
    db_session.commit()
    previous_id = previous.id
    payload = {"title": "Platform Engineer (Remote)", "company": "Example", "source_url": url}

    response = client.post("/api/candidate-jobs/force-stage", json=payload)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["created"] is False
    assert result["candidate"]["id"] == previous_id
    db_session.refresh(previous)
    assert previous.skip_similar_dedup is True

    soft_delete(db_session, "candidate_job", previous)
    db_session.commit()
    response = client.post("/api/candidate-jobs/force-stage", json=payload)
    assert response.status_code == 200, response.text
    assert response.json()["created"] is True
    assert response.json()["candidate"]["id"] != previous_id
    repeat = client.post("/api/candidate-jobs/force-stage", json=payload).json()
    assert repeat["created"] is False
    assert repeat["candidate"]["id"] == response.json()["candidate"]["id"]


@pytest.mark.parametrize(
    ("title", "url", "outcome"),
    [
        ("Platform Engineer (Remote)", "https://example.com/new", "imported"),
        ("Platform Engineer (Remote)", "https://example.com/old", "duplicate"),
        ("Platform Engineer", "https://example.com/new", "duplicate"),
    ],
)
def test_force_stage_import_keeps_exact_checks_only(client, db_session, title, url, outcome):
    db_session.add(
        Job(title="Platform Engineer", company="Example", source_url="https://example.com/old")
    )
    db_session.commit()
    assert find_job_by_identity(db_session, title=title, company="Example", source_url=url)
    response = client.post(
        "/api/candidate-jobs/force-stage",
        json={"title": title, "company": "Example", "source_url": url},
    )
    assert response.status_code == 200, response.text
    assert response.json()["created"] is True
    candidate_id = response.json()["candidate"]["id"]
    result = client.post("/api/candidate-jobs/import", json={"candidate_ids": [candidate_id]})
    assert result.status_code == 200
    assert result.json()["results"][0]["outcome"] == outcome
