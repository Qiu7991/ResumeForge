// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { useCallback, useMemo, useRef, useState } from "react";
import type { JobFolder } from "../../api/jobFolders";
import { updateJob } from "../../api/jobs";
import { t } from "../../i18n";
import type { Job } from "../../types";
import { createJobFolderDrag } from "./jobFolderDrag";

const EMPTY_FOLDERS: readonly JobFolder[] = [];

export function useJobFolders(
  items: readonly JobFolder[] | undefined,
  loading: boolean,
  onMoved: (job: Job, source?: "detail") => Promise<boolean>,
) {
  const { message } = App.useApp();
  const [movingJobId, setMovingJobId] = useState<number | null>(null);
  const [drag] = useState(createJobFolderDrag);
  const moving = useRef(false);
  const moveJob = useCallback(
    async (id: number, folderId: number | null, source?: "detail") => {
      if (moving.current) return;
      moving.current = true;
      setMovingJobId(id);
      try {
        const job = await updateJob(id, { folder_id: folderId });
        const hasFeedback = await onMoved(job, source);
        if (!hasFeedback) message.success(t("jobFolders.moved", { count: 1 }));
      } catch {
        message.error(t("jobFolders.moveFailed"));
      } finally {
        moving.current = false;
        setMovingJobId(null);
      }
    },
    [message, onMoved],
  );

  return useMemo(
    () => ({
      items: items ?? EMPTY_FOLDERS,
      loading,
      available: items !== undefined && !loading,
      drag,
      movingJobId,
      moveJob,
    }),
    [items, loading, drag, movingJobId, moveJob],
  );
}
