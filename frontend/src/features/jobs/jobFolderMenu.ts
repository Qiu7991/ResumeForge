// SPDX-License-Identifier: Apache-2.0
import type { JobFolder } from "../../api/jobFolders";
import type { RowActionItem } from "../../components/common/RowActions";
import { t } from "../../i18n";

export function jobFolderMenu(
  items: readonly JobFolder[],
  move: (folderId: number | null) => void,
  current?: number | null,
): RowActionItem {
  return {
    key: "move-folder",
    label: t("jobFolders.move"),
    children: [{ id: null, name: t("jobFolders.uncategorized") }, ...items].map(({ id, name }) => ({
      key: `move-folder-${id ?? 0}`,
      label: name,
      showFullLabel: true,
      disabled: current === id,
      onClick: () => move(id),
    })),
  };
}
