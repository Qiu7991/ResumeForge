// SPDX-License-Identifier: Apache-2.0
/**
 * 岗位广场「数据完整度」筛选项（CR-36）。
 *
 * 只是把 `incomplete_only` 这个布尔传给列表查询——「缺公司 + 缺薪资 + 无来源链接」的
 * 判定在 `job_queries.filtered_query` 里只有一份实现，前端不重复判断字段。
 */
import { App, Button, Checkbox, Space, Tag, Tooltip } from "antd";
import { FilterOutlined } from "@ant-design/icons";
import { useContext } from "react";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { ReviewedJobsContext } from "./jobTriageContext";

export function JobCompletenessFilter({
  checked,
  onChange,
  total,
  loading = false,
  onClearReviewed,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** 当前筛选口径下的可疑行总数（未勾选时不显示）。 */
  total: number;
  loading?: boolean;
  onClearReviewed?: () => void;
}) {
  useLocale();
  const { message } = App.useApp();
  const reviewedCount = useContext(ReviewedJobsContext)?.size ?? 0;
  return (
    <Space size={8} wrap style={{ marginBottom: 8 }} data-testid="job-completeness-filter">
      <Tooltip title={t("jobsPage.completeness.hint")}>
        <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)}>
          <Space size={4}>
            <FilterOutlined />
            {t("jobsPage.completeness.label")}
          </Space>
        </Checkbox>
      </Tooltip>
      {checked && (
        <Tag color={total > 0 ? "orange" : "default"} data-testid="job-completeness-count">
          {loading
            ? t("jobsPage.completeness.counting")
            : t("jobsPage.completeness.count", { count: total })}
        </Tag>
      )}
      {reviewedCount > 0 && onClearReviewed && (
        <span className="job-reviewed-summary">
          {t("jobsPage.triage.reviewedCount", { count: reviewedCount })}
          <span aria-hidden="true">·</span>
          <Button
            type="link"
            size="small"
            onClick={() => {
              onClearReviewed();
              message.success(t("jobsPage.triage.cleared"));
            }}
          >
            {t("jobsPage.triage.clearReviewed")}
          </Button>
        </span>
      )}
    </Space>
  );
}

export default JobCompletenessFilter;
