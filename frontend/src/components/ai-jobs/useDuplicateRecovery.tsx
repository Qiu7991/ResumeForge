// SPDX-License-Identifier: Apache-2.0
import { App, Button, Tag } from "antd";
import { useRef, useState } from "react";
import { forceStageCandidateJob } from "../../api/candidateJob";
import { restoreTrashItem } from "../../api/trash";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { DuplicateItem } from "../../types/collectDuplicates";
import { safeExternalUrl } from "../../utils/externalUrl";

type RecoveryRow = DuplicateItem & { key: number };

export function useDuplicateRecovery(onChanged: () => Promise<void>) {
  useLocale();
  const { message } = App.useApp();
  const running = useRef(new Set<string>());
  const [status, setStatus] = useState<Record<string, "pending" | "done" | undefined>>({});

  function renderAction(item: RecoveryRow, action: "stage" | "restore", disabled: boolean) {
    const restoring = action === "restore";
    const key = restoring ? `restore-${item.existing_id}` : `stage-${item.source_url || item.key}`;
    const success = restoring ? "aiJobs.duplicates.restored" : "aiJobs.duplicates.staged";

    async function run() {
      if (running.current.has(key)) return;
      running.current.add(key);
      setStatus((old) => ({ ...old, [key]: "pending" }));
      try {
        if (restoring && item.existing_id != null) {
          await restoreTrashItem("job", item.existing_id);
        } else {
          await forceStageCandidateJob({
            title: item.title,
            company: item.company,
            location: item.city,
            salary: item.salary,
            source_url: safeExternalUrl(item.source_url) ? item.source_url : "",
            source: item.source ?? "",
            job_type: item.job_type ?? "",
          });
        }
      } catch {
        setStatus((old) => ({ ...old, [key]: undefined }));
        void message.error(t("aiJobs.duplicates.recoveryFailed"));
        return;
      } finally {
        running.current.delete(key);
      }
      setStatus((old) => ({ ...old, [key]: "done" }));
      void message.success(t(success));
      await onChanged();
    }

    if (status[key] === "done") return <Tag color="success">{t(success)}</Tag>;
    return (
      <Button
        size="small"
        type="link"
        disabled={disabled || undefined}
        loading={status[key] === "pending"}
        onClick={() => void run()}
      >
        {t(restoring ? "aiJobs.duplicates.restore" : "aiJobs.duplicates.forceStage")}
      </Button>
    );
  }
  return {
    renderStage: (item: RecoveryRow, disabled: boolean) => renderAction(item, "stage", disabled),
    renderRestore: (item: RecoveryRow, disabled: boolean) =>
      renderAction(item, "restore", disabled),
  };
}
