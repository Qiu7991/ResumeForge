// SPDX-License-Identifier: Apache-2.0
/** 「补齐详情」的目标选择：空 JD 与 BOSS 短名公司都要补，其他岗位不补。 */
import { App as AntdApp } from "antd";
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import type { JobList, Page } from "../../types";
import { useJobBackfill } from "./useJobBackfill";

const BOSS_DETAIL = "https://www.zhipin.com/job_detail/example.html";

function Wrapper({ children }: { children: ReactNode }) {
  return createElement(AntdApp, null, children);
}

function makeJob(overrides: Partial<JobList> = {}): JobList {
  return {
    id: 1,
    title: "示例岗位",
    company: "示例科技",
    location: "示例市",
    source_url: "",
    has_description: true,
    ...overrides,
  } as JobList;
}

function page(items: JobList[]): Page<JobList> {
  return { items, total: items.length };
}

function backfillIds(items: JobList[]): number[] {
  const { result } = renderHook(
    () =>
      useJobBackfill({
        jobs: page(items),
        selectionMode: false,
        selectedJobIds: [],
      }),
    { wrapper: Wrapper },
  );
  return result.current.emptyDescriptionJobIds;
}

describe("useJobBackfill", () => {
  it("已有描述但公司是 BOSS 短名的岗位会纳入补齐目标", () => {
    const items = [
      makeJob({ id: 1, company: "示例科技", source_url: BOSS_DETAIL }),
      makeJob({ id: 2, company: "示例科技", source_url: "https://example.com/job/2" }),
      makeJob({ id: 3, company: "示例科技有限公司", source_url: BOSS_DETAIL }),
    ];

    expect(backfillIds(items)).toEqual([1]);
  });

  it("空 JD 仍然无条件纳入，与公司来源无关", () => {
    const items = [
      makeJob({
        id: 4,
        company: "示例科技有限公司",
        source_url: "https://example.com/job/4",
        has_description: false,
      }),
    ];

    expect(backfillIds(items)).toEqual([4]);
  });
});
