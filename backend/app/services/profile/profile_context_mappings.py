# SPDX-License-Identifier: Apache-2.0
"""生成候选的提示词字段和枚举映射。"""

# ===== 生成候选的提示词形状与枚举映射（F3-A profile_context 使用） =====
# 13 个大字段里进入列表的分区由消费 DTO 的 participating_keys 决定；这里只放
# "字段 key → 旧提示词键/枚举"的纯数据，供 profile_context 落成旧形状候选。

# 旧六分区的提示词形状：(输出键, 新模型字段 key, 变换)。
# 变换：text=原样字符串；lines=按换行拆要点；commas=按中英文逗号拆技术栈。
_LEGACY_SECTION_SHAPES: dict[str, tuple[tuple[str, str, str], ...]] = {
    "educations": (
        ("school", "school", "text"),
        ("major", "major", "text"),
        ("degree", "degree", "text"),
        ("start_date", "start_date", "text"),
        ("end_date", "end_date", "text"),
        ("gpa", "gpa", "text"),
        ("courses", "core_courses", "lines"),
        ("achievements", "achievements", "lines"),
    ),
    "experiences": (
        ("company", "company", "text"),
        ("role", "title", "text"),
        ("start_date", "start_date", "text"),
        ("end_date", "end_date", "text"),
        ("description", "description", "lines"),
    ),
    "campus_experiences": (
        ("organization", "organization", "text"),
        ("role", "role", "text"),
        ("start_date", "start_date", "text"),
        ("end_date", "end_date", "text"),
        ("description", "description", "lines"),
    ),
    "projects": (
        ("name", "name", "text"),
        ("role", "role", "text"),
        ("start_date", "start_date", "text"),
        ("end_date", "end_date", "text"),
        ("tech_stack", "tech_stack", "commas"),
        ("description", "description", "lines"),
        ("highlights", "highlights", "lines"),
    ),
    "skills": (("name", "name", "text"), ("level", "level", "text")),
    "awards": (
        ("name", "title", "text"),
        ("date", "awarded_at", "text"),
        ("description", "description", "text"),
    ),
}

# 旧六分区里 v3 才暴露给模型的字段：输出键优先对齐 ResumeContent 已有槽位，
# 避免模型把新键塞进不存在的输出字段；空值不出现（只增不改）。
_INCREMENT_ALIASES: dict[str, dict[str, str]] = {
    "experiences": {"work_type": "experience_kind"},
    "projects": {"outcome_type": "artifact_type"},
}

# 基本信息：旧提示词的平铺键保持旧名（等价基线要求），v3 新字段只在有值时追加。
_BASIC_INFO_LEGACY: tuple[tuple[str, str], ...] = (
    ("name", "name"),
    ("gender", "gender"),
    ("birth_year", "birth_month"),
    ("phone", "phone"),
    ("email", "email"),
    ("city", "city"),
    ("target_city", "target_city"),
    ("job_intent", "job_intention"),
    ("personal_website", "homepage"),
    ("github", "github"),
)
_BASIC_INFO_EXTRA: tuple[str, ...] = (
    "portfolio_url",
    "political_status",
    "driver_license",
    "available_date",
)

# 新资料目录里的状态是自由文本（建议值多为中文），而 ResumeContent 的状态是英文枚举。
# 候选必须给出能解析的枚举值，否则会被解析层清空——映射集中在这里，不在提示词里让模型猜。
_WORK_TYPE_KINDS = {
    "全职": "full_time",
    "实习": "internship",
    "兼职": "part_time",
    "志愿服务": "volunteer",
    "社会实践": "other",
}
_PUBLICATION_STATUS = {
    "published": "published",
    "已发表": "published",
    "accepted": "accepted",
    "已录用": "accepted",
    "录用": "accepted",
    "in_press": "in_press",
    "已见刊": "in_press",
    "排印中": "in_press",
    "under_review": "under_review",
    "在投": "under_review",
    "审稿中": "under_review",
    "preprint": "preprint",
    "预印本": "preprint",
    "other": "other",
    "其他": "other",
}
_PATENT_STATUS = {
    "filed": "filed",
    "已申请": "filed",
    "pending": "pending",
    "审查中": "pending",
    "实审中": "pending",
    "granted": "granted",
    "已授权": "granted",
    "expired": "expired",
    "已过期": "expired",
    "other": "other",
    "其他": "other",
}
_CREDENTIAL_STATUS = {
    "active": "active",
    "已取得": "active",
    "有效": "active",
    "pending": "pending",
    "办理中": "pending",
    "待取得": "pending",
    "expired": "expired",
    "已过期": "expired",
    "unknown": "unknown",
    "未知": "unknown",
    "其他": "unknown",
}
