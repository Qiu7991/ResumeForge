// SPDX-License-Identifier: Apache-2.0
import { Button } from "antd";
import type { JobFolder } from "../../api/jobFolders";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import "./jobFolderQuickMoveStyles.css";

interface Props {
  folders: readonly JobFolder[];
  current?: number | null;
  disabled: boolean;
  onMove: (folderId: number | null) => void;
}

export default function JobFolderQuickMove({ folders, current, disabled, onMove }: Props) {
  useLocale();
  const title = t("jobFolders.quickMove");
  return (
    <div className="job-folder-quick-move" role="group" aria-label={title}>
      <div className="job-folder-quick-title">{title}</div>
      <div className="job-folder-quick-list">
        {[{ id: null, name: t("jobFolders.uncategorized") }, ...folders].map(({ id, name }) => (
          <Button
            key={id ?? 0}
            className={current === id ? "job-folder-quick-current" : undefined}
            size="small"
            shape="round"
            aria-pressed={current === id}
            disabled={disabled || current === id || undefined}
            onClick={() => onMove(id)}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  );
}
