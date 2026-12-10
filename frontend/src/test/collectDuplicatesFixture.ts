// SPDX-License-Identifier: Apache-2.0
import type { DuplicateItem } from "../types/collectDuplicates";

export const SAVED_DUPLICATE = {
  title: "Research engineer",
  company: "Example employer",
  city: "Example City",
  salary: "10-15K",
  source_url: "https://example.com/jobs/23",
  reason: "existing_job",
  existing_id: 23,
  existing_created_at: "2019-04-25T12:30:00+00:00",
} satisfies DuplicateItem;
