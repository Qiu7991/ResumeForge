// SPDX-License-Identifier: Apache-2.0
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getJobHuntCities } from "../../api/jobHunt";
import type { JobHuntCityCatalog } from "../../types/jobHunt";
import { CITY_CATALOG_KEY, CITY_CATALOG_TTL_MS, useCityCatalog } from "./cityCatalogCache";

vi.mock("../../api/jobHunt", () => ({ getJobHuntCities: vi.fn() }));
const getCities = vi.mocked(getJobHuntCities);
const now = 2_000_000_000_000;
const catalog: JobHuntCityCatalog = {
  source: "remote",
  fetched_at: now / 1000,
  cities: [
    {
      code: "101281501",
      name: "东莞",
      pinyin: "dongguan",
      initials: "dg",
      province: "广东",
      hot: false,
    },
  ],
};

function storeCatalog(value: JobHuntCityCatalog) {
  window.localStorage.setItem(CITY_CATALOG_KEY, JSON.stringify(value));
}

describe("useCityCatalog", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(Date, "now").mockReturnValue(now);
    getCities.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("hydrates immediately and skips the API while the catalog is less than 30 days old", () => {
    storeCatalog({ ...catalog, fetched_at: (now - CITY_CATALOG_TTL_MS + 1) / 1000 });
    const { result } = renderHook(useCityCatalog);
    expect(result.current).toEqual(catalog.cities);
    expect(getCities).not.toHaveBeenCalled();
  });

  it.each([
    { ...catalog, fetched_at: (now - CITY_CATALOG_TTL_MS) / 1000 },
    { ...catalog, fetched_at: null, source: "fallback" as const },
  ])("refreshes an expired or fallback catalog and persists the response", async (cached) => {
    storeCatalog(cached);
    const updated = { ...catalog, cities: [{ ...catalog.cities[0], hot: true }] };
    getCities.mockResolvedValue(updated);
    const { result } = renderHook(useCityCatalog);
    await waitFor(() => expect(result.current).toEqual(updated.cities));
    expect(getCities).toHaveBeenCalledTimes(1);
    expect(JSON.parse(window.localStorage.getItem(CITY_CATALOG_KEY) ?? "")).toEqual(updated);
  });

  it("uses the same request for concurrent mounts and silently keeps 15 hot cities offline", async () => {
    getCities.mockRejectedValue(new Error("offline"));
    const first = renderHook(useCityCatalog);
    const second = renderHook(useCityCatalog);
    expect(first.result.current).toHaveLength(15);
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem(CITY_CATALOG_KEY) ?? "null")?.source).toBe(
        "fallback",
      ),
    );
    expect(getCities).toHaveBeenCalledTimes(1);
    expect(first.result.current).toEqual(second.result.current);
    expect(
      first.result.current.every((city) => city.hot && Boolean(city.pinyin && city.initials)),
    ).toBe(true);
  });
});
