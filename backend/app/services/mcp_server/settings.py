# SPDX-License-Identifier: Apache-2.0
import json

from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from ...models.setting import AppSetting

_ENABLED_KEY = "mcp_server_enabled"


def is_enabled(db: Session) -> bool:
    row = db.get(AppSetting, _ENABLED_KEY)
    return row is not None and row.value == "true"


def save_enabled(db: Session, enabled: bool) -> None:
    value = json.dumps(enabled)
    db.execute(
        insert(AppSetting)
        .values(key=_ENABLED_KEY, value=value)
        .on_conflict_do_update(index_elements=[AppSetting.key], set_={"value": value})
    )
    db.commit()
