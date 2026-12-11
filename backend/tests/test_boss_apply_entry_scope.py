# SPDX-License-Identifier: Apache-2.0
"""Exercise the entry and click-target scripts against the same DOM."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest
from app.services.sites.boss_apply import BossApplyMixin
from app.services.sites.boss_apply_scripts import _apply_entry_script, _entry_rect_script

_JSDOM = Path(__file__).resolve().parents[2] / "frontend" / "node_modules" / "jsdom"
_RECOMMENDATION = """
<aside class="recommend-job-list">
  <div class="job-status">职位已关闭</div>
  <a class="btn-startchat">继续沟通</a>
</aside>
"""
_DESCRIPTION = '<section class="job-detail-section">处理职位已关闭和停止招聘提示</section>'


@pytest.mark.parametrize(
    ("page", "label", "closed"),
    [
        (
            f'<header class="job-banner"><button>立即沟通</button></header>{_DESCRIPTION}',
            "立即沟通",
            False,
        ),
        (
            '<main><a class="btn-startchat">继续沟通</a></main>'
            '<div class="job-detail-box"><button>立即沟通</button></div>',
            "立即沟通",
            False,
        ),
        (
            '<div class="job-detail-box"><a class="btn-startchat">立即沟通</a></div>',
            "立即沟通",
            False,
        ),
        ('<main><a class="btn-startchat">立即沟通</a></main>', "立即沟通", False),
        (
            '<div class="job-primary"></div><main><a class="btn-startchat">立即沟通</a></main>',
            "立即沟通",
            False,
        ),
        (
            '<header class="job-banner"><div class="job-status">很抱歉，该职位已关闭</div></header>',
            "",
            True,
        ),
        ('<div class="job-invalid">该职位已下线</div>', "", True),
        ("<main><span>职位已关闭</span></main>", "", True),
        ('<main><span>职位已关闭</span></main><header class="job-banner"></header>', "", False),
        (f'<header class="job-banner">{_RECOMMENDATION}<span>职位已关闭</span></header>', "", True),
        (f'<header class="job-banner">{_RECOMMENDATION}</header>', "", False),
        (
            '<div class="job-side"><div class="job-header"><button>立即沟通</button>'
            '<div class="job-status">职位已关闭</div></div></div>',
            "",
            False,
        ),
        (_DESCRIPTION, "", False),
        (
            '<main><section class="job-detail-section"><span>职位已关闭</span>'
            '<a class="btn-startchat">立即沟通</a></section></main>',
            "",
            False,
        ),
        (
            '<main><button>立即沟通</button><a class="btn-startchat" hidden>立即沟通</a></main>',
            "",
            False,
        ),
        ('<header class="job-banner"><button hidden>立即沟通</button></header>', "", False),
    ],
)
def test_entry_scripts_resolve_only_the_main_job(page: str, label: str, closed: bool):
    node = shutil.which("node")
    if node is None or not _JSDOM.is_dir():
        pytest.skip("Node.js and frontend jsdom are required to run the BOSS entry scripts")
    setup = f"""
const {{ JSDOM }} = require({json.dumps(str(_JSDOM))});
const {{ window }} = new JSDOM({json.dumps(_RECOMMENDATION + page)}, {{
  url: 'https://www.zhipin.com/job_detail/example.html',
}});
const {{ document, location, getComputedStyle, HTMLElement }} = window;
HTMLElement.prototype.getClientRects = function () {{ return this.hidden ? [] : [{{}}]; }};
HTMLElement.prototype.getBoundingClientRect = function () {{
  return {{ x: 12, y: 24, width: 80, height: 40 }};
}};
HTMLElement.prototype.scrollIntoView = function () {{}};
"""
    result = subprocess.run(
        [node, "-"],
        input=f"{setup}\nconsole.log({_apply_entry_script()});\nconsole.log({_entry_rect_script()});",
        encoding="utf-8",
        capture_output=True,
        check=True,
        timeout=20,
    )
    entry, rect = [json.loads(line) for line in result.stdout.splitlines()]
    for state in (entry, rect):
        assert state["found"] is bool(label)
        assert state["label"] == label
        assert state["closed"] is closed
    assert rect["x"] == (52 if label else 0)


def test_present_main_entry_takes_precedence_over_closed_signal():
    BossApplyMixin()._ensure_apply_entry({"found": True, "matched": 1, "closed": True})
