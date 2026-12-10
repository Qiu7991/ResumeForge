// SPDX-License-Identifier: Apache-2.0
import { Alert, Button, Collapse, Flex, Popconfirm, Space, Table, Tag, Typography } from "antd";
import { useState } from "react";
import { Link } from "react-router-dom";
import { listJobFolders } from "../../api/jobFolders";
import CandidateInspectDrawer from "../../features/apply/collect/CandidateInspectDrawer";
import CollectImportFeedback from "../../features/apply/collect/CollectImportFeedback";
import { useCollectCandidateActions } from "../../features/apply/collect/useCollectCandidateActions";
import { usePendingCollectCandidates } from "../../features/apply/collect/usePendingCollectCandidates";
import CandidateFolderImport from "../../features/jobs/candidate/CandidateFolderImport";
import { useApi } from "../../hooks/useApi";
import { t, type MessageKey } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type {
  DuplicateItem,
  DuplicateItemsSummary,
  DuplicateReason,
} from "../../types/collectDuplicates";
import { safeExternalUrl } from "../../utils/externalUrl";
import { formatServerTime } from "../../utils/serverTime";
import { jobDeepLink } from "../../utils/taskDeepLinks";

const reasons: Record<DuplicateReason, { label: MessageKey; color: string }> = {
  existing_job: { label: "aiJobs.duplicates.existingJob", color: "processing" },
  existing_candidate: { label: "aiJobs.duplicates.existingCandidate", color: "success" },
  trashed_job: { label: "aiJobs.duplicates.trashedJob", color: "warning" },
  in_run: { label: "aiJobs.duplicates.inRun", color: "default" },
};

interface Controls {
  disabled?: boolean;
  pendingRefreshKey?: string | number;
  onPendingChanged?: () => void;
}

type DuplicateRow = DuplicateItem & { key: number };

function DuplicateItemsTable({
  items,
  truncated,
  disabled = false,
  pendingRefreshKey = 0,
  onPendingChanged,
}: Controls & { items: DuplicateItem[]; truncated: boolean }) {
  useLocale();
  const hasCandidate = items.some(
    ({ reason, existing_id }) => reason === "existing_candidate" && existing_id != null,
  );
  const pending = usePendingCollectCandidates(pendingRefreshKey, "created_desc", hasCandidate);
  const actions = useCollectCandidateActions({
    reload: async () => {
      if (onPendingChanged) onPendingChanged();
      else await pending.reload();
    },
    onProcessed: (ids) => pending.setData((rows) => rows?.filter((row) => !ids.includes(row.id))),
  });
  const {
    inspectId,
    setInspectId,
    importing,
    deleting,
    doImport,
    discard,
    review,
    setReview,
    lastResult,
    setLastResult,
  } = actions;
  const [selectedKeys, setSelectedKeys] = useState<number[]>([]);
  const pendingIds = new Set(pending.data?.map((row) => row.id));
  const availableId = ({ reason, existing_id }: DuplicateItem) =>
    reason === "existing_candidate" && existing_id != null && pendingIds.has(existing_id)
      ? existing_id
      : null;
  const matchingKeys = selectedKeys.filter((key) => items[key] && availableId(items[key]) != null);
  const selection = [...new Set(matchingKeys.flatMap((key) => items[key].existing_id ?? []))];
  const hasActions = items.some((item) => availableId(item) != null);
  const folders = useApi(listJobFolders, [], { enabled: hasActions, refetchOnFocus: {} });
  const busy = disabled || importing || deleting;

  return (
    <Flex vertical gap={8}>
      {pending.error && <Alert type="error" showIcon title={pending.error} />}
      <CollectImportFeedback
        review={review}
        result={lastResult}
        onCloseReview={() => setReview(null)}
        onCloseProblems={() => setLastResult(null)}
      />
      {hasActions && (
        <Space wrap>
          <CandidateFolderImport
            busy={busy}
            importing={importing}
            hasSelection={selection.length > 0}
            folders={folders.data?.items}
            label={
              selection.length
                ? t("collectResult.import.labelWithCount", { count: selection.length })
                : t("collectResult.import.label")
            }
            onImport={(folderId) => void doImport(selection, { folderId })}
          />
          <Popconfirm
            title={t("collectResult.action.confirmDelete", { count: selection.length })}
            description={t("collectResult.action.deleteHint")}
            okText={t("collectResult.action.discard")}
            okButtonProps={{ danger: true }}
            onConfirm={() => discard(selection)}
          >
            <Button
              size="small"
              danger
              loading={deleting}
              disabled={busy || !selection.length || undefined}
            >
              {t("collectResult.action.deleteSelected")}
            </Button>
          </Popconfirm>
        </Space>
      )}
      <Table<DuplicateRow>
        size="small"
        loading={pending.loading && hasCandidate}
        pagination={false}
        scroll={{ x: 600 }}
        dataSource={items.map((item, key) => ({ ...item, key }))}
        rowSelection={{
          selectedRowKeys: matchingKeys,
          onChange: (keys) => setSelectedKeys(keys as number[]),
          getCheckboxProps: (item) => ({ disabled: busy || availableId(item) == null }),
        }}
        columns={[
          {
            title: t("aiJobs.native.col.title"),
            key: "job",
            render: (_, item) => {
              const subtitle = [item.city, item.salary].filter(Boolean).join(" · ");
              return (
                <Flex vertical style={{ overflowWrap: "anywhere" }}>
                  <Typography.Text>{item.title}</Typography.Text>
                  {subtitle && <Typography.Text type="secondary">{subtitle}</Typography.Text>}
                </Flex>
              );
            },
          },
          { title: t("aiJobs.native.col.company"), dataIndex: "company" },
          {
            title: t("aiJobs.duplicates.reason"),
            key: "reason",
            render: (_, item) => {
              const jobLink =
                item.reason === "existing_job" && item.existing_id != null
                  ? jobDeepLink(item.existing_id)
                  : null;
              return (
                <Flex gap={4} wrap align="center">
                  <Tag color={reasons[item.reason].color}>{t(reasons[item.reason].label)}</Tag>
                  {jobLink && item.existing_id != null && (
                    <Link to={jobLink}>
                      {t("aiJobs.duplicates.jobId", { id: item.existing_id })}
                    </Link>
                  )}
                </Flex>
              );
            },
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
          {
            title: t("collectResult.column.actions"),
            key: "actions",
            hidden: !hasActions,
            render: (_, item) => {
              const id = availableId(item);
              return (
                id != null && (
                  <Button size="small" type="link" onClick={() => setInspectId(id)}>
                    {t("collectResult.action.inspect")}
                  </Button>
                )
              );
            },
          },
        ]}
      />
      {truncated && (
        <Typography.Text type="secondary">
          {t("aiJobs.duplicates.truncated", { count: items.length })}
        </Typography.Text>
      )}
      <CandidateInspectDrawer
        candidateId={inspectId}
        refreshKey={pendingRefreshKey}
        disabled={busy}
        scoreRunning={false}
        onClose={() => setInspectId(null)}
        onImportOne={(id) => doImport([id])}
        onDeleteOne={(id) => discard([id])}
      />
    </Flex>
  );
}

export default function DuplicateItemsCollapse({
  duplicate_items: items,
  duplicate_items_total: total,
  duplicate_items_truncated: truncated,
  ...controls
}: DuplicateItemsSummary & Controls) {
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
            <DuplicateItemsTable
              {...controls}
              items={items}
              truncated={!!truncated || count > items.length}
            />
          ),
        },
      ]}
    />
  );
}
