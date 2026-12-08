// SPDX-License-Identifier: Apache-2.0
import { Button } from "antd";
import { t, type MessageKey } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { ApplyQueueItem, QueueStatus } from "../../../types";
import { needsQueueGreeting } from "./queueSort";

interface Props {
  items: ApplyQueueItem[];
  statusFilter: QueueStatus | undefined;
  greetingOnly: boolean;
  onChange: (status: QueueStatus | undefined, greetingOnly: boolean) => void;
}

export function QueueStatusStrip({ items, statusFilter, greetingOnly, onChange }: Props) {
  useLocale();
  let pending = 0;
  let greetings = 0;
  let failed = 0;
  let done = 0;
  let skipped = 0;
  for (const item of items) {
    if (item.status === "pending") pending += 1;
    if (needsQueueGreeting(item)) greetings += 1;
    if (item.status === "failed") failed += 1;
    if (item.status === "done") done += 1;
    if (item.status === "skipped") skipped += 1;
  }

  const buckets: {
    label: MessageKey;
    count: number;
    status?: QueueStatus;
    greeting?: boolean;
  }[] = [
    { label: "applyQueue.bucket.all", count: items.length },
    { label: "applyQueue.bucket.pending", count: pending, status: "pending" },
    { label: "applyQueue.bucket.greeting", count: greetings, status: "pending", greeting: true },
    { label: "applyQueue.bucket.failed", count: failed, status: "failed" },
    { label: "applyQueue.bucket.done", count: done, status: "done" },
  ];
  if (skipped > 0)
    buckets.push({ label: "applyQueue.bucket.skipped", count: skipped, status: "skipped" });

  return (
    <div
      className="apply-queue-status-strip"
      role="group"
      aria-label={t("applyQueue.column.deliveryStatus")}
    >
      {buckets.map(({ label, count, status, greeting = false }) => {
        const active = status === statusFilter && greeting === greetingOnly;
        return (
          <Button
            key={label}
            size="small"
            type="text"
            className={active ? "apply-queue-bucket is-active" : "apply-queue-bucket"}
            aria-pressed={active}
            onClick={() => onChange(status, greeting)}
          >
            {t(label, { count })}
          </Button>
        );
      })}
    </div>
  );
}
