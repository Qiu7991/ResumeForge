// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { getBlocklist, saveBlocklist } from "../../api/jobHunt";
import { t } from "../../i18n";
import BlocklistCard from "./BlocklistCard";

vi.mock("../../api/jobHunt", () => ({ getBlocklist: vi.fn(), saveBlocklist: vi.fn() }));

const companiesLabel = () => t("aiJobs.native.blocklistCompanies");
const keywordsLabel = () => t("aiJobs.native.blocklistKeywords");
const saveButton = () => screen.getByRole("button", { name: t("aiJobs.native.blocklistSave") });

function paste(input: HTMLElement, value: string) {
  fireEvent.paste(input, { clipboardData: { getData: () => value } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getBlocklist).mockResolvedValue({ companies: [], keywords: [] });
  vi.mocked(saveBlocklist).mockImplementation(async (config) => config);
});
afterEach(cleanup);

it("adds a pasted batch in either field and splits Enter input without breaking names", async () => {
  render(<BlocklistCard />);
  const companies = screen.getByRole("textbox", { name: companiesLabel() });
  const keywords = screen.getByRole("textbox", { name: keywordsLabel() });
  await waitFor(() => expect(companies).toBeEnabled());

  paste(companies, " Acme Labs\u3001North Star,acme labs\r\nSouth Studio");
  const batch = [
    "\u77ed\u5267",
    "\u6f2b\u5267",
    "\u526a\u8f91",
    "\u7f8e\u5de5",
    "\u5546\u52a1",
    "\u9500\u552e",
    "\u5ba2\u670d",
    "\u4e3b\u64ad",
    "\u8bb2\u5e08",
  ];
  paste(keywords, [...batch, batch[0]].join("\u3001"));
  for (const word of batch) expect(screen.getByText(word)).toBeVisible();
  fireEvent.change(keywords, { target: { value: " AI Agent;QA\uff1bqa " } });
  fireEvent.keyDown(keywords, { key: "Enter", keyCode: 13 });
  expect(keywords).toHaveValue("");

  fireEvent.click(saveButton());
  expect(saveBlocklist).toHaveBeenCalledWith({
    companies: ["Acme Labs", "North Star", "South Studio"],
    keywords: [...batch, "AI Agent", "QA"],
  });
  await screen.findByText(t("aiJobs.native.blocklistSaved"));
});

it("shows old merged entries until split, then saves the split lists and both drafts", async () => {
  vi.mocked(getBlocklist).mockResolvedValue({
    companies: ["Acme Labs,South Studio", "acme labs"],
    keywords: ["Data Ops\u3001QA", "data ops"],
  });
  render(<BlocklistCard />);
  expect(await screen.findByText(t("aiJobs.native.blocklistMerged"))).toBeVisible();
  expect(screen.getByText("Data Ops\u3001QA")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.blocklistSplit") }));
  expect(screen.queryByText("Data Ops\u3001QA")).not.toBeInTheDocument();
  expect(screen.getByText(t("aiJobs.native.blocklistSplitPending"))).toBeVisible();
  expect(saveBlocklist).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole("textbox", { name: companiesLabel() }), {
    target: { value: "West Office" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: keywordsLabel() }), {
    target: { value: "qa,Research Lead" },
  });
  fireEvent.click(saveButton());
  expect(saveBlocklist).toHaveBeenCalledWith({
    companies: ["Acme Labs", "South Studio", "West Office"],
    keywords: ["Data Ops", "QA", "Research Lead"],
  });
  await screen.findByText(t("aiJobs.native.blocklistSaved"));
  expect(screen.queryByText(t("aiJobs.native.blocklistSplitPending"))).not.toBeInTheDocument();
});

it("keeps a committed draft when saving fails and retries it", async () => {
  vi.mocked(saveBlocklist).mockRejectedValueOnce(new Error("Save failed"));
  render(<BlocklistCard />);
  await waitFor(() => expect(saveButton()).toBeEnabled());
  fireEvent.change(screen.getByRole("textbox", { name: keywordsLabel() }), {
    target: { value: "AI Agent;QA" },
  });
  fireEvent.click(saveButton());
  expect(await screen.findByText("Save failed")).toBeVisible();
  expect(screen.getByText("AI Agent")).toBeVisible();
  fireEvent.click(saveButton());
  expect(saveBlocklist).toHaveBeenLastCalledWith({ companies: [], keywords: ["AI Agent", "QA"] });
  await screen.findByText(t("aiJobs.native.blocklistSaved"));
});

it("requires a successful load before saving, so a failed read cannot overwrite saved entries", async () => {
  vi.mocked(getBlocklist)
    .mockRejectedValueOnce(new Error("Load failed"))
    .mockResolvedValueOnce({ companies: ["Existing company"], keywords: [] });
  render(<BlocklistCard />);
  expect(await screen.findByText(t("aiJobs.native.blocklistLoadFailed"))).toBeVisible();
  expect(saveButton()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: t("aiJobs.native.blocklistRetry") }));
  expect(await screen.findByText("Existing company")).toBeVisible();
  expect(saveButton()).toBeEnabled();
  expect(saveBlocklist).not.toHaveBeenCalled();
});
