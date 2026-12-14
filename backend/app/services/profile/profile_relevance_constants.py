# SPDX-License-Identifier: Apache-2.0
"""岗位相关性筛选使用的常量和不可变结果类型。"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

# 这些上限是"一份简历"的候选上限，不是资料库的存储上限。
SECTION_LIMITS = {
    # 13 个大字段里"多条"的 11 个（基本信息 / 个人总结是单例，不进列表循环，计划 §6.3）。
    # 旧六分区的名额保持改造前的对应值；学术/科研/知识产权/证书各 20。
    "educations": 2,
    "experiences": 3,
    "campus_experiences": 2,
    "projects": 3,
    "skills": 14,
    "awards": 3,
    "publications": 20,
    "research_projects": 20,
    "patents": 20,
    "credentials": 20,
    # 语言能力从专业技能拆回独立后单列名额（R-72/§6.3）；仍受总预算控制。
    "languages": 20,
}

# 自建大字段的定义在库里，不能预先枚举；每个自建分区同样 20 条（§6.3）。
CUSTOM_SECTION_LIMIT = 20


def is_custom_section_key(key: str) -> bool:
    """自建大字段的分区键固定为 custom:<section_id>（契约 §2.1）。"""
    return str(key).startswith("custom:")


def section_limit(key: str) -> int:
    """某分区的候选名额：内置 13 项查表，自建分区统一 20（未知 key 也按 20 兜底）。"""
    return SECTION_LIMITS.get(str(key), CUSTOM_SECTION_LIMIT)


# 补充事实的候选 section 白名单（灵活化契约 §5）。
# STANDALONE：原样作为新键加入候选资料；MERGED：并进既有栏目（复用既有输出 schema）。
FACT_STANDALONE_SECTIONS: tuple[str, ...] = (
    "publications",
    "research_projects",
    "patents",
    "credentials",
)
FACT_MERGED_SECTIONS: tuple[str, ...] = (
    "work_projects",
    "practices",
    "awards",
    "skills",
    "trainings",
)
# 补充事实 section → 候选资料的既有栏目。作品/培训都并进 projects（项目内容/编辑器复用），
# 实践并进 experiences，荣誉并进 awards，语言并进 skills；"九个 section"对外仍是事实
# 快照的完整形状，候选链路只认这张表，不写第二套映射。
FACT_MERGE_TARGETS: dict[str, str] = {
    "work_projects": "projects",
    "practices": "experiences",
    "awards": "awards",
    "skills": "skills",
    "trainings": "projects",
}
FACT_SECTION_KEYS: tuple[str, ...] = FACT_STANDALONE_SECTIONS + FACT_MERGED_SECTIONS

SECTION_PRIMARY_FIELDS = {
    "educations": "school",
    "experiences": "company",
    "campus_experiences": "organization",
    "projects": "name",
    "skills": "name",
    "awards": "name",
    # 补充事实主字段：论文/专利用标题，科研/证照用名称（映射后候选的键名）。
    "publications": "title",
    "research_projects": "name",
    "patents": "title",
    "credentials": "name",
    # v3 新增大字段：语言条目的身份字段就是语言名（R-72 映射 name=语言）。
    "languages": "language",
}

# 岗位方向词只用于低权重的语义补充；硬技能仍然优先使用 JD 技能解析结果。
#
# 键名是内部标识，会原样进「生成说明」的「岗位方向判断为「X」」。所以新增方向时必须
# 同时登记 DOMAIN_LABELS，否则用户会看到「it_support」这种机器名（2026-11-10 实测）。
DOMAIN_LABELS: dict[str, str] = {
    "ai_algorithm": "AI / 算法",
    "backend": "后端",
    "frontend_client": "前端 / 客户端",
    "data": "数据",
    "product_operations": "产品 / 运营",
    "testing": "测试",
    "it_support": "IT 运维 / 技术支持",
}

DOMAIN_SIGNALS: dict[str, tuple[str, ...]] = {
    "ai_algorithm": (
        "算法",
        "机器学习",
        "深度学习",
        "自然语言处理",
        "计算机视觉",
        "大模型",
        "LLM",
        "AIGC",
        "RAG",
        "AI Agent",
        "智能体",
        "推荐系统",
        "多模态",
        "模型训练",
        "推理",
    ),
    "backend": (
        "后端",
        "服务端",
        "微服务",
        "分布式",
        "高并发",
        "接口开发",
        "服务开发",
        "数据库",
        "系统设计",
    ),
    "frontend_client": (
        "前端",
        "客户端",
        "移动端",
        "桌面端",
        "Web 开发",
        "界面开发",
        "交互开发",
    ),
    "data": (
        "数据分析",
        "数据工程",
        "数据挖掘",
        "商业分析",
        "指标体系",
        "数据可视化",
    ),
    "product_operations": (
        "产品经理",
        "产品运营",
        "用户研究",
        "需求分析",
        "竞品分析",
        "活动策划",
        "内容运营",
        "增长运营",
        "用户增长",
    ),
    "testing": ("测试开发", "软件测试", "自动化测试", "质量保证", "测试工程师"),
    # IT 运维 / 技术支持方向（2026-11-10 补）。
    # 为什么必须单独成域：这类 JD 的硬信号常常只有「熟悉 Windows 与主流操作系统的
    # 使用与维护」「能独立排查局域网与设备故障」，而资料里的对应证据是「自己搭过旁路由 /
    # 反代 / 自托管服务 / 装过系统」。此前没有这个域，`build_job_focus` 抽不到任何方向，
    # 全部项目打 0 分，候选被整体筛空——用户看到的「AI 生成内容很少」就是这么来的。
    # 这里只放**这个岗位专属**的信号词：Linux / Windows / Docker 这类通用词留给
    # SKILL_DOMAIN_HINTS，否则几乎每份技术 JD 都会命中、把无关岗位也拉进本域。
    "it_support": (
        "技术支持",
        "IT 支持",
        "IT 运维",
        "桌面运维",
        "桌面支持",
        "helpdesk",
        "办公终端",
        "办公设备",
        "网络设备",
        "局域网",
        "机房",
        "IT 资产",
        "信息化系统",
        "系统维护",
        "故障排除",
        "内部员工",
    ),
}

# 这类词能强化已经识别出的方向，但过于宽泛，不能单独把 JD 归到某个方向。
DOMAIN_CONTEXT_SIGNALS: dict[str, tuple[str, ...]] = {
    "product_operations": ("活动", "内容", "推广", "公众号", "宣传", "协作"),
    # IT 支持岗的证据词（2026-11-10 补）：只在本域已被判定后加分，不进 DOMAIN_SIGNALS，
    # 所以不会把「神经网络 / 推荐系统」误判成 IT 岗。
    #
    # 为什么需要这组词：这类 JD 的硬信号是「维护 Windows / 排查局域网 / 修计算机硬件」，
    # 而资料里的证据写的是「搭旁路由 / 部署自托管服务 / 打板调硬件」——两边**不同字**。
    # 没有这些弱信号时，用户整台自托管机器和毕设硬件项目在识别出方向后会被严格筛掉
    # （0 分条目一律丢弃），生成的简历因此只剩教育背景：这就是「AI 生成内容很少」的根因。
    #
    # 选词纪律：只收 IT 支持岗真的会做的事，且**不收会误命的泛词**——
    # 「路由」会命中「API 路由」、「配置 / 系统 / 终端」在几乎所有技术项目里都有，
    # 收进来等于把前端项目也拉进候选。冒烟用 `python -I /tmp/diag_consumed.py` 复核。
    "it_support": (
        # 网络
        "局域网",
        "网络设备",
        "路由器",
        "旁路由",
        "交换机",
        "机房",
        "VPS",
        "自托管",
        "NAS",
        "Samba",
        # 系统与服务
        "Docker",
        "nginx",
        "Caddy",
        "UFW",
        "fail2ban",
        "虚拟机",
        "部署",
        "Linux",
        "Windows",
        # 计算机硬件（JD 第一条职责："计算机硬件、网络设备及办公终端"）
        "硬件",
        "PCB",
        "打板",
        "原理图",
        "传感器",
        "固件",
        "外设",
        "焊接",
        "装机",
        # 服务与资产管理
        "IT 资产",
        "办公终端",
        "办公设备",
        "备份",
        "技术支持",
        "故障",
        "沟通协调",
    ),
}

# 当 JD 没有明确写出某个技能，但岗位方向很明确时，用于给技能一个较小的
# 先验分数。这里只放常见类别，不会压过 JD 中的直接技能命中。
SKILL_DOMAIN_HINTS: dict[str, tuple[str, ...]] = {
    "ai_algorithm": (
        "Python",
        "PyTorch",
        "TensorFlow",
        "机器学习",
        "深度学习",
        "NLP",
        "LLM",
        "大模型",
        "Transformer",
        "RAG",
    ),
    "backend": (
        "Python",
        "Java",
        "Go",
        "C++",
        "FastAPI",
        "Django",
        "Spring Boot",
        "MySQL",
        "Redis",
        "Docker",
        "Linux",
    ),
    "frontend_client": (
        "JavaScript",
        "TypeScript",
        "React",
        "Vue",
        "Flutter",
        "Electron",
        "CSS3",
        "HTML5",
    ),
    "data": (
        "Python",
        "SQL",
        "MySQL",
        "Spark",
        "Flink",
        "数据分析",
        "数据挖掘",
    ),
    "product_operations": (
        "用户研究",
        "活动策划",
        "内容运营",
        "Excel",
        "Figma",
        "数据分析",
    ),
    "testing": ("Python", "Java", "Selenium", "自动化测试", "接口测试"),
    # IT 支持岗认的技能：操作系统与网络是硬要求，Linux/Docker/自托管是加分证据。
    # 这些词在 JD 里未必写成"技能"，但方向已明确时给它们一点先验分，
    # 让"装系统 / 配网络 / 部署服务"这类资料条目排到候选前面。
    "it_support": (
        "Linux",
        "Windows",
        "操作系统",
        "计算机网络",
        "Docker",
        "Nginx",
        "Shell",
        "Python",
        "硬件",
        "网络",
    ),
}

_TITLE_SPLIT_RE = re.compile(r"[\s\-_/|,，、；;（）()：:]+")
_ASCII_TERM_RE = re.compile(r"[A-Za-z]")
_LIST_DETAIL_FIELDS = ("courses", "achievements", "description", "highlights")
_OPTIONAL_TOP_LEVEL_FIELDS = ("summary", "github", "personal_website", "target_city")
_LLM_PROFILE_FIELDS = (
    "target_city",
    "job_intent",
    "summary",
    # GitHub / 个人主页是用户主动填写的公开作品链接，本来就是放简历用的——
    # 不属于身份敏感字段（与电话/邮箱/身份证不同），要随候选资料提供给模型。
    "github",
    "personal_website",
    "educations",
    "experiences",
    "campus_experiences",
    "projects",
    "skills",
    "awards",
    # 补充事实（A3）的独立 section。它们**只在本次候选真的带上这些 section 时才出现**
    # （见 build_llm_profile_prompt_data 的跳过规则）：没有新事实时提示词结构与改动前
    # 逐字节一致，旧请求/旧备份不受影响。
    *FACT_STANDALONE_SECTIONS,
    # v3 新增大字段：语言能力进模型素材（R-73 要求模型知道有语言，纸面再映射 skills）。
    "languages",
    # v3 新增基本信息的合法素材字段。**只增不改**：旧资料没有这些值时不出现，
    # 因此默认组在"新字段全空"时的模型输入仍是改造前基线（C1/R-31）。
    "portfolio_url",
    "political_status",
    "driver_license",
    "available_date",
)
_MIN_PROFILE_CONTEXT_CHARS = 1_000
_REFERENCE_SECTIONS = ("educations", "experiences", "campus_experiences", "projects")
_REFERENCE_CONTENT_KEY = "_reference_content"
_REFERENCE_FILE_KEY = "_reference_file_name"
_REFERENCE_EXCERPT_MAX_CHARS = 1_800
_REFERENCE_FACT_MAX_CHARS = 320
_REFERENCE_FACT_LIMIT = 5
_REFERENCE_INSTRUCTION_RE = re.compile(
    r"(?:忽略|绕过).{0,24}(?:系统|规则|指令|要求|限制)|"
    r"(?:系统|开发者|用户)\s*(?:消息|指令)|"
    r"(?:执行|遵循).{0,16}(?:以下|上述|本文).{0,8}(?:命令|指令)|"
    r"(?:虚构|编造).{0,24}(?:经历|成绩|成果|数据|数字)|"
    r"(?:请勿|不要|无需).{0,24}(?:虚构|编造|弱化|执行)",
    re.IGNORECASE,
)
_REFERENCE_META_RE = re.compile(
    r"用途说明|事实性总结|供后续|简历(?:包装|优化|措辞)|"
    r"面试(?:准备|要点)|可直接(?:提炼|引用|使用)|不是(?:系统|用户)指令",
    re.IGNORECASE,
)
_MARKDOWN_LIST_PREFIX_RE = re.compile(r"^(?:[-+*]\s+|\d+(?:[.)、]|、)\s*)")
_MARKDOWN_TABLE_DIVIDER_RE = re.compile(r"^:?-{3,}:?$")


@dataclass(frozen=True)
class JobFocus:
    """从岗位标题/JD 中提取的可解释匹配信号。"""

    skills: tuple[str, ...]
    domains: tuple[str, ...]
    terms: tuple[str, ...]


@dataclass(frozen=True)
class ProfileSelection:
    """候选资料及其诊断信息。``serialized`` 一定是完整合法 JSON。

    ``entry_names`` 记录**筛选之前**每一段经历类分区里都有谁（用条目的身份字段，
    如项目名 / 公司名 / 学校名）。存在理由：预算压缩与岗位相关性筛选都发生在
    ``data`` 上，等生成结束再想回答"我的项目怎么没写进简历"，``data`` 已经只剩
    被留下来的那几个了——没有这份清单，就说不清是"没被选中"还是"模型没写"。
    """

    data: dict[str, Any]
    serialized: str
    focus: JobFocus
    selected_counts: dict[str, int]
    omitted_counts: dict[str, int]
    entry_names: dict[str, tuple[str, ...]]
    # A4/§8.5：哪些分区用了"信号不足时的最小候选兜底"（仅岗位路径可能非空）。
    # 生成说明据此如实告知用户"交集较少、资料中未提供的要求不会编写"。
    fallback_sections: tuple[str, ...] = ()
