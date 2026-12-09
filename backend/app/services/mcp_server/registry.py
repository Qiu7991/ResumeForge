# SPDX-License-Identifier: Apache-2.0
import json
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy.orm import Session

from . import tools_history, tools_jobs, tools_mail, tools_profile, tools_resumes
from .inputs import (
    Applications,
    CandidateJobDetail,
    CandidateJobs,
    JobDetail,
    JobMailDetail,
    JobMails,
    RecordNotFound,
    ResumeDetail,
    Resumes,
    SearchJobs,
    ToolInput,
)
from .privacy import sanitize

_READ_ONLY = {
    "readOnlyHint": True,
    "destructiveHint": False,
    "idempotentHint": True,
    "openWorldHint": False,
}


@dataclass(frozen=True)
class Tool:
    run: Callable[[Session, Any], dict[str, Any]]
    input: type[ToolInput]
    description: str

    def definition(self, name: str) -> dict[str, Any]:
        return {
            "name": name,
            "description": self.description,
            "inputSchema": self.input.model_json_schema(),
            "annotations": _READ_ONLY,
        }


TOOLS = {
    "search_jobs": Tool(
        tools_jobs.search_jobs, SearchJobs, "按关键词、公司、状态或收藏情况分页搜索岗位广场。"
    ),
    "get_job_detail": Tool(
        tools_jobs.get_job_detail,
        JobDetail,
        "读取岗位 JD、其他招聘信息、备注、公司调研及投递状态。",
    ),
    "list_candidate_jobs": Tool(
        tools_jobs.list_candidate_jobs,
        CandidateJobs,
        "分页筛选备选岗位，包括公司全名、来源及评分摘要。",
    ),
    "get_candidate_job_detail": Tool(
        tools_jobs.get_candidate_job_detail,
        CandidateJobDetail,
        "读取备选岗位完整 JD、评分明细和导入状态。",
    ),
    "get_profile_and_portrait": Tool(
        tools_profile.get_profile_and_portrait,
        ToolInput,
        "读取个人资料库中的可用字段、求职画像和求职偏好。",
    ),
    "list_resumes": Tool(
        tools_resumes.list_resumes, Resumes, "分页列出内部与外部简历的摘要及关联岗位。"
    ),
    "get_resume_detail": Tool(
        tools_resumes.get_resume_detail,
        ResumeDetail,
        "读取内部简历的结构化内容或外部简历的已有文本。",
    ),
    "list_applications_and_interviews": Tool(
        tools_history.list_applications_and_interviews,
        Applications,
        "每类返回最近的投递、面经、面试复盘和模拟面试摘要。",
    ),
    "list_job_mails": Tool(
        tools_mail.list_job_mails,
        JobMails,
        "分页读取本地求职邮件摘要，可按关键词、关联岗位筛选并排除已发送邮件。",
    ),
    "get_job_mail_detail": Tool(
        tools_mail.get_job_mail_detail,
        JobMailDetail,
        "读取单封求职邮件的本地正文、关联岗位、投递进度和附件元信息。",
    ),
}


def _text_result(text: str, *, is_error: bool = False) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": text}], "isError": is_error}


def call_tool(db: Session, tool: Tool, arguments: dict[str, Any]) -> dict[str, Any]:
    try:
        payload = tool.input.model_validate(arguments)
    except ValidationError as exc:
        fields = sorted({str(error["loc"][0]) for error in exc.errors() if error["loc"]})
        known = [field for field in fields if field in tool.input.model_fields]
        suffix = f"请检查字段 {', '.join(known)}。" if known else ""
        return _text_result(
            "工具参数无效，请参照 tools/list 中的输入定义。" + suffix, is_error=True
        )

    try:
        data = tool.run(db, payload)
    except RecordNotFound as exc:
        return _text_result(str(exc), is_error=True)
    return _text_result(json.dumps(sanitize(jsonable_encoder(data)), ensure_ascii=False))
