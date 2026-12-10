// SPDX-License-Identifier: Apache-2.0
import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { JobFolders } from "../../api/jobFolders";
import { useJobFolders } from "../../features/jobs/useJobFolders";
import type { Job } from "../../types";

export function useJobsPageFolders({
  folderId,
  folders,
  reload,
  selectFolder,
  clearSelection,
  setDetailJob,
  onFolderMoved,
}: {
  folderId?: number;
  folders: { data?: JobFolders; loading: boolean; setData: (data: JobFolders) => void };
  reload: () => Promise<void>;
  selectFolder: (id?: number) => void;
  clearSelection: () => void;
  setDetailJob: Dispatch<SetStateAction<Job | null>>;
  onFolderMoved: (id: number, destination: number | null, source?: "detail") => boolean;
}) {
  const onMoved = useCallback(
    async (job: Job, source?: "detail") => {
      setDetailJob((current) =>
        current?.id === job.id
          ? { ...current, folder_id: job.folder_id, folder_name: job.folder_name }
          : current,
      );
      const hasFeedback = onFolderMoved(job.id, job.folder_id ?? null, source);
      await reload();
      return hasFeedback;
    },
    [onFolderMoved, reload, setDetailJob],
  );
  const context = useJobFolders(folders.data?.items, folders.loading, onMoved);

  const changeFolder = (id?: number) => {
    selectFolder(id);
    clearSelection();
  };

  const onChanged = (data: JobFolders, deletedId?: number) => {
    folders.setData(data);
    if (deletedId !== undefined) {
      if (folderId === deletedId) changeFolder();
      setDetailJob((job) =>
        job && job.folder_id === deletedId ? { ...job, folder_id: null, folder_name: null } : job,
      );
    }
    void reload();
  };

  return { context, changeFolder, onChanged };
}
