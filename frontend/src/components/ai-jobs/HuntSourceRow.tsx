// SPDX-License-Identifier: Apache-2.0
import { Checkbox, Select, Space, Tooltip, Typography } from "antd";
import type { ReactNode } from "react";

import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { JobHuntCity, JobHuntStatus } from "../../types/jobHunt";
import CitySelect from "./CitySelect";

const { Text } = Typography;

interface Props {
  status: JobHuntStatus;
  siteKey: string;
  onSiteKeyChange: (next: string) => void;
  city: string;
  cities: JobHuntCity[];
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
  cities,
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
    <>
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
              <CitySelect cities={cities} value={city} onChange={onCityChange} />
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
      </div>
      <div className="hunt-section hunt-actions">
        <Space wrap size={12}>
          <Tooltip title={t("aiJobs.native.autoScoreHint")}>
            <Checkbox checked={autoScore} onChange={(e) => onAutoScoreChange(e.target.checked)}>
              {t("aiJobs.native.autoScore")}
            </Checkbox>
          </Tooltip>
          {/* 组合数提示：4 词 × 3 页 = 12 次翻页，点之前先让人知道要跑多久。 */}
          <Text type="secondary" style={{ fontSize: 12 }}>
            {t("aiJobs.hunt.comboHint", {
              keywords: keywords || 1,
              pages: maxPages,
              total: (keywords || 1) * maxPages,
            })}
          </Text>
        </Space>
        {actions}
      </div>
    </>
  );
}
