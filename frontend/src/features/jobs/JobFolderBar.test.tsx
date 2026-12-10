// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { JobFolder, JobFolders } from "../../api/jobFolders";
import { t, type MessageKey } from "../../i18n";
import JobFolderBar from "./JobFolderBar";

const api = vi.hoisted(() => ({
  createJobFolder: vi.fn(),
  renameJobFolder: vi.fn(),
  reorderJobFolders: vi.fn(),
  deleteJobFolder: vi.fn(),
}));
vi.mock("../../api/jobFolders", () => api);

const folder = (id: number, name: string, job_count: number): JobFolder => ({
  id,
  name,
  sort_order: id,
  job_count,
  created_at: "",
  updated_at: "",
});
const research = folder(1, "Research", 3);
const leads = folder(2, "Leads", 2);
const stats = { all_count: 9, uncategorized_count: 4, items: [research, leads] };

function Bar() {
  const [data, setData] = useState<JobFolders>(stats);
  const [selected, setSelected] = useState<number>();
  return (
    <App>
      <JobFolderBar
        data={data}
        loading={false}
        error=""
        selected={selected}
        onSelect={setSelected}
        onChanged={setData}
        onRetry={vi.fn()}
      />
    </App>
  );
}

function button(key: MessageKey) {
  return screen.getByRole("button", { name: new RegExp(t(key)) });
}

async function manage(name: string, action: MessageKey) {
  fireEvent.click(screen.getByRole("button", { name: t("jobFolders.manage", { name }) }));
  const item = await waitFor(() => {
    const option = screen
      .getAllByRole("menuitem", { name: t(action) })
      .find((node) => !node.closest(".ant-dropdown")?.className.includes("-leave"));
    expect(option).toBeDefined();
    return option!;
  });
  fireEvent.click(item);
}

beforeEach(() => vi.resetAllMocks());

it("shows independent counts and marks the selected filter", () => {
  render(<Bar />);
  expect(button("jobFolders.all")).toHaveTextContent("(9)");
  expect(button("jobFolders.uncategorized")).toHaveTextContent("(4)");
  const custom = screen.getByRole("button", { name: /Research.*\(3\)/ });
  const all = button("jobFolders.all");
  expect(all).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(custom);
  expect(custom).toHaveAttribute("aria-pressed", "true");
  expect(all).toHaveAttribute("aria-pressed", "false");
});

it("creates trimmed names and renames a selected folder", async () => {
  const newFolder = folder(3, "Next", 0);
  api.createJobFolder.mockResolvedValue({ ...stats, items: [...stats.items, newFolder] });
  api.renameJobFolder.mockResolvedValue({
    ...stats,
    items: [...stats.items, { ...newFolder, name: "Renamed" }],
  });
  render(<Bar />);
  fireEvent.click(button("jobFolders.create"));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: t("jobFolders.create") }));
  expect(await within(dialog).findByText(t("jobFolders.nameRequired"))).toBeInTheDocument();
  expect(api.createJobFolder).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText(t("jobFolders.name")), {
    target: { value: " Next " },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: t("jobFolders.create") }));
  expect(await screen.findByRole("button", { name: /Next.*\(0\)/ })).toBeInTheDocument();
  expect(api.createJobFolder).toHaveBeenCalledWith("Next");
  await manage("Next", "jobFolders.rename");
  const name = await screen.findByLabelText(t("jobFolders.name"));
  expect(name).toHaveValue("Next");
  fireEvent.change(name, { target: { value: " Renamed " } });
  fireEvent.click(button("jobFolders.saveName"));
  expect(await screen.findByRole("button", { name: /Renamed.*\(0\)/ })).toBeInTheDocument();
  expect(api.renameJobFolder).toHaveBeenCalledWith(3, "Renamed");
});

it("reorders folders and explains where jobs go before deleting a folder", async () => {
  api.reorderJobFolders.mockResolvedValue({ ...stats, items: [leads, research] });
  api.deleteJobFolder.mockResolvedValue({ ...stats, uncategorized_count: 6, items: [research] });
  render(<Bar />);
  await manage("Research", "jobFolders.moveRight");
  const group = screen.getByRole("group", { name: t("jobFolders.label") });
  await waitFor(() =>
    expect(group.textContent?.indexOf("Leads")).toBeLessThan(
      group.textContent!.indexOf("Research"),
    ),
  );
  expect(api.reorderJobFolders).toHaveBeenCalledWith([2, 1]);
  await manage("Leads", "jobFolders.delete");
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(t("jobFolders.deleteTitle", { name: "Leads" }));
  expect(within(dialog).getByText(t("jobFolders.deleteBody"))).toBeInTheDocument();
  expect(api.deleteJobFolder).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: t("jobFolders.delete") }));
  await waitFor(() => expect(button("jobFolders.uncategorized")).toHaveTextContent("(6)"));
  expect(button("jobFolders.all")).toHaveTextContent("(9)");
  expect(api.deleteJobFolder).toHaveBeenCalledWith(2);
});
