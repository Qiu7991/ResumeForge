// SPDX-License-Identifier: Apache-2.0
import { Segmented, Typography } from "antd";
import { useId } from "react";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CollectResultView } from "./useCollectResultState";

interface Props {
  view: CollectResultView;
  onViewChange: (view: CollectResultView) => void;
  hideTitle?: boolean;
  hasRun: boolean;
  currentRunCount: number;
  pendingCount: number;
}

export default function CollectResultHeader({
  view,
  onViewChange,
  hideTitle = false,
  hasRun,
  currentRunCount,
  pendingCount,
}: Props) {
  useLocale();
  const groupId = useId();
  const hints = {
    current: "collectResult.hintCurrentTask",
    pending: "collectResult.hint",
    imported: "collectResult.imported.hint",
  } as const;
  return (
    <div className="collect-result-header">
      {!hideTitle && <Typography.Text strong>{t("collectResult.title")}</Typography.Text>}
      <Segmented<CollectResultView>
        className="collect-result-view"
        size="small"
        name={`collect-result-view-${groupId}`}
        aria-label={t("aiJobs.hunt.resultTitle")}
        value={view}
        onChange={onViewChange}
        options={[
          {
            label: t("collectResult.view.current", { count: currentRunCount }),
            value: "current",
            disabled: !hasRun || undefined,
          },
          { label: t("collectResult.view.pending", { count: pendingCount }), value: "pending" },
          { label: t("collectResult.view.imported"), value: "imported" },
        ]}
      />
      <span className="collect-result-view-hint">{t(hints[view])}</span>
    </div>
  );
}
