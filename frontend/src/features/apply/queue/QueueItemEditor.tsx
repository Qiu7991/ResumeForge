// SPDX-License-Identifier: Apache-2.0
/**
 * 编辑某条队列条目的招呼语与简历；招呼语可先按岗位生成一版再改。
 * （自 ApplyQueuePanel 拆出，逐字搬运，行为等价；App.useApp() 原本就在本组件内调用。）
 *
 * T30：简历下拉换成 `useResumeRefSelect`——**一个下拉、两组选项**（内部简历 / 外部简历），
 * 外部项带 PDF/DOCX 徽标，与提醒关联简历（R14）同一口径。值域是复合串
 * `internal:12` / `external:7`（两张表 id 会撞号，裸数字分不清来源），提交时用
 * `resumeRefIds` 拆回 `resume_id` / `external_resume_id` 两个互斥字段。
 */
import { App, Button, Form, Modal, Select, Space } from "antd";
import { useEffect, useRef, useState } from "react";
import { updateQueueItem } from "../../../api/apply";
import { getApplyGreetingImage } from "../../../api/applyExtras";
import { getResume } from "../../../api/resumes";
import AbortButton from "../../../components/common/AbortButton";
import { attachAiTaskUi, cancelAiTaskEntry, startAiTask } from "../../../utils/aiTaskEntry";
import {
  GREETING_PREVIEW_TASK_KIND,
  beginGreetingPreviewRequest,
  clearGreetingPreviewDraft,
  clearGreetingPreviewResult,
  getGreetingPreviewResult,
  readGreetingPreviewDraft,
  subscribeGreetingPreviewResult,
  writeGreetingPreviewDraft,
} from "../greetingPreviewStore";
import { useApi } from "../../../hooks/useApi";
import { useResumeRefSelect } from "../../../hooks/useResumeRefSelect";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import { HintedTextArea } from "../../../components/common/MaxLengthHint";
import type { ApplyGreetingImage, ApplyQueueItem } from "../../../types";
import { GREETING_IMAGE_MAX_FALLBACK } from "../../../types";
import { encodeResumeRef, resumeRefIds, resumeRefValue } from "../../../types/resumeRef";
import GreetingImagePicker from "../GreetingImagePicker";
import { GreetingTemplatePicker } from "./GreetingTemplatePicker";
import ResumeFitHint from "../insights/ResumeFitHint";
import QueueItemJobDescription from "./QueueItemJobDescription";

/** 从 v2 简历文档里取项目名（`projects` 分区每个条目的 `name` 字段）。 */
function projectNamesOf(content: unknown): string[] {
  const sections = (content as { sections?: Array<Record<string, unknown>> } | null)?.sections;
  if (!Array.isArray(sections)) return [];
  const projectSection = sections.find((section) => section?.key === "projects");
  const entries = (projectSection?.entries as Array<Record<string, unknown>> | undefined) ?? [];
  const names: string[] = [];
  for (const entry of entries) {
    const items = (entry?.items as Array<Record<string, unknown>> | undefined) ?? [];
    for (const item of items) {
      if (item?.key === "name" && typeof item.value === "string" && item.value.trim()) {
        names.push(item.value.trim());
      }
    }
  }
  return names;
}

/** 编辑表单的形状：招呼语、简历（复合值），以及 T8 的「这一条的配图」。 */
interface EditorValues {
  greeting: string;
  /** `internal:12` / `external:7`；空 = 按默认规则为该岗位找简历。 */
  resume_ref?: string;
  image_ids?: number[];
}

interface EditorProps {
  item: ApplyQueueItem;
  onClose: () => void;
  onSaved: () => void;
}

export function QueueItemEditor(props: EditorProps) {
  const { id, job_id: jobId } = props.item;
  return <QueueItemEditorForm key={`${id}:${jobId ?? ""}`} {...props} />;
}

function QueueItemEditorForm({ item, onClose, onSaved }: EditorProps) {
  const { message } = App.useApp();
  // 本组件用模块级 t()：必须订阅语言变化，否则切语言后弹窗停在旧文案。
  useLocale();
  const [form] = Form.useForm<EditorValues>();
  // 简历下拉（T30）：并行查内部 / 外部两端、分组显示，编辑器挂载即打开，
  // 挂载时回查已选值并预拉第一页候选。
  const resumeSelect = useResumeRefSelect();
  // T8：配图候选与上限来自接口（上限的权威值在后端 attachments，不在前端写死）。
  const { data: imageData } = useApi<ApplyGreetingImage>(getApplyGreetingImage, []);
  /**
   * 招呼语预览是**服务端任务**（Q-10）：关掉弹窗也继续跑，回来时结果经
   * `greetingPreviewStore` 回填。`generating` = "这一次还没落地"（按钮据此显示「停止」）。
   */
  const [generating, setGenerating] = useState(false);
  const [taskKey, setTaskKey] = useState<string | null>(null);
  const taskKeyRef = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  // 这条招呼语第 3 句讲哪个项目：有全项目简历时，自动挑未必合心意（例如总是挑到 AIGC），
  // 这里给一个显式选择。只影响这次生成，不写回简历。
  const watchedResumeRef = Form.useWatch("resume_ref", form) as string | undefined;
  const { resume_id: currentResumeId } = resumeRefIds(watchedResumeRef);
  const projectResumeId = watchedResumeRef === undefined ? item.resume_id : currentResumeId;
  const { data: projectCandidates, loading: projectsLoading } = useApi(
    async () => {
      if (projectResumeId == null) return;
      const resume = await getResume(projectResumeId);
      return { resumeId: projectResumeId, names: projectNamesOf(resume?.content) };
    },
    [projectResumeId],
    { enabled: projectResumeId != null, refreshOnRequest: false },
  );
  const projects =
    projectCandidates?.resumeId === projectResumeId ? (projectCandidates?.names ?? []) : [];
  const [selectedProject, setSelectedProject] = useState<{ resumeId: number; name: string }>();
  const focusProject =
    selectedProject?.resumeId === projectResumeId && projects.includes(selectedProject?.name ?? "")
      ? selectedProject?.name
      : undefined;
  // 表达视角：同样只影响这次生成、不写回简历。默认 undefined = 交给后端按 JD 判断。
  const [angle, setAngle] = useState<string | undefined>(undefined);

  // 打开时先落记录里的值，再用**未提交的草稿**覆盖：切页回来时用户刚改的那一版才是他要的。
  //
  // 这是"与外部存储同步"，不是从 props/state 派生的值；这里写的是 antd 的 Form 实例而不是
  // React state，所以 `react-hooks/set-state-in-effect` 不会报（规则只拦 useState 的级联渲染）。
  useEffect(() => {
    form.setFieldsValue({
      greeting: item.greeting,
      resume_ref: resumeRefValue(item),
      // 行内配图（T8）：空数组就是"没单独选"（保存时原样回传，后端照旧存空）。
      image_ids: item.image_ids ?? [],
    });
    const saved = readGreetingPreviewDraft();
    // 只认这一条条目的草稿：换一条条目时把上一条的招呼语搬过来是改错数据。
    if (saved?.itemId === item.id && (saved.jobId == null || saved.jobId === item.job_id)) {
      form.setFieldsValue({ greeting: saved.greeting, resume_ref: saved.resumeRef });
    }
  }, [form, item]);

  useEffect(() => {
    // 已选简历的保显示：按复合值回查补进候选（外部简历同样回查），拿不到就退回记录上的
    // 名字快照，再预拉第一页候选。
    void resumeSelect.ensure(resumeRefValue(item), item.resume_title);
    void resumeSelect.reload();
    // 编辑目标在本组件生命周期内不变，只在挂载时执行一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 用户改过的招呼语 / 简历选择落草稿：切页回来能接上（全空不写，免得清掉刚恢复的内容）。 */
  const persistDraft = () => {
    const values = form.getFieldsValue(["greeting", "resume_ref"]);
    if (!values.greeting && !values.resume_ref) return;
    writeGreetingPreviewDraft({
      itemId: item.id,
      jobId: item.job_id ?? undefined,
      greeting: values.greeting ?? "",
      resumeRef: values.resume_ref ?? "",
    });
  };

  /** 结果落地：填回招呼语输入框，并按来源给一句不同的提示。 */
  const applyTaskResult = () => {
    if (item.job_id == null) return;
    const result = getGreetingPreviewResult(item.id, item.job_id);
    if (!result) return;
    clearGreetingPreviewResult(result);
    setGenerating(false);
    taskKeyRef.current = null;
    setTaskKey(null);
    if (result.source === "no_resume") {
      message.warning(t("applyQueue.toast.greetingNoResume"));
      return;
    }
    if (result.source === "default" && result.error) {
      message.warning(result.error);
      return;
    }
    if (!result.greeting) return;
    form.setFieldValue("greeting", result.greeting);
    persistDraft();
    message.success(
      result.source === "generated"
        ? t("applyQueue.toast.greetingGenerated")
        : t("applyQueue.toast.greetingDefault"),
    );
  };

  // 结果回调每一帧都可能是新的（它读的是当帧的 form / item）：用 ref 转交，订阅只挂一次。
  const resultHandlerRef = useRef(applyTaskResult);
  useEffect(() => {
    resultHandlerRef.current = applyTaskResult;
  });
  useEffect(() => {
    const consume = () => resultHandlerRef.current();
    const unsubscribe = subscribeGreetingPreviewResult(consume);
    consume();
    return unsubscribe;
  }, []);

  // 在跑任务时声明"界面正开着"：完成提醒不再弹居中弹窗（结果已经填在输入框里）。
  useEffect(() => {
    if (!taskKey) return undefined;
    return attachAiTaskUi(taskKey);
  }, [taskKey]);

  /**
   * 按岗位生成一版招呼语。
   *
   * 起的是**服务端任务**：关掉这页也继续跑，回来时结果经 `greetingPreviewStore` 回填。
   * 失败与取消没有结果要交回，只把按钮的忙碌态收起来（取消时服务端已停下模型调用）。
   */
  const generateGreeting = async () => {
    // 先落到局部常量：闭包里读 `item.job_id` 会丢掉上面的判空收窄（TS 不跨回调保留）。
    const jobId = item.job_id;
    if (jobId == null || generating) return;
    const { resume_id: resumeId } = resumeRefIds(form.getFieldValue("resume_ref"));
    const previousGreeting = String(form.getFieldValue("greeting") ?? "").trim();
    setGenerating(true);
    try {
      const started = await startAiTask({
        kind: GREETING_PREVIEW_TASK_KIND,
        payload: {
          job_id: jobId,
          item_id: item.id,
          ...(resumeId != null ? { resume_id: resumeId } : {}),
          ...(focusProject ? { focus_project: focusProject } : {}),
          ...(angle ? { angle } : {}),
          ...(previousGreeting ? { previous_greeting: previousGreeting } : {}),
        },
        label: t("applyQueue.task.greetingLabel", { title: item.job_title || "" }),
        onFinished: (task) => {
          if (task.status === "completed") return;
          setGenerating(false);
          taskKeyRef.current = null;
          setTaskKey(null);
          if (task.status === "failed") {
            message.error(task.error || t("applyQueue.toast.greetingFailed"));
          }
        },
      });
      beginGreetingPreviewRequest(started.id, { itemId: item.id, jobId });
      taskKeyRef.current = started.key;
      setTaskKey(started.key);
    } catch (err) {
      setGenerating(false);
      message.error(
        err instanceof Error && err.message ? err.message : t("applyQueue.toast.greetingFailed"),
      );
    }
  };

  /** 停止：让**服务端**停下执行体，不只是收起转圈。 */
  const stopGreeting = async () => {
    const runningKey = taskKeyRef.current;
    if (!runningKey) return;
    try {
      await cancelAiTaskEntry(runningKey);
    } catch (err) {
      message.error(
        err instanceof Error && err.message ? err.message : t("applyQueue.toast.greetingFailed"),
      );
    } finally {
      taskKeyRef.current = null;
      setTaskKey(null);
      setGenerating(false);
    }
  };

  const save = async () => {
    const values = await form.validateFields();
    // 复合值 → 两个互斥的 id 字段。**两个键都要给**：只给外部 id 会让库里已存的内部 id
    // 留着，合并后变成"两个都关联"（后端 422）；两键都给 null 才是"改回默认"。
    const ids = resumeRefIds(values.resume_ref);
    setSaving(true);
    try {
      const greeting = values.greeting ?? "";
      // 换简历时，只有「文案也跟着变了」（重新生成或手改）才算用户确认了眼前这段字；
      // 只是换了简历、文案原样带回来，仍然打回未确认，避免把对旧简历写的文案发出去。
      const resumeChanged =
        (ids.resume_id ?? null) !== (item.resume_id ?? null) ||
        (ids.external_resume_id ?? null) !== (item.external_resume_id ?? null);
      const greetingChanged = greeting !== item.greeting;
      const saved = await updateQueueItem(item.id, {
        greeting,
        // 保存 = 用户看过这段字：显式确认，批量生成的草稿也在这里转正。
        confirm_greeting: !(resumeChanged && !greetingChanged),
        resume_id: ids.resume_id,
        external_resume_id: ids.external_resume_id,
        // 总是带上 `image_ids`（含空数组）：空数组的语义是"这条不单独选图"，
        // 后端必须能把它和"没提交这个字段"区分开——否则清空选择不生效。
        image_ids: values.image_ids ?? [],
      });
      if (values.greeting && saved.greeting_confirmed === false) {
        message.warning(t("applyQueue.toast.resumeChangedGreeting"));
      } else if (values.greeting) {
        // 「保存」就是这一步的确认动作：明确回执，用户才知道这条已经可以投了。
        message.success(t("applyQueue.toast.savedConfirmed"));
      } else {
        message.success(t("applyQueue.toast.updated"));
      }
      // 已经存进记录：草稿留着只会在下次打开时盖掉正式值。
      clearGreetingPreviewDraft();
      onSaved();
      onClose();
    } catch (err) {
      message.error(err instanceof Error ? err.message : t("applyQueue.toast.updateFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t("applyQueue.editor.title", {
        title: item.job_title || t("applyQueue.editor.untitledJob"),
      })}
      open
      onCancel={onClose}
      footer={null}
      mask={{ closable: false }}
      width={760}
    >
      <Form form={form} layout="vertical" onValuesChange={persistDraft}>
        {/* #15D 推荐简历：放在简历下拉**上方**——先看建议再选，比"选完再告诉你有更好的"顺手。
            `gain <= 0` 时组件自身不渲染，编辑器保持原样。 */}
        <ResumeFitHint
          queueId={item.id}
          onApply={(resumeId) => {
            // 推荐项一定是内部简历：复合值固定为 `internal:<id>`。
            const ref = encodeResumeRef({ kind: "internal", id: resumeId });
            form.setFieldValue("resume_ref", ref);
            // 把推荐项补进下拉候选，否则选择框里只会显示一个裸 id。
            void resumeSelect.ensure(ref);
          }}
        />
        <Form.Item
          name="resume_ref"
          label={t("applyQueue.detail.resume")}
          extra={t("applyQueue.editor.resumeHint")}
        >
          <Select
            allowClear
            placeholder={t("applyQueue.editor.resumePlaceholder")}
            {...resumeSelect.selectProps}
          />
        </Form.Item>
        {/* #14D：模板选择放在招呼语输入框**上方**——先挑模板再改，比"先手写再替换"顺手。
            没有模板时本组件自身不渲染，编辑器保持原样。 */}
        <GreetingTemplatePicker
          item={item}
          onApply={(text) => form.setFieldValue("greeting", text)}
        />
        <Form.Item
          label={t("applyQueue.editor.focusProject.label")}
          extra={t("applyQueue.editor.focusProject.hint")}
        >
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            loading={projectsLoading}
            disabled={projects.length === 0}
            value={focusProject}
            onChange={(name) =>
              setSelectedProject(
                name && projectResumeId != null ? { resumeId: projectResumeId, name } : undefined,
              )
            }
            placeholder={
              projects.length === 0
                ? t("applyQueue.editor.focusProject.empty")
                : t("applyQueue.editor.focusProject.placeholder")
            }
            options={projects.map((name) => ({ value: name, label: name }))}
          />
        </Form.Item>
        {/* 表达视角：同一个岗位可以从产品 / 开发自动化 / AIGC / 运营交付四种角度切入，
            选一个能明显改变第 3 句的落点；留空则让后端按 JD 自己判断。 */}
        <Form.Item
          label={t("applyQueue.editor.angle.label")}
          extra={t("applyQueue.editor.angle.hint")}
        >
          <Select
            allowClear
            aria-label={t("applyQueue.editor.angle.label")}
            value={angle}
            onChange={(value) => setAngle(value ?? undefined)}
            placeholder={t("applyQueue.editor.angle.placeholder")}
            options={[
              { value: "product", label: t("applyQueue.editor.angle.product") },
              { value: "dev_auto", label: t("applyQueue.editor.angle.devAuto") },
              { value: "aigc", label: t("applyQueue.editor.angle.aigc") },
              { value: "delivery", label: t("applyQueue.editor.angle.delivery") },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="greeting"
          label={t("applyQueue.detail.greeting")}
          extra={t("applyQueue.editor.saveConfirmHint")}
        >
          {/* 从招呼语标签点进来时光标直接落在这里；7–16 行自适应，长招呼语不用一直滚。 */}
          <HintedTextArea autoSize={{ minRows: 7, maxRows: 16 }} maxLength={1000} autoFocus />
        </Form.Item>
        {/* T8 行内覆盖：这一条岗位单独选图。留空 = 跟随设置里的默认图片——
            两者是不同状态，所以空槽明写"跟随默认"，不给"未选择"这种含糊说法。
            R21：这里只选"这一条要发的"，缩略图可点开灯箱、× 只移除不删库；
            删库入口只在投递设置里（`GreetingImageMultiSelect` 不渲染任何删除按钮）。 */}
        <Form.Item
          name="image_ids"
          label={t("applyQueue.image.editorLabel")}
          extra={t("applyQueue.image.editorExtra", {
            count: imageData?.max_count ?? GREETING_IMAGE_MAX_FALLBACK,
          })}
        >
          <GreetingImagePicker
            mode="multiple"
            maxCount={imageData?.max_count ?? GREETING_IMAGE_MAX_FALLBACK}
            maxImageBytes={imageData?.max_image_bytes}
            options={imageData?.options ?? []}
            placeholder={t("applyQueue.image.editorPlaceholder")}
            ariaLabel={t("applyQueue.image.editorLabel")}
          />
        </Form.Item>
      </Form>
      <QueueItemJobDescription jobId={item.job_id} />
      <Space>
        <Button onClick={() => void generateGreeting()} loading={generating}>
          {t("applyQueue.editor.generate")}
        </Button>
        {generating && <AbortButton onClick={() => void stopGreeting()} />}
        <Button type="primary" loading={saving} onClick={() => void save()}>
          {t("applyQueue.editor.saveConfirm")}
        </Button>
        <Button onClick={onClose}>{t("common.action.cancel")}</Button>
      </Space>
    </Modal>
  );
}
