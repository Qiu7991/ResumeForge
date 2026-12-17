// SPDX-License-Identifier: Apache-2.0
import { Alert, App, Space, Typography } from "antd";
import { useState } from "react";
import { getExperiencePreference, saveExperiencePreference } from "../../api/jobHunt";
import EmptyState from "../../components/common/EmptyState";
import PageSkeleton from "../../components/common/PageSkeleton";
import { useApi } from "../../hooks/useApi";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { CandidateJob, CandidateJobImportResult } from "../../types";
import type { DuplicateItem } from "../../types/collectDuplicates";
import type { MaxAcceptableYears } from "../../types/jobHunt";
import { matchesExperienceFilter, type ExperienceFilter } from "../jobs/candidate/jdExperience";
import CollectImportedPanel from "./CollectImportedPanel";
import CandidateInspectDrawer from "./collect/CandidateInspectDrawer";
import CollectCandidateTable from "./collect/CollectCandidateTable";
import CollectExperienceControls from "./collect/CollectExperienceControls";
import CollectImportFeedback from "./collect/CollectImportFeedback";
import CollectResultActionBar from "./collect/CollectResultActionBar";
import CollectResultHeader from "./collect/CollectResultHeader";
import ScoreThresholdBar from "./collect/ScoreThresholdBar";
import { useCollectCandidateActions } from "./collect/useCollectCandidateActions";
import {
  isLowScoreCandidate,
  useCollectResultState,
  type CollectResultScope,
} from "./collect/useCollectResultState";
import { usePendingCollectCandidates } from "./collect/usePendingCollectCandidates";

interface Props {
  taskId: number | null;
  disabled?: boolean;
  refreshKey?: string | number;
  onImported?: (result: CandidateJobImportResult) => void;
  scoreThreshold?: number;
  onScoreThresholdChange?: (next: number) => void;
  currentRunIds?: number[];
  runKey?: string | number | null;
  completedRunKey?: string | number | null;
  duplicateItems?: DuplicateItem[];
  scope?: CollectResultScope;
  onPendingChanged?: () => void;
  showDirectQueue?: boolean;
  showFolderImport?: boolean;
  hideQueueColumn?: boolean;
  hideTitle?: boolean;
  scoreRunning?: boolean;
  onScoreStarted?: () => void;
}

export default function CollectResultPanel({
  taskId,
  disabled = false,
  refreshKey = 0,
  onImported,
  scoreThreshold,
  onScoreThresholdChange,
  currentRunIds,
  runKey = taskId,
  completedRunKey,
  duplicateItems,
  scope,
  onPendingChanged,
  showDirectQueue = true,
  showFolderImport = false,
  hideQueueColumn = false,
  hideTitle = false,
  scoreRunning = false,
  onScoreStarted,
}: Props) {
  useLocale();
  const { message } = App.useApp();
  const [keyword, setKeyword] = useState("");
  const [experienceFilter, setExperienceFilter] = useState<ExperienceFilter>("all");
  const [savingExperience, setSavingExperience] = useState(false);
  const experiencePreference = useApi(getExperiencePreference, [], {
    enabled: scoreThreshold !== undefined,
    refreshOnRequest: false,
  });
  const experienceLimit = experiencePreference.data?.max_acceptable_years;
  const {
    directOnly,
    setDirectOnly,
    hideWarning,
    setHideWarning,
    view,
    setView,
    sort,
    setSort,
    hasRun,
    getRunRows,
  } = useCollectResultState({
    taskId,
    runKey,
    completedRunKey,
    currentRunIds,
    duplicateItems,
    scope,
    scoreThreshold,
  });
  const { data, loading, error, reload, setData } = usePendingCollectCandidates(refreshKey, sort);
  const actions = useCollectCandidateActions({
    reload: async () => {
      if (onPendingChanged) onPendingChanged();
      else await reload();
    },
    onProcessed: (ids) => setData((rows) => rows?.filter((row) => !ids.includes(row.id))),
    onImported,
    scoreRunning,
    onScoreStarted,
  });
  const {
    selectedIds,
    setSelectedIds,
    inspectId,
    setInspectId,
    importing,
    deleting,
    startingScore,
    lastResult,
    setLastResult,
    review,
    setReview,
    doImport,
    discard,
    runScore,
  } = actions;

  const [previousRun, setPreviousRun] = useState(runKey);
  const [previousView, setPreviousView] = useState(view);
  if (previousRun !== runKey || previousView !== view) {
    setPreviousRun(runKey);
    setPreviousView(view);
    setSelectedIds([]);
    setInspectId(null);
    setLastResult(null);
    setReview(null);
    if (view === "current") {
      setKeyword("");
      setExperienceFilter("all");
    }
  }

  const thresholdEnabled = scoreThreshold !== undefined;
  const current = view === "current";
  const lowScore = view === "low_score";
  const run = getRunRows(data ?? []);
  const isLow = (row: CandidateJob) => isLowScoreCandidate(row, scoreThreshold);
  const pending = (data ?? []).filter((row) => !isLow(row));
  const lowScoreRows = (data ?? []).filter(isLow);
  const currentRows = run.rows.filter((row) => !isLow(row));
  const lowScoreRunCount = run.rows.length - currentRows.length;
  const query = keyword.trim().toLowerCase();
  const matching = (current ? currentRows : lowScore ? lowScoreRows : pending).filter(
    (row) =>
      matchesExperienceFilter(experienceFilter, row.jd_experience, experienceLimit) &&
      (!query ||
        [row.title, row.company, row.location].some((value) =>
          value?.toLowerCase().includes(query),
        )),
  );
  const candidates = matching.filter(
    (row) =>
      (!directOnly || row.recruiter_kind === "decision_maker") &&
      (!hideWarning || !row.repeat_active_warning),
  );
  const prioritizeScored =
    !lowScore &&
    scoreThreshold !== undefined &&
    scoreThreshold > 0 &&
    candidates.some((row) => row.score_total != null) &&
    candidates.some((row) => row.score_total == null);
  const visibleIds = new Set(candidates.map((row) => row.id));
  const selection = selectedIds.filter((id) => visibleIds.has(id));
  if (thresholdEnabled && selection.length !== selectedIds.length) setSelectedIds(selection);

  const emptyDescription =
    current && currentRows.length === 0 && lowScoreRunCount > 0 && scoreThreshold !== undefined
      ? t("collectResult.emptyCurrentLowScore", { score: scoreThreshold, count: lowScoreRunCount })
      : t(
          experienceFilter !== "all"
            ? "aiJobs.experience.noMatches"
            : query || directOnly || hideWarning
              ? "collectResult.emptySearch"
              : current
                ? "collectResult.emptyCurrentTask"
                : lowScore
                  ? "collectResult.emptyLowScore"
                  : "collectResult.empty",
        );
  const busy = disabled || importing || deleting;

  const updateExperience = async (limit: MaxAcceptableYears) => {
    if (savingExperience || experienceLimit === limit) return;
    setSavingExperience(true);
    try {
      experiencePreference.setData(await saveExperiencePreference({ max_acceptable_years: limit }));
    } catch {
      message.error(t("aiJobs.experience.saveFailed"));
    } finally {
      setSavingExperience(false);
    }
  };

  const renderTable = (rows: CandidateJob[]) => (
    <CollectCandidateTable
      rows={rows}
      experienceLimit={experienceLimit}
      selectedIds={selection}
      onSelect={setSelectedIds}
      sort={sort}
      onSort={busy || (current && !thresholdEnabled) ? undefined : setSort}
      runLabels={current ? run.labels : undefined}
      hideQueueColumn={hideQueueColumn}
      onInspect={setInspectId}
      onDelete={hideQueueColumn || current ? (id) => void discard([id]) : undefined}
      disabled={busy}
    />
  );

  return (
    <div className="apply-collect-result">
      <Space orientation="vertical" size={8} style={{ width: "100%" }}>
        <CollectResultHeader
          signals={{
            directOnly,
            setDirectOnly,
            hideWarning,
            setHideWarning,
            directCount: matching.filter((row) => row.recruiter_kind === "decision_maker").length,
            warningCount: matching.filter((row) => row.repeat_active_warning).length,
          }}
          view={view}
          onViewChange={setView}
          hideTitle={hideTitle}
          hasRun={hasRun}
          currentRunCount={currentRows.length}
          pendingCount={pending.length}
          lowScoreCount={thresholdEnabled ? lowScoreRows.length : undefined}
        />
        {view !== "imported" && scoreThreshold !== undefined && (
          <ScoreThresholdBar threshold={scoreThreshold} onChange={onScoreThresholdChange} />
        )}
        {view === "imported" ? (
          <CollectImportedPanel
            taskId={taskId}
            disabled={disabled}
            refreshKey={refreshKey}
            experienceLimit={experienceLimit}
          />
        ) : (
          <>
            {error && <Alert type="error" showIcon title={error} />}
            <CollectImportFeedback
              review={review}
              result={lastResult}
              onCloseReview={() => setReview(null)}
              onCloseProblems={() => setLastResult(null)}
            />
            {(thresholdEnabled || view === "pending" || candidates.length > 0) && (
              <CollectResultActionBar
                candidates={candidates}
                prioritizeScored={prioritizeScored}
                selectedIds={selection}
                onSelect={setSelectedIds}
                disabled={disabled}
                importing={importing}
                deleting={deleting}
                onImport={(folderId) => void doImport(selection, { folderId })}
                showFolderImport={showFolderImport || current}
                onImportAndQueue={
                  showDirectQueue ? () => void doImport(selection, { queue: true }) : undefined
                }
                onBulkDelete={() => void discard(selection)}
                onStartScore={
                  onScoreStarted ? (ids, force) => void runScore(ids, force) : undefined
                }
                scoreRunning={scoreRunning || startingScore}
                keyword={keyword}
                onKeywordChange={(value) => {
                  setKeyword(value);
                  setSelectedIds([]);
                }}
                sort={current && !thresholdEnabled ? undefined : sort}
                onSort={setSort}
                experienceControls={
                  scoreThreshold !== undefined && (
                    <CollectExperienceControls
                      limit={experienceLimit}
                      pending={experiencePreference.loading || savingExperience}
                      loadFailed={!!experiencePreference.error}
                      disabled={busy}
                      filter={experienceFilter}
                      onRetry={() => void experiencePreference.reload()}
                      onSave={(limit) => void updateExperience(limit)}
                      onFilter={(filter) => {
                        setExperienceFilter(filter);
                        setSelectedIds([]);
                        setInspectId(null);
                      }}
                    />
                  )
                }
              />
            )}
            {loading && candidates.length === 0 ? (
              <PageSkeleton rows={4} card={false} />
            ) : candidates.length === 0 ? (
              <EmptyState description={emptyDescription} />
            ) : (
              renderTable(candidates)
            )}
            <Typography.Text type="secondary">
              {t(showDirectQueue ? "collectResult.footnote" : "collectResult.review.hint")}
            </Typography.Text>
            <CandidateInspectDrawer
              candidateId={inspectId}
              experienceLimit={experienceLimit}
              refreshKey={refreshKey}
              disabled={busy}
              scoreRunning={startingScore || scoreRunning}
              onClose={() => setInspectId(null)}
              onImportOne={(id) => doImport([id])}
              onDeleteOne={(id) => void discard([id])}
              onScoreOne={onScoreStarted ? (id, force) => void runScore([id], force) : undefined}
            />
          </>
        )}
      </Space>
    </div>
  );
}
