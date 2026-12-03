# SPDX-License-Identifier: Apache-2.0
"""工商全名补全：跨表同 URL 同步、候选继承、补抓任务与网页抽取。

覆盖六条链路（全部离线，不联网、不起浏览器、不真等限速）：

1. ``sync_company_name_by_url`` 跨 ``Job`` / ``CandidateJob`` 同步（BOSS query 差异）；
2. 导入候选时继承同 URL 已有的工商全名；
3. 补抓任务在 ``include_short_company=True`` 时只升级公司名、不覆盖用户手改的 JD；
4. ``backfill_candidate_ids`` 对待导入候选补全并联动正式岗位；
5. ``/api/collect/backfill`` 接受 ``candidate_ids`` + ``include_short_company``；
6. ``web_fetch.extractor.extract_detail`` 从 BOSS 详情 HTML 提取工商全名。

测试数据一律用「示例」前缀虚构名，不含真实公司、城市或个人信息。
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

from app.models.job import JOB_STATUS_OPEN, Job
from app.models.material import CandidateJob
from app.services.apply.collector import Collector
from app.services.candidate_jobs_import import import_candidates
from app.services.job_hunt.company_sync import normalize_source_url, sync_company_name_by_url
from app.services.web_fetch.extractor import extract_detail
from test_apply_queue_and_api import browser_port, fake_runner  # noqa: F401 — 夹具依赖
from test_collector import FakeCollectAdapter, _config, _FakeClock, _task

__all__ = ["browser_port", "fake_runner"]

BOSS_URL = "https://www.zhipin.com/job_detail/demo-1.html"
BOSS_URL_WITH_QUERY = BOSS_URL + "?securityId=demo&ka=header"
FULL_NAME = "示例网络科技有限公司"


def _job(db_session, **overrides) -> Job:
    data = {
        "title": "后端开发",
        "company": "示例传媒",
        "source_url": BOSS_URL,
        "status": JOB_STATUS_OPEN,
    }
    data.update(overrides)
    job = Job(**data)
    db_session.add(job)
    db_session.commit()
    return job


def _candidate(db_session, **overrides) -> CandidateJob:
    data = {
        "title": "后端开发",
        "company": "示例传媒",
        "source_url": BOSS_URL_WITH_QUERY,
    }
    data.update(overrides)
    candidate = CandidateJob(**data)
    db_session.add(candidate)
    db_session.commit()
    return candidate


class _DetailAdapter(FakeCollectAdapter):
    """返回固定详情、并记录被取过详情的 URL（用于反证"没有真的去抓"）。"""

    def __init__(self, detail: dict) -> None:
        super().__init__([])
        self._detail = detail
        self.fetched: list[str] = []

    def fetch_job_detail(self, client, url):  # type: ignore[override]
        self.fetched.append(url)
        return self._detail


# ===== 1. 跨表同 URL 同步 =====


def test_normalize_source_url_drops_fragment_and_boss_query():
    assert normalize_source_url(BOSS_URL_WITH_QUERY + "#frag") == BOSS_URL
    # 其它站点保留 query（它可能承载岗位标识）。
    assert (
        normalize_source_url("https://example.com/job/1?x=2#a") == "https://example.com/job/1?x=2"
    )


def test_sync_company_name_by_url_updates_both_tables(db_session):
    job = _job(db_session)
    candidate = _candidate(db_session, source_url=BOSS_URL_WITH_QUERY + "#frag")

    updated = sync_company_name_by_url(db_session, source_url=BOSS_URL, company=FULL_NAME)

    assert updated == 2
    assert job.company == FULL_NAME
    assert candidate.company == FULL_NAME


def test_sync_company_name_by_url_rejects_anonymous_placeholder(db_session):
    job = _job(db_session)

    updated = sync_company_name_by_url(db_session, source_url=BOSS_URL, company="猎头代招")

    assert updated == 0
    assert job.company == "示例传媒"


# ===== 2. 候选导入继承同 URL 的工商全名 =====


def test_import_candidates_inherits_known_company_by_url(db_session):
    existing = _job(db_session, title="前端开发", company=FULL_NAME)
    candidate = _candidate(db_session, title="数据分析", company="示例传媒")

    result = import_candidates(db_session, [candidate.id])

    assert result["imported"] == 1
    assert candidate.company == FULL_NAME
    imported = db_session.get(Job, result["results"][0]["job_id"])
    assert imported is not None and imported.company == FULL_NAME
    # 另一条同 URL 的正式岗位不受影响（它本来就是全名）。
    assert existing.company == FULL_NAME


# ===== 3. 补抓任务：只升级公司名，不动用户手改的 JD =====


def test_backfill_upgrades_company_without_touching_existing_jd(db_session):
    job = _job(
        db_session,
        description="用户手改的正文，一个字都不能动。",
        requirements="用户手改的要求。",
        company="示例传媒",
    )
    candidate = _candidate(db_session)
    adapter = _DetailAdapter(
        {
            "description": "采集回来的新正文，不应覆盖。",
            "requirements": "采集回来的新要求。",
            "company": FULL_NAME,
        }
    )

    report = Collector().run(
        session=db_session,
        task=_task(db_session),
        client=object(),
        adapter=adapter,
        config=_config(),
        checkpoint=lambda: None,
        sleeper=lambda _seconds: None,
        clock=_FakeClock(),
        backfill_job_ids=[job.id],
        backfill_include_short_company=True,
    )

    assert report.backfilled == 1
    assert job.description == "用户手改的正文，一个字都不能动。"
    assert job.requirements == "用户手改的要求。"
    assert job.company == FULL_NAME
    # 同 URL 的候选同步升级，避免导入后名字又退回短名。
    assert candidate.company == FULL_NAME


def test_backfill_default_flag_still_skips_jobs_with_existing_jd(db_session):
    job = _job(db_session, description="用户手改的正文", company="示例传媒")
    adapter = _DetailAdapter({"description": "新正文", "company": FULL_NAME})
    task = _task(db_session)

    report = Collector().run(
        session=db_session,
        task=task,
        client=object(),
        adapter=adapter,
        config=_config(),
        checkpoint=lambda: None,
        sleeper=lambda _seconds: None,
        clock=_FakeClock(),
        backfill_job_ids=[job.id],
    )

    assert report.backfilled == 0
    assert report.backfill_skipped == 1
    assert adapter.fetched == []


# ===== 4. 待导入候选补全并联动正式岗位 =====


def test_backfill_candidate_ids_updates_the_formal_job_by_url(db_session):
    job = _job(db_session, description="正式岗位已有的 JD", company="示例传媒")
    candidate = _candidate(db_session, company="示例传媒")
    adapter = _DetailAdapter({"description": "候选补到的正文", "company": FULL_NAME})

    report = Collector().run(
        session=db_session,
        task=_task(db_session),
        client=object(),
        adapter=adapter,
        config=_config(),
        checkpoint=lambda: None,
        sleeper=lambda _seconds: None,
        clock=_FakeClock(),
        backfill_candidate_ids=[candidate.id],
        backfill_include_short_company=True,
    )

    assert report.backfilled == 1
    assert candidate.description == "候选补到的正文"
    assert candidate.company == FULL_NAME
    # 联动：同 URL 的正式岗位公司名升级，但已有 JD 不被覆盖。
    assert job.company == FULL_NAME
    assert job.description == "正式岗位已有的 JD"


# ===== 5. 路由接受 candidate_ids + include_short_company =====


def test_backfill_route_accepts_candidate_ids_and_company_flag(client, fake_runner):
    response = client.post(
        "/api/collect/backfill",
        json={"candidate_ids": [7, 7, 9], "include_short_company": True},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert body["config"]["backfill_candidate_ids"] == [7, 9]
    assert body["config"]["backfill_include_short_company"] is True
    assert "backfill_job_ids" not in body["config"]


# ===== 6. 网页抽取补公司工商全名 =====


def test_extract_detail_reads_business_company_from_boss_html():
    html = (
        '<div class="business-info-box"><ul class="level-list">'
        '<li class="company-name"><span>公司名称</span>示例网络科技有限公司</li>'
        "</ul></div>"
    )
    page = SimpleNamespace(
        url=BOSS_URL,
        html=html,
        text="职位描述：负责后端服务开发。\n任职要求：熟悉 Python。",
        fetched_on="",
    )

    result = asyncio.run(extract_detail(page))

    assert result.fields["company"] == FULL_NAME
    assert result.evidence["company"] == "工商信息"
