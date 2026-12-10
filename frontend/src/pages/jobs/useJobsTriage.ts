// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JobTriageControls } from "../../features/jobs/jobTriageContext";
import { usePersistentValue } from "../../hooks/usePersistentValue";
import { t } from "../../i18n";
import type { JobList } from "../../types";

const EMPTY_ITEMS: readonly JobList[] = [];
const AUTO_ADVANCE_KEY = "resumeforge:jobs:auto-advance";

export function useJobsTriage({
  items = EMPTY_ITEMS,
  folderId,
  view,
  loading,
  linkedJobId,
  requestDetail,
  dismissDetail,
}: {
  items?: readonly JobList[];
  folderId?: number;
  view: () => Promise<void>;
  loading: boolean;
  linkedJobId: number | null;
  requestDetail: (job: Pick<JobList, "id">) => void;
  dismissDetail: () => void;
}) {
  const { message } = App.useApp();
  const [anchorJobId, setAnchorJobId] = useState(linkedJobId);
  const [lastLinkedJobId, setLastLinkedJobId] = useState(linkedJobId);
  const [scrollRequest, setScrollRequest] = useState<{ id: number } | null>(null);
  const [autoAdvance, setAutoAdvance] = usePersistentValue(
    AUTO_ADVANCE_KEY,
    true,
    (raw) => raw !== false,
  );

  if (lastLinkedJobId !== linkedJobId) {
    setLastLinkedJobId(linkedJobId);
    if (linkedJobId !== null) setAnchorJobId(linkedJobId);
  }

  useEffect(() => {
    if (!scrollRequest) return;
    const row = document.querySelector<HTMLTableRowElement>(
      `.jobs-page .job-table-host tr[data-row-key="${scrollRequest.id}"]`,
    );
    row?.scrollIntoView?.({ block: "nearest" });
  }, [scrollRequest]);

  const openDetail = useCallback(
    (job: Pick<JobList, "id">) => {
      setScrollRequest(null);
      requestDetail(job);
    },
    [requestDetail],
  );
  const closeDetail = () => {
    dismissDetail();
    if (anchorJobId !== null) setScrollRequest({ id: anchorJobId });
  };

  const latest = useRef({
    items,
    view,
    linkedJobId,
    anchorJobId,
    autoAdvance,
    openDetail,
    dismissDetail,
  });
  useLayoutEffect(() => {
    latest.current = {
      items,
      view,
      linkedJobId,
      anchorJobId,
      autoAdvance,
      openDetail,
      dismissDetail,
    };
  });

  const onFolderMoved = useCallback(
    (id: number, destination: number | null, source?: "detail") => {
      const current = latest.current;
      // A write may finish after the user changes filters or navigates to another detail.
      if (current.view !== view) return false;
      const activeDetail = current.linkedJobId === id;
      if (source === "detail" && !activeDetail && current.anchorJobId !== id) return false;
      const index = current.items.findIndex((item) => item.id === id);
      if (index < 0) return false;
      const next = current.items[index + 1];
      const leavesView = folderId !== undefined && folderId !== (destination ?? 0);
      const successor = next?.id ?? current.items[index - 1]?.id ?? null;
      const shouldAdvance = source === "detail" && activeDetail && current.autoAdvance;
      if (shouldAdvance) {
        if (next) {
          current.openDetail(next);
          if (leavesView) setScrollRequest({ id: next.id });
          return false;
        }
        if (leavesView) current.dismissDetail();
        message.info(t(leavesView ? "jobsPage.triage.pageDone" : "jobsPage.triage.lastItem"));
      }
      setAnchorJobId(leavesView ? successor : id);
      setScrollRequest(leavesView && successor !== null ? { id: successor } : null);
      return shouldAdvance;
    },
    [folderId, message, view],
  );

  const onRemoved = useCallback(
    (id: number) => {
      const current = latest.current;
      if (current.view !== view) return;
      const activeDetail = current.linkedJobId === id;
      if (activeDetail) current.dismissDetail();
      if (!activeDetail && current.anchorJobId !== id) return;
      const index = current.items.findIndex((item) => item.id === id);
      const successor =
        index < 0 ? null : (current.items[index + 1]?.id ?? current.items[index - 1]?.id ?? null);
      setAnchorJobId(successor);
      setScrollRequest(successor === null ? null : { id: successor });
    },
    [view],
  );

  const index = loading ? -1 : items.findIndex((item) => item.id === linkedJobId);
  const controls: JobTriageControls = {
    count: items.length,
    index,
    hasPrevious: index > 0,
    hasNext: index >= 0 && index + 1 < items.length,
    step: (offset) => {
      const target = index >= 0 ? items[index + offset] : undefined;
      if (!target) return false;
      openDetail(target);
      return true;
    },
    autoAdvance,
    setAutoAdvance,
  };
  return { anchorJobId, openDetail, closeDetail, controls, onFolderMoved, onRemoved };
}
