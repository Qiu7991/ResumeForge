// SPDX-License-Identifier: Apache-2.0
import { expect, it } from "vitest";

import {
  KEYWORD_PRESET_NAME_LIMIT,
  normalizeKeywordPool,
  normalizeKeywordPresets,
  normalizeRecentKeywordCollections,
} from "./keywordHistory";

it("normalizes the word pool and keeps the 80 most recent distinct words", () => {
  const older = Array.from({ length: 90 }, (_, index) => `Word ${index}`);
  expect(normalizeKeywordPool([null, "  AI Agent\u3001QA;AI Agent  ", ...older])).toEqual([
    "AI Agent",
    "QA",
    ...older.slice(0, 78),
  ]);
  expect(normalizeKeywordPool({ keywords: older })).toEqual([]);
});

it("orders recent sets by time, merges matching sets and ignores invalid records", () => {
  const older = Array.from({ length: 14 }, (_, index) => ({
    keywords: [`Word ${index}`],
    collectedAt: index + 1,
  }));
  expect(
    normalizeRecentKeywordCollections([
      { keywords: ["AI Agent;QA"], collectedAt: 100 },
      ...older,
      { keywords: ["QA", " AI Agent ", "QA"], collectedAt: 200 },
      { keywords: ["Malformed"], collectedAt: "300" },
      { keywords: ["Out of bounds"], collectedAt: Number.MAX_SAFE_INTEGER },
      { keywords: [false, " "], collectedAt: 400 },
      null,
    ]),
  ).toEqual([{ keywords: ["QA", "AI Agent"], collectedAt: 200 }, ...older.reverse().slice(0, 9)]);
  expect(normalizeRecentKeywordCollections("not an array")).toEqual([]);
});

it("trims names, keeps the first valid preset per name and caps the list at 20", () => {
  const older = Array.from({ length: 22 }, (_, index) => ({
    name: `Preset ${index}`,
    keywords: ["Search terms"],
  }));
  expect(
    normalizeKeywordPresets([
      { name: "Keep", keywords: 10 },
      { name: " Keep ", keywords: ["AI Agent,AI Agent", "QA", null] },
      { name: "Keep", keywords: ["Discard"] },
      { name: " ", keywords: ["Discard"] },
      { name: "x".repeat(KEYWORD_PRESET_NAME_LIMIT + 1), keywords: ["Discard"] },
      ...older,
    ]),
  ).toEqual([{ name: "Keep", keywords: ["AI Agent", "QA"] }, ...older.slice(0, 19)]);
  expect(normalizeKeywordPresets(null)).toEqual([]);
});
