// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { ApplyTaskDetail } from "../../types";
import type { CollectTaskSnapshot, JobHuntStatus } from "../../types/jobHunt";
import { HUNT_STORAGE_KEYS } from "./huntFilterStorage";
import NativeJobHuntView from "./NativeJobHuntView";

const mocks = vi.hoisted(() => ({
  task: null as CollectTaskSnapshot | null,
  restore: vi.fn(),
  start: vi.fn(),
  control: vi.fn(),
  listCandidateJobs: vi.fn(),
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
  importCandidateJobs: mocks.importCandidateJobs,
  getCandidateScoreTask: mocks.getCandidateScoreTask,
}));

vi.mock("../../api/jobFolders", () => ({ listJobFolders: mocks.listJobFolders }));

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
  mocks.listJobFolders.mockResolvedValue({ items: [] });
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

it.each([null, 23])(
  "imports selected jobs to the destination folder (%s) and refreshes the pending count",
  async (folderId) => {
    const candidate = { id: 7, title: "Platform Engineer", score_total: 93 };
    mocks.listCandidateJobs.mockResolvedValue([candidate]);
    mocks.listJobFolders.mockResolvedValue({ items: [{ id: 23, name: "Platform Roles" }] });
    mocks.importCandidateJobs.mockImplementation(async () => {
      mocks.listCandidateJobs.mockResolvedValue([]);
      return {
        imported: 1,
        results: [{ candidate_id: 7, job_id: 19, outcome: "imported" }],
      };
    });
    render(page());

    const row = await screen.findByRole("row", { name: /Platform Engineer/ });
    expect(screen.getByText(t("aiJobs.hunt.pendingCount", { count: 1 }))).toBeVisible();
    expect(screen.getByText(t("jobFolders.uncategorized"))).toBeVisible();
    if (folderId) {
      fireEvent.mouseDown(screen.getByRole("combobox", { name: t("jobFolders.target") }));
      fireEvent.click(
        await screen.findByText(
          (text, element) =>
            text === "Platform Roles" && !!element?.closest(".ant-select-item-option"),
        ),
      );
    }
    fireEvent.click(within(row).getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 1 }) }),
    );

    await waitFor(() =>
      expect(mocks.importCandidateJobs).toHaveBeenCalledExactlyOnceWith([7], folderId),
    );
    expect(await screen.findByText(t("aiJobs.hunt.pendingCount", { count: 0 }))).toBeVisible();
    expect(screen.getByText(t("collectResult.review.title", { count: 1 }))).toBeVisible();
  },
);

it("refreshes the shared candidate list after favorites sync and preserves keyword settings", async () => {
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify(["Platform Engineer"]));
  const favorites: ApplyTaskDetail = {
    id: 19,
    kind: "collect",
    status: "completed",
    total: 6,
    processed: 6,
    succeeded: 6,
    failed: 0,
    skipped: 0,
    current_step: "",
    stop_reason: "done",
    config: { source: "interest" },
    message: "",
    started_at: null,
    finished_at: null,
    created_at: "",
    items: [],
  };
  mocks.getCollectConfig.mockResolvedValue({});
  mocks.getCurrentTask.mockResolvedValue({ ...favorites, status: "running" });
  mocks.getCollectTaskDetail.mockResolvedValue(favorites);
  render(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(1));

  fireEvent.click(screen.getByRole("radio", { name: t("applyCollect.source.interestSync") }));
  expect(screen.queryByRole("combobox", { name: t("aiJobs.hunt.keywordsLabel") })).toBeNull();
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  expect(mocks.getCollectTaskDetail).toHaveBeenCalledWith(19);
  expect(mocks.start).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("radio", { name: t("applyCollect.source.search") }));
  expect(screen.getByRole("combobox", { name: t("aiJobs.hunt.keywordsLabel") })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.collect") }));
  expect(mocks.start).toHaveBeenCalledWith(
    expect.objectContaining({ keyword_list: ["Platform Engineer"] }),
  );
});

it("splits pasted keywords and remembers a newly added word for selection after removal", async () => {
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify(["Existing"]));
  render(page());
  const input = screen.getByRole("combobox", { name: t("aiJobs.hunt.keywordsLabel") });
  const batch = " AI Agent\u3001QA\r\nData Ops,QA ";
  fireEvent.paste(input, { clipboardData: { getData: () => batch } });
  fireEvent.change(input, { target: { value: batch.replace("\r\n", " ") } });
  expect(readStored("keywords")).toEqual(["Existing", "AI Agent", "QA", "Data Ops"]);
  expect(readStored("keywordPool")).toEqual(["AI Agent", "QA", "Data Ops"]);

  fireEvent.keyDown(input, { key: "Backspace" });
  expect(readStored("keywords")).toEqual(["Existing", "AI Agent", "QA"]);
  fireEvent.change(input, { target: { value: "Data Ops" } });
  expect(await screen.findByRole("option", { name: "Data Ops" })).toBeInTheDocument();
  fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
  expect(readStored("keywords")).toEqual(["Existing", "AI Agent", "QA", "Data Ops"]);
});

it("records the whole set on collection and merges a repeated set in its newest order", async () => {
  const words = ["AI Agent", "QA", "Data Ops", "Analyst"];
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify(words));
  window.localStorage.setItem(
    HUNT_STORAGE_KEYS.recentKeywordCollections,
    JSON.stringify([
      { keywords: ["Engineer"], collectedAt: 2 },
      { keywords: [...words].reverse(), collectedAt: 1 },
    ]),
  );
  render(page());
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.collect") }));
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ keyword_list: words }));
  expect(readStored("keywordPool")).toEqual(words);
  expect(readStored("recentKeywordCollections")).toEqual([
    { keywords: words, collectedAt: expect.any(Number) },
    { keywords: ["Engineer"], collectedAt: 2 },
  ]);

  await openHistory();
  const recent = screen.getByRole("region", { name: t("aiJobs.hunt.history.recent") });
  const first = within(recent).getAllByRole("listitem")[0];
  expect(within(first).getByText(words.slice(0, 3).join(" · "))).toBeVisible();
  expect(within(first).getByText(t("aiJobs.hunt.history.count", { count: 4 }))).toBeVisible();
  expect(first.querySelector("time")).toBeVisible();
});

it("appends and replaces stored collections, saves a preset with Enter, and deletes both", async () => {
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify(["QA", "Research"]));
  window.localStorage.setItem(
    HUNT_STORAGE_KEYS.recentKeywordCollections,
    JSON.stringify([{ keywords: ["AI Agent", "QA"], collectedAt: 10 }]),
  );
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywordPresets, "{invalid");
  const view = render(page());
  await openHistory();
  expect(screen.getByText(t("aiJobs.hunt.history.noPresets"))).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.hunt.history.append") }));
  expect(readStored("keywords")).toEqual(["QA", "Research", "AI Agent"]);

  await openHistory();
  const input = screen.getByRole("textbox", { name: t("aiJobs.hunt.history.name") });
  fireEvent.change(input, { target: { value: "  Core search  " } });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
  expect(readStored("keywordPresets")).toEqual([
    { name: "Core search", keywords: ["QA", "Research", "AI Agent"] },
  ]);
  const recent = screen.getByRole("region", { name: t("aiJobs.hunt.history.recent") });
  fireEvent.click(within(recent).getByRole("button", { name: t("aiJobs.hunt.history.replace") }));
  expect(readStored("keywords")).toEqual(["AI Agent", "QA"]);

  view.unmount();
  render(page());
  await openHistory();
  const presets = screen.getByRole("region", { name: t("aiJobs.hunt.history.presets") });
  expect(within(presets).getByText("Core search")).toBeVisible();
  fireEvent.click(within(presets).getByRole("button", { name: t("aiJobs.hunt.history.replace") }));
  expect(readStored("keywords")).toEqual(["QA", "Research", "AI Agent"]);

  await openHistory();
  for (const label of ["aiJobs.hunt.history.presets", "aiJobs.hunt.history.recent"] as const) {
    const section = screen.getByRole("region", { name: t(label) });
    fireEvent.click(within(section).getByRole("button", { name: t("aiJobs.hunt.history.delete") }));
  }
  expect(readStored("keywordPresets")).toEqual([]);
  expect(readStored("recentKeywordCollections")).toEqual([]);
});

it("keeps all pasted terms visible and prevents a request beyond the collection limit", async () => {
  const words = Array.from({ length: 21 }, (_, index) => `Keyword ${index}`);
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify([words.join(",")]));
  render(page());
  expect(screen.getByText("Keyword 20")).toBeVisible();
  expect(screen.getByText(t("aiJobs.hunt.keywordLimit", { limit: 20 }))).toBeVisible();
  expect(screen.getByRole("button", { name: t("aiJobs.native.collect") })).toBeDisabled();
  expect(mocks.start).not.toHaveBeenCalled();
  await screen.findByText(t("collectResult.empty"));
});

function readStored(key: keyof typeof HUNT_STORAGE_KEYS) {
  return JSON.parse(window.localStorage.getItem(HUNT_STORAGE_KEYS[key]) ?? "null");
}

async function openHistory() {
  const name = t("aiJobs.hunt.history.trigger");
  fireEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(screen.getByRole("dialog", { name })).toBeVisible());
}
