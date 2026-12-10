# SPDX-License-Identifier: Apache-2.0
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from ...schemas.job_folder import JobFolderFilter

RecordId = Annotated[int, Field(ge=1, le=2**63 - 1)]
Limit = Annotated[int, Field(ge=1, le=100)]
SearchText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
ResumeKind = Literal["internal", "external"]


class ToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Page(ToolInput):
    page: int = Field(default=1, ge=1, le=1_000_000)
    page_size: Limit = 20


class SearchJobs(Page):
    keyword: SearchText = ""
    company: SearchText = ""
    status: SearchText = ""
    favorite: bool | None = None
    folder_id: JobFolderFilter | None = None


class JobDetail(ToolInput):
    job_id: RecordId


class CandidateJobs(Page):
    keyword: SearchText = ""
    status: Literal["", "pending", "imported"] = ""
    imported: bool | None = None
    min_score: int | None = Field(default=None, ge=0, le=100)


class CandidateJobDetail(ToolInput):
    candidate_id: RecordId


class Resumes(Page):
    kind: ResumeKind | None = None


class ResumeDetail(ToolInput):
    resume_id: RecordId
    kind: ResumeKind


class Applications(ToolInput):
    job_id: RecordId | None = None
    company: SearchText = ""
    limit: Limit = 20


class JobMails(Page):
    keyword: SearchText = ""
    job_id: RecordId | None = None
    exclude_sent: bool = False


class JobMailDetail(ToolInput):
    mail_id: RecordId


class RecordNotFound(Exception):
    """The requested record is absent from the live dataset."""
