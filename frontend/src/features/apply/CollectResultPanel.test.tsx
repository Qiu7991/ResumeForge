// SPDX-License-Identifier: Apache-2.0
/**
 * 「本次采集结果」：勾选后导入岗位广场。
 *
 * 这一块要守住两条：**采集结果不会自动进岗位广场**（必须由用户勾选），以及导入结果
 * **逐条**如实反馈——勾了 3 条只进去 2 条时，用户必须能看出是哪一条、为什么。
 */
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CandidateJob } from "../../types";
import CollectResultPanel from "./CollectResultPanel";
import { t } from "../../i18n";

const apiMocks = vi.hoisted(() => ({
  listCandidateJobs: vi.fn(),
  importCandidateJobs: vi.fn(),
  bulkDeleteCandidateJobs: vi.fn(),
  getExperiencePreference: vi.fn(),
  saveExperiencePreference: vi.fn(),
}));

vi.mock("../../api/candidateJob", () => ({
  listCandidateJobs: apiMocks.listCandidateJobs,
  importCandidateJobs: apiMocks.importCandidateJobs,
  bulkDeleteCandidateJobs: apiMocks.bulkDeleteCandidateJobs,
}));

vi.mock("../../api/jobHunt", () => ({
  getExperiencePreference: apiMocks.getExperiencePreference,
  saveExperiencePreference: apiMocks.saveExperiencePreference,
}));

function candidate(overrides: Partial<CandidateJob> = {}): CandidateJob {
  return {
    id: 1,
    title: "全栈工程师",
    company: "天津云际",
    location: "天津·西青区",
    salary: "23-26K",
    raw_text: "",
    description: "岗位职责：负责前后端开发。",
    requirements: "任职要求：三年经验。",
    images: [],
    note: "",
    source: "BOSS直聘",
    source_url: "https://www.zhipin.com/job_detail/x.html",
    collect_task_id: 7,
    status: "pending",
    imported_job_id: null,
    created_at: "2026-09-18T10:00:00",
    updated_at: "2026-09-18T10:00:00",
    ...overrides,
  };
}

function renderPanel(props: Partial<React.ComponentProps<typeof CollectResultPanel>> = {}) {
  return render(
    <MemoryRouter>
      <AntdApp>
        <CollectResultPanel taskId={7} {...props} />
      </AntdApp>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiMocks.listCandidateJobs.mockReset();
  apiMocks.importCandidateJobs.mockReset();
  apiMocks.getExperiencePreference.mockReset().mockResolvedValue({ max_acceptable_years: 1 });
  apiMocks.saveExperiencePreference.mockReset();
});

afterEach(cleanup);

describe("CollectResultPanel", () => {
  it("saves the experience limit and excludes hidden selections from import", async () => {
    function scoredCandidate(id: number, years: number) {
      return candidate({
        id,
        title: `Job ${id}`,
        score_total: 85,
        jd_experience: {
          min_years: years,
          is_preferred: false,
          accepts_fresh: false,
          raw_snippet: "",
        },
      });
    }
    apiMocks.listCandidateJobs.mockResolvedValue([
      scoredCandidate(1, 1),
      scoredCandidate(2, 2),
      scoredCandidate(3, 3),
    ]);
    apiMocks.saveExperiencePreference.mockResolvedValue({ max_acceptable_years: 2 });
    apiMocks.importCandidateJobs.mockResolvedValue({ imported: 0, results: [] });
    renderPanel({ scoreThreshold: 60 });

    const thirdJob = await screen.findByRole("row", { name: /Job 3/ });
    expect(within(thirdJob).getByText(t("aiJobs.experience.yearsPlus", { years: 3 }))).toHaveClass(
      "ant-tag-error",
    );
    fireEvent.click(within(thirdJob).getByRole("checkbox"));

    const preference = screen.getByRole("combobox", { name: t("aiJobs.experience.preference") });
    await waitFor(() => expect(preference).toBeEnabled());
    fireEvent.mouseDown(preference);
    fireEvent.click(
      await screen.findByRole("option", { name: t("aiJobs.experience.years", { years: 2 }) }),
    );
    await waitFor(() =>
      expect(apiMocks.saveExperiencePreference).toHaveBeenCalledWith({ max_acceptable_years: 2 }),
    );
    await waitFor(() =>
      expect(
        within(thirdJob).getByText(t("aiJobs.experience.yearsPlus", { years: 3 })),
      ).toHaveClass("ant-tag-warning"),
    );

    fireEvent.mouseDown(screen.getByRole("combobox", { name: t("aiJobs.experience.filter") }));
    fireEvent.click(await screen.findByRole("option", { name: t("aiJobs.experience.fits") }));
    expect(screen.queryByRole("row", { name: /Job 3/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("collectResult.import.label") })).toBeDisabled();

    const secondJob = screen.getByRole("row", { name: /Job 2/ });
    fireEvent.click(within(secondJob).getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: t("collectResult.import.labelWithCount", { count: 1 }) }),
    );
    await waitFor(() => expect(apiMocks.importCandidateJobs).toHaveBeenCalledWith([2]));
  });

  /*
   * 2026-11-10 口径变更（**产品契约真的变了，不是放松断言**）：
   *
   * 旧行为是"只按本次批次（collectTaskId）拉取"。用户实测反馈：昨天采的 46 条躺在暂存区
   * 里、这块只显示本轮的 3 条，于是以为收藏丢了。现在改成**拉全部批次的待处理候选**，
   * 让"我采集过的所有岗位"一处可见，不用再去采集记录里翻。
   */
  it("拉取全部批次的待处理候选（不再限定本次批次）", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([candidate()]);
    renderPanel();

    expect(await screen.findByText("全栈工程师")).toBeInTheDocument();
    // 排序键也在这里：默认按「最近采集」倒序（服务端排，客户端分页排不准）。
    expect(apiMocks.listCandidateJobs).toHaveBeenCalledWith({
      status: "pending",
      sort: "created_desc",
    });
    // 不能带批次筛选：带了就又变成"只看这一轮"。
    expect(apiMocks.listCandidateJobs).not.toHaveBeenCalledWith(
      expect.objectContaining({ collectTaskId: expect.anything() }),
    );
  });

  it("puts search and sort together and groups selection separately from list shortcuts", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ score_total: 88 }),
      candidate({ id: 2, score_total: null }),
    ]);
    const { container } = renderPanel({
      scoreThreshold: 70,
      onScoreThresholdChange: vi.fn(),
      onScoreStarted: vi.fn(),
    });
    const filters = container.querySelector<HTMLElement>(".collect-result-action-filters")!;
    expect(within(filters).getByLabelText(t("collectResult.filter.keyword"))).toBeVisible();
    expect(filters.firstElementChild).toHaveClass("collect-result-search");
    expect(
      within(filters).getByRole("radio", { name: t("collectResult.sort.latest") }),
    ).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: t("aiJobs.hunt.threshold") })).toBeVisible();

    const batch = container.querySelector<HTMLElement>(".collect-result-batch-actions")!;
    const selectedActions = within(batch.firstElementChild as HTMLElement);
    const listActions = within(batch.lastElementChild as HTMLElement);
    expect(
      selectedActions.getByRole("button", { name: t("collectResult.action.clearSelection") }),
    ).toBeDisabled();
    const selectPriorities = await listActions.findByRole("button", {
      name: t("collectResult.action.selectPriorities", { count: 1 }),
    });
    fireEvent.click(selectPriorities);
    expect(
      selectedActions.getByRole("button", {
        name: t("collectResult.action.scoreSelected", { count: 1 }),
      }),
    ).toBeEnabled();
    expect(
      listActions.getByRole("button", {
        name: t("collectResult.action.scoreUnscored", { count: 1 }),
      }),
    ).toBeEnabled();
  });

  it("filters the same pending list by collection task and restores the all-pending view", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ title: "Current match" }),
      candidate({ id: 2, title: "Earlier match", collect_task_id: 6 }),
    ]);
    renderPanel();

    expect(t("collectResult.hint")).not.toContain("**");
    expect(screen.getByText(t("collectResult.hint"))).toBeInTheDocument();
    expect(await screen.findByText("Earlier match")).toBeInTheDocument();
    const current = screen.getByRole("radio", {
      name: t("collectResult.view.current", { count: 1 }),
    });
    expect(current).not.toBeChecked();
    fireEvent.click(current);
    expect(screen.getByText("Current match")).toBeInTheDocument();
    expect(screen.queryByText("Earlier match")).not.toBeInTheDocument();
    expect(screen.getByText(t("collectResult.hintCurrentTask"))).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("radio", { name: t("collectResult.view.pending", { count: 2 }) }),
    );
    expect(screen.getByText("Earlier match")).toBeInTheDocument();
    expect(apiMocks.listCandidateJobs).toHaveBeenCalledExactlyOnceWith({
      status: "pending",
      sort: "created_desc",
    });
  });

  it("没有勾选任何岗位时不能导入", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([candidate()]);
    renderPanel();
    await screen.findByText("全栈工程师");

    expect(screen.getByRole("button", { name: /导入选中的岗位$/ })).toBeDisabled();
  });

  it("导入后逐条反馈没进去的那几条以及原因", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ id: 1, title: "新岗位" }),
      candidate({ id: 2, title: "已存在岗位", source_url: "https://example.com/2" }),
    ]);
    apiMocks.importCandidateJobs.mockResolvedValue({
      imported: 1,
      duplicate: 1,
      invalid: 0,
      missing: 0,
      results: [
        { candidate_id: 1, title: "新岗位", outcome: "imported", job_id: 11 },
        { candidate_id: 2, title: "已存在岗位", outcome: "duplicate", job_id: 12 },
      ],
    });
    renderPanel();
    await screen.findByText("新岗位");

    // 全选后导入。正则以 $ 锚定结尾：「导入并加入投递队列」按钮的 aria-label 同样
    // 含「导入选中的 N 个岗位」前缀，不锚定会被 getByRole 判为双匹配直接报错。
    fireEvent.click(screen.getByRole("button", { name: "全选" }));
    fireEvent.click(screen.getByRole("button", { name: /导入选中的 2 个岗位$/ }));

    await waitFor(() => expect(apiMocks.importCandidateJobs).toHaveBeenCalledWith([1, 2]));
    // 「已存在」那一条必须具名出现，而不是仅仅汇报"导入了 1 条"。
    // 用 getAllByText：岗位名在表格行与问题清单里各出现一次（这正是"逐条反馈"的形态）。
    expect(await screen.findByText(/有 1 个岗位没有新建/)).toBeInTheDocument();
    expect(screen.getByText(/已关联到已有那条/)).toBeInTheDocument();
    expect(screen.getAllByText("已存在岗位").length).toBeGreaterThan(0);
  });

  it("导入成功后给出「去岗位广场查看」的下一步入口", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([candidate({ id: 1, title: "新岗位" })]);
    apiMocks.importCandidateJobs.mockResolvedValue({
      imported: 1,
      duplicate: 0,
      invalid: 0,
      missing: 0,
      results: [{ candidate_id: 1, title: "新岗位", outcome: "imported", job_id: 11 }],
    });
    renderPanel();
    await screen.findByText("新岗位");

    fireEvent.click(screen.getByRole("button", { name: "全选" }));
    fireEvent.click(screen.getByRole("button", { name: /导入选中的 1 个岗位$/ }));

    // 成功提示必须带下一步动作，不能只说"已导入"就完了。
    const link = await screen.findByRole("button", { name: "去岗位广场查看" });
    expect(link).toBeInTheDocument();
  });

  it("一条都没有时给出空态而不是一张空表", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([]);
    renderPanel();

    // 文案随 2026-11-10 口径一起改：这块现在列的是"全部批次的待处理候选"，
    // 不再只是"这次采集"。
    expect(await screen.findByText(/还没有待导入的岗位/)).toBeInTheDocument();
  });

  it("同一批次完成后按 refreshKey 重新读取结果", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([candidate()]);
    const view = renderPanel({ refreshKey: "running" });
    await screen.findByText("全栈工程师");
    expect(apiMocks.listCandidateJobs).toHaveBeenCalledTimes(1);

    view.rerender(
      <MemoryRouter>
        <AntdApp>
          <CollectResultPanel taskId={7} refreshKey="completed" />
        </AntdApp>
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiMocks.listCandidateJobs).toHaveBeenCalledTimes(2));
  });

  /*
   * 2026-11-10：这块不再按批次过滤（改成列全部批次），所以"换批次换数据"的前提没了。
   * 但它真正要守的不变量没变：**切换批次时必须清空上一批的勾选**，否则会把上一批的
   * id 带到新一批去导入。这里改成"换批次后候选集合变了"，用同一个不变量断言。
   */
  it("切换采集批次时清空上一批的选择", async () => {
    // 第一次渲染给一批候选；换批次后返回另一批（模拟数据刷新）。
    apiMocks.listCandidateJobs
      .mockResolvedValueOnce([candidate({ id: 1, title: "第一批岗位" })])
      .mockResolvedValue([candidate({ id: 2, title: "第二批岗位" })]);

    const view = renderPanel({ taskId: 7 });
    await screen.findByText("第一批岗位");
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(screen.getByRole("button", { name: /导入选中的 1 个岗位$/ })).toBeEnabled();

    view.rerender(
      <MemoryRouter>
        <AntdApp>
          <CollectResultPanel taskId={8} refreshKey="switched" />
        </AntdApp>
      </MemoryRouter>,
    );

    await screen.findByText("第二批岗位");
    // 新一批一条都没勾 → 导入按钮必须回到禁用（上一批的选择不能泄漏过来）。
    expect(screen.getByRole("button", { name: /导入选中的岗位$/ })).toBeDisabled();
  });

  /*
   * 2026-11-10 口径变更（**这是用户报的 bug，不是放松断言**）：
   *
   * 旧断言是"没有批次（taskId=null）时不渲染"。用户实测：切到别的页再切回来，
   * 当前采集任务已被收尾、`collectTask` 变成 null → 整块候选列表凭空消失，
   * 他以为采集的数据没了。
   *
   * 根因是这块的语义在两轮改动里已经变了：它现在列的是**所有批次的待处理候选**，
   * 跟"现在有没有采集任务"无关。所以新的不变量是：**没有批次也照常拉取并渲染**。
   */
  it("没有当前批次时仍然渲染（列的是全部批次的候选）", async () => {
    // 岗位名用 ASCII：仓库 CJK 棘轮把「测试里新增的中文 ByText 断言」算作待迁移存量，
    // 这里要断的是"渲染了没有"，不是文案本身，用 ASCII 标题既够用也不增加存量。
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ title: "Legacy batch job", company: "ACME" }),
    ]);
    const { container } = renderPanel({ taskId: null });

    expect(await screen.findByText("Legacy batch job")).toBeInTheDocument();
    expect(container.querySelector(".apply-collect-result")).not.toBeNull();
    // 排序键也在这里：默认按「最近采集」倒序（服务端排，客户端分页排不准）。
    expect(apiMocks.listCandidateJobs).toHaveBeenCalledWith({
      status: "pending",
      sort: "created_desc",
    });
  });
});

describe("match score filtering", () => {
  it("keeps unscored jobs visible, including after switching to newest", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ id: 1, title: "Qualifying job", score_total: 70 }),
      candidate({ id: 2, title: "Low-scoring job", score_total: 42 }),
      candidate({ id: 3, title: "Unscored job", score_total: null }),
    ]);
    renderPanel({ scoreThreshold: 70 });

    expect(await screen.findByText("Qualifying job")).toBeVisible();
    expect(screen.getByText("Unscored job")).toBeVisible();
    expect(screen.queryByText("Low-scoring job")).not.toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: t("collectResult.view.eligiblePending", { count: 2 }) }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: t("collectResult.sort.latest") }));
    await waitFor(() =>
      expect(apiMocks.listCandidateJobs).toHaveBeenLastCalledWith({
        status: "pending",
        sort: "created_desc",
      }),
    );
    expect(await screen.findByText("Unscored job")).toBeVisible();
    expect(screen.queryByText("Low-scoring job")).not.toBeInTheDocument();

    const lowScore = screen.getByRole("radio", {
      name: t("collectResult.view.lowScore", { count: 1 }),
    });
    fireEvent.click(lowScore);
    expect(screen.getByText(t("collectResult.hintLowScore"))).toBeVisible();
    expect(screen.getByText("Low-scoring job")).toBeVisible();
    expect(screen.queryByText("Unscored job")).not.toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });

  it("falls back to the three-view list if the threshold is removed", async () => {
    apiMocks.listCandidateJobs.mockResolvedValue([
      candidate({ id: 1, title: "Qualifying job", score_total: 88 }),
      candidate({ id: 2, title: "Low-scoring job", score_total: 42 }),
    ]);

    const view = renderPanel({ scoreThreshold: 70 });
    fireEvent.click(
      await screen.findByRole("radio", { name: t("collectResult.view.lowScore", { count: 1 }) }),
    );
    view.rerender(
      <MemoryRouter>
        <AntdApp>
          <CollectResultPanel taskId={7} />
        </AntdApp>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("radio", { name: t("collectResult.view.pending", { count: 2 }) }),
    ).toBeChecked();
    expect(screen.getByText("Qualifying job")).toBeVisible();
    expect(screen.getByText("Low-scoring job")).toBeVisible();
    expect(
      screen.queryByRole("spinbutton", { name: t("aiJobs.hunt.threshold") }),
    ).not.toBeInTheDocument();
  });
});
