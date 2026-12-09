# SPDX-License-Identifier: Apache-2.0
"""Read/write preference, derive candidate badges, and enforce scoring regardless of model output."""

import json

import pytest
from app.models.material import CandidateJob
from app.services.job_hunt import scoring_service
from app.services.job_hunt.experience_preference import save_max_acceptable_years
from app.services.job_hunt.scoring import COMPONENT_LIMITS, parse_semantic_score

_PREFERENCE_URL = "/api/job-hunt/experience-preference"


def test_preference_defaults_and_persists(client):
    assert client.get(_PREFERENCE_URL).json() == {"max_acceptable_years": 1}
    for limit in (0, 1, 2, 3, None):
        payload = {"max_acceptable_years": limit}
        assert client.put(_PREFERENCE_URL, json=payload).json() == payload
        assert client.get(_PREFERENCE_URL).json() == payload


@pytest.mark.parametrize("payload", [{}, *({"max_acceptable_years": v} for v in (-1, 4, True, "2", 2.0))])
def test_rejects_invalid_preference(client, payload):
    assert client.put(_PREFERENCE_URL, json=payload).status_code == 422
    assert client.get(_PREFERENCE_URL).json() == {"max_acceptable_years": 1}


def test_candidate_lists_and_detail_derive_the_same_experience(client, db_session):
    row = CandidateJob(
        title="示例工程师", requirements="2-3年开发经验", description="公司已深耕5年"
    )
    db_session.add(row)
    db_session.commit()
    base = "/api/candidate-jobs"
    expected = {
        "min_years": 2,
        "is_preferred": False,
        "accepts_fresh": False,
        "raw_snippet": "2-3年开发经验",
    }
    page_response = client.get(f"{base}/page").json()
    older_response = client.get(base).json()
    detail_response = client.get(f"{base}/{row.id}").json()
    assert page_response["items"][0]["jd_experience"] == expected
    assert older_response[0]["jd_experience"] == expected
    assert detail_response["jd_experience"] == expected
    assert "requirements" not in page_response["items"][0]

    row.raw_text = "优秀应届生亦可"
    db_session.commit()
    assert client.get(f"{base}/{row.id}").json()["jd_experience"]["accepts_fresh"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("text", "limit", "model_caps", "total", "caps"),
    [
        ("2年开发经验", 1, [], 65, ["experience_stretch"]),
        ("3年开发经验", 1, [], 55, ["experience_gap_hard"]),
        ("2年开发经验", 0, [], 55, ["experience_gap_hard"]),
        ("1年开发经验", 0, [], 65, ["experience_stretch"]),
        ("2年开发经验", 2, [], 100, []),
        ("3年开发经验", 3, [], 100, []),
        ("5年开发经验", None, ["experience_gap_hard"], 100, []),
        ("3年开发经验优先", 1, ["experience_gap_hard"], 100, []),
        ("3年开发经验，接受应届", 1, ["experience_gap_hard"], 100, []),
        ("成立5年，2年培养", 1, ["experience_gap_hard"], 100, []),
        ("2年开发经验", 1, ["experience_gap_hard", "technical_required"], 55,
         ["technical_required", "experience_stretch"]),
        ("3年开发经验", 1, ["experience_gap_hard"], 55, ["experience_gap_hard"]),
    ],
)
async def test_candidate_scoring_reconciles_experience_caps(
    db_session, monkeypatch, text, limit, model_caps, total, caps
):
    save_max_acceptable_years(db_session, limit)
    monkeypatch.setattr(scoring_service, "resolve_resume_text", lambda *a, **kw: (None, "", "简历"))

    async def fake_model(prompt):
        pref_label = "不限" if limit is None else f"{limit} 年"
        assert f"可接受的 JD 最高经验年限：{pref_label}" in prompt
        payload = {key: {"score": ceiling} for key, ceiling in COMPONENT_LIMITS.items()}
        return parse_semantic_score(json.dumps({**payload, "caps": model_caps})), "fake"

    monkeypatch.setattr(scoring_service, "call_scoring_model", fake_model)
    score, _ = await scoring_service.score_texts(db_session, title="工程师", company="示例", jd=text)
    assert score.raw_total == 100
    assert score.total == total
    assert score.caps == caps
    assert len(score.hard_gaps) == bool(caps)
