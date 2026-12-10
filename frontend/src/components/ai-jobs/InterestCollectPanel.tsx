// SPDX-License-Identifier: Apache-2.0
import {
  Alert,
  App,
  Button,
  Card,
  Collapse,
  Flex,
  Form,
  InputNumber,
  Progress,
  Space,
  Typography,
} from "antd";
import { useState } from "react";
import { getCollectConfig } from "../../api/apply";
import { formatErrorGuidance } from "../../api/errorGuidance";
import PageSkeleton from "../common/PageSkeleton";
import BrowserStatusBar from "../../features/apply/BrowserStatusBar";
import CollectRecordsPanel from "../../features/apply/CollectRecordsPanel";
import { interestCollectionCompletion } from "../../features/apply/collect/collectTaskSummary";
import { saveCollectConfig } from "../../features/apply/collect/saveCollectConfig";
import { useApi } from "../../hooks/useApi";
import { t, type MessageKey } from "../../i18n";
import { TASK_STATUS_LABEL_KEYS, stepKey } from "../../i18n/enum/apply";
import { useLocale } from "../../i18n/i18nContext";
import type { BrowserStatus } from "../../types";
import DuplicateItemsCollapse from "./DuplicateItemsCollapse";
import type { InterestSettings, useInterestCollectTask } from "./useInterestCollectTask";

interface InterestField {
  name: keyof InterestSettings;
  label: MessageKey;
  hint?: MessageKey;
  min: number;
  max: number;
}

const CORE_FIELDS: InterestField[] = [
  {
    name: "interest_scan_limit",
    label: "applyCollect.field.interestScanLimit",
    hint: "applyCollect.hint.interestScanLimit",
    min: 0,
    max: 500,
  },
  {
    name: "per_task_limit",
    label: "applyCollect.field.perTaskLimit",
    hint: "applyCollect.interest.batchLimitHint",
    min: 1,
    max: 200,
  },
];

const ADVANCED_FIELDS: InterestField[] = [
  {
    name: "interest_max_pages",
    label: "applyCollect.field.interestMaxPages",
    hint: "applyCollect.hint.interestMaxPages",
    min: 1,
    max: 20,
  },
  { name: "interval_seconds", label: "applyCollect.field.intervalSeconds", min: 1, max: 600 },
  { name: "interval_jitter_seconds", label: "applyCollect.field.jitterSeconds", min: 0, max: 300 },
];

function InterestFields({ fields, locked }: { fields: InterestField[]; locked: boolean }) {
  return (
    <Flex wrap gap="0 16px">
      {fields.map(({ name, label, hint, min, max }) => (
        <Form.Item
          key={name}
          name={name}
          label={t(label)}
          extra={hint && t(hint)}
          rules={[{ required: true, type: "integer", min, max }]}
          style={{ flex: "1 1 150px" }}
        >
          <InputNumber
            min={min}
            max={max}
            precision={0}
            disabled={locked || undefined}
            style={{ width: "100%" }}
          />
        </Form.Item>
      ))}
    </Flex>
  );
}

interface Props {
  collection: ReturnType<typeof useInterestCollectTask>;
  disabled: boolean;
  pendingRefreshKey?: string | number;
  onPendingChanged?: () => void;
}

export default function InterestCollectPanel({
  collection,
  disabled,
  pendingRefreshKey,
  onPendingChanged,
}: Props) {
  useLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<InterestSettings>();
  const config = useApi(getCollectConfig, [], { refreshOnRequest: false });
  const [browserStatus, setBrowserStatus] = useState<BrowserStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [controlling, setControlling] = useState(false);
  const { task, active, starting } = collection;

  const submit = async (start: boolean) => {
    const values = await form.validateFields().catch(() => undefined);
    if (!values) return;
    if (!start) setSaving(true);
    try {
      if (start) {
        await collection.start(values);
        message.success(t("applyUi.collect.started"));
      } else {
        await saveCollectConfig({ ...values, source: "interest" });
        message.success(t("applyUi.collect.saved"));
      }
    } catch (error) {
      message.error(
        formatErrorGuidance(
          error,
          t(start ? "applyUi.collect.startFailed" : "applyUi.collect.saveFailed"),
        ),
      );
    } finally {
      if (!start) setSaving(false);
    }
  };

  const control = async (action: "pause" | "resume" | "stop") => {
    setControlling(true);
    try {
      await collection.control(action);
    } catch (error) {
      message.error(formatErrorGuidance(error, t("pagesMisc.applyPage.error.controlFailed")));
    } finally {
      setControlling(false);
    }
  };

  const paused = task?.status === "paused" || task?.status === "breaker_paused";
  const finished = !active && (task?.status === "completed" || task?.status === "stopped");
  const completion = task && !active ? interestCollectionCompletion(task) : null;
  const currentStepKey = stepKey(task?.current_step ?? "");
  const statusKey = task && TASK_STATUS_LABEL_KEYS[task.status];
  const locked = disabled || active || starting || saving;
  const browserUnavailable =
    browserStatus?.state === "stopped" || browserStatus?.state === "not_found";
  const recordsKey = task ? `${task.id}-${active ? "running" : task.status}` : 0;

  return (
    <Flex vertical gap={12}>
      <BrowserStatusBar onStatusChange={setBrowserStatus} />
      <Card size="small" title={t("applyCollect.source.interest")}>
        <Flex vertical gap={12}>
          {config.error && (
            <Alert
              type="error"
              showIcon
              title={config.error}
              action={
                <Button size="small" onClick={() => void config.reload()}>
                  {t("common.retry")}
                </Button>
              }
            />
          )}
          {config.loading && !config.data && <PageSkeleton rows={3} card={false} />}
          {config.data && (
            <Form form={form} layout="vertical" initialValues={config.data}>
              <Flex vertical gap={12}>
                <InterestFields fields={CORE_FIELDS} locked={locked} />
                <Collapse
                  size="small"
                  items={[
                    {
                      key: "advanced",
                      label: t("applyCollect.interest.advanced"),
                      forceRender: true,
                      children: <InterestFields fields={ADVANCED_FIELDS} locked={locked} />,
                    },
                  ]}
                />
                <Space wrap>
                  <Button
                    loading={saving}
                    disabled={locked || undefined}
                    onClick={() => void submit(false)}
                  >
                    {t("applyCollect.action.save")}
                  </Button>
                  <Button
                    type="primary"
                    loading={starting}
                    disabled={locked || browserUnavailable || undefined}
                    onClick={() => void submit(true)}
                  >
                    {t("applyCollect.action.start")}
                  </Button>
                  {browserUnavailable && (
                    <Typography.Text type="secondary">
                      {t("applyCollect.interest.browserRequired")}
                    </Typography.Text>
                  )}
                </Space>
              </Flex>
            </Form>
          )}
          {(collection.error || collection.notFound) && (
            <Alert
              type="error"
              showIcon
              title={collection.error || t("pagesMisc.applyPage.progress.notFound")}
              action={
                <Button size="small" onClick={() => void collection.refresh()}>
                  {t("common.retry")}
                </Button>
              }
            />
          )}
          {task && !collection.notFound && (
            <Flex vertical gap={8}>
              {finished && completion ? (
                <Alert
                  type="info"
                  showIcon
                  title={t("applyCollect.outcome.interest.completed", {
                    status: statusKey ? t(statusKey) : task.status,
                    scanned: completion.hasScannedCount
                      ? completion.scanned
                      : t("applyCollect.outcome.interest.atLeast", { count: completion.scanned }),
                    added: task.succeeded,
                    pending: completion.incompleteBreakdown
                      ? t("applyCollect.outcome.interest.atLeast", { count: completion.pending })
                      : completion.pending,
                    existing: completion.incompleteBreakdown
                      ? t("applyCollect.outcome.interest.atLeast", { count: completion.existing })
                      : completion.existing,
                  })}
                />
              ) : (
                <Alert
                  type={task.status === "failed" ? "error" : paused ? "warning" : "info"}
                  showIcon
                  title={statusKey ? t(statusKey) : task.status}
                  description={
                    task.message || (currentStepKey ? t(currentStepKey) : task.current_step)
                  }
                />
              )}
              {(active || task.processed > 0) && !finished && (
                <>
                  <span>
                    {t("applyProgress.count.processed", {
                      done: task.processed,
                      total: task.total,
                    })}
                  </span>
                  {(task.status === "running" || paused) && (
                    <Progress
                      showInfo={false}
                      aria-label={t("applyProgress.kind.collect")}
                      percent={
                        task.total > 0 ? Math.min(100, (task.processed / task.total) * 100) : 0
                      }
                    />
                  )}
                </>
              )}
              {active ? (
                <Space wrap>
                  <Button
                    disabled={controlling || undefined}
                    onClick={() => void control(paused ? "resume" : "pause")}
                  >
                    {t(paused ? "applyProgress.action.resume" : "applyProgress.action.pause")}
                  </Button>
                  <Button
                    danger
                    disabled={controlling || undefined}
                    onClick={() => void control("stop")}
                  >
                    {t("applyProgress.action.stop")}
                  </Button>
                </Space>
              ) : (
                completion && (
                  <>
                    {completion.interestInvalid > 0 && (
                      <Alert
                        type="warning"
                        showIcon
                        title={t("applyCollect.outcome.interest.invalid", {
                          count: completion.interestInvalid,
                        })}
                      />
                    )}
                    {completion.detailMissing > 0 && (
                      <Alert
                        type="warning"
                        showIcon
                        title={t("applyCollect.outcome.interest.detailMissing", {
                          count: completion.detailMissing,
                        })}
                      />
                    )}
                    {completion.blocked > 0 && (
                      <Alert
                        type="warning"
                        showIcon
                        title={t("aiJobs.native.blockedCount", { count: completion.blocked })}
                      />
                    )}
                    {completion.skippedTrashed > 0 && (
                      <Alert
                        type="warning"
                        showIcon
                        title={t("applyCollect.outcome.trashed", {
                          count: completion.skippedTrashed,
                        })}
                      />
                    )}
                    {finished && (
                      <DuplicateItemsCollapse
                        {...task.config}
                        disabled={disabled}
                        pendingRefreshKey={pendingRefreshKey}
                        onPendingChanged={onPendingChanged}
                      />
                    )}
                  </>
                )
              )}
            </Flex>
          )}
        </Flex>
      </Card>
      <Collapse
        size="small"
        items={[
          {
            key: "records",
            label: t("applyCollect.interestRecords.title"),
            children: (
              <CollectRecordsPanel
                interestOnly
                disabled={disabled || active}
                refreshKey={recordsKey}
                pendingRefreshKey={pendingRefreshKey}
                onPendingChanged={onPendingChanged}
              />
            ),
          },
        ]}
      />
    </Flex>
  );
}
