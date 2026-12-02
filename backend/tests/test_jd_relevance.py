# SPDX-License-Identifier: Apache-2.0
"""JD 岗位族推断与项目排序的离线测试。"""

from __future__ import annotations

import pytest
from app.services.job.jd_relevance import (
    JOB_FAMILY_GUIDANCE,
    infer_job_family,
    reorder_projects_by_relevance,
)


def _resume(entries: list[tuple[str, str]]) -> str:
    lines = ["# 示例简历", "", "## 项目经历"]
    for name, body in entries:
        lines.extend([f"### {name}", body, ""])
    lines.extend(["## 技能", "- Python"])
    return "\n".join(lines)


def test_product_specialist_is_product_family_and_product_project_ranks_first() -> None:
    payload = {
        "title": "产品专员",
        "description": "负责需求分析、原型设计与产品逻辑梳理，推动迭代优化。",
        "requirements": "能独立完成用户研究。",
    }
    assert infer_job_family(payload) == "product"

    body = _resume(
        [
            ("内容账号运营", "做过选题、发布和复盘。"),
            ("产品闭环项目", "负责需求分析与原型设计，梳理产品逻辑并迭代。"),
        ]
    )
    reordered = reorder_projects_by_relevance(body, payload)

    assert reordered.index("### 产品闭环项目") < reordered.index("### 内容账号运营")
    assert "第 3 句应优先举这个项目" in reordered


@pytest.mark.parametrize("title", ["产品专员", "产品经理", "产品助理"])
def test_product_titles_require_evidence_from_the_body(title: str) -> None:
    assert (
        infer_job_family(
            {
                "title": title,
                "description": "负责需求分析、原型设计和产品逻辑梳理。",
            }
        )
        == "product"
    )


def test_delivery_or_sop_role_is_delivery_family_and_delivery_project_ranks_first() -> None:
    payload = {
        "title": "交付实施顾问",
        "description": "负责解决方案落地、SOP 沉淀、客户对接与上线验收。",
    }
    assert infer_job_family(payload) == "delivery"

    body = _resume(
        [
            ("内容账号运营", "做过选题、发布和复盘。"),
            ("方案交付项目", "负责客户对接、解决方案落地与 SOP 复用。"),
        ]
    )
    reordered = reorder_projects_by_relevance(body, payload)

    assert reordered.index("### 方案交付项目") < reordered.index("### 内容账号运营")


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        (
            {"title": "AI视频设计师", "description": "使用 ComfyUI 搭建视频工作流。"},
            "aigc",
        ),
        (
            {
                "title": "AI全栈开发工程师",
                "description": "负责 Agent 开发、自动化脚本与数据采集链路。",
            },
            "dev_auto",
        ),
        (
            {"title": "内容运营专员", "description": "负责选题策划与用户增长。"},
            "content_ops",
        ),
        (
            {"title": "测试工程师", "description": "负责自动化测试、回归与缺陷定位。"},
            "testing",
        ),
        (
            {"title": "嵌入式工程师", "description": "负责固件、传感器与设备调试。"},
            "embedded",
        ),
        (
            {"title": "Agent开发工程师", "description": "负责大模型应用开发与自动化。"},
            "dev_auto",
        ),
        (
            {"title": "交付实施顾问", "description": "负责解决方案、SOP 与赋能。"},
            "delivery",
        ),
        (
            {"title": "行政专员", "description": "负责日常行政事务与会议安排。"},
            "general",
        ),
    ],
)
def test_job_family_classification(payload: dict[str, str], expected: str) -> None:
    assert infer_job_family(payload) == expected


def test_empty_input_falls_back_to_general() -> None:
    assert infer_job_family(None) == "general"
    assert infer_job_family({}) == "general"
    assert infer_job_family({"title": "", "description": ""}) == "general"


def test_all_families_have_guidance() -> None:
    assert set(JOB_FAMILY_GUIDANCE) == {
        "product",
        "aigc",
        "content_ops",
        "testing",
        "embedded",
        "delivery",
        "dev_auto",
        "general",
    }
    for guidance in JOB_FAMILY_GUIDANCE.values():
        assert "视角" in guidance
        assert "第 4 句" in guidance


@pytest.mark.parametrize(
    ("title", "keyword"),
    [
        ("大模型应用工程师", "RAG 与结构化输出"),
        ("具身智能工程师", "机器人传感器调试"),
        ("AIGC 视频设计师", "ComfyUI 出图"),
        ("内容运营专员", "选题与账号运营"),
        ("数据采集工程师", "爬虫与数据清洗"),
        ("前端开发工程师", "React 组件开发"),
        ("测试工程师", "回归与缺陷定位"),
    ],
)
def test_legacy_topic_ranking_still_works(title: str, keyword: str) -> None:
    payload = {"title": title, "description": keyword}
    body = _resume([("无关项目", "做过一些通用工作。"), ("匹配项目", keyword)])
    reordered = reorder_projects_by_relevance(body, payload)

    assert reordered.index("### 匹配项目") < reordered.index("### 无关项目")
