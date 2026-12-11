# SPDX-License-Identifier: Apache-2.0
"""Read BOSS company vacancies after a closed job, without applying or bypassing blockers."""

from __future__ import annotations

import logging
import re
import time
import unicodedata
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from difflib import SequenceMatcher
from typing import Any
from urllib.parse import SplitResult, urlsplit

from ..browser.browser_inputs import BrowserError, validated_browser_url
from ..browser.cdp_client import CdpClient, CdpError
from ..browser.page_ready import ReadyWait, wait_for_page_state
from ..job.job_title_match import normalize_title
from .boss_city import _BOOTSTRAP_CODES
from .boss_page import (
    BOSS_ENTRY_URL,
    BOSS_HOSTS,
    SELECTOR_SEARCH_LOCATION,
    SELECTOR_SEARCH_SALARY,
    SELECTOR_SEARCH_TITLE,
    _as_payload,
    _blocker_js,
    _js,
)

logger = logging.getLogger(__name__)

_JOB_PATH = re.compile(r"/job_detail/([A-Za-z0-9_~-]+)\.html")
_COMPANY_PATH = re.compile(r"/gongsi/(?:job/)?([A-Za-z0-9_~-]+)\.html")
_BRACKETS = re.compile(r"\([^()]*\)|\[[^\[\]]*\]|【[^【】]*】")
_EMPLOYMENT = re.compile(r"实习|兼职|\bintern(?:ship)?\b|\bpart[\s-]?time\b", re.IGNORECASE)
_LOCATION_SPLIT = re.compile(r"[\s·・/|,，]+")
_SCORE_THRESHOLD = 0.45
_MAX_CANDIDATES = 3
_COMPANY_WAIT = 6.0
_DETAIL_WAIT = 3.0
_POLL_INTERVAL = 0.2

_EXCLUDED = (
    "[class*=recommend], [class*=similar], [class*=suggest], [class*=related-job], "
    "[data-testid*=recommend]"
)
_DETAIL_COMPANY_JS = r"""
  const mainCompany = '.job-banner, .job-header, .job-detail-header, .job-primary, ' +
    '.job-detail-company, .sider-company, .job-company';
  const fallback = '.company-info, .company-card, .company-detail';
  const links = Array.from(document.querySelectorAll('a[href*="/gongsi/"]')).filter((link) =>
    !link.closest(EXCLUDED) && !!link.getClientRects().length);
  const ids = (anchors) => new Set(anchors.flatMap((link) => {
    let url;
    try {
      url = new URL(link.href, location.href);
    } catch {
      return [];
    }
    const match = url.pathname.match(/^\/gongsi\/(?:job\/)?([\w~-]+)\.html$/);
    return match && (url.hostname === 'zhipin.com' || url.hostname.endsWith('.zhipin.com'))
      ? [match[1]] : [];
  }));
  const primaryIds = ids(links.filter((link) => link.closest(mainCompany)));
  const companyIds = primaryIds.size ? primaryIds : ids(links.filter((link) =>
    link.closest(fallback) && !link.closest('aside, [role=complementary], [class*=sidebar]')));
  const companyId = companyIds.size === 1 ? companyIds.values().next().value : '';
  return { ...state, company_url: companyId ? linkRoot + 'gongsi/job/' + companyId + '.html' : '' };
"""

_COMPANY_JOBS_JS = r"""
  const list = '.job-list, .job-list-box, .job-list-container, .job-list-wrapper, ' +
    '.company-job-list, .company-jobs, [data-testid=company-jobs], .position-job-list, .job-box';
  const cardSelector = 'li, .job-card-wrapper, .job-card-box, .job-card-body, .job-card, .job-item';
  const recruiter = '.recruiter, .recruiter-name, .boss-name, .job-card-right .name';
  const closed = '.job-closed, .job-offline, .job-invalid, [aria-disabled=true]';
  const text = (node) => (node?.innerText || node?.textContent || '').trim();
  const pick = (card, selector) => text(card.querySelector(selector));
  const links = Array.from(document.querySelectorAll('a[href*="/job_detail/"]')).filter((link) =>
    !link.closest(EXCLUDED) && !!link.getClientRects().length);
  const readCards = (anchors) => {
    const items = [];
    const cards = new Set();
    for (const link of anchors) {
      const card = link.closest(cardSelector) || link;
      if (cards.has(card) || card.matches(closed) || card.querySelector(closed) ||
          /职位已关闭|岗位已关闭|职位已下线|停止招聘/.test(pick(card, '.job-status'))) continue;
      let url;
      try {
        url = new URL(link.href, location.href);
      } catch {
        continue;
      }
      if (!/^\/job_detail\/[\w~-]+\.html$/.test(url.pathname)) continue;
      const title = pick(card, titleSelector) || text(link);
      if (!title) continue;
      cards.add(card);
      items.push({
        title: title.slice(0, 128),
        url: url.href,
        salary: pick(card, salarySelector).slice(0, 64),
        recruiter: pick(card, recruiter).slice(0, 128),
        location: pick(card, locationSelector).slice(0, 64),
      });
      if (items.length >= 100) break;
    }
    return items;
  };
  const scopedItems = readCards(links.filter((link) => link.closest(list)));
  const items = scopedItems.length ? scopedItems :
    readCards(links.filter((link) => !link.closest('header, nav, footer')));
  const empty = shown('.job-list-empty, .job-empty-wrapper, .company-jobs .empty-tip');
  return { ...state, items, empty };
"""


def _probe_script(marker: str, body: str) -> str:
    return f"""(() => {{ /* {marker} */
{_blocker_js()}
  const EXCLUDED = {_js(_EXCLUDED)};
  const linkRoot = {_js(BOSS_ENTRY_URL)};
  const titleSelector = {_js(SELECTOR_SEARCH_TITLE)};
  const salarySelector = {_js(SELECTOR_SEARCH_SALARY)};
  const locationSelector = {_js(f"{SELECTOR_SEARCH_LOCATION}, .job-location, .job-area-wrapper")};
  const state = {{
    url: location.href,
    captcha: shown(CAPTCHA) || /(?:captcha|security-check|verify)/i.test(location.pathname) ||
      /^(captcha|security)\\./i.test(location.hostname),
    login_required: shown(LOGIN) || /\\/(?:login|signin)(?:[/.]|$)/i.test(location.pathname),
  }};
  if (state.captcha || state.login_required) return state;
{body}
}})()"""


_COMPANY_LINK_SCRIPT = _probe_script("rf:closed-company", _DETAIL_COMPANY_JS)
_COMPANY_JOBS_SCRIPT = _probe_script("rf:closed-company-jobs", _COMPANY_JOBS_JS)


def _boss_url(value: str) -> SplitResult | None:
    try:
        parsed = urlsplit(validated_browser_url(value))
    except (BrowserError, ValueError):
        return None
    host = parsed.hostname or ""
    if parsed.port is not None or (host not in BOSS_HOSTS and not host.endswith(".zhipin.com")):
        return None
    return parsed


def canonical_boss_job_url(value: str) -> str:
    parsed = _boss_url(value)
    if parsed and _JOB_PATH.fullmatch(parsed.path):
        return BOSS_ENTRY_URL.rstrip("/") + parsed.path
    return ""


def _company_jobs_url(value: str) -> str:
    parsed = _boss_url(value)
    match = _COMPANY_PATH.fullmatch(parsed.path) if parsed else None
    return f"{BOSS_ENTRY_URL}gongsi/job/{match[1]}.html" if match else ""


def _current_company_jobs_url(value: str) -> str:
    parsed = _boss_url(value)
    return _company_jobs_url(value) if parsed and parsed.path.startswith("/gongsi/job/") else ""


def _normalized_title(title: str, location: str) -> str:
    text = unicodedata.normalize("NFKC", title)
    while (stripped := _BRACKETS.sub("", text)) != text:
        text = stripped
    city = _LOCATION_SPLIT.split(location.strip(), maxsplit=1)[0].removesuffix("市")
    cities = (*_BOOTSTRAP_CODES, city) if city else _BOOTSTRAP_CODES
    text = re.sub(r"^[\W_]+", "", re.sub(r"急招|急聘|方向", "", text))
    for prefix in sorted(cities, key=len, reverse=True):
        if text.startswith(prefix) and text != prefix:
            text = text.removeprefix(prefix).removeprefix("市")
            break
    return normalize_title(text)


def rank_closed_alternatives(
    original_title: str,
    original_url: str,
    candidates: Sequence[Mapping[str, Any]],
    *,
    original_location: str = "",
) -> list[dict[str, Any]]:
    title = _normalized_title(original_title, original_location)
    if not title:
        return []
    original_key = canonical_boss_job_url(original_url)
    allows_non_full_time = bool(_EMPLOYMENT.search(unicodedata.normalize("NFKC", original_title)))
    ranked: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        url = canonical_boss_job_url(str(candidate.get("url") or ""))
        candidate_title = str(candidate.get("title") or "").strip()[:128]
        if not url or url == original_key or not candidate_title:
            continue
        if not allows_non_full_time and _EMPLOYMENT.search(
            unicodedata.normalize("NFKC", candidate_title)
        ):
            continue
        location = str(candidate.get("location") or "").strip()[:64]
        score = SequenceMatcher(None, title, _normalized_title(candidate_title, location)).ratio()
        if score >= _SCORE_THRESHOLD and (url not in ranked or score > ranked[url]["similarity"]):
            ranked[url] = {
                "title": candidate_title,
                "url": url,
                "salary": str(candidate.get("salary") or "").strip()[:64],
                "recruiter": str(candidate.get("recruiter") or "").strip()[:128],
                "location": location,
                "similarity": score,
            }
    return sorted(ranked.values(), key=lambda row: row["similarity"], reverse=True)[
        :_MAX_CANDIDATES
    ]


class _ProbeUnavailable(Exception):
    pass


def _wait_for_content(
    client: CdpClient,
    script: str,
    target: str,
    normalize_url: Callable[[str], str],
    ready: Callable[[dict[str, Any]], bool],
    *,
    navigate: bool,
    budget: float,
) -> dict[str, Any]:
    deadline = time.monotonic() + budget

    def remaining() -> float:
        left = deadline - time.monotonic()
        if left <= 0:
            raise _ProbeUnavailable("page probe timed out")
        return left

    def read_state() -> Any:
        timeout = remaining()
        try:
            return _as_payload(client.evaluate(script, timeout=timeout))
        except CdpError:
            # Runtime.evaluate may briefly lose its execution context during navigation.
            return None

    def blocker(state: dict[str, Any]) -> Exception | None:
        if state.get("captcha") or state.get("login_required"):
            return _ProbeUnavailable("BOSS requires login or verification")
        return None

    if navigate:
        result = client.navigate(target, timeout=remaining())
        if result.get("errorText"):
            raise _ProbeUnavailable("could not open page")
    return wait_for_page_state(
        read_state,
        is_ready=lambda state: (
            normalize_url(str(state.get("url") or "")) == target and ready(state)
        ),
        blocker=blocker,
        on_timeout=lambda _state: _ProbeUnavailable("expected page content unavailable"),
        config=ReadyWait(timeout=remaining(), poll_interval=_POLL_INTERVAL),
    )


class BossClosedAlternativesMixin:
    def probe_closed_alternatives(
        self, client: CdpClient, job: Any, *, open_original: bool = False
    ) -> dict[str, Any]:
        company_url = ""
        candidates: list[dict[str, Any]] = []
        try:
            target = canonical_boss_job_url(job.source_url)
            if not target:
                return {}
            detail = _wait_for_content(
                client,
                _COMPANY_LINK_SCRIPT,
                target,
                canonical_boss_job_url,
                lambda state: bool(_company_jobs_url(str(state.get("company_url") or ""))),
                navigate=open_original,
                budget=_DETAIL_WAIT,
            )
            company_url = _company_jobs_url(detail["company_url"])
            company = _wait_for_content(
                client,
                _COMPANY_JOBS_SCRIPT,
                company_url,
                _current_company_jobs_url,
                lambda state: bool(state.get("items") or state.get("empty")),
                navigate=True,
                budget=_COMPANY_WAIT,
            )
            rows = company.get("items")
            if isinstance(rows, list):
                candidates = rank_closed_alternatives(
                    job.title,
                    target,
                    [row for row in rows if isinstance(row, dict)],
                    original_location=job.location,
                )
        except _ProbeUnavailable as exc:
            logger.info("Closed-job alternative probe ended: %s", exc)
        except Exception:  # noqa: BLE001 - discovery is optional, including when CDP stops
            logger.warning("Closed-job alternative probe failed", exc_info=True)
        if not company_url:
            return {}
        return {
            "company_jobs_url": company_url,
            "probed_at": datetime.now(UTC).isoformat(),
            "candidates": candidates,
        }
