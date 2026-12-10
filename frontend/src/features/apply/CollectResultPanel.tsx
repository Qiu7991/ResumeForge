// SPDX-License-Identifier: Apache-2.0
import { Alert, App, Button, Collapse, Space, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  bulkDeleteCandidateJobs,
  importCandidateJobs,
  listCandidateJobs,
  startCandidateScore,
  type CandidateJobSort,
} from "../../api/candidateJob";
import { getExperiencePreference, saveExperiencePreference } from "../../api/jobHunt";
import { restoreTrashItems } from "../../api/trash";
import EmptyState from "../../components/common/EmptyState";
import PageSkeleton from "../../components/common/PageSkeleton";
import { useApi } from "../../hooks/useApi";
import { useToast } from "../../hooks/useToast";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { CandidateJob, CandidateJobImportResult } from "../../types";
import type { MaxAcceptableYears } from "../../types/jobHunt";
import { matchesExperienceFilter, type ExperienceFilter } from "../jobs/candidate/jdExperience";
import { UNDO_MAX_IDS } from "../trash/trashType";
import CollectImportedPanel from "./CollectImportedPanel";
import CandidateInspectDrawer from "./collect/CandidateInspectDrawer";
import CollectCandidateTable from "./collect/CollectCandidateTable";
import CollectExperienceControls from "./collect/CollectExperienceControls";
import CollectImportFeedback, { type ImportReview } from "./collect/CollectImportFeedback";
import CollectResultActionBar from "./collect/CollectResultActionBar";
import CollectResultHeader from "./collect/CollectResultHeader";
import { bulkEnqueueJobs, bulkEnqueueSummary } from "./queue/bulkEnqueue";

interface Props {
  taskId: number | null;
  disabled?: boolean;
  refreshKey?: string | number;
  onImported?: (result: CandidateJobImportResult) => void;
  scoreThreshold?: number;
  onScoreThresholdChange?: (next: number) => void;
  currentRunIds?: number[];
  showDirectQueue?: boolean;
  showFolderImport?: boolean;
  hideQueueColumn?: boolean;
  hideTitle?: boolean;
  scoreRunning?: boolean;
  onScoreStarted?: () => void;
  onPendingCountChange?: (count: number) => void;
}

export default function CollectResultPanel({
  taskId,
  disabled = false,
  refreshKey = 0,
  onImported,
  scoreThreshold,
  onScoreThresholdChange,
  currentRunIds,
  showDirectQueue = true,
  showFolderImport = false,
  hideQueueColumn = false,
  hideTitle = false,
  scoreRunning = false,
  onScoreStarted,
  onPendingCountChange,
}: Props) {
  useLocale();
  const { message } = App.useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [view, setView] = useState<"pending" | "imported">("pending");
  const [onlyCurrentTask, setOnlyCurrentTask] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [experienceFilter, setExperienceFilter] = useState<ExperienceFilter>("all");
  const [savingExperience, setSavingExperience] = useState(false);
  const experiencePreference = useApi(getExperiencePreference, [], {
    enabled: scoreThreshold !== undefined,
    refreshOnRequest: false,
  });
  const experienceLimit = experiencePreference.data?.max_acceptable_years;
  const [inspectId, setInspectId] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [startingScore, setStartingScore] = useState(false);
  const [lastResult, setLastResult] = useState<CandidateJobImportResult | null>(null);
  const [review, setReview] = useState<ImportReview | null>(null);
  const [sort, setSort] = useState<CandidateJobSort>(() =>
    scoreThreshold === undefined ? "created_desc" : "score_desc",
  );
  const collectTaskId = onlyCurrentTask ? (taskId ?? undefined) : undefined;
  const { data, loading, error, reload } = useApi<CandidateJob[]>(
    () =>
      listCandidateJobs({
        status: "pending",
        sort,
        ...(collectTaskId === undefined ? {} : { collectTaskId }),
      }),
    [refreshKey, sort, collectTaskId],
    { refetchOnFocus: {} },
  );

  const [prevTaskId, setPrevTaskId] = useState(taskId);
  if (prevTaskId !== taskId) {
    setPrevTaskId(taskId);
    setSelectedIds([]);
    setLastResult(null);
    setReview(null);
  }
  if (onlyCurrentTask && taskId === null && !currentRunIds?.length) {
    setOnlyCurrentTask(false);
    setSelectedIds([]);
  }

  const pendingCount = data?.length ?? 0;
  useEffect(() => {
    onPendingCountChange?.(pendingCount);
  }, [pendingCount, onPendingCountChange]);

  const currentRun = onlyCurrentTask && taskId === null ? new Set(currentRunIds) : null;
  const query = keyword.trim().toLowerCase();
  const candidates = (data ?? []).filter(
    (row) =>
      (collectTaskId === undefined || row.collect_task_id === collectTaskId) &&
      (!currentRun || currentRun.has(row.id)) &&
      matchesExperienceFilter(experienceFilter, row.jd_experience, experienceLimit) &&
      (!query ||
        [row.title, row.company, row.location].some((value) =>
          value?.toLowerCase().includes(query),
        )),
  );
  const visibleIds = new Set(candidates.map((row) => row.id));
  const selection = selectedIds.filter((id) => visibleIds.has(id));
  const above =
    scoreThreshold === undefined
      ? []
      : candidates.filter((row) => row.score_total != null && row.score_total >= scoreThreshold);
  const aboveIds = new Set(above.map((row) => row.id));
  const below = candidates.filter((row) => !aboveIds.has(row.id));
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

  const doImport = async (
    ids: number[],
    { queue = false, folderId }: { queue?: boolean; folderId?: number | null } = {},
  ) => {
    if (!ids.length) return;
    setImporting(true);
    try {
      const result =
        folderId === undefined
          ? await importCandidateJobs(ids)
          : await importCandidateJobs(ids, folderId);
      setLastResult(result);
      if (queue) {
        const jobIds = result.results.flatMap((item) =>
          (item.outcome === "imported" || item.outcome === "duplicate") && item.job_id
            ? [item.job_id]
            : [],
        );
        if (!jobIds.length) {
          message.warning(t("collectResult.queue.nothingToQueue"));
          await reload();
          return;
        }
        const outcome = await bulkEnqueueJobs(jobIds);
        message.success({
          content: (
            <span>
              {t("collectResult.queue.success", {
                count: result.imported,
                summary: bulkEnqueueSummary(outcome),
              })}
              <Button
                type="link"
                size="small"
                style={{ padding: 0 }}
                onClick={() => navigate("/apply?tab=queue")}
              >
                {t("collectResult.queue.successAction")}
              </Button>
            </span>
          ),
          duration: 6,
        });
      } else if (result.imported > 0) {
        const importedJobIds = result.results.flatMap((item) =>
          item.outcome === "imported" && item.job_id ? [item.job_id] : [],
        );
        setReview({ count: result.imported, ids: importedJobIds });
        message.success({
          content: (
            <span>
              {t("collectResult.import.success", { count: result.imported })}
              <Button
                type="link"
                size="small"
                style={{ padding: 0 }}
                onClick={() => navigate("/jobs")}
              >
                {t("collectResult.import.successAction")}
              </Button>
            </span>
          ),
          duration: 6,
        });
      } else {
        message.warning(
          t("collectResult.import.noneAdded", {
            count: result.results.filter((item) => item.outcome !== "imported").length,
          }),
        );
      }
      setSelectedIds((previous) => previous.filter((id) => !ids.includes(id)));
      await reload();
      onImported?.(result);
    } catch (err) {
      message.error(
        err instanceof Error
          ? err.message
          : t(queue ? "collectResult.queue.failed" : "collectResult.import.failed"),
      );
    } finally {
      setImporting(false);
    }
  };

  const discard = async (ids: number[]) => {
    if (!ids.length) return;
    setDeleting(true);
    try {
      const { deleted } = await bulkDeleteCandidateJobs(ids);
      const label = t("collectResult.action.deleted", { count: deleted });
      if (deleted === ids.length && ids.length <= UNDO_MAX_IDS) {
        toast.undo(label, {
          label: t("toast.undo.label"),
          onClick: async () => {
            const result = await restoreTrashItems(
              ids.map((id) => ({ type_key: "candidate_job", id })),
            );
            if (result.restored > 0) {
              toast.success(t("toast.restored.batch", { count: result.restored }));
              await reload();
            } else {
              toast.error(t("toast.restore.failed"));
            }
          },
        });
      } else {
        toast.success(label);
      }
      setSelectedIds((previous) => previous.filter((id) => !ids.includes(id)));
      setInspectId((previous) => (previous !== null && ids.includes(previous) ? null : previous));
      await reload();
    } catch (err) {
      message.error(err instanceof Error ? err.message : t("collectResult.action.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  };

  const runScore = async (ids: number[], force: boolean) => {
    if (!ids.length || startingScore || scoreRunning) return;
    setStartingScore(true);
    try {
      const scoreTask = await startCandidateScore({ candidateIds: ids, force });
      if (scoreTask.error) message.error(scoreTask.error);
      onScoreStarted?.();
    } catch (err) {
      message.error(err instanceof Error ? err.message : t("collectResult.action.scoreFailed"));
    } finally {
      setStartingScore(false);
    }
  };

  const renderTable = (rows: CandidateJob[]) => (
    <CollectCandidateTable
      rows={rows}
      experienceLimit={experienceLimit}
      selectedIds={selection}
      onSelect={setSelectedIds}
      sort={sort}
      onSort={setSort}
      onInspect={setInspectId}
      onDelete={hideQueueColumn ? (id) => void discard([id]) : undefined}
      disabled={busy}
    />
  );

  return (
    <div className="apply-collect-result">
      <Space orientation="vertical" size={8} style={{ width: "100%" }}>
        <CollectResultHeader
          view={view}
          onViewChange={setView}
          taskId={taskId}
          hideTitle={hideTitle}
          currentRunCount={currentRunIds?.length}
          onlyCurrentTask={onlyCurrentTask}
          onOnlyCurrentTaskChange={(checked) => {
            setOnlyCurrentTask(checked);
            setSelectedIds([]);
          }}
        />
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
            {(!!data?.length || scoreThreshold !== undefined) && (
              <CollectResultActionBar
                candidates={candidates}
                aboveIds={scoreThreshold === undefined ? undefined : Array.from(aboveIds)}
                selectedIds={selection}
                onSelect={setSelectedIds}
                disabled={disabled}
                importing={importing}
                deleting={deleting}
                onImport={(folderId) => void doImport(selection, { folderId })}
                showFolderImport={showFolderImport}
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
                scoreThreshold={scoreThreshold}
                onScoreThresholdChange={onScoreThresholdChange}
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
              <EmptyState
                description={t(
                  experienceFilter !== "all"
                    ? "aiJobs.experience.noMatches"
                    : query
                      ? "collectResult.emptySearch"
                      : onlyCurrentTask
                        ? "collectResult.emptyCurrentTask"
                        : "collectResult.empty",
                )}
              />
            ) : scoreThreshold === undefined ? (
              renderTable(candidates)
            ) : (
              <>
                <Typography.Text strong>
                  {t("aiJobs.hunt.above", { score: scoreThreshold })}
                  <Typography.Text type="secondary" style={{ marginInlineStart: 8 }}>
                    {above.length}
                  </Typography.Text>
                </Typography.Text>
                {above.length > 0 ? (
                  renderTable(above)
                ) : (
                  <EmptyState
                    description={t("aiJobs.hunt.emptyAbove", { score: scoreThreshold })}
                  />
                )}
                {below.length > 0 && (
                  <Collapse
                    size="small"
                    items={[
                      {
                        key: "below",
                        label: (
                          <Space size={8}>
                            {t("aiJobs.hunt.below", { score: scoreThreshold })}
                            <Tag>{below.length}</Tag>
                          </Space>
                        ),
                        children: renderTable(below),
                      },
                    ]}
                  />
                )}
              </>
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
