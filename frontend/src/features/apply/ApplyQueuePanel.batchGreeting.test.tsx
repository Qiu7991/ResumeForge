// SPDX-License-Identifier: Apache-2.0
/**
 * The overwrite toggle for batch greeting generation: by default only blank greetings are
 * filled; turning it on regenerates drafts and confirmed entries too.
 */
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "../../i18n";
import type { ApplyQueueItem } from "../../types";
import { ContextMenuHost } from "../context-menu/ContextMenuHost";
import ApplyQueuePanel from "./ApplyQueuePanel";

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

const overwriteLabel = translate("zh-CN", "applyQueue.action.batchGreetingOverwrite");
const generateLabel = translate("zh-CN", "applyQueue.action.batchGreeting");
const regenerateLabel = translate("zh-CN", "applyQueue.action.batchGreetingRegenerate");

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

async function enableOverwrite() {
  selectAll();
  fireEvent.click(await screen.findByRole("switch", { name: overwriteLabel }));
}

async function waitForIdle(label: string) {
  await waitFor(() => expect(screen.getByRole("button", { name: label })).toBeInTheDocument());
}

describe("ApplyQueuePanel batch greeting overwrite", () => {
  it("shows the overwrite switch only after selection, off by default", async () => {
    apiMocks.previewGreeting.mockResolvedValue({
      greeting: "freshly generated greeting",
      source: "generated",
    });
    apiMocks.updateQueueItem.mockResolvedValue(BASE_ITEM);
    await renderItems([
      q({ id: 1, job_id: 11, job_title: "Job A", greeting: "" }),
      q({ id: 2, job_id: 12, job_title: "Job B", greeting: "existing draft" }),
    ]);
    expect(screen.queryByRole("switch", { name: overwriteLabel })).not.toBeInTheDocument();

    selectAll();
    const toggle = await screen.findByRole("switch", { name: overwriteLabel });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("button", { name: generateLabel }));
    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(1));
    await waitForIdle(generateLabel);

    expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1);
    expect(apiMocks.previewGreeting).toHaveBeenCalledWith({ job_id: 11, item_id: 1 });
    expect(apiMocks.updateQueueItem).toHaveBeenCalledWith(1, {
      greeting: "freshly generated greeting",
      confirm_greeting: false,
    });
  });

  it("switches the button label and passes old greetings for drafts, confirmed and blank items", async () => {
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

    await enableOverwrite();
    expect(screen.queryByRole("button", { name: generateLabel })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: regenerateLabel }));

    await waitFor(() => expect(apiMocks.updateQueueItem).toHaveBeenCalledTimes(3));
    await waitForIdle(regenerateLabel);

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
});
