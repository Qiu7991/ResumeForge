// SPDX-License-Identifier: Apache-2.0
import { Tag, Tooltip, Typography } from "antd";
import { t, type MessageKey } from "../../../i18n";
import { failureCategoryKey } from "../../../i18n/enum/apply";
import { useLocale } from "../../../i18n/i18nContext";
import type { ApplyQueueItem, QueueStatus } from "../../../types";
import { formatDateTime } from "../../../utils/format";
import { firstLine, needsQueueGreeting } from "./queueSort";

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

  const status = DELIVERY_STATUS[item.status];
  const previousFailure = item.status === "pending" && item.last_apply_status === "failed";
  const time = item.last_apply_at ? formatDateTime(item.last_apply_at) : "";
  const category = item.last_failure_category || "";
  const closed = item.status === "skipped" && category === "job_closed";
  const alternativesCount = item.closed_alternatives?.candidates.length ?? 0;
  const failureKey = category ? failureCategoryKey(category) : undefined;
  const categoryLabel = failureKey ? t(failureKey) : category;
  const reason = item.last_failure_detail || categoryLabel;
  const shortReason = categoryLabel || firstLine(reason);
  const reasonTooltip = reason && <span style={{ whiteSpace: "pre-wrap" }}>{reason}</span>;
  // A categoryless batch skip can leave the row eligible for a later batch.
  const previousSkip =
    item.status === "pending" && item.last_apply_status === "skipped" && !category;
  const outcomeReason = item.status === "failed" || (item.status === "skipped" && !closed);
  const summary = previousFailure
    ? [t("applyQueue.delivery.previousFailure"), time, shortReason].filter(Boolean).join(" · ")
    : outcomeReason || previousSkip
      ? shortReason
      : "";
  const missing = !item.greeting.trim();

  return (
    <div className="apply-queue-delivery-status">
      {needsQueueGreeting(item) ? (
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
              missing
                ? "applyQueue.delivery.greetingMissing"
                : "applyQueue.delivery.greetingReview",
            )}
          </Tag>
        </Tooltip>
      ) : (
        <Tooltip title={outcomeReason ? reasonTooltip : undefined}>
          <Tag color={status.color}>
            {t(closed ? "applyQueue.applyResult.failure.jobClosed" : status.key)}
          </Tag>
        </Tooltip>
      )}
      {closed && alternativesCount > 0 && (
        <Typography.Text className="apply-queue-delivery-meta" type="secondary">
          {t("applyQueue.alternatives.found", { count: alternativesCount })}
        </Typography.Text>
      )}
      {item.status !== "pending" && time && (
        <Typography.Text className="apply-queue-delivery-meta" type="secondary">
          {time}
        </Typography.Text>
      )}
      {summary && (
        <Tooltip title={reasonTooltip || summary}>
          <Typography.Text
            className="apply-queue-delivery-meta"
            data-detail
            type={item.status === "failed" ? "danger" : "secondary"}
            ellipsis
          >
            {summary}
          </Typography.Text>
        </Tooltip>
      )}
    </div>
  );
}
