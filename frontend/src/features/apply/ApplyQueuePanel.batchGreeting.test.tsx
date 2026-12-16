// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate, type MessageKey } from "../../i18n";
import type { ApplyQueueItem } from "../../types";
import { ContextMenuHost } from "../context-menu/ContextMenuHost";
import ApplyQueuePanel from "./ApplyQueuePanel";
import {
  clearGreetingFailure,
  getGreetingBatchState,
  startGreetingBatch,
  stopGreetingBatch,
} from "./greetingBatchRunner";

const notify = vi.hoisted(() => vi.fn());
vi.mock("../../utils/taskNotify", () => ({ notifyTaskDone: notify }));

const apiMocks = vi.hoisted(() => ({
  listQueue: vi.fn(),
  createApplyTask: vi.fn(),
  getBrowserStatus: vi.fn(),
  reorderQueue: vi.fn(),
  removeQueueItem: vi.fn(),
  updateQueueItem: vi.fn(),
  previewGreeting: vi.fn(),
}));

vi.mock("../../api/apply", () => ({
  listQueue: apiMocks.listQueue,
  createApplyTask: apiMocks.createApplyTask,
  getBrowserStatus: apiMocks.getBrowserStatus,
  reorderQueue: apiMocks.reorderQueue,
  removeQueueItem: apiMocks.removeQueueItem,
  requeueQueueItem: vi.fn(),
  updateQueueItem: apiMocks.updateQueueItem,
  previewGreeting: apiMocks.previewGreeting,
  QueueConflictError: class QueueConflictError extends Error {},
}));
vi.mock("../../api/applyExtras", () => ({
  runQueuePreflight: vi.fn(),
  getGreetingTemplates: vi.fn(async () => ({ templates: [] })),
  getApplySummary: vi.fn(),
}));
vi.mock("../../api/resumes");
vi.mock("../../api/applyInsights");

const BASE_ITEM: ApplyQueueItem = {
  id: 1,
  job_id: 11,
  job_title: "Job A",
  company: "Acme",
  resume_id: null,
  resume_title: "",
  greeting: "",
  sort_order: 0,
  status: "pending",
  admission: null,
  hard_gate: null,
  requires_confirm: false,
  created_at: "2026-09-17T08:00:00",
  updated_at: "2026-09-17T08:00:00",
};

function q(patch: Partial<ApplyQueueItem>): ApplyQueueItem {
  return { ...BASE_ITEM, ...patch };
}

const optionsLabel = translate("zh-CN", "applyQueue.action.batchGreetingOptions");
const generateLabel = translate("zh-CN", "applyQueue.action.batchGreeting");
const regenerateLabel = translate("zh-CN", "applyQueue.action.batchGreetingRegenerate");
const stopLabel = translate("zh-CN", "applyQueue.greeting.batchStop");

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getBrowserStatus.mockResolvedValue({ state: "running" });
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

async function renderItems(items: ApplyQueueItem[]) {
  apiMocks.listQueue.mockResolvedValue({ items, total: items.length, truncated: false });
  render(
    <MemoryRouter>
      <AntdApp>
        <ContextMenuHost>
          <ApplyQueuePanel disabled={false} onStarted={vi.fn()} />
        </ContextMenuHost>
      </AntdApp>
    </MemoryRouter>,
  );
  await screen.findByText(items[0].job_title);
}

function selectAll() {
  fireEvent.click(
    screen.getByRole("button", { name: translate("zh-CN", "applyQueue.filter.selectAll") }),
  );
}

async function waitForIdle() {
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: stopLabel })).not.toBeInTheDocument(),
  );
}

describe("ApplyQueuePanel batch greeting overwrite", () => {
  it("keeps the first failure alongside skipped items and clears stale reasons", async () => {
    apiMocks.previewGreeting.mockImplementationOnce(async () => {
      stopGreetingBatch();
      throw new Error("Gateway offline");
    });
    startGreetingBatch([q({ id: 7 }), q({ id: 8 })]);
    await waitFor(() => expect(getGreetingBatchState().running).toBe(false));
    expect(getGreetingBatchState().failures).toEqual({ 7: "Gateway offline" });
    const description = notify.mock.lastCall?.[0].description;
    expect(description).toContain("Gateway offline");
    expect(description).toContain(
      translate("zh-CN", "applyQueue.greeting.batchSkipped", { count: 1 }),
    );
    clearGreetingFailure(7);
    expect(getGreetingBatchState().failures).toEqual({});
  });

  it("shows the gateway failure without saving a default greeting", async () => {
    apiMocks.previewGreeting.mockResolvedValueOnce({
      source: "default",
      greeting: "fallback",
      error: "Gateway timeout",
    });
    await renderItems([q({ greeting: "" })]);
    selectAll();
    fireEvent.click(screen.getByRole("button", { name: generateLabel }));
    const tag = await screen.findByText(translate("zh-CN", "applyQueue.greeting.failedTag"));
    fireEvent.mouseOver(tag);
    await waitFor(() => expect(screen.getByText("Gateway timeout")).toBeVisible());
    expect(apiMocks.updateQueueItem).not.toHaveBeenCalled();
  });
  it("generates only missing greetings from the primary button", async () => {
    apiMocks.previewGreeting.mockResolvedValue({
      greeting: "freshly generated greeting",
      source: "generated",
    });
    apiMocks.updateQueueItem.mockResolvedValue(BASE_ITEM);
    await renderItems([
      q({ id: 1, job_id: 11, job_title: "Job A", greeting: "" }),
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "existing draft" }),
    ]);
    expect(screen.queryByRole("button", { name: generateLabel })).not.toBeInTheDocument();

    selectAll();
    const generate = screen.getByRole("button", { name: generateLabel });
    expect(generate).toHaveClass("ant-btn-primary");
    fireEvent.click(generate);
    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(1));
    await waitForIdle();

    expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1);
    expect(apiMocks.previewGreeting).toHaveBeenCalledWith({ job_id: 11, item_id: 1 });
    expect(apiMocks.updateQueueItem).toHaveBeenCalledWith(1, {
      greeting: "freshly generated greeting",
      confirm_greeting: false,
    });
  });

  it("overwrites drafts and confirmed greetings only when the menu item is clicked", async () => {
    apiMocks.previewGreeting.mockImplementation((payload: { item_id?: number }) =>
      Promise.resolve({ greeting: `new ${payload.item_id}`, source: "generated" }),
    );
    apiMocks.updateQueueItem.mockResolvedValue(BASE_ITEM);
    await renderItems([
      q({ id: 1, job_id: 11, greeting: "" }),
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "old draft" }),
      q({
        id: 3,
        job_id: 13,
        job_title: "Job C",
        greeting: "old confirmed",
        greeting_confirmed: true,
      }),
    ]);

    selectAll();
    fireEvent.click(screen.getByRole("button", { name: optionsLabel }));
    expect(apiMocks.previewGreeting).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("menuitem", { name: regenerateLabel }));

    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(3));
    await waitForIdle();

    expect(apiMocks.previewGreeting).toHaveBeenCalledWith({ job_id: 11, item_id: 1 });
    expect(apiMocks.previewGreeting).toHaveBeenCalledWith({
      job_id: 12,
      item_id: 2,
      previous_greeting: "old draft",
    });
    expect(apiMocks.previewGreeting).toHaveBeenCalledWith({
      job_id: 13,
      item_id: 3,
      previous_greeting: "old confirmed",
    });
    for (const id of [1, 2, 3]) {
      expect(apiMocks.updateQueueItem).toHaveBeenCalledWith(id, {
        greeting: `new ${id}`,
        confirm_greeting: false,
      });
    }
  });

  it("keeps progress visible after clearing selection and stops after the current job", async () => {
    const longTitle = "Long job title with details about the role and qualifications ".repeat(4);
    let finishCurrent!: () => void;
    apiMocks.previewGreeting.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishCurrent = () => resolve({ greeting: "New draft", source: "generated" });
        }),
    );
    apiMocks.updateQueueItem.mockResolvedValue(BASE_ITEM);
    await renderItems([
      q({ job_title: longTitle.trimEnd(), greeting: "" }),
      q({ id: 2, job_id: 12, job_title: "Next Job", greeting: "" }),
    ]);
    selectAll();
    fireEvent.click(screen.getByRole("button", { name: generateLabel }));

    const banner = await screen.findByRole("status");
    expect(banner).toHaveAttribute("title", expect.stringContaining(longTitle.trimEnd()));
    expect(screen.getByText("0% (0/2)")).toBeVisible();
    expect(screen.getByRole("button", { name: generateLabel })).toBeDisabled();
    expect(screen.getByRole("button", { name: optionsLabel })).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: translate("zh-CN", "applyQueue.filter.clearSelection") }),
    );
    expect(screen.getByRole("status")).toBe(banner);
    const stop = screen.getByRole("button", { name: stopLabel });
    fireEvent.click(stop);
    expect(stop).toBeDisabled();
    expect(banner).toHaveTextContent(/等待当前岗位收尾/);

    finishCurrent();
    await waitForIdle();
    expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1);
    expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(1);
  });
});

describe("ApplyQueuePanel batch greeting confirmation", () => {
  const copy = (key: MessageKey, params?: Record<string, number>) =>
    translate("zh-CN", key, params);
  const batchLabel = (count: number) => copy("applyQueue.action.batchConfirmGreeting", { count });

  async function openConfirmation(count: number) {
    fireEvent.click(screen.getByRole("button", { name: batchLabel(count) }));
    const confirm = await screen.findByRole("button", {
      name: copy("applyQueue.confirm.greetingsAction"),
    });
    expect(screen.getByText(copy("applyQueue.confirm.greetingsTitle"))).toBeInTheDocument();
    expect(
      screen.getByText(copy("applyQueue.confirm.greetingsBody", { count })),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    return confirm;
  }

  it("hides the confirmation action until jobs are selected", async () => {
    await renderItems([q({ greeting: "Draft greeting" })]);
    expect(screen.queryByRole("button", { name: batchLabel(0) })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: batchLabel(1) })).not.toBeInTheDocument();
  });

  it("disables confirmation and explains why when selected greetings are blank or confirmed", async () => {
    await renderItems([
      q({ greeting: "  " }),
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "Reviewed", greeting_confirmed: true }),
    ]);
    selectAll();
    const action = screen.getByRole("button", { name: batchLabel(0) });
    expect(action).toBeDisabled();
    fireEvent.focus(action.closest("span")!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      copy("applyQueue.action.batchConfirmGreetingEmpty"),
    );
    expect(apiMocks.updateQueueItem).not.toHaveBeenCalled();
  });

  it("confirms only selected non-blank drafts after Popconfirm and preserves visible selections", async () => {
    const draft = q({ greeting: "Draft greeting" });
    const items = [
      draft,
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "   " }),
      q({ id: 3, job_id: 13, job_title: "Job C", greeting: "Reviewed", greeting_confirmed: true }),
    ];
    const confirmed = { ...draft, greeting_confirmed: true };
    apiMocks.updateQueueItem.mockResolvedValue(confirmed);
    await renderItems(items);
    apiMocks.listQueue.mockResolvedValue({ items: [confirmed, ...items.slice(1)], total: 3 });
    fireEvent.click(
      screen.getByRole("button", { name: copy("applyQueue.bucket.pending", { count: 3 }) }),
    );
    selectAll();

    const confirm = await openConfirmation(1);
    expect(apiMocks.updateQueueItem).not.toHaveBeenCalled();
    fireEvent.click(confirm);

    expect(
      await screen.findByText(copy("applyQueue.toast.greetingConfirmDone", { count: 1 })),
    ).toBeInTheDocument();
    expect(apiMocks.updateQueueItem).toHaveBeenCalledExactlyOnceWith(1, { confirm_greeting: true });
    expect(apiMocks.listQueue).toHaveBeenCalledTimes(2);
    expect(
      screen.getByText(copy("applyQueue.startBar.count", { selected: 3, eligible: 3 })),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: batchLabel(0) })).toBeDisabled();
  });

  it("refreshes after partial failure and only deselects confirmed jobs leaving the greeting filter", async () => {
    const items = [
      q({ greeting: "First draft" }),
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "Second draft" }),
      q({ id: 3, job_id: 13, job_title: "Job C" }),
    ];
    const confirmed = { ...items[0], greeting_confirmed: true };
    apiMocks.updateQueueItem
      .mockResolvedValueOnce(confirmed)
      .mockRejectedValueOnce(new Error("Write failed"));
    await renderItems(items);
    apiMocks.listQueue.mockResolvedValue({ items: [confirmed, ...items.slice(1)], total: 3 });
    fireEvent.click(
      screen.getByRole("button", { name: copy("applyQueue.bucket.greeting", { count: 3 }) }),
    );
    selectAll();
    fireEvent.click(await openConfirmation(2));

    expect(
      await screen.findByText(
        copy("applyQueue.toast.greetingConfirmPartial", { ok: 1, failed: 1 }),
      ),
    ).toBeInTheDocument();
    expect(apiMocks.updateQueueItem.mock.calls).toEqual([
      [1, { confirm_greeting: true }],
      [2, { confirm_greeting: true }],
    ]);
    expect(apiMocks.listQueue).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText("Job A")).not.toBeInTheDocument());
    expect(
      screen.getByText(copy("applyQueue.startBar.count", { selected: 2, eligible: 2 })),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: batchLabel(1) })).toBeEnabled();
  });

  it("reports failure if the server returns a greeting that is still unconfirmed", async () => {
    const draft = q({ greeting: "Draft greeting" });
    apiMocks.updateQueueItem.mockResolvedValue(q({ greeting_confirmed: false }));
    await renderItems([draft]);
    selectAll();
    fireEvent.click(await openConfirmation(1));

    expect(
      await screen.findByText(copy("applyQueue.toast.greetingConfirmFailed", { count: 1 })),
    ).toBeInTheDocument();
    expect(apiMocks.listQueue).toHaveBeenCalledTimes(2);
  });

  it("waits for the first four updates before starting the next batch", async () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      q({ id: index + 1, job_id: index + 11, job_title: `Job ${index + 1}`, greeting: "Draft" }),
    );
    const pending: (() => void)[] = [];
    apiMocks.updateQueueItem.mockImplementation(
      (id: number) =>
        new Promise<ApplyQueueItem>((resolve) => {
          pending.push(() => resolve({ ...items[id - 1], greeting_confirmed: true }));
        }),
    );
    await renderItems(items);
    selectAll();
    expect(screen.getByRole("button", { name: batchLabel(5) })).toHaveClass("ant-btn-primary");
    expect(screen.getByRole("button", { name: generateLabel })).not.toHaveClass("ant-btn-primary");
    fireEvent.click(await openConfirmation(5));

    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(4));
    expect(screen.getByRole("button", { name: batchLabel(5) })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: copy("applyQueue.action.moreBatch") }),
    ).toBeDisabled();
    pending.splice(0, 4).forEach((finish) => finish());
    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(5));
    pending[0]();
    expect(
      await screen.findByText(copy("applyQueue.toast.greetingConfirmDone", { count: 5 })),
    ).toBeInTheDocument();
  });
});
