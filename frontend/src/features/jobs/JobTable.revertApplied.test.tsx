// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { markAppliedJob, revertAppliedJob } from "../../api/jobs";
import { t } from "../../i18n";
import { makeJob, renderJobTable } from "../../test/jobTableHarness";
import { JOB_STATUS_APPLIED, JOB_STATUS_OPEN } from "../../types";

vi.mock("../../api/jobs", async (original) => ({
  ...(await original<typeof import("../../api/jobs")>()),
  markAppliedJob: vi.fn(),
  revertAppliedJob: vi.fn(),
}));

afterEach(cleanup);

it("corrects an applied job from its row menu without requeueing", async () => {
  const onAppliedChanged = vi.fn();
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
  renderJobTable([makeJob({ status: JOB_STATUS_APPLIED })], { onAppliedChanged });

  const menuTrigger = screen.getByRole("button", { name: t("common.rowActions.more") });
  fireEvent.click(menuTrigger);
  expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(await screen.findByRole("menuitem", { name: t("jobTable.revert.action") }));
  const option = await screen.findByRole("button", { name: t("jobTable.revert.only") });
  expect(menuTrigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(option);

  await waitFor(() => expect(onAppliedChanged).toHaveBeenCalledWith(result));
  expect(revertAppliedJob).toHaveBeenCalledWith(1, { requeue: false });
  expect(await screen.findByText(t("jobTable.revert.done"))).toBeInTheDocument();
});

it("omits the correction entry for open jobs", async () => {
  renderJobTable([makeJob({ status: "active" })], { onAppliedChanged: vi.fn() });
  fireEvent.click(screen.getByRole("button", { name: t("common.rowActions.more") }));
  expect(await screen.findByRole("menu")).toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: t("jobTable.revert.action") })).toBeNull();
});

it("marks an open job from its row menu and returns the updated status", async () => {
  const onAppliedChanged = vi.fn();
  const result = {
    job_id: 1,
    status: JOB_STATUS_APPLIED,
    updated_at: "2026-12-14T08:00:00",
    marked: true,
    updated_queue: false,
    updated_apply_record: false,
    track_id: 7,
    created_track: true,
  };
  vi.mocked(markAppliedJob).mockResolvedValueOnce(result);
  renderJobTable([makeJob({ status: JOB_STATUS_OPEN })], { onAppliedChanged });

  fireEvent.click(screen.getByRole("button", { name: t("common.rowActions.more") }));
  fireEvent.click(await screen.findByRole("menuitem", { name: t("jobTable.markApplied.action") }));

  await waitFor(() => expect(onAppliedChanged).toHaveBeenCalledWith(result));
  expect(markAppliedJob).toHaveBeenCalledWith(1);
  expect(await screen.findByText(t("jobTable.markApplied.done"))).toBeInTheDocument();
});
