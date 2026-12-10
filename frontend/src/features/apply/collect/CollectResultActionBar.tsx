// SPDX-License-Identifier: Apache-2.0
import { SendOutlined, UploadOutlined } from "@ant-design/icons";
import { Button, Input, InputNumber, Popconfirm, Segmented, Space, Tooltip } from "antd";
import { useId, type ReactNode } from "react";
import type { CandidateJobSort } from "../../../api/candidateJob";
import { listJobFolders } from "../../../api/jobFolders";
import { useApi } from "../../../hooks/useApi";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CandidateJob } from "../../../types";
import CandidateFolderImport from "../../jobs/candidate/CandidateFolderImport";
import { UNDO_MAX_IDS } from "../../trash/trashType";
import BackfillCandidateCompanyButton from "../BackfillCandidateCompanyButton";

interface Props {
  candidates: CandidateJob[];
  aboveIds?: number[];
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  disabled: boolean;
  importing: boolean;
  deleting: boolean;
  onImport: (folderId?: number | null) => void;
  showFolderImport: boolean;
  onImportAndQueue?: () => void;
  onBulkDelete: () => void;
  onStartScore?: (ids: number[], force: boolean) => void;
  scoreRunning: boolean;
  keyword: string;
  onKeywordChange: (value: string) => void;
  sort?: CandidateJobSort;
  onSort: (sort: CandidateJobSort) => void;
  scoreThreshold?: number;
  onScoreThresholdChange?: (next: number) => void;
  experienceControls?: ReactNode;
}

export default function CollectResultActionBar({
  candidates,
  aboveIds,
  selectedIds,
  onSelect,
  disabled,
  importing,
  deleting,
  onImport,
  showFolderImport,
  onImportAndQueue,
  onBulkDelete,
  onStartScore,
  scoreRunning,
  keyword,
  onKeywordChange,
  sort,
  onSort,
  scoreThreshold,
  onScoreThresholdChange,
  experienceControls,
}: Props) {
  useLocale();
  const groupId = useId();
  const folders = useApi(listJobFolders, [], { enabled: showFolderImport, refetchOnFocus: {} });
  const count = selectedIds.length;
  const busy = disabled || importing || deleting;
  const unscored = candidates.filter((row) => row.score_total == null).map((row) => row.id);
  const unscoredIds = new Set(unscored);
  const selectAll = aboveIds ?? candidates.map((row) => row.id);
  const selectAllLabel = aboveIds
    ? t("collectResult.action.selectPriorities", { count: aboveIds.length })
    : t("collectResult.action.selectAll");
  const importLabel = count
    ? t("collectResult.import.labelWithCount", { count })
    : t("collectResult.import.label");
  const scoreLabel = count
    ? t("collectResult.action.scoreSelected", { count })
    : t("collectResult.action.scoreUnscored", { count: unscored.length });
  const deleteLabel = t("collectResult.action.deleteSelected");
  const deleteButton = (
    <Button size="small" danger loading={deleting} disabled={busy || !count || undefined}>
      {deleteLabel}
    </Button>
  );

  return (
    <div className="collect-result-action-bar">
      <Space size={8} wrap>
        {showFolderImport ? (
          <CandidateFolderImport
            busy={busy}
            importing={importing}
            hasSelection={count > 0}
            folders={folders.data?.items}
            label={importLabel}
            icon={<UploadOutlined />}
            onImport={onImport}
          />
        ) : (
          <Button
            size="small"
            type="primary"
            icon={<UploadOutlined />}
            loading={importing}
            disabled={busy || !count || undefined}
            aria-label={importLabel}
            onClick={() => onImport()}
          >
            {importLabel}
          </Button>
        )}
        {onImportAndQueue && (
          <Tooltip title={t("collectResult.queue.tooltip")}>
            <Button
              size="small"
              icon={<SendOutlined />}
              loading={importing}
              disabled={busy || !count || undefined}
              aria-label={t("collectResult.queue.aria", { count })}
              onClick={onImportAndQueue}
            >
              {t("collectResult.queue.label")}
            </Button>
          </Tooltip>
        )}
        {count > UNDO_MAX_IDS ? (
          <Popconfirm
            title={t("collectResult.action.confirmDelete", { count })}
            description={t("collectResult.action.deleteHint")}
            okText={deleteLabel}
            okButtonProps={{ danger: true }}
            onConfirm={onBulkDelete}
          >
            {deleteButton}
          </Popconfirm>
        ) : (
          <Button
            size="small"
            danger
            loading={deleting}
            disabled={busy || !count || undefined}
            onClick={onBulkDelete}
          >
            {deleteLabel}
          </Button>
        )}
        {onStartScore && (count > 0 || unscored.length > 0 || scoreRunning) && (
          <Button
            size="small"
            loading={scoreRunning}
            disabled={busy || scoreRunning || (!count && !unscored.length) || undefined}
            onClick={() =>
              onStartScore(
                count ? selectedIds : unscored,
                count > 0 && selectedIds.every((id) => !unscoredIds.has(id)),
              )
            }
          >
            {scoreLabel}
          </Button>
        )}
        <Button
          size="small"
          aria-label={selectAllLabel}
          disabled={busy || !selectAll.length || undefined}
          onClick={() => onSelect(selectAll)}
        >
          {selectAllLabel}
        </Button>
        <Button
          size="small"
          aria-label={t("collectResult.action.clearSelection")}
          disabled={busy || !count || undefined}
          onClick={() => onSelect([])}
        >
          {t("collectResult.action.clearSelection")}
        </Button>
        <BackfillCandidateCompanyButton
          candidates={candidates}
          selectedIds={selectedIds}
          disabled={busy || undefined}
        />
      </Space>
      <div className="collect-result-action-filters">
        {sort && (
          <Segmented
            size="small"
            name={`collect-result-sort-${groupId}`}
            aria-label={t("collectResult.sort.label")}
            disabled={busy || undefined}
            value={sort === "created_desc" ? "created_desc" : "score_desc"}
            onChange={onSort}
            options={[
              { label: t("collectResult.sort.latest"), value: "created_desc" },
              { label: t("collectResult.sort.score"), value: "score_desc" },
            ]}
          />
        )}
        <Input.Search
          size="small"
          allowClear
          value={keyword}
          aria-label={t("collectResult.filter.keyword")}
          placeholder={t("collectResult.filter.keyword")}
          onChange={(event) => onKeywordChange(event.target.value)}
        />
        {scoreThreshold !== undefined && onScoreThresholdChange && (
          <label className="collect-result-score-filter">
            {t("aiJobs.hunt.threshold")}
            <InputNumber
              aria-label={t("aiJobs.hunt.threshold")}
              size="small"
              min={0}
              max={100}
              step={5}
              value={scoreThreshold}
              onChange={(value) => {
                if (value !== null) onScoreThresholdChange(Math.min(100, Math.max(0, value)));
              }}
            />
          </label>
        )}
        {experienceControls}
      </div>
    </div>
  );
}
