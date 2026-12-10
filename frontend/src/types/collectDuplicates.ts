// SPDX-License-Identifier: Apache-2.0

export type DuplicateReason = "existing_job" | "existing_candidate" | "trashed_job" | "in_run";

export interface DuplicateItem {
  title: string;
  company: string;
  city: string;
  salary: string;
  source_url: string;
  reason: DuplicateReason;
  existing_id: number | null;
  existing_created_at: string | null;
}

export interface DuplicateItemsSummary {
  duplicate_items?: DuplicateItem[];
  duplicate_items_total?: number;
  duplicate_items_truncated?: boolean;
}
