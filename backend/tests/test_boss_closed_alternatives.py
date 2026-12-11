# SPDX-License-Identifier: Apache-2.0
"""Offline coverage of the BOSS read-only alternative probe."""

import json
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from app.services.browser.cdp_client import CdpClient
from app.services.sites.boss import BossAdapter
from app.services.sites.boss_closed_alternatives import (
    _COMPANY_JOBS_SCRIPT,
    _COMPANY_LINK_SCRIPT,
    rank_closed_alternatives,
)

ROOT = "https://www.zhipin.com"
ORIGINAL = f"{ROOT}/job_detail/closed-demo.html"
COMPANY = f"{ROOT}/gongsi/job/example-demo.html"
NEW_JOB = f"{ROOT}/job_detail/new-demo.html"
TILDE_COMPANY = f"{ROOT}/gongsi/job/sampleCompanyId~.html"
TILDE_JOB = f"{ROOT}/job_detail/sampleJobId~.html"
_JSDOM = Path(__file__).resolve().parents[2] / "frontend" / "node_modules" / "jsdom"


def _evaluate(script: str, html: str, url: str) -> dict:
    node = shutil.which("node")
    if node is None or not _JSDOM.is_dir():
        pytest.skip("Node.js and frontend jsdom are required to run the BOSS probe scripts")
    setup = f"""
const {{ JSDOM }} = require({json.dumps(str(_JSDOM))});
const {{ window }} = new JSDOM({json.dumps(html)}, {{url: {json.dumps(url)}}});
const {{ document, location, HTMLElement }} = window;
HTMLElement.prototype.getClientRects = function () {{
  return this.closest('[hidden]') ? [] : [{{}}];
}};
console.log(JSON.stringify({script}));
"""
    result = subprocess.run(
        [node, "-"], input=setup, capture_output=True, check=True, encoding="utf-8", timeout=20
    )
    return json.loads(result.stdout)


def test_rank_normalizes_titles_filters_wrong_job_types_and_keeps_three_unique_roles():
    rows = [
        {"title": "数据开发工程师", "url": ORIGINAL + "?tracking=demo"},
        {"title": "数据开发工程师实习生", "url": f"{ROOT}/job_detail/intern.html"},
        {"title": "数据开发工程师（兼职）", "url": f"{ROOT}/job_detail/contract.html"},
        {"title": "店员", "url": f"{ROOT}/job_detail/irrelevant.html"},
        {"title": "数据开发", "url": NEW_JOB + "?tracking=demo"},
        {
            "title": "示例市 · 数据开发工程师（数仓方向）",
            "url": NEW_JOB,
            "salary": "20K",
            "location": "示例市",
        },
        {"title": "数据开发高级工程师", "url": f"{ROOT}/job_detail/senior.html"},
        {"title": "数据研发工程师", "url": f"{ROOT}/job_detail/research.html"},
        {"title": "数据工程", "url": f"{ROOT}/job_detail/fourth.html"},
    ]
    ranked = rank_closed_alternatives(
        "急招 · 样本市数据开发工程师（平台方向）", ORIGINAL, rows, original_location="样本市"
    )
    assert [row["url"] for row in ranked] == [
        NEW_JOB,
        f"{ROOT}/job_detail/senior.html",
        f"{ROOT}/job_detail/research.html",
    ]
    assert ranked[0]["similarity"] == 1
    assert ranked[0]["salary"] == "20K"
    assert rank_closed_alternatives("数据开发工程师实习", ORIGINAL, rows[:3])


@pytest.mark.parametrize("company_id", ["example-demo", "sampleCompanyId~"])
def test_closed_detail_reads_only_the_main_company_link(company_id):
    recommendations = (
        '<aside class="recommend-job-list"><div class="company-info">'
        '<a href="/gongsi/job/unrelated.html">Unrelated roles</a></div></aside>'
        '<aside><div class="company-info"><a href="/gongsi/job/unrelated.html">'
        "Another company</a></div></aside>"
    )
    company = (
        '<aside class="sider-company">'
        '<a href="https://[/gongsi/job/malformed.html">Malformed link</a>'
        f'<a href="/gongsi/{company_id}.html?tracking=demo">Company profile</a>'
        f'<a href="/gongsi/job/{company_id}.html">Open roles</a></aside>'
    )
    assert not _evaluate(_COMPANY_LINK_SCRIPT, recommendations, ORIGINAL)["company_url"]
    assert (
        _evaluate(_COMPANY_LINK_SCRIPT, recommendations + company, ORIGINAL)["company_url"]
        == f"{ROOT}/gongsi/job/{company_id}.html"
    )


def test_company_jobs_extracts_visible_open_cards_and_skips_recommendations():
    recommended = '<a href="/job_detail/unrelated.html">Unrelated role</a>'
    html = f"""
<header><a href="/job_detail/navigation.html">Job navigation</a></header>
<ul class="job-list">
  <li class="job-card-body">
    <a href="/job_detail/new-demo.html?tracking=demo"><span class="job-name">Platform engineer</span></a>
    <span class="job-salary">20K</span><span class="boss-name">Example recruiter</span>
    <span class="job-area">Example city</span>
    <span class="job-status">在招</span>
  </li>
  <li class="job-card-body" hidden><a href="/job_detail/hidden.html">Hidden role</a></li>
  <li class="job-card-body"><a href="/job_detail/offline.html">Closed role</a>
    <span class="job-closed">Closed</span>
  </li>
  <li class="recommended-jobs">{recommended}</li>
</ul>
<aside class="recommend-job-list">{recommended}</aside>
"""
    assert _evaluate(_COMPANY_JOBS_SCRIPT, html, COMPANY)["items"] == [
        {
            "title": "Platform engineer",
            "url": f"{NEW_JOB}?tracking=demo",
            "salary": "20K",
            "recruiter": "Example recruiter",
            "location": "Example city",
        }
    ]


@pytest.mark.parametrize("container", ["position-job-list", "job-box", "unknown-job-list"])
def test_company_jobs_fallback_containers_skip_navigation_and_invalid_cards(container):
    outside_list = (
        '<a href="/job_detail/outside.html">Outside the known list</a>'
        if container != "unknown-job-list"
        else ""
    )
    html = f"""
<header><a href="/job_detail/header.html">Header role</a></header>
<nav><a href="/job_detail/nav.html">Navigation role</a></nav>
<footer><a href="/job_detail/footer.html">Footer role</a></footer>
<aside class="recommend-job-list"><a href="/job_detail/recommended.html">Suggested role</a></aside>
<ul class="job-list">
  <li class="job-offline"><a href="/job_detail/closed.html">Closed role</a></li>
</ul>
<ul class="{container}">
  <li><a href="https://[/job_detail/malformed.html">Malformed link</a></li>
  <li hidden><a href="/job_detail/hidden.html">Hidden role</a></li>
  <li class="job-closed"><a href="/job_detail/closed-alt.html">Closed alternative</a></li>
  <li><a href="/job_detail/sampleJobId~.html">Platform engineer</a></li>
</ul>
{outside_list}
"""
    items = _evaluate(_COMPANY_JOBS_SCRIPT, html, TILDE_COMPANY)["items"]
    assert [item["url"] for item in items] == [TILDE_JOB]
    assert items[0]["title"] == "Platform engineer"


@pytest.mark.parametrize(
    ("url", "html", "state_key"),
    [
        (COMPANY, '<div class="geetest_panel"></div>', "captcha"),
        (COMPANY, '<div class="login-dialog"></div>', "login_required"),
        (f"{ROOT}/web/user/login", "", "login_required"),
    ],
)
def test_company_page_blockers_precede_dom_extraction(url, html, state_key):
    state = _evaluate(_COMPANY_JOBS_SCRIPT, html, url)
    assert state[state_key] is True
    assert "items" not in state


@pytest.mark.parametrize("blocker", [None, "captcha", "login_required"])
def test_probe_reads_current_closed_page_and_keeps_company_url_when_blocked(blocker):
    client = Mock(spec=CdpClient)
    client.navigate.return_value = {}
    company_state = {"url": COMPANY, "items": [{"title": "Platform engineer", "url": NEW_JOB}]}
    if blocker:
        company_state[blocker] = True
    client.evaluate.side_effect = [
        {"url": ORIGINAL, "company_url": COMPANY},
        company_state,
    ]
    job = SimpleNamespace(source_url=ORIGINAL, title="Platform engineer", location="")
    result = BossAdapter().probe_closed_alternatives(client, job)
    assert result["company_jobs_url"] == COMPANY
    assert [candidate["url"] for candidate in result["candidates"]] == (
        [] if blocker else [NEW_JOB]
    )
    assert client.evaluate.call_count == 2
    client.navigate.assert_called_once()
    assert client.navigate.call_args.args == (COMPANY,)
    assert 0 < client.navigate.call_args.kwargs["timeout"] <= 6
