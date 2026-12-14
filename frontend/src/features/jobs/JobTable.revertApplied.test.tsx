// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { revertAppliedJob } from "../../api/jobs";
import { t } from "../../i18n";
import { makeJob, renderJobTable } from "../../test/jobTableHarness";
import { JOB_STATUS_APPLIED, JOB_STATUS_OPEN } from "../../types";

vi.mock("../../api/jobs", async (original) => ({
  ...(await original<typeof import("../../api/jobs")>()),
  revertAppliedJob: vi.fn(),
}));

afterEach(cleanup);

it("corrects an applied job from its row menu without requeueing", async () => {
  const onAppliedReverted = vi.fn();
  const result = {
    job_id: 1,
    status: JOB_STATUS_OPEN,
    updated_at: "2026-12-14T08:00:00",
    requeued: false,
    corrected: true,
    corrected_apply_record: true,
    trashed_tracks: 1,
  };
  vi.mocked(revertAppliedJob).mockResolvedValueOnce(result);
  renderJobTable([makeJob({ status: JOB_STATUS_APPLIED })], { onAppliedReverted });

  const menuTrigger = screen.getByRole("button", { name: t("common.rowActions.more") });
  fireEvent.click(menuTrigger);
  expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(await screen.findByRole("menuitem", { name: t("jobTable.revert.action") }));
  const option = await screen.findByRole("button", { name: t("jobTable.revert.only") });
  expect(menuTrigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(option);

  await waitFor(() => expect(onAppliedReverted).toHaveBeenCalledWith(result));
  expect(revertAppliedJob).toHaveBeenCalledWith(1, { requeue: false });
  expect(await screen.findByText(t("jobTable.revert.done"))).toBeInTheDocument();
});

it("omits the correction entry for open jobs", async () => {
  renderJobTable([makeJob({ status: "active" })], { onAppliedReverted: vi.fn() });
  fireEvent.click(screen.getByRole("button", { name: t("common.rowActions.more") }));
  expect(await screen.findByRole("menu")).toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: t("jobTable.revert.action") })).toBeNull();
});
