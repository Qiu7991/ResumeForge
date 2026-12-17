// SPDX-License-Identifier: Apache-2.0

export type DuplicateReason = "existing_job" | "existing_candidate" | "trashed_job" | "in_run";

export type DuplicateMatch = "url" | "exact_title" | "similar_title" | "";

export interface DuplicateItem {
  title: string;
  company: string;
  city: string;
  salary: string;
  source_url: string;
  reason: DuplicateReason;
  match_type?: DuplicateMatch;
  existing_title?: string;
  existing_score?: number | null;
  source?: string;
  job_type?: string;
  existing_id: number | null;
  existing_created_at: string | null;
}

export interface DuplicateItemsSummary {
  duplicate_items?: DuplicateItem[];
  duplicate_items_total?: number;
  duplicate_items_truncated?: boolean;
  in_run_duplicate_count?: number;
  in_run_duplicate_items?: DuplicateItem[];
}
