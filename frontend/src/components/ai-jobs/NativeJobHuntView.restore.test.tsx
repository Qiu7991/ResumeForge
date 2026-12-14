// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntdApp } from "antd";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { t } from "../../i18n";
import { SAVED_DUPLICATE } from "../../test/collectDuplicatesFixture";
import type { CollectTaskSnapshot } from "../../types/jobHunt";
import NativeJobHuntView from "./NativeJobHuntView";

const mocks = vi.hoisted(() => ({
  getActiveCollectTask: vi.fn(),
  getCollectTask: vi.fn(),
  getCollectTaskResult: vi.fn(),
  getCandidateScoreTask: vi.fn(),
  listCandidateJobs: vi.fn(),
}));

vi.mock("../../api/jobHunt", async (original) => ({
  ...(await original<typeof import("../../api/jobHunt")>()),
  getJobHuntCities: async () => ({ cities: [], source: "fallback", fetched_at: null }),
  getActiveCollectTask: mocks.getActiveCollectTask,
  getCollectTask: mocks.getCollectTask,
  getCollectTaskResult: mocks.getCollectTaskResult,
}));
vi.mock("../../api/candidateJob", async (original) => ({
  ...(await original<typeof import("../../api/candidateJob")>()),
  getCandidateScoreTask: mocks.getCandidateScoreTask,
  listCandidateJobs: mocks.listCandidateJobs,
}));
vi.mock("../../api/jobFolders", () => ({
  listJobFolders: async () => ({ items: [] }),
}));
vi.mock("../../features/apply/BrowserStatusBar", () => ({ default: () => null }));

const STORAGE_KEY = "aiJobs.lastCollectTask";
const completed: CollectTaskSnapshot = {
  task_id: "last-collection",
  site_key: "example",
  keywords: "Platform Engineer",
  city: "Example City",
  max_pages: 1,
  status: "completed",
  current_page: 1,
  collected: 2,
  message: "",
  error: "",
  blocked: 0,
  stopped_reason: "",
  stub_count: 2,
  finished: true,
  candidate_ids: [7],
  candidate_count: 1,
  duplicates: 1,
  duplicate_items: [SAVED_DUPLICATE],
  duplicate_items_total: 1,
  jd_total: 1,
  jd_done: 1,
};

function renderPage() {
  return render(
    <StrictMode>
      <MemoryRouter>
        <AntdApp>
          <NativeJobHuntView
            status={{ backend: "native", platforms: [{ key: "example", name: "Example" }] }}
          />
        </AntdApp>
      </MemoryRouter>
    </StrictMode>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  mocks.getActiveCollectTask.mockResolvedValue({ active: false });
  mocks.getCandidateScoreTask.mockResolvedValue({ running: false });
  mocks.listCandidateJobs.mockResolvedValue([]);
});
afterEach(cleanup);

it("resumes score progress without an active collection and keeps polling to completion", async () => {
  mocks.getCandidateScoreTask.mockResolvedValue({
    running: true,
    requested: 6,
    completed: 2,
    failed: 1,
    message: "Scoring in background",
  });
  renderPage();

  expect(await screen.findByText("3/6")).toBeVisible();
  expect(screen.getByText("Scoring in background")).toBeVisible();
  expect(mocks.getActiveCollectTask).toHaveBeenCalled();
  expect(mocks.getCollectTask).not.toHaveBeenCalled();

  mocks.getCandidateScoreTask.mockResolvedValue({ running: false, completed: 5, failed: 1 });
  await waitFor(() => expect(screen.queryByText("3/6")).not.toBeInTheDocument(), {
    timeout: 3000,
  });
});

it("restores the last completed run, including its results and duplicates", async () => {
  window.sessionStorage.setItem(STORAGE_KEY, completed.task_id);
  mocks.getCollectTask.mockResolvedValue(completed);
  mocks.getCollectTaskResult.mockResolvedValue({ ...completed, stubs: [] });
  mocks.listCandidateJobs.mockResolvedValue([{ id: 7, title: "New candidate" }]);
  renderPage();

  const current = await screen.findByRole("radio", {
    name: t("collectResult.view.current", { count: 1 }),
  });
  expect(current).toBeChecked();
  expect(screen.getByText("New candidate")).toBeVisible();
  for (const stage of ["collect", "stage", "fillJd", "score"] as const) {
    expect(screen.getByText(t(`aiJobs.stage.${stage}`))).toBeVisible();
  }
  fireEvent.click(screen.getByText(t("aiJobs.duplicates.title", { count: 1 })));
  await waitFor(() => expect(screen.getByText(SAVED_DUPLICATE.title)).toBeVisible());
  expect(mocks.getCollectTask).toHaveBeenCalledWith(completed.task_id);
  expect(mocks.getCollectTaskResult).toHaveBeenCalledWith(completed.task_id);
});

it("clears an expired task ID without showing a collection error", async () => {
  window.sessionStorage.setItem(STORAGE_KEY, completed.task_id);
  mocks.getCollectTask.mockRejectedValue(new ApiError("Task expired", 404));
  renderPage();

  await waitFor(() => expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull());
  expect(screen.queryByText("Task expired")).not.toBeInTheDocument();
  expect(screen.queryByText(t("aiJobs.native.collectFailed"))).not.toBeInTheDocument();
  expect(mocks.getCollectTaskResult).not.toHaveBeenCalled();
});
