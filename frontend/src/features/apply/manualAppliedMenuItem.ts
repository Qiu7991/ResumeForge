// SPDX-License-Identifier: Apache-2.0
import type { RowMenuItem } from "../../components/common/rowActionMenu";
import { t } from "../../i18n";
import type { ApplyQueueItem } from "../../types";
import type { useMarkAppliedAction } from "../jobs/useMarkAppliedAction";

export function manualAppliedMenuItem(
  { job_id, status }: ApplyQueueItem,
  { mark, pending }: ReturnType<typeof useMarkAppliedAction>,
): RowMenuItem[] {
  if (status !== "failed" || job_id == null) return [];
  return [
    {
      key: "mark-manually-applied",
      label: t("applyQueue.action.markManuallyApplied"),
      disabled: pending.has(job_id),
      onClick: () => mark(job_id),
    },
  ];
}
