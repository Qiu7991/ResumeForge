// SPDX-License-Identifier: Apache-2.0
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { Job } from "../../types";
import { riskbirdUrl } from "../../utils/companyLookup";
import {
  isRiskbirdCompanionOpen,
  openRiskbirdCompanion,
  scheduleRiskbirdFollow,
  subscribeRiskbirdCompanion,
  syncRiskbirdCompanion,
} from "./riskbirdCompanion";

export function useRiskbirdCompanion(job: Job | null) {
  const url = riskbirdUrl(job?.company);
  const jobId = job?.id;
  const isOpen = useSyncExternalStore(subscribeRiskbirdCompanion, isRiskbirdCompanionOpen);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    window.addEventListener("focus", syncRiskbirdCompanion);
    document.addEventListener("visibilitychange", syncRiskbirdCompanion);
    return () => {
      window.removeEventListener("focus", syncRiskbirdCompanion);
      document.removeEventListener("visibilitychange", syncRiskbirdCompanion);
    };
  }, []);

  useLayoutEffect(() => {
    if (jobId === undefined || !syncRiskbirdCompanion() || !url) return;
    return scheduleRiskbirdFollow(url);
  }, [jobId, url, isOpen]);

  return {
    isOpen,
    url,
    blocked,
    open() {
      if (url) setBlocked(!openRiskbirdCompanion(url));
    },
  };
}
