// SPDX-License-Identifier: Apache-2.0
/**
 * 公司名渲染：工商全名直达风鸟详情页，品牌简称走搜索页，查不了就渲染成纯文本 + 说明。
 *
 * 抽成组件而不是在每个表格里各写一遍：多个地方都要「有全名给链接、截断名给提示」，
 * 各写一份必然分叉——而分叉的表现是「有的地方能点、有的地方不能点」，用户会当成 bug。
 *
 * 链接行为：`target="_blank" rel="noopener noreferrer"` → 系统默认浏览器新标签。
 * 用户明确选了系统默认浏览器（不是投递专用浏览器 Ego Lite），因为风鸟与 BOSS 登录态无关，
 * 混进投递专用浏览器反而会污染那边的 profile。
 */
import { Tooltip, Typography } from "antd";
import type { MouseEvent } from "react";

import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import {
  companyLookupName,
  isAnonymousCompanyName,
  isFullCompanyName,
  riskbirdSearchUrlWithCity,
  riskbirdUrl,
} from "../../utils/companyLookup";

interface Props {
  /** 公司名（可能是品牌短名或带 `...` 的截断串）。 */
  name: string | null | undefined;
  /** 岗位地区：品牌简称额外给一条带城市的兜底搜索。 */
  location?: string | null;
  /** 为真时公司名不可点（如批量操作进行中）。 */
  disabled?: boolean;
  /** Return true when the primary link was handled. */
  onLookup?: (url: string) => boolean;
}

export default function CompanyName({ name, location, disabled = false, onLookup }: Props) {
  // 模块级 t()：必须订阅语言变化，否则切语言后提示语不重渲染。
  useLocale();

  const raw = (name ?? "").trim();
  if (!raw) return <Typography.Text type="secondary">-</Typography.Text>;

  const lookupName = companyLookupName(raw);
  const url = disabled ? null : riskbirdUrl(raw);
  const onClick =
    url && onLookup
      ? (event: MouseEvent<HTMLAnchorElement>) => {
          if (
            event.button !== 0 ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          if (onLookup(url)) event.preventDefault();
        }
      : undefined;

  // 工商全名：蓝色链接直达 /ent/，明确告诉用户这是登记主体而不是品牌。
  if (url !== null && isFullCompanyName(raw)) {
    return (
      <Tooltip title={t("company.lookupFullHint", { name: lookupName ?? raw })}>
        <Typography.Link href={url} target="_blank" rel="noopener noreferrer" onClick={onClick}>
          {raw}
        </Typography.Link>
      </Tooltip>
    );
  }

  // 品牌简称：主点击仍走搜索页；虚线下划线 + 「简称」小标让用户一眼分辨。
  if (url !== null) {
    const shortName = lookupName ?? raw;
    const citySearch = riskbirdSearchUrlWithCity(raw, location);
    return (
      <Tooltip
        title={
          <div>
            <div>{t("company.shortSearchHint", { name: shortName })}</div>
            {citySearch && (
              <Typography.Link
                href={citySearch.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "inherit",
                  textDecoration: "underline",
                  display: "inline-block",
                  marginTop: 4,
                }}
              >
                {t("company.searchWithCity", { city: citySearch.city, name: shortName })}
              </Typography.Link>
            )}
          </div>
        }
      >
        <span>
          <Typography.Link
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClick}
            style={{ textDecoration: "underline dashed", textUnderlineOffset: 3 }}
          >
            {raw}
          </Typography.Link>
          <Typography.Text type="secondary" style={{ fontSize: 11, marginLeft: 4 }}>
            {t("company.shortBadge")}
          </Typography.Text>
        </span>
      </Tooltip>
    );
  }

  // 查不了：说明原因，别让用户以为是按钮坏了。
  // 三种情况分开说——截断名要提示「补抓详情」，匿名占位不暗示能补，短名说明站点只给品牌名。
  const isTruncated = /\.\.\.$|…$/.test(raw);
  const hint = isTruncated
    ? t("company.truncatedHint")
    : isAnonymousCompanyName(raw)
      ? t("company.anonymousHint")
      : t("company.shortNameHint");
  return (
    <Tooltip title={hint}>
      <Typography.Text>{raw}</Typography.Text>
    </Tooltip>
  );
}
