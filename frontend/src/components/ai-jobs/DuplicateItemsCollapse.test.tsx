// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { t } from "../../i18n";
import { SAVED_DUPLICATE } from "../../test/collectDuplicatesFixture";
import { formatServerTime } from "../../utils/serverTime";
import DuplicateItemsCollapse from "./DuplicateItemsCollapse";

afterEach(cleanup);

it("renders nothing for zero duplicates or a legacy batch without details", () => {
  const { container, rerender } = render(<DuplicateItemsCollapse />);
  expect(container).toBeEmptyDOMElement();
  rerender(<DuplicateItemsCollapse duplicate_items={[]} duplicate_items_total={0} />);
  expect(container).toBeEmptyDOMElement();
});

it("starts collapsed and shows destinations, first saved dates, and safe source links", async () => {
  render(
    <DuplicateItemsCollapse
      duplicate_items={[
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
      ]}
    />,
  );
  const toggle = screen.getByRole("button", { name: t("aiJobs.duplicates.title", { count: 4 }) });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(toggle);

  const row = within(screen.getByRole("row", { name: /Research engineer/ }));
  await waitFor(() => expect(row.getByText("Example City · 10-15K")).toBeVisible());
  expect(row.getByText("Example employer")).toBeVisible();
  expect(row.getByText(t("aiJobs.duplicates.existingJob"))).toBeVisible();
  expect(row.getByText(t("aiJobs.duplicates.jobId", { id: 23 }))).toBeVisible();
  expect(
    row.getByText(formatServerTime(SAVED_DUPLICATE.existing_created_at, { dateOnly: true })),
  ).toBeVisible();
  const source = screen.getByRole("link", { name: t("aiJobs.duplicates.openSource") });
  expect(source).toHaveAttribute("href", SAVED_DUPLICATE.source_url);
  expect(source).toHaveAttribute("target", "_blank");
  expect(source).toHaveAttribute("rel", "noopener noreferrer");
  for (const reason of ["existingCandidate", "trashedJob", "inRun"] as const) {
    expect(screen.getByText(t(`aiJobs.duplicates.${reason}`))).toBeVisible();
  }
});

it("uses the full count in the heading and shows the truncated count after expanding", async () => {
  const items = Array.from({ length: 200 }, (_, index) => ({
    ...SAVED_DUPLICATE,
    title: `Research engineer ${index + 1}`,
  }));
  render(<DuplicateItemsCollapse duplicate_items={items} duplicate_items_total={205} />);
  fireEvent.click(
    screen.getByRole("button", { name: t("aiJobs.duplicates.title", { count: 205 }) }),
  );
  await waitFor(() =>
    expect(screen.getByText(t("aiJobs.duplicates.truncated", { count: 200 }))).toBeVisible(),
  );
  expect(screen.getByText("Research engineer 200")).toBeVisible();
});
