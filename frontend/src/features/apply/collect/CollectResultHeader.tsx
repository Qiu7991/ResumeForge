// SPDX-License-Identifier: Apache-2.0
import { Segmented, Space, Switch, Typography } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";

type View = "pending" | "imported";

interface Props {
  view: View;
  onViewChange: (view: View) => void;
  taskId: number | null;
  onlyCurrentTask: boolean;
  onOnlyCurrentTaskChange: (checked: boolean) => void;
}

export default function CollectResultHeader({
  view,
  onViewChange,
  taskId,
  onlyCurrentTask,
  onOnlyCurrentTaskChange,
}: Props) {
  useLocale();
  const currentTaskLabel = t("collectResult.filter.currentTaskOnly");
  const hint = onlyCurrentTask ? "collectResult.hintCurrentTask" : "collectResult.hint";
  return (
    <Space size={8} wrap>
      <Typography.Text strong>{t("collectResult.title")}</Typography.Text>
      <Segmented<View>
        size="small"
        value={view}
        onChange={onViewChange}
        options={[
          { label: t("collectResult.view.pending"), value: "pending" },
          { label: t("collectResult.view.imported"), value: "imported" },
        ]}
      />
      {view === "pending" && taskId !== null && (
        <Space size={4}>
          <Switch
            size="small"
            aria-label={currentTaskLabel}
            checked={onlyCurrentTask}
            onChange={onOnlyCurrentTaskChange}
          />
          <Typography.Text>{currentTaskLabel}</Typography.Text>
        </Space>
      )}
      <Typography.Text type="secondary">
        {t(view === "pending" ? hint : "collectResult.imported.hint")}
      </Typography.Text>
    </Space>
  );
}
