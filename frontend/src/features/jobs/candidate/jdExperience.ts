// SPDX-License-Identifier: Apache-2.0
import type { JdExperience } from "../../../types/job";
import type { MaxAcceptableYears } from "../../../types/jobHunt";

export type ExperienceFilter = "all" | "fits" | "two" | "three-plus";

export function experienceOverage(experience?: JdExperience, limit?: MaxAcceptableYears): number {
  if (
    limit == null ||
    experience?.min_years == null ||
    experience.is_preferred ||
    experience.accepts_fresh
  ) {
    return 0;
  }
  return Math.max(0, experience.min_years - limit);
}

export function matchesExperienceFilter(
  filter: ExperienceFilter,
  experience?: JdExperience,
  limit?: MaxAcceptableYears,
): boolean {
  if (filter === "all") return true;
  if (filter === "fits") {
    if (limit === null || experience?.accepts_fresh || experience?.is_preferred) return true;
    return limit !== undefined && experience?.min_years != null && experience.min_years <= limit;
  }
  if (experience?.min_years == null || experience.accepts_fresh || experience.is_preferred) {
    return false;
  }
  return filter === "two" ? experience.min_years === 2 : experience.min_years >= 3;
}
