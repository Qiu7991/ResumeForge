# SPDX-License-Identifier: Apache-2.0
"""备选岗位批量评分任务：缺 JD 不中断整批、环境错误才收尾、单条失败继续。"""

from __future__ import annotations

from app.models.material import CANDIDATE_JOB_PENDING, CandidateJob
from app.services.job_hunt import candidate_score_task as task_mod
from app.services.job_hunt.candidate_score_task import CandidateScoreRunner
from app.services.job_hunt.scoring import SemanticScore


def _candidate(db, *, title: str, jd: str = "") -> CandidateJob:
    row = CandidateJob(
        title=title,
        company="示例公司",
        description=jd,
        status=CANDIDATE_JOB_PENDING,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _stub_scoring(monkeypatch, behaviours: dict[str, object]) -> list[str]:
    """按标题脚本化 score_texts 的行为，返回被评过的标题（按顺序）。"""
    called: list[str] = []

    async def fake_score_texts(
        db,
        *,
        title,
        company,
        city="",
        salary="",
        jd="",
        jd_experience=None,
        resume_id=None,
        compact=False,
    ):
        called.append(title)
        outcome = behaviours.get(title)
        if isinstance(outcome, Exception):
            raise outcome
        return SemanticScore(ok=True, total=70), "fake-model"

    monkeypatch.setattr(task_mod, "score_texts", fake_score_texts)
    return called


def _batch(db, monkeypatch, outcomes, wait=None):
    rows = [_candidate(db, title=str(i), jd="开发") for i in range(len(outcomes))]
    called = _stub_scoring(
        monkeypatch, {str(i): RuntimeError(error) for i, error in enumerate(outcomes) if error}
    )
    task_mod._write_task(db, task_mod.CandidateScoreTask(task_id="batch"))
    runner = CandidateScoreRunner() if wait is None else CandidateScoreRunner(wait=wait)
    runner._run("batch", [row.id for row in rows], None)
    db.expire_all()
    task = task_mod.get_candidate_score_task(db)
    assert task is not None
    return rows, called, task


def test_break_after_five_limits(db_session, monkeypatch):
    monkeypatch.setattr(task_mod, "_SCORE_CONCURRENCY", 1)
    waits = []
    rows, called, task = _batch(
        db_session, monkeypatch, [""] * 3 + ["HTTP 429"] * 8, lambda stop, s: waits.append(s)
    )
    assert len(called) == 8 and waits == [5, 10, 15, 20]
    assert task.status == "failed" and task.completed == 3
    assert task.failed == len(task.errors) == 5
    assert "剩余 3 条" in task.error and "剩余 3 条未评" in task.message
    assert all(row.score_total == 70 for row in rows[:3])
    assert all(not row.score_error for row in rows[8:])


def test_recover_after_two_successes(db_session, monkeypatch):
    waits = []
    _, called, task = _batch(
        db_session, monkeypatch, ["HTTP 429"] * 3 + [""] * 6, lambda stop, s: waits.append(s)
    )
    assert waits == [15] and len(called) == 9 and task.status == "completed"
    throttle = task_mod.ScoreThrottle(3)
    for detail, expected in [("HTTP 429", 1), ("", 1), ("", 3)]:
        throttle.record(detail)
        assert throttle.limit == expected


def test_mixed_failures_preserve_limit_count():
    detail = "评分失败：请求过于频繁或额度不足，请稍后重试（HTTP 429）（已自动重试 2 次）"
    throttle = task_mod.ScoreThrottle(3)
    for error in [detail, detail, "连接断开", detail, detail]:
        throttle.record(error)
        assert not throttle.tripped
    assert throttle.cooldown == 20
    throttle.record(detail)
    assert throttle.tripped


def test_inflight_success_clears_cooldown():
    throttle = task_mod.ScoreThrottle(3)
    throttle.record("HTTP 429")
    throttle.record("")
    assert throttle.cooldown == 0 and throttle.limit == 1
    throttle.record("")
    assert throttle.cooldown == 0 and throttle.limit == 3


def test_no_pause_when_all_candidates_attempted(db_session, monkeypatch):
    _, called, task = _batch(db_session, monkeypatch, ["HTTP 429"] * 5, lambda stop, s: None)
    assert len(called) == task.failed == 5 and task.status == "failed"
    assert "暂停" not in task.error + task.message
    assert "剩余 0 条" not in task.error + task.message


def test_cancel_cooldown(db_session, monkeypatch):
    _, called, task = _batch(db_session, monkeypatch, ["HTTP 429"] * 8, lambda stop, s: stop.set())
    assert len(called) == 3 and task.status == "cancelled"


def test_other_errors_do_not_throttle(db_session, monkeypatch):
    _, called, task = _batch(db_session, monkeypatch, ["timeout", "parse error"] * 4 + [""])
    assert len(called) == 9 and task.status == "completed"


def test_missing_jd_does_not_abort_the_batch(db_session, monkeypatch):
    """回归：第一条缺 JD 时必须跳过它继续评后面的，不能整批作废。

    实测过一次：11 条候选里第一条缺 JD，任务变成 requested=11 / failed=1 就结束，
    剩下 10 条一条都没评。
    """
    blank = _candidate(db_session, title="没 JD 的岗位", jd="")
    good1 = _candidate(db_session, title="有 JD 的岗位一", jd="负责后端开发。")
    good2 = _candidate(db_session, title="有 JD 的岗位二", jd="负责前端开发。")

    called = _stub_scoring(monkeypatch, {})
    runner = CandidateScoreRunner()
    runner._run(
        "task-1",
        [blank.id, good1.id, good2.id],
        None,
    )

    # 「没 JD 的岗位」不会进模型调用（直接判缺 JD），另外两条都评了。
    # **不比顺序**：并发评分下完成顺序不保证，比顺序的断言会随机红。
    assert sorted(called) == sorted(["有 JD 的岗位一", "有 JD 的岗位二"])
    db_session.expire_all()
    assert db_session.get(CandidateJob, blank.id).score_error.startswith("jd_missing")
    assert db_session.get(CandidateJob, good1.id).score_total == 70
    assert db_session.get(CandidateJob, good2.id).score_total == 70


def test_environment_error_marks_failed_when_nothing_scored(db_session, monkeypatch):
    """整批都没评成（例如没配模型）时任务标失败，且原因写进 task.error。

    并发评分（``_SCORE_CONCURRENCY``）之后不再"第一条失败就收尾"——多条同时在飞，
    已经在跑的那几条没必要中途掐掉。关键是**一条都没成功时要如实标失败**，
    不能让用户看到"完成"却没有任何分数。
    """
    first = _candidate(db_session, title="第一条", jd="职责 A。")
    second = _candidate(db_session, title="第二条", jd="职责 B。")

    from app.services.job_hunt.scoring_service import ScoringUnavailable

    _stub_scoring(
        monkeypatch,
        {
            "第一条": ScoringUnavailable("还没有配置大模型"),
            "第二条": ScoringUnavailable("还没有配置大模型"),
        },
    )
    # ``_run`` 的收尾依赖 task 快照存在（``_finish`` 按 task_id 找），
    # 直接调 _run 时要先把快照写进去——正常路径由 ``start()`` 负责这一步。
    task_mod._write_task(
        db_session,
        task_mod.CandidateScoreTask(task_id="task-2", status="running", requested=2),
    )
    runner = CandidateScoreRunner()
    runner._run("task-2", [first.id, second.id], None)

    db_session.expire_all()
    assert db_session.get(CandidateJob, first.id).score_total is None
    assert db_session.get(CandidateJob, second.id).score_total is None
    task = task_mod.get_candidate_score_task(db_session)
    assert task is not None
    assert task.status == "failed", "一条都没评成时不能标完成"
    assert "还没有配置大模型" in (task.error or "")


def test_each_model_failure_is_recorded_and_the_batch_continues(db_session, monkeypatch):
    broken = _candidate(db_session, title="会超时的", jd="职责 A。")
    tls_error = _candidate(db_session, title="TLS 报错的", jd="职责 B。")
    fine = _candidate(db_session, title="正常的", jd="职责 C。")

    from app.services.job_hunt.scoring_service import ScoringFailed

    called = _stub_scoring(
        monkeypatch,
        {"会超时的": ScoringFailed("网络超时"), "TLS 报错的": ScoringFailed("TLS 连接失败")},
    )
    task_mod._write_task(
        db_session,
        task_mod.CandidateScoreTask(task_id="task-3", status="running", requested=3),
    )
    runner = CandidateScoreRunner()
    runner._run("task-3", [broken.id, tls_error.id, fine.id], None)

    assert sorted(called) == sorted(["会超时的", "TLS 报错的", "正常的"])
    db_session.expire_all()
    for candidate, error in ((broken, "网络超时"), (tls_error, "TLS 连接失败")):
        failed_row = db_session.get(CandidateJob, candidate.id)
        assert failed_row is not None
        assert failed_row.score_total is None
        assert error in failed_row.score_error
    assert db_session.get(CandidateJob, fine.id).score_total == 70
    task = task_mod.get_candidate_score_task(db_session)
    assert task is not None
    assert task.status == "completed"
    assert task.completed == 1
    assert task.failed == len(task.errors) == 2
    assert task.error in {"网络超时", "TLS 连接失败"}
