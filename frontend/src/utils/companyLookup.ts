// SPDX-License-Identifier: Apache-2.0
/**
 * 公司名 → 风鸟（riskbird.com）查询链接。
 *
 * ## 两条官方 URL（均由风鸟前端路由实测确认）
 *
 * 1. **工商全名**（以有限公司 / 股份有限公司 / 合伙企业 / 事务所 / 研究院等法定后缀结尾）：
 *    ```
 *    https://www.riskbird.com/ent/{工商全名}.html
 *    ```
 *    直达公司工商注册详情页（无需 entid；首次会经登录回调跳回目标页）。
 *
 * 2. **品牌短名**（如 `示例品牌`、`示例科技`、`示例`）：
 *    ```
 *    https://www.riskbird.com/search/company?keyword={品牌短名}
 *    ```
 *    `/ent/` 只按精准工商全名索引，传短名会落到空白页；走官方「查公司」搜索路由
 *    （来自风鸟前端 `searchHooks`: `/search/company?keyword=...`）可直接列出候选企业。
 *
 * ## 截断名不给链接
 *
 * `示例市示例国际贸...` 去掉三点仍是残串，先提示用户补抓详情后再查。
 */

/** 风鸟公司精准详情页路径前缀（仅工商全名使用）。 */
const RISKBIRD_ENT_BASE = "https://www.riskbird.com/ent/";
/** 风鸟「查公司」搜索页路径前缀（品牌短名兜底使用）。 */
const RISKBIRD_SEARCH_BASE = "https://www.riskbird.com/search/company?keyword=";

/**
 * 中国工商/组织注册全名的常见法定后缀（允许尾部带地区/类型括号，如 `（有限合伙）`）。
 * 品牌短名如 `示例品牌`、`示例公司`、`示例市示例科技` 不命中此正则，改走搜索页。
 */
const LEGAL_ENTITY_SUFFIX_RE =
  /(?:有限公司|有限责任公司|股份有限公司|股份公司|集团有限公司|分公司|总公司|集团公司|合伙企业|有限合伙|事务所|研究院|研究所|设计院|医院|银行|信用社|合作社|营业部|办事处)(?:[（(][^）)]{1,16}[）)])?$/; // i18n-ok: 中国工商注册主体名称法定后缀正则，属领域协议匹配非界面文案

/**
 * 未公开雇主的占位名（招聘网站不给真实公司，只给这类文案）。
 *
 * 与后端 `services/job_hunt/company_name.py` 的匿名占位判定保持同向；
 * 这类名字不生成风鸟链接——搜索「某公司」只会得到一堆无关结果。
 */
const ANONYMOUS_COMPANY_RE =
  /^(?:猎头代招(?:[（(][^）)]{0,24}[）)])?|某[\u4e00-\u9fa5A-Za-z0-9/·\-\s]{1,24}(?:公司|企业|集团|机构)|雇主未公开|保密企业|匿名公司)$/; // i18n-ok: 招聘平台匿名雇主占位协议正则，非界面文案

/**
 * 详情页里被误当成公司名的界面文本。
 *
 * **这些中文是协议值**，必须与后端 `services/job_hunt/company_name.py` 的 `_UI_NOISE`
 * 逐字一致——两边不一致时，后端认为是噪声的名字前端却当成公司名，会给一个必然查不到的链接。
 */
// i18n-ok: 与后端 _UI_NOISE 逐字对应的协议值
const UI_NOISE = new Set(["公司", "企业", "查看", "更多", "详情", "首页", "招聘", "工商信息"]);

/** 判断名字是否像完整的工商注册全名（决定走直达 `/ent/` 还是搜索 `/search/company`）。 */
export function isFullCompanyName(raw: string | null | undefined): boolean {
  const name = (raw ?? "").trim();
  if (name.length < 5) return false;
  if (/\.\.\.$|…$/.test(name)) return false;
  return LEGAL_ENTITY_SUFFIX_RE.test(name);
}

/** 是否是招聘网站未公开雇主时给的匿名占位名。 */
export function isAnonymousCompanyName(raw: string | null | undefined): boolean {
  const name = (raw ?? "").trim();
  if (!name) return false;
  return ANONYMOUS_COMPANY_RE.test(name);
}

/**
 * 这个名字能否用来查风鸟。返回清理后的名字，不适合则 null。
 *
 * 判定与后端 `looks_like_company_name` 保持同向：非空、不是界面噪声、不是截断名、
 * 不是匿名占位、至少 2 字。
 */
export function companyLookupName(raw: string | null | undefined): string | null {
  const name = (raw ?? "").trim();
  if (!name) return null;
  if (UI_NOISE.has(name)) return null;
  if (isAnonymousCompanyName(name)) return null;
  // 截断名（尾随 ASCII 三点或省略号）：去掉标记也只是残名，查不到。
  if (/\.\.\.$|…$/.test(name)) return null;
  // 单字多为解析碎片；2 字及以上品牌名（如「示例」）可走搜索页。
  if (name.length < 2) return null;
  return name;
}

/**
 * 生成风鸟查询链接；名字不适合查询时返回 `null`。
 *
 * - 工商全名 → `/ent/{encodeURIComponent(name)}.html`（直达企业详情）
 * - 品牌短名 → `/search/company?keyword={encodeURIComponent(name)}`（避免 `/ent/` 落空白页）
 */
export function riskbirdUrl(raw: string | null | undefined): string | null {
  const name = companyLookupName(raw);
  if (name === null) return null;
  if (isFullCompanyName(name)) {
    return `${RISKBIRD_ENT_BASE}${encodeURIComponent(name)}.html`;
  }
  return `${RISKBIRD_SEARCH_BASE}${encodeURIComponent(name)}`;
}

/**
 * 从地区文本里取城市提示：`示例市·示例区·某地` / `示例-高新` / `示例/某区` → `示例`。
 *
 * 只取第一段并去掉末尾「市」；2–8 字且不含数字才返回，避免把地址、岗位编号之类的
 * 碎片当成城市塞进搜索词。
 */
export function extractCityHint(location: string | null | undefined): string | null {
  const first =
    (location ?? "")
      .trim()
      .split(/[·\-/]/)[0]
      ?.trim() ?? "";
  const city = first.replace(/市$/, ""); // i18n-ok: 地区文本末尾「市」后缀，属地址协议匹配非界面文案
  if (city.length < 2 || city.length > 8 || /\d/.test(city)) return null;
  return city;
}

/**
 * 品牌简称 + 城市兜底搜索：总部在外地的跨城公司，只按简称搜可能搜不到，
 * 带上城市能得到更聚焦的候选列表。
 *
 * 只有「简称本身不含城市名」时才值得加城市——`示例科技` + `示例` 会拼成
 * 无意义的重复关键词，反而把结果打散。
 */
export function riskbirdSearchUrlWithCity(
  raw: string | null | undefined,
  location: string | null | undefined,
): { city: string; url: string } | null {
  const name = companyLookupName(raw);
  if (name === null || isFullCompanyName(name)) return null;
  const city = extractCityHint(location);
  if (city === null || name.includes(city)) return null;
  return {
    city,
    url: `${RISKBIRD_SEARCH_BASE}${encodeURIComponent(`${city} ${name}`)}`,
  };
}

/**
 * 这个岗位是否需要补全公司全名：详情页的短名/匿名占位之外，其他来源不猜。
 *
 * 有描述的岗位也会因为「公司是短名」被选中——「补齐详情」现在同时补空 JD 与短名公司。
 */
export function needsCompanyFullName(
  company: string | null | undefined,
  sourceUrl: string | null | undefined,
): boolean {
  const name = (company ?? "").trim();
  if (!name || isFullCompanyName(name) || isAnonymousCompanyName(name)) return false;
  try {
    const url = new URL(sourceUrl ?? "");
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.pathname.includes("/job_detail/")
    );
  } catch {
    return false;
  }
}
