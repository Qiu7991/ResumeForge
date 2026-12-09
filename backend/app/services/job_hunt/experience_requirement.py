# SPDX-License-Identifier: Apache-2.0
"""Read experience thresholds from JD text using local context."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import replace

from ...schemas.material import JdExperience
from ..jd.jd_parser_requirements import _chinese_number

DEFAULT_MAX_ACCEPTABLE_YEARS = 1

_NUMBER = r"(?:[0-9]{1,2}|[一二两三四五六七八九十]{1,3})"
_YEARS = re.compile(
    rf"(?<![\d.])(?P<low>{_NUMBER})"
    rf"(?:\s*年?\s*[-–—~～至到]\s*{_NUMBER})?\s*年(?!度)"
    r"(?:\s*(?:及?以上|起|\+))?"
)
_FRESH = re.compile(
    r"(?<!不)(?:接受|欢迎|考虑)(?:优秀)?(?:的)?应届(?:毕业)?生?"
    r"|(?:优秀)?应届(?:毕业)?生?\s*(?:亦可|也可|均可|可投|可考虑)"
    r"|(?:工作|相关|从业)?经验\s*(?:[:：]\s*)?(?:不限(?!于)|无要求)"
    r"|(?:不限|无需|不要求)(?:工作|相关|从业)?经验"
    r"|(?:或(?:者)?(?:优秀)?应届(?:毕业)?生)|无(?:工作|相关)?经验(?:亦可|也可)"
)
_PREFERRED = re.compile(r"优先(?:考虑|录用)?|加分(?:项)?|更佳|尤佳")
_PREFERRED_HEADING = re.compile(r"^(?:\s*[【\[])?(?:优先条件|优先项|优先考虑|加分项)\s*[\]】:：]?\s*$")
_HEADING = re.compile(r"^(?:\s*[【\[])?(?:任职要求|岗位要求|职位要求|必备条件|工作职责|岗位职责)\s*[\]】:：]?\s*$")
_EXPERIENCE_WORD = r"(?:经验|工作经历|从业经历|工作年限|从业年限)"
_EXPERIENCE_TERM = re.compile(_EXPERIENCE_WORD)
_EXPERIENCE_AFTER = re.compile(rf"[^\d年,，。;；:：!?！？\n]{{0,28}}?{_EXPERIENCE_WORD}")
_YEARS_WITH_EXPERIENCE = re.compile(_YEARS.pattern + _EXPERIENCE_AFTER.pattern)
_EXPERIENCE_BEFORE = re.compile(
    rf"{_EXPERIENCE_WORD}(?:要求)?\s*(?:[:：>=≥]\s*)?"
    r"(?:至少|不低于|满|需(?:要)?)?\s*$"
)
_UNRELATED_BEFORE = re.compile(
    r"(?:成立|创立|创建|创办|深耕|专注|经营|发展|学制|合同期|培训期|培养期|每|未来"
    r"|入职后|公司(?:已|目前)?(?:拥有|积累|具备)|不超过|至多|最多|(?<!不)(?:小于|低于))"
    r"(?:已有|已|于|了)?\s*[:：]?\s*$"
)
_UNRELATED_AFTER = re.compile(r"^\s*(?:内|[以之]?下|之?后|前|晋升|培养|培训|合同|学制|制|毕业|入学|期限|工龄工资)")
_BARE_PREFIX = re.compile(
    r"^\s*(?:[-*•]|\d+[.)、])?\s*(?:至少|不少于|不低于|需(?:要)?|(?:任职|岗位)?要求|有)?\s*[:：]?\s*$"
)
_BARE_SUFFIX = re.compile(r"^\s*(?:者)?\s*(?:优先(?:考虑|录用)?|加分(?:项)?)?\s*$")
_SENTENCES = re.compile(r"[。;；!?！？\n]+")
_CLAUSES = re.compile(r"[,，、](?!\s*或)")
_ALTERNATIVE = re.compile(r"或者|或是|(?<![灵疑])或|二者任一")
_INDEPENDENT_ALTERNATIVE = re.compile(
    r"^\s*(?:有(?:独立|开源|丰富|相关|实际|同等|作品)|具备|拥有|持有|取得|完成|独立上线|同等|可凭|凭借)"
)


def _split_clauses(sentence: str) -> list[str]:
    # Keep enumeration commas inside the short span between years and an experience term.
    shared_commas = {
        span.start() + offset
        for span in _YEARS_WITH_EXPERIENCE.finditer(sentence)
        for offset, char in enumerate(span[0])
        if char == "、"
    }
    clauses: list[str] = []
    start = 0
    for separator in _CLAUSES.finditer(sentence):
        if separator.start() not in shared_commas:
            clauses.append(sentence[start : separator.start()])
            start = separator.end()
    clauses.append(sentence[start:])
    return clauses


def _experience_options(clause: str) -> list[str]:
    options = _ALTERNATIVE.split(clause)
    if len(options) == 1:
        return options

    # An experience term already attached to an earlier option marks a true alternative.
    if any(_EXPERIENCE_TERM.search(option) for option in options[:-1]):
        return options
    shared_term = _EXPERIENCE_TERM.search(options[-1])
    first_year = _YEARS.search(options[0])
    if (
        not shared_term
        or not first_year
        or any(_INDEPENDENT_ALTERNATIVE.match(option) for option in options[1:])
    ):
        return options

    other_years = [_YEARS.search(option) for option in options[1:]]
    if all(other_years):
        # Degree alternatives may each specify years but share the final experience phrase.
        suffix = options[-1][shared_term.start() :]
        return [option + suffix for option in options[:-1]] + options[-1:]
    if not any(other_years) and options[0][first_year.end() :].strip():
        return [clause]
    return options


def _matches(clause: str, *, preferred_section: bool) -> list[JdExperience]:
    matches: list[JdExperience] = []
    years = list(_YEARS.finditer(clause))
    for index, match in enumerate(years):
        before = clause[years[index - 1].end() if index else 0 : match.start()]
        after = clause[match.end() : years[index + 1].start() if index + 1 < len(years) else None]
        if _UNRELATED_BEFORE.search(before) or _UNRELATED_AFTER.match(after):
            continue
        if not (
            _EXPERIENCE_BEFORE.search(before)
            or _EXPERIENCE_AFTER.match(after)
            or (_BARE_PREFIX.fullmatch(before) and _BARE_SUFFIX.fullmatch(after))
        ):
            continue
        low = match["low"]
        value = int(low) if low.isascii() else _chinese_number(low)
        matches.append(
            JdExperience(
                min_years=value,
                is_preferred=preferred_section or bool(_PREFERRED.search(clause)),
                raw_snippet=clause.strip()[:120],
            )
        )
    return matches


def _section(text: str) -> list[JdExperience]:
    results: list[JdExperience] = []
    preferred_section = False
    for sentence in _SENTENCES.split(text):
        if _PREFERRED_HEADING.fullmatch(sentence):
            preferred_section = True
            continue
        if _HEADING.fullmatch(sentence):
            preferred_section = False
            continue
        clauses = _split_clauses(sentence)
        # A trailing standalone preference belongs to the immediately preceding clause.
        for index in range(1, len(clauses)):
            if _PREFERRED.fullmatch(clauses[index].strip()):
                clauses[index - 1] += f" {clauses[index]}"
        for clause in clauses:
            options = _experience_options(clause)
            findings = [_matches(option, preferred_section=preferred_section) for option in options]
            if len(options) == 1:
                results.extend(findings[0])
            elif all(findings):
                # Every alternative specifies a threshold. Any one of them suffices.
                least = min(
                    (max(group, key=lambda hit: hit.min_years or 0) for group in findings),
                    key=lambda hit: hit.min_years or 0,
                )
                results.append(replace(least, raw_snippet=clause.strip()[:120]))
    return results


def extract_jd_experience(
    requirements: str = "", description: str = "", raw_text: str = ""
) -> JdExperience:
    """Use the first source with a mandatory threshold, and honor fresh entry in any source."""
    sources = [unicodedata.normalize("NFKC", text) for text in (requirements, description, raw_text)]
    fresh = next((match for text in sources if (match := _FRESH.search(text))), None)
    preferred: JdExperience | None = None
    for text in sources:
        findings = _section(text)
        mandatory = [hit for hit in findings if not hit.is_preferred]
        if mandatory:
            # Each mandatory range contributes its lower bound. All requirements must hold.
            strongest = max(mandatory, key=lambda hit: hit.min_years or 0)
            return replace(strongest, accepts_fresh=fresh is not None)
        if preferred is None and findings:
            preferred = min(findings, key=lambda hit: hit.min_years or 0)
    if preferred is not None:
        return replace(preferred, accepts_fresh=fresh is not None)
    return JdExperience(accepts_fresh=fresh is not None, raw_snippet=fresh[0] if fresh else "")
