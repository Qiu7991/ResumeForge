# SPDX-License-Identifier: Apache-2.0
"""Exercise the Alembic revision with legacy data and a partial schema."""

from alembic import command
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from app.database_migrations import build_alembic_config, run_database_migrations
from sqlalchemy import create_engine, inspect
from tests.migration_refs import alembic_version_of, head_revision, prior_revision

_LEGACY_JOB = """
    INSERT INTO job (id, title, company, location, salary, job_type, description,
        requirements, additional_info, keywords, source, source_url, posted_at,
        status, note, favorite, created_at, updated_at)
    VALUES (17, 'Legacy search phrase', '', '', '', '', '', '', '', '[]', '', '', '',
        'open', '', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
"""


def _revision(config):
    script = ScriptDirectory.from_config(config)
    return next(item for item in script.walk_revisions() if item.revision.endswith("_job_folders"))


def _assert_folder_schema(connection):
    schema = inspect(connection)
    assert {column["name"] for column in schema.get_columns("job_folder")} == {
        "id",
        "name",
        "sort_order",
        "created_at",
        "updated_at",
    }
    assert schema.get_unique_constraints("job_folder")[0]["column_names"] == ["name"]
    folder_column = next(
        column for column in schema.get_columns("job") if column["name"] == "folder_id"
    )
    assert folder_column["nullable"]
    assert any(index["column_names"] == ["folder_id"] for index in schema.get_indexes("job"))
    folder_fk = next(
        fk for fk in schema.get_foreign_keys("job") if fk["constrained_columns"] == ["folder_id"]
    )
    assert folder_fk["referred_table"] == "job_folder"
    assert folder_fk["options"]["ondelete"] == "SET NULL"


def test_round_trip_keeps_old_jobs_references_and_fts(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'round-trip.db').as_posix()}")
    config = build_alembic_config(engine)
    prior = prior_revision("_job_folders")
    try:
        command.upgrade(config, prior)
        with engine.begin() as connection:
            connection.exec_driver_sql(_LEGACY_JOB)
            connection.exec_driver_sql(
                "CREATE TABLE saved_job_link (job_id INTEGER REFERENCES job(id))"
            )
            connection.exec_driver_sql("INSERT INTO saved_job_link VALUES (17)")

        run_database_migrations(engine, backup=False)
        assert alembic_version_of(engine) == head_revision()
        with engine.begin() as connection:
            _assert_folder_schema(connection)
            assert connection.exec_driver_sql("SELECT folder_id FROM job WHERE id = 17").one() == (
                None,
            )
            connection.exec_driver_sql(
                "INSERT INTO job_folder VALUES (4, 'Reviewed', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            )
            connection.exec_driver_sql(
                "UPDATE job SET title = 'Updated search phrase', folder_id = 4 WHERE id = 17"
            )
            assert (
                connection.exec_driver_sql(
                    "SELECT rowid FROM search_fts_job WHERE search_fts_job MATCH 'Updated'"
                ).scalar_one()
                == 17
            )
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []

        command.downgrade(config, prior)
        assert "job_folder" not in inspect(engine).get_table_names()
        assert "folder_id" not in {col["name"] for col in inspect(engine).get_columns("job")}
        with engine.begin() as connection:
            connection.exec_driver_sql("UPDATE job SET title = 'After downgrade' WHERE id = 17")
            assert (
                connection.exec_driver_sql(
                    "SELECT rowid FROM search_fts_job WHERE search_fts_job MATCH 'downgrade'"
                ).scalar_one()
                == 17
            )
            assert (
                connection.exec_driver_sql("SELECT job_id FROM saved_job_link").scalar_one() == 17
            )
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        command.upgrade(config, head_revision())
        with engine.connect() as connection:
            _assert_folder_schema(connection)
            assert connection.exec_driver_sql("SELECT folder_id FROM job").one() == (None,)
    finally:
        engine.dispose()


def test_upgrade_and_downgrade_can_repeat_on_partial_schema():
    engine = create_engine("sqlite://")
    script = _revision(build_alembic_config(engine)).module
    try:
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            script.upgrade()
            script.upgrade()
            assert "job_folder" in inspect(connection).get_table_names()
            connection.exec_driver_sql(
                "CREATE TABLE job (id INTEGER PRIMARY KEY, folder_id INTEGER)"
            )
            connection.exec_driver_sql("INSERT INTO job VALUES (17, 99)")
            script.upgrade()
            script.upgrade()
            _assert_folder_schema(connection)
            assert connection.exec_driver_sql("SELECT folder_id FROM job").one() == (None,)
            connection.exec_driver_sql("DROP TABLE job_folder")
            connection.exec_driver_sql("UPDATE job SET folder_id = 99")
            script.upgrade()
            _assert_folder_schema(connection)
            assert connection.exec_driver_sql("SELECT folder_id FROM job").one() == (None,)
            connection.exec_driver_sql("DROP TABLE job_folder")
            script.downgrade()
            script.downgrade()
            assert "job_folder" not in inspect(connection).get_table_names()
            assert connection.exec_driver_sql("SELECT * FROM job").one() == (17,)
    finally:
        engine.dispose()
