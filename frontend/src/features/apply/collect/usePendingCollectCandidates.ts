// SPDX-License-Identifier: Apache-2.0
import {
  listCandidateJobs,
  listCandidateJobsPage,
  type CandidateJobSort,
} from "../../../api/candidateJob";
import { useApi } from "../../../hooks/useApi";

const LIST_LIMIT = 300;
const PAGE_SIZE = 100;

async function listPendingCandidates(sort: CandidateJobSort, signal?: AbortSignal) {
  const params = { status: "pending", sort };
  const rows = await listCandidateJobs(params);
  if (rows.length < LIST_LIMIT) return rows;

  // A full legacy response may have dropped candidates; restart with the paginated endpoint.
  const candidates = new Map<number, (typeof rows)[number]>();
  let page = 1;
  while (!signal?.aborted) {
    const { items, total } = await listCandidateJobsPage(params, page, PAGE_SIZE);
    for (const row of items) candidates.set(row.id, row);
    if (page * PAGE_SIZE >= total || items.length === 0) break;
    page += 1;
  }
  return [...candidates.values()];
}

export function usePendingCollectCandidates(
  refreshKey: string | number,
  sort: CandidateJobSort = "created_desc",
  enabled = true,
) {
  return useApi((signal) => listPendingCandidates(sort, signal), [refreshKey, sort], {
    enabled,
    refetchOnFocus: {},
  });
}
