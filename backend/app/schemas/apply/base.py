# SPDX-License-Identifier: Apache-2.0
"""共享常量、Literal 类型别名与校验辅助（``schemas/apply`` 各子模块的公共底座）。

从 ``schemas/apply.py`` 拆出：出厂默认常量、状态字符串（与 ``models/apply`` 逐字一致）、
``default_site_key``（延迟导入注册表解环，原样保留）与失败分类校验。
"""

from typing import Literal

from ...config import DEFAULT_BROWSER_PORT as DEFAULT_BROWSER_PORT
from ...vocabulary.apply import FAILURE_CATEGORIES

# ===== 配置默认值（出厂默认，键与 app_setting 一致）=====
DEFAULT_INTERVAL_SECONDS = 25
DEFAULT_INTERVAL_JITTER_SECONDS = 8
DEFAULT_DAILY_LIMIT = 60
DEFAULT_PER_TASK_LIMIT = 20
DEFAULT_BREAKER_THRESHOLD = 3
DEFAULT_GREETING = "您好，我对该岗位很感兴趣，期待进一步沟通。"

#: 出厂默认的「打招呼语写作基准」（2026-11-10）。
#:
#: 为什么给出厂默认：这套写法是实测有效的（第 1 句跟着岗位职责走、AI 工具定位放第 4 句、
#: 项目按 JD 相关度选），但原本只存在于作者的本地数据库里——别人装上项目后拿到的是**空基准**，
#: 效果完全不同。写进代码让"用这个项目的人"开箱就是同一套写法。
#:
#: 刻意**不写具体项目名**：示例只用"需求分析项目""内容运营项目"这类类别描述，
#: 不指向任何人的真实项目。别人装上后模型会用他自己的项目，但判断逻辑保持一致。
#:
#: 用户仍可在设置里整段覆盖（这个默认值只在用户没填时生效）。
DEFAULT_GREETING_BASELINE = """【写作定位】招呼语不是自我介绍，是让 HR 在几十条消息里愿意点开你、约你聊一次。写的时候：
1. 第 1 句按这份岗位的具体职责写，不要每条都用同一句。测试/验证岗写验证与迭代，运营岗写内容或账号的全流程，交付/实施岗写从需求到落地，产品岗写需求梳理到上线，AIGC/视频岗写生产工作流，开发/自动化岗写链路闭环。判断依据是 JD 里这份岗位到底要人干什么。
2. 第 2 句只挑简历里**最有底气**的 1–2 个要求正面承接，用口语说清对得上的能力；不要整段照抄 JD，也不要认领简历里没有证据的子项。目标是约到面试：**不要自曝短板**，不写「前两块做过」「只做过类似的」「虽然没直接做过但可迁移」这类自我降级的话，简历没覆盖的子要求直接略过。
3. 第 3 句只挑 1 个最能证明 JD 要的那件事的项目，并按岗位视角转译：产品岗讲痛点、流程与原型迭代，开发/自动化岗讲链路与容错，AIGC/视频岗讲工作流与质量控制，内容/运营岗讲选题、流程与复盘，测试/验证岗讲边界、回归与定位，交付/实施岗讲需求对齐、落地与 SOP 复用。写已跑通的完整闭环与真实产出，最多带 1–2 个简历里的真实数字，不要编造。
4. 第 4 句按岗位族匹配工作方式，不要所有岗位复读自动化测试或固定话术。「用 AI 工具端到端交付」这类方法定位放在这一句，不要放第 1 句。
5. 第 5 句结合对方 JD 里的具体业务方向自然收尾，落到「希望有机会和您进一步沟通」这类约聊表达；业务信息少时就落到岗位本身。绝不主动承诺分享工作流、提示词、Demo、成片或项目细节。不写学校、学历、届别、毕业时间；事实只能来自简历，不照抄本段的任何示例与数字。"""

DEFAULT_COLLECT_KEYWORDS: list[str] = []
DEFAULT_COLLECT_PER_TASK_LIMIT = 20
DEFAULT_COLLECT_INTERVAL_SECONDS = 6
DEFAULT_COLLECT_INTERVAL_JITTER_SECONDS = 3

# 投递专用浏览器的选择方式与自定义路径长度上限。
DEFAULT_BROWSER_CHOICE = "auto"
BROWSER_PATH_MAX_CHARS = 512


def default_site_key() -> str:
    """当前站点的出厂默认值：注册表里第一个站点的标识。

    延迟导入注册表，避免"schemas ← services.sites ← ..."在导入期形成不必要的耦合；
    注册表本身缓存且轻量，这里按需取即可。取不到（注册表为空）时返回空串，由业务层兜底。
    """
    from ...services.sites.registry import get_registry

    try:
        return get_registry().default_key()
    except Exception:  # noqa: BLE001 - 默认值计算失败不该让配置模型无法实例化
        return ""


# 招呼语落库时的截断上限：记用户写给 HR 的全文，但不让单条无限增长。
GREETING_RECORD_MAX_CHARS = 500
GREETING_INPUT_MAX_CHARS = 1000

# 招呼语配图的张数上限（T8）：与 ``attachments.MAX_ATTACHMENT_COUNT`` 是同一个约定
# （单张 2 MB / 合计 5 MB / 最多 4 张），这里写死 4 是为了让请求体校验在读附件之前
# 就挡住畸形输入；真正的权威判定仍在 ``services/attachments.py``，两处不一致时以那边为准。
MAX_GREETING_IMAGES = 4

MAX_QUEUE_BATCH = 200
MAX_TASK_TARGETS = 500
MAX_COLLECT_KEYWORDS = 10
# 站点侧筛选项的规模上限。选项是站点提供的、数量有限（BOSS 一共 7 组），给一个宽松但
# 明确的上界挡住畸形请求体即可；真正"这个编码能不能用"由适配器在采集前逐个校验。
MAX_COLLECT_FILTERS = 16
COLLECT_FILTER_KEY_MAX_CHARS = 32
COLLECT_FILTER_CODE_MAX_CHARS = 32
# 单个多选分组一次最多带多少个编码（§15.3-B）：挡住畸形请求体即可，真实可用性由适配器校验。
COLLECT_FILTER_CODES_PER_GROUP_MAX = 20

# 「补齐详情」的单批上限。补详情要逐个打开岗位页面（详情页是整个采集里最慢的一步），几百条一批
# 会让一次任务跑很久、也更容易被风控盯上，所以超过就让用户分批。这个上限由**业务层**给出可操作的
# 中文说明；schema 这层只用一个更大的硬上限挡住明显异常的请求体——阈值若设成一样，友好提示会被
# 校验挡在外面，用户只会拿到一条 Pydantic 报错，看不到"要分批"的理由。
MAX_BACKFILL_JOBS = 200
MAX_BACKFILL_REQUEST_ITEMS = 1000

BrowserState = Literal["stopped", "starting", "running", "unknown"]
# 浏览器选择：auto=自动（优先 Chrome，未装回退 Edge）/ chrome / edge / custom=自定义路径。
BrowserChoice = Literal["auto", "chrome", "edge", "ego", "custom"]
#: 队列条目状态。`failed` 与 `skipped` 语义不同：前者是"投了但没成"（值得重试），
#: 后者是"刻意没投"（岗位已关闭 / 招呼语缺失 / 同公司本批已投）。
QueueStatus = Literal["pending", "skipped", "done", "failed"]
TaskStatus = Literal[
    "pending",
    "running",
    "paused",
    "breaker_paused",
    "completed",
    "stopped",
    "failed",
]
TaskKind = Literal["collect", "apply"]
TaskItemStatus = Literal["pending", "running", "success", "failed", "skipped"]
FailureCategory = Literal[
    "selector_invalid",
    "login_required",
    "captcha_required",
    "greeting_missing",
    "greeting_unconfirmed",
    "network_timeout",
    "file_upload_failed",
    "site_unsupported",
    "profile_insufficient",
    "unconfirmed",
    "job_closed",
    "requirement_mismatch",
    "unknown",
]


def _check_failure_category(value: str) -> str:
    cleaned = (value or "").strip()
    if cleaned and cleaned not in FAILURE_CATEGORIES:
        raise ValueError(f"无效的失败分类，可选值：{'、'.join(FAILURE_CATEGORIES)}")
    return cleaned


# ===== 内外简历互斥（T30 / R10 续）=====

#: 内外简历互斥的统一文案。schema 层的 422 与 service 层"合并后状态"的 422 必须说同一句话
#: ——用户不该因为"两个都给了"和"改完变成两个"看到两种不同的解释（与 R14 提醒同一取舍）。
APPLY_RESUME_LINK_CONFLICT = "一条投递只能选一份简历：内部简历与外部简历二选一，请取消其中一个"

#: 外部简历已被删除 / 从未存在时的 422 文案。**必须是 422 而不是 500**：用户能自己解决
#: （重新选一份），而 500 只会让人以为是程序坏了。
APPLY_EXTERNAL_RESUME_MISSING = (
    "指定的外部简历不存在或已在回收站，请重新选择一份；也可以留空，改为按默认规则为该岗位找简历"
)


def check_resume_link_exclusive(resume_id: int | None, external_resume_id: int | None) -> None:
    """内外简历互斥的**唯一**判定（T30）。

    为什么是 422 而不是"后一个覆盖前一个"：两个字段同时非空只可能来自调用方把两次选择
    叠在同一个请求体里（前端漏清另一侧，或助手工具直接拼参数）。静默挑一个会出现
    "界面显示 A、库里存 B"，而这条关联的全部用途就是回答"这次投的是哪一份"。

    **两个都为空是合法的**：队列条目的简历本来就允许不指定（运行时按默认规则解析），
    PATCH 里"两键都给 null"是用户明确表达"改回默认"，不该被拦。
    """
    if resume_id is not None and external_resume_id is not None:
        raise ValueError(APPLY_RESUME_LINK_CONFLICT)
