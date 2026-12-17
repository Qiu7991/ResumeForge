// SPDX-License-Identifier: Apache-2.0
/**
 * 「本次采集结果」面板（投递页 · 自动采集）：表格、导入按钮、逐条导入反馈、海投入队。
 *
 * ## 协议值不在这里
 *
 * `outcome` 的取值（`imported` / `duplicate` / `trashed` / `invalid` / `missing`）由后端
 * 返回，是**协议值**：`isProblemOutcome()` 与入队过滤都靠它们做判定，一个字都不能翻。
 * 这里只放它们的**显示文案**，在组件里以 `labelKey` 形式登记、使用处 `t()`。
 *
 * ## 为什么两条 `success` 结尾带「，」
 *
 * 成功提示是「一句结论 + 一颗跳转按钮」：结论与按钮之间必须有分隔符，而按钮是
 * ReactNode（i18n 没有富文本插值），拆成「前半句」+「，」再拼按钮会把标点留在代码里。
 * 因此把句尾的顿号并进这个 key，按钮另起一条 `…Action`。英文同理保留逗号+空格。
 *
 * ## `{summary}` 是另一条语言包拼出来的聚合账目
 *
 * 它来自 `features/apply/queue/bulkEnqueue.ts::bulkEnqueueSummary()`，分句与分隔符都在
 * `bulkEnqueue.*` 语言包里（2026-10-27 已迁移）。这里当参数接收，不重复存一份。
 */
const collectResult = {
  "collectResult.signal.direct": "业务/老板直招",
  "collectResult.signal.warning": "疑似刷活跃挂岗",
  "collectResult.signal.hr": "专职招聘",
  "collectResult.signal.only": "只看业务/老板直招（{count}）",
  "collectResult.signal.hide": "隐藏疑似刷活跃挂岗（{count}）",
  "collectResult.signal.poster": "发帖人 {name} · {title} · 活跃状态 {active}",
  "collectResult.signal.history": "首次采集 {date} · 共 {days} 天，采样 {count} 次",
  "collectResult.filter.keyword": "搜索岗位、公司或城市",
  "collectResult.emptySearch": "没有找到匹配的岗位",
  "collectResult.column.actions": "操作",
  "collectResult.action.inspect": "详情",
  "collectResult.action.discard": "淘汰",
  "collectResult.action.deleteSelected": "淘汰删除",
  "collectResult.action.confirmDelete": "淘汰 {count} 条",
  "collectResult.action.deleteHint": "岗位会移入回收站，可在回收站恢复",
  "collectResult.action.deleted": "已淘汰 {count} 个候选岗位",
  "collectResult.action.deleteFailed": "淘汰岗位失败，请重试",
  "collectResult.action.batchLimit": "一次最多处理 {limit} 个岗位，请减少选中的岗位",
  "collectResult.action.selectPriorities": "全选达标（{count}）",
  "collectResult.action.scoreSelected": "为选中评分（{count}）",
  "collectResult.action.scoreUnscored": "补评未评分（{count}）",
  "collectResult.action.scoreFailed": "评分启动失败，请重试",
  "collectResult.inspect.title": "岗位详情",
  "collectResult.inspect.import": "导入到岗位广场",
  "collectResult.inspect.score": "立即评分",
  "collectResult.inspect.discard": "淘汰（移入回收站）",
  "collectResult.inspect.jd": "完整 JD",
  "collectResult.inspect.jdEmpty": "暂未采到岗位详情",
  "collectResult.inspect.description": "岗位描述",
  "collectResult.inspect.requirements": "任职要求",
  "collectResult.inspect.additional": "其他信息",
  "collectResult.inspect.raw": "原始文本",
  "collectResult.review.title": "已导入 {count} 个岗位到岗位广场",
  "collectResult.review.hint": "前往岗位广场复核 JD 与公司信息，合适再加入投递台",
  "collectResult.review.open": "前往岗位广场复核",
  "collectResult.imported.openJob": "去岗位广场",
  "collectResult.title": "采集到的岗位",
  "collectResult.hint":
    "列出所有批次采集到、尚未导入岗位广场的岗位（含此前几轮）。仅勾选的会导入，其余保留在此供后续挑选。",
  "collectResult.hintCurrentTask": "可导入本轮新增和本轮扫到的待导入岗位。",
  "collectResult.emptyCurrentTask": "本轮没有待导入的岗位",
  "collectResult.empty": "还没有待导入的岗位（可能都已导入，或一条都没采到）",

  "collectResult.view.current": "本轮结果（{count}）",
  "collectResult.view.pending": "全部待导入（{count}）",
  "collectResult.view.eligiblePending": "待导入（{count}）",
  "collectResult.view.lowScore": "低分已过滤（{count}）",
  "collectResult.hintLowScore":
    "这些岗位已评出低分，不占用待导入。保留它们可避免下次重复采集和评分。调低最低匹配分可立即召回。",
  "collectResult.emptyLowScore": "没有低分已过滤的岗位",
  "collectResult.emptyCurrentLowScore":
    "本轮没有达到 {score} 分的岗位，其余 {count} 条低分已归入「低分已过滤」",
  "collectResult.view.imported": "已导入",
  "collectResult.sort.label": "待导入岗位排序",
  "collectResult.sort.latest": "最新采集",
  "collectResult.sort.score": "按匹配分",
  "collectResult.run.new": "本轮新增",
  "collectResult.run.existing": "原已在待导入",
  "collectResult.imported.hint": "已导入岗位广场的暂存记录；原岗位删除后移出暂存区即可重新采集。",
  "collectResult.imported.empty": "还没有已导入的暂存记录",
  "collectResult.imported.column.jobStatus": "岗位状态",
  "collectResult.imported.status.live": "在岗位广场",
  "collectResult.imported.status.orphaned": "原岗位已删",
  "collectResult.imported.deleteSelected": "移出暂存区",
  "collectResult.imported.deleteSelectedWithCount": "移出选中的 {count} 条",
  "collectResult.imported.cleanOrphaned": "清理 {count} 条孤立记录",
  "collectResult.imported.deleteSuccess": "已移出 {count} 条暂存记录",
  "collectResult.imported.deleteFailed": "移出暂存记录失败，请稍后重试",
  "collectResult.imported.footnote":
    "移出暂存区会进入回收站（可恢复），不影响岗位广场里仍在使用的正式岗位。",

  "collectResult.column.title": "岗位",
  "collectResult.column.location": "城市",
  "collectResult.column.salary": "薪资",
  "collectResult.column.collectedAt": "采集时间",
  "collectResult.column.queue": "投递台",
  "collectResult.cell.inQueue": "已在投递台",
  "collectResult.cell.notInQueue": "未入队",
  "collectResult.cell.manual": "手动添加",
  "collectResult.column.source": "原站",
  "collectResult.action.openSource": "查看",

  "collectResult.row.unknownTitle": "（未识别到岗位名）",
  "collectResult.row.unknownCompany": "（未识别到公司）",

  /** 逐条反馈里每种 outcome 的解释。键名是协议值（见文件头）。 */
  "collectResult.outcome.duplicate": "岗位广场里已经有这个岗位（已关联到已有那条，没有重复创建）",
  "collectResult.outcome.trashed":
    "岗位广场的「回收站」里已经有同名岗位——先去回收站恢复它，或彻底删除后再导入",
  "collectResult.outcome.invalid": "这条没有岗位名，成为不了一个正式岗位",
  "collectResult.outcome.missing": "这条候选已经不存在了（可能在别处被删掉）",

  /** 结算条标题。`import.noneAdded` 引用了这句话，两者措辞必须一致。 */
  "collectResult.problem.title": "有 {count} 个岗位没有新建（其余已处理）",

  "collectResult.import.label": "导入选中的岗位",
  "collectResult.import.labelWithCount": "导入选中的 {count} 个岗位",
  "collectResult.import.success": "已导入 {count} 个岗位到岗位广场，",
  "collectResult.import.successAction": "去岗位广场查看",
  "collectResult.import.noneAdded": "没有新增岗位，原因见「有 {count} 个岗位没有新建」提示",
  "collectResult.import.failed": "导入失败",

  "collectResult.backfillCompany.label": "补全公司全名（{count}）",
  "collectResult.backfillCompany.tooltip":
    "BOSS 详情页只给了品牌简称时，逐条打开详情页抓工商全名；勾选且需要补全的候选优先，一次最多 200 条。",
  "collectResult.backfillCompany.started": "已开始补全 {count} 个公司全名，",
  "collectResult.backfillCompany.failed": "补全公司全名失败，请稍后重试",
  "collectResult.backfillCompany.action": "去投递台查看进度",

  "collectResult.queue.tooltip":
    "海投模式：先导入岗位广场，再直接加入投递队列（未分析的岗位会跳过确认直接入队，投递前仍会核对准入）",
  "collectResult.queue.label": "导入并加入投递队列",
  "collectResult.queue.aria": "导入选中的 {count} 个岗位并加入投递队列",
  "collectResult.queue.nothingToQueue": "没有可加入投递队列的岗位（选中项没有成功导入岗位广场）",
  "collectResult.queue.success": "已导入 {count} 个岗位，{summary}，",
  "collectResult.queue.successAction": "去投递队列查看",
  "collectResult.queue.failed": "导入并加入投递队列失败",

  "collectResult.action.selectAll": "全选",
  "collectResult.action.clearSelection": "清空选择",
  "collectResult.footnote": "导入后到「投递队列」把想要的岗位排进去，再点开始投递。",
} as const;

export default collectResult;
