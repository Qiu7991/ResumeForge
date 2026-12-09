# SPDX-License-Identifier: Apache-2.0
import json

import pytest
from app.main import app
from app.models.assistant_memory import AssistantMemory
from app.models.company_research import CompanyResearchRun
from app.models.external_resume import ExternalResume
from app.models.interview import InterviewSession
from app.models.interview_experience import InterviewExperience
from app.models.interview_review_record import InterviewReviewRecord
from app.models.job import Job
from app.models.job_preference import JobPreference
from app.models.material import CandidateJob
from app.models.profile import utcnow
from app.models.profile_definition import ProfileCustomField, ProfileFieldPreference
from app.models.profile_entry import ProfileEntry
from app.models.profile_group import ProfileWorkspaceState
from app.models.resume import ResumeRecord
from app.models.setting import AppSetting, LLMConfigRecord
from app.models.tracker import ApplicationTrack
from app.models.user_file import UserFile
from app.services.job_preference_service import current_dataset_key
from fastapi.testclient import TestClient
from sqlalchemy import select

STATUS = "/api/mcp-server/status"
SETTINGS = "/api/mcp-server/settings"
INIT = {
    "protocolVersion": "2025-11-25",
    "capabilities": {},
    "clientInfo": {"name": "test", "version": "1"},
}
TOOLS = {
    "search_jobs",
    "get_job_detail",
    "list_candidate_jobs",
    "get_candidate_job_detail",
    "get_profile_and_portrait",
    "list_resumes",
    "get_resume_detail",
    "list_applications_and_interviews",
}


@pytest.fixture
def local():
    # No lifespan, but all actual routers and middleware are in play.
    return TestClient(app, base_url="http://127.0.0.1:8013", client=("127.0.0.1", 50000))


@pytest.fixture
def enabled(local):
    assert local.put(SETTINGS, json={"enabled": True}).status_code == 200
    return local


def rpc(client, method, params=None, *, rpc_id: str | int | None = 1, headers=None):
    return client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "method": method,
            "id": rpc_id,
            "params": params or {},
        },
        headers=headers,
    )


def call(client, name, **arguments):
    response = rpc(client, "tools/call", {"name": name, "arguments": arguments})
    assert response.status_code == 200, response.text
    return response.json()["result"]


def result(client, name, **arguments):
    output = call(client, name, **arguments)
    assert output["isError"] is False, output
    return json.loads(output["content"][0]["text"])


def test_disabled_default_and_persistent_switch(local, db_session):
    status = local.get(STATUS).json()
    assert status["enabled"] is False
    assert status["endpoint_url"] == "http://127.0.0.1:8013/mcp"
    assert status["tool_count"] == len(TOOLS)
    assert set(status["tools"]) == TOOLS
    assert status["stdio"]["args"][0].endswith("jobforge_mcp_stdio.py")
    assert status["stdio"]["args"][1:] == ["--url", status["endpoint_url"]]
    rejected = rpc(local, "initialize", INIT, rpc_id="init")
    assert rejected.status_code == 403
    assert rejected.json()["id"] == "init"
    assert "请先在求职通设置中启用" in rejected.json()["error"]["message"]
    assert local.put(SETTINGS, json={"enabled": "true"}).status_code == 422
    assert local.put(SETTINGS, json={"enabled": True}).json() == {"enabled": True}
    assert db_session.get(AppSetting, "mcp_server_enabled").value == "true"
    assert rpc(local, "ping").json()["result"] == {}
    assert local.put(SETTINGS, json={"enabled": False}).json() == {"enabled": False}
    assert rpc(local, "ping").status_code == 403


def test_initialize_notifications_tools_and_http_methods(enabled):
    init = rpc(enabled, "initialize", INIT).json()["result"]
    assert init["protocolVersion"] == "2025-03-26"
    assert set(init["capabilities"]) == {"tools"}
    assert init["serverInfo"]["name"] == "jobforge"
    initialized = enabled.post(
        "/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}
    )
    assert initialized.status_code == 202 and not initialized.content
    tools = rpc(enabled, "tools/list").json()["result"]["tools"]
    assert {tool["name"] for tool in tools} == TOOLS
    for tool in tools:
        assert tool["inputSchema"]["type"] == "object"
        assert tool["annotations"] == {
            "readOnlyHint": True,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        }
    assert enabled.get("/mcp").status_code == 405
    assert enabled.delete("/mcp").status_code == 204


def test_jsonrpc_errors_and_batch(enabled):
    parse = enabled.post("/mcp", content="{", headers={"content-type": "application/json"})
    assert parse.json()["error"]["code"] == -32700
    assert enabled.post("/mcp", content="{}").status_code == 415
    assert enabled.post("/mcp", json=[1, 2]).json()[0]["error"]["code"] == -32600
    assert enabled.post("/mcp", json=[]).json()["error"]["code"] == -32600
    assert rpc(enabled, "unknown").json()["error"]["code"] == -32601
    assert rpc(enabled, "tools/call", {"name": "unknown"}).json()["error"]["code"] == -32602
    assert rpc(enabled, "ping", rpc_id=None).json()["error"]["code"] == -32600
    batch = enabled.post(
        "/mcp",
        json=[
            {"jsonrpc": "2.0", "id": 0, "method": "ping"},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
        ],
    )
    assert batch.json() == [{"jsonrpc": "2.0", "id": 0, "result": {}}]
    assert call(enabled, "search_jobs", page_size=101)["isError"]
    assert call(enabled, "get_resume_detail", resume_id="1", kind="external")["isError"]


@pytest.mark.parametrize(
    "headers",
    [
        {"origin": "https://example.invalid"},
        {"origin": "null"},
        {"origin": "ftp://localhost"},
        {"origin": "http://localhost", "sec-fetch-site": "cross-site"},
        {"host": "example.invalid"},
    ],
)
def test_invalid_origin_and_host(enabled, headers):
    assert rpc(enabled, "ping", headers=headers).status_code == 403
    assert enabled.get(STATUS, headers=headers).status_code == 403
    assert enabled.put(SETTINGS, json={"enabled": False}, headers=headers).status_code == 403
    assert enabled.delete("/mcp", headers=headers).status_code == 403


def test_remote_peer_is_rejected_even_with_local_origin(enabled):
    remote = TestClient(app, base_url="http://127.0.0.1:8013", client=("192.0.2.5", 50000))
    headers = {"origin": "http://localhost:8013", "x-forwarded-for": "127.0.0.1"}
    assert rpc(remote, "tools/list", headers=headers).status_code == 403
    assert remote.get(STATUS, headers=headers).status_code == 403
    assert remote.put(SETTINGS, json={"enabled": False}, headers=headers).status_code == 403
    for peer, url in [("::1", "http://[::1]:8013"), ("testclient", "http://testserver")]:
        client = TestClient(app, base_url=url, client=(peer, 50000))
        assert rpc(client, "ping", headers={"origin": "http://localhost:5173"}).status_code == 200


@pytest.fixture
def sample(db_session):
    job = Job(
        title="Python Developer",
        company="Example Research Limited",
        location="Shanghai",
        description="Build Python services",
        requirements="Python",
        salary="18–24k",
        additional_info="参保人数 100",
        note="Recruiter follow-up",
        favorite=True,
    )
    user_file = UserFile(sha256="test", disk_name="test.pdf")
    db_session.add_all([job, user_file])
    db_session.flush()
    db_session.add_all(
        [
            Job(title="Deleted Python Job", deleted_at=utcnow()),
            Job(title="Other Python Job", company="Example Research Limited"),
            CompanyResearchRun(
                job_id=job.id,
                company="Example Research",
                brief_markdown="Example company background",
            ),
            CandidateJob(
                title="Engineer",
                company=job.company,
                salary="20k",
                source="BOSS",
                description="Build tooling",
                requirements="Automation",
                score_total=87,
                score_payload={
                    "reason": "Experience with tooling",
                    "components": [{"score": 20}],
                    "nested": {"api_key": "never-export-me"},
                },
            ),
            CandidateJob(
                title="Imported", status="imported", imported_job_id=job.id, score_total=95
            ),
            CandidateJob(title="Deleted", deleted_at=utcnow(), score_total=99),
            ResumeRecord(
                id=7,
                title="Internal",
                job_id=job.id,
                content={
                    "summary": "My projects",
                    "nested": {"cookie": "never-export-me"},
                    "photo": "internal-image-reference",
                },
            ),
            ExternalResume(
                id=7,
                name="External",
                file_id=user_file.id,
                job_id=job.id,
                text="Full resume\nCookie: test_session=never-export-me; second=also-hidden",
            ),
            ApplicationTrack(
                job_id=job.id, company=job.company, title=job.title, evidence="never-export-me"
            ),
            ApplicationTrack(
                job_id=job.id,
                company=job.company,
                title="Deleted track",
                title_key="deleted-track",
                deleted_at=utcnow(),
            ),
            InterviewExperience(
                job_id=job.id, company=job.company, title="Experience", content="Interview notes"
            ),
            InterviewReviewRecord(
                job_id=job.id, company=job.company, analysis={"summary": "Review notes"}
            ),
            InterviewSession(job_id=job.id, company=job.company, report={"summary": "Mock notes"}),
            ProfileCustomField(
                field_id="safe_field",
                section_key="projects",
                label="Context",
                label_key="context",
                field_type="text",
            ),
            ProfileCustomField(
                field_id="secret_field",
                section_key="projects",
                label="API Key",
                label_key="api key",
                field_type="text",
            ),
            ProfileCustomField(
                field_id="hidden_field",
                section_key="projects",
                label="Hidden",
                label_key="hidden",
                field_type="text",
            ),
            ProfileFieldPreference(section_key="projects", field_id="hidden_field", hidden=True),
            ProfileEntry(
                entry_id="sample_project",
                section_key="projects",
                values={
                    "safe_field": "Python project",
                    "secret_field": "never-export-me",
                    "hidden_field": "never-export-me",
                },
            ),
            AssistantMemory(kind="target_role", value="Software engineer"),
            AssistantMemory(kind="constraint", key="Access Token", value="never-export-me"),
            JobPreference(
                pref_id="test",
                dataset_key=current_dataset_key(),
                kind="target_role",
                value_kind="scalar",
                value="Backend engineer",
                value_digest="fake-digest",
                source="user_stated",
            ),
            LLMConfigRecord(name="private config", api_key="never-export-me"),
        ]
    )
    db_session.commit()
    return job.id


def test_jobs_and_candidate_filters(enabled, sample):
    jobs = result(
        enabled, "search_jobs", company="Example Research", keyword="python", favorite=True
    )
    assert jobs["total"] == 1 and jobs["items"][0]["id"] == sample
    assert result(enabled, "search_jobs", keyword="Python", status="closed")["total"] == 0
    detail = result(enabled, "get_job_detail", job_id=sample)
    assert detail["description"] == "Build Python services"
    assert detail["requirements"] == "Python" and detail["additional_info"] == "参保人数 100"
    assert detail["company_background"] == "Example company background"
    assert detail["note"] == "Recruiter follow-up" and len(detail["applications"]) == 1

    candidates = result(
        enabled, "list_candidate_jobs", imported=False, min_score=80, keyword="engineer"
    )
    assert candidates["total"] == 1
    candidate = candidates["items"][0]
    assert candidate["company"] == "Example Research Limited"
    assert candidate["score_total"] == 87 and candidate["score_reason"] == "Experience with tooling"
    assert result(enabled, "list_candidate_jobs", imported=True, status="imported")["total"] == 1
    assert (
        result(enabled, "list_candidate_jobs", page=2, page_size=1)["items"][0]["id"]
        == candidate["id"]
    )
    candidate_detail = result(enabled, "get_candidate_job_detail", candidate_id=candidate["id"])
    assert candidate_detail["description"] == "Build tooling"
    assert candidate_detail["score"]["components"] == [{"score": 20}]
    assert "never-export-me" not in json.dumps(candidate_detail)


def test_profile_resume_and_history_are_read_only(enabled, sample, db_session):
    before = db_session.scalars(select(ProfileWorkspaceState)).all()
    assert rpc(enabled, "initialize", INIT).json()["result"]["protocolVersion"] == "2025-03-26"
    assert (
        enabled.post(
            "/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}
        ).status_code
        == 202
    )
    assert len(rpc(enabled, "tools/list").json()["result"]["tools"]) == len(TOOLS)
    assert (
        result(enabled, "search_jobs", keyword="Python", favorite=True)["items"][0]["id"] == sample
    )
    profile = result(enabled, "get_profile_and_portrait")
    assert profile["profile"][0]["entries"][0]["values"] == {"safe_field": "Python project"}
    assert profile["portrait"] == [{"kind": "target_role", "key": "", "value": "Software engineer"}]
    assert profile["preferences"][0]["value"] == "Backend engineer"
    assert db_session.scalars(select(ProfileWorkspaceState)).all() == before
    assert "never-export-me" not in json.dumps(profile)

    resumes = result(enabled, "list_resumes", page_size=1)
    assert resumes["has_more"] and len(resumes["items"]) == 1
    assert result(enabled, "list_resumes", kind="external")["items"][0]["job_id"] == sample
    internal = result(enabled, "get_resume_detail", resume_id=7, kind="internal")
    assert internal["content"]["summary"] == "My projects"
    assert "never-export-me" not in json.dumps(internal)
    assert "internal-image-reference" not in json.dumps(internal)
    external = result(enabled, "get_resume_detail", resume_id=7, kind="external")
    assert external["text"] == "Full resume\nCookie: ***"

    history = result(
        enabled, "list_applications_and_interviews", company="Research", job_id=sample, limit=1
    )
    assert history["applications"][0]["title"] == "Python Developer"
    assert history["interview_experiences"][0]["summary"] == "Interview notes"
    assert history["interview_reviews"][0]["summary"] == "Review notes"
    assert history["mock_interviews"][0]["summary"] == "Mock notes"
    assert "never-export-me" not in json.dumps(history)
    assert not any(
        result(enabled, "list_applications_and_interviews", job_id=sample + 500).values()
    )


@pytest.mark.parametrize(
    ("tool", "args"),
    [
        ("get_job_detail", {"job_id": 99999}),
        ("get_candidate_job_detail", {"candidate_id": 99999}),
        ("get_resume_detail", {"resume_id": 99999, "kind": "internal"}),
        ("get_resume_detail", {"resume_id": 99999, "kind": "external"}),
        ("get_job_detail", {}),
    ],
)
def test_missing_records_and_required_arguments(enabled, tool, args):
    error = call(enabled, tool, **args)
    assert error["isError"] is True
    assert "找不到" in error["content"][0]["text"] or "参数无效" in error["content"][0]["text"]
