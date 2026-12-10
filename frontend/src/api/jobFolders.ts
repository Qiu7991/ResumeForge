// SPDX-License-Identifier: Apache-2.0
import { request } from "./client";

export interface JobFolder {
  id: number;
  name: string;
  sort_order: number;
  job_count: number;
  created_at: string;
  updated_at: string;
}

export interface JobFolders {
  all_count: number;
  uncategorized_count: number;
  items: JobFolder[];
}

export function listJobFolders(signal?: AbortSignal): Promise<JobFolders> {
  return request("/job-folders", { signal });
}

export function createJobFolder(name: string): Promise<JobFolders> {
  return request("/job-folders", { method: "POST", body: JSON.stringify({ name }) });
}

export function renameJobFolder(id: number, name: string): Promise<JobFolders> {
  return request(`/job-folders/${id}`, { method: "PATCH", body: JSON.stringify({ name }) });
}

export function reorderJobFolders(folderIds: number[]): Promise<JobFolders> {
  return request("/job-folders/reorder", {
    method: "PUT",
    body: JSON.stringify({ folder_ids: folderIds }),
  });
}

export function deleteJobFolder(id: number): Promise<JobFolders> {
  return request(`/job-folders/${id}`, { method: "DELETE" });
}

export function moveJobsToFolder(
  jobIds: number[],
  folderId: number | null,
): Promise<{ updated: number }> {
  return request("/jobs/batch-folder", {
    method: "POST",
    body: JSON.stringify({ job_ids: jobIds, folder_id: folderId }),
  });
}
