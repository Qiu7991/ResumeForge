# SPDX-License-Identifier: Apache-2.0
"""Add manually managed folders to the job board."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0043_job_folders"
down_revision: str | Sequence[str] | None = "0042_candidate_job_score"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_FOLDER_TABLE = "job_folder"
_JOB_TABLE = "job"
_COLUMN = "folder_id"
_INDEX = "ix_job_folder_id"
_FK = "fk_job_folder_id_job_folder"
_NAMING = {"fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s"}


def _job_triggers() -> list[str]:
    connection = op.get_bind()
    if connection.dialect.name != "sqlite":
        return []
    return list(
        connection.exec_driver_sql(
            "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? ORDER BY name",
            (_JOB_TABLE,),
        ).scalars()
    )


def _restore_triggers(triggers: list[str]) -> None:
    for ddl in triggers:
        op.get_bind().exec_driver_sql(ddl)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = inspector.get_table_names()
    folder_was_missing = _FOLDER_TABLE not in tables
    if folder_was_missing:
        op.create_table(
            _FOLDER_TABLE,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(64), nullable=False),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("name"),
        )
    if _JOB_TABLE not in tables:
        return

    has_column = any(column["name"] == _COLUMN for column in inspector.get_columns(_JOB_TABLE))
    foreign_keys = [
        fk
        for fk in inspector.get_foreign_keys(_JOB_TABLE)
        if fk["constrained_columns"] == [_COLUMN]
    ]
    has_folder_fk = any(
        fk["referred_table"] == _FOLDER_TABLE
        and fk["referred_columns"] == ["id"]
        and fk["options"].get("ondelete") == "SET NULL"
        for fk in foreign_keys
    )
    if has_column and (folder_was_missing or not has_folder_fk):
        op.execute(
            "UPDATE job SET folder_id = NULL WHERE folder_id IS NOT NULL "
            "AND NOT EXISTS (SELECT 1 FROM job_folder WHERE job_folder.id = job.folder_id)"
        )
    if not has_folder_fk:
        # SQLite drops the job search triggers along with the old table during a batch rebuild.
        triggers = _job_triggers()
        with op.batch_alter_table(
            _JOB_TABLE, naming_convention=_NAMING, reflect_kwargs={"resolve_fks": False}
        ) as batch:
            if not has_column:
                batch.add_column(sa.Column(_COLUMN, sa.Integer(), nullable=True))
            for fk in foreign_keys:
                name = fk["name"] or f"fk_job_folder_id_{fk['referred_table']}"
                batch.drop_constraint(name, type_="foreignkey")
            batch.create_foreign_key(_FK, _FOLDER_TABLE, [_COLUMN], ["id"], ondelete="SET NULL")
        _restore_triggers(triggers)

    if not any(index["name"] == _INDEX for index in inspector.get_indexes(_JOB_TABLE)):
        op.create_index(_INDEX, _JOB_TABLE, [_COLUMN])


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = inspector.get_table_names()
    if _JOB_TABLE in tables and any(
        column["name"] == _COLUMN for column in inspector.get_columns(_JOB_TABLE)
    ):
        triggers = _job_triggers()
        with op.batch_alter_table(
            _JOB_TABLE, naming_convention=_NAMING, reflect_kwargs={"resolve_fks": False}
        ) as batch:
            for fk in inspector.get_foreign_keys(_JOB_TABLE):
                if fk["constrained_columns"] == [_COLUMN]:
                    name = fk["name"] or f"fk_job_folder_id_{fk['referred_table']}"
                    batch.drop_constraint(name, type_="foreignkey")
            for index in inspector.get_indexes(_JOB_TABLE):
                if _COLUMN in index["column_names"]:
                    batch.drop_index(index["name"])
            batch.drop_column(_COLUMN)
        _restore_triggers(triggers)
    if _FOLDER_TABLE in tables:
        op.drop_table(_FOLDER_TABLE)
