// SPDX-License-Identifier: Apache-2.0
/** 岗位广场：搜索筛选、手动添加、详情与生成简历入口。 */
import { App } from "antd";
import type { TableRowSelection } from "antd/es/table/interface";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { markCandidateJobImported } from "../api/candidateJob";
import GenerateResumeModal from "../features/resume/generate/GenerateResumeModal";
import JobAnalysisModal from "../features/jobs/JobAnalysisModal";
import JobDetailDrawer from "../features/jobs/JobDetailDrawer";
import JobFormModal from "../features/jobs/JobFormModal";
import JobMatchModal from "../features/jobs/JobMatchModal";
import JobMatchBatchPanel from "../features/jobs/JobMatchBatchPanel";
import ManualResumeModal from "../features/resume/list/ManualResumeModal";
import { candidateImportSource } from "../utils/jobSource";
import CandidateJobsDrawer from "../features/jobs/CandidateJobsDrawer";
import { candidateToJobPayload } from "../features/jobs/candidate/candidatePayload";
import { JobImportModal } from "../features/jobs/JobImportModal";
import { ImportFromUrlLauncher } from "../features/jobs/ImportFromUrlLauncher";
import JobCompletenessFilter from "../features/jobs/JobCompletenessFilter";
import JobFolderBar from "../features/jobs/JobFolderBar";
import { JobFolderContext } from "../features/jobs/jobFolderContext";
import JobTable from "../features/jobs/JobTable";
import { useJobTrackForm } from "../features/jobs/useJobTrackForm";
import TrackFormModal from "../features/tracker/TrackFormModal";
import ErrorState from "../components/common/ErrorState";
import type { CandidateJobDetail, Job, JobList } from "../types";
import { BatchToolbar } from "./jobs/BatchToolbar";
import { buildBulkRowActions } from "./jobs/bulkActionItems";
import { JobFilterBar } from "./jobs/JobFilterBar";
import JobPositionNotice from "./jobs/JobPositionNotice";
import type { BatchAction } from "./jobs/jobFilterOptions";
import { useJobsImportBridge } from "./jobs/useJobsImportBridge";
import { useJobBulkActions } from "./jobs/useJobBulkActions";
import BatchConfigModal from "../features/batch/BatchConfigModal";
import { useJobBackfill } from "./jobs/useJobBackfill";
import { useJobQueue } from "./jobs/useJobQueue";
import { useJobWebForm } from "./jobs/useJobWebForm";
import { JOB_PAGE_SIZE_OPTIONS, useJobsPageState } from "./jobs/useJobsPageState";
import { useJobsTableActions } from "./jobs/useJobsTableActions";
import { useJobsPageFolders } from "./jobs/useJobsPageFolders";
import { useSelectAllJobs } from "./jobs/useSelectAllJobs";
import { useJobBatchActions } from "./jobs/useJobBatchActions";
import { useJobFavorite } from "./jobs/useJobFavorite";
import { useJobsDeepLinkEffects } from "./jobs/useJobsDeepLinkEffects";
import { useJobNoteEditor } from "./jobs/useJobNoteEditor";
import { useRemoveJob } from "./jobs/useRemoveJob";
import { registerJobCreateHandler } from "../features/shortcuts/runtimeTargets";
import { t } from "../i18n";
import { useLocale } from "../i18n/i18nContext";
import { DEFAULT_JOB_SORT_STATE, isDefaultJobSort } from "../utils/jobSort";

export default function JobsPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const {
    keyword,
    setKeyword,
    jobType,
    setJobType,
    status,
    setStatus,
    sourceKind,
    setSourceKind,
    incomplete,
    setIncomplete,
    folderId,
    selectFolder,
    folders,
    sortState,
    applySort,
    page,
    setPage,
    pageSize,
    setPageSize,
    detailJob,
    setDetailJob,
    openDetail,
    closeDetail,
    patchJob,
    highlightedJobId,
    positionMissing,
    clearFiltersAndLocate,
    collectTaskIdsKey,
    collectTaskIds,
    jobs,
    loading,
    reload,
    error,
  } = useJobsPageState();

  // 页内收录（浏览器扩展悬浮按钮，B-6）：`?import_url=` 进来时自动导入、提示并切详情。
  useJobsImportBridge(reload);

  const [formOpen, setFormOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [generateJob, setGenerateJob] = useState<Job | null>(null);
  const [manualResumeJob, setManualResumeJob] = useState<Job | null>(null);
  const [analysisJob, setAnalysisJob] = useState<Job | null>(null);
  const [matchJob, setMatchJob] = useState<Job | null>(null);
  const [matchBatchOpen, setMatchBatchOpen] = useState(false);
  const [matchBatchView, setMatchBatchView] = useState<"setup" | "history">("setup");
  // 筛选条入口 = 横向对比；批量菜单的「匹配度分析」= 逐岗结论。两者共用同一个面板。
  const [matchBatchMode, setMatchBatchMode] = useState<"match" | "compare">("compare");
  const [selectedJobIds, setSelectedJobIds] = useState<number[]>([]);
  const [batchStatus, setBatchStatus] = useState<string>();
  const [batchAction, setBatchAction] = useState<BatchAction>(null);
  const [favoriteJobId, setFavoriteJobId] = useState<number | null>(null);
  const [candidatesOpen, setCandidatesOpen] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);
  // 导入用**详情**那一份：列表不带 JD，用它预填表单会得到一个没有岗位描述的空表单。
  const [importCandidate, setImportCandidate] = useState<CandidateJobDetail | null>(null);
  const presetJob = useMemo(
    () => (importCandidate ? candidateToJobPayload(importCandidate) : undefined),
    [importCandidate],
  );
  const [importedCandidateId, setImportedCandidateId] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const trackForm = useJobTrackForm();

  useEffect(() => {
    registerJobCreateHandler(() => {
      setEditingJob(null);
      setImportCandidate(null);
      setFormOpen(true);
    });
    return () => registerJobCreateHandler(null);
  }, []);

  useJobsDeepLinkEffects({
    detailJob,
    setMatchBatchView,
    setMatchBatchOpen,
    setAnalysisJob,
  });

  useEffect(() => {
    if (error) message.error(error);
  }, [error, message]);

  // 新采集批次到达时自动打开抽屉，同一批 key 不重复弹。
  const [prevCollectKey, setPrevCollectKey] = useState<string | null>(null);
  if (prevCollectKey !== collectTaskIdsKey && collectTaskIdsKey) {
    setPrevCollectKey(collectTaskIdsKey);
    setCandidatesOpen(true);
  }

  // 只有"岗位描述为空"的岗位才值得补详情；逻辑与状态都在 hook 里（守页面行数预算）。
  const { emptyDescriptionJobIds, backfilling, backfillDetails } = useJobBackfill({
    jobs,
    selectionMode,
    selectedJobIds,
  });

  // 软删可撤销：删除不再前置确认，Toast 里给 5 秒「撤销」（见 useRemoveJob）。
  const removeJob = useRemoveJob({ setSelectedJobIds, onReload: () => void reload() });

  const jobNote = useJobNoteEditor({ patchJob });

  const toggleFavorite = useJobFavorite({
    favoriteJobId,
    setFavoriteJobId,
    batchAction,
    patchJob,
    setDetailJob,
  });

  const { addJobToQueue, queueJobId } = useJobQueue();

  const { openJobWebForm, webFormJobId } = useJobWebForm();
  const folderActions = useJobsPageFolders({
    folderId,
    folders,
    reload,
    selectFolder,
    setDetailJob,
    clearSelection: () => {
      setSelectedJobIds([]);
      setBatchStatus(undefined);
    },
  });
  const batch = useJobBatchActions({
    jobs,
    page,
    selectedJobIds,
    batchStatus,
    setPage,
    setSelectedJobIds,
    setBatchStatus,
    setBatchAction,
    setDetailJob,
    reload,
    batchAction,
    folderId,
    folderItems: folderActions.context.items,
  });
  const { applyBatchStatus, removeSelectedJobs, enqueueSelectedJobs, moveSelectedJobs } = batch;

  const exitSelectionMode = () => {
    if (batchAction !== null) return;
    setSelectionMode(false);
    setSelectedJobIds([]);
    setBatchStatus(undefined);
  };

  const { selectAllPages, selectAllPagesLoading } = useSelectAllJobs({
    keyword,
    jobType,
    status,
    sourceKind,
    incompleteOnly: incomplete,
    folderId,
    sortState,
    setSelectedJobIds,
  });

  /** 右键菜单「批量选择」的动作：进入选择模式（批量操作进行中时不给进）。 */
  const enterSelectionMode = useCallback(() => {
    if (batchAction !== null) return;
    setSelectionMode(true);
  }, [batchAction]);

  const openMatchBatch = (
    view: "setup" | "history" = "setup",
    mode: "match" | "compare" = "compare",
  ) => {
    if (view === "setup") {
      if (!selectionMode) {
        // 两个入口分析的都是勾选的岗位：没进选择模式说明用户还没机会勾选——
        // 直接带他进选择模式，而不是丢一句「请先选择岗位」的死路提示。
        setSelectionMode(true);
        message.info(t("pagesMisc.jobsPage.match.enteredSelection"));
        return;
      }
      if (selectedJobIds.length === 0) {
        message.warning(t("pagesMisc.jobsPage.match.needJobs"));
        return;
      }
      if (mode === "compare" && selectedJobIds.length < 2) {
        message.warning(t("pagesMisc.jobsPage.match.needCompareJobs"));
        return;
      }
      if (mode === "compare" && selectedJobIds.length > 12) {
        message.warning(t("pagesMisc.jobsPage.match.tooManyCompare"));
        return;
      }
      if (mode === "match" && selectedJobIds.length > 50) {
        message.warning(t("pagesMisc.jobsPage.match.tooMany"));
        return;
      }
    }
    setMatchBatchMode(mode);
    setMatchBatchView(view);
    setMatchBatchOpen(true);
  };

  // 批量 AI 生成简历：点动作先弹「本次参数」，确认后才开跑（不跳设置页、勾选不丢）。
  const bulk = useJobBulkActions({
    jobs,
    selectedJobIds,
    removeSelectedJobs,
    enqueueSelectedJobs,
    openMatchBatch,
  });
  const busy = batchAction !== null || bulk.bulkAi.running;
  const folderContext = useMemo(
    () => ({ ...folderActions.context, busy, moveJobs: moveSelectedJobs }),
    [folderActions.context, busy, moveSelectedJobs],
  );
  const { handleBulkAction } = bulk;

  const tableActions = useJobsTableActions({
    openDetail,
    removeJob,
    navigate,
    setGenerateJob,
    setManualResumeJob,
    setEditingJob,
    setFormOpen,
    setPage,
    setPageSize,
  });
  const bulkActions = useMemo(
    () => (selectionMode ? buildBulkRowActions(handleBulkAction, busy, locale) : []),
    [busy, handleBulkAction, locale, selectionMode],
  );

  const rowSelection = useMemo<TableRowSelection<JobList>>(
    () => ({
      selectedRowKeys: selectedJobIds,
      preserveSelectedRowKeys: true,
      // 选择不设条数上限：批量端点已放宽到 5000，勾选时不再拦（超出由动作时报错兜底）。
      onChange: (keys) => setSelectedJobIds(keys.map(Number)),
      getCheckboxProps: () => ({ disabled: batchAction !== null }),
    }),
    [batchAction, selectedJobIds],
  );

  const toggleIncomplete = (next: boolean) => {
    setIncomplete(next);
    setPage(1);
    setSelectedJobIds([]);
  };

  const content = (
    <div className="jobs-page">
      <JobFilterBar
        keyword={keyword}
        setKeyword={setKeyword}
        setPage={setPage}
        jobType={jobType}
        setJobType={setJobType}
        status={status}
        setStatus={setStatus}
        sourceKind={sourceKind}
        setSourceKind={setSourceKind}
        batchAction={batchAction}
        openMatchBatch={openMatchBatch}
        emptyDescriptionJobIds={emptyDescriptionJobIds}
        backfilling={backfilling}
        backfillDetails={backfillDetails}
        setCandidatesOpen={setCandidatesOpen}
        setFormOpen={setFormOpen}
        onImportCsv={() => setImportCsvOpen(true)}
        selectionMode={selectionMode}
        enterSelectionMode={enterSelectionMode}
        extraActions={<ImportFromUrlLauncher buttonSize="small" onImported={() => void reload()} />}
        sortReset={{
          changed: !isDefaultJobSort(sortState),
          onReset: () => applySort(DEFAULT_JOB_SORT_STATE),
        }}
      />

      <JobCompletenessFilter
        checked={incomplete}
        onChange={toggleIncomplete}
        total={jobs?.total ?? 0}
        loading={loading}
      />
      <JobFolderBar
        {...folders}
        disabled={busy || folderActions.context.movingJobId !== null}
        selected={folderId}
        onSelect={folderActions.changeFolder}
        onRetry={() => void folders.reload()}
        onChanged={folderActions.onChanged}
      />
      <BatchToolbar
        selectionMode={selectionMode}
        selectedJobIds={selectedJobIds}
        setSelectedJobIds={setSelectedJobIds}
        batchAction={batchAction}
        batchStatus={batchStatus}
        setBatchStatus={setBatchStatus}
        applyBatchStatus={applyBatchStatus}
        onMoveToFolder={(id) => void moveSelectedJobs(id)}
        onBulkAction={bulk.handleBulkAction}
        bulkAi={bulk.bulkAi}
        onStopBulkAi={bulk.stopBulkAi}
        exitSelectionMode={exitSelectionMode}
        totalCount={jobs?.total ?? 0}
        selectAllPagesLoading={selectAllPagesLoading}
        onSelectAllPages={() => void selectAllPages()}
      />

      <BatchConfigModal mode="generation" {...bulk.configModal} />

      {positionMissing && (
        <JobPositionNotice
          onClear={() => {
            setSelectedJobIds([]);
            clearFiltersAndLocate();
          }}
        />
      )}

      {error ? (
        <ErrorState description={error} onRetry={() => void reload()} />
      ) : (
        <JobTable
          {...tableActions}
          jobs={jobs}
          loading={loading}
          selectionMode={selectionMode}
          rowSelection={rowSelection}
          batchAction={batchAction}
          favoriteJobId={favoriteJobId}
          highlightedJobId={highlightedJobId}
          page={page}
          pageSize={pageSize}
          onToggleFavorite={toggleFavorite}
          onAddToTrack={trackForm.openFor}
          onEditNote={jobNote.open}
          onEnterSelecting={enterSelectionMode}
          bulkActions={bulkActions}
          sortState={sortState}
          onSortChange={applySort}
          pageSizeOptions={JOB_PAGE_SIZE_OPTIONS}
        />
      )}

      {trackForm.job && trackForm.initial && (
        <TrackFormModal
          open
          track={null}
          initial={trackForm.initial}
          existingCount={trackForm.existingCount}
          onClose={trackForm.close}
          onSaved={trackForm.onSaved}
        />
      )}

      <JobDetailDrawer
        job={detailJob}
        onClose={closeDetail}
        onGenerate={(job) => setGenerateJob(job)}
        onWrite={(job) => setManualResumeJob(job)}
        onViewResumes={(job) => navigate(`/resumes?job_id=${job.id}`)}
        onAnalyze={setAnalysisJob}
        onMatch={setMatchJob}
        onAddToQueue={(job) => void addJobToQueue(job)}
        onAskAssistant={(job) => navigate(`/assistant?job_id=${job.id}`)}
        onFavorite={(job) => void toggleFavorite(job)}
        onOpenWebForm={(job) => void openJobWebForm(job)}
        queueLoading={queueJobId === detailJob?.id}
        webFormLoading={webFormJobId === detailJob?.id}
      />
      <JobFormModal
        open={formOpen}
        initial={editingJob}
        // 从备选岗位导入时，把原文预填进表单并标注来源。
        presetRawText={importCandidate?.raw_text ?? ""}
        presetJob={presetJob}
        // 来源要**继承候选自己的来路**：写死「备选岗位导入」会让采集回来的岗位在列表里
        // 挂上「手动」角标（用户明明是从投递台采集回来的）。
        presetSource={importCandidate ? candidateImportSource(importCandidate) : undefined}
        onClose={() => {
          setFormOpen(false);
          setEditingJob(null);
          setImportCandidate(null);
        }}
        onSaved={(jobId) => {
          void reload();
          const candidate = importCandidate;
          if (!candidate || !jobId) return;
          setImportCandidate(null);
          setImportedCandidateId(candidate.id);
          void markCandidateJobImported(candidate.id, jobId)
            .then(() => message.success(t("pagesMisc.jobsPage.candidate.imported")))
            .catch((err) =>
              message.error(
                err instanceof Error ? err.message : t("pagesMisc.jobsPage.candidate.markFailed"),
              ),
            );
        }}
      />
      <CandidateJobsDrawer
        open={candidatesOpen}
        importedCandidateId={importedCandidateId}
        collectTaskIds={collectTaskIds}
        onClose={() => setCandidatesOpen(false)}
        onBatchImported={reload}
        onImport={(candidate) => {
          setImportCandidate(candidate);
          setEditingJob(null);
          setFormOpen(true);
          setCandidatesOpen(false);
        }}
      />
      <JobImportModal
        open={importCsvOpen}
        onClose={() => setImportCsvOpen(false)}
        onImported={() => void reload()}
      />
      <GenerateResumeModal
        job={generateJob}
        open={!!generateJob}
        onClose={() => setGenerateJob(null)}
      />
      <ManualResumeModal
        job={manualResumeJob}
        open={!!manualResumeJob}
        onClose={() => setManualResumeJob(null)}
      />
      <JobAnalysisModal job={analysisJob} onClose={() => setAnalysisJob(null)} />
      <JobMatchModal job={matchJob} onClose={() => setMatchJob(null)} />
      {jobNote.modal}
      <JobMatchBatchPanel
        open={matchBatchOpen}
        jobIds={selectedJobIds}
        initialView={matchBatchView}
        mode={matchBatchMode}
        onClose={() => setMatchBatchOpen(false)}
      />
    </div>
  );
  return <JobFolderContext value={folderContext}>{content}</JobFolderContext>;
}
