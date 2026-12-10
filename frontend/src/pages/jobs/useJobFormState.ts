// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useState } from "react";
import { candidateToJobPayload } from "../../features/jobs/candidate/candidatePayload";
import { registerJobCreateHandler } from "../../features/shortcuts/runtimeTargets";
import type { CandidateJobDetail, Job } from "../../types";

export function useJobFormState() {
  const [formOpen, setFormOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  // The candidate list omits the full description needed to prefill the form.
  const [importCandidate, setImportCandidate] = useState<CandidateJobDetail | null>(null);
  const [importedCandidateId, setImportedCandidateId] = useState<number | null>(null);
  const presetJob = useMemo(
    () => (importCandidate ? candidateToJobPayload(importCandidate) : undefined),
    [importCandidate],
  );

  useEffect(() => {
    registerJobCreateHandler(() => {
      setEditingJob(null);
      setImportCandidate(null);
      setFormOpen(true);
    });
    return () => registerJobCreateHandler(null);
  }, []);

  return {
    formOpen,
    setFormOpen,
    editingJob,
    setEditingJob,
    importCandidate,
    setImportCandidate,
    importedCandidateId,
    setImportedCandidateId,
    presetJob,
  };
}
