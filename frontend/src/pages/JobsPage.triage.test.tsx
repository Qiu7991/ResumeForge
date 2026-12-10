// SPDX-License-Identifier: Apache-2.0
import { App, ConfigProvider, Modal, Popconfirm } from "antd";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JOB_FOLDER_DRAG_TYPE } from "../features/jobs/jobFolderDrag";
import { t } from "../i18n";
import type { Job } from "../types";
import { saveActiveDatasetId } from "../utils/datasetScope";
import JobsPage from "./JobsPage";

const DESTINATION = { id: 7, name: "Research", sort_order: 1 };
const AUTO_ADVANCE_KEY = "resumeforge:jobs:auto-advance";
const REVIEWED_KEY = "resumeforge:jobs:reviewed:main";

function job(id: number): Job {
  return {
    id,
    title: `Example role ${id}`,
    company: "Example Studio",
    description: `Example description ${id}`,
    requirements: "",
    additional_info: "",
    location: "",
    salary: "",
    job_type: "",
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
}

let jobs: Job[];
let delayedDetail: { id: number; response: Promise<Response> } | undefined;
let delayedFiling: Promise<void> | undefined;
const requests = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  jobs = [job(1), job(2), job(3)];
  delayedDetail = undefined;
  delayedFiling = undefined;
  requests.mockClear();
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(input, "http://test.local");
    const method = init?.method ?? "GET";
    requests(method, pathname);
    if (pathname === "/api/job-folders") {
      const filed = jobs.filter(({ folder_id }) => folder_id === DESTINATION.id).length;
      return Response.json({
        all_count: jobs.length,
        uncategorized_count: jobs.length - filed,
        items: [{ ...DESTINATION, job_count: filed }],
      });
    }
    if (pathname === "/api/jobs") {
      const folder = searchParams.get("folder_id");
      const items = jobs.filter(
        ({ folder_id }) => folder === null || Number(folder) === (folder_id ?? 0),
      );
      return Response.json({
        items: items.map((item) => ({ ...item, has_description: true })),
        total: items.length,
      });
    }
    if (pathname.endsWith("/position")) return Response.json(null);
    const match = /^\/api\/jobs\/(\d+)$/.exec(pathname);
    if (match) {
      const id = Number(match[1]);
      if (method === "DELETE") {
        jobs = jobs.filter((item) => item.id !== id);
        return new Response(null, { status: 204 });
      }
      if (method === "PUT") {
        await delayedFiling;
        const { folder_id } = JSON.parse(String(init?.body));
        jobs = jobs.map((item) =>
          item.id === id
            ? { ...item, folder_id, folder_name: folder_id ? DESTINATION.name : null }
            : item,
        );
      }
      if (method === "GET" && delayedDetail?.id === id) return delayedDetail.response;
      const result = jobs.find((item) => item.id === id) ?? job(id);
      return Response.json(result);
    }
    return Response.json({ items: [], total: 0 });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function mount(query = "", overlay?: "modal" | "confirmation") {
  return render(
    <MemoryRouter initialEntries={[`/jobs${query}`]}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <JobsPage />
          {overlay === "modal" && <Modal open title="Example modal" />}
          {overlay === "confirmation" && (
            <Popconfirm open title="Example confirmation">
              <button>Confirm example</button>
            </Popconfirm>
          )}
          <input aria-label="Example input" />
          <div role="textbox" contentEditable tabIndex={0} />
        </App>
      </ConfigProvider>
    </MemoryRouter>,
  );
}

async function row(id: number) {
  return (await screen.findByRole("button", { name: job(id).title })).closest("tr")!;
}

function activeDrawer() {
  return within(screen.getByRole("dialog"));
}

async function open(id: number) {
  fireEvent.click(within(await row(id)).getByRole("button", { name: t("jobTable.action.detail") }));
  return shown(id);
}

async function shown(id: number) {
  return screen.findByText(job(id).description);
}

function key(key: string, options?: KeyboardEventInit) {
  fireEvent.keyDown(window, { key, ...options });
}

function close() {
  fireEvent.click(activeDrawer().getByRole("button", { name: "Close" }));
}

function fileIn(group: HTMLElement) {
  fireEvent.click(within(group).getByRole("button", { name: DESTINATION.name }));
}

function fileFromDrawer() {
  fileIn(activeDrawer().getByRole("group", { name: t("jobFolders.quickMove") }));
}

it("keeps the drawer open while changing jobs and supports both navigation buttons and all four keys", async () => {
  mount();
  const original = (await open(1)).closest('[role="dialog"]');
  const previous = () =>
    activeDrawer().getByRole("button", { name: t("jobsPage.triage.previous") });
  const next = () => activeDrawer().getByRole("button", { name: t("jobsPage.triage.next") });
  expect(previous()).toBeDisabled();
  expect(activeDrawer().getByText("1 / 3")).toBeInTheDocument();

  let resolveDetail!: (value: Response) => void;
  delayedDetail = {
    id: 2,
    response: new Promise((resolve) => {
      resolveDetail = resolve;
    }),
  };
  fireEvent.click(next());
  await waitFor(() => expect(requests).toHaveBeenCalledWith("GET", "/api/jobs/2"));
  expect(screen.getByRole("dialog")).toBe(original);
  expect(screen.queryByText(job(1).description)).toBeNull();
  await act(async () => resolveDetail(Response.json(job(2))));
  delayedDetail = undefined;
  await shown(2);
  expect(activeDrawer().getByText("2 / 3")).toBeInTheDocument();
  fireEvent.click(previous());
  await shown(1);

  key("ArrowDown");
  await shown(2);
  key("j");
  await shown(3);
  expect(next()).toBeDisabled();
  key("ArrowUp");
  await shown(2);
  key("k");
  await shown(1);
  expect(window.localStorage.getItem(REVIEWED_KEY)).toBe("[3,2,1]");
});

it("ignores modifiers, prevented events, focused inputs and editable descendants", async () => {
  mount();
  await open(1);
  requests.mockClear();
  key("j", { ctrlKey: true });
  key("ArrowDown", { altKey: true });
  key("j", { metaKey: true });
  const input = screen.getByRole("textbox", { name: "Example input" });
  input.focus();
  key("ArrowDown");
  input.blur();
  const editor = document.querySelector('[contenteditable="true"]')!;
  const child = editor.appendChild(document.createElement("span"));
  fireEvent.keyDown(child, { key: "j" });
  const prevent = (event: KeyboardEvent) => event.preventDefault();
  window.addEventListener("keydown", prevent, { capture: true, once: true });
  key("j");
  expect(requests).not.toHaveBeenCalledWith("GET", "/api/jobs/2");
  key("j");
  await shown(2);
});

it.each(["modal", "confirmation"] as const)(
  "ignores drawer navigation when a %s is visible",
  async (overlay) => {
    mount("", overlay);
    await open(1);
    requests.mockClear();
    key("j");
    expect(requests).not.toHaveBeenCalledWith("GET", "/api/jobs/2");
    expect(screen.getByText(job(1).description)).toBeInTheDocument();
  },
);

it("omits the position and disables adjacent navigation for a job outside the page", async () => {
  mount("?job_id=98");
  await shown(98);
  expect(activeDrawer().queryByText(/\d+ \/ \d+/)).toBeNull();
  expect(
    activeDrawer().getByRole("button", { name: t("jobsPage.triage.previous") }),
  ).toBeDisabled();
  expect(activeDrawer().getByRole("button", { name: t("jobsPage.triage.next") })).toBeDisabled();
});

it("advances after filing and closes at the last job that leaves the folder", async () => {
  mount("?folder=uncategorized");
  const second = await row(2);
  const first = await row(1);
  const scroll = vi.fn();
  second.scrollIntoView = scroll;
  await open(2);
  expect(
    activeDrawer().getByRole("checkbox", { name: t("jobsPage.triage.autoAdvance") }),
  ).toBeChecked();
  const quick = activeDrawer().getByRole("group", { name: t("jobFolders.quickMove") });
  expect(within(quick).getByRole("button", { name: t("jobFolders.uncategorized") })).toBeDisabled();
  fileFromDrawer();
  await shown(3);
  expect(second).not.toBeInTheDocument();
  expect(await row(3)).toHaveClass("job-row-anchor");
  expect(within(await row(3)).getByText(t("jobsPage.triage.reviewed"))).toBeInTheDocument();
  expect(scroll).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(activeDrawer().getByRole("button", { name: DESTINATION.name })).toBeEnabled(),
  );
  fileFromDrawer();
  await screen.findByText(t("jobsPage.triage.pageDone"));
  await waitFor(() => expect(document.querySelector(".ant-drawer-open")).toBeNull());
  expect(
    requests.mock.calls.filter(([method, path]) => method === "GET" && path === "/api/jobs/3"),
  ).toHaveLength(1);
  expect(await row(1)).toBe(first);
  expect(first).toHaveClass("job-row-anchor");
});

it("retains the open detail after filing with auto-advance off and restores the preference", async () => {
  const view = mount("?folder=uncategorized");
  await open(1);
  fireEvent.click(activeDrawer().getByRole("checkbox", { name: t("jobsPage.triage.autoAdvance") }));
  expect(window.localStorage.getItem(AUTO_ADVANCE_KEY)).toBe("false");
  fileFromDrawer();
  await waitFor(() => expect(screen.queryByRole("button", { name: job(1).title })).toBeNull());
  expect(activeDrawer().getByText(job(1).description)).toBeInTheDocument();
  expect(activeDrawer().getByRole("button", { name: DESTINATION.name })).toBeDisabled();
  expect(await row(2)).toHaveClass("job-row-anchor");
  expect(requests).not.toHaveBeenCalledWith("GET", "/api/jobs/2");
  view.unmount();
  mount();
  await open(2);
  expect(
    activeDrawer().getByRole("checkbox", { name: t("jobsPage.triage.autoAdvance") }),
  ).not.toBeChecked();
});

it("keeps the anchor on close and moves it to the original next DOM row after quick filing", async () => {
  mount("?folder=uncategorized");
  const first = await row(1);
  const next = await row(2);
  first.scrollIntoView = vi.fn();
  next.scrollIntoView = vi.fn();
  await open(1);
  close();
  expect(await row(1)).toBe(first);
  expect(first).toHaveClass("job-row-anchor");
  expect(first.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  fireEvent.contextMenu(first);
  fileIn(await screen.findByRole("group", { name: t("jobFolders.quickMove") }));
  await waitFor(() => expect(first).not.toBeInTheDocument());
  expect(await row(2)).toBe(next);
  expect(next).toHaveClass("job-row-anchor");
  expect(next.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(within(next).queryByText(t("jobsPage.triage.reviewed"))).toBeNull();
});

it("keeps row identity and advances the anchor after single deletion", async () => {
  mount();
  const first = await row(1);
  const second = await row(2);
  await open(1);
  close();
  fireEvent.contextMenu(first);
  fireEvent.click(await screen.findByRole("menuitem", { name: t("common.action.delete") }));
  await waitFor(() => expect(first).not.toBeInTheDocument());
  expect(await row(2)).toBe(second);
  expect(second).toHaveClass("job-row-anchor");
});

it("moves the anchor to the original next row after dropping one job in a different folder", async () => {
  mount("?folder=uncategorized");
  const source = await row(2);
  const next = await row(3);
  const transfer = {
    types: [JOB_FOLDER_DRAG_TYPE],
    setData: vi.fn(),
    getData: () => "[2]",
  };
  const target = screen.getByRole("button", { name: /^Research/ });
  fireEvent.dragStart(source, { dataTransfer: transfer });
  fireEvent.drop(target, { dataTransfer: transfer });
  await waitFor(() => expect(source).not.toBeInTheDocument());
  expect(await row(3)).toBe(next);
  expect(next).toHaveClass("job-row-anchor");
});

it("does not jump back when a folder write resolves after navigating to another job", async () => {
  let finishFiling!: () => void;
  delayedFiling = new Promise((resolve) => {
    finishFiling = resolve;
  });
  mount("?folder=uncategorized");
  const first = await row(1);
  await open(1);
  fileFromDrawer();
  key("j");
  await shown(2);
  key("j");
  await shown(3);
  await act(async () => finishFiling());
  await waitFor(() => expect(first).not.toBeInTheDocument());
  expect(activeDrawer().getByText(job(3).description)).toBeInTheDocument();
  expect(await row(3)).toHaveClass("job-row-anchor");
});

it("restores viewed marks on remount, isolates datasets and clears the current set immediately", async () => {
  const initial = mount();
  await open(1);
  expect(within(await row(1)).getByText(t("jobsPage.triage.reviewed"))).toBeInTheDocument();
  initial.unmount();

  saveActiveDatasetId("example-second-dataset");
  const alternate = mount();
  expect(within(await row(1)).queryByText(t("jobsPage.triage.reviewed"))).toBeNull();
  await open(2);
  alternate.unmount();

  saveActiveDatasetId("main");
  mount();
  const first = await row(1);
  expect(within(first).getByText(t("jobsPage.triage.reviewed"))).toBeInTheDocument();
  expect(screen.getByText(t("jobsPage.triage.reviewedCount", { count: 1 }))).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: t("jobsPage.triage.clearReviewed") }));
  expect(within(first).queryByText(t("jobsPage.triage.reviewed"))).toBeNull();
  expect(screen.queryByRole("button", { name: t("jobsPage.triage.clearReviewed") })).toBeNull();
  expect(screen.getByText(t("jobsPage.triage.cleared"))).toBeInTheDocument();
  expect(window.localStorage.getItem(REVIEWED_KEY)).toBe("[]");
  expect(window.localStorage.getItem("resumeforge:jobs:reviewed:example-second-dataset")).toBe(
    "[2]",
  );
});
