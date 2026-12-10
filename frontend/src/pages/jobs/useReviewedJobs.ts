// SPDX-License-Identifier: Apache-2.0
import { useCallback, useRef, useState } from "react";
import { currentDatasetScope } from "../../api/datasetScope";
import { readActiveDatasetId } from "../../utils/datasetScope";

const REVIEWED_LIMIT = 3000;
const sessionFallback = new Map<string, ReadonlySet<number>>();

function storageKey() {
  // The document scope is instance:dataset:generation. Only the dataset survives restarts.
  const datasetId = currentDatasetScope()?.split(":")[1] || readActiveDatasetId();
  return `resumeforge:jobs:reviewed:${datasetId}`;
}

function readReviewed(key: string): ReadonlySet<number> {
  const fallback = sessionFallback.get(key);
  if (fallback) return fallback;
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    if (Array.isArray(value)) {
      const ids = value.filter((id): id is number => Number.isSafeInteger(id) && id > 0);
      return new Set([...new Set(ids.reverse())].slice(0, REVIEWED_LIMIT).reverse());
    }
  } catch {
    // Storage may be disabled or contain an invalid value.
  }
  return new Set<number>();
}

export function useReviewedJobs() {
  const [key] = useState(storageKey);
  const [reviewedIds, setReviewedIds] = useState(() => readReviewed(key));
  const latest = useRef(reviewedIds);

  const save = useCallback(
    (next: ReadonlySet<number>) => {
      latest.current = next;
      setReviewedIds(next);
      try {
        window.localStorage.setItem(key, JSON.stringify([...next]));
        sessionFallback.delete(key);
      } catch {
        sessionFallback.set(key, next);
      }
    },
    [key],
  );

  const markReviewed = useCallback(
    (id: number) => {
      const ids = [...latest.current];
      if (ids[ids.length - 1] === id) return;
      const next = ids.filter((item) => item !== id);
      next.push(id);
      save(new Set(next.slice(-REVIEWED_LIMIT)));
    },
    [save],
  );

  const clearReviewed = useCallback(() => save(new Set()), [save]);
  return { reviewedIds, markReviewed, clearReviewed };
}
