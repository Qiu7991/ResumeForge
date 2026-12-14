// SPDX-License-Identifier: Apache-2.0
/**
 * Collect-task driver: start a background collect job, poll progress, pause/resume/stop.
 *
 * Why polling instead of SSE: a collect run lasts seconds to a couple of minutes and the
 * page already polls other things. A 1s interval is cheap and survives page reloads of
 * the panel; streaming would add a second transport for no real gain.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "../api/client";
import {
  controlCollectTask,
  getActiveCollectTask,
  getCollectTask,
  getCollectTaskResult,
  startCollectTask,
} from "../api/jobHunt";
import type { CollectTaskSnapshot, JobHuntStub } from "../types/jobHunt";

const POLL_MS = 1000;
const LAST_TASK_KEY = "aiJobs.lastCollectTask";

function rememberTask(taskId: string | null) {
  try {
    if (taskId === null) window.sessionStorage.removeItem(LAST_TASK_KEY);
    else window.sessionStorage.setItem(LAST_TASK_KEY, taskId);
  } catch {
    // Collection still works when storage is unavailable.
  }
}

export interface CollectRunState {
  task: CollectTaskSnapshot | null;
  stubs: JobHuntStub[];
  error: string;
  starting: boolean;
}

const INITIAL: CollectRunState = { task: null, stubs: [], error: "", starting: false };

export function useCollectTask() {
  const [state, setState] = useState<CollectRunState>(INITIAL);
  const timer = useRef<number | null>(null);
  const revision = useRef(0);

  const stopPolling = useCallback(() => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      revision.current += 1;
      stopPolling();
    },
    [stopPolling],
  );

  const finish = useCallback(
    async (taskId: string, version: number) => {
      stopPolling();
      const result = await getCollectTaskResult(taskId);
      if (revision.current === version) {
        setState((prev) => ({ ...prev, stubs: result.stubs }));
      }
    },
    [stopPolling],
  );

  const poll = useCallback(
    async (taskId: string, version: number) => {
      const activeTimer = timer.current;
      try {
        const snapshot = await getCollectTask(taskId);
        if (revision.current !== version || timer.current !== activeTimer) return;
        setState((prev) => ({ ...prev, task: snapshot, error: "" }));
        if (snapshot.finished) await finish(taskId, version);
      } catch (err) {
        if (revision.current !== version) return;
        stopPolling();
        setState((prev) => ({ ...prev, error: err instanceof Error ? err.message : String(err) }));
      }
    },
    [finish, stopPolling],
  );

  const watch = useCallback(
    (taskId: string, version: number) => {
      timer.current = window.setInterval(() => void poll(taskId, version), POLL_MS);
    },
    [poll],
  );

  const start = useCallback(
    // 参数类型直接取自 API 层：这里再列一遍字段，新增一个（如 persist/auto_score）
    // 就会出现"页面传了、hook 类型不认"的编译错误——本来是一处改动的活变成两处。
    async (payload: Parameters<typeof startCollectTask>[0]) => {
      const version = ++revision.current;
      stopPolling();
      rememberTask(null);
      setState({ ...INITIAL, starting: true });
      try {
        const task = await startCollectTask(payload);
        if (revision.current !== version) return;
        rememberTask(task.task_id);
        setState({ task, stubs: [], error: "", starting: false });
        if (task.finished) await finish(task.task_id, version);
        else watch(task.task_id, version);
      } catch (err) {
        if (revision.current !== version) return;
        setState((prev) => ({
          ...prev,
          starting: false,
          error: err instanceof Error ? err.message : String(err),
        }));
      }
    },
    [finish, stopPolling, watch],
  );

  const control = useCallback(
    async (action: "pause" | "resume" | "stop") => {
      const taskId = state.task?.task_id;
      if (!taskId) return;
      const version = revision.current;
      try {
        const snapshot = await controlCollectTask(taskId, action);
        if (revision.current !== version) return;
        setState((prev) => ({ ...prev, task: snapshot, error: "" }));
        if (snapshot.finished) await finish(taskId, version);
      } catch (err) {
        if (revision.current !== version) return;
        setState((prev) => ({ ...prev, error: err instanceof Error ? err.message : String(err) }));
      }
    },
    [finish, state.task?.task_id],
  );

  const clear = useCallback(() => {
    revision.current += 1;
    stopPolling();
    rememberTask(null);
    setState(INITIAL);
  }, [stopPolling]);

  /** Restore the current collection, or the last completed run in this tab. */
  const restore = useCallback(async () => {
    const version = revision.current;
    try {
      const active = await getActiveCollectTask();
      if (revision.current !== version) return;

      const taskId = active.active ? active.task_id : window.sessionStorage.getItem(LAST_TASK_KEY);
      if (!taskId) return;
      const task = active.active ? (active as CollectTaskSnapshot) : await getCollectTask(taskId);
      const result = task.finished ? await getCollectTaskResult(taskId) : null;
      if (revision.current !== version) return;
      rememberTask(taskId);
      setState({ ...INITIAL, task, stubs: result?.stubs ?? [] });
      if (!task.finished) watch(taskId, version);
    } catch (err) {
      if (revision.current === version && err instanceof ApiError && err.status === 404) {
        rememberTask(null);
      }
    }
  }, [watch]);

  return { state, start, control, clear, restore };
}
