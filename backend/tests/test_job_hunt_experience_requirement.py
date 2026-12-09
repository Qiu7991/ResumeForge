# SPDX-License-Identifier: Apache-2.0
"""JD thresholds must be explicit enough to cap a score."""

import pytest
from app.services.job_hunt.experience_requirement import extract_jd_experience


@pytest.mark.parametrize(
    ("text", "years"),
    [
        ("1年", 1),
        ("2年", 2),
        ("3年", 3),
        ("1-3年", 1),
        ("2-3年", 2),
        ("3-5年", 3),
        ("一年", 1),
        ("两年", 2),
        ("三年", 3),
        ("２年以上相关岗位工作经验", 2),
        ("2年及以上", 2),
        ("3 年以上相关行业工作经验", 3),
        ("不低于3年相关经验", 3),
        ("具有3年至5年开发经验", 3),
        ("工作经验：三年以上", 3),
        ("2年相关经验，另须3年研发经验", 3),
        ("三年运营经验或一年行业经验", 1),
        ("2年以上AI应用或大模型工程经验", 2),
        ("2年以上头部互联网或科技公司 AI 相关岗位工作经验", 2),
        ("2-3年产品或相关经验", 2),
        ("3年以上图像、多模态或AIGC算法相关经验", 3),
        ("本科2年以上或大专3年以上相关经验", 2),
        ("3年以上图像、多模态经验", 3),
        ("2025年毕业，具备2年以上工作经验", 2),
    ],
)
def test_extracts_mandatory_threshold(text, years):
    result = extract_jd_experience(requirements=text)
    assert result.min_years == years
    assert not result.is_preferred
    assert not result.accepts_fresh
    assert result.raw_snippet


@pytest.mark.parametrize(
    "text",
    [
        "面向2024年、2025年和2026年校招",
        "2025年工作经验规划",
        "成立10年，深耕5年行业经验",
        "公司成立10年、深耕5年",
        "本公司已拥有5年行业经验",
        "1年晋升，2年培养，3年合同",
        "本科4年、全日制3年",
        "培养周期：2年；学制：3年；合同期：3年",
        "1年制培训，本科4年毕业",
        "项目周期3年内工作经验总结",
        "入职后1年积累工作经验",
        "3年经验或出色的相关作品",
        "3年经验，或有出色的相关作品",
        "2年经验或有独立上线项目",
        "2年经验或硕士学历",
        "2年经验或同等作品集/开源项目",
        "2年经验或有丰富的开源项目经验",
        "2年以上AI应用或有独立上线项目经验",
        "2年以上AI应用或同等开源项目经验",
        "公司已拥有3年以上图像、多模态或AIGC算法相关经验",
        "不超过2年工作经验",
        "相关工作经验不超过2年",
        "需有1.5年相关经验",
    ],
)
def test_ignores_dates_durations_and_uncertain_thresholds(text):
    assert extract_jd_experience(text, text, text).min_years is None


@pytest.mark.parametrize(
    "text",
    [
        "3年经验优先",
        "3年及以上工作经验加分",
        "3年经验者，优先考虑",
        "加分项：\n3年相关经验",
        "3年以上图像、多模态或AIGC算法相关经验加分",
    ],
)
def test_marks_preferred_requirement(text):
    result = extract_jd_experience(text)
    assert result.min_years == 3
    assert result.is_preferred
    assert not result.accepts_fresh


def test_degree_options_share_the_preference_and_preserve_the_original_phrase():
    text = "本科2年以上或大专3年以上相关经验优先"
    result = extract_jd_experience(text)
    assert result.min_years == 2
    assert result.is_preferred
    assert result.raw_snippet == text


@pytest.mark.parametrize(
    "text", ["优秀应届生亦可", "接受应届", "欢迎应届生", "经验不限", "无需工作经验", "无工作经验也可"]
)
def test_fresh_exemption_can_be_in_another_source(text):
    result = extract_jd_experience("3年经验", "负责开发", text)
    assert result.min_years == 3
    assert result.accepts_fresh
    assert extract_jd_experience(raw_text=text).raw_snippet == text


def test_source_precedence_and_preference_scope():
    result = extract_jd_experience("1年经验，3年经验优先", "4年经验", "5年经验，不接受应届生")
    assert result.min_years == 1
    assert not result.is_preferred
    assert not result.accepts_fresh
    assert extract_jd_experience("本科", "2年以上经验", "3年经验").min_years == 2
    assert extract_jd_experience("3年经验优先", raw_text="2年经验").min_years == 2
    assert extract_jd_experience("2年开发经验、3年管理经验优先").min_years == 2
    shared = extract_jd_experience("2年以上产品或相关经验，接受应届")
    assert shared.min_years == 2
    assert shared.accepts_fresh
    assert not extract_jd_experience("3年经验，经验不限于制造业").accepts_fresh
