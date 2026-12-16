# SPDX-License-Identifier: Apache-2.0
"""投递台招呼语预览，供同步接口和后台任务共用。"""

import logging
from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from ...models.apply import ApplyQueueItem
from ...models.job import Job
from ...schemas.apply import GreetingPreviewOut, GreetingPreviewRequest
from .. import trash
from ..job.greeting_profile_context import build_profile_highlights
from ..job.job_match import generate_greeting, job_payload
from ..job.job_match_context import resume_prompt_text
from ..llm import create_provider
from ..llm.base import LLMError
from ..settings_service import get_llm_config
from . import apply_service

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GreetingPreviewPrep:
    """招呼语预览的同步准备结果（worker 产出，事件循环只消费）。

    ``early`` 非空表示无需调模型（队列里已有招呼语 / 模型未配置 / 无简历），直接返回它；
    否则用 ``provider`` + 两个纯字符串去跑模型，``default_greeting`` 是失败兜底。
    """

    early: GreetingPreviewOut | None = None
    provider: Any = None
    payload_data: dict[str, Any] | None = None
    resume_text: str = ""
    default_greeting: str = ""
    greeting_baseline: str = ""
    greeting_with_salutation: bool = True
    profile_highlights: str = ""


class GreetingPreviewNotFound(ValueError):
    pass


def prepare_greeting_preview(db: Session, payload: GreetingPreviewRequest) -> GreetingPreviewPrep:
    """招呼语预览的全部同步数据库工作（岗位/配置/队列条目/简历/模型配置）。

    整段放进 worker：这里读五张表（岗位、投递配置、队列条目、简历、模型配置），
    原先全压在事件循环线程上；``db.close()`` 也在同一条线程里收尾，之后不再碰库。
    """
    job = db.get(Job, payload.job_id)
    if job is None or trash.is_deleted(job):
        raise GreetingPreviewNotFound("岗位不存在或已被删除")
    config = apply_service.get_apply_config(db)

    queue_item = db.get(ApplyQueueItem, payload.item_id) if payload.item_id is not None else None
    if queue_item is not None and queue_item.job_id != job.id:
        raise GreetingPreviewNotFound("队列条目与岗位不匹配")
    # 只有用户确认过的文案才直接回队列值；未确认（AI 批量生成后）要重新生成，
    # 否则编辑弹窗里的「按岗位生成招呼语」会永远返回同一段草稿。
    # 弹窗里明确换了简历时也必须重新生成：旧招呼语是按另一份简历写的。
    if (
        payload.resume_id is None
        and not (payload.focus_project or "").strip()
        and not (payload.angle or "").strip()
        and not (payload.previous_greeting or "").strip()
        and queue_item is not None
        and queue_item.greeting.strip()
        and queue_item.greeting_confirmed
    ):
        greeting_value = queue_item.greeting.strip()
        db.close()
        return GreetingPreviewPrep(
            early=GreetingPreviewOut(greeting=greeting_value, source="queue")
        )

    # 招呼语是「简历 + 岗位」的投影：队列条目没有可用简历时不生成，也不回退默认文案
    # （那会变成没看简历的群发话术）。交给前端提示先去岗位广场生成简历。
    # 弹窗里刚选中的简历优先于队列里已保存的 resume_id（可能还没点保存）。
    chosen_resume_id = (
        payload.resume_id
        if payload.resume_id is not None
        else (queue_item.resume_id if queue_item is not None else None)
    )
    resume = apply_service.resolve_resume(db, job.id, chosen_resume_id)
    if queue_item is not None and resume is None:
        db.close()
        return GreetingPreviewPrep(early=GreetingPreviewOut(greeting="", source="no_resume"))

    llm = get_llm_config(db)
    default_greeting = config.default_greeting.strip()
    if not (llm.base_url.strip() and llm.model.strip()):
        db.close()
        return GreetingPreviewPrep(
            early=GreetingPreviewOut(greeting=default_greeting, source="default"),
            default_greeting=default_greeting,
        )

    # 招呼语按这份简历写——否则会出现"招呼语里说 A 项目、实际投的简历是 B 版本"的割裂。
    # 用紧凑 markdown 而不是 json.dumps(content)：v2 文档序列化成 JSON 有 3 万字符，
    # 而在 job_match 的 8000 字预算里只会保留前 27%，后面的项目/技能/总结全被截掉，
    # 模型只看到第一个项目，于是每次招呼语都拿它举例。
    # 传入 JD 让它顺便按相关度重排项目：模型对"排在前面的内容"有强烈偏好，
    # 实测会举错项目（JD 要具身智能、它却举了排第一的内容运营）。
    payload_data = job_payload(job)
    resume_text = ""
    if resume is not None:
        resume_text = resume_prompt_text(db, resume, job_payload_data=payload_data)
    profile_highlights = build_profile_highlights(db, payload_data)
    try:
        provider = create_provider(llm)
    except Exception:  # noqa: BLE001 - 构造不了 provider 与"模型这会儿不可用"同类
        # 与"没配模型"走同一条兜底：返回默认招呼语而不是 500。原来的行为是让异常冒出
        # ``run_sync`` → 兜底 handler → 500，用户只看到报错，而这条端点的语义本就是
        # "能生成就生成，生成不了给默认话术"（下面模型调用失败的路径也是这么降级的）。
        logger.warning("招呼语预览构造 provider 失败，回退默认招呼语", exc_info=True)
        db.close()
        return GreetingPreviewPrep(
            early=GreetingPreviewOut(greeting=default_greeting, source="default"),
            default_greeting=default_greeting,
        )
    greeting_baseline = config.greeting_baseline
    greeting_with_salutation = config.greeting_with_salutation
    db.close()
    return GreetingPreviewPrep(
        provider=provider,
        payload_data=payload_data,
        resume_text=resume_text,
        default_greeting=default_greeting,
        greeting_baseline=greeting_baseline,
        greeting_with_salutation=greeting_with_salutation,
        profile_highlights=profile_highlights,
    )


async def run_greeting_preview(
    prep: GreetingPreviewPrep, payload: GreetingPreviewRequest
) -> GreetingPreviewOut:
    error = "招呼语生成异常，请稍后重试或检查模型配置。"
    if prep.early is not None:
        return prep.early
    try:
        greeting = await generate_greeting(
            prep.provider,
            prep.payload_data or {},
            prep.resume_text,
            greeting_baseline=prep.greeting_baseline,
            focus_project=payload.focus_project or "",
            greeting_with_salutation=prep.greeting_with_salutation,
            angle=payload.angle,
            previous_greeting=payload.previous_greeting or "",
            profile_highlights=prep.profile_highlights,
        )
        if greeting:
            return GreetingPreviewOut(greeting=greeting, source="generated")
    except LLMError as exc:
        error = str(exc)
        logger.warning("招呼语生成失败，回退默认招呼语：%s", exc)
    except Exception:  # noqa: BLE001 - 模型异常不能阻断预览
        logger.warning("招呼语生成发生内部错误，回退默认招呼语")
    return GreetingPreviewOut(greeting=prep.default_greeting, source="default", error=error)
