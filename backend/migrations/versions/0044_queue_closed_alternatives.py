# SPDX-License-Identifier: Apache-2.0
"""Store probes for closed apply queue targets."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0044_queue_closed_alternatives"
down_revision: str | Sequence[str] | None = "0043_job_folders"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "apply_queue_item"
_COLUMN = "closed_alternatives"


def _columns() -> set[str] | None:
    inspector = sa.inspect(op.get_bind())
    if _TABLE not in inspector.get_table_names():
        return None
    return {column["name"] for column in inspector.get_columns(_TABLE)}


def upgrade() -> None:
    columns = _columns()
    if columns is not None and _COLUMN not in columns:
        op.add_column(_TABLE, sa.Column(_COLUMN, sa.JSON(), nullable=False, server_default="{}"))


def downgrade() -> None:
    columns = _columns()
    if columns is not None and _COLUMN in columns:
        op.drop_column(_TABLE, _COLUMN)
