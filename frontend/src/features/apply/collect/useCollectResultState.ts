// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";
import type { CandidateJobSort } from "../../../api/candidateJob";
import type { CandidateJob } from "../../../types";
import type { DuplicateItem } from "../../../types/collectDuplicates";

export type CollectResultView = "current" | "pending" | "low_score" | "imported";
export type CollectResultScope = "interest" | "search";
export type RunLabel = "new" | "existing";

export function isLowScoreCandidate(row: CandidateJob, scoreThreshold?: number): boolean {
  return (
    scoreThreshold !== undefined &&
    scoreThreshold > 0 &&
    row.score_total != null &&
    row.score_total < scoreThreshold
  );
}

interface Options {
  taskId: number | null;
  runKey: string | number | null;
  completedRunKey?: string | number | null;
  currentRunIds?: number[];
  duplicateItems?: DuplicateItem[];
  scope?: CollectResultScope;
  scoreThreshold?: number;
}

export function useCollectResultState({
  taskId,
  runKey,
  completedRunKey,
  currentRunIds,
  duplicateItems,
  scope,
  scoreThreshold,
}: Options) {
  const defaultSort =
    scope === "interest" || scoreThreshold === undefined ? "created_desc" : "score_desc";
  const [view, setView] = useState<CollectResultView>("pending");
  const [sort, setSort] = useState<CandidateJobSort>(defaultSort);
  const [previousScope, setPreviousScope] = useState(scope);
  const [openedRuns, setOpenedRuns] = useState<ReadonlySet<string | number>>(() => new Set());
  const hasRun = runKey !== null || taskId !== null || !!currentRunIds?.length;

  if (previousScope !== scope) {
    setPreviousScope(scope);
    setSort(defaultSort);
    setView("pending");
  }
  if (hasRun && completedRunKey != null && !openedRuns.has(completedRunKey)) {
    setOpenedRuns(new Set([...openedRuns, completedRunKey]));
    setView("current");
  } else if (
    (!hasRun && view === "current") ||
    (scoreThreshold === undefined && view === "low_score")
  ) {
    setView("pending");
  }

  const getRunRows = (rows: CandidateJob[]) => {
    const runIds = new Set(currentRunIds);
    const duplicateIds = new Set(
      duplicateItems?.flatMap(({ reason, existing_id }) =>
        reason === "existing_candidate" && existing_id != null ? [existing_id] : [],
      ),
    );
    const labels = new Map<number, RunLabel>();
    const matched: CandidateJob[] = [];
    const added: CandidateJob[] = [];
    const existing: CandidateJob[] = [];
    for (const row of rows) {
      if ((taskId !== null && row.collect_task_id === taskId) || runIds.has(row.id)) {
        matched.push(row);
        added.push(row);
        labels.set(row.id, "new");
      } else if (duplicateIds.has(row.id)) {
        matched.push(row);
        existing.push(row);
        labels.set(row.id, "existing");
      }
    }
    return {
      rows: scoreThreshold !== undefined ? matched : [...added, ...existing],
      labels,
    };
  };

  const [directOnly, setDirectOnly] = useState(false);
  const [hideWarning, setHideWarning] = useState(false);
  return {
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
  };
}
