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
  forceStageCandidateJob: vi.fn(),
  restoreTrashItem: vi.fn(),
}));

vi.mock("../../api/candidateJob", async (original) => ({
  ...(await original<typeof import("../../api/candidateJob")>()),
  ...api,
}));
vi.mock("../../api/jobFolders", () => ({ listJobFolders: api.listJobFolders }));

vi.mock("../../api/trash", () => ({ restoreTrashItem: api.restoreTrashItem }));

function Location() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}

function renderDuplicates(props: DuplicateItemsSummary & { onPendingChanged?: () => void }) {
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
  const toggle = screen.getByRole("button", {
    name: (name) => name.includes(t("aiJobs.duplicates.title", { count: 3 })),
  });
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
  for (const reason of ["existingCandidate", "trashedJob"] as const) {
    expect(screen.getByText(t(`aiJobs.duplicates.${reason}`))).toBeVisible();
  }
  expect(screen.queryByText("Analyst")).not.toBeInTheDocument();
  fireEvent.click(filterButton("inRun", 1));
  expect(screen.getByText("Analyst")).toBeVisible();
  expect(screen.queryByRole("link", { name: t("aiJobs.duplicates.openSource") })).toBeNull();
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
  fireEvent.click(
    screen.getByRole("button", {
      name: (name) => name.includes(t("aiJobs.duplicates.title", { count: 4 })),
    }),
  );
  const row = within(await screen.findByRole("row", { name: /Designer/ }));
  const details = await row.findByRole("button", { name: t("collectResult.action.inspect") });
  fireEvent.click(details);
  const drawer = within(await screen.findByRole("dialog"));
  expect(await drawer.findByText("Design accessible interfaces.")).toBeVisible();
  expect(api.getCandidateJob).toHaveBeenCalledWith(31);
  fireEvent.click(drawer.getByRole("button", { name: /close/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  for (const title of [trashed.title, unavailable.title]) {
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

function filterButton(
  label: "inRun" | "existingCandidate" | "suspected" | "trashedJob" | "allHistory",
  count: number,
) {
  return screen.getByRole("button", {
    name: t("aiJobs.duplicates.filterCount", { label: t(`aiJobs.duplicates.${label}`), count }),
  });
}

it("filters history, shows evidence and scores, and recovers a skipped job", async () => {
  const onPendingChanged = vi.fn();
  const similar: DuplicateItem = {
    ...SAVED_DUPLICATE,
    title: "New research role",
    reason: "existing_candidate",
    existing_title: "Old research role",
    existing_score: 0,
    match_type: "similar_title",
    source: "Example site",
    job_type: "Internship",
  };
  const deleted: DuplicateItem = {
    ...SAVED_DUPLICATE,
    title: "Deleted role",
    existing_id: 45,
    reason: "trashed_job",
    match_type: "exact_title",
  };
  api.forceStageCandidateJob.mockResolvedValue({ created: true });
  api.restoreTrashItem.mockResolvedValue(undefined);
  renderDuplicates({
    duplicate_items: [similar, deleted],
    duplicate_items_total: 2,
    in_run_duplicate_count: 52,
    in_run_duplicate_items: [{ ...SAVED_DUPLICATE, title: "Repeated role", reason: "in_run" }],
    onPendingChanged,
  });
  fireEvent.click(
    screen.getByRole("button", {
      name: (name) => name.includes(t("aiJobs.duplicates.title", { count: 2 })),
    }),
  );
  expect(screen.queryByText("Repeated role")).not.toBeInTheDocument();
  expect(screen.getByText(t("aiJobs.duplicates.inRunCount", { count: 52 }))).toBeVisible();

  fireEvent.click(filterButton("suspected", 1));
  expect(filterButton("suspected", 1)).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText(deleted.title)).not.toBeInTheDocument();
  const row = within(screen.getByRole("row", { name: /New research role/ }));
  await waitFor(() => expect(row.getByText(t("aiJobs.duplicates.matchSimilar"))).toBeVisible());
  expect(
    row.getByText(t("aiJobs.duplicates.oldTitle", { title: similar.existing_title! })),
  ).toBeVisible();
  expect(row.getByText(t("aiJobs.duplicates.oldScore", { score: 0 }))).toBeVisible();

  fireEvent.click(filterButton("existingCandidate", 1));
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.duplicates.forceStage") }));
  expect(await row.findByText(t("aiJobs.duplicates.staged"))).toBeVisible();
  expect(onPendingChanged).toHaveBeenCalledTimes(1);
  expect(api.forceStageCandidateJob).toHaveBeenCalledExactlyOnceWith({
    title: similar.title,
    company: similar.company,
    location: similar.city,
    salary: similar.salary,
    source_url: similar.source_url,
    source: similar.source,
    job_type: similar.job_type,
  });
  expect(row.queryByRole("button", { name: t("aiJobs.duplicates.forceStage") })).toBeNull();

  fireEvent.click(filterButton("trashedJob", 1));
  const trashRow = within(screen.getByRole("row", { name: /Deleted role/ }));
  expect(trashRow.getByText(t("aiJobs.duplicates.matchExact"))).toBeVisible();
  fireEvent.click(trashRow.getByRole("button", { name: t("aiJobs.duplicates.restore") }));
  expect(await trashRow.findByText(t("aiJobs.duplicates.restored"))).toBeVisible();
  expect(api.restoreTrashItem).toHaveBeenCalledExactlyOnceWith("job", 45);

  fireEvent.click(filterButton("inRun", 52));
  expect(screen.getByText("Repeated role")).toBeVisible();
  expect(screen.queryByText(deleted.title)).not.toBeInTheDocument();
});
