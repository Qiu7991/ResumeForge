// SPDX-License-Identifier: Apache-2.0
import { Tag, Tooltip, Typography } from "antd";
import { t, type MessageKey } from "../../../i18n";
import { failureCategoryKey } from "../../../i18n/enum/apply";
import { useLocale } from "../../../i18n/i18nContext";
import type { ApplyQueueItem, QueueStatus } from "../../../types";
import { formatDateTime } from "../../../utils/format";
import { needsQueueGreeting } from "./queueSort";

const DELIVERY_STATUS: Record<QueueStatus, { color: string; key: MessageKey }> = {
  pending: { color: "processing", key: "applyQueue.delivery.ready" },
  failed: { color: "error", key: "applyQueue.applyResult.failed" },
  done: { color: "success", key: "applyQueue.applyResult.success" },
  skipped: { color: "default", key: "applyQueue.applyResult.skipped" },
};

interface Props {
  item: ApplyQueueItem;
  onEditGreeting: (item: ApplyQueueItem) => void;
}

export function QueueStatusCell({ item, onEditGreeting }: Props) {
  useLocale();
  if (item.last_apply_status === "running") {
    return <Tag color="processing">{t("applyQueue.applyResult.running")}</Tag>;
  }

  if (needsQueueGreeting(item)) {
    const missing = !item.greeting.trim();
    return (
      <Tooltip
        title={t(
          missing
            ? "applyQueue.greeting.unconfirmedHint"
            : "applyQueue.greeting.pendingConfirmHint",
        )}
      >
        <Tag
          color={missing ? "orange" : "gold"}
          className="apply-queue-greeting-edit"
          role="button"
          tabIndex={0}
          onClick={() => onEditGreeting(item)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onEditGreeting(item);
            }
          }}
        >
          {t(
            missing ? "applyQueue.delivery.greetingMissing" : "applyQueue.delivery.greetingReview",
          )}
        </Tag>
      </Tooltip>
    );
  }

  const status = DELIVERY_STATUS[item.status];
  const previousFailure = item.status === "pending" && item.last_apply_status === "failed";
  const time = item.last_apply_at ? formatDateTime(item.last_apply_at) : "";
  const category = item.last_failure_category || "";
  const closed = item.status === "skipped" && category === "job_closed";
  const failureKey = category ? failureCategoryKey(category) : undefined;
  const reason = failureKey ? t(failureKey) : category;
  const lastFailure = [t("applyQueue.delivery.previousFailure"), time, reason]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="apply-queue-delivery-status">
      <Tag color={status.color}>
        {t(closed ? "applyQueue.applyResult.failure.jobClosed" : status.key)}
      </Tag>
      {previousFailure && (
        <Tooltip title={lastFailure}>
          <Typography.Text
            className="apply-queue-delivery-meta"
            data-detail
            type="secondary"
            ellipsis
          >
            {lastFailure}
          </Typography.Text>
        </Tooltip>
      )}
      {item.status !== "pending" && time && (
        <Typography.Text className="apply-queue-delivery-meta" type="secondary">
          {time}
        </Typography.Text>
      )}
      {(item.status === "failed" || item.status === "skipped") && !closed && reason && (
        <Tooltip title={reason}>
          <Typography.Text
            className="apply-queue-delivery-meta"
            data-detail
            type={item.status === "failed" ? "danger" : "secondary"}
            ellipsis
          >
            {reason}
          </Typography.Text>
        </Tooltip>
      )}
    </div>
  );
}
