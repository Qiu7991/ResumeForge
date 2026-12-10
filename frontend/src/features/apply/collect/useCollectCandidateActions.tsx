// SPDX-License-Identifier: Apache-2.0
import { App, Button } from "antd";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  bulkDeleteCandidateJobs,
  importCandidateJobs,
  startCandidateScore,
} from "../../../api/candidateJob";
import { restoreTrashItems } from "../../../api/trash";
import { useToast } from "../../../hooks/useToast";
import { t } from "../../../i18n";
import type { CandidateJobImportResult } from "../../../types";
import { UNDO_MAX_IDS } from "../../trash/trashType";
import { bulkEnqueueJobs, bulkEnqueueSummary } from "../queue/bulkEnqueue";
import type { ImportReview } from "./CollectImportFeedback";

const MAX_MUTATION_BATCH = 5000;
const MAX_SCORE_BATCH = 2000;

interface Options {
  reload: () => Promise<void>;
  onProcessed: (ids: number[]) => void;
  onImported?: (result: CandidateJobImportResult) => void;
  scoreRunning?: boolean;
  onScoreStarted?: () => void;
}

export function useCollectCandidateActions({
  reload,
  onProcessed,
  onImported,
  scoreRunning,
  onScoreStarted,
}: Options) {
  const { message } = App.useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [inspectId, setInspectId] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [startingScore, setStartingScore] = useState(false);
  const [lastResult, setLastResult] = useState<CandidateJobImportResult | null>(null);
  const [review, setReview] = useState<ImportReview | null>(null);

  const doImport = async (
    ids: number[],
    { queue = false, folderId }: { queue?: boolean; folderId?: number | null } = {},
  ) => {
    if (!ids.length) return;
    if (ids.length > MAX_MUTATION_BATCH) {
      message.warning(t("collectResult.action.batchLimit", { limit: MAX_MUTATION_BATCH }));
      return;
    }
    setImporting(true);
    try {
      const result =
        folderId === undefined
          ? await importCandidateJobs(ids)
          : await importCandidateJobs(ids, folderId);
      setLastResult(result);
      onProcessed(
        result.results.flatMap((item) =>
          item.outcome === "imported" || item.outcome === "duplicate" ? [item.candidate_id] : [],
        ),
      );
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
    if (ids.length > MAX_MUTATION_BATCH) {
      message.warning(t("collectResult.action.batchLimit", { limit: MAX_MUTATION_BATCH }));
      return;
    }
    setDeleting(true);
    try {
      const { deleted } = await bulkDeleteCandidateJobs(ids);
      if (deleted === ids.length) onProcessed(ids);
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
    if (ids.length > MAX_SCORE_BATCH) {
      message.warning(t("collectResult.action.batchLimit", { limit: MAX_SCORE_BATCH }));
      return;
    }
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

  return {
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
  };
}
