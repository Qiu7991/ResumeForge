# SPDX-License-Identifier: Apache-2.0
"""Dataset-local scoring preference, stored in the existing settings table."""

import json

from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from ...models.setting import AppSetting
from .experience_requirement import DEFAULT_MAX_ACCEPTABLE_YEARS

_KEY = "job_hunt_max_acceptable_years"


def read_max_acceptable_years(db: Session) -> int | None:
    row = db.get(AppSetting, _KEY)
    if row is not None and row.value in {"0", "1", "2", "3", "null"}:
        return json.loads(row.value)
    return DEFAULT_MAX_ACCEPTABLE_YEARS


def save_max_acceptable_years(db: Session, years: int | None) -> None:
    value = json.dumps(years)
    db.execute(
        insert(AppSetting)
        .values(key=_KEY, value=value)
        .on_conflict_do_update(index_elements=[AppSetting.key], set_={"value": value})
    )
    db.commit()
