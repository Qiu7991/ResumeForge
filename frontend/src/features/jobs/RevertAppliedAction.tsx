// SPDX-License-Identifier: Apache-2.0
import { App, Button, Popover, Space, Typography } from "antd";
import { type ReactElement, useState } from "react";
import { revertAppliedJob, type RevertAppliedJobResult } from "../../api/jobs";
import { RowActions, type RowActionItem } from "../../components/common/RowActions";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { JOB_STATUS_APPLIED, JOB_STATUS_OPEN } from "../../types";
import { normalizeJobStatus } from "./jobStatusText";

type OnReverted = (result: RevertAppliedJobResult) => void;
type JobStatus = { id: number; status: string };

interface ActionProps {
  job: JobStatus;
  onReverted?: OnReverted;
}

function isApplied(job: JobStatus) {
  return normalizeJobStatus(job.status) === JOB_STATUS_APPLIED;
}

function RevertAppliedPopover({
  job,
  onReverted,
  open,
  onOpenChange,
  children,
}: {
  job: JobStatus;
  onReverted: OnReverted;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactElement;
}) {
  useLocale();
  const { message } = App.useApp();
  const [submitting, setSubmitting] = useState<boolean | null>(null);

  async function submit(requeue: boolean) {
    setSubmitting(requeue);
    try {
      const result = await revertAppliedJob(job.id, { requeue });
      onReverted(result);
      onOpenChange(false);
      if (normalizeJobStatus(result.status) === JOB_STATUS_OPEN) {
        void message.success(
          t(result.requeued ? "jobTable.revert.queued" : "jobTable.revert.done"),
        );
      } else {
        void message.error(t("jobTable.revert.error"));
      }
    } catch (error) {
      void message.error(error instanceof Error ? error.message : t("jobTable.revert.error"));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      trigger="click"
      title={t("jobTable.revert.action")}
      styles={{ content: { maxWidth: "min(360px, calc(100vw - 40px))" } }}
      content={
        <Space orientation="vertical">
          <Typography.Text>{t("jobTable.revert.hint")}</Typography.Text>
          <Space wrap>
            <Button
              size="small"
              loading={submitting === false}
              disabled={submitting === true}
              onClick={() => void submit(false)}
            >
              {t("jobTable.revert.only")}
            </Button>
            <Button
              size="small"
              type="primary"
              loading={submitting === true}
              disabled={submitting === false}
              onClick={() => void submit(true)}
            >
              {t("jobTable.revert.requeue")}
            </Button>
          </Space>
        </Space>
      }
    >
      {children}
    </Popover>
  );
}

export function RevertAppliedAction({ job, onReverted }: ActionProps) {
  useLocale();
  const [open, setOpen] = useState(false);
  if (!isApplied(job) || !onReverted) return null;
  return (
    <RevertAppliedPopover job={job} onReverted={onReverted} open={open} onOpenChange={setOpen}>
      <Button>{t("jobTable.revert.action")}</Button>
    </RevertAppliedPopover>
  );
}

export function JobRowActions({
  job,
  onReverted,
  primary,
  more,
  disabled,
}: ActionProps & { primary: RowActionItem[]; more: RowActionItem[]; disabled: boolean }) {
  useLocale();
  const [activePopup, setActivePopup] = useState<"menu" | "correction" | null>(null);
  if (!isApplied(job) || !onReverted) {
    return <RowActions primary={primary} more={more} disabled={disabled} />;
  }
  const correction = {
    key: "revert-applied",
    label: t("jobTable.revert.action"),
    onClick: () => setActivePopup("correction"),
  };
  return (
    <RevertAppliedPopover
      job={job}
      onReverted={onReverted}
      open={activePopup === "correction" && !disabled}
      onOpenChange={(next) => {
        if (!next) setActivePopup((current) => (current === "correction" ? null : current));
      }}
    >
      <div>
        <RowActions
          primary={primary}
          more={[...more, correction]}
          disabled={disabled}
          moreOpen={activePopup === "menu" && !disabled}
          onMoreOpenChange={(next) =>
            setActivePopup((current) => (next ? "menu" : current === "menu" ? null : current))
          }
        />
      </div>
    </RevertAppliedPopover>
  );
}
