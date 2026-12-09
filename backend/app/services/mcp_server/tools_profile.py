# SPDX-License-Identifier: Apache-2.0
from typing import Any

from sqlalchemy.orm import Session

from ...models.assistant_memory import MEMORY_STATUS_ACTIVE
from ..assistant.memory import list_memories
from ..job_preference_service import list_active_preferences
from ..profile.group_scope import ProfileScope
from ..profile.profile_reader import load_consumed_profile
from ..profile.workspace_bootstrap import active_section_keys
from .inputs import ToolInput
from .privacy import is_sensitive_field


def get_profile_and_portrait(db: Session, _args: ToolInput) -> dict[str, Any]:
    # Resolve the active sections without the workspace bootstrap, which can commit repairs.
    keys = tuple(active_section_keys(db))
    profile = load_consumed_profile(db, ProfileScope("", "", False, keys, keys, 0))
    sections = []
    for section in profile.sections.values():
        if is_sensitive_field(section.name):
            continue
        fields = {
            field.field_id: field
            for field in section.fields
            if field.llm_allowed
            and not field.private
            and not field.material_only
            and not is_sensitive_field(field.key)
            and not is_sensitive_field(field.label)
        }
        entries = []
        for entry in section.entries:
            values = {
                field_id: value for field_id, value in entry.values.items() if field_id in fields
            }
            if values:
                entries.append({"id": entry.entry_id, "values": values})
        if entries:
            sections.append(
                {
                    "key": section.key,
                    "name": section.name,
                    "fields": {field_id: field.label for field_id, field in fields.items()},
                    "entries": entries,
                }
            )
    return {
        "profile": sections,
        "portrait": [
            {"kind": row.kind, "key": row.key, "value": row.value}
            for row in list_memories(db, status=MEMORY_STATUS_ACTIVE)
            if not is_sensitive_field(row.key)
        ],
        "preferences": [
            {"kind": row.kind, "value": row.value, "note": row.note}
            for row in list_active_preferences(db)
        ],
    }
