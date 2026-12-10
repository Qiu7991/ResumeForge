// SPDX-License-Identifier: Apache-2.0
import { ArrowDownOutlined, ArrowUpOutlined } from "@ant-design/icons";
import { Button, Checkbox, Space, Typography } from "antd";
import { useContext, useEffect } from "react";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { Job } from "../../types";
import { isEditableTarget } from "../shortcuts/useShortcutKeymap";
import { JobFolderContext } from "./jobFolderContext";
import JobFolderQuickMove from "./JobFolderQuickMove";
import type { JobTriageControls } from "./jobTriageContext";

const CONFIRMATION_SELECTOR =
  ".ant-modal-wrap, .ant-popconfirm, [role='alertdialog'], dialog[open]";
const HIDDEN_OVERLAY =
  "[hidden], [aria-hidden='true'], .ant-popover-hidden, .ant-popconfirm-hidden";

function hasOpenConfirmation() {
  return Array.from(document.querySelectorAll(CONFIRMATION_SELECTOR)).some((element) => {
    const { display, visibility } = window.getComputedStyle(element);
    return !element.closest(HIDDEN_OVERLAY) && display !== "none" && visibility !== "hidden";
  });
}

function isTyping(target: EventTarget | null) {
  return (
    isEditableTarget(target) || (target instanceof Element && target.closest("[contenteditable]"))
  );
}

export function JobDetailNavigation({ controls }: { controls: JobTriageControls }) {
  useLocale();
  const { step } = controls;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      )
        return;
      const key = event.key.toLowerCase();
      const offset =
        key === "arrowup" || key === "k" ? -1 : key === "arrowdown" || key === "j" ? 1 : 0;
      if (
        !offset ||
        isTyping(event.target) ||
        isTyping(document.activeElement) ||
        hasOpenConfirmation()
      )
        return;
      if (step(offset)) event.preventDefault();
    };
    // Let the global capture handler keep priority for shortcuts configured by the user.
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step]);

  return (
    <Space wrap>
      <Button
        size="small"
        icon={<ArrowUpOutlined aria-hidden="true" />}
        disabled={!controls.hasPrevious || undefined}
        aria-keyshortcuts="ArrowUp K"
        onClick={() => step(-1)}
      >
        {t("jobsPage.triage.previous")}
      </Button>
      <Button
        size="small"
        icon={<ArrowDownOutlined aria-hidden="true" />}
        disabled={!controls.hasNext || undefined}
        aria-keyshortcuts="ArrowDown J"
        onClick={() => step(1)}
      >
        {t("jobsPage.triage.next")}
      </Button>
      {controls.index >= 0 && (
        <Typography.Text type="secondary" aria-live="polite">
          {t("jobsPage.triage.progress", {
            position: controls.index + 1,
            count: controls.count,
          })}
        </Typography.Text>
      )}
    </Space>
  );
}

export function JobDetailQuickFolders({
  controls,
  job,
}: {
  controls?: JobTriageControls;
  job: Job;
}) {
  useLocale();
  const folders = useContext(JobFolderContext);
  if (!folders) return null;
  return (
    <div className="job-detail-triage-folders">
      <JobFolderQuickMove
        folders={folders.items}
        current={job.folder_id ?? null}
        disabled={!folders.available || folders.busy || folders.movingJobId !== null}
        onMove={(id) => folders.moveJob(job.id, id, "detail")}
      />
      {controls && (
        <Checkbox
          checked={controls.autoAdvance}
          onChange={(event) => controls.setAutoAdvance(event.target.checked)}
        >
          {t("jobsPage.triage.autoAdvance")}
        </Checkbox>
      )}
    </div>
  );
}
