// SPDX-License-Identifier: Apache-2.0
import { App, Button, Card, Input, Popconfirm, Space, Typography } from "antd";
import { useState } from "react";
import { openBrowserUrl, probeQueueAlternatives, switchQueueTarget } from "../../../api/apply";
import { formatErrorGuidance } from "../../../api/errorGuidance";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { ApplyQueueItem, QueueSwitchTargetRequest } from "../../../types";

export function ClosedAlternativesSection({
  item,
  onChanged,
}: {
  item: ApplyQueueItem;
  onChanged: (updated: ApplyQueueItem) => void;
}) {
  useLocale();
  const { message } = App.useApp();
  const [manualUrl, setManualUrl] = useState("");
  const [busyAction, setBusyAction] = useState<"probe" | "switch" | { url: string } | null>(null);
  const alternatives = item.closed_alternatives;
  const busy = busyAction !== null;
  const manualTarget = manualUrl.trim();
  const switchLabel = t("applyQueue.alternatives.switch");

  async function probe() {
    setBusyAction("probe");
    try {
      onChanged(await probeQueueAlternatives(item.id));
      message.success(t("applyQueue.alternatives.probed"));
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t("applyQueue.alternatives.probeError"),
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function switchTarget(target: QueueSwitchTargetRequest) {
    setBusyAction("switch");
    try {
      onChanged(await switchQueueTarget(item.id, target));
      setManualUrl("");
      message.success(t("applyQueue.alternatives.switched"));
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t("applyQueue.alternatives.switchError"),
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function openUrl(url: string) {
    if (busy) return;
    setBusyAction({ url });
    try {
      await openBrowserUrl(url);
      message.success(t("applyQueue.alternatives.opened"));
    } catch (error) {
      const fallback = t("applyQueue.alternatives.openError");
      message.error(
        error instanceof Error && error.message ? formatErrorGuidance(error, fallback) : fallback,
      );
    } finally {
      setBusyAction(null);
    }
  }

  function openButton(url: string, label: string) {
    return (
      <Button
        type="link"
        onClick={() => void openUrl(url)}
        loading={typeof busyAction === "object" && busyAction?.url === url}
        disabled={busy || undefined}
      >
        {label}
      </Button>
    );
  }

  function switchButton(target: QueueSwitchTargetRequest) {
    const disabled = busy || !target.url;
    return (
      <Popconfirm
        title={target.title || switchLabel}
        description={t("applyQueue.alternatives.switchBody")}
        okText={switchLabel}
        cancelText={t("common.action.cancel")}
        disabled={disabled || undefined}
        onConfirm={() => switchTarget(target)}
      >
        <Button disabled={disabled || undefined}>{switchLabel}</Button>
      </Popconfirm>
    );
  }

  return (
    <Space orientation="vertical" size={12} style={{ width: "100%" }}>
      <Space wrap>
        <Button
          onClick={() => void probe()}
          loading={busyAction === "probe"}
          disabled={busy || undefined}
        >
          {t("applyQueue.alternatives.probe")}
        </Button>
        {alternatives?.company_jobs_url &&
          openButton(alternatives.company_jobs_url, t("applyQueue.alternatives.openCompany"))}
      </Space>
      {alternatives?.candidates.length === 0 && (
        <Typography.Text type="secondary">{t("applyQueue.alternatives.empty")}</Typography.Text>
      )}
      {alternatives?.candidates.map(({ title, url, salary, recruiter, location }) => {
        const details = [salary, recruiter, location].filter(Boolean).join(" · ");
        return (
          <Card key={url} size="small">
            <Space orientation="vertical" size={4}>
              <Typography.Text strong>{title}</Typography.Text>
              {details && <Typography.Text type="secondary">{details}</Typography.Text>}
              <Space wrap>
                {openButton(url, t("applyQueue.alternatives.openJob"))}
                {switchButton({ url, title, salary, location })}
              </Space>
            </Space>
          </Card>
        );
      })}
      <Space.Compact block>
        <Input
          aria-label={t("applyQueue.alternatives.manualUrl")}
          placeholder={t("applyQueue.alternatives.manualUrl")}
          value={manualUrl}
          onChange={(event) => setManualUrl(event.target.value)}
          maxLength={512}
          disabled={busy || undefined}
        />
        {switchButton({ url: manualTarget })}
      </Space.Compact>
    </Space>
  );
}
