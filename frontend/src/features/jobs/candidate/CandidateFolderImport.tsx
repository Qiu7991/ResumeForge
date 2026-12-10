// SPDX-License-Identifier: Apache-2.0
import { Button, Space } from "antd";
import { useState } from "react";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import JobFolderSelect from "../JobFolderSelect";

export default function CandidateFolderImport({
  busy,
  importing,
  onImport,
}: {
  busy: boolean;
  importing: boolean;
  onImport: (id: number | null) => void;
}) {
  useLocale();
  const [folder, setFolder] = useState<number | null>(null);
  return (
    <Space wrap size={8}>
      <JobFolderSelect target value={folder} disabled={busy || undefined} onChange={setFolder} />
      <Button
        size="small"
        type="primary"
        disabled={busy || undefined}
        loading={importing}
        onClick={() => onImport(folder)}
      >
        {t("jobFolders.importSelected")}
      </Button>
    </Space>
  );
}
