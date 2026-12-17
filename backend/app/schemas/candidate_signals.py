# SPDX-License-Identifier: Apache-2.0
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class CandidateSignals(BaseModel):
    recruiter_name: str = ""
    recruiter_title: str = ""
    recruiter_kind: Literal["decision_maker", "recruiter", ""] = ""
    hr_active: str = ""
    seen_count: int = 0
    seen_days: int = 0
    first_seen_at: datetime | None = None
    repeat_active_warning: bool = False
