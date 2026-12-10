# SPDX-License-Identifier: Apache-2.0
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

JobFolderId = Annotated[int, Field(strict=True, ge=1, le=2**63 - 1)]
JobFolderFilter = Annotated[int, Field(ge=0, le=2**63 - 1)]


class JobFolderName(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


class JobFolderOrder(BaseModel):
    folder_ids: list[JobFolderId]


class JobFolderOut(JobFolderName):
    id: int
    sort_order: int
    job_count: int
    created_at: datetime
    updated_at: datetime


class JobFoldersOut(BaseModel):
    all_count: int
    uncategorized_count: int
    items: list[JobFolderOut]
