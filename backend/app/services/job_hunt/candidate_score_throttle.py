# SPDX-License-Identifier: Apache-2.0
"""按评分完成顺序调整后续派发，仅由任务主线程更新。"""

import re


def is_rate_limited(detail: str) -> bool:
    return re.search(r"\bHTTP\s+429\b", detail, re.IGNORECASE) is not None


class ScoreThrottle:
    def __init__(self, concurrency: int) -> None:
        self.concurrency = self.limit = concurrency
        self.cooldown = 0
        self._limited = self._successes = 0

    @property
    def tripped(self) -> bool:
        return self._limited >= 5

    def record(self, detail: str) -> None:
        if self.tripped:
            return
        if is_rate_limited(detail):
            self.limit = 1
            self._limited += 1
            self.cooldown = 5 * self._limited
            self._successes = 0
        elif detail:
            self._successes = 0
        else:
            self._limited = self.cooldown = 0
            self._successes += 1
            if self._successes >= 2:
                self.limit = self.concurrency
