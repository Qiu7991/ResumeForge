// SPDX-License-Identifier: Apache-2.0
import { useContext, useState, useSyncExternalStore, type DragEvent } from "react";
import { JobFolderContext } from "./jobFolderContext";
import { JOB_FOLDER_DRAG_TYPE, type JobFolderDrag } from "./jobFolderDrag";

const noDrag = () => null;
const subscribeNoDrag = () => () => {};

export function useJobFolderDrop(blocked: boolean) {
  const folders = useContext(JobFolderContext);
  const activeDrag = useSyncExternalStore(
    folders?.drag.subscribe ?? subscribeNoDrag,
    folders?.drag.getSnapshot ?? noDrag,
  );
  const [hover, setHover] = useState<{ drag: JobFolderDrag; folderId: number | null }>();

  return (folderId: number | null) => {
    const canDrop = (drag: JobFolderDrag | null) =>
      drag &&
      !blocked &&
      folders?.available &&
      !folders.busy &&
      folders.movingJobId === null &&
      (drag.jobIds.length > 1 || drag.sourceFolderId !== folderId);
    const onDragOver = (event: DragEvent<HTMLButtonElement>) => {
      const drag = folders?.drag.getSnapshot() ?? null;
      if (!drag || !canDrop(drag) || !event.dataTransfer.types.includes(JOB_FOLDER_DRAG_TYPE))
        return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setHover((current) =>
        current?.drag === drag && current.folderId === folderId ? current : { drag, folderId },
      );
    };

    return {
      className:
        canDrop(activeDrag) && hover?.drag === activeDrag && hover.folderId === folderId
          ? "job-folder-drop-target"
          : undefined,
      onDragOver,
      onDragEnter: onDragOver,
      onDragLeave: (event: DragEvent<HTMLButtonElement>) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        setHover((current) => (current?.folderId === folderId ? undefined : current));
      },
      onDrop: (event: DragEvent<HTMLButtonElement>) => {
        const drag = folders?.drag.getSnapshot();
        if (!folders || !drag || !event.dataTransfer.types.includes(JOB_FOLDER_DRAG_TYPE)) return;
        const accepted = canDrop(drag);
        folders.drag.end(drag.sourceJobId);
        if (
          !accepted ||
          event.dataTransfer.getData(JOB_FOLDER_DRAG_TYPE) !== JSON.stringify(drag.jobIds)
        )
          return;
        event.preventDefault();
        if (drag.jobIds.length === 1) folders.moveJob(drag.sourceJobId, folderId);
        else folders.moveJobs(folderId, drag.jobIds);
      },
    };
  };
}
