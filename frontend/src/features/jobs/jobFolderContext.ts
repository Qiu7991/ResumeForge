// SPDX-License-Identifier: Apache-2.0
import { createContext } from "react";
import type { JobFolder } from "../../api/jobFolders";

export const JobFolderContext = createContext<{
  items: readonly JobFolder[];
  loading: boolean;
  movingJobId: number | null;
  moveJob: (id: number, folderId: number | null) => void;
} | null>(null);
