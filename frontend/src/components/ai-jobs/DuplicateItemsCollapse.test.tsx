// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import { SAVED_DUPLICATE } from "../../test/collectDuplicatesFixture";
import type { DuplicateItem, DuplicateItemsSummary } from "../../types/collectDuplicates";
import { formatServerTime } from "../../utils/serverTime";
import DuplicateItemsCollapse from "./DuplicateItemsCollapse";

const api = vi.hoisted(() => ({
  listCandidateJobs: vi.fn(),
  getCandidateJob: vi.fn(),
  importCandidateJobs: vi.fn(),
  bulkDeleteCandidateJobs: vi.fn(),
  listJobFolders: vi.fn(),
}));

vi.mock("../../api/candidateJob", async (original) => ({
  ...(await original<typeof import("../../api/candidateJob")>()),
  ...api,
}));
vi.mock("../../api/jobFolders", () => ({ listJobFolders: api.listJobFolders }));

function Location() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}

function renderDuplicates(props: DuplicateItemsSummary) {
  return render(
    <MemoryRouter>
      <AntdApp>
        <DuplicateItemsCollapse {...props} />
        <Location />
      </AntdApp>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  api.listCandidateJobs.mockResolvedValue([]);
  api.listJobFolders.mockResolvedValue({ items: [] });
});

afterEach(cleanup);

it("renders nothing for zero duplicates or a legacy batch without details", () => {
  const { container, rerender } = render(<DuplicateItemsCollapse />);
  expect(container).toBeEmptyDOMElement();
  rerender(<DuplicateItemsCollapse duplicate_items={[]} duplicate_items_total={0} />);
  expect(container).toBeEmptyDOMElement();
});

it("starts collapsed and shows destinations, first saved dates, and safe source links", async () => {
  renderDuplicates({
    duplicate_items: [
      SAVED_DUPLICATE,
      { ...SAVED_DUPLICATE, title: "Designer", reason: "existing_candidate", source_url: "" },
      { ...SAVED_DUPLICATE, title: "Editor", reason: "trashed_job", source_url: "" },
      {
        ...SAVED_DUPLICATE,
        title: "Analyst",
        reason: "in_run",
        source_url: "javascript:alert(1)",
        existing_id: null,
        existing_created_at: null,
      },
    ],
  });
  const toggle = screen.getByRole("button", { name: t("aiJobs.duplicates.title", { count: 4 }) });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(toggle);

  const row = within(screen.getByRole("row", { name: /Research engineer/ }));
  await waitFor(() => expect(row.getByText("Example City · 10-15K")).toBeVisible());
  expect(row.getByText("Example employer")).toBeVisible();
  expect(row.getByText(t("aiJobs.duplicates.existingJob"))).toBeVisible();
  const saved = row.getByRole("link", { name: t("aiJobs.duplicates.jobId", { id: 23 }) });
  expect(saved).toHaveAttribute("href", "/jobs?job_id=23");
  fireEvent.click(saved);
  expect(screen.getByText("/jobs?job_id=23")).toBeVisible();
  expect(
    row.getByText(formatServerTime(SAVED_DUPLICATE.existing_created_at, { dateOnly: true })),
  ).toBeVisible();
  const source = screen.getByRole("link", { name: t("aiJobs.duplicates.openSource") });
  expect(source).toHaveAttribute("href", SAVED_DUPLICATE.source_url);
  expect(source).toHaveAttribute("target", "_blank");
  expect(source).toHaveAttribute("rel", "noopener noreferrer");
  for (const reason of ["existingCandidate", "trashedJob", "inRun"] as const) {
    expect(screen.getByText(t(`aiJobs.duplicates.${reason}`))).toBeVisible();
  }
});

it("uses the full count in the heading and shows the truncated count after expanding", async () => {
  const items = Array.from({ length: 200 }, (_, index) => ({
    ...SAVED_DUPLICATE,
    title: `Research engineer ${index + 1}`,
  }));
  renderDuplicates({ duplicate_items: items, duplicate_items_total: 205 });
  fireEvent.click(
    screen.getByRole("button", { name: t("aiJobs.duplicates.title", { count: 205 }) }),
  );
  await waitFor(() =>
    expect(screen.getByText(t("aiJobs.duplicates.truncated", { count: 200 }))).toBeVisible(),
  );
  expect(screen.getByText("Research engineer 200")).toBeVisible();
});

it("shows details, imports to a selected folder, and discards only still-pending candidates", async () => {
  const importable: DuplicateItem = {
    ...SAVED_DUPLICATE,
    title: "Designer",
    reason: "existing_candidate",
    existing_id: 31,
  };
  const discardable = { ...importable, title: "Writer", existing_id: 32 };
  const trashed: DuplicateItem = {
    ...importable,
    title: "Trashed editor",
    reason: "trashed_job",
    existing_id: 33,
  };
  const inRun: DuplicateItem = {
    ...importable,
    title: "Same-run editor",
    reason: "in_run",
    existing_id: 33,
  };
  const unavailable = { ...importable, title: "Already processed", existing_id: 34 };
  api.listCandidateJobs.mockResolvedValue([{ id: 31 }, { id: 32 }, { id: 33 }]);
  api.listJobFolders.mockResolvedValue({ items: [{ id: 17, name: "Design roles" }] });
  api.getCandidateJob.mockResolvedValue({
    id: 31,
    title: "Designer",
    status: "pending",
    description: "Design accessible interfaces.",
  });
  api.importCandidateJobs.mockImplementation(async () => {
    api.listCandidateJobs.mockResolvedValue([{ id: 32 }, { id: 33 }]);
    return { imported: 1, results: [{ candidate_id: 31, job_id: 324, outcome: "imported" }] };
  });
  api.bulkDeleteCandidateJobs.mockImplementation(async () => {
    api.listCandidateJobs.mockResolvedValue([{ id: 33 }]);
    return { deleted: 1 };
  });
  renderDuplicates({ duplicate_items: [importable, discardable, trashed, inRun, unavailable] });
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.duplicates.title", { count: 5 }) }));
  const row = within(await screen.findByRole("row", { name: /Designer/ }));
  const details = await row.findByRole("button", { name: t("collectResult.action.inspect") });
  fireEvent.click(details);
  const drawer = within(await screen.findByRole("dialog"));
  expect(await drawer.findByText("Design accessible interfaces.")).toBeVisible();
  expect(api.getCandidateJob).toHaveBeenCalledWith(31);
  fireEvent.click(drawer.getByRole("button", { name: /close/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  for (const title of [trashed.title, inRun.title, unavailable.title]) {
    const readOnly = within(screen.getByRole("row", { name: new RegExp(title) }));
    expect(readOnly.getByRole("checkbox")).toBeDisabled();
    expect(
      readOnly.queryByRole("button", { name: t("collectResult.action.inspect") }),
    ).not.toBeInTheDocument();
  }
  fireEvent.mouseDown(screen.getByRole("combobox", { name: t("jobFolders.target") }));
  fireEvent.click(
    await screen.findByText(
      (text, element) => text === "Design roles" && !!element?.closest(".ant-select-item-option"),
    ),
  );
  fireEvent.click(row.getByRole("checkbox"));
  fireEvent.click(
    screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 1 }) }),
  );
  await waitFor(() => expect(api.importCandidateJobs).toHaveBeenCalledExactlyOnceWith([31], 17));
  expect(row.getByRole("checkbox")).toBeDisabled();

  const discardRow = within(screen.getByRole("row", { name: /Writer/ }));
  fireEvent.click(discardRow.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: t("collectResult.action.deleteSelected") }));
  fireEvent.click(
    await screen.findByRole("button", {
      name: (label) => label.replace(/\s+/g, "") === t("collectResult.action.discard"),
    }),
  );
  await waitFor(() => expect(api.bulkDeleteCandidateJobs).toHaveBeenCalledExactlyOnceWith([32]));
  expect(discardRow.getByRole("checkbox")).toBeDisabled();
  expect(screen.queryByRole("combobox", { name: t("jobFolders.target") })).not.toBeInTheDocument();
});
