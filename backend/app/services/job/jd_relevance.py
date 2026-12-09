# SPDX-License-Identifier: Apache-2.0
"""按岗位 JD 给简历里的项目排序：把最贴的那个摆到模型眼前。

**为什么需要这个模块**：招呼语只举 1 个项目，而模型对"排在前面的内容"有明显偏好
（上下文里同时有 9 个以上项目时尤其明显）。实测过一次真实事故：JD 要「大模型平台 +
具身智能」，模型却举了排在第一、篇幅最长的「AIGC 短视频」——因为那是它第一眼看到的。
提示词里的"挑选流程"是软约束，这里给一层**确定性排序**作为兜底：最相关的项目排到
「项目经历」板块最前面，并加一行标注告诉模型"第 3 句优先举这个"。

**边界**：只重排 markdown 文本里的展示顺序，不改简历数据、不改任何 id；
提示词里的挑选规则仍然保留（模型可以否决这个第一名，只要理由成立）。
"""

from __future__ import annotations

from typing import Any

__all__ = [
    "JOB_FAMILY_GUIDANCE",
    "infer_job_family",
    "reorder_projects_by_relevance",
]

#: 每个 JD 方向的能力词表。刻意用**具体名词**而不是泛词——"平台""能力"这类词
#: 到处都是，命中它们等于没命中，会把所有项目的分数抬平。
_JD_TOPIC_KEYWORDS: dict[str, tuple[str, ...]] = {
    "llm": (
        "大模型",
        "llm",
        "agent",
        "智能体",
        "prompt",
        "rag",
        "向量",
        "embedding",
        "function calling",
        "结构化输出",
        "工作流编排",
        "多模态",
    ),
    "embodied": (
        "具身智能",
        "机器人",
        "机械臂",
        "ros",
        "端侧",
        "嵌入式",
        "固件",
        "mcu",
        "esp32",
        "stm32",
        "传感器",
        "iot",
    ),
    "aigc": (
        "comfyui",
        "aigc",
        "文生图",
        "文生视频",
        "图生视频",
        "视频生成",
        "扩散",
        "lora",
        "出图",
        "成片",
        "动效",
        "渲染",
    ),
    "content": (
        "内容运营",
        "自媒体",
        "账号",
        "选题",
        "公众号",
        "头条",
        "爆款",
        "文案",
        "新媒体",
    ),
    "data": (
        "爬虫",
        "抓取",
        "数据清洗",
        "etl",
        "自动化脚本",
        "调度",
        "采集",
        "浏览器自动化",
        "playwright",
        "selenium",
    ),
    "web": (
        "前端",
        "全栈",
        "react",
        "vue",
        "next.js",
        "typescript",
        "javascript",
        "页面",
        "可视化",
        "组件",
        "接口开发",
    ),
    "testing": (
        "测试",
        "自动化测试",
        "用例",
        "回归",
        "性能测试",
        "稳定性",
        "缺陷",
    ),
    "product": (
        "产品",
        "需求分析",
        "需求梳理",
        "原型",
        "demo",
        "prd",
        "用户研究",
        "交互",
        "产品逻辑",
        "产品设计",
        "工作台",
        "工具产品",
        "迭代优化",
    ),
    "delivery": (
        "交付",
        "实施",
        "解决方案",
        "sop",
        "流程优化",
        "客户对接",
        "项目跟进",
        "上线验收",
        "赋能",
    ),
}

#: 岗位族 -> 项目叙述视角与第 4 句（工作方式）建议。
#:
#: 招呼语的第 3 句只讲一个项目，但"同一个项目"在不同岗位族里该突出的环节完全不同：
#: 产品岗要讲痛点与流程设计，开发岗要讲链路与容错，交付岗要讲对齐与 SOP。这里给
#: 模型一份**通用参考**（不是硬性事实），让它按岗位换视角，而不是所有岗位都复读同一套
#: 自动化测试或固定话术。内容刻意保持匿名类别描述，不出现任何真实项目名。
JOB_FAMILY_GUIDANCE: dict[str, str] = {
    "product": (
        "项目叙述视角：痛点洞察→流程与交互设计→可交互 Demo→迭代验证。"
        "第 4 句建议写如何把模糊需求拆成可验证的小步骤，并用原型或 Demo 快速对齐。"
    ),
    "aigc": (
        "项目叙述视角：工作流搭建→一致性与质量控制→稳定产出。"
        "第 4 句建议写如何用固定流程、检查点或反馈回路控制产出质量。"
    ),
    "content_ops": (
        "项目叙述视角：选题与对标→规范流程→复盘产出。"
        "第 4 句建议写如何用选题标准、发布流程和复盘指标持续优化内容。"
    ),
    "testing": (
        "项目叙述视角：边界用例→回归验证→问题定位。"
        "第 4 句建议写如何设计验证清单、复现问题并推动修复闭环。"
    ),
    "embedded": (
        "项目叙述视角：设备调试→通信与约束处理→稳定性验证。"
        "第 4 句建议写如何在资源受限或硬件不确定的条件下保证可验证的交付。"
    ),
    "delivery": (
        "项目叙述视角：需求对齐→方案落地→SOP 复用。"
        "第 4 句建议写如何梳理客户需求、推进上线验收并把过程沉淀成可复用流程。"
    ),
    "dev_auto": (
        "项目叙述视角：链路闭环→容错与约束机制→落地结果。"
        "第 4 句建议写如何拆解模块、处理异常边界并用自动化或测试保证交付质量。"
    ),
    "general": (
        "项目叙述视角：按 JD 最核心的职责选择最贴近的项目环节，说明背景、动作与结果。"
        "第 4 句写与这份岗位最匹配的工作方式，不套固定话术。"
    ),
}

#: 岗位族关键词。标题命中权重 ×3，正文命中权重 ×1。
_FAMILY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "product": (
        "产品专员",
        "产品经理",
        "产品助理",
        "产品",
        "需求分析",
        "需求梳理",
        "原型",
        "demo",
        "prd",
        "用户研究",
        "交互设计",
        "产品逻辑",
        "产品设计",
        "工作台",
        "工具产品",
        "迭代优化",
    ),
    "aigc": (
        "ai视频",
        "aigc",
        "comfyui",
        "文生图",
        "文生视频",
        "图生视频",
        "视频生成",
        "扩散模型",
        "lora",
        "出图",
        "成片",
        "动效",
        "渲染",
        "视频工作流",
    ),
    "content_ops": (
        "内容运营",
        "自媒体",
        "账号运营",
        "选题",
        "公众号",
        "头条",
        "爆款",
        "文案",
        "新媒体",
        "增长",
        "用户增长",
        "转化",
        "拉新",
        "留存",
        "社群",
        "私域",
        "内容策划",
    ),
    "testing": (
        "自动化测试",
        "测试工程师",
        "测试开发",
        "功能测试",
        "性能测试",
        "测试",
        "用例",
        "回归",
        "稳定性",
        "缺陷",
        "质量保障",
        "验证",
    ),
    "embedded": (
        "具身智能",
        "机器人",
        "机械臂",
        "ros",
        "端侧",
        "嵌入式",
        "固件",
        "mcu",
        "esp32",
        "stm32",
        "传感器",
        "iot",
        "硬件",
        "驱动",
    ),
    "delivery": (
        "交付",
        "实施",
        "解决方案",
        "sop",
        "流程优化",
        "客户对接",
        "项目跟进",
        "上线验收",
        "赋能",
    ),
    "dev_auto": (
        "ai全栈",
        "全栈",
        "agent开发",
        "ai应用开发",
        "大模型",
        "llm",
        "agent",
        "智能体",
        "prompt",
        "rag",
        "向量",
        "embedding",
        "function calling",
        "结构化输出",
        "工作流编排",
        "多模态",
        "爬虫",
        "抓取",
        "数据清洗",
        "etl",
        "自动化脚本",
        "调度",
        "采集",
        "浏览器自动化",
        "playwright",
        "selenium",
        "前端",
        "react",
        "vue",
        "next.js",
        "typescript",
        "javascript",
        "可视化",
        "组件",
        "接口开发",
        "python",
        "java",
        "后端",
        "开发",
        "自动化",
    ),
}

#: 同分时的优先顺序：越靠前越具体。例如「AI 视频开发」优先归 AIGC，
#: 「自动化测试开发」优先归测试，避免被泛化的「开发」抢走。
_FAMILY_ORDER: tuple[str, ...] = (
    "product",
    "aigc",
    "content_ops",
    "testing",
    "embedded",
    "delivery",
    "dev_auto",
)


def infer_job_family(job_payload_data: dict[str, Any] | None) -> str:
    """按岗位标题（×3）与 JD 正文（×1）推断岗位族。

    只做确定性的关键词计分，不调用模型；无法判断时返回 ``"general"``，让提示词
    回退到通用写法。标题权重更高，因为同一段 JD 正文可能同时提到测试、交付与开发，
    而标题通常才是这份岗位真正的职责。
    """
    if not isinstance(job_payload_data, dict):
        return "general"
    title = str(job_payload_data.get("title") or "").casefold()
    body = " ".join(
        str(job_payload_data.get(key) or "")
        for key in ("description", "requirements", "additional_info")
    ).casefold()
    if not title.strip() and not body.strip():
        return "general"

    best_family = "general"
    best_score = 0
    for family in _FAMILY_ORDER:
        words = _FAMILY_KEYWORDS[family]
        title_hits = sum(1 for word in words if word in title)
        body_hits = sum(1 for word in words if word in body)
        score = title_hits * 3 + body_hits
        # 严格大于：同分时保留顺序更靠前的更具体岗位族。
        if score > best_score:
            best_family = family
            best_score = score
    return best_family


def _jd_topics(job_payload_data: dict[str, Any] | None) -> set[str]:
    """从 JD 文本里识别它属于哪些能力方向（可多个）。"""
    if not job_payload_data:
        return set()
    blob = " ".join(
        str(job_payload_data.get(key) or "")
        for key in ("title", "description", "requirements", "additional_info")
    ).casefold()
    if not blob.strip():
        return set()
    return {
        topic for topic, words in _JD_TOPIC_KEYWORDS.items() if any(word in blob for word in words)
    }


def _score_project(name: str, body: str, topics: set[str]) -> int:
    """项目与 JD 方向的重合度：命中关键词数（项目名里命中权重更高）。"""
    if not topics:
        return 0
    name_text = str(name or "").casefold()
    body_text = str(body or "").casefold()
    score = 0
    for topic in topics:
        for word in _JD_TOPIC_KEYWORDS[topic]:
            if word in name_text:
                score += 3
            elif word in body_text:
                score += 1
    return score


def _project_blocks(lines: list[str], start: int, end: int) -> list[list[str]]:
    """把「项目经历」板块内部按 ``### `` 切成条目块。"""
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in lines[start:end]:
        if line.strip().startswith("### "):
            if current:
                blocks.append(current)
            current = [line]
        elif current:
            current.append(line)
        elif line.strip():
            current = [line]
    if current:
        blocks.append(current)
    return blocks


def reorder_projects_by_relevance(
    body: str, job_payload_data: dict[str, Any] | None, *, annotate_top: bool = True
) -> str:
    """把 Markdown 的「项目经历」按 JD 相关度重排，可附加招呼语提示。

    没有 JD、没有「项目经历」板块、或所有项目得分都为 0 时**原样返回**——
    没有依据时不做无意义的排序（乱排会让每次生成的项目顺序都不一样）。
    """
    topics = _jd_topics(job_payload_data)
    if not topics:
        return body

    lines = body.splitlines()
    start = None
    for index, line in enumerate(lines):
        if line.strip().startswith("##") and "项目经历" in line:
            start = index + 1
            break
    if start is None:
        return body
    # 板块结束位置：下一个**同级或更高级**的标题（`## `），不是 `### `（那是条目）。
    # 这里必须区分 "##" 与 "###"，否则条目会被当成板块边界，blocks 只剩空。
    end = len(lines)
    for index in range(start, len(lines)):
        stripped = lines[index].strip()
        if stripped.startswith("## ") or stripped == "##":
            end = index
            break

    blocks = _project_blocks(lines, start, end)
    if len(blocks) < 2:
        return body

    sep = "\n"
    scored: list[tuple[int, int, list[str]]] = []
    for order, block in enumerate(blocks):
        name = block[0].lstrip("#").strip()
        scored.append((_score_project(name, sep.join(block), topics), order, block))
    # 分数降序；同分保持原顺序（稳定排序，避免每次生成顺序都不一样）。
    scored.sort(key=lambda item: (-item[0], item[1]))
    if scored[0][0] <= 0:
        return body

    rebuilt: list[str] = []
    for rank, (_score, _order, block) in enumerate(scored):
        block_lines = list(block)
        if rank == 0 and annotate_top:
            block_lines.insert(1, "> （与本岗位 JD 最相关，第 3 句应优先举这个项目）")
        rebuilt.extend(block_lines)

    return sep.join([*lines[:start], *rebuilt, *lines[end:]])
