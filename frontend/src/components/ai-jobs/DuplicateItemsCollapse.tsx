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
import { useDuplicateRecovery } from "./useDuplicateRecovery";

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
type DuplicateFilter = "history" | "similar" | DuplicateReason;

const matchLabels = {
  url: "aiJobs.duplicates.matchUrl",
  exact_title: "aiJobs.duplicates.matchExact",
  similar_title: "aiJobs.duplicates.matchSimilar",
} as const;

function matchesFilter(item: DuplicateRow, filter: DuplicateFilter) {
  if (filter === "history") return item.reason !== "in_run";
  if (filter === "similar") return item.reason !== "in_run" && item.match_type === "similar_title";
  return item.reason === filter;
}

function DuplicateItemsTable({
  items,
  truncated,
  historyCount,
  inRunCount,
  disabled = false,
  pendingRefreshKey = 0,
  onPendingChanged,
}: Controls & {
  items: DuplicateItem[];
  truncated: boolean;
  historyCount: number;
  inRunCount: number;
}) {
  useLocale();
  const hasCandidate = items.some(
    ({ reason, existing_id }) => reason === "existing_candidate" && existing_id != null,
  );
  const pending = usePendingCollectCandidates(pendingRefreshKey, "created_desc", hasCandidate);
  async function reload() {
    if (onPendingChanged) onPendingChanged();
    else await pending.reload();
  }
  const recovery = useDuplicateRecovery(reload);
  const actions = useCollectCandidateActions({
    reload,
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
  const [filter, setFilter] = useState<DuplicateFilter>("history");
  const rows = items.map((item, key) => ({ ...item, key }));
  const visible = rows.filter((item) => matchesFilter(item, filter));
  const historyShown = rows.filter((item) => matchesFilter(item, "history")).length;
  const inRunShown = rows.length - historyShown;
  const filters: { value: DuplicateFilter; label: MessageKey; count: number }[] = [
    {
      value: "similar",
      label: "aiJobs.duplicates.suspected",
      count: rows.filter((row) => matchesFilter(row, "similar")).length,
    },
    { value: "history", label: "aiJobs.duplicates.allHistory", count: historyCount },
    ...(["existing_candidate", "existing_job", "trashed_job"] as const).map((value) => ({
      value,
      label: reasons[value].label,
      count: rows.filter((row) => row.reason === value).length,
    })),
    { value: "in_run", label: reasons.in_run.label, count: inRunCount },
  ];
  const pendingIds = new Set(pending.data?.map((row) => row.id));
  const availableId = ({ reason, existing_id }: DuplicateItem) =>
    reason === "existing_candidate" && existing_id != null && pendingIds.has(existing_id)
      ? existing_id
      : null;
  const matchingKeys = selectedKeys.filter((key) => items[key] && availableId(items[key]) != null);
  const selection = [...new Set(matchingKeys.flatMap((key) => items[key].existing_id ?? []))];
  const hasActions = visible.some((item) => availableId(item) != null);
  const folders = useApi(listJobFolders, [], { enabled: hasActions, refetchOnFocus: {} });
  const busy = disabled || importing || deleting;

  return (
    <Flex vertical gap={8}>
      <Flex gap={8} wrap>
        {filters
          .filter(({ value, count }) =>
            value === "in_run" ? inRunShown > 0 : value !== "similar" || count > 0,
          )
          .map(({ value, label, count }) => (
            <Button
              key={value}
              size="small"
              shape="round"
              color={value === "similar" ? "orange" : filter === value ? "primary" : "default"}
              variant={filter === value ? "solid" : "outlined"}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setSelectedKeys([]);
              }}
            >
              {t("aiJobs.duplicates.filterCount", { label: t(label), count })}
            </Button>
          ))}
      </Flex>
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
        dataSource={visible}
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
                  {item.match_type === "similar_title" && item.existing_title && (
                    <Typography.Text type="secondary">
                      {t("aiJobs.duplicates.oldTitle", { title: item.existing_title })}
                    </Typography.Text>
                  )}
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
                  {item.match_type && (
                    <Tag color={item.match_type === "similar_title" ? "orange" : "default"}>
                      {t(matchLabels[item.match_type])}
                    </Tag>
                  )}
                  {item.reason === "existing_candidate" && item.existing_score != null && (
                    <Tag color="blue">
                      {t("aiJobs.duplicates.oldScore", { score: item.existing_score })}
                    </Tag>
                  )}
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
            hidden: filter === "in_run",
            render: (_, item) => {
              const id = availableId(item);
              const canForce =
                item.reason !== "in_run" &&
                (item.reason !== "existing_candidate" || item.match_type === "similar_title");
              return (
                <Flex wrap gap={4}>
                  {id != null && (
                    <Button size="small" type="link" onClick={() => setInspectId(id)}>
                      {t("collectResult.action.inspect")}
                    </Button>
                  )}
                  {canForce && recovery.renderStage(item, busy)}
                  {item.reason === "trashed_job" &&
                    item.existing_id != null &&
                    recovery.renderRestore(item, busy)}
                </Flex>
              );
            },
          },
        ]}
      />
      {(filter === "in_run" ? inRunCount > inRunShown : truncated) && (
        <Typography.Text type="secondary">
          {t("aiJobs.duplicates.truncated", {
            count: filter === "in_run" ? inRunShown : historyShown,
          })}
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
  duplicate_items: items = [],
  duplicate_items_total: total,
  duplicate_items_truncated: truncated,
  in_run_duplicate_count: inRunTotal,
  in_run_duplicate_items: inRunItems = [],
  ...controls
}: DuplicateItemsSummary & Controls) {
  useLocale();
  const recorded = Array.isArray(items) ? items : [];
  const history = recorded.filter((item) => item.reason !== "in_run");
  const legacyInRun = recorded.filter((item) => item.reason === "in_run");
  const inRun = Array.isArray(inRunItems) && inRunTotal != null ? inRunItems : legacyInRun;
  const count = Math.max((total ?? 0) - legacyInRun.length, history.length);
  const inRunCount = Math.max(inRunTotal ?? 0, inRun.length);
  if (history.length === 0 && inRunCount === 0) return null;
  return (
    <Collapse
      size="small"
      items={[
        {
          key: "duplicates",
          label: (
            <Space wrap>
              {t("aiJobs.duplicates.title", { count })}
              {inRunCount > 0 && (
                <Typography.Text type="secondary">
                  {t("aiJobs.duplicates.inRunCount", { count: inRunCount })}
                </Typography.Text>
              )}
            </Space>
          ),
          children: (
            <DuplicateItemsTable
              {...controls}
              items={[...history, ...inRun]}
              historyCount={count}
              inRunCount={inRunCount}
              truncated={!!truncated || count > history.length}
            />
          ),
        },
      ]}
    />
  );
}
