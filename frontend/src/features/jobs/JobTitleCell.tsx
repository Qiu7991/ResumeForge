// SPDX-License-Identifier: Apache-2.0
import { Button, Tag, Tooltip } from "antd";
import { useContext } from "react";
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

  return (
    <Tooltip
      title={t("jobTable.tooltip.importedAt", { time: formatDateTime(job.created_at) })}
      open={menuOpen ? false : undefined}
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
        </div>
        <div style={{ marginTop: 4, minWidth: 0 }}>
          <SkillTags tags={job.keywords} max={4} nowrap />
        </div>
      </div>
    </Tooltip>
  );
}
