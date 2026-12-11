# SPDX-License-Identifier: Apache-2.0
"""Company quota follows the result of the first application attempt."""

import pytest
from app.models.apply import (
    FAILURE_JOB_CLOSED,
    FAILURE_SELECTOR_INVALID,
    FAILURE_SITE_UNSUPPORTED,
    FAILURE_UNCONFIRMED,
    ApplyTaskItem,
)
from test_apply_task_runner import FakeAdapter, _item_statuses, _runner, _setup_task, _wait


@pytest.mark.parametrize(
    ("category", "statuses", "calls"),
    [
        (FAILURE_JOB_CLOSED, ["skipped", "success"], 2),
        (FAILURE_SITE_UNSUPPORTED, ["failed", "success"], 2),
        (FAILURE_UNCONFIRMED, ["failed", "skipped"], 1),
        (FAILURE_SELECTOR_INVALID, ["failed", "skipped"], 1),
    ],
)
def test_company_quota_after_site_failure(
    db_session, category: str, statuses: list[str], calls: int
):
    task = _setup_task(
        db_session, 2, companies=["Example Company", "Example Company"], skip_same_company=True
    )
    adapter = FakeAdapter(fail_categories=[category, None])
    runner = _runner(adapter)

    runner.start(task.id)
    _wait(runner)

    assert _item_statuses(db_session, task.id) == statuses
    assert adapter.calls == calls


def test_company_quota_after_greeting_skip(db_session):
    task = _setup_task(
        db_session,
        2,
        companies=["Example Company", "Example Company"],
        skip_same_company=True,
        require_greeting_review=True,
    )
    second = db_session.query(ApplyTaskItem).filter_by(task_id=task.id, sort_order=1).one()
    second.greeting = "Example greeting"
    second.greeting_confirmed = True
    db_session.commit()
    adapter = FakeAdapter()
    runner = _runner(adapter)

    runner.start(task.id)
    _wait(runner)

    db_session.expire_all()
    assert _item_statuses(db_session, task.id) == ["skipped", "success"]
    assert adapter.calls == 1
