// SPDX-License-Identifier: Apache-2.0
/**
 * 备选岗位列表 + 评分任务轮询（AI 求职页专用）。
 *
 * 为什么单独一个 hook：这里有两件互相牵动的事——
 *
 * 1. **候选列表**是「导入 / 已评分」两个真实计数的来源，也是候选面板的数据源；
 * 2. **评分任务**在后台跑，跑完（或进度推进）要重拉列表才能看到分数出现。
 *
 * 放在组件里各写一遍 `useEffect` 会漏掉"任务刚结束就重拉"这类衔接。收在一处，
 * 挂载时查询一次后台任务，之后只在任务还在跑时持续轮询。
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { getCandidateScoreTask, listCandidateJobs } from "../api/candidateJob";
import type { CandidateJobSort } from "../api/candidateJob";
import type { CandidateScoreTask } from "../api/candidateJob";
import type { CandidateJob } from "../types";

/** 评分任务轮询间隔（与投递台其它轮询同量级，1.5s 足够且不吵）。 */
const SCORE_POLL_MS = 1500;

export interface CandidatesState {
  data: CandidateJob[];
  loading: boolean;
  error: string;
  /** 当前评分任务快照；没有任务时为 null。 */
  scoreTask: CandidateScoreTask | null;
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface CandidatesOptions {
  fetchList?: boolean;
  onScoreFinished?: () => void;
}

export function useCandidates(
  sort: CandidateJobSort = "created_desc",
  { fetchList = true, onScoreFinished }: CandidatesOptions = {},
) {
  const [state, setState] = useState<CandidatesState>({
    data: [],
    loading: false,
    error: "",
    scoreTask: null,
  });
  const timer = useRef<number | null>(null);

  const refresh = useCallback(async (): Promise<CandidateJob[]> => {
    if (!fetchList) return [];
    setState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const rows = await listCandidateJobs({ status: "pending", sort });
      setState((prev) => ({ ...prev, data: rows, loading: false }));
      return rows;
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, error: toMessage(error) }));
      return [];
    }
  }, [fetchList, sort]);

  const stopPolling = useCallback(() => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const pollScoreTask = useCallback(async () => {
    const activeTimer = timer.current;
    try {
      const task = await getCandidateScoreTask();
      if (activeTimer === null || timer.current !== activeTimer) return;
      setState((prev) => ({ ...prev, scoreTask: task }));
      if (task.running) return;
      // 任务收敛：停轮询并重拉一次列表——分数是这一轮才写进去的。
      stopPolling();
      onScoreFinished?.();
      await refresh();
    } catch {
      // 轮询失败不该让页面报错：下一次 tick 再试，或由用户手动刷新。
    }
  }, [onScoreFinished, refresh, stopPolling]);

  const scheduleScorePoll = useCallback(() => {
    if (timer.current !== null) return false;
    timer.current = window.setInterval(() => void pollScoreTask(), SCORE_POLL_MS);
    return true;
  }, [pollScoreTask]);

  /** 开始轮询评分任务（采集后自动评分，或用户手动点评分时调用）。 */
  const watchScoreTask = useCallback(() => {
    if (scheduleScorePoll()) void pollScoreTask();
  }, [scheduleScorePoll, pollScoreTask]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    void getCandidateScoreTask()
      .then((task) => {
        if (cancelled || !task.running || !scheduleScorePoll()) return;
        setState((prev) => ({ ...prev, scoreTask: task }));
      })
      .catch(() => {
        // An unavailable status check does not block the job hunt.
      });
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [scheduleScorePoll, stopPolling]);

  return { ...state, refresh, watchScoreTask, stopPolling };
}
