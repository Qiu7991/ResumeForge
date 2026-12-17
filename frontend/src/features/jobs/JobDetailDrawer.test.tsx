// SPDX-License-Identifier: Apache-2.0
/**
 * 岗位详情抽屉：来源不在投递台支持的招聘网站内时，「加入投递台」必须是灰的，且**把原因写在页面上**。
 *
 * 这条来自用户反馈：手动录入的岗位以前也能加进投递队列，强行开始投递只会得到一条「未知失败」。
 * 现在闸门在后端，界面负责"别让用户点了才被拒"。
 */
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDateTime } from "../../utils/format";
import { MemoryRouter, useLocation } from "react-router-dom";
import { markAppliedJob, revertAppliedJob, type JobAppliedStatusResult } from "../../api/jobs";
import { t } from "../../i18n";
import { JOB_STATUS_APPLIED, JOB_STATUS_OPEN, type Job } from "../../types";
import JobDetailDrawer from "./JobDetailDrawer";

const trackerMocks = vi.hoisted(() => ({ listTracksPage: vi.fn() }));
vi.mock("../../api/tracker", () => trackerMocks);
vi.mock("../../api/jobs", async (original) => ({
  ...(await original<typeof import("../../api/jobs")>()),
  markAppliedJob: vi.fn(),
  revertAppliedJob: vi.fn(),
}));
vi.mock("../tracker/TrackFormModal", () => ({
  default: ({
    open,
    initial,
    onClose,
    onSaved,
  }: {
    open: boolean;
    initial: unknown;
    onClose: () => void;
    onSaved: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="track-form">
        <output>{JSON.stringify(initial)}</output>
        <button onClick={onClose}>back</button>
        <button onClick={onSaved}>save</button>
      </div>
    ) : null,
}));
beforeEach(() => {
  trackerMocks.listTracksPage.mockReset().mockResolvedValue({ items: [{ id: 7 }], total: 1 });
});

const BASE_JOB: Job = {
  id: 1,
  title: "护士",
  company: "示例医院",
  location: "杭州市余杭区",
  salary: "",
  job_type: "社招",
  description: "负责病区护理工作。",
  requirements: "持有护士执业资格证。",
  additional_info: "",
  keywords: [],
  source: "BOSS直聘",
  source_url: "https://www.zhipin.com/job/1",
  posted_at: "2026年8月20日",
  status: "开放中",
  note: "",
  note_images: [],
  recognition_source: "",
  origin_source: "",
  favorite: false,
  apply_supported: true,
  created_at: "2026-08-19T08:00:00",
  updated_at: "2026-08-21T09:30:00",
};

function renderDrawer(job: Job, onAppliedChanged?: (result: JobAppliedStatusResult) => void) {
  const noop = () => undefined;
  const content = (job: Job) => (
    <AntdApp>
      {/* 抽屉内的跨模块动作直接 navigate（RF-11），渲染必须在 Router 上下文里。 */}
      <MemoryRouter>
        <JobDetailDrawer
          job={job}
          onClose={noop}
          onGenerate={noop}
          onWrite={noop}
          onViewResumes={noop}
          onAnalyze={noop}
          onMatch={noop}
          onAddToQueue={noop}
          onAskAssistant={noop}
          onFavorite={noop}
          onOpenWebForm={noop}
          onAppliedChanged={onAppliedChanged}
        />
      </MemoryRouter>
    </AntdApp>
  );
  const view = render(content(job));
  return { updateJob: (updated: Job) => view.rerender(content(updated)) };
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

it("corrects and requeues the job from the drawer without another dialog", async () => {
  const onAppliedChanged = vi.fn();
  const result = {
    job_id: BASE_JOB.id,
    status: JOB_STATUS_OPEN,
    updated_at: BASE_JOB.updated_at,
    requeued: true,
    corrected: true,
    corrected_apply_record: true,
    trashed_tracks: 1,
  };
  vi.mocked(revertAppliedJob).mockResolvedValueOnce(result);
  renderDrawer({ ...BASE_JOB, status: JOB_STATUS_APPLIED }, onAppliedChanged);

  fireEvent.click(screen.getByRole("button", { name: t("jobTable.revert.action") }));
  fireEvent.click(await screen.findByRole("button", { name: t("jobTable.revert.requeue") }));

  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(revertAppliedJob).toHaveBeenCalledWith(BASE_JOB.id, { requeue: true });
  await waitFor(() => expect(onAppliedChanged).toHaveBeenCalledWith(result));
  expect(await screen.findByText(t("jobTable.revert.queued"))).toBeInTheDocument();
});

describe("JobDetailDrawer 收录时间", () => {
  it("展示与岗位列表一致的收录时间", () => {
    renderDrawer(BASE_JOB);
    const label = t("jobDetail.recordedAt", { time: formatDateTime(BASE_JOB.created_at) });
    expect(screen.getByText(label)).toBeTruthy();
  });

  it.each(["", "invalid"])("收录时间为空或无效时隐藏标签（%s）", (created_at) => {
    renderDrawer({ ...BASE_JOB, created_at });
    const prefix = t("jobDetail.recordedAt", { time: "" }).trim();
    expect(screen.queryByText((text) => text.startsWith(prefix))).toBeNull();
  });
});

describe("JobDetailDrawer 投递来源闸门", () => {
  it("来源受支持时可点「加入投递台」，且不显示拦截说明", () => {
    renderDrawer({ ...BASE_JOB, apply_supported: true });

    expect(screen.getByRole("button", { name: /加入投递台/ })).toBeEnabled();
    expect(screen.queryByText("这个岗位不能用投递台自动投递")).not.toBeInTheDocument();
  });

  it("来源不受支持时按钮禁用，并把原因写在页面上（不是只给一个灰按钮）", () => {
    renderDrawer({
      ...BASE_JOB,
      source: "手动添加",
      source_url: "",
      apply_supported: false,
    });

    expect(screen.getByRole("button", { name: /加入投递台/ })).toBeDisabled();
    expect(screen.getByText("这个岗位不能用投递台自动投递")).toBeInTheDocument();
    // 说明里要给出出路：补上招聘网站的投递链接，或自行投递。
    expect(screen.getByText(/投递链接/)).toBeInTheDocument();
  });

  it("后端没带这个字段时按「可以投」处理，不把能干的事藏起来", () => {
    const job = { ...BASE_JOB };
    delete job.apply_supported;

    renderDrawer(job);

    expect(screen.getByRole("button", { name: /加入投递台/ })).toBeEnabled();
  });

  it("点击可用状态下会回调 onAddToQueue", () => {
    const onAddToQueue = vi.fn();
    const noop = () => undefined;
    render(
      <AntdApp>
        <MemoryRouter>
          <JobDetailDrawer
            job={{ ...BASE_JOB, apply_supported: true }}
            onClose={noop}
            onGenerate={noop}
            onWrite={noop}
            onViewResumes={noop}
            onAnalyze={noop}
            onMatch={noop}
            onAddToQueue={onAddToQueue}
            onAskAssistant={noop}
            onFavorite={noop}
            onOpenWebForm={noop}
          />
        </MemoryRouter>
      </AntdApp>,
    );

    screen.getByRole("button", { name: /加入投递台/ }).click();

    expect(onAddToQueue).toHaveBeenCalledOnce();
  });

  it("打开网申时禁用按钮并显示加载态，避免重复拉起浏览器", () => {
    renderDrawer({ ...BASE_JOB, source_url: "https://example.com/apply" });

    const button = screen.getByRole("button", { name: /前往投递/ });
    expect(button).toBeEnabled();

    cleanup();
    render(
      <AntdApp>
        <MemoryRouter>
          <JobDetailDrawer
            job={BASE_JOB}
            onClose={() => undefined}
            onGenerate={() => undefined}
            onWrite={() => undefined}
            onViewResumes={() => undefined}
            onAnalyze={() => undefined}
            onMatch={() => undefined}
            onAddToQueue={() => undefined}
            onAskAssistant={() => undefined}
            onFavorite={() => undefined}
            onOpenWebForm={() => undefined}
            webFormLoading
          />
        </MemoryRouter>
      </AntdApp>,
    );

    expect(screen.getByRole("button", { name: /前往投递/ })).toBeDisabled();
  });
});

describe("JobDetailDrawer 带 id 的跨模块动作（RF-11）", () => {
  function LocationProbe() {
    const location = useLocation();
    return <span data-testid="location">{location.pathname + location.search}</span>;
  }

  function renderWithProbe(job: Job) {
    const noop = () => undefined;
    return render(
      <AntdApp>
        <MemoryRouter>
          <JobDetailDrawer
            job={job}
            onClose={noop}
            onGenerate={noop}
            onWrite={noop}
            onViewResumes={noop}
            onAnalyze={noop}
            onMatch={noop}
            onAddToQueue={noop}
            onAskAssistant={noop}
            onFavorite={noop}
            onOpenWebForm={noop}
          />
          <LocationProbe />
        </MemoryRouter>
      </AntdApp>,
    );
  }

  it("已有进度时携带 job_id 跳到求职进度", async () => {
    renderWithProbe({ ...BASE_JOB, id: 42 });
    const view = await screen.findByRole("button", { name: /查看求职进度/ });
    await waitFor(() => expect(view).not.toHaveClass("ant-btn-loading"));
    fireEvent.click(view);
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/tracker?job_id=42"),
    );
  });

  it("「模拟面试」携带 job_id 跳到模拟面试", () => {
    renderWithProbe({ ...BASE_JOB, id: 42 });

    fireEvent.click(screen.getByRole("button", { name: /模拟面试/ }));
    expect(screen.getByTestId("location")).toHaveTextContent("/interview?job_id=42");
  });
});

describe("JobDetailDrawer 就地加入求职进度", () => {
  it("没有关联记录时打开带岗位预填的表单，关闭后回到详情", async () => {
    trackerMocks.listTracksPage.mockResolvedValue({ items: [], total: 0 });
    renderDrawer(BASE_JOB);
    const add = await screen.findByRole("button", { name: /加入求职进度/ });
    await waitFor(() => expect(add).not.toHaveClass("ant-btn-loading"));
    fireEvent.click(add);
    const form = await screen.findByRole("dialog", { name: "track-form" });
    expect(form).toHaveTextContent('"company":"示例医院"');
    expect(form).toHaveTextContent('"job_id":1');
    expect(form).toHaveTextContent('"status":"applied"');
    expect(form).toHaveTextContent('"channel":"unknown"');
    // 关联链接（T2）：岗位的投递链接就是这条新记录的入口，新建时直接带进表单。
    expect(form).toHaveTextContent('"link":"https://www.zhipin.com/job/1"');
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "岗位详情" })).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(await screen.findByRole("dialog", { name: "岗位详情" })).toBeInTheDocument();
    expect(trackerMocks.listTracksPage).toHaveBeenCalledWith({ jobId: 1 }, 1, 1);
  });

  it("岗位没有投递链接时，预填的关联链接是空串而不是 undefined", async () => {
    trackerMocks.listTracksPage.mockResolvedValue({ items: [], total: 0 });
    renderDrawer({ ...BASE_JOB, source_url: "" });
    const add = await screen.findByRole("button", { name: /加入求职进度/ });
    await waitFor(() => expect(add).not.toHaveClass("ant-btn-loading"));
    fireEvent.click(add);

    const form = await screen.findByRole("dialog", { name: "track-form" });
    // 空串 = "没填"，字段是受控的；漏出 undefined 会让它在受控/非受控之间切换。
    expect(form).toHaveTextContent('"link":""');
  });

  it("加载失败可重试，不把未知状态当作未加入", async () => {
    trackerMocks.listTracksPage.mockRejectedValueOnce(new Error("offline"));
    renderDrawer(BASE_JOB);
    const retry = await screen.findByRole("button", { name: /求职进度未加载，请重试/ });
    await waitFor(() => expect(retry).not.toHaveClass("ant-btn-loading"));
    fireEvent.click(retry);
    expect(await screen.findByRole("button", { name: /查看求职进度/ })).toBeInTheDocument();
    expect(trackerMocks.listTracksPage).toHaveBeenCalledTimes(2);
  });
});

describe("JobDetailDrawer 操作栏分档", () => {
  it("操作栏拆成主行与辅助行：主行 3 个、辅助行 6 个", () => {
    renderDrawer({ ...BASE_JOB, source_url: "" });

    expect(document.querySelectorAll(".job-detail-actions-primary button")).toHaveLength(3);
    expect(document.querySelectorAll(".job-detail-actions-secondary button")).toHaveLength(6);
    // 主行只有一个实心按钮——"主次一眼可分"的判据不变。
    expect(document.querySelectorAll(".job-detail-actions-primary .ant-btn-primary")).toHaveLength(
      1,
    );
    /*
     * 2026-11-08 断言口径修正（**不是为了让测试变绿而放松**）：
     *
     * 旧断言是「辅助行整行都是 `.ant-btn-text`（无边框文字按钮）」。用户实测反馈
     * 这些按钮看起来像普通说明文字、认不出可点（"有些按钮没有框呀"），也与 1.0 的
     * 形态（默认按钮 + 图标）不一致。产品结论：辅助行动作虽次要，但都是真实可点的
     * 操作（解读 / 匹配 / 入队 / 问助手 / 跨页跳转），必须保留可辨识的按钮外观。
     *
     * 改成锁定这次改动真正要守住的不变量：辅助行没有一个无边框 text 按钮，
     * 且每个按钮都带图标。
     */
    expect(document.querySelectorAll(".job-detail-actions-secondary .ant-btn-text")).toHaveLength(
      0,
    );
    for (const button of document.querySelectorAll(".job-detail-actions-secondary button")) {
      expect(button.querySelector(".anticon")).not.toBeNull();
    }
  });

  it("有 source_url 时辅助行多出「前往投递」，共 7 个", () => {
    renderDrawer({ ...BASE_JOB, source_url: "https://example.com/apply" });

    expect(document.querySelectorAll(".job-detail-actions-secondary button")).toHaveLength(7);
  });
});

describe("JobDetailDrawer 来源字段", () => {
  it("填写了来源时独立展示，备注正文里不再有「来源：…」行", () => {
    renderDrawer({ ...BASE_JOB, origin_source: "内推", note: "王工帮我递的简历" });

    expect(screen.getByText("内推")).toBeInTheDocument();
    expect(screen.getByText("王工帮我递的简历")).toBeInTheDocument();
  });

  it("没填来源时整行不渲染（空值不占一行，避免和「录入方式」看起来重复）", () => {
    renderDrawer(BASE_JOB);

    expect(screen.queryByText("来源")).not.toBeInTheDocument();
  });

  it("「录入方式」始终展示系统记录的录入途径", () => {
    renderDrawer({ ...BASE_JOB, recognition_source: "粘贴文本识别" });

    expect(screen.getByText("粘贴文本识别")).toBeInTheDocument();
  });
});

it("marks the job from the drawer and loads its linked progress", async () => {
  trackerMocks.listTracksPage.mockReset().mockResolvedValueOnce({ items: [], total: 0 });
  const result = {
    job_id: BASE_JOB.id,
    status: JOB_STATUS_APPLIED,
    updated_at: BASE_JOB.updated_at,
    marked: true,
    updated_queue: false,
    updated_apply_record: false,
    track_id: 7,
    created_track: true,
  };
  vi.mocked(markAppliedJob).mockResolvedValueOnce(result);
  const onAppliedChanged = vi.fn((change: JobAppliedStatusResult) => {
    trackerMocks.listTracksPage.mockResolvedValue({ items: [{ id: result.track_id }], total: 1 });
    view.updateJob({ ...BASE_JOB, status: change.status, updated_at: change.updated_at });
  });
  const view = renderDrawer(BASE_JOB, onAppliedChanged);
  await screen.findByRole("button", {
    name: (name) => name.includes(t("jobDetail.action.addTrack")),
  });
  fireEvent.click(screen.getByRole("button", { name: t("jobTable.markApplied.action") }));

  expect(await screen.findByRole("button", { name: t("jobTable.revert.action") })).toBeVisible();
  expect(
    await screen.findByRole("button", {
      name: (name) => name.includes(t("jobDetail.action.viewTrack")),
    }),
  ).toBeVisible();
  expect(markAppliedJob).toHaveBeenCalledWith(BASE_JOB.id);
  expect(onAppliedChanged).toHaveBeenCalledWith(result);
  expect(trackerMocks.listTracksPage).toHaveBeenCalledTimes(2);
});
