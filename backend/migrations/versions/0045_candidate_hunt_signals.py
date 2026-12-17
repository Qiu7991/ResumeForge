# SPDX-License-Identifier: Apache-2.0
"""Store candidate collection signals and explicit staging decisions."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0045_candidate_hunt_signals"
down_revision: str | Sequence[str] | None = "0044_queue_closed_alternatives"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "candidate_job"
_TEXT_COLUMNS = ("recruiter_name", "recruiter_title", "hr_active")


def _columns() -> set[str]:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(_TABLE):
        return set()
    return {column["name"] for column in inspector.get_columns(_TABLE)}


def upgrade() -> None:
    columns = _columns()
    if not columns:
        return
    if "skip_similar_dedup" not in columns:
        op.add_column(
            _TABLE,
            sa.Column(
                "skip_similar_dedup", sa.Boolean(), nullable=False, server_default=sa.false()
            ),
        )
    for name in _TEXT_COLUMNS:
        if name not in columns:
            op.add_column(_TABLE, sa.Column(name, sa.String(64), nullable=False, server_default=""))


def downgrade() -> None:
    columns = _columns()
    for name in (*_TEXT_COLUMNS, "skip_similar_dedup"):
        if name in columns:
            op.drop_column(_TABLE, name)
