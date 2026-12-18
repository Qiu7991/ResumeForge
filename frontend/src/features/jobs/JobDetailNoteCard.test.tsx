// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { JobList } from "../../types";
import JobDetailNoteCard from "./JobDetailNoteCard";
import JobTitleCell from "./JobTitleCell";

const api = vi.hoisted(() => ({ updateJob: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("../../api/jobs", () => api);
vi.mock("../../hooks/useToast", () => ({ useToast: () => api }));
const patchJob = vi.fn();
const card = (id = 1, note = "old") => (
  <JobDetailNoteCard job={{ id, note, note_images: [] }} patchJob={patchJob} />
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function edit(note: string) {
  fireEvent.click(screen.getByRole("button"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: note } });
  return input;
}
it.each(["blur", "ctrlKey", "metaKey", "button"])("saves only note on %s", async (mode) => {
  api.updateJob.mockResolvedValue({});
  render(card(1, ""));
  expect(screen.getByText(t("jobDetail.note.add"))).toBeVisible();
  const input = edit("new");
  expect(input).toHaveFocus();
  if (mode === "blur") fireEvent.blur(input);
  else if (mode === "button") fireEvent.click(screen.getByText(t("jobDetail.note.save")));
  else fireEvent.keyDown(input, { key: "Enter", [mode]: true });
  await waitFor(() => expect(patchJob).toHaveBeenCalledWith(1, { note: "new" }));
  expect(api.updateJob.mock.calls).toEqual([[1, { note: "new" }]]);
});
it("cancels, stops Escape and ignores unchanged text", () => {
  const parent = vi.fn();
  render(<div onKeyDown={parent}>{card()}</div>);
  fireEvent.keyDown(edit("draft"), { key: "Escape" });
  expect(parent).not.toHaveBeenCalled();
  expect(screen.getByText("old")).toBeVisible();
  edit("draft");
  const cancel = screen.getByRole("button", {
    name: (name) => name.replace(/ /g, "") === t("common.action.cancel"),
  });
  expect(fireEvent.mouseDown(cancel)).toBe(false);
  fireEvent.click(cancel);
  fireEvent.blur(edit("old"));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(api.updateJob).not.toHaveBeenCalled();
});
it("retains an empty draft after failure and retries", async () => {
  api.updateJob.mockRejectedValueOnce(new Error()).mockResolvedValue({});
  render(card());
  fireEvent.blur(edit(""));
  await waitFor(() => expect(api.error).toHaveBeenCalled());
  expect(screen.getByRole("textbox")).toHaveValue("");
  await waitFor(() => expect(screen.getByRole("textbox")).not.toHaveAttribute("readonly"));
  fireEvent.click(screen.getByText(t("jobDetail.note.save")));
  await waitFor(() => expect(patchJob).toHaveBeenCalledWith(1, { note: "" }));
});
it("flushes the old id once and isolates the next draft", async () => {
  let finish!: () => void;
  api.updateJob.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const view = render(card());
  edit("first");
  view.rerender(card(2, "second"));
  expect(screen.getByText("second")).toBeVisible();
  const next = edit("next draft");
  finish();
  await waitFor(() => expect(patchJob).toHaveBeenCalledWith(1, { note: "first" }));
  expect(next).toHaveValue("next draft");
  fireEvent.keyDown(next, { key: "Escape" });
  expect(api.updateJob.mock.calls).toEqual([[1, { note: "first" }]]);
});
it.each(["preview", " "])("JobTitleCell previews images with note %s", async (note) => {
  const job = {
    id: 1,
    title: "Job",
    keywords: [],
    note,
    note_images: ["image"],
  } as unknown as JobList;
  render(<JobTitleCell job={job} disabled={false} onOpenDetail={vi.fn()} />);
  fireEvent.mouseEnter(screen.getByLabelText(t("jobDetail.section.note")));
  const tip = await screen.findByRole("tooltip");
  expect(tip).toHaveTextContent(t("jobDetail.note.images", { count: 1 }));
  if (note.trim()) expect(tip).toHaveTextContent(note);
  expect(screen.getAllByRole("tooltip")).toHaveLength(1);
});
