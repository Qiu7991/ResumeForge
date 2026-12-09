// SPDX-License-Identifier: Apache-2.0
import { Tag, Tooltip } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { JdExperience } from "../../../types/job";
import type { MaxAcceptableYears } from "../../../types/jobHunt";
import { experienceOverage } from "./jdExperience";

export default function JdExperienceBadge({
  experience,
  limit,
}: {
  experience?: JdExperience;
  limit?: MaxAcceptableYears;
}) {
  useLocale();
  if (!experience) return null;
  const { min_years: years, is_preferred: preferred, accepts_fresh: fresh } = experience;
  if (fresh || years === 0) return <Tag>{t("aiJobs.experience.fresh")}</Tag>;
  if (years === null) return null;

  const overage = experienceOverage(experience, limit);
  const label = preferred
    ? t("aiJobs.experience.preferred", { years })
    : years >= 3
      ? t("aiJobs.experience.yearsPlus", { years })
      : t("aiJobs.experience.years", { years });
  const tag = (
    <Tag color={overage >= 2 ? "error" : overage === 1 ? "warning" : undefined}>{label}</Tag>
  );
  return overage > 0 ? (
    <Tooltip title={t("aiJobs.experience.overage", { count: overage })}>{tag}</Tooltip>
  ) : (
    tag
  );
}
