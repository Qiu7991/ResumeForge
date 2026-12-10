// SPDX-License-Identifier: Apache-2.0
import { createContext } from "react";
import type { JobFolder } from "../../api/jobFolders";
import type { createJobFolderDrag } from "./jobFolderDrag";

export const JobFolderContext = createContext<{
  items: readonly JobFolder[];
  loading: boolean;
  available: boolean;
  busy: boolean;
  drag: ReturnType<typeof createJobFolderDrag>;
  movingJobId: number | null;
  moveJob: (id: number, folderId: number | null, source?: "detail") => void;
  moveJobs: (folderId: number | null, jobIds?: number[]) => void;
} | null>(null);
