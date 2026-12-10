// SPDX-License-Identifier: Apache-2.0
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { saveActiveDatasetId } from "../../utils/datasetScope";
import { useReviewedJobs } from "./useReviewedJobs";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it("retains the 3000 most recent unique job IDs, including revisits", () => {
  const key = "resumeforge:jobs:reviewed:main";
  const history = Array.from({ length: 3000 }, (_, index) => index + 1);
  window.localStorage.setItem(key, JSON.stringify(["bad", 0, ...history]));
  const { result } = renderHook(useReviewedJobs);
  act(() => {
    result.current.markReviewed(1);
    result.current.markReviewed(3001);
  });
  expect(result.current.reviewedIds.size).toBe(3000);
  expect(result.current.reviewedIds.has(1)).toBe(true);
  expect(result.current.reviewedIds.has(2)).toBe(false);
  expect(JSON.parse(window.localStorage.getItem(key)!)).toEqual([...history.slice(2), 1, 3001]);
});

it("can view and clear jobs across remounts when localStorage writes throw", () => {
  saveActiveDatasetId("example-private-dataset");
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage unavailable", "SecurityError");
  });
  const first = renderHook(useReviewedJobs);
  act(() => first.result.current.markReviewed(8));
  first.unmount();

  const second = renderHook(useReviewedJobs);
  expect([...second.result.current.reviewedIds]).toEqual([8]);
  act(() => second.result.current.clearReviewed());
  expect(second.result.current.reviewedIds.size).toBe(0);
  write.mockRestore();
  act(() => second.result.current.markReviewed(9));
  expect(window.localStorage.getItem("resumeforge:jobs:reviewed:example-private-dataset")).toBe(
    "[9]",
  );
});

it("starts empty and remains usable when localStorage reads throw", () => {
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Storage unavailable", "SecurityError");
  });
  const { result } = renderHook(useReviewedJobs);
  expect(result.current.reviewedIds.size).toBe(0);
  act(() => result.current.markReviewed(4));
  expect(result.current.reviewedIds.has(4)).toBe(true);
  read.mockRestore();
});
