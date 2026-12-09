// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import {
  createCollectTask,
  getCollectTaskDetail,
  getCurrentTask,
  pauseTask,
  resumeTask,
  stopTask,
} from "../../api/apply";
import { isInterestCollectTask } from "../../features/apply/collect/collectTaskSummary";
import { saveCollectConfig } from "../../features/apply/collect/saveCollectConfig";
import { isActiveTaskStatus, useTaskPolling } from "../../hooks/useTaskPolling";
import type { ApplyTask, CollectConfig } from "../../types";

export type InterestSettings = Pick<
  CollectConfig,
  | "per_task_limit"
  | "interest_scan_limit"
  | "interest_max_pages"
  | "interval_seconds"
  | "interval_jitter_seconds"
>;

const handlers = { pause: pauseTask, resume: resumeTask, stop: stopTask };

export function useInterestCollectTask(enabled: boolean, onFinished: () => void) {
  const [task, setTask] = useState<ApplyTask | null>(null);
  const [starting, setStarting] = useState(false);
  const polling = useTaskPolling(getCollectTaskDetail, task?.id ?? null);
  const current = polling.detail ?? task;
  const active = Boolean(current && isActiveTaskStatus(current.status) && !polling.notFound);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void getCurrentTask()
      .then((currentTask) => {
        if (!cancelled && currentTask && isInterestCollectTask(currentTask)) {
          setTask((previous) => previous ?? currentTask);
        }
      })
      .catch(() => {
        // A failed restore still allows starting a new run.
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const finishedId = current && !isActiveTaskStatus(current.status) ? current.id : null;
  useEffect(() => {
    if (finishedId !== null) onFinished();
  }, [finishedId, onFinished]);

  const start = async (settings: InterestSettings) => {
    setStarting(true);
    try {
      await saveCollectConfig({ ...settings, source: "interest" });
      setTask(await createCollectTask());
    } finally {
      setStarting(false);
    }
  };

  const control = async (action: keyof typeof handlers) => {
    if (!task) return;
    setTask(await handlers[action](task.id));
    await polling.refresh();
  };

  return { task: current, active, starting, start, control, ...polling };
}
