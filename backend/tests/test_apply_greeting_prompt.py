# SPDX-License-Identifier: Apache-2.0
"""招呼语提示词：必须看到 JD 正文与完整简历（照片 base64 不能挤掉真实内容）。"""

import json

from app.services.job.job_match import build_greeting_messages, parse_greeting


def _resume_with_photo() -> str:
    return json.dumps(
        {
            "title": "示例候选人-AI应用赋能专员",
            "content": {
                "name": "示例候选人",
                "photo": "data:image/jpeg;base64," + "A" * 5000,
                "summary": "计算机相关专业，关注 AI 工具实际应用。",
                "education": [
                    {"school": "示例信息工程学院", "major": "示例专业", "degree": "示例学历"}
                ],
                "projects": [{"name": "智能文档助手", "role": "独立项目"}],
                "skills": [{"name": "RAG 与 Function Calling"}],
            },
        },
        ensure_ascii=False,
    )


def test_greeting_payload_includes_full_jd_and_real_resume_text():
    job = {
        "title": "AI应用赋能专员",
        "company": "示例科技有限公司",
        "location": "示例城市",
        "job_type": "社招",
        "description": "JD-DESCRIPTION-SENTINEL：分部门 AI 工作流搭建与提示词沉淀。",
        "requirements": "REQ-SENTINEL：熟悉主流 AI 工具。",
        "additional_info": "ADD-SENTINEL：示例业务风控。",
    }

    messages = build_greeting_messages(job, _resume_with_photo())
    user_message = messages[-1]["content"]

    # description 才是 JD 正文：只给 requirements 会让模型只看到岗位名。
    assert "JD-DESCRIPTION-SENTINEL" in user_message
    assert "REQ-SENTINEL" in user_message
    assert "ADD-SENTINEL" in user_message
    # 照片 base64 必须被剥离，否则 8000 字预算全被它吃掉。
    assert "data:image/jpeg;base64" not in user_message
    assert "图片数据已省略" in user_message
    assert "智能文档助手" in user_message
    assert "RAG 与 Function Calling" in user_message


def test_greeting_prompt_requires_polite_opening_and_length_rules():
    messages = build_greeting_messages({"title": "AI应用赋能专员"}, "{}")
    system = messages[0]["content"]

    assert "必须以「您好，」开头" in system
    assert "4–5 句话" in system
    assert "130–185 字" in system
    assert "一段话" in system
    assert "不用 emoji" in system
    assert "AI 套话黑名单" in system
    for banned in (
        "认真看了贵司的岗位 JD",
        "和我的项目经历比较对应",
        "我对该岗位很感兴趣",
        "简历已附",
        "尊敬的领导",
        "期待您的回复",
    ):
        assert banned in system
    # 结合具体业务方向收尾是本轮要恢复的能力，不能再被当成套话禁掉。
    assert "不要主动承诺分享工作流、提示词、Demo、成片或项目细节" in system
    assert "结合对方具体业务方向自然收尾" in system
    assert "希望有机会和您进一步沟通" in system
    assert "只写 1 个项目" in system
    assert "不得照抄示例" in system
    assert "不要编造" in system


def test_parse_greeting_adds_polite_opening_when_model_omits_it():
    assert parse_greeting("计算机本科在读，做过提示词工程。").startswith("您好，")
    assert parse_greeting("你好，计算机本科在读。").startswith("您好，")
    assert parse_greeting("尊敬的HR您好，计算机本科在读。").startswith("您好，")


def test_parse_greeting_keeps_an_existing_polite_opening():
    assert parse_greeting("您好，计算机本科在读。") == "您好，计算机本科在读。"


def test_custom_greeting_baseline_is_injected_as_style_guidance():
    messages = build_greeting_messages(
        {"title": "AI应用赋能专员"},
        "{}",
        greeting_baseline="BASELINE-SENTINEL：先您好，再一句匹配，最后一句沟通请求。",
    )
    system = messages[0]["content"]
    assert "BASELINE-SENTINEL" in system
    assert "USER_GREETING_BASELINE" in system
    assert "不得把基准里的示例" in system


def test_focus_project_is_pinned_to_the_third_sentence():
    """手动指定项目：只锁第 3 句的选材，并要求项目不在简历时忽略、不得编造。"""
    messages = build_greeting_messages(
        {"title": "AI落地工程师"},
        "{}",
        focus_project="智能文档助手（演示）",
    )
    system = messages[0]["content"]
    assert "第 3 句只能写「智能文档助手（演示）」" in system
    assert "如果简历里找不到这个项目" in system
    assert "不要编造" in system
    # 没指定时不出现这段，避免污染默认生成。
    plain = build_greeting_messages({"title": "AI落地工程师"}, "{}")[0]["content"]
    assert "本次指定项目" not in plain


def test_greeting_prompt_no_longer_requires_education_intro():
    system = build_greeting_messages({"title": "AI应用赋能专员"}, "{}")[0]["content"]
    assert "不要介绍学校、专业、年级、届别、学历、毕业时间" in system


# ===== 2026-11-10：不要问候语的开关 + 第 1 句必须随岗位变 =====


def test_salutation_toggle_off_overrides_the_prompt_rule():
    """关掉问候时，提示词里那条「必须以『您好，』开头」必须被显式作废。

    为什么必须在提示词层就作废：代码侧还会再把开头的问候剥掉（见
    `normalize_greeting_opening`），但如果模型仍然写「您好」，那段字数就被白花了——
    用户关它的目的正是"省下开头 3 个字给能力标签"。
    """
    messages = build_greeting_messages({"title": "测试岗"}, "{}", greeting_with_salutation=False)
    system = messages[0]["content"]

    assert "本次由用户明确关闭" in system
    assert "本次不适用" in system
    # 原规则仍在（不删），但被上面那段覆盖。
    assert "必须以「您好，」开头" in system


def test_salutation_toggle_on_keeps_default_behavior():
    """默认（开）不追加覆盖段：用户规定的礼貌开场原样保留。"""
    messages = build_greeting_messages({"title": "测试岗"}, "{}")
    system = messages[0]["content"]

    assert "本次由用户明确关闭" not in system
    assert "必须以「您好，」开头" in system


def test_parse_greeting_strips_salutation_when_disabled():
    from app.services.job.job_match import parse_greeting

    assert parse_greeting("您好，做过多模型应用的功能验证。", with_salutation=False) == (
        "做过多模型应用的功能验证。"
    )
    assert parse_greeting("你好，做过数据管道。", with_salutation=False) == "做过数据管道。"
    assert parse_greeting("尊敬的HR您好，做过数据管道。", with_salutation=False) == "做过数据管道。"
    # 正文里的「您好」不动：那可能是引用 JD 或客户场景。
    kept = parse_greeting("做过客户对接，常说您好。", with_salutation=False)
    assert "常说您好" in kept


def test_first_sentence_guidance_no_longer_recommends_ai_positioning():
    """第 1 句的指引里，「用 AI 工具端到端交付」不能是推荐写法（它是第 4 句的事）。

    用户实测：连续多条招呼语第 1 句都是「做过用 AI 工具端到端交付的 AI 应用」，
    因为旧提示词把它写成了一条"可以单独说的定位"，模型就当成了固定开场。
    """
    messages = build_greeting_messages({"title": "测试岗"}, "{}")
    system = messages[0]["content"]

    assert "不要放在第 1 句" in system
    assert "定位归这里" in system  # 第 4 句的小标题


# ===== 本轮：指定视角与上一版避重 =====


def test_angle_is_injected_as_the_requested_perspective():
    messages = build_greeting_messages(
        {"title": "示例岗位"},
        "{}",
        angle="product",
    )
    system = messages[0]["content"]

    assert "本次指定的表达视角" in system
    assert "岗位族：product" in system
    assert "痛点洞察" in system


def test_auto_inferred_job_family_is_injected_as_a_light_reference():
    messages = build_greeting_messages(
        {
            "title": "产品专员",
            "description": "负责需求分析、原型设计和产品逻辑梳理。",
        },
        "{}",
    )
    system = messages[0]["content"]

    assert "岗位族参考视角" in system
    assert "岗位族：product" in system
    assert "痛点洞察" in system


def test_previous_greeting_is_wrapped_as_untrusted_and_truncated():
    messages = build_greeting_messages(
        {"title": "示例岗位"},
        "{}",
        previous_greeting="上一版" * 300,
    )
    system = messages[0]["content"]

    assert "<PREVIOUS_GREETING>" in system
    assert "换一个开场" in system
    start = system.index("<PREVIOUS_GREETING>") + len("<PREVIOUS_GREETING>")
    end = system.index("</PREVIOUS_GREETING>")
    assert 0 < len(system[start:end].strip()) <= 500


def test_greeting_preview_bypasses_confirmed_queue_cache_for_new_parameters(
    client, db_session, monkeypatch
):
    """只传 item_id 时回队列旧文案；任一新生成参数非空都必须重新生成。"""
    from app.models.job import Job
    from app.models.resume import ResumeRecord
    from app.schemas.apply import ApplyQueueAddRequest, ApplyQueueItemUpdate
    from app.schemas.setting import LLMConfig
    from app.services.apply import apply_service

    job = Job(title="示例岗位", company="示例企业", source="BOSS直聘", source_url="u")
    db_session.add(job)
    db_session.flush()
    resume = ResumeRecord(title="示例简历", job_id=job.id, content={})
    db_session.add(resume)
    db_session.commit()
    created = apply_service.add_to_queue(
        db_session,
        ApplyQueueAddRequest(
            items=[
                {
                    "job_id": job.id,
                    "confirm_unanalyzed": True,
                    "resume_id": resume.id,
                }
            ]
        ),
    )
    item_id = created[0].id
    apply_service.update_queue_item(
        db_session,
        item_id,
        ApplyQueueItemUpdate(greeting="队列里已确认的旧文案", confirm_greeting=True),
    )

    captured: dict[str, str] = {}

    async def _fake_generate(
        provider,
        payload_data,
        resume_text,
        *,
        greeting_baseline="",
        focus_project="",
        greeting_with_salutation=True,
        angle="",
        previous_greeting="",
        profile_highlights="",
    ):
        captured.update(
            {
                "focus_project": focus_project,
                "angle": angle,
                "previous_greeting": previous_greeting,
            }
        )
        return "您好，按新参数重新生成的示例文案。"

    monkeypatch.setattr("app.services.apply.greeting_preview.generate_greeting", _fake_generate)
    monkeypatch.setattr(
        "app.services.apply.greeting_preview.get_llm_config",
        lambda _db: LLMConfig(base_url="https://example.com/v1", api_key="test", model="m"),
    )
    monkeypatch.setattr(
        "app.services.apply.greeting_preview.create_provider", lambda _config: object()
    )

    unchanged = client.post(
        "/api/apply/greeting/preview", json={"job_id": job.id, "item_id": item_id}
    )
    assert unchanged.json() == {"greeting": "队列里已确认的旧文案", "source": "queue"}

    for extra, expected_key, expected_value in (
        ({"focus_project": "智能文档助手"}, "focus_project", "智能文档助手"),
        ({"angle": "product"}, "angle", "product"),
        ({"previous_greeting": "上一版示例草稿"}, "previous_greeting", "上一版示例草稿"),
    ):
        response = client.post(
            "/api/apply/greeting/preview",
            json={"job_id": job.id, "item_id": item_id, **extra},
        )
        assert response.status_code == 200
        assert response.json()["source"] == "generated"
        assert captured[expected_key] == expected_value


# ===== 2026-11-10：出厂默认就带一套写作基准（让用这个项目的人开箱效果一致）=====


def test_default_greeting_baseline_ships_with_the_app():
    """没配置过的用户也拿到一套可用基准——不是空字符串。

    用户原话："我想用我这个项目的人，生成出来的效果能和我一样"。这套写法原本只在他本地
    库里，别人装上项目拿到的是空基准，效果完全不同。
    """
    from app.schemas.apply.base import DEFAULT_GREETING_BASELINE
    from app.schemas.apply.config import ApplyConfigIn

    assert ApplyConfigIn().greeting_baseline == DEFAULT_GREETING_BASELINE
    assert len(DEFAULT_GREETING_BASELINE) > 200
    # 四条核心口径都在
    assert "第 1 句按这份岗位的具体职责写" in DEFAULT_GREETING_BASELINE
    assert "第 4 句" in DEFAULT_GREETING_BASELINE
    assert "不写学校" in DEFAULT_GREETING_BASELINE


def test_default_greeting_baseline_has_no_personal_project_names():
    """出厂默认不能带作者本人的项目名。

    作者本地版点名了几个具体项目——那只是"该挑哪类项目"的例子，只对他自己的简历
    成立。别人装上后若照抄，模型会拿**不存在的项目**写招呼语，等于批量事实错误。
    """
    from app.schemas.apply.base import DEFAULT_GREETING_BASELINE

    for personal in ("CreatorDistill", "PixelBeads", "ESP-SparkBot", "AI 简历工作台"):
        assert personal not in DEFAULT_GREETING_BASELINE
