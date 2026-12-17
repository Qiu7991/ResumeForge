// SPDX-License-Identifier: Apache-2.0
import { Button } from "antd";
import type { MarkAppliedJobResult } from "../../api/jobs";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { useMarkAppliedAction } from "./useMarkAppliedAction";

export function MarkAppliedAction({
  jobId,
  onMarked,
}: {
  jobId: number;
  onMarked: (result: MarkAppliedJobResult) => void;
}) {
  useLocale();
  const { mark, pending } = useMarkAppliedAction(onMarked);
  return (
    <Button loading={pending.has(jobId)} onClick={() => void mark(jobId)}>
      {t("jobTable.markApplied.action")}
    </Button>
  );
}
