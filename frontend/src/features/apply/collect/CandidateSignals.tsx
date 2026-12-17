// SPDX-License-Identifier: Apache-2.0
import { Space, Tag, Tooltip } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CandidateJob } from "../../../types";
import { formatDateTime } from "../../../utils/format";

export default function CandidateSignals({
  row,
  expanded = false,
}: {
  row: CandidateJob;
  expanded?: boolean;
}) {
  useLocale();
  const direct = row.recruiter_kind === "decision_maker";
  const warning = row.repeat_active_warning;
  if (!expanded && !direct && !warning) return null;
  const poster = t("collectResult.signal.poster", {
    name: row.recruiter_name || "—",
    title: row.recruiter_title || "—",
    active: row.hr_active || "—",
  });
  const history = t("collectResult.signal.history", {
    date: row.first_seen_at ? formatDateTime(row.first_seen_at) : "—",
    days: row.seen_days ?? 0,
    count: row.seen_count ?? 0,
  });
  return (
    <Space size={4} wrap>
      {expanded && <span>{poster}</span>}
      {expanded && row.recruiter_kind === "recruiter" && <Tag>{t("collectResult.signal.hr")}</Tag>}
      {direct && (
        <Tooltip title={poster}>
          <Tag color="green">{t("collectResult.signal.direct")}</Tag>
        </Tooltip>
      )}
      {expanded && <span>{history}</span>}
      {warning && (
        <Tooltip title={history}>
          <Tag color="orange">{t("collectResult.signal.warning")}</Tag>
        </Tooltip>
      )}
    </Space>
  );
}
