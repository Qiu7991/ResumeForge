// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { CollectTaskSnapshot, JobHuntStatus } from "../../types/jobHunt";
import NativeJobHuntView from "./NativeJobHuntView";

const mocks = vi.hoisted(() => ({
  task: null as CollectTaskSnapshot | null,
  restore: vi.fn(),
  start: vi.fn(),
  control: vi.fn(),
  listCandidateJobs: vi.fn(),
  getCandidateScoreTask: vi.fn(),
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
  getCandidateScoreTask: mocks.getCandidateScoreTask,
}));

const status: JobHuntStatus = {
  backend: "native",
  platforms: [{ key: "example", name: "Example Platform" }],
};

const snapshot: CollectTaskSnapshot = {
  task_id: "example-task",
  site_key: "example",
  keywords: "Platform Engineer",
  city: "Example City",
  max_pages: 1,
  status: "running",
  current_page: 1,
  collected: 1,
  message: "",
  error: "",
  blocked: 0,
  stopped_reason: "",
  stub_count: 1,
  finished: false,
  score_started: false,
};

function page() {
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
  mocks.getCandidateScoreTask.mockResolvedValue({ running: false });
});
afterEach(cleanup);

it("shows one candidate surface and persists the collapsed filters", async () => {
  const renderResult = render(page());
  expect(screen.queryByText(t("aiJobs.native.poolTitle"))).not.toBeInTheDocument();
  expect(screen.queryByText(t("aiJobs.native.replyNotAvailable"))).not.toBeInTheDocument();
  expect(screen.getByLabelText(t("aiJobs.native.city"))).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.hunt.collapseFilters") }));
  expect(screen.getByText(/Example Platform/)).toBeInTheDocument();
  expect(screen.queryByLabelText(t("aiJobs.native.city"))).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: t("aiJobs.native.collect") })).toBeVisible();

  renderResult.unmount();
  render(page());
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.hunt.expandFilters") }));
  expect(screen.getByLabelText(t("aiJobs.native.city"))).toBeVisible();
  await screen.findByText(t("collectResult.empty"));
});

it("refreshes when candidates arrive and again when an unscored collection finishes", async () => {
  mocks.task = snapshot;
  const { rerender } = render(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.hunt.collapseFilters") }));
  expect(screen.getByText(t("aiJobs.progress.badge.collecting"))).toBeVisible();
  expect(screen.getByRole("button", { name: t("aiJobs.pipeline.pause") })).toBeVisible();

  mocks.task = { ...snapshot, candidate_count: 1, candidate_ids: [7] };
  rerender(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  expect(
    screen.getByRole("switch", { name: t("collectResult.filter.currentRunCount", { count: 1 }) }),
  ).toBeInTheDocument();

  mocks.task = { ...mocks.task, status: "completed", finished: true };
  rerender(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(3));
  expect(screen.getByText(t("aiJobs.progress.badge.done"))).toBeVisible();
  expect(mocks.getCandidateScoreTask).not.toHaveBeenCalled();
});

it("refreshes once when the observed scoring task is already finished", async () => {
  mocks.task = { ...snapshot, score_started: true };
  render(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  expect(mocks.getCandidateScoreTask).toHaveBeenCalledOnce();
});
