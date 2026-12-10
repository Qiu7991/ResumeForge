// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
    if (pathname === "/api/jobs/1" && method === "PUT") {
      jobs = jobs.map((job) => (job.id === 1 ? withFolder(job, payload.folder_id) : job));
      return json(jobs[0]);
    }
    if (pathname === "/api/jobs/1") return json(jobs[0]);
    if (pathname === "/api/jobs/batch-folder") {
      jobs = jobs.map((job) =>
        payload.job_ids.includes(job.id) ? withFolder(job, payload.folder_id) : job,
      );
      return json({ updated: 1 });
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
      <App>
        <JobsPage />
        <LocationProbe />
      </App>
    </MemoryRouter>,
  );
}

async function row() {
  await screen.findByRole("button", { name: ROLE.title });
  return screen.getAllByRole("row").find((element) => element.dataset.rowKey === "1")!;
}

async function selectRow() {
  fireEvent.contextMenu(await row());
  fireEvent.click(
    await screen.findByRole("menuitem", { name: new RegExp(t("common.action.batchSelect")) }),
  );
  fireEvent.click(within(await row()).getByRole("checkbox"));
}

function folderPill() {
  return screen.getByRole("button", { name: /^Research.*\(/ });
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

async function chooseRowDestination(name: string, rightClick: boolean) {
  const element = await row();
  if (rightClick) fireEvent.contextMenu(element);
  else fireEvent.click(within(element).getByRole("button", { name: t("common.rowActions.more") }));
  const label = await screen.findByText((text, node) => {
    const popup = node?.closest(".ant-dropdown");
    return (
      text === t("jobFolders.move") &&
      !!popup &&
      popup.classList.contains("rf-jobs-row-menu") === rightClick
    );
  });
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
  fireEvent.click(screen.getByRole("button", { name: new RegExp(t("jobFolders.uncategorized")) }));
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

it("moves from both row menus and retains the keyed table row", async () => {
  openPage();
  const before = await row();
  await chooseRowDestination(FOLDER_NAME, false);
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: FOLDER_ID });
  expect(await row()).toBe(before);
  await chooseRowDestination(t("jobFolders.uncategorized"), true);
  await waitFor(() => expect(folderPill()).toHaveTextContent("(0)"));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: null });
  expect(await row()).toBe(before);
});

it("moves a batch through the dedicated endpoint and clears selection", async () => {
  openPage();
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

it("keeps detail open and changes the folder immediately", async () => {
  openPage();
  fireEvent.click(within(await row()).getByRole("button", { name: t("jobTable.action.detail") }));
  await chooseFolder("jobFolders.field", FOLDER_NAME);
  await waitFor(() => expect(folderPill()).toHaveTextContent("(1)"));
  expect(calls).toHaveBeenCalledWith("PUT /api/jobs/1", { folder_id: FOLDER_ID });
  expect(screen.getByRole("dialog")).toHaveTextContent(FOLDER_NAME);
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
