// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listQueue, openBrowserUrl, removeQueueItem, requeueQueueItem } from "../../api/apply";
import { formatErrorGuidance } from "../../api/errorGuidance";
import { t, type MessageKey } from "../../i18n";
import type { ApplyQueueItem } from "../../types";
import { copyText } from "../../utils/clipboard";
import { formatDateTime } from "../../utils/format";
import { ContextMenuHost } from "../context-menu/ContextMenuHost";
import ApplyQueuePanel from "./ApplyQueuePanel";

vi.mock("../../api/apply", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/apply")>()),
  listQueue: vi.fn(),
  openBrowserUrl: vi.fn(),
  removeQueueItem: vi.fn(),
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
const closed = item(7, "Closed example", {
  status: "skipped",
  last_apply_status: "skipped",
  last_apply_at: "2026-09-17T10:00:00",
  last_failure_category: "job_closed",
});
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

  it.each(["pending", "skipped"] as const)(
    "shows the first line and tooltip for a categoryless skip on a %s queue row",
    async (status) => {
      const first = "This company already has an application in this batch";
      const full = `${first}\nYou can retry this role in a later batch`;
      renderPanel([{ ...ready, status, last_apply_status: "skipped", last_failure_detail: full }]);
      const summary = await screen.findByText(first);
      expect(summary).toHaveClass("ant-typography-ellipsis");
      expect(screen.queryByText(/You can retry/)).not.toBeInTheDocument();

      fireEvent.mouseEnter(summary);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "You can retry this role in a later batch",
      );
    },
  );

  it.each(["pending", "failed"] as const)(
    "prefers the full failure detail on a %s row and in the drawer",
    async (status) => {
      const detail = "The browser did not confirm delivery";
      const row = { ...failed, job_id: null, status, last_failure_detail: detail };
      renderPanel([row]);
      const category = t("enumsApply.failure.unconfirmed");
      fireEvent.mouseEnter(await screen.findByText((text) => text.endsWith(category)));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(detail);

      fireEvent.click(
        screen.getByRole("button", {
          name: t("applyQueue.table.viewDetailAria", { title: row.job_title }),
        }),
      );
      const drawer = within(await screen.findByRole("dialog"));
      expect(drawer.getByText(t("applyQueue.detail.lastFailureReason"))).toBeInTheDocument();
      expect(drawer.getByText(detail)).toBeInTheDocument();
    },
  );

  it("shows the requirement mismatch reason without offering closed-job alternatives", async () => {
    const detail = "BOSS blocked communication because the work history did not match";
    const row: ApplyQueueItem = {
      ...closed,
      job_id: null,
      last_failure_category: "requirement_mismatch",
      last_failure_detail: detail,
    };
    renderPanel([row]);
    expect(await screen.findByText(t("applyQueue.applyResult.skipped"))).toBeInTheDocument();
    expect(screen.getByText(t("enumsApply.failure.requirement_mismatch"))).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: t("applyQueue.table.viewDetailAria", { title: row.job_title }),
      }),
    );
    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getByText(detail)).toBeInTheDocument();
    expect(
      drawer.queryByRole("button", { name: t("applyQueue.alternatives.probe") }),
    ).not.toBeInTheDocument();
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

  it("shows closed jobs once in the status cell and excludes them from selection", async () => {
    renderPanel([closed, ready]);
    const row = within(await screen.findByRole("row", { name: /Closed example/ }));
    expect(row.getAllByText(t("applyQueue.applyResult.failure.jobClosed"))).toHaveLength(1);
    expect(row.queryByText(t("applyQueue.applyResult.skipped"))).not.toBeInTheDocument();
    expect(row.getByText(formatDateTime(closed.last_apply_at!))).toBeInTheDocument();
    expect(row.getByRole("checkbox")).toBeDisabled();
    expect(
      screen.getByText(t("applyQueue.startBar.count", { selected: 0, eligible: 1 })),
    ).toBeInTheDocument();

    const bucket = screen.getByRole("button", {
      name: t("applyQueue.bucket.skipped", { count: 1 }),
    });
    fireEvent.click(bucket);
    expect(bucket).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(ready.job_title)).not.toBeInTheDocument();
    expect(screen.getByText(closed.job_title)).toBeInTheDocument();
  });

  it("confirms removal of closed jobs only and refreshes the queue", async () => {
    const secondClosed = { ...closed, id: 8, job_id: 8, job_title: "Another closed example" };
    vi.mocked(removeQueueItem).mockResolvedValue(undefined);
    const onChanged = vi.fn();
    renderPanel([closed, secondClosed, skipped, ready], onChanged);
    fireEvent.click(
      await screen.findByRole("button", {
        name: t("applyQueue.action.removeClosed", { count: 2 }),
      }),
    );
    expect(removeQueueItem).not.toHaveBeenCalled();
    const confirm = within(
      await screen.findByRole("tooltip", {
        name: /./,
      }),
    );
    expect(
      confirm.getByText(t("applyQueue.confirm.removeClosedBody", { count: 2 })),
    ).toBeInTheDocument();
    vi.mocked(listQueue).mockResolvedValue(result([skipped, ready]));
    fireEvent.click(confirm.getByRole("button", { name: t("applyQueue.action.remove") }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(removeQueueItem).toHaveBeenCalledTimes(2);
    expect(removeQueueItem).toHaveBeenCalledWith(closed.id);
    expect(removeQueueItem).toHaveBeenCalledWith(secondClosed.id);
    expect(listQueue).toHaveBeenCalledTimes(2);
  });

  it("hides the skipped bucket and cleanup action when no rows are skipped", async () => {
    renderPanel([ready]);
    await screen.findByText(ready.job_title);
    expect(
      screen.queryByRole("button", {
        name: t("applyQueue.bucket.skipped", { count: 0 }),
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: t("applyQueue.action.removeClosed", { count: 0 }),
      }),
    ).not.toBeInTheDocument();
  });

  it("requeues a closed row directly from its retry action", async () => {
    vi.mocked(requeueQueueItem).mockResolvedValue({ ...closed, status: "pending" });
    renderPanel([closed]);
    fireEvent.click(
      await screen.findByRole("button", {
        name: t("applyQueue.table.moreActionsAria", { job: closed.job_title }),
      }),
    );
    const menu = within(await screen.findByRole("menu"));
    fireEvent.click(menu.getByText(t("applyQueue.action.requeueRetry")));
    await waitFor(() => expect(requeueQueueItem).toHaveBeenCalledExactlyOnceWith(closed.id));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the posting once in the apply browser while the request is pending", async () => {
    const url = "https://example.com/jobs/platform";
    let finish!: () => void;
    vi.mocked(openBrowserUrl).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({} as Awaited<ReturnType<typeof openBrowserUrl>>);
        }),
    );
    renderPanel([{ ...ready, source_url: url }]);
    const button = await screen.findByRole("button", { name: t("applyQueue.action.openSource") });
    fireEvent.click(button);
    expect(button).toHaveClass("ant-btn-loading");
    fireEvent.click(button);
    expect(openBrowserUrl).toHaveBeenCalledExactlyOnceWith(url);
    finish();
    expect(await screen.findByText(t("applyQueue.alternatives.opened"))).toBeInTheDocument();
    expect(button).not.toHaveClass("ant-btn-loading");
  });

  it.each([new Error("Browser unavailable"), null])("reports open failure %s", async (error) => {
    vi.mocked(openBrowserUrl).mockRejectedValueOnce(error);
    renderPanel([{ ...ready, source_url: "https://example.com/jobs/platform" }]);
    const button = await screen.findByRole("button", { name: t("applyQueue.action.openSource") });
    fireEvent.click(button);
    const fallback = t("applyQueue.alternatives.openError");
    const expected = error ? formatErrorGuidance(error, fallback) : fallback;
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(button).not.toHaveClass("ant-btn-loading");
  });

  it("shows the collection score, copies a greeting and offers the source action", async () => {
    const sourceUrl = "https://example.com/jobs/platform";
    const scored = { ...ready, match_score: null, candidate_score: 87, source_url: sourceUrl };
    vi.mocked(copyText).mockResolvedValue(true);
    renderPanel([scored]);

    expect(await screen.findByText(t("applyQueue.score.fromCollect"))).toBeInTheDocument();
    expect(screen.getByText("87")).toHaveAttribute("data-band", "high");
    expect(
      screen.getByRole("img", { name: t("applyQueue.greeting.confirmedHint") }),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", { name: t("applyQueue.action.openSource") });
    expect(button).not.toHaveAttribute("href");
    expect(button).not.toHaveAttribute("target");
    fireEvent.click(screen.getByRole("button", { name: t("applyQueue.action.copyGreeting") }));
    expect(copyText).toHaveBeenCalledExactlyOnceWith(scored.greeting);
    expect(await screen.findByText(t("applyQueue.toast.greetingCopied"))).toBeInTheDocument();
  });
});
