// SPDX-License-Identifier: Apache-2.0
import { createContext } from "react";
import type { RowActionItem } from "../../components/common/RowActions";
import type { JobList } from "../../types";

interface JobTableRowContextValue {
  jobsByKey: ReadonlyMap<string, JobList>;
  menuActions: (job: JobList) => RowActionItem[];
  batchBusy: boolean;
}

export const JobTableRowContext = createContext<JobTableRowContextValue | null>(null);
