// SPDX-License-Identifier: Apache-2.0
import { CloseOutlined } from "@ant-design/icons";
import { Badge, Button, Space, Tooltip, Typography } from "antd";
import { usePersistentValue } from "../../hooks/usePersistentValue";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { isDesktopShell } from "../desktop/desktopShellBridge";
import { closeRiskbirdCompanion, focusRiskbirdCompanion } from "./riskbirdCompanion";
import type { useRiskbirdCompanion } from "./useRiskbirdCompanion";

const SPLIT_TIP_KEY = "jobforge.riskbirdCompanion.splitTipDismissed";

export default function RiskbirdCompanionControl({
  isOpen,
  url,
  blocked,
  open,
}: ReturnType<typeof useRiskbirdCompanion>) {
  useLocale();
  const [tipDismissed, setTipDismissed] = usePersistentValue(
    SPLIT_TIP_KEY,
    false,
    (raw) => raw === true,
  );
  const disabledHint = isDesktopShell()
    ? t("jobDetail.riskbird.browserOnly")
    : !url
      ? t("jobDetail.riskbird.unavailable")
      : undefined;

  return (
    <div className="job-detail-riskbird">
      {isOpen ? (
        <>
          <Space size="small" wrap>
            <span role="status">
              <Badge status="success" text={t("jobDetail.riskbird.active")} />
            </span>
            <Button size="small" onClick={focusRiskbirdCompanion}>
              {t("jobDetail.riskbird.focus")}
            </Button>
            <Button size="small" onClick={closeRiskbirdCompanion}>
              {t("jobDetail.riskbird.close")}
            </Button>
          </Space>
          {!url && (
            <Typography.Text type="secondary" role="status">
              {t("jobDetail.riskbird.skipped")}
            </Typography.Text>
          )}
          {!tipDismissed && (
            <div className="job-detail-riskbird-tip">
              <Typography.Text type="secondary">
                {t("jobDetail.riskbird.splitTip", { shortcut: "Win + →" })}
              </Typography.Text>
              <Button
                type="text"
                size="small"
                icon={<CloseOutlined aria-hidden="true" />}
                aria-label={t("jobDetail.riskbird.dismissTip")}
                onClick={() => setTipDismissed(true)}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <div>
            <Tooltip title={disabledHint} trigger={["hover", "focus"]}>
              <span tabIndex={disabledHint ? 0 : undefined}>
                <Button size="small" disabled={!!disabledHint || undefined} onClick={open}>
                  {t("jobDetail.riskbird.open")}
                </Button>
              </span>
            </Tooltip>
          </div>
          {blocked && (
            <Typography.Text type="warning" role="alert">
              {t("jobDetail.riskbird.blocked")}
            </Typography.Text>
          )}
        </>
      )}
    </div>
  );
}
