// SPDX-License-Identifier: Apache-2.0
import { createContext } from "react";

export const JobAnchorContext = createContext<number | null>(null);
export const ReviewedJobsContext = createContext<ReadonlySet<number> | null>(null);

export interface JobTriageControls {
  count: number;
  index: number;
  hasPrevious: boolean;
  hasNext: boolean;
  step: (offset: -1 | 1) => boolean;
  autoAdvance: boolean;
  setAutoAdvance: (enabled: boolean) => void;
}
