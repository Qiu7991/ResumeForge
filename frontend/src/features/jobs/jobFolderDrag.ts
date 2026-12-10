// SPDX-License-Identifier: Apache-2.0
export const JOB_FOLDER_DRAG_TYPE = "application/x-resumeforge-job-ids";

export interface JobFolderDrag {
  sourceJobId: number;
  sourceFolderId: number | null;
  jobIds: number[];
}

// A page-scoped snapshot lets targets inspect the drag while the browser protects its payload.
export function createJobFolderDrag() {
  let active: JobFolderDrag | null = null;
  const listeners = new Set<() => void>();

  function set(next: JobFolderDrag | null) {
    if (active === next) return;
    active = next;
    listeners.forEach((listener) => listener());
  }

  return {
    getSnapshot: () => active,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: (drag: JobFolderDrag) => set(drag),
    end(sourceJobId: number) {
      if (active?.sourceJobId === sourceJobId) set(null);
    },
  };
}
