// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../api/apiError";
import { t } from "../../../i18n";
import type { ApplyQueueItem } from "../../../types";
import { ClosedAlternativesSection } from "./ClosedAlternativesSection";
import { QueueStatusCell } from "./QueueStatusCell";

const api = vi.hoisted(() => ({
  openBrowserUrl: vi.fn(),
  probeQueueAlternatives: vi.fn(),
  switchQueueTarget: vi.fn(),
}));
vi.mock("../../../api/apply", () => api);

const CANDIDATE = {
  title: "Platform Engineer II",
  url: "https://www.zhipin.com/job_detail/new-demo.html",
  salary: "20K",
  recruiter: "Example recruiter",
  location: "Example City",
  similarity: 0.9,
};
const ALTERNATIVES = {
  company_jobs_url: "https://www.zhipin.com/gongsi/job/example-demo.html",
  probed_at: "2026-11-20T10:00:00Z",
  candidates: [CANDIDATE],
};
const ITEM: ApplyQueueItem = {
  id: 12,
  job_id: 20,
  job_title: "Platform Engineer",
  company: "Example Company",
  resume_id: 9,
  resume_title: "Example resume",
  greeting: "Example greeting",
  greeting_confirmed: true,
  image_ids: [1, 2],
  sort_order: 0,
  status: "skipped",
  last_failure_category: "job_closed",
  admission: null,
  hard_gate: null,
  requires_confirm: false,
  created_at: "2026-11-20T08:00:00Z",
  updated_at: "2026-11-20T09:00:00Z",
};
const SWITCHED = {
  ...ITEM,
  status: "pending",
  greeting_confirmed: false,
  closed_alternatives: null,
};

function renderSection(item: ApplyQueueItem) {
  const onChanged = vi.fn();
  render(
    <App>
      <ClosedAlternativesSection item={item} onChanged={onChanged} />
    </App>,
  );
  return onChanged;
}

async function confirmSwitch(button: HTMLElement) {
  fireEvent.click(button);
  const description = await screen.findByText(t("applyQueue.alternatives.switchBody"));
  const popup = description.closest(".ant-popconfirm") as HTMLElement;
  fireEvent.click(within(popup).getByRole("button", { name: t("applyQueue.alternatives.switch") }));
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("ClosedAlternativesSection", () => {
  it("probes a historical closed row and reports the refreshed candidates", async () => {
    const updated = { ...ITEM, closed_alternatives: ALTERNATIVES };
    api.probeQueueAlternatives.mockResolvedValue(updated);
    const onChanged = renderSection(ITEM);

    fireEvent.click(screen.getByRole("button", { name: t("applyQueue.alternatives.probe") }));

    expect(api.probeQueueAlternatives).toHaveBeenCalledWith(ITEM.id);
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
    await screen.findByText(t("applyQueue.alternatives.probed"));
  });

  it("passes the selected job metadata only after Popconfirm is accepted", async () => {
    api.switchQueueTarget.mockResolvedValue(SWITCHED);
    const onChanged = renderSection({ ...ITEM, closed_alternatives: ALTERNATIVES });
    const [candidateButton] = screen.getAllByRole("button", {
      name: t("applyQueue.alternatives.switch"),
    });

    expect(screen.getByText(CANDIDATE.title)).toBeTruthy();
    expect(screen.getByText("20K · Example recruiter · Example City")).toBeTruthy();
    expect(api.switchQueueTarget).not.toHaveBeenCalled();
    await confirmSwitch(candidateButton);

    expect(api.switchQueueTarget).toHaveBeenCalledWith(ITEM.id, {
      url: CANDIDATE.url,
      title: CANDIDATE.title,
      salary: CANDIDATE.salary,
      location: CANDIDATE.location,
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(SWITCHED));
    await screen.findByText(t("applyQueue.alternatives.switched"));
  });

  it.each([
    [
      "applyQueue.alternatives.openCompany",
      "applyQueue.alternatives.openJob",
      ALTERNATIVES.company_jobs_url,
    ],
    ["applyQueue.alternatives.openJob", "applyQueue.alternatives.openCompany", CANDIDATE.url],
  ] as const)("opens %s in the dedicated browser", async (label, otherLabel, url) => {
    api.openBrowserUrl.mockResolvedValue({});
    renderSection({ ...ITEM, closed_alternatives: ALTERNATIVES });
    const button = screen.getByRole("button", { name: t(label) });
    const otherButton = screen.getByRole("button", { name: t(otherLabel) });
    expect(screen.queryAllByRole("link")).toHaveLength(0);

    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(button).toHaveClass("ant-btn-loading");
    expect(otherButton).toBeDisabled();
    expect(otherButton).not.toHaveClass("ant-btn-loading");
    fireEvent.click(button);
    fireEvent.click(otherButton);
    expect(api.openBrowserUrl).toHaveBeenCalledExactlyOnceWith(url);

    await screen.findByText(t("applyQueue.alternatives.opened"));
    expect(button).toBeEnabled();
    expect(otherButton).toBeEnabled();
  });

  it("shows the browser conflict detail and falls back to a localized message", async () => {
    const detail = "A browser task is already running";
    api.openBrowserUrl.mockRejectedValueOnce(new ApiError(detail, 409)).mockRejectedValueOnce(null);
    renderSection({ ...ITEM, closed_alternatives: ALTERNATIVES });
    const company = screen.getByRole("button", { name: t("applyQueue.alternatives.openCompany") });
    const job = screen.getByRole("button", { name: t("applyQueue.alternatives.openJob") });

    fireEvent.click(company);
    await screen.findByText(detail, { exact: false });
    expect(company).toBeEnabled();

    fireEvent.click(job);
    await screen.findByText(t("applyQueue.alternatives.openError"));
    expect(job).toBeEnabled();
  });

  it("accepts a pasted link and shows the conflict detail without refreshing", async () => {
    const error = "This job is already in the queue";
    api.switchQueueTarget.mockRejectedValue(new Error(error));
    const onChanged = renderSection(ITEM);
    const button = screen.getByRole("button", { name: t("applyQueue.alternatives.switch") });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(
      screen.getByRole("textbox", { name: t("applyQueue.alternatives.manualUrl") }),
      {
        target: { value: ` ${CANDIDATE.url} ` },
      },
    );

    await confirmSwitch(button);

    expect(api.switchQueueTarget).toHaveBeenCalledWith(ITEM.id, { url: CANDIDATE.url });
    await screen.findByText(error);
    expect(onChanged).not.toHaveBeenCalled();
  });
});

it("shows the count below the closed status only while the row is closed", () => {
  const item = { ...ITEM, closed_alternatives: ALTERNATIVES };
  const label = t("applyQueue.alternatives.found", { count: 1 });
  const { rerender } = render(<QueueStatusCell item={item} onEditGreeting={vi.fn()} />);
  expect(screen.getByText(label)).toBeTruthy();

  rerender(<QueueStatusCell item={{ ...item, status: "pending" }} onEditGreeting={vi.fn()} />);
  expect(screen.queryByText(label)).toBeNull();
});
