// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import { TASK_STATUS_LABEL_KEYS } from "../../i18n/enum/apply";
import { SAVED_DUPLICATE } from "../../test/collectDuplicatesFixture";
import type { ApplyTaskDetail, BrowserStatus, CollectConfig, CollectConfigOut } from "../../types";
import InterestCollectPanel from "./InterestCollectPanel";
import { useInterestCollectTask } from "./useInterestCollectTask";

const api = vi.hoisted(() => ({
  getBrowserStatus: vi.fn(),
  startBrowser: vi.fn(),
  getCollectConfig: vi.fn(),
  updateCollectConfig: vi.fn(),
  createCollectTask: vi.fn(),
  getCurrentTask: vi.fn(),
  getCollectTaskDetail: vi.fn(),
  listApplyTasksPage: vi.fn(),
  pauseTask: vi.fn(),
  resumeTask: vi.fn(),
  stopTask: vi.fn(),
}));

vi.mock("../../api/apply", async (original) => ({
  ...(await original<typeof import("../../api/apply")>()),
  ...api,
}));

const CONFIG: CollectConfig = {
  source: "interest",
  keywords: ["Engineer"],
  city: "Example City",
  filters: { degree: ["203"] },
  salary_min: null,
  experience: "",
  education: "",
  job_type: "",
  interest_scan_limit: 15,
  interest_max_pages: 10,
  interval_seconds: 3,
  interval_jitter_seconds: 0,
  per_task_limit: 20,
};

const BROWSER: BrowserStatus = {
  state: "stopped",
  port: 9333,
  browser_path: "",
  browser_name: "",
  profile_dir: "",
  entry_url: "https://www.zhipin.com/",
  logged_in_hint: "",
  owned: false,
};

const TASK: ApplyTaskDetail = {
  id: 42,
  kind: "collect",
  status: "running",
  processed: 2,
  total: 20,
  succeeded: 2,
  failed: 0,
  skipped: 0,
  current_step: "Reading favorites",
  stop_reason: "",
  config: { source: "interest" },
  message: "",
  started_at: null,
  finished_at: null,
  created_at: "",
  items: [],
};

function renderPanel(onFinished = vi.fn()) {
  function Harness() {
    const collection = useInterestCollectTask(true, onFinished);
    return <InterestCollectPanel collection={collection} disabled={false} />;
  }
  render(
    <AntdApp>
      <MemoryRouter>
        <Harness />
      </MemoryRouter>
    </AntdApp>,
  );
  return onFinished;
}

function button(key: Parameters<typeof t>[0]) {
  const label = t(key).replace(/\s+/g, "");
  return screen.getByRole("button", { name: (name) => name.replace(/\s+/g, "") === label });
}

beforeEach(() => {
  vi.resetAllMocks();
  const savedConfig: CollectConfigOut = { ...CONFIG, defaults: CONFIG };
  api.getCollectConfig.mockResolvedValue(savedConfig);
  api.updateCollectConfig.mockResolvedValue(savedConfig);
  api.getBrowserStatus.mockResolvedValue(BROWSER);
  api.startBrowser.mockResolvedValue({ ...BROWSER, state: "running", owned: true });
  api.getCurrentTask.mockResolvedValue(null);
  api.createCollectTask.mockResolvedValue(TASK);
  api.getCollectTaskDetail.mockResolvedValue(TASK);
  api.listApplyTasksPage.mockResolvedValue({ items: [], total: 0 });
});

afterEach(cleanup);

it("offers the dedicated browser start and login entry", async () => {
  renderPanel();
  expect(await screen.findByText(t("applyCollect.interest.browserRequired"))).toBeVisible();
  expect(button("applyCollect.action.start")).toBeDisabled();
  expect(button("applyCollect.action.save")).toBeEnabled();
  const startBrowser = await screen.findByRole("button", {
    name: new RegExp(t("browserStatus.action.start")),
  });
  fireEvent.click(startBrowser);
  expect(api.startBrowser).toHaveBeenCalledOnce();
  expect(
    await screen.findByRole("button", { name: new RegExp(t("browserStatus.action.openSite")) }),
  ).toBeEnabled();
  expect(button("applyCollect.action.start")).toBeEnabled();
  expect(screen.queryByText(t("applyCollect.interest.browserRequired"))).not.toBeInTheDocument();
  expect(api.createCollectTask).not.toHaveBeenCalled();
});

it("blocks collection when the browser cannot be found", async () => {
  api.getBrowserStatus.mockResolvedValue({ ...BROWSER, state: "not_found" });
  renderPanel();
  expect(await screen.findByText(t("applyCollect.interest.browserRequired"))).toBeVisible();
  expect(button("applyCollect.action.start")).toBeDisabled();
});

function expectAdvancedClosed() {
  const advanced = button("applyCollect.interest.advanced");
  expect(advanced).toHaveAttribute("aria-expanded", "false");
  for (const field of [
    "applyCollect.field.interestMaxPages",
    "applyCollect.field.intervalSeconds",
    "applyCollect.field.jitterSeconds",
  ] as const) {
    expect(screen.queryByRole("spinbutton", { name: t(field) })).not.toBeInTheDocument();
  }
}

it("saves all five settings while advanced settings stay collapsed", async () => {
  renderPanel();
  const scan = await screen.findByRole("spinbutton", {
    name: t("applyCollect.field.interestScanLimit"),
  });
  expect(scan).toHaveValue("15");
  expect(screen.getByLabelText(t("applyCollect.field.perTaskLimit"))).toHaveValue("20");
  expectAdvancedClosed();
  api.getCollectConfig.mockResolvedValue({
    ...CONFIG,
    defaults: CONFIG,
    interest_max_pages: 7,
    interval_seconds: 9,
    interval_jitter_seconds: 2,
  });
  fireEvent.change(scan, { target: { value: "25" } });
  fireEvent.click(button("applyCollect.action.save"));

  await waitFor(() =>
    expect(api.updateCollectConfig).toHaveBeenCalledExactlyOnceWith({
      ...CONFIG,
      interest_scan_limit: 25,
    }),
  );
  expect(api.createCollectTask).not.toHaveBeenCalled();
});

it("starts with all five settings while advanced is collapsed, then pauses, resumes and stops", async () => {
  const config = { ...CONFIG, source: "search", keywords: [], city: "", defaults: CONFIG };
  api.getCollectConfig.mockResolvedValue(config);
  api.getBrowserStatus.mockResolvedValue({ ...BROWSER, state: "running", owned: true });
  const onFinished = renderPanel();
  const batchLimit = await screen.findByLabelText(t("applyCollect.field.perTaskLimit"));
  expectAdvancedClosed();
  api.getCollectConfig.mockResolvedValue({
    ...config,
    interest_max_pages: 7,
    interval_seconds: 9,
    interval_jitter_seconds: 2,
  });
  fireEvent.change(batchLimit, { target: { value: "11" } });
  fireEvent.click(button("applyCollect.action.start"));
  await waitFor(() => expect(api.createCollectTask).toHaveBeenCalledOnce());
  expect(api.updateCollectConfig).toHaveBeenCalledExactlyOnceWith({
    ...CONFIG,
    keywords: [],
    city: "",
    per_task_limit: 11,
  });
  expect(api.updateCollectConfig.mock.invocationCallOrder[0]).toBeLessThan(
    api.createCollectTask.mock.invocationCallOrder[0],
  );
  expect(
    await screen.findByText(t("applyProgress.count.processed", { done: 2, total: 20 })),
  ).toBeVisible();
  expect(screen.getByRole("progressbar")).toBeVisible();

  const paused = { ...TASK, status: "paused" };
  api.pauseTask.mockResolvedValue(paused);
  api.getCollectTaskDetail.mockResolvedValue(paused);
  fireEvent.click(button("applyProgress.action.pause"));
  await waitFor(() => expect(button("applyProgress.action.resume")).toBeEnabled());
  expect(api.pauseTask).toHaveBeenCalledExactlyOnceWith(42);

  api.resumeTask.mockResolvedValue(TASK);
  api.getCollectTaskDetail.mockResolvedValue(TASK);
  fireEvent.click(button("applyProgress.action.resume"));
  await waitFor(() => expect(button("applyProgress.action.pause")).toBeEnabled());
  expect(api.resumeTask).toHaveBeenCalledExactlyOnceWith(42);

  const stopped = {
    ...TASK,
    status: "stopped",
    skipped: 1,
    config: { ...TASK.config, duplicate_items: [SAVED_DUPLICATE], duplicate_items_total: 1 },
  };
  api.stopTask.mockResolvedValue(stopped);
  api.getCollectTaskDetail.mockResolvedValue(stopped);
  fireEvent.click(button("applyProgress.action.stop"));
  await waitFor(() => expect(onFinished).toHaveBeenCalledOnce());
  expect(api.stopTask).toHaveBeenCalledExactlyOnceWith(42);
  const duplicates = await screen.findByRole("button", {
    name: t("aiJobs.duplicates.title", { count: 1 }),
  });
  expect(duplicates).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(duplicates);
  await waitFor(() => expect(screen.getByText(SAVED_DUPLICATE.title)).toBeVisible());
});

it.each([0, 2])(
  "keeps the processed count for a failed run without an active progress bar (%i)",
  async (processed) => {
    const task = { ...TASK, status: "failed", processed, message: "Browser disconnected" };
    api.getCurrentTask.mockResolvedValue(task);
    api.getCollectTaskDetail.mockResolvedValue(task);
    renderPanel();
    expect(await screen.findByText(task.message)).toBeVisible();
    const count = t("applyProgress.count.processed", { done: processed, total: task.total });
    if (processed) {
      expect(screen.getByText(count)).toBeVisible();
    } else {
      expect(screen.queryByText(count)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  },
);

it.each(["completed", "stopped"] as const)(
  "shows one compact summary and retains exception warnings for a %s run",
  async (status) => {
    const task = {
      ...TASK,
      status,
      processed: 3,
      succeeded: 3,
      message: "The old completion message",
      config: {
        ...TASK.config,
        interest_scanned: 12,
        interest_previously_collected: 3,
        interest_invalid: 2,
        detail_missing: 1,
        blocked: 2,
        skipped_trashed: 1,
        duplicate_items: [
          SAVED_DUPLICATE,
          { ...SAVED_DUPLICATE, existing_id: 24, reason: "existing_candidate" },
          { ...SAVED_DUPLICATE, existing_id: 25, reason: "existing_candidate" },
          { ...SAVED_DUPLICATE, existing_id: 26, reason: "trashed_job" },
        ],
      },
    };
    api.getCurrentTask.mockResolvedValue(task);
    api.getCollectTaskDetail.mockResolvedValue(task);
    renderPanel();

    const statusLabel = t(TASK_STATUS_LABEL_KEYS[status]);
    const summary = t("applyCollect.outcome.interest.completed", {
      status: statusLabel,
      scanned: 12,
      added: 3,
      pending: 2,
      existing: 1,
    });
    expect(await screen.findByText(summary)).toBeVisible();
    expect(screen.queryByText(statusLabel, { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText(task.message)).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        t("applyCollect.outcome.interest.scanWithTrashed", {
          scanned: 12,
          known: 3,
          trashed: 1,
        }),
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.getByText(t("applyCollect.outcome.interest.invalid", { count: 2 })),
    ).toBeVisible();
    expect(
      screen.getByText(t("applyCollect.outcome.interest.detailMissing", { count: 1 })),
    ).toBeVisible();
    expect(screen.getByText(t("aiJobs.native.blockedCount", { count: 2 }))).toBeVisible();
    expect(screen.getByText(t("applyCollect.outcome.trashed", { count: 1 }))).toBeVisible();
  },
);

it("does not adopt a running keyword batch and loads sync history only when opened", async () => {
  api.getCurrentTask.mockResolvedValue({ ...TASK, config: { source: "search" } });
  renderPanel();
  await screen.findByLabelText(t("applyCollect.field.interestScanLimit"));
  expect(api.getCollectTaskDetail).not.toHaveBeenCalled();
  expect(api.listApplyTasksPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(t("applyCollect.interestRecords.title")));
  expect(await screen.findByText(t("applyCollect.interestRecords.emptyPage"))).toBeInTheDocument();
  expect(api.listApplyTasksPage).toHaveBeenCalledExactlyOnceWith("collect", 1, 20);
});
