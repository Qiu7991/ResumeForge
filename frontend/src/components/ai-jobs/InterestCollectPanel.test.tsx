// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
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
  const startBrowser = await screen.findByRole("button", {
    name: new RegExp(t("browserStatus.action.start")),
  });
  fireEvent.click(startBrowser);
  expect(api.startBrowser).toHaveBeenCalledOnce();
  expect(
    await screen.findByRole("button", { name: new RegExp(t("browserStatus.action.openSite")) }),
  ).toBeEnabled();
  expect(api.createCollectTask).not.toHaveBeenCalled();
});

it("loads and saves favorites settings without changing the keyword configuration", async () => {
  renderPanel();
  const scan = await screen.findByRole("spinbutton", {
    name: t("applyCollect.field.interestScanLimit"),
  });
  expect(scan).toHaveValue("15");
  expect(screen.getByLabelText(t("applyCollect.field.interestMaxPages"))).toHaveValue("10");
  expect(screen.getByLabelText(t("applyCollect.field.perTaskLimit"))).toHaveValue("20");
  expect(screen.getByLabelText(t("applyCollect.field.intervalSeconds"))).toHaveValue("3");
  expect(screen.getByLabelText(t("applyCollect.field.jitterSeconds"))).toHaveValue("0");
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

it("starts with source=interest and no search conditions, then pauses, resumes and stops", async () => {
  const config = { ...CONFIG, source: "search", keywords: [], city: "", defaults: CONFIG };
  api.getCollectConfig.mockResolvedValue(config);
  const onFinished = renderPanel();
  await screen.findByLabelText(t("applyCollect.field.interestScanLimit"));
  fireEvent.click(button("applyCollect.action.start"));
  await waitFor(() => expect(api.createCollectTask).toHaveBeenCalledOnce());
  expect(api.updateCollectConfig).toHaveBeenCalledWith(
    expect.objectContaining({ source: "interest", keywords: [], city: "" }),
  );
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
