// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import type { CollectTaskSnapshot, JobHuntStatus } from "../../types/jobHunt";
import NativeJobHuntView from "./NativeJobHuntView";

const mocks = vi.hoisted(() => ({
  task: null as CollectTaskSnapshot | null,
  restore: vi.fn(),
  start: vi.fn(),
  control: vi.fn(),
  listCandidateJobs: vi.fn(),
  listCandidateJobsPage: vi.fn(),
  importCandidateJobs: vi.fn(),
  listJobFolders: vi.fn(),
  getCandidateScoreTask: vi.fn(),
  getCollectConfig: vi.fn(),
  getCurrentTask: vi.fn(),
  getCollectTaskDetail: vi.fn(),
}));

vi.mock("../../hooks/useCollectTask", () => ({
  useCollectTask: () => ({
    state: { task: mocks.task, error: "", starting: false },
    restore: mocks.restore,
    start: mocks.start,
    control: mocks.control,
  }),
}));

vi.mock("../../api/candidateJob", async (original) => ({
  ...(await original<typeof import("../../api/candidateJob")>()),
  listCandidateJobs: mocks.listCandidateJobs,
  listCandidateJobsPage: mocks.listCandidateJobsPage,
  importCandidateJobs: mocks.importCandidateJobs,
  getCandidateScoreTask: mocks.getCandidateScoreTask,
}));

vi.mock("../../api/jobFolders", () => ({ listJobFolders: mocks.listJobFolders }));
vi.mock("../../api/jobHunt", async (original) => ({
  ...(await original<typeof import("../../api/jobHunt")>()),
  getJobHuntCities: async () => ({ cities: [], source: "fallback", fetched_at: null }),
}));

vi.mock("../../api/apply", async (original) => ({
  ...(await original<typeof import("../../api/apply")>()),
  getCollectConfig: mocks.getCollectConfig,
  getCurrentTask: mocks.getCurrentTask,
  getCollectTaskDetail: mocks.getCollectTaskDetail,
}));

vi.mock("../../features/apply/BrowserStatusBar", () => ({ default: () => null }));

const status: JobHuntStatus = {
  backend: "native",
  platforms: [{ key: "example", name: "Example Platform" }],
};

export function page() {
  return (
    <MemoryRouter>
      <AntdApp>
        <NativeJobHuntView status={status} />
      </AntdApp>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.clear();
  mocks.task = null;
  mocks.listCandidateJobs.mockResolvedValue([]);
  mocks.listJobFolders.mockResolvedValue({ items: [] });
  mocks.getCandidateScoreTask.mockResolvedValue({ running: false });
});
afterEach(cleanup);

export { mocks };
