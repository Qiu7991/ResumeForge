// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import { SAVED_DUPLICATE } from "../../test/collectDuplicatesFixture";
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

function selectFavorites() {
  fireEvent.click(screen.getByRole("radio", { name: t("applyCollect.source.interestSync") }));
}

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
  expect(screen.getByRole("combobox", { name: t("aiJobs.native.city") })).toBeVisible();
  const blocklist = screen.getByRole("button", { name: `+ ${t("aiJobs.hunt.blocklistToggle")}` });
  const start = screen.getByRole("button", { name: t("aiJobs.native.collect") });
  expect(blocklist.compareDocumentPosition(start)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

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
  mocks.listCandidateJobs.mockResolvedValue([{ id: 7, title: "Platform Engineer" }]);
  rerender(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  expect(
    await screen.findByRole("radio", { name: t("collectResult.view.current", { count: 1 }) }),
  ).not.toBeChecked();

  mocks.task = { ...mocks.task, status: "completed", finished: true };
  rerender(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(3));
  expect(
    screen.getByRole("radio", { name: t("collectResult.view.current", { count: 1 }) }),
  ).toBeChecked();
  expect(screen.getByText(t("aiJobs.progress.badge.done"))).toBeVisible();
  expect(mocks.getCandidateScoreTask).toHaveBeenCalledOnce();
});

it("refreshes once when the observed scoring task is already finished", async () => {
  mocks.task = { ...snapshot, score_started: true };
  render(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  expect(mocks.getCandidateScoreTask).toHaveBeenCalledTimes(2);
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
    expect(
      screen.getByRole("radio", { name: t("collectResult.view.pending", { count: 1 }) }),
    ).toBeChecked();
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
    expect(
      await screen.findByRole("radio", { name: t("collectResult.view.pending", { count: 0 }) }),
    ).toBeChecked();
    expect(screen.getByText(t("collectResult.review.title", { count: 1 }))).toBeVisible();
  },
);

it("refreshes the shared candidate list after favorites sync and preserves keyword settings", async () => {
  window.localStorage.setItem(HUNT_STORAGE_KEYS.keywords, JSON.stringify(["Platform Engineer"]));
  mocks.getCollectConfig.mockResolvedValue({});
  mocks.getCurrentTask.mockResolvedValue({ ...favorites, status: "running" });
  mocks.getCollectTaskDetail.mockResolvedValue(favorites);
  render(page());
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(1));

  selectFavorites();
  expect(screen.queryByRole("combobox", { name: t("aiJobs.hunt.keywordsLabel") })).toBeNull();
  await waitFor(() => expect(mocks.listCandidateJobs).toHaveBeenCalledTimes(3));
  expect(mocks.getCollectTaskDetail).toHaveBeenCalledWith(19);
  expect(mocks.start).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("radio", { name: t("applyCollect.source.search") }));
  expect(screen.getByRole("combobox", { name: t("aiJobs.hunt.keywordsLabel") })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.collect") }));
  expect(mocks.start).toHaveBeenCalledWith(
    expect.objectContaining({ keyword_list: ["Platform Engineer"] }),
  );
});

it("opens the completed favorites run once and imports new and previously staged jobs together", async () => {
  const newlyStaged = { id: 7, title: "New unscored job", collect_task_id: 19 };
  const duplicate = { id: 8, title: "Previously staged job", collect_task_id: 4, score_total: 92 };
  const cappedList = [
    newlyStaged,
    ...Array.from({ length: 299 }, (_, index) => ({
      id: 100 + index,
      title: `Unrelated job ${index}`,
    })),
  ];
  mocks.listCandidateJobs.mockResolvedValue(cappedList);
  mocks.listCandidateJobsPage.mockImplementation(
    async (_params, page: number, pageSize: number) => ({
      items: [...cappedList, duplicate].slice((page - 1) * pageSize, page * pageSize),
      total: 301,
    }),
  );
  mocks.getCollectConfig.mockResolvedValue({});
  mocks.getCurrentTask.mockResolvedValue({ ...favorites, status: "running" });
  let finish: (task: ApplyTaskDetail) => void = () => {};
  mocks.getCollectTaskDetail.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  mocks.listJobFolders.mockResolvedValue({ items: [{ id: 23, name: "Platform Roles" }] });
  mocks.importCandidateJobs.mockImplementation(async (ids: number[]) => {
    mocks.listCandidateJobs.mockResolvedValue([]);
    return {
      imported: ids.length,
      results: ids.map((candidate_id) => ({
        candidate_id,
        job_id: candidate_id + 1000,
        outcome: "imported",
      })),
    };
  });

  render(page());
  selectFavorites();
  await screen.findByRole("radio", { name: t("collectResult.view.pending", { count: 301 }) });
  await waitFor(() => expect(mocks.getCollectTaskDetail).toHaveBeenCalledWith(19));
  finish({
    ...favorites,
    config: {
      ...favorites.config,
      duplicate_items: [{ ...SAVED_DUPLICATE, reason: "existing_candidate", existing_id: 8 }],
    },
  });

  const currentTab = await screen.findByRole("radio", {
    name: t("collectResult.view.current", { count: 2 }),
  });
  expect(currentTab).toBeChecked();
  const rows = screen.getAllByRole("row").slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(newlyStaged.title);
  expect(rows[0]).toHaveTextContent(t("collectResult.run.new"));
  expect(rows[1]).toHaveTextContent(duplicate.title);
  expect(rows[1]).toHaveTextContent(t("collectResult.run.existing"));
  expect(mocks.listCandidateJobsPage).toHaveBeenCalledWith(
    { status: "pending", sort: "created_desc" },
    4,
    100,
  );

  const allPending = screen.getByRole("radio", {
    name: t("collectResult.view.pending", { count: 301 }),
  });
  fireEvent.click(allPending);
  const requestCount = mocks.listCandidateJobs.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.refresh") }));
  await waitFor(() =>
    expect(mocks.listCandidateJobs.mock.calls.length).toBeGreaterThan(requestCount),
  );
  expect(allPending).toBeChecked();
  fireEvent.click(currentTab);
  fireEvent.mouseDown(screen.getByRole("combobox", { name: t("jobFolders.target") }));
  fireEvent.click(
    await screen.findByText(
      (text, element) => text === "Platform Roles" && !!element?.closest(".ant-select-item-option"),
    ),
  );
  fireEvent.click(
    within(screen.getByRole("row", { name: /New unscored job/ })).getByRole("checkbox"),
  );
  fireEvent.click(
    within(screen.getByRole("row", { name: /Previously staged job/ })).getByRole("checkbox"),
  );
  fireEvent.click(
    screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 2 }) }),
  );
  await waitFor(() =>
    expect(mocks.importCandidateJobs).toHaveBeenCalledExactlyOnceWith([7, 8], 23),
  );
  expect(
    await screen.findByRole("radio", { name: t("collectResult.view.current", { count: 0 }) }),
  ).toBeChecked();
});

it("defaults to newest collection in favorites and can switch to match score", async () => {
  const recent = { id: 7, title: "New unscored job", created_at: "2026-11-18T13:00:00" };
  const scored = {
    id: 8,
    title: "Earlier scored job",
    created_at: "2026-11-18T12:00:00",
    score_total: 94,
  };
  mocks.getCollectConfig.mockResolvedValue({});
  mocks.getCurrentTask.mockResolvedValue(null);
  mocks.listCandidateJobs.mockImplementation(async ({ sort }) =>
    sort === "created_desc" ? [recent, scored] : [scored, recent],
  );
  render(page());
  selectFavorites();
  expect(
    await screen.findByRole("radio", { name: t("collectResult.view.pending", { count: 2 }) }),
  ).toBeChecked();
  expect(
    screen.getByRole("radio", { name: t("collectResult.view.current", { count: 0 }) }),
  ).toBeDisabled();
  expect(screen.getByRole("radio", { name: t("collectResult.sort.latest") })).toBeChecked();
  await waitFor(() => {
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(recent.title);
    expect(rows[1]).toHaveTextContent(scored.title);
  });
  fireEvent.click(screen.getByRole("radio", { name: t("collectResult.sort.score") }));
  await waitFor(() =>
    expect(mocks.listCandidateJobs).toHaveBeenLastCalledWith({
      status: "pending",
      sort: "score_desc",
    }),
  );
  expect(screen.getByRole("row", { name: /Earlier scored job/ })).toBeVisible();
  expect(screen.queryByRole("row", { name: /New unscored job/ })).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(t("aiJobs.hunt.below", { score: 70 })) }),
  );
  await waitFor(() => expect(screen.getByRole("row", { name: /New unscored job/ })).toBeVisible());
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
