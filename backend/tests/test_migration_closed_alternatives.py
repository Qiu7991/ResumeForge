# SPDX-License-Identifier: Apache-2.0

from alembic import command
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from app.database_migrations import build_alembic_config, run_database_migrations
from sqlalchemy import create_engine, inspect
from tests.migration_refs import alembic_version_of, head_revision, prior_revision

_SUFFIX = "_queue_closed_alternatives"
_TABLE = "apply_queue_item"
_COLUMN = "closed_alternatives"


def test_migration_backfills_existing_row_and_keeps_queue_schema_on_downgrade(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'alternatives.db').as_posix()}")
    config = build_alembic_config(engine)
    previous = prior_revision(_SUFFIX)
    try:
        command.upgrade(config, previous)
        tables = set(inspect(engine).get_table_names())
        with engine.begin() as connection:
            before = inspect(connection)
            indexes = before.get_indexes(_TABLE)
            foreign_keys = before.get_foreign_keys(_TABLE)
            connection.exec_driver_sql(
                "INSERT INTO apply_queue_item "
                "(id, job_title, company, greeting, sort_order, status, created_at, updated_at) "
                "VALUES (17, 'Platform engineer', 'Example', 'Example greeting', 0, 'skipped', "
                "CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            )

        run_database_migrations(engine, backup=False, repair_schema=False)
        assert alembic_version_of(engine) == head_revision()
        assert set(inspect(engine).get_table_names()) == tables
        with engine.connect() as connection:
            assert connection.exec_driver_sql(
                "SELECT greeting, closed_alternatives FROM apply_queue_item WHERE id = 17"
            ).one() == ("Example greeting", "{}")

        command.downgrade(config, previous)
        with engine.connect() as connection:
            after = inspect(connection)
            assert _COLUMN not in {column["name"] for column in after.get_columns(_TABLE)}
            assert after.get_indexes(_TABLE) == indexes
            assert after.get_foreign_keys(_TABLE) == foreign_keys
            assert (
                connection.exec_driver_sql(
                    "SELECT greeting FROM apply_queue_item WHERE id = 17"
                ).scalar_one()
                == "Example greeting"
            )
    finally:
        engine.dispose()


def test_migration_is_idempotent_with_present_or_missing_queue_table():
    engine = create_engine("sqlite://")
    config = build_alembic_config(engine)
    migration = next(
        revision.module
        for revision in ScriptDirectory.from_config(config).walk_revisions()
        if revision.revision.endswith(_SUFFIX)
    )
    try:
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            migration.upgrade()
            migration.downgrade()
            assert not inspect(connection).has_table(_TABLE)

            connection.exec_driver_sql("CREATE TABLE apply_queue_item (id INTEGER PRIMARY KEY)")
            migration.upgrade()
            migration.upgrade()
            assert [column["name"] for column in inspect(connection).get_columns(_TABLE)] == [
                "id",
                _COLUMN,
            ]
            migration.downgrade()
            migration.downgrade()
            assert [column["name"] for column in inspect(connection).get_columns(_TABLE)] == ["id"]
    finally:
        engine.dispose()
