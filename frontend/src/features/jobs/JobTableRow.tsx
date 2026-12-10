// SPDX-License-Identifier: Apache-2.0
import { useContext, useEffect, useMemo, useState, type ComponentPropsWithRef } from "react";
import { RowContextMenu } from "../../components/common/RowActions";
import { jobRowMenuGroups } from "../context-menu/rowMenuGroups";
import JobFolderQuickMove from "./JobFolderQuickMove";
import { JobFolderContext } from "./jobFolderContext";
import { JOB_FOLDER_DRAG_TYPE } from "./jobFolderDrag";
import { JobRowMenuOpenContext, JobTableRowContext } from "./jobTableRowContext";
import { JobAnchorContext } from "./jobTriageContext";

type Props = ComponentPropsWithRef<"tr"> & { "data-row-key"?: string | number };

export default function JobTableRow(props: Props) {
  const context = useContext(JobTableRowContext);
  const folders = useContext(JobFolderContext);
  const anchorJobId = useContext(JobAnchorContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const job = context?.jobsByKey.get(String(props["data-row-key"]));
  const drag = folders?.drag;
  const jobId = job?.id;
  const menuActions = context?.menuActions;
  const items = useMemo(() => (job ? menuActions?.(job) : undefined), [job, menuActions]);
  useEffect(
    () => () => {
      if (jobId !== undefined) drag?.end(jobId);
    },
    [drag, jobId],
  );

  if (!context || !job || !items) return <tr {...props} />;

  const selected = context.selectedJobIds;
  const folderBusy = context.batchBusy || !!folders?.busy || folders?.movingJobId != null;
  const draggable = !!folders?.available && !folderBusy;
  const currentFolder = job.folder_id ?? null;
  const singleSelected =
    selected?.length === 1 ? context.jobsByKey.get(String(selected[0])) : undefined;
  const quickMoveCurrent = selected
    ? singleSelected && (singleSelected.folder_id ?? null)
    : currentFolder;

  return (
    <RowContextMenu
      items={items}
      disabled={context.batchBusy}
      adaptive
      groups={jobRowMenuGroups()}
      menuClassName="rf-jobs-row-menu"
      onOpenChange={setMenuOpen}
      header={
        folders
          ? (close) => (
              <JobFolderQuickMove
                folders={folders.items}
                current={quickMoveCurrent}
                disabled={folderBusy || !folders.available || selected?.length === 0}
                onMove={(id) => {
                  close();
                  if (selected) folders.moveJobs(id);
                  else folders.moveJob(job.id, id);
                }}
              />
            )
          : undefined
      }
    >
      <tr
        {...props}
        className={
          job.id === anchorJobId ? `${props.className ?? ""} job-row-anchor` : props.className
        }
        draggable={draggable || props.draggable}
        onDragStart={(event) => {
          props.onDragStart?.(event);
          if (
            !draggable ||
            !drag ||
            event.defaultPrevented ||
            (event.target instanceof Element &&
              event.target.closest("a, button, input, label, select, textarea, [contenteditable]"))
          )
            return;
          const jobIds = selected?.includes(job.id) ? selected : [job.id];
          event.dataTransfer.setData(JOB_FOLDER_DRAG_TYPE, JSON.stringify(jobIds));
          event.dataTransfer.effectAllowed = "move";
          drag.start({ jobIds, sourceJobId: job.id, sourceFolderId: currentFolder });
        }}
        onDragEnd={(event) => {
          props.onDragEnd?.(event);
          drag?.end(job.id);
        }}
      >
        <JobRowMenuOpenContext value={menuOpen}>{props.children}</JobRowMenuOpenContext>
      </tr>
    </RowContextMenu>
  );
}
