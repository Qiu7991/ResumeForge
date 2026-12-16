// SPDX-License-Identifier: Apache-2.0
import { Button, Progress } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { GreetingBatchState } from "../greetingBatchRunner";

export function GreetingBatchBanner({
  batch: { done, total, currentTitle, stopRequested },
  onStop,
}: {
  batch: GreetingBatchState;
  onStop: () => void;
}) {
  useLocale();
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const status = t(
    stopRequested ? "applyQueue.greeting.batchStopping" : "applyQueue.greeting.batchProgress",
    { current: currentTitle },
  );

  return (
    <div className="apply-queue-greeting-banner">
      <div className="apply-queue-greeting-meter">
        <Progress
          className="apply-queue-greeting-progress"
          percent={percent}
          size="small"
          showInfo={false}
        />
        <span className="apply-queue-count">
          {percent}% ({done}/{total})
        </span>
      </div>
      <span className="apply-queue-greeting-status" role="status" title={status}>
        {status}
      </span>
      <Button size="small" disabled={stopRequested} onClick={onStop}>
        {t("applyQueue.greeting.batchStop")}
      </Button>
    </div>
  );
}
