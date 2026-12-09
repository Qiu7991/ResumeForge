// SPDX-License-Identifier: Apache-2.0
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { t } from "../../../i18n";
import type { JdExperience } from "../../../types/job";
import JdExperienceBadge from "./JdExperienceBadge";
import { experienceOverage, matchesExperienceFilter } from "./jdExperience";

function requirement(years: number, overrides: Partial<JdExperience> = {}): JdExperience {
  return {
    min_years: years,
    is_preferred: false,
    accepts_fresh: false,
    raw_snippet: "",
    ...overrides,
  };
}

afterEach(cleanup);

describe("JD experience", () => {
  it("checks only explicit mandatory experience against a finite limit", () => {
    expect(matchesExperienceFilter("fits", requirement(1), 1)).toBe(true);
    expect(matchesExperienceFilter("fits", requirement(2), 1)).toBe(false);
    expect(matchesExperienceFilter("fits", requirement(5, { accepts_fresh: true }), 0)).toBe(true);
    expect(matchesExperienceFilter("fits", requirement(4, { is_preferred: true }), 0)).toBe(true);
    expect(matchesExperienceFilter("fits", undefined, 1)).toBe(false);
    expect(matchesExperienceFilter("fits", undefined, null)).toBe(true);
  });

  it("finds two-year and three-plus mandatory thresholds independently of the preference", () => {
    expect(matchesExperienceFilter("two", requirement(2), 0)).toBe(true);
    expect(matchesExperienceFilter("two", requirement(3), 3)).toBe(false);
    expect(matchesExperienceFilter("two", requirement(2, { is_preferred: true }))).toBe(false);
    expect(matchesExperienceFilter("three-plus", requirement(5))).toBe(true);
    expect(matchesExperienceFilter("three-plus", requirement(3, { accepts_fresh: true }))).toBe(
      false,
    );
  });

  it("uses exempt badges and leaves legacy rows with no data blank", () => {
    const { rerender } = render(
      <JdExperienceBadge experience={requirement(2, { is_preferred: true })} limit={0} />,
    );
    expect(screen.getByText(t("aiJobs.experience.preferred", { years: 2 }))).not.toHaveClass(
      "ant-tag-error",
    );
    rerender(<JdExperienceBadge experience={requirement(4, { accepts_fresh: true })} limit={0} />);
    expect(screen.getByText(t("aiJobs.experience.fresh"))).not.toHaveClass("ant-tag-error");
    rerender(<JdExperienceBadge />);
    expect(screen.queryByText(t("aiJobs.experience.fresh"))).not.toBeInTheDocument();
    expect(experienceOverage(requirement(6), null)).toBe(0);
  });
});
