// SPDX-License-Identifier: Apache-2.0
/**
 * 采集页签里的采集条件表单、采集账目提示与历史条件下拉标签。
 *
 * 覆盖 `features/apply/collect/` 下的 `CollectConfigForm`、`CollectOutcomeAlerts`
 * 与 `collectConfigHistory`；「按招聘网站的条件筛」那一块仍由 `collectFilters` 包负责。
 */
const applyCollect = {
  "applyCollect.field.source": "采集来源",
  "applyCollect.source.search": "关键词搜索",
  "applyCollect.source.interest": "我的感兴趣",
  "applyCollect.source.interestSync": "我的感兴趣（BOSS 收藏同步）",
  "applyCollect.interest.advanced": "高级设置（翻页与限速）",
  "applyCollect.interest.browserRequired": "请先在上方启动浏览器，再开始采集。",
  "applyCollect.interest.batchLimitHint":
    "「只看最新 N 个收藏」大于 0 时，本轮上限取两项中的较小值。",
  "applyCollect.interestRecords.title": "同步记录",
  "applyCollect.interestRecords.emptyPage": "本页暂无收藏同步记录",
  "applyCollect.field.interestScanLimit": "只看最新 N 个收藏",
  "applyCollect.hint.interestScanLimit": "从最新收藏开始，跳过的也计入。填 0 则按翻页上限查看。",
  "applyCollect.field.interestMaxPages": "感兴趣翻页上限（页）",
  "applyCollect.hint.interestMaxPages": "每页固定 15 条；10 页约 150 条。",
  "applyCollect.group.search": "搜索条件",
  "applyCollect.group.rhythm": "采集节奏",
  "applyCollect.group.searchHint":
    "关键词与城市至少填一个；结果先落到「采集记录」，勾选后才进岗位广场。",
  "applyCollect.group.rhythmHint": "间隔太短更容易被限流；抖动让请求间隔不那么规律。",
  "applyCollect.field.history": "历史条件",
  "applyCollect.unit.perBatch": "条 / 批",
  "applyCollect.unit.seconds": "秒",
  "applyCollect.footer.summary":
    "预计 {count} 条 · 间隔 {interval} ± {jitter} 秒 · 约 {minutes} 分钟",
  "applyCollect.filters.selected": "已选 {count} 项",
  "applyCollect.flow.summary": "采集结果 → 导入岗位 → 加入投递队列",
  "applyCollect.flow.instructions": "查看说明",
  "applyCollect.field.keywords": "关键词",
  "applyCollect.hint.keywords": "最多 10 个；与城市至少要填一个。",
  "applyCollect.placeholder.keywords": "例如：市场营销、财务会计",
  "applyCollect.field.city": "城市",
  "applyCollect.placeholder.city": "例如：北京",
  "applyCollect.field.perTaskLimit": "单批上限",
  "applyCollect.field.intervalSeconds": "岗位间隔（秒）",
  "applyCollect.field.jitterSeconds": "随机抖动（秒）",
  "applyCollect.rhythm.summary": "间隔 {interval} 秒 · 抖动 {jitter} 秒 · 约 {minutes} 分钟",
  "applyCollect.rhythm.adjust": "调整",
  "applyCollect.rhythm.collapse": "收起",
  "applyCollect.field.saveSamples": "保存本次抓到的站点原文（用于排查解析问题）",
  "applyCollect.hint.saveSamples":
    "会保存搜索与详情两个接口的响应原文；只存到本机 backend/data/captures/，不进仓库、不进备份。",
  "applyCollect.action.save": "保存条件",
  "applyCollect.action.start": "开始采集",
  "applyCollect.history.keywordSeparator": "、",
  "applyCollect.history.noKeywords": "无关键词",
  "applyCollect.history.noCity": "无城市",
  "applyCollect.outcome.listSeparator": "、",
  "applyCollect.outcome.interest.invalid": "已跳过 {count} 条失效岗位",
  "applyCollect.outcome.interest.completed":
    "{status} · 查看 {scanned} 个收藏 · 新暂存 {added} 个 · 原已在待导入 {pending} 个 · 已在岗位广场 {existing} 个。请在下方「本轮结果」处理待导入岗位。",
  "applyCollect.outcome.interest.atLeast": "至少 {count}",
  "applyCollect.outcome.interest.detailMissing": "有 {count} 个岗位未能采到详情",
  "applyCollect.outcome.interest.scan":
    "本轮查看了 {scanned} 个收藏岗位，其中 {known} 个之前已经采集过（不再重复入库）",
  "applyCollect.outcome.interest.scanHint": "调小「只看最新 N 个收藏」可减少查看的收藏。",
  "applyCollect.outcome.interest.scanWithTrashed":
    "本轮查看了 {scanned} 个收藏岗位，已跳过 {known} 个已采集岗位和 {trashed} 个回收站岗位",
  "applyCollect.outcome.trashed": "已自动跳过回收站中的 {count} 个岗位",
  "applyCollect.outcome.pagination.title":
    "后面的页与前面的结果完全重复，已在第 {page} 页提前停止翻页",
  "applyCollect.outcome.pagination.description":
    "该条件下的岗位可能就这么多，或者大多已经采集过。想采更多：换关键词 / 城市，或放宽筛选条件后再跑一次。",
  "applyCollect.outcome.unmapped.title": "以下条件未生效",
  "applyCollect.outcome.unmapped.description":
    "这批采集里，{conditions} 无法映射到该站点的查询参数，因此没有按它们筛选；结果里可能包含不满足这些条件的岗位。关键词、城市与翻页正常生效。",
  "applyCollect.outcome.siteFiltered.appliedTitle":
    "招聘网站已按这些条件筛掉不符合的岗位：{conditions}",
  "applyCollect.outcome.siteFiltered.unappliedTitle": "有筛选条件没能生效",
  "applyCollect.outcome.siteFiltered.unappliedDescription":
    "这些条件本次没有生效：{conditions}——编码没能在站点当前的清单里核对上，所以没有发出去（发一个对不上的编码， 网站会照常返回结果，你会以为筛过了）。点上面「重新读取」刷新清单后再试。",
  "applyCollect.outcome.siteFiltered.appliedDescription":
    "网站在搜索时就完成了这些筛选，所以结果里不会有不符合的岗位。",
} as const;

export default applyCollect;
