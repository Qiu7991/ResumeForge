// SPDX-License-Identifier: Apache-2.0
import { Button, Select, Space } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { MaxAcceptableYears } from "../../../types/jobHunt";
import type { ExperienceFilter } from "../../jobs/candidate/jdExperience";

type PreferenceOption = Exclude<MaxAcceptableYears, null> | "unlimited";

interface Props {
  limit?: MaxAcceptableYears;
  pending: boolean;
  loadFailed: boolean;
  disabled: boolean;
  filter: ExperienceFilter;
  onSave: (limit: MaxAcceptableYears) => void;
  onRetry: () => void;
  onFilter: (filter: ExperienceFilter) => void;
}

export default function CollectExperienceControls({
  limit,
  pending,
  loadFailed,
  disabled,
  filter,
  onSave,
  onRetry,
  onFilter,
}: Props) {
  useLocale();
  const preferenceLabel = t("aiJobs.experience.preference");
  const filterLabel = t("aiJobs.experience.filter");
  return (
    <>
      <Space size={6}>
        <span className="collect-result-filter-label">{preferenceLabel}</span>
        <Select<PreferenceOption>
          aria-label={preferenceLabel}
          size="small"
          popupMatchSelectWidth={false}
          value={limit === null ? "unlimited" : limit}
          loading={pending}
          disabled={disabled || pending || limit === undefined || undefined}
          onChange={(value) => onSave(value === "unlimited" ? null : value)}
          options={[
            { value: 0, label: t("aiJobs.experience.entryOnly") },
            ...([1, 2, 3] as const).map((years) => ({
              value: years,
              label: t("aiJobs.experience.years", { years }),
            })),
            { value: "unlimited", label: t("aiJobs.experience.unlimited") },
          ]}
        />
        {loadFailed && (
          <Button size="small" type="link" onClick={onRetry}>
            {t("aiJobs.experience.retry")}
          </Button>
        )}
      </Space>
      <Space size={6}>
        <span className="collect-result-filter-label">{filterLabel}</span>
        <Select<ExperienceFilter>
          aria-label={filterLabel}
          size="small"
          popupMatchSelectWidth={false}
          value={filter}
          disabled={disabled || undefined}
          onChange={onFilter}
          options={[
            { value: "all", label: t("aiJobs.experience.all") },
            {
              value: "fits",
              label: t("aiJobs.experience.fits"),
              disabled: limit === undefined || undefined,
            },
            { value: "two", label: t("aiJobs.experience.requiresTwo") },
            { value: "three-plus", label: t("aiJobs.experience.requiresThreePlus") },
          ]}
        />
      </Space>
    </>
  );
}
