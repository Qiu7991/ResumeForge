// SPDX-License-Identifier: Apache-2.0
import { Button, Space, type ButtonProps } from "antd";
import { useState } from "react";
import type { JobFolder } from "../../../api/jobFolders";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import JobFolderSelect from "../JobFolderSelect";

export default function CandidateFolderImport({
  busy,
  importing,
  onImport,
  folders,
  label,
  icon,
  hasSelection = true,
}: {
  busy: boolean;
  importing: boolean;
  onImport: (id: number | null) => void;
  folders?: readonly JobFolder[];
  label?: string;
  icon?: ButtonProps["icon"];
  hasSelection?: boolean;
}) {
  useLocale();
  const [folder, setFolder] = useState<number | null>(null);
  const importLabel = label ?? t("jobFolders.importSelected");
  return (
    <Space wrap size={8}>
      <JobFolderSelect
        target
        items={folders}
        size="small"
        value={folder}
        disabled={busy || undefined}
        onChange={setFolder}
      />
      <Button
        size="small"
        type="primary"
        icon={icon}
        aria-label={importLabel}
        disabled={busy || !hasSelection || undefined}
        loading={importing}
        onClick={() => onImport(folder)}
      >
        {importLabel}
      </Button>
    </Space>
  );
}
