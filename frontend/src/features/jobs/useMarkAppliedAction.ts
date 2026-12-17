// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { useRef, useState } from "react";
import { markAppliedJob, type MarkAppliedJobResult } from "../../api/jobs";
import { t } from "../../i18n";

export function useMarkAppliedAction(onMarked?: (result: MarkAppliedJobResult) => void) {
  const { message } = App.useApp();
  const inFlight = useRef(new Set<number>());
  const [pending, setPending] = useState<ReadonlySet<number>>(() => new Set());

  async function mark(jobId: number) {
    if (inFlight.current.has(jobId)) return;
    inFlight.current.add(jobId);
    setPending(new Set(inFlight.current));
    try {
      const result = await markAppliedJob(jobId);
      onMarked?.(result);
      message.success(t("jobTable.markApplied.done"));
    } catch {
      message.error(t("jobTable.markApplied.error"));
    } finally {
      inFlight.current.delete(jobId);
      setPending(new Set(inFlight.current));
    }
  }

  return { mark, pending };
}
