# SPDX-License-Identifier: Apache-2.0

from alembic import command
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from app.database_migrations import build_alembic_config
from sqlalchemy import create_engine, inspect
from tests.migration_refs import (
    BASELINE_REVISION,
    alembic_version_of,
    head_revision,
    prior_revision,
)

_TABLE = "candidate_job"
_SIGNALS = {"skip_similar_dedup", "recruiter_name", "recruiter_title", "hr_active"}


def test_candidate_signals_upgrade_downgrade_and_repeat(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'signals.db').as_posix()}")
    config = build_alembic_config(engine)
    previous = prior_revision("_candidate_hunt_signals")
    migration = next(
        rev
        for rev in ScriptDirectory.from_config(config).walk_revisions()
        if rev.revision.endswith("_candidate_hunt_signals")
    )
    assert migration is not None
    try:
        command.upgrade(config, BASELINE_REVISION)
        command.upgrade(config, previous)
        before = {column["name"] for column in inspect(engine).get_columns(_TABLE)}
        command.upgrade(config, head_revision())
        assert alembic_version_of(engine) == head_revision()
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            migration.module.upgrade()
            after = {column["name"] for column in inspect(connection).get_columns(_TABLE)}
            assert after == before | _SIGNALS
        command.downgrade(config, previous)
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            migration.module.downgrade()
            after = {column["name"] for column in inspect(connection).get_columns(_TABLE)}
            assert after == before
    finally:
        engine.dispose()


def test_candidate_signals_handle_missing_table_and_backfill_defaults():
    engine = create_engine("sqlite://")
    config = build_alembic_config(engine)
    migration = next(
        rev
        for rev in ScriptDirectory.from_config(config).walk_revisions()
        if rev.revision.endswith("_candidate_hunt_signals")
    )
    assert migration is not None
    try:
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            migration.module.upgrade()
            migration.module.downgrade()
            assert not inspect(connection).has_table(_TABLE)
            connection.exec_driver_sql("CREATE TABLE candidate_job (id INTEGER PRIMARY KEY)")
            connection.exec_driver_sql("INSERT INTO candidate_job (id) VALUES (1)")
            migration.module.upgrade()
            assert connection.exec_driver_sql(
                "SELECT skip_similar_dedup, recruiter_name, recruiter_title, hr_active "
                "FROM candidate_job"
            ).one() == (0, "", "", "")
            migration.module.upgrade()
            migration.module.downgrade()
            migration.module.downgrade()
            assert connection.exec_driver_sql("SELECT * FROM candidate_job").one() == (1,)
    finally:
        engine.dispose()
