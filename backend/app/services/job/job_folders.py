# SPDX-License-Identifier: Apache-2.0
from sqlalchemy import func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ...models.job import Job
from ...models.job_folder import JobFolder
from ...schemas.job_folder import JobFolderOut, JobFoldersOut
from .. import trash


class JobFolderNotFound(LookupError):
    """The target folder does not exist in the active dataset."""


class JobFolderNameConflict(ValueError):
    """A folder with this name already exists."""


class JobFolderOrderError(ValueError):
    """The order must contain each existing folder exactly once."""


def require_job_folder(db: Session, folder_id: int) -> JobFolder:
    folder = db.get(JobFolder, folder_id)
    if folder is None:
        raise JobFolderNotFound(f"Job folder {folder_id} does not exist")
    return folder


def list_job_folders(db: Session) -> JobFoldersOut:
    counts = {
        folder_id: count
        for folder_id, count in db.query(Job.folder_id, func.count())
        .filter(trash.live_only(Job))
        .group_by(Job.folder_id)
        .all()
    }
    return JobFoldersOut(
        all_count=sum(counts.values()),
        uncategorized_count=counts.get(None, 0),
        items=[
            JobFolderOut(
                id=folder.id,
                name=folder.name,
                sort_order=folder.sort_order,
                job_count=counts.get(folder.id, 0),
                created_at=folder.created_at,
                updated_at=folder.updated_at,
            )
            for folder in db.query(JobFolder).order_by(JobFolder.sort_order, JobFolder.id)
        ],
    )


def create_job_folder(db: Session, name: str) -> None:
    next_order = select(func.coalesce(func.max(JobFolder.sort_order), 0) + 1).scalar_subquery()
    try:
        db.execute(insert(JobFolder).values(name=name, sort_order=next_order))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise JobFolderNameConflict("Job folder name already exists") from exc


def rename_job_folder(db: Session, folder_id: int, name: str) -> None:
    folder = require_job_folder(db, folder_id)
    folder.name = name
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise JobFolderNameConflict("Job folder name already exists") from exc


def reorder_job_folders(db: Session, folder_ids: list[int]) -> None:
    folders = {folder.id: folder for folder in db.query(JobFolder)}
    if len(folder_ids) != len(folders) or set(folder_ids) != folders.keys():
        raise JobFolderOrderError("Supply each existing job folder ID once")
    for sort_order, folder_id in enumerate(folder_ids, start=1):
        folders[folder_id].sort_order = sort_order
    db.commit()


def delete_job_folder(db: Session, folder_id: int) -> None:
    folder = require_job_folder(db, folder_id)
    db.execute(
        update(Job)
        .where(Job.folder_id == folder.id)
        .values(folder_id=None, updated_at=Job.updated_at)
    )
    db.delete(folder)
    db.commit()


def move_jobs_to_folder(db: Session, job_ids: list[int], folder_id: int | None) -> int:
    if folder_id is not None:
        require_job_folder(db, folder_id)
    return (
        db.query(Job)
        .filter(trash.live_only(Job), Job.id.in_(job_ids))
        .update({Job.folder_id: folder_id}, synchronize_session=False)
    )
