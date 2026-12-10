// SPDX-License-Identifier: Apache-2.0
import { Collapse, Flex, Table, Tag, Typography } from "antd";
import { t, type MessageKey } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type {
  DuplicateItem,
  DuplicateItemsSummary,
  DuplicateReason,
} from "../../types/collectDuplicates";
import { safeExternalUrl } from "../../utils/externalUrl";
import { formatServerTime } from "../../utils/serverTime";

const reasons: Record<DuplicateReason, { label: MessageKey; color: string }> = {
  existing_job: { label: "aiJobs.duplicates.existingJob", color: "processing" },
  existing_candidate: { label: "aiJobs.duplicates.existingCandidate", color: "success" },
  trashed_job: { label: "aiJobs.duplicates.trashedJob", color: "warning" },
  in_run: { label: "aiJobs.duplicates.inRun", color: "default" },
};

export default function DuplicateItemsCollapse({
  duplicate_items: items,
  duplicate_items_total: total,
  duplicate_items_truncated: truncated,
}: DuplicateItemsSummary) {
  useLocale();
  if (!Array.isArray(items) || items.length === 0) return null;
  const count = Math.max(total ?? 0, items.length);

  return (
    <Collapse
      size="small"
      items={[
        {
          key: "duplicates",
          label: t("aiJobs.duplicates.title", { count }),
          children: (
            <Flex vertical gap={8}>
              <Table<DuplicateItem & { key: number }>
                size="small"
                pagination={false}
                scroll={{ x: 600 }}
                dataSource={items.map((item, key) => ({ ...item, key }))}
                columns={[
                  {
                    title: t("aiJobs.native.col.title"),
                    key: "job",
                    render: (_, item) => {
                      const subtitle = [item.city, item.salary].filter(Boolean).join(" · ");
                      return (
                        <Flex vertical style={{ overflowWrap: "anywhere" }}>
                          <Typography.Text>{item.title}</Typography.Text>
                          {subtitle && (
                            <Typography.Text type="secondary">{subtitle}</Typography.Text>
                          )}
                        </Flex>
                      );
                    },
                  },
                  { title: t("aiJobs.native.col.company"), dataIndex: "company" },
                  {
                    title: t("aiJobs.duplicates.reason"),
                    key: "reason",
                    render: (_, item) => (
                      <Flex gap={4} wrap align="center">
                        <Tag color={reasons[item.reason].color}>
                          {t(reasons[item.reason].label)}
                        </Tag>
                        {item.reason === "existing_job" && item.existing_id != null && (
                          <Typography.Text type="secondary">
                            {t("aiJobs.duplicates.jobId", { id: item.existing_id })}
                          </Typography.Text>
                        )}
                      </Flex>
                    ),
                  },
                  {
                    title: t("aiJobs.duplicates.firstSaved"),
                    dataIndex: "existing_created_at",
                    render: (value: DuplicateItem["existing_created_at"]) =>
                      value ? formatServerTime(value, { dateOnly: true }) : "—",
                  },
                  {
                    title: t("aiJobs.duplicates.source"),
                    dataIndex: "source_url",
                    render: (value: string) => {
                      const url = safeExternalUrl(value);
                      return url ? (
                        <Typography.Link href={url} target="_blank" rel="noopener noreferrer">
                          {t("aiJobs.duplicates.openSource")}
                        </Typography.Link>
                      ) : (
                        "—"
                      );
                    },
                  },
                ]}
              />
              {(truncated || count > items.length) && (
                <Typography.Text type="secondary">
                  {t("aiJobs.duplicates.truncated", { count: items.length })}
                </Typography.Text>
              )}
            </Flex>
          ),
        },
      ]}
    />
  );
}
