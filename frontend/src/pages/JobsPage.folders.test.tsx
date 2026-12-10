// SPDX-License-Identifier: Apache-2.0
import { App, ConfigProvider } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JOB_FOLDER_DRAG_TYPE } from "../features/jobs/jobFolderDrag";
import { t, type MessageKey } from "../i18n";
import type { Job } from "../types";
import JobsPage from "./JobsPage";

const ROLE: Job = {
  id: 1,
  title: "Example engineer",
  company: "Example Studio",
  location: "",
  salary: "",
  job_type: "",
  description: "Build an example application",
  requirements: "",
  additional_info: "",
  keywords: [],
  source: "",
  source_url: "",
  posted_at: "",
  status: "open",
  note: "",
  note_images: [],
  recognition_source: "",
  origin_source: "",
  favorite: false,
  created_at: "2026-10-01T09:00:00",
  updated_at: "2026-10-01T09:00:00",
  folder_id: null,
  folder_name: null,
};
const CANDIDATE = {
  id: 42,
  title: "Example candidate",
  company: "Example Studio",
  raw_text: "",
  description: "Maintain example services",
  requirements: "",
  additional_info: "",
  source: "",
  status: "pending",
  source_url: "",
  images: [],
  collect_task_id: null,
};
const FOLDER_ID = 7;
const FOLDER_NAME = "Research";
const SECOND_ROLE = { ...ROLE, id: 2, title: "Second example role" };
const THIRD_ROLE = { ...ROLE, id: 3, title: "Third example role" };
const calls = vi.fn<(route: string, payload?: unknown) => void>();
let jobs: Job[];
let totalOverride: number | undefined;
let folderExists: boolean;

function withFolder(job: Job, folder_id: number | null): Job {
  return { ...job, folder_id, folder_name: folder_id ? FOLDER_NAME : null };
}

function json(data: unknown) {
  return Response.json(data);
}

beforeEach(() => {
  jobs = [ROLE];
  folderExists = true;
  totalOverride = undefined;
  calls.mockClear();
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(input, "http://test.local");
    const method = init?.method ?? "GET";
    const payload = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls(`${method} ${pathname}`, payload ?? Object.fromEntries(searchParams));
    if (pathname === `/api/job-folders/${FOLDER_ID}` && method === "DELETE") {
      folderExists = false;
      jobs = jobs.map((job) => withFolder(job, null));
    }
    if (pathname.startsWith("/api/job-folders")) {
      const filed = jobs.filter((job) => job.folder_id === FOLDER_ID).length;
      return json({
        all_count: jobs.length,
        uncategorized_count: jobs.length - filed,
        items: folderExists
          ? [{ id: FOLDER_ID, name: FOLDER_NAME, job_count: filed, sort_order: 1 }]
          : [],
      });
    }
    const filter = searchParams.get("folder_id");
    const matches = jobs.filter(
      ({ folder_id }) => filter === null || Number(filter) === (folder_id ?? 0),
    );
    if (pathname === "/api/jobs/ids") return json(matches.map(({ id }) => id));
    if (pathname === "/api/jobs" && method === "GET") {
      return json({
        items: matches.map((job) => ({ ...job, has_description: true })),
        total: totalOverride ?? matches.length,
      });
    }
    if (pathname === "/api/jobs" && method === "POST") {
      const created = withFolder(
        { ...ROLE, id: jobs.length + 1, title: payload.title },
        payload.folder_id ?? null,
      );
      jobs = [...jobs, created];
      return json(created);
    }
    if (pathname === "/api/jobs/1/position") {
      return json(matches.length ? { position: 1, page: 1, total: matches.length } : null);
    }
    if (/^\/api\/jobs\/\d+$/.test(pathname) && method === "PUT") {
      const id = Number(pathname.slice("/api/jobs/".length));
      jobs = jobs.map((job) => (job.id === id ? withFolder(job, payload.folder_id) : job));
      return json(jobs.find((job) => job.id === id));
    }
    if (pathname === "/api/jobs/1") return json(jobs[0]);
    if (pathname === "/api/jobs/batch-folder") {
      jobs = jobs.map((job) =>
        payload.job_ids.includes(job.id) ? withFolder(job, payload.folder_id) : job,
      );
      return json({ updated: payload.job_ids.length });
    }
    if (pathname === "/api/candidate-jobs/page") return json({ items: [CANDIDATE], total: 1 });
    if (pathname === "/api/candidate-jobs/42") return json(CANDIDATE);
    if (pathname === "/api/candidate-jobs/import") {
      jobs = [...jobs, withFolder({ ...ROLE, id: 2, title: CANDIDATE.title }, payload.folder_id)];
      return json({ imported: 1, results: [{ candidate_id: 42, outcome: "imported", job_id: 2 }] });
    }
    return json({ items: [], total: 0 });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function LocationProbe() {
  return <output data-testid="location">{useLocation().search}</output>;
}

function openPage(query = "") {
  return render(
    <MemoryRouter initialEntries={[`/jobs${query}`]}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <JobsPage />
          <LocationProbe />
        </App>
      </ConfigProvider>
    </MemoryRouter>,
  );
}

async function row(job = ROLE) {
  return (await screen.findByRole("button", { name: job.title })).closest("tr")!;
}

async function enterSelection() {
  fireEvent.contextMenu(await row());
  fireEvent.click(
    await screen.findByRole("menuitem", { name: new RegExp(t("common.action.batchSelect")) }),
  );
}

async function selectRow(job = ROLE) {
  fireEvent.click(within(await row(job)).getByRole("checkbox"));
}

async function openQuickMenu(job = ROLE) {
  fireEvent.contextMenu(await row(job));
  return screen.findByRole("group", { name: t("jobFolders.quickMove") });
}

function dragData() {
  const data = new Map<string, string>();
  return {
    dataTransfer: {
      get types() {
        return [...data.keys()];
      },
      getData: vi.fn((type: string) => data.get(type) ?? ""),
      setData: vi.fn((type: string, value: string) => data.set(type, value)),
    },
  };
}

function folderPill() {
  return screen.getByRole("button", { name: /^Research.*\(/ });
}

function uncategorizedPill() {
  return within(screen.getByRole("group", { name: t("jobFolders.label") })).getByRole("button", {
    name: new RegExp(t("jobFolders.uncategorized")),
  });
}

async function chooseFolder(label: MessageKey, name: string) {
  const combo = await screen.findByRole("combobox", { name: t(label) });
  fireEvent.mouseDown(combo);
  fireEvent.click(
    await screen.findByText(
      (text, element) => text === name && !!element?.closest(".ant-select-item-option"),
    ),
  );
}

async function chooseRowDestination(name: string) {
  fireEvent.click(within(await row()).getByRole("button", { name: t("common.rowActions.more") }));
  const label = await screen.findByText(
    (text, node) =>
      text === t("jobFolders.move") && !!node?.closest(".ant-dropdown:not(.rf-jobs-row-menu)"),
  );
  fireEvent.mouseEnter(label.closest(".ant-dropdown-menu-submenu-title") ?? label);
  const option = await waitFor(() => {
    const destination = screen
      .getAllByRole("menuitem", { name })
      .find((item) => item.getAttribute("aria-disabled") !== "true");
    expect(destination).toBeDefined();
    return destination!;
  });
  fireEvent.click(option);
}

function saveJob() {
  fireEvent.click(
    screen.getByRole("button", {
      name: (name) => name.replace(/\s/g, "") === t("common.action.save").replace(/\s/g, ""),
    }),
  );
}

it("resets the page and selection when switching folders and filters cross-page selection", async () => {
  jobs = [withFolder(ROLE, FOLDER_ID)];
  totalOverride = 24;
  openPage("?page=2&view=keep");
  await enterSelection();
  await selectRow();
  expect(
    await screen.findByText(t("jobsPage.toolbar.selectedCount", { count: 1 })),
  ).toBeInTheDocument();
  fireEvent.click(folderPill());
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "GET /api/jobs",
      expect.objectContaining({ folder_id: "7", page: "1" }),
    ),
  );
  expect(screen.getByTestId("location")).toHaveTextContent("view=keep&folder=7");
  expect(screen.getByTestId("location")).not.toHaveTextContent("page=");
  expect(
    await screen.findByText(t("jobsPage.toolbar.selectedCount", { count: 0 })),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: t("jobsPage.toolbar.selectAllButton", { count: 24 }) }),
  );
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "GET /api/jobs/ids",
      expect.objectContaining({ folder_id: "7" }),
    ),
  );
  fireEvent.click(uncategorizedPill());
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "GET /api/jobs",
      expect.objectContaining({ folder_id: "0" }),
    ),
  );
  expect(screen.getByTestId("location")).toHaveTextContent("folder=uncategorized");
});

it("uses the initial folder in the position request, then falls back to All after deleting it", async () => {
  jobs = [withFolder(ROLE, FOLDER_ID)];
  openPage("?folder=7&job_id=1");
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "GET /api/jobs/1/position",
      expect.objectContaining({ folder_id: "7" }),
    ),
  );
  const drawer = await screen.findByRole("dialog");
  fireEvent.click(within(drawer).getByRole("button", { name: /close/i }));
  fireEvent.click(
    screen.getByRole("button", { name: t("jobFolders.manage", { name: FOLDER_NAME }) }),
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: t("jobFolders.delete") }));
  fireEvent.click(await screen.findByRole("button", { name: t("jobFolders.delete") }));
  await waitFor(() => expect(screen.getByTestId("location")).not.toHaveTextContent("folder="));
  expect(await row()).toBeInTheDocument();
});

it("keeps the overflow submenu and moves from the top of the context menu in one click", async () => {
  openPage();
  const before = await row();
  await chooseRowDestination(FOLDER_NAME);
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: FOLDER_ID });
  expect(await row()).toBe(before);
  const quick = await openQuickMenu();
  const popup = quick.closest(".rf-jobs-row-menu")!;
  const standardMenu = within(popup as HTMLElement).getByRole("menu");
  expect(
    quick.compareDocumentPosition(standardMenu) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(within(standardMenu).queryByText(t("jobFolders.move"))).toBeNull();
  const current = within(quick).getByRole("button", { name: FOLDER_NAME });
  expect(current).toBeDisabled();
  expect(current).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(within(quick).getByRole("button", { name: t("jobFolders.uncategorized") }));
  await waitFor(() => expect(folderPill()).toHaveTextContent("(0)"));
  expect(screen.queryByRole("group", { name: t("jobFolders.quickMove") })).toBeNull();
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: null });
  expect(await row()).toBe(before);
});

it("moves a batch through the dedicated endpoint and clears selection", async () => {
  openPage();
  await enterSelection();
  await selectRow();
  fireEvent.click(screen.getByRole("button", { name: t("jobFolders.move") }));
  fireEvent.click(await screen.findByRole("menuitem", { name: FOLDER_NAME }));
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith("POST /api/jobs/batch-folder", {
      job_ids: [1],
      folder_id: FOLDER_ID,
    }),
  );
  expect(
    await screen.findByText(t("jobsPage.toolbar.selectedCount", { count: 0 })),
  ).toBeInTheDocument();
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
});

it("quick moves all checked jobs from an unchecked row in selection mode", async () => {
  jobs = [ROLE, SECOND_ROLE, THIRD_ROLE];
  openPage();
  await enterSelection();
  const empty = await openQuickMenu();
  expect(within(empty).getByRole("button", { name: FOLDER_NAME })).toBeDisabled();
  fireEvent.keyDown(window, { key: "Escape" });
  await selectRow();
  await selectRow(SECOND_ROLE);
  const quick = await openQuickMenu(THIRD_ROLE);
  fireEvent.click(within(quick).getByRole("button", { name: FOLDER_NAME }));
  expect(calls).toHaveBeenCalledWith("POST /api/jobs/batch-folder", {
    job_ids: [1, 2],
    folder_id: FOLDER_ID,
  });
  await waitFor(() => expect(folderPill()).toHaveTextContent("(2)"));
  expect(screen.queryByRole("group", { name: t("jobFolders.quickMove") })).toBeNull();
});

it("highlights a valid folder during drag and ignores both All and the source folder", async () => {
  openPage();
  const source = await row();
  const events = dragData();
  expect(source).toHaveAttribute("draggable", "true");
  fireEvent.dragStart(source, events);
  expect(events.dataTransfer.setData).toHaveBeenCalledWith(JOB_FOLDER_DRAG_TYPE, "[1]");
  const bar = screen.getByRole("group", { name: t("jobFolders.label") });
  const all = within(bar).getByRole("button", { name: new RegExp(`^${t("jobFolders.all")}`) });
  const uncategorized = uncategorizedPill();
  expect(fireEvent.dragOver(all, events)).toBe(true);
  fireEvent.drop(all, events);
  expect(fireEvent.dragOver(uncategorized, events)).toBe(true);
  expect(uncategorized).not.toHaveClass("job-folder-drop-target");
  expect(calls).not.toHaveBeenCalledWith("PUT /api/jobs/1", expect.anything());
  const destination = folderPill();
  expect(fireEvent.dragEnter(destination, events)).toBe(false);
  expect(destination).toHaveClass("job-folder-drop-target");
  expect(events.dataTransfer.getData).not.toHaveBeenCalled();
  fireEvent.dragLeave(destination, events);
  expect(destination).not.toHaveClass("job-folder-drop-target");
  fireEvent.dragOver(destination, events);
  expect(destination).toHaveClass("job-folder-drop-target");
  fireEvent.drop(destination, events);
  expect(destination).not.toHaveClass("job-folder-drop-target");
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: FOLDER_ID });
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
});

it("drags one unchecked row or all checked rows in selection mode", async () => {
  jobs = [ROLE, SECOND_ROLE, THIRD_ROLE].map((job) => withFolder(job, FOLDER_ID));
  openPage();
  await enterSelection();
  await selectRow();
  await selectRow(SECOND_ROLE);
  const uncategorized = uncategorizedPill();
  const dragToUncategorized = (source: HTMLElement) => {
    const events = dragData();
    fireEvent.dragStart(source, events);
    fireEvent.dragOver(uncategorized, events);
    expect(uncategorized).toHaveClass("job-folder-drop-target");
    fireEvent.drop(uncategorized, events);
    expect(uncategorized).not.toHaveClass("job-folder-drop-target");
  };
  dragToUncategorized(await row(THIRD_ROLE));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/3", { folder_id: null });
  await waitFor(() => expect(uncategorized).toBeEnabled());
  dragToUncategorized(await row());
  expect(calls).toHaveBeenCalledWith("POST /api/jobs/batch-folder", {
    job_ids: [1, 2],
    folder_id: null,
  });
  await waitFor(() => expect(uncategorized).toHaveTextContent("(3)"));
});

it("changes the folder from the detail capsule and keeps the last job open in All", async () => {
  openPage();
  fireEvent.click(within(await row()).getByRole("button", { name: t("jobTable.action.detail") }));
  const drawer = await screen.findByRole("dialog");
  const quick = within(drawer).getByRole("group", { name: t("jobFolders.quickMove") });
  fireEvent.click(within(quick).getByRole("button", { name: FOLDER_NAME }));
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: FOLDER_ID });
  expect(screen.getByRole("dialog")).toBe(drawer);
  expect(within(quick).getByRole("button", { name: FOLDER_NAME })).toBeDisabled();
  expect(await screen.findByText(t("jobsPage.triage.lastItem"))).toBeInTheDocument();
});

it("assigns the folder when saving a candidate through the new job form", async () => {
  openPage();
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(t("jobsPage.filter.candidates")) }),
  );
  fireEvent.click(await screen.findByRole("button", { name: t("jobs.candidate.action.import") }));
  await chooseFolder("jobFolders.field", FOLDER_NAME);
  saveJob();
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "POST /api/jobs",
      expect.objectContaining({ title: CANDIDATE.title, folder_id: FOLDER_ID }),
    ),
  );
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
});

it("allows editing a job to clear an existing folder", async () => {
  jobs = [withFolder(ROLE, FOLDER_ID)];
  openPage();
  fireEvent.click(within(await row()).getByRole("button", { name: t("common.rowActions.more") }));
  fireEvent.click(await screen.findByRole("menuitem", { name: t("jobTable.action.edit") }));
  const combo = await screen.findByRole("combobox", { name: t("jobFolders.field") });
  expect(combo.closest(".ant-select")).toHaveTextContent(FOLDER_NAME);
  await chooseFolder("jobFolders.field", t("jobFolders.uncategorized"));
  saveJob();
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith(
      "PUT /api/jobs/1",
      expect.objectContaining({ folder_id: null }),
    ),
  );
  await waitFor(() => expect(folderPill()).toHaveTextContent("(0)"));
});

it("assigns the selected target folder when importing a checked candidate batch", async () => {
  openPage();
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(t("jobsPage.filter.candidates")) }),
  );
  const card = await screen.findByText(CANDIDATE.title);
  fireEvent.contextMenu(card);
  fireEvent.click(
    await screen.findByRole("menuitem", { name: new RegExp(t("common.action.batchSelect")) }),
  );
  fireEvent.click(
    await screen.findByRole("checkbox", { name: t("jobs.candidate.batchToolbar.selectPage") }),
  );
  await chooseFolder("jobFolders.target", FOLDER_NAME);
  fireEvent.click(screen.getByRole("button", { name: t("jobFolders.importSelected") }));
  await waitFor(() =>
    expect(calls).toHaveBeenCalledWith("POST /api/candidate-jobs/import", {
      candidate_ids: [42],
      folder_id: FOLDER_ID,
    }),
  );
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
});
