// SPDX-License-Identifier: Apache-2.0
import { Switch, Segmented, Typography } from "antd";
import { useId } from "react";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CollectResultView } from "./useCollectResultState";

interface Props {
  signals: {
    directOnly: boolean;
    setDirectOnly: (value: boolean) => void;
    hideWarning: boolean;
    setHideWarning: (value: boolean) => void;
    directCount: number;
    warningCount: number;
  };
  view: CollectResultView;
  onViewChange: (view: CollectResultView) => void;
  hideTitle?: boolean;
  hasRun: boolean;
  currentRunCount: number;
  pendingCount: number;
  lowScoreCount?: number;
}

export default function CollectResultHeader({
  signals,
  view,
  onViewChange,
  hideTitle = false,
  hasRun,
  currentRunCount,
  pendingCount,
  lowScoreCount,
}: Props) {
  useLocale();
  const groupId = useId();
  const hints = {
    current: "collectResult.hintCurrentTask",
    pending: "collectResult.hint",
    low_score: "collectResult.hintLowScore",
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
            disabled: !hasRun,
          },
          {
            label: t(
              lowScoreCount === undefined
                ? "collectResult.view.pending"
                : "collectResult.view.eligiblePending",
              { count: pendingCount },
            ),
            value: "pending",
          },
          ...(lowScoreCount === undefined
            ? []
            : [
                {
                  label: t("collectResult.view.lowScore", { count: lowScoreCount }),
                  value: "low_score" as const,
                },
              ]),
          { label: t("collectResult.view.imported"), value: "imported" },
        ]}
      />
      <span className="collect-result-view-hint">{t(hints[view])}</span>
      {view !== "imported" && (
        <>
          <label>
            <Switch size="small" checked={signals.directOnly} onChange={signals.setDirectOnly} />{" "}
            {t("collectResult.signal.only", { count: signals.directCount })}
          </label>
          <label>
            <Switch size="small" checked={signals.hideWarning} onChange={signals.setHideWarning} />{" "}
            {t("collectResult.signal.hide", { count: signals.warningCount })}
          </label>
        </>
      )}
    </div>
  );
}
