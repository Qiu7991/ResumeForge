// SPDX-License-Identifier: Apache-2.0
import { PushpinOutlined } from "@ant-design/icons";
import { Button, Tag, Tooltip } from "antd";
import { useContext, useState } from "react";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { JobList } from "../../types";
import { formatDateTime } from "../../utils/format";
import { JOB_SOURCE_LABEL_KEYS, jobSourceKind } from "../../utils/jobSource";
import { JobRowMenuOpenContext } from "./jobTableRowContext";
import { ReviewedJobsContext } from "./jobTriageContext";
import SkillTags from "./SkillTags";

export default function JobTitleCell({
  job,
  disabled,
  onOpenDetail,
}: {
  job: JobList;
  disabled: boolean;
  onOpenDetail: (job: JobList) => void;
}) {
  useLocale();
  const menuOpen = useContext(JobRowMenuOpenContext);
  const reviewed = useContext(ReviewedJobsContext)?.has(job.id);
  const source = jobSourceKind(job) === "collected" ? "collected" : "manual";

  const count = job.note_images?.length ?? 0;
  const [preview, setPreview] = useState(false);
  return (
    <Tooltip
      open={menuOpen ? false : undefined}
      title={
        preview ? (
          <>
            <span className="job-note-copy">{job.note}</span>
            {count > 0 && t("jobDetail.note.images", { count })}
          </>
        ) : (
          t("jobTable.tooltip.importedAt", { time: formatDateTime(job.created_at) })
        )
      }
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <Button
            type="link"
            className="table-text-link job-title-link"
            title={job.title}
            disabled={disabled || undefined}
            onClick={disabled ? undefined : () => onOpenDetail(job)}
          >
            {job.title}
          </Button>
          <Tag
            color={source === "collected" ? "purple" : undefined}
            style={{ marginInlineEnd: 0, flex: "0 0 auto" }}
          >
            {t(JOB_SOURCE_LABEL_KEYS[source])}
          </Tag>
          {reviewed && <span className="job-reviewed-label">{t("jobsPage.triage.reviewed")}</span>}
          {(job.note?.trim() || count > 0) && (
            <PushpinOutlined
              onMouseEnter={() => setPreview(true)}
              onMouseLeave={() => setPreview(false)}
              className="job-note-pin"
              aria-label={t("jobDetail.section.note")}
            />
          )}
        </div>
        <div style={{ marginTop: 4, minWidth: 0 }}>
          <SkillTags tags={job.keywords} max={4} nowrap />
        </div>
      </div>
    </Tooltip>
  );
}
