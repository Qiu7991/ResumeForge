# SPDX-License-Identifier: Apache-2.0
from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas.job_folder import JobFolderName, JobFolderOrder, JobFoldersOut
from ..services.job import job_folders
from ..services.job.job_folders import JobFolderNameConflict, JobFolderNotFound, JobFolderOrderError

router = APIRouter(prefix="/api/job-folders", tags=["jobs"])


@router.get("", response_model=JobFoldersOut)
def read_job_folders(db: Session = Depends(get_db)) -> JobFoldersOut:
    return job_folders.list_job_folders(db)


@router.post("", response_model=JobFoldersOut, status_code=201)
def create_job_folder(payload: JobFolderName, db: Session = Depends(get_db)) -> JobFoldersOut:
    try:
        job_folders.create_job_folder(db, payload.name)
    except JobFolderNameConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return job_folders.list_job_folders(db)


@router.put("/reorder", response_model=JobFoldersOut)
def reorder_job_folders(payload: JobFolderOrder, db: Session = Depends(get_db)) -> JobFoldersOut:
    try:
        job_folders.reorder_job_folders(db, payload.folder_ids)
    except JobFolderOrderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return job_folders.list_job_folders(db)


@router.patch("/{folder_id}", response_model=JobFoldersOut)
def rename_job_folder(
    payload: JobFolderName,
    folder_id: int = Path(ge=1, le=2**63 - 1),
    db: Session = Depends(get_db),
) -> JobFoldersOut:
    try:
        job_folders.rename_job_folder(db, folder_id, payload.name)
    except JobFolderNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except JobFolderNameConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return job_folders.list_job_folders(db)


@router.delete("/{folder_id}", response_model=JobFoldersOut)
def delete_job_folder(
    folder_id: int = Path(ge=1, le=2**63 - 1),
    db: Session = Depends(get_db),
) -> JobFoldersOut:
    try:
        job_folders.delete_job_folder(db, folder_id)
    except JobFolderNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return job_folders.list_job_folders(db)
