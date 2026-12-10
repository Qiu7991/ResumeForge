// SPDX-License-Identifier: Apache-2.0
import { useLayoutEffect, useMemo, useRef } from "react";
import { getJob } from "../../api/jobs";
import type { Job, JobList } from "../../types";

export function useJobsTableActions({
  openDetail,
  removeJob,
  navigate,
  setGenerateJob,
  setManualResumeJob,
  setEditingJob,
  setFormOpen,
  setPage,
  setPageSize,
}: {
  openDetail: (job: JobList) => void;
  removeJob: (id: number) => void;
  navigate: (path: string) => void;
  setGenerateJob: (job: Job) => void;
  setManualResumeJob: (job: Job) => void;
  setEditingJob: (job: Job) => void;
  setFormOpen: (open: boolean) => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}) {
  // Event handlers keep a stable identity for the table and read the latest committed page state.
  const tableHandlers = useRef({ openDetail, removeJob, navigate });
  useLayoutEffect(() => {
    tableHandlers.current = { openDetail, removeJob, navigate };
  }, [openDetail, removeJob, navigate]);

  return useMemo(
    () => ({
      onOpenDetail: (job: JobList) => tableHandlers.current.openDetail(job),
      onGenerate: (job: JobList) => void getJob(job.id).then(setGenerateJob),
      onWrite: (job: JobList) => void getJob(job.id).then(setManualResumeJob),
      onViewResumes: (job: JobList) => tableHandlers.current.navigate(`/resumes?job_id=${job.id}`),
      onEdit: (job: JobList) => {
        void getJob(job.id).then((full) => {
          setEditingJob(full);
          setFormOpen(true);
        });
      },
      onDelete: (job: JobList) => void tableHandlers.current.removeJob(job.id),
      onPageChange: (nextPage: number, nextPageSize: number) => {
        setPage(nextPage);
        setPageSize(nextPageSize);
      },
    }),
    [setEditingJob, setFormOpen, setGenerateJob, setManualResumeJob, setPage, setPageSize],
  );
}
