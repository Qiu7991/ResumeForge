// SPDX-License-Identifier: Apache-2.0
import {
  DownOutlined,
  FileTextOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SnippetsOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Button, Dropdown, Popconfirm, Select, Space, Switch, Tooltip, Typography } from "antd";
import type { ReactNode } from "react";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { QueueStatus } from "../../../types";
import {
  admissionFilterOptions,
  statusFilterOptions,
  type AdmissionFilterValue,
} from "./filterOptions";
import { UnsupportedQueueMenu } from "./UnsupportedQueueMenu";

export function QueueFilterBar({
  statusFilter,
  onStatusChange,
  admissionFilter,
  onAdmissionChange,
  favoriteOnly,
  onFavoriteOnlyChange,
  queueTotal,
  filteredCount,
  filterActive,
  selectedCount,
  selectableCount,
  unsupportedCount,
  closedCount,
  busy,
  batchRemoving,
  loading,
  onSelectAll,
  onClearSelection,
  onRemoveSelected,
  onRemoveUnsupported,
  onRemoveClosed,
  onPreflight,
  preflightLoading,
  onReload,
  onBatchTemplate,
  onResumeFit,
  guide,
  greetingRunning,
  missingGreetingCount,
  onStartGreetings,
  batchConfirming,
  confirmableCount,
  onConfirmGreetings,
}: {
  statusFilter: QueueStatus | undefined;
  onStatusChange: (value: QueueStatus | undefined) => void;
  admissionFilter: AdmissionFilterValue | undefined;
  onAdmissionChange: (value: AdmissionFilterValue | undefined) => void;
  favoriteOnly: boolean;
  onFavoriteOnlyChange: (value: boolean) => void;
  queueTotal: number;
  filteredCount: number;
  filterActive: boolean;
  selectedCount: number;
  selectableCount: number;
  unsupportedCount: number;
  closedCount: number;
  busy: boolean;
  batchRemoving: boolean;
  loading: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onRemoveSelected: () => void;
  onRemoveUnsupported: () => void;
  onRemoveClosed: () => Promise<void>;
  onPreflight: () => void;
  preflightLoading: boolean;
  onReload: () => void;
  onBatchTemplate: () => void;
  onResumeFit: () => void;
  guide?: ReactNode;
  greetingRunning: boolean;
  missingGreetingCount: number;
  onStartGreetings: (overwrite: boolean) => void;
  batchConfirming: boolean;
  confirmableCount: number;
  onConfirmGreetings: () => Promise<void>;
}) {
  useLocale();

  const selectAll = (
    <Tooltip title={t("applyQueue.filter.selectAllHint")}>
      <Button disabled={busy || selectableCount === 0} onClick={onSelectAll}>
        {t("applyQueue.filter.selectAll")}
      </Button>
    </Tooltip>
  );

  if (selectedCount > 0) {
    const generateDisabled = busy || greetingRunning;
    const generateType = missingGreetingCount > 0 ? "primary" : "default";
    const generateLabel = t("applyQueue.action.batchGreeting");
    const confirmDisabled =
      busy || batchRemoving || loading || greetingRunning || confirmableCount === 0;
    const confirmLabel = t("applyQueue.action.batchConfirmGreeting", { count: confirmableCount });
    const moreLabel = t("applyQueue.action.moreBatch");

    return (
      <div className="apply-queue-head apply-queue-head-selected">
        <Typography.Text strong className="apply-queue-count">
          {t("applyQueue.filter.countSelected", { selected: selectedCount })}
        </Typography.Text>
        {selectAll}
        <Button type="link" size="small" disabled={busy} onClick={onClearSelection}>
          {t("applyQueue.filter.clearSelection")}
        </Button>
        <Space.Compact>
          <Tooltip title={t("applyQueue.action.batchGreetingTooltip")}>
            <Button
              type={generateType}
              icon={<ThunderboltOutlined />}
              aria-label={generateLabel}
              disabled={generateDisabled}
              onClick={() => onStartGreetings(false)}
            >
              {generateLabel}
            </Button>
          </Tooltip>
          <Dropdown
            trigger={["click"]}
            disabled={generateDisabled}
            menu={{
              items: [
                {
                  key: "overwrite",
                  label: t("applyQueue.action.batchGreetingRegenerate"),
                  onClick: () => onStartGreetings(true),
                },
              ],
            }}
          >
            <Button
              type={generateType}
              icon={<DownOutlined />}
              aria-label={t("applyQueue.action.batchGreetingOptions")}
              aria-haspopup="menu"
              disabled={generateDisabled}
            />
          </Dropdown>
        </Space.Compact>
        <Tooltip
          title={
            confirmableCount === 0 ? t("applyQueue.action.batchConfirmGreetingEmpty") : undefined
          }
          trigger={["hover", "focus"]}
        >
          <span tabIndex={confirmableCount === 0 ? 0 : undefined}>
            <Popconfirm
              title={t("applyQueue.confirm.greetingsTitle")}
              description={t("applyQueue.confirm.greetingsBody", { count: confirmableCount })}
              okText={t("applyQueue.confirm.greetingsAction")}
              cancelText={t("common.action.cancel")}
              disabled={confirmDisabled || batchConfirming}
              onConfirm={onConfirmGreetings}
            >
              <Button
                type={missingGreetingCount === 0 && confirmableCount > 0 ? "primary" : "default"}
                aria-label={confirmLabel}
                disabled={confirmDisabled}
                loading={batchConfirming}
              >
                {confirmLabel}
              </Button>
            </Popconfirm>
          </span>
        </Tooltip>
        <Dropdown
          trigger={["click"]}
          disabled={batchConfirming}
          menu={{
            items: [
              {
                key: "resumeFit",
                label: t("applyQueue.insights.fit.action"),
                icon: <FileTextOutlined aria-hidden />,
                onClick: onResumeFit,
              },
              {
                key: "template",
                label: t("applyQueue.template.batch"),
                icon: <SnippetsOutlined aria-hidden />,
                onClick: onBatchTemplate,
              },
            ],
          }}
        >
          <Button
            icon={<DownOutlined />}
            iconPlacement="end"
            aria-label={moreLabel}
            aria-haspopup="menu"
            disabled={batchConfirming}
          >
            {moreLabel}
          </Button>
        </Dropdown>
        <Popconfirm
          title={t("applyQueue.confirm.removeSelectedTitle")}
          description={t("applyQueue.confirm.removeBody")}
          okText={t("applyQueue.action.removeShort")}
          cancelText={t("common.action.cancel")}
          okButtonProps={{ danger: true }}
          disabled={busy || batchRemoving}
          onConfirm={onRemoveSelected}
        >
          <Button
            className="apply-queue-remove-selected"
            danger
            disabled={busy}
            loading={batchRemoving}
          >
            {t("applyQueue.action.removeSelected")}
          </Button>
        </Popconfirm>
      </div>
    );
  }

  return (
    <div className="apply-queue-head">
      <div className="apply-queue-filters">
        <Select
          allowClear
          placeholder={t("applyQueue.filter.byStatus")}
          style={{ width: 116 }}
          value={statusFilter}
          onChange={(value) => onStatusChange(value as QueueStatus | undefined)}
          options={statusFilterOptions()}
          aria-label={t("applyQueue.filter.byStatus")}
        />
        <Select
          allowClear
          placeholder={t("applyQueue.filter.byAdmission")}
          style={{ width: 116 }}
          value={admissionFilter}
          onChange={(value) => onAdmissionChange(value as AdmissionFilterValue | undefined)}
          options={admissionFilterOptions()}
          aria-label={t("applyQueue.filter.byAdmission")}
        />
        <Space size={6} className="apply-queue-favorite">
          <Switch
            size="small"
            checked={favoriteOnly}
            onChange={onFavoriteOnlyChange}
            aria-label={t("applyQueue.filter.favoriteOnly")}
          />
          <Typography.Text>{t("applyQueue.filter.favoriteOnly")}</Typography.Text>
        </Space>
        <Typography.Text type="secondary" className="apply-queue-count">
          {filterActive
            ? t("applyQueue.filter.countFiltered", { total: queueTotal, shown: filteredCount })
            : t("applyQueue.filter.count", { total: queueTotal })}
        </Typography.Text>
        {selectAll}
      </div>
      <div className="apply-queue-tools">
        <Tooltip title={t("applyQueue.action.preflight")}>
          <Button
            icon={<SafetyCertificateOutlined />}
            aria-label={t("applyQueue.action.preflight")}
            loading={preflightLoading}
            disabled={busy}
            onClick={onPreflight}
          />
        </Tooltip>
        <Tooltip title={t("common.action.refresh")}>
          <Button
            icon={<ReloadOutlined />}
            aria-label={t("common.action.refresh")}
            loading={loading}
            onClick={onReload}
          />
        </Tooltip>
        <UnsupportedQueueMenu count={unsupportedCount} busy={busy} onRemove={onRemoveUnsupported} />
        {closedCount > 0 && (
          <Popconfirm
            title={t("applyQueue.confirm.removeClosedTitle")}
            description={t("applyQueue.confirm.removeClosedBody", { count: closedCount })}
            okText={t("applyQueue.action.remove")}
            cancelText={t("common.action.cancel")}
            okButtonProps={{ danger: true }}
            onConfirm={onRemoveClosed}
          >
            <Button disabled={busy || batchRemoving}>
              {t("applyQueue.action.removeClosed", { count: closedCount })}
            </Button>
          </Popconfirm>
        )}
        {guide}
      </div>
    </div>
  );
}
