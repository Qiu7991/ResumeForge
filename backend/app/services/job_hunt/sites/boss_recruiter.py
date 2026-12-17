# SPDX-License-Identifier: Apache-2.0
import re
from collections import defaultdict
from html.parser import HTMLParser

_ACTIVE = re.compile(
    r"在线|刚刚活跃|今日活跃|昨日活跃|本周活跃|本月活跃|\d+(?:日|周|个月)内活跃|半年前活跃|近半年活跃"
)
_ROOTS = {"job-boss-info", "boss-info-attr"}
_FIELDS = _ROOTS | {"name", "title", "boss-active-time", "boss-online-tag"}


class _RecruiterParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack: list[tuple[str, set[str], list[str]]] = []
        self.values: dict[str, list[str]] = defaultdict(list)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {
            "img",
            "br",
            "input",
            "hr",
            "link",
            "meta",
            "source",
            "wbr",
            "area",
            "base",
            "col",
            "embed",
            "param",
            "track",
        }:
            return
        classes = set((dict(attrs).get("class") or "").split()) & _FIELDS
        if self.stack or classes & _ROOTS:
            self.stack.append((tag, classes, []))

    def handle_data(self, data: str) -> None:
        for _, classes, parts in self.stack:
            if classes:
                parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if self.stack and self.stack[-1][0] == tag:
            _, classes, parts = self.stack.pop()
            value = "".join(parts).strip()
            if value:
                for key in classes:
                    self.values[key].append(value)


def parse_recruiter(html: str) -> dict[str, str]:
    parser = _RecruiterParser()
    parser.feed(html)
    fields = parser.values
    status = fields["boss-active-time"] or fields["boss-online-tag"]
    match = _ACTIVE.search(" ".join(fields["job-boss-info"] + fields["boss-info-attr"]))
    active = status[0] if status else match[0] if match else ""

    def clean(value: str) -> str:
        return _ACTIVE.sub("", value.replace(active, "") if active else value).strip()

    name = next((clean(n) for n in fields["name"] if clean(n)), "")
    title = next((clean(t) for t in fields["title"] if clean(t)), "")
    if not title:
        title = next((clean(t.rsplit("·", 1)[1]) for t in fields["boss-info-attr"] if "·" in t), "")
    return {"recruiter_name": name, "recruiter_title": title, "hr_active": active}
