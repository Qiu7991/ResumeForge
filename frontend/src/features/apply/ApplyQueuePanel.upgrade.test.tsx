// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listQueue, requeueQueueItem } from "../../api/apply";
import { t, type MessageKey } from "../../i18n";
import type { ApplyQueueItem } from "../../types";
import { copyText } from "../../utils/clipboard";
import { ContextMenuHost } from "../context-menu/ContextMenuHost";
import ApplyQueuePanel from "./ApplyQueuePanel";

vi.mock("../../api/apply", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/apply")>()),
  listQueue: vi.fn(),
  requeueQueueItem: vi.fn(),
}));
vi.mock("../../utils/clipboard", () => ({ copyText: vi.fn() }));

function item(id: number, title: string, overrides: Partial<ApplyQueueItem> = {}): ApplyQueueItem {
  return {
    id,
    job_id: id,
    job_title: title,
    company: "Example Company",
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
    ...overrides,
  };
}

const sent = item(1, "Sent example", { status: "done" });
const missing = item(2, "Missing example");
const failed = item(3, "Failed example", {
  status: "failed",
  last_apply_status: "failed",
  last_apply_at: "2026-09-17T09:00:00",
  last_failure_category: "unconfirmed",
});
const draft = item(4, "Draft example", { greeting: "Hello from a draft" });
const ready = item(5, "Ready example", {
  greeting: "Hello from a confirmed greeting",
  greeting_confirmed: true,
});
const skipped = item(6, "Skipped example", { status: "skipped" });
const mixed = [sent, missing, skipped, failed, draft, ready];

function result(items: ApplyQueueItem[]) {
  return { items, total: items.length, truncated: false };
}

function renderPanel(items = mixed, onChanged = vi.fn()) {
  vi.mocked(listQueue).mockResolvedValue(result(items));
  return render(
    <MemoryRouter>
      <AntdApp>
        <ContextMenuHost>
          <ApplyQueuePanel disabled={false} onStarted={vi.fn()} onChanged={onChanged} />
        </ContextMenuHost>
      </AntdApp>
    </MemoryRouter>,
  );
}

function titlesInOrder() {
  return screen
    .getAllByRole("button")
    .filter((button) => mixed.some((row) => row.job_title === button.textContent))
    .map((button) => button.textContent);
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("ApplyQueuePanel queue experience", () => {
  it("counts all rows and filters by each bucket", async () => {
    renderPanel();
    await screen.findByText(sent.job_title);
    const strip = within(
      screen.getByRole("group", { name: t("applyQueue.column.deliveryStatus") }),
    );
    const buckets: [MessageKey, number, ApplyQueueItem[]][] = [
      ["applyQueue.bucket.pending", 3, [missing, draft, ready]],
      ["applyQueue.bucket.greeting", 2, [missing, draft]],
      ["applyQueue.bucket.failed", 1, [failed]],
      ["applyQueue.bucket.done", 1, [sent]],
      ["applyQueue.bucket.all", 6, [missing, failed, draft, ready, sent, skipped]],
    ];
    for (const [key, count, rows] of buckets) {
      const button = strip.getByRole("button", { name: t(key, { count }) });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(titlesInOrder()).toEqual(rows.map((row) => row.job_title));
    }
  });

  it("keeps actionable rows first and retains the order within each group", async () => {
    renderPanel();
    await screen.findByText(sent.job_title);

    expect(titlesInOrder()).toEqual(
      [missing, failed, draft, ready, sent, skipped].map((row) => row.job_title),
    );
  });

  it("shows readiness and outcome in the unified status column", async () => {
    renderPanel();
    const table = within(await screen.findByRole("table"));
    expect(
      table.getByRole("columnheader", { name: t("applyQueue.column.deliveryStatus") }),
    ).toBeInTheDocument();
    for (const key of ["greetingMissing", "greetingReview", "ready"] as const) {
      expect(await table.findByText(t(`applyQueue.delivery.${key}`))).toBeInTheDocument();
    }
    for (const key of ["failed", "success", "skipped"] as const) {
      expect(table.getByText(t(`applyQueue.applyResult.${key}`))).toBeInTheDocument();
    }
    expect(table.getByText(t("enumsApply.failure.unconfirmed"))).toBeInTheDocument();
  });

  it("confirms before requeuing a sent row and refreshes the list", async () => {
    const requeued = { ...sent, status: "pending" } as const;
    vi.mocked(requeueQueueItem).mockResolvedValue(requeued);
    const onChanged = vi.fn();
    renderPanel([sent], onChanged);
    fireEvent.click(
      await screen.findByRole("button", {
        name: t("applyQueue.table.moreActionsAria", { job: sent.job_title }),
      }),
    );
    const menu = within(await screen.findByRole("menu"));
    fireEvent.click(menu.getByText(t("applyQueue.action.requeue")));
    expect(requeueQueueItem).not.toHaveBeenCalled();
    const confirm = within(await screen.findByRole("dialog"));
    expect(confirm.getByText(t("applyQueue.confirm.requeueBody"))).toBeInTheDocument();

    vi.mocked(listQueue).mockResolvedValue(result([requeued]));
    fireEvent.click(confirm.getByRole("button", { name: t("applyQueue.confirm.requeueAction") }));

    await waitFor(() => expect(requeueQueueItem).toHaveBeenCalledExactlyOnceWith(sent.id));
    expect(onChanged).toHaveBeenCalledOnce();
    expect(
      await screen.findByRole("button", { name: t("applyQueue.delivery.greetingMissing") }),
    ).toBeInTheDocument();
    expect(listQueue).toHaveBeenCalledTimes(2);
  });

  it("shows the collection score, copies a greeting and links to the original posting", async () => {
    const sourceUrl = "https://example.com/jobs/platform";
    const scored = { ...ready, match_score: null, candidate_score: 87, source_url: sourceUrl };
    vi.mocked(copyText).mockResolvedValue(true);
    renderPanel([scored]);

    expect(await screen.findByText(t("applyQueue.score.fromCollect"))).toBeInTheDocument();
    expect(screen.getByText("87")).toHaveAttribute("data-band", "high");
    expect(
      screen.getByRole("img", { name: t("applyQueue.greeting.confirmedHint") }),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: t("applyQueue.action.openSource") });
    expect(link).toHaveAttribute("href", sourceUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    fireEvent.click(screen.getByRole("button", { name: t("applyQueue.action.copyGreeting") }));
    expect(copyText).toHaveBeenCalledExactlyOnceWith(scored.greeting);
    expect(await screen.findByText(t("applyQueue.toast.greetingCopied"))).toBeInTheDocument();
  });
});
