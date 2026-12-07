// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import {
  CORE_NAVIGATION_KEYS,
  NAVIGATION_ITEMS,
  PRIMARY_NAVIGATION_ITEMS,
  filterNavigationItems,
  pathMatchesNavigationItem,
} from "./navigationConfig";
import zhCN from "../../i18n/messages/zh-CN";
import enUS from "../../i18n/messages/en-US";

describe("navigationConfig", () => {
  it("places smart job hunt after home with localized labels", () => {
    expect(PRIMARY_NAVIGATION_ITEMS.slice(0, 3).map((item) => item.key)).toEqual([
      "/",
      "/ai-jobs",
      "/jobs",
    ]);
    expect(zhCN["navigation.item.aiJobs"]).toBe("\u667a\u80fd\u627e\u5c97");
    expect(enUS["navigation.item.aiJobs"]).toBe("Smart Job Hunt");
  });

  it("keeps core entries visible even when hidden settings contain their keys", () => {
    const visible = filterNavigationItems(NAVIGATION_ITEMS, ["/", "/jobs", "/assistant"], "/jobs");
    const keys = visible.map((item) => item.key);

    expect(CORE_NAVIGATION_KEYS.has("/jobs")).toBe(true);
    expect(keys).toContain("/");
    expect(keys).toContain("/jobs");
    expect(keys).not.toContain("/assistant");
  });

  it("keeps a hidden module reachable while it is already open", () => {
    const visible = filterNavigationItems(NAVIGATION_ITEMS, ["/assistant"], "/assistant/thread-1");
    expect(visible.map((item) => item.key)).toContain("/assistant");
    expect(
      pathMatchesNavigationItem(
        "/assistant/thread-1",
        NAVIGATION_ITEMS.find((item) => item.key === "/assistant")!,
      ),
    ).toBe(true);
  });
});
