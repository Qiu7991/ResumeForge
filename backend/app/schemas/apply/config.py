# SPDX-License-Identifier: Apache-2.0
"""投递配置 schema（职责：配置覆盖写与回显）。"""

from pydantic import BaseModel, ConfigDict, Field

from .base import (
    BROWSER_PATH_MAX_CHARS,
    DEFAULT_BREAKER_THRESHOLD,
    DEFAULT_BROWSER_CHOICE,
    DEFAULT_BROWSER_PORT,
    DEFAULT_DAILY_LIMIT,
    DEFAULT_GREETING,
    DEFAULT_GREETING_BASELINE,
    DEFAULT_INTERVAL_JITTER_SECONDS,
    DEFAULT_INTERVAL_SECONDS,
    DEFAULT_PER_TASK_LIMIT,
    GREETING_INPUT_MAX_CHARS,
    BrowserChoice,
    default_site_key,
)

# ===== 投递配置 =====


class ApplyConfigIn(BaseModel):
    """投递配置（覆盖写）。范围校验不合法由 FastAPI 返回 422。"""

    model_config = ConfigDict(extra="forbid")

    interval_seconds: int = Field(default=DEFAULT_INTERVAL_SECONDS, ge=1, le=600)
    interval_jitter_seconds: int = Field(default=DEFAULT_INTERVAL_JITTER_SECONDS, ge=0, le=300)
    daily_limit: int = Field(default=DEFAULT_DAILY_LIMIT, ge=1, le=1000)
    per_task_limit: int = Field(default=DEFAULT_PER_TASK_LIMIT, ge=1, le=200)
    breaker_threshold: int = Field(default=DEFAULT_BREAKER_THRESHOLD, ge=1, le=20)
    default_greeting: str = Field(default=DEFAULT_GREETING, max_length=GREETING_INPUT_MAX_CHARS)
    # 用户自定义的打招呼语基准/模板：只作为风格与结构约束，不能覆盖事实与防虚构规则。
    greeting_baseline: str = Field(default=DEFAULT_GREETING_BASELINE, max_length=4_000)
    # 招呼语是否以「您好，」开头（2026-11-10）。
    #
    # 默认 **True**：这是用户自己规定的礼貌开场，不该替用户改。
    # 但调研显示 BOSS 后台在**不点开会话**时只显示开头 10–18 个字，而「您好，」占 3 个字
    # （约占预览区的 1/5）。同一场景下 HR 也普遍反馈"别用系统默认招呼语、别浪费开头"。
    # 所以给一个开关让用户按岗位类型自己试：面向 HR/客户的岗位保留礼貌，
    # 纯技术岗可以省下这 3 个字直接上能力标签。
    greeting_with_salutation: bool = True
    # 默认简历：岗位没有专属简历时用它。优先级低于「为该岗位生成的简历」，
    # 高于"没有简历"——队列条目不必逐条手选，运行时也按同一顺序解析。
    default_resume_id: int | None = Field(default=None, ge=1)
    skip_same_company: bool = True
    confirm_real_gap: bool = False
    # 发送前必须确认招呼语：开启时，队列条目里没有"已确认招呼语"的岗位会被跳过，
    # 绝不拿默认招呼语顶上去群发。用户要求"每条都先看过再发"，默认就是开。
    require_greeting_review: bool = True
    browser_port: int = Field(default=DEFAULT_BROWSER_PORT, ge=1024, le=65535)
    # 用户可自由选择投递台使用的浏览器：auto（优先 Chrome）/ chrome / edge / custom（自定义路径）。
    browser_choice: BrowserChoice = DEFAULT_BROWSER_CHOICE
    # 自定义浏览器可执行文件的绝对路径；仅当 browser_choice == "custom" 时生效。
    browser_path: str = Field(default="", max_length=BROWSER_PATH_MAX_CHARS)
    # 当前对接的招聘网站（站点适配器 key）；默认取注册表里第一个站点。
    site_key: str = Field(default_factory=default_site_key, max_length=32)


class ApplyConfigOut(ApplyConfigIn):
    """当前生效的投递配置 + 出厂默认值回显。"""

    defaults: ApplyConfigIn = Field(default_factory=ApplyConfigIn)
    browser_port_explicit: bool = False
    # #2：当前**实际生效**的调试端口（派生 / 避让 / 持久化后的结果），不是表单里的配置值。
    # 只读回显用；取不到为 None，前端据此不渲染回显行。
    browser_port_effective: int | None = None
