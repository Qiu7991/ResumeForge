// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import { ContextMenuHost } from "../context-menu/ContextMenuHost";
import ApplyQueuePanel from "./ApplyQueuePanel";

const apiMocks = vi.hoisted(() => ({ listQueue: vi.fn() }));
const jobMocks = vi.hoisted(() => ({ markAppliedJob: vi.fn() }));

vi.mock("../../api/apply", async (original) => ({
  ...(await original<typeof import("../../api/apply")>()),
  listQueue: apiMocks.listQueue,
  getBrowserStatus: vi.fn().mockResolvedValue({ state: "running" }),
}));
vi.mock("../../api/jobs", () => jobMocks);
vi.mock("../../api/resumes", () => ({
  listResumes: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}));

const BASE_ITEM = {
  id: 1,
  job_id: 11,
  job_title: "Platform Engineer",
  company: "Example company",
  resume_id: null,
  resume_title: "",
  greeting: "",
  sort_order: 0,
  admission: null,
  hard_gate: null,
  requires_confirm: false,
  created_at: "2026-09-17T08:00:00",
  updated_at: "2026-09-17T08:00:00",
};

const queueList = (items: unknown[]) => ({ items, total: items.length, truncated: false });

function renderPanel() {
  render(
    <MemoryRouter>
      <AntdApp>
        <ContextMenuHost>
          <ApplyQueuePanel disabled={false} onStarted={vi.fn()} />
        </ContextMenuHost>
      </AntdApp>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each(["overflow", "context menu"])("marks a failed queue item from the %s", async (menu) => {
  const item = { ...BASE_ITEM, status: "failed" as const };
  apiMocks.listQueue.mockResolvedValue(queueList([item]));
  jobMocks.markAppliedJob.mockImplementation(async () => {
    apiMocks.listQueue.mockResolvedValue(queueList([{ ...item, status: "done" }]));
    return { job_id: item.job_id, marked: true };
  });
  renderPanel();
  const title = await screen.findByText(item.job_title);
  const row = title.closest("tr") as HTMLElement;
  const label = t("applyQueue.action.markManuallyApplied");
  if (menu === "overflow") {
    fireEvent.click(
      within(row).getByRole("button", {
        name: t("applyQueue.table.moreActionsAria", { job: item.job_title }),
      }),
    );
  } else {
    fireEvent.contextMenu(row);
  }
  fireEvent.click(await screen.findByText(label));

  await waitFor(() => expect(apiMocks.listQueue).toHaveBeenCalledTimes(2));
  expect(jobMocks.markAppliedJob).toHaveBeenCalledWith(item.job_id);
  expect(await within(row).findByText(t("applyQueue.applyResult.success"))).toBeInTheDocument();
  expect(await screen.findByText(t("jobTable.markApplied.done"))).toBeInTheDocument();
});
