// SPDX-License-Identifier: Apache-2.0
import { Select, type SelectProps } from "antd";
import { useContext } from "react";
import type { JobFolder } from "../../api/jobFolders";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { JobFolderContext } from "./jobFolderContext";

export default function JobFolderSelect({
  value,
  onChange,
  id,
  disabled,
  target,
  currentName,
  items,
  size,
}: {
  value?: number | null;
  onChange?: (value: number | null) => void;
  id?: string;
  disabled?: boolean;
  target?: boolean;
  currentName?: string | null;
  items?: readonly JobFolder[];
  size?: SelectProps["size"];
}) {
  useLocale();
  const folders = useContext(JobFolderContext);
  const options = [
    { value: 0, label: t("jobFolders.uncategorized") },
    ...(items ?? folders?.items ?? []).map(({ id, name }) => ({ value: id, label: name })),
  ];
  if (value && currentName && !options.some((option) => option.value === value)) {
    options.push({ value, label: currentName });
  }
  return (
    <Select
      id={id}
      aria-label={t(target ? "jobFolders.target" : "jobFolders.field")}
      value={value ?? 0}
      size={size}
      options={options}
      disabled={disabled || undefined}
      onChange={(next: number) => onChange?.(next || null)}
      style={{ minWidth: 144 }}
    />
  );
}
