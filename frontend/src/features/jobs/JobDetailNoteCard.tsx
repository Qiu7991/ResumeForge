// SPDX-License-Identifier: Apache-2.0
import { PushpinOutlined } from "@ant-design/icons";
import { Button, Input, Space } from "antd";
import { useLayoutEffect, useRef, useState } from "react";
import { updateJob } from "../../api/jobs";
import { useToast } from "../../hooks/useToast";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { Job } from "../../types";

interface Props {
  job: Pick<Job, "id" | "note" | "note_images">;
  patchJob?: (id: number, patch: { note: string }) => void;
}

export default function JobDetailNoteCard(props: Props) {
  return <NoteEditor key={props.job.id} {...props} />;
}

function NoteEditor({ job, patchJob }: Props) {
  useLocale();
  const toast = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  // A programmatic switch can remove the focused input without dispatching blur.
  useLayoutEffect(
    () => () => {
      pending.current?.();
    },
    [],
  );

  function cancel() {
    pending.current = null;
    setDraft(null);
  }

  function change(note: string) {
    setDraft(note);
    pending.current = () => {
      pending.current = null;
      if (note === (job.note ?? "")) {
        cancel();
        return;
      }
      setSaving(true);
      void updateJob(job.id, { note })
        .then(() => {
          patchJob?.(job.id, { note });
          setDraft(null);
          toast.success(t("jobTable.note.saved"));
        })
        .catch(() => {
          change(note);
          toast.error(t("jobTable.note.failed"));
        })
        .finally(() => setSaving(false));
    };
  }

  const save = () => pending.current?.();
  if (draft !== null)
    return (
      <div style={{ marginBlock: 8 }}>
        <Input.TextArea
          autoFocus
          maxLength={2000}
          autoSize={{ minRows: 2, maxRows: 6 }}
          value={draft}
          readOnly={saving}
          aria-label={t("jobDetail.section.note")}
          onChange={(e) => change(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (saving || e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              cancel();
            }
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              save();
            }
          }}
        />
        <Space style={{ marginTop: 6 }}>
          <Button
            type="primary"
            size="small"
            loading={saving}
            onMouseDown={(e) => e.preventDefault()}
            onClick={save}
          >
            {t("jobDetail.note.save")}
          </Button>
          <Button
            size="small"
            disabled={saving || undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={cancel}
          >
            {t("common.action.cancel")}
          </Button>
        </Space>
      </div>
    );
  const filled = !!job.note?.trim();
  const count = job.note_images?.length ?? 0;
  return (
    <button
      type="button"
      className={filled ? "job-note-card has-note" : "job-note-card"}
      onClick={() => change(job.note ?? "")}
    >
      {filled && <strong style={{ float: "right" }}>{t("jobTable.action.note")}</strong>}
      <PushpinOutlined className="job-note-pin" />{" "}
      {filled ? t("jobDetail.section.note") : t("jobDetail.note.add")}
      {count > 0 && <small> · {t("jobDetail.note.images", { count })}</small>}
      {filled && <span className="job-note-copy">{job.note}</span>}
    </button>
  );
}
