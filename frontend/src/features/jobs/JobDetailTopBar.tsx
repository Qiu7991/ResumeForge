// SPDX-License-Identifier: Apache-2.0
import { ClockCircleOutlined } from "@ant-design/icons";
import { Tag } from "antd";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { formatDateTime } from "../../utils/format";

import RiskbirdCompanionControl from "./RiskbirdCompanionControl";
import type { useRiskbirdCompanion } from "./useRiskbirdCompanion";

type Props = {
  createdAt: string;
  companion: ReturnType<typeof useRiskbirdCompanion>;
};

export default function JobDetailTopBar({ createdAt, companion }: Props) {
  return (
    <div className="job-detail-top-bar">
      <RiskbirdCompanionControl {...companion} />
      <JobRecordedAtBadge createdAt={createdAt} />
    </div>
  );
}

function JobRecordedAtBadge({ createdAt }: { createdAt: string }) {
  useLocale();
  if (!createdAt || Number.isNaN(Date.parse(createdAt))) return null;
  return (
    <Tag color="blue" icon={<ClockCircleOutlined />} className="job-detail-recorded-at">
      {t("jobDetail.recordedAt", { time: formatDateTime(createdAt) })}
    </Tag>
  );
}
