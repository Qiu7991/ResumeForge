// SPDX-License-Identifier: Apache-2.0
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { CandidateJobDetail } from "../../types";
import CollectImportedPanel from "./CollectImportedPanel";
import CollectResultPanel from "./CollectResultPanel";

const api = vi.hoisted(() => ({
  bulkDeleteCandidateJobs: vi.fn(),
  getCandidateJob: vi.fn(),
  importCandidateJobs: vi.fn(),
  listCandidateJobs: vi.fn(),
  startCandidateScore: vi.fn(),
}));

vi.mock("../../api/candidateJob", () => api);

const high = "Platform Engineer";
const low = "Systems Engineer";
const unscored = "Reliability Engineer";

function candidate(
  id: number,
  title: string,
  score: number | null,
  overrides: Partial<CandidateJobDetail> = {},
): CandidateJobDetail {
  return {
    id,
    title,
    score_total: score,
    company: "Example Tech",
    location: "Example City",
    salary: "20-30K",
    description: "Maintain the platform.\nImprove reliability.",
    requirements: "Operate a production service.",
    additional_info: "Hybrid schedule",
    job_type: "",
    raw_text: "",
    images: [],
    note: "",
    source: "Example Platform",
    source_url: "https://example.com/job",
    collect_task_id: null,
    status: "pending",
    imported_job_id: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function RouteProbe() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

type PanelProps = Partial<ComponentProps<typeof CollectResultPanel>>;

function panel(props: PanelProps = {}) {
  return (
    <MemoryRouter initialEntries={["/ai-jobs"]}>
      <AntdApp>
        <CollectResultPanel
          taskId={null}
          scoreThreshold={70}
          showDirectQueue={false}
          hideQueueColumn
          onScoreStarted={vi.fn()}
          {...props}
        />
        <RouteProbe />
      </AntdApp>
    </MemoryRouter>
  );
}

function mockImport(ids: number[]) {
  api.importCandidateJobs.mockResolvedValue({
    imported: ids.length,
    duplicate: 0,
    trashed: 0,
    invalid: 0,
    missing: 0,
    results: ids.map((id) => ({ candidate_id: id, outcome: "imported", job_id: 40 + id })),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  api.listCandidateJobs.mockResolvedValue([
    candidate(1, high, 80),
    candidate(2, low, 55),
    candidate(3, unscored, null),
  ]);
  api.startCandidateScore.mockResolvedValue({ running: true });
  api.bulkDeleteCandidateJobs.mockImplementation(async (ids: number[]) => ({
    deleted: ids.length,
    missing: 0,
  }));
});

afterEach(cleanup);

describe("candidate triage", () => {
  it("shows posting signals and filters within the view", async () => {
    const direct = candidate(1, high, 80, {
      recruiter_kind: "decision_maker",
      recruiter_name: "Alex",
      recruiter_title: "CEO",
      hr_active: "Online",
      seen_days: 3,
      seen_count: 6,
      first_seen_at: "2026-01-01T00:00:00",
    });
    api.listCandidateJobs.mockResolvedValue([
      direct,
      candidate(3, unscored, null, { repeat_active_warning: true }),
    ]);
    api.getCandidateJob.mockResolvedValue(direct);
    render(panel());
    await screen.findByText(t("collectResult.signal.direct"));
    expect(screen.getByText(t("collectResult.signal.warning"))).toBeInTheDocument();
    const only = screen.getByText(t("collectResult.signal.only", { count: 1 }));
    fireEvent.click(only);
    expect(screen.queryByText(unscored)).not.toBeInTheDocument();
    fireEvent.click(only);
    expect(screen.getByText(unscored)).toBeInTheDocument();
    fireEvent.click(screen.getByText(t("collectResult.signal.hide", { count: 1 })));
    expect(screen.queryByText(unscored)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: high }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByText(/Alex.*CEO.*Online/)).toBeInTheDocument();
    expect(drawer.getByText(/2026.*3.*6/)).toBeInTheDocument();
  });
  it("sorts by score and selects only the priority rows", async () => {
    mockImport([1]);
    render(panel());
    await screen.findByRole("button", { name: high });
    expect(api.listCandidateJobs).toHaveBeenCalledWith({ status: "pending", sort: "score_desc" });
    expect(screen.getByRole("columnheader", { name: t("aiJobs.candidate.score") })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(
      screen.queryByRole("button", { name: t("collectResult.queue.aria", { count: 0 }) }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: t("collectResult.column.queue") }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: t("collectResult.action.selectPriorities", { count: 1 }),
      }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: t("collectResult.import.labelWithCount", { count: 1 }),
      }),
    );
    expect(api.importCandidateJobs).toHaveBeenCalledWith([1]);
    fireEvent.click(await screen.findByRole("button", { name: t("collectResult.review.open") }));
    expect(screen.getByText("/jobs?job_id=41")).toBeInTheDocument();
  });

  it("opens a lazy-loaded JD and score from the title and match score", async () => {
    const dimensions = ["Skills", "Experience", "Domain", "Education", "Transfer"];
    api.getCandidateJob.mockResolvedValue(
      candidate(1, high, 80, {
        score_payload: {
          total: 80,
          raw_total: 90,
          caps: ["technical_required"],
          role_summary: "Platform operations",
          reason: "Relevant delivery experience",
          components: [
            ...dimensions.map((label) => ({
              label,
              score: 16,
              limit: 20,
              evidence: `${label} evidence`,
            })),
            null,
            { label: "Broken", score: "3", limit: 0 },
          ],
          skill_compare: [
            { skill: "Automation", status: "matched", resume_evidence: "Delivery pipeline" },
            { skill: "Networking", status: "partial" },
            { skill: "Specialized Systems", status: "missing" },
          ],
          hard_gaps: ["Missing required certificate"],
        },
      }),
    );
    render(panel());
    const title = await screen.findByRole("button", { name: high });
    expect(api.getCandidateJob).not.toHaveBeenCalled();
    fireEvent.click(title);
    const drawer = within(await screen.findByRole("dialog"));
    expect(
      await drawer.findByText("Maintain the platform. Improve reliability."),
    ).toBeInTheDocument();
    for (const dimension of dimensions) {
      expect(drawer.getByText(`${dimension} evidence`)).toBeInTheDocument();
    }
    for (const status of ["matched", "partial", "missing"] as const) {
      expect(drawer.getByText(t(`aiJobs.score.skill.${status}`))).toBeInTheDocument();
    }
    expect(drawer.getByText("Missing required certificate")).toBeInTheDocument();
    expect(
      drawer.getByText(t("aiJobs.score.cappedFrom", { raw: 90, total: 80 })),
    ).toBeInTheDocument();
    fireEvent.click(drawer.getByRole("button", { name: t("aiJobs.score.rescore") }));
    expect(api.startCandidateScore).toHaveBeenCalledWith({ candidateIds: [1], force: true });
    fireEvent.click(drawer.getByRole("button", { name: t("collectResult.inspect.discard") }));
    expect(api.bulkDeleteCandidateJobs).toHaveBeenCalledWith([1]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(
      within(screen.getByRole("row", { name: new RegExp(high) })).getByRole("button", {
        name: "80",
      }),
    );
    expect(
      await within(await screen.findByRole("dialog")).findByText("Automation"),
    ).toBeInTheDocument();
    expect(api.getCandidateJob).toHaveBeenCalledWith(1);
  });

  it("imports directly from the detail drawer and exposes the imported job", async () => {
    mockImport([1]);
    api.getCandidateJob
      .mockResolvedValueOnce(candidate(1, high, 80))
      .mockResolvedValue(candidate(1, high, 80, { status: "imported", imported_job_id: 41 }));
    render(panel());
    fireEvent.click(await screen.findByRole("button", { name: high }));
    const drawer = within(await screen.findByRole("dialog"));
    fireEvent.click(await drawer.findByRole("button", { name: t("collectResult.inspect.import") }));
    expect(api.importCandidateJobs).toHaveBeenCalledWith([1]);
    fireEvent.click(
      await drawer.findByRole("button", { name: t("collectResult.import.successAction") }),
    );
    expect(screen.getByText("/jobs?job_id=41")).toBeInTheDocument();
  });

  it("selects the whole page or only qualifying jobs with a score threshold", async () => {
    render(panel({ scoreThreshold: 70 }));
    const scored = await screen.findByRole("button", { name: high });
    const pending = screen.getByRole("button", { name: unscored });
    const header = within(screen.getAllByRole("row")[0]).getByRole("checkbox");
    const scoredBox = within(scored.closest("tr")!).getByRole("checkbox");
    const pendingBox = within(pending.closest("tr")!).getByRole("checkbox");

    expect(header.closest("label")).toBeVisible();
    expect(header).toBeEnabled();
    fireEvent.click(header);
    expect(scoredBox).toBeChecked();
    expect(pendingBox).toBeChecked();
    fireEvent.click(header);
    expect(scoredBox).not.toBeChecked();
    expect(pendingBox).not.toBeChecked();

    fireEvent.click(
      screen.getByRole("button", {
        name: t("collectResult.action.selectPriorities", { count: 1 }),
      }),
    );
    expect(scoredBox).toBeChecked();
    expect(pendingBox).not.toBeChecked();
  });

  it("filters locally, resegments by score, scopes the run, and handles bulk actions", async () => {
    mockImport([1, 2]);
    const changeThreshold = vi.fn();
    const onScoreStarted = vi.fn();
    const view = render(
      panel({ currentRunIds: [2], onScoreThresholdChange: changeThreshold, onScoreStarted }),
    );
    await screen.findByRole("button", { name: high });
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.action.scoreUnscored", { count: 1 }) }),
    );
    expect(api.startCandidateScore).toHaveBeenCalledWith({ candidateIds: [3], force: false });
    await waitFor(() => expect(onScoreStarted).toHaveBeenCalledOnce());
    const search = screen.getByLabelText(t("collectResult.filter.keyword"));
    fireEvent.change(search, { target: { value: "PLATFORM" } });
    expect(screen.getByRole("button", { name: high })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: low })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "" } });
    const run = screen.getByRole("radio", {
      name: t("collectResult.view.current", { count: 0 }),
    });
    fireEvent.click(run);
    expect(screen.queryByRole("button", { name: high })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: low })).not.toBeInTheDocument();
    expect(
      screen.getByText(t("collectResult.emptyCurrentLowScore", { score: 70, count: 1 })),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: t("collectResult.sort.score") })).toBeChecked();
    expect(api.listCandidateJobs).toHaveBeenCalledOnce();
    fireEvent.click(
      screen.getByRole("radio", { name: t("collectResult.view.eligiblePending", { count: 2 }) }),
    );

    fireEvent.change(screen.getByRole("spinbutton", { name: t("aiJobs.hunt.threshold") }), {
      target: { value: "50" },
    });
    expect(changeThreshold).toHaveBeenCalledWith(50);
    view.rerender(panel({ scoreThreshold: 50, currentRunIds: [] }));
    expect(await screen.findByRole("button", { name: low })).toBeInTheDocument();
    const select = screen.getByRole("button", {
      name: t("collectResult.action.selectPriorities", { count: 2 }),
    });
    fireEvent.click(select);
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.action.scoreSelected", { count: 2 }) }),
    );
    expect(api.startCandidateScore).toHaveBeenCalledWith({ candidateIds: [1, 2], force: true });
    fireEvent.click(screen.getByRole("button", { name: t("collectResult.action.deleteSelected") }));
    expect(api.bulkDeleteCandidateJobs).toHaveBeenCalledWith([1, 2]);
    expect(
      await screen.findByText(t("collectResult.action.deleted", { count: 2 })),
    ).toBeInTheDocument();
    await waitFor(() => expect(select).toBeEnabled());
    fireEvent.click(select);
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 2 }) }),
    );
    fireEvent.click(await screen.findByRole("button", { name: t("collectResult.review.open") }));
    expect(screen.getByText("/jobs")).toBeInTheDocument();
  });

  it("preserves server score order across new and previously staged jobs in this run", async () => {
    const added = candidate(1, high, 80);
    const existing = candidate(2, low, 75);
    api.listCandidateJobs.mockImplementation(async ({ sort }) =>
      sort === "score_asc" ? [existing, added] : [added, existing],
    );
    render(
      panel({
        currentRunIds: [1],
        completedRunKey: 1,
        duplicateItems: [
          {
            reason: "existing_candidate",
            existing_id: 2,
            title: low,
            company: existing.company,
            city: existing.location,
            salary: existing.salary,
            source_url: existing.source_url,
            existing_created_at: null,
          },
        ],
      }),
    );
    await screen.findByRole("button", { name: high });
    const score = screen.getByRole("columnheader", { name: t("aiJobs.candidate.score") });
    expect(screen.getAllByRole("row")[1]).toHaveTextContent(high);
    fireEvent.click(screen.getByRole("radio", { name: t("collectResult.sort.latest") }));
    fireEvent.click(score);
    await waitFor(() => expect(screen.getAllByRole("row")[1]).toHaveTextContent(low));
    expect(api.listCandidateJobs).toHaveBeenLastCalledWith({
      status: "pending",
      sort: "score_asc",
    });
  });

  it("moves a newly scored job out of the run and removes its selection", async () => {
    const runProps = { currentRunIds: [3], completedRunKey: "finished" };
    const view = render(panel(runProps));
    const title = await screen.findByRole("button", { name: unscored });
    expect(
      screen.getByRole("radio", { name: t("collectResult.view.current", { count: 1 }) }),
    ).toBeChecked();
    fireEvent.click(within(title.closest("tr")!).getByRole("checkbox"));
    api.listCandidateJobs.mockResolvedValue([candidate(3, unscored, 45)]);
    view.rerender(panel({ ...runProps, refreshKey: 1 }));
    expect(
      await screen.findByText(t("collectResult.emptyCurrentLowScore", { score: 70, count: 1 })),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: t("collectResult.import.label") })).toBeDisabled();
    fireEvent.click(
      screen.getByRole("radio", { name: t("collectResult.view.lowScore", { count: 1 }) }),
    );
    expect(screen.getByRole("button", { name: unscored })).toBeVisible();
  });

  it("runs actions in the low-score bucket and drops selections when rows leave it", async () => {
    mockImport([2]);
    const view = render(panel());
    fireEvent.click(
      await screen.findByRole("radio", { name: t("collectResult.view.lowScore", { count: 1 }) }),
    );
    const selectAll = screen.getByRole("button", { name: t("collectResult.action.selectAll") });
    fireEvent.click(selectAll);
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.action.scoreSelected", { count: 1 }) }),
    );
    expect(api.startCandidateScore).toHaveBeenCalledWith({ candidateIds: [2], force: true });

    view.rerender(panel({ scoreThreshold: 0 }));
    expect(screen.getByText(t("collectResult.emptyLowScore"))).toBeVisible();
    view.rerender(panel());
    const importSelected = screen.getByRole("button", { name: t("collectResult.import.label") });
    expect(importSelected).toBeDisabled();

    fireEvent.click(selectAll);
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 1 }) }),
    );
    expect(api.importCandidateJobs).toHaveBeenCalledWith([2]);
  });

  it("links surviving imported jobs to their detail in Job Pool", async () => {
    api.listCandidateJobs.mockResolvedValue([
      candidate(1, high, 80, { status: "imported", imported_job_id: 41 }),
      candidate(2, low, 55, {
        status: "imported",
        imported_job_id: 42,
        imported_job_missing: true,
      }),
    ]);
    render(
      <MemoryRouter initialEntries={["/ai-jobs"]}>
        <AntdApp>
          <CollectImportedPanel taskId={null} />
          <RouteProbe />
        </AntdApp>
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: t("collectResult.imported.openJob") });
    expect(link).toHaveAttribute("href", "/jobs?job_id=41");
    fireEvent.click(link);
    expect(screen.getByText("/jobs?job_id=41")).toBeInTheDocument();
  });
});
