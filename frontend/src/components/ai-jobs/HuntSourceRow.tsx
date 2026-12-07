// SPDX-License-Identifier: Apache-2.0
/**
 * 采集的「数据源与动作」分组：去哪搜（平台 / 城市 / 翻页数）+ 开始按钮。
 *
 * 为什么从 `NativeJobHuntView` 抽出来：
 * 1. 职责本来就不同——上半区决定**搜什么**（关键词与站点筛选，改得频繁），
 *    这一区决定**这次跑哪儿、跑多久**（平台/城市/页数，一年改几次）；
 * 2. 页面文件已经顶到 500 行预算，而这两区之间没有共享状态，拆开不需要
 *    往上层传一堆回调。
 *
 * 所有值都受控：默认值与持久化在页面里（`usePersistentValue`），这里只负责渲染，
 * 不做任何"自己记住"的动作——两处各记一份必然分叉。
 */
import { Checkbox, Input, Select, Space, Tooltip, Typography } from "antd";
import type { ReactNode } from "react";

import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { JobHuntStatus } from "../../types/jobHunt";

const { Text } = Typography;

interface Props {
  status: JobHuntStatus;
  siteKey: string;
  onSiteKeyChange: (next: string) => void;
  city: string;
  onCityChange: (next: string) => void;
  maxPages: number;
  onMaxPagesChange: (next: number) => void;
  autoScore: boolean;
  onAutoScoreChange: (next: boolean) => void;
  keywords: number;
  actions: ReactNode;
}

export default function HuntSourceRow({
  status,
  siteKey,
  onSiteKeyChange,
  city,
  onCityChange,
  maxPages,
  onMaxPagesChange,
  autoScore,
  onAutoScoreChange,
  keywords,
  actions,
}: Props) {
  // 模块级 t() 不会自己重渲染：必须订阅语言变化，否则切语言后这一区不跟着变。
  useLocale();

  return (
    <div className="hunt-section">
      <div className="hunt-section-title">
        <Text strong>{t("aiJobs.hunt.sectionSource")}</Text>
      </div>
      <div className="hunt-source-row">
        <div className="hunt-field">
          <span className="hunt-field-label">{t("aiJobs.hunt.platform")}</span>
          <div className="hunt-field-control">
            <Select
              value={siteKey}
              onChange={onSiteKeyChange}
              style={{ width: "100%" }}
              options={status.platforms.map((platform) => ({
                value: platform.key,
                label: platform.name,
              }))}
              aria-label={t("aiJobs.hunt.platform")}
            />
          </div>
        </div>
        <div className="hunt-field">
          <span className="hunt-field-label">{t("aiJobs.native.city")}</span>
          <div className="hunt-field-control">
            <Input
              value={city}
              onChange={(e) => onCityChange(e.target.value)}
              aria-label={t("aiJobs.native.city")}
            />
          </div>
        </div>
        <div className="hunt-field">
          <span className="hunt-field-label">{t("aiJobs.hunt.pagesLabel")}</span>
          <div className="hunt-field-control">
            <Select
              value={maxPages}
              onChange={onMaxPagesChange}
              style={{ width: "100%" }}
              options={[1, 2, 3, 4, 5, 8, 10].map((n) => ({
                value: n,
                label: t("aiJobs.native.pages", { n }),
              }))}
              aria-label={t("aiJobs.hunt.pagesLabel")}
            />
          </div>
        </div>
      </div>

      <Space wrap size={12} style={{ marginTop: 12 }}>
        <Tooltip title={t("aiJobs.native.autoScoreHint")}>
          <Checkbox checked={autoScore} onChange={(e) => onAutoScoreChange(e.target.checked)}>
            {t("aiJobs.native.autoScore")}
          </Checkbox>
        </Tooltip>
        {actions}
        {/* 组合数提示：4 词 × 3 页 = 12 次翻页，点之前先让人知道要跑多久。 */}
        <Text type="secondary" style={{ fontSize: 12 }}>
          {t("aiJobs.hunt.comboHint", {
            keywords: keywords || 1,
            pages: maxPages,
            total: (keywords || 1) * maxPages,
          })}
        </Text>
      </Space>
    </div>
  );
}
