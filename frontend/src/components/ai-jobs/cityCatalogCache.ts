// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { getJobHuntCities } from "../../api/jobHunt";
import type { JobHuntCity, JobHuntCityCatalog } from "../../types/jobHunt";

export const CITY_CATALOG_KEY = "rf.aiJobs.hunt.cityCatalog.v1";
export const CITY_CATALOG_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const NATIONWIDE_CITY_CODE = "100010000";

const FALLBACK_CITIES: JobHuntCity[] = [
  [NATIONWIDE_CITY_CODE, "全国", "quanguo", "qg", ""], // i18n-ok: BOSS 城市与省份协议值
  ["101010100", "北京", "beijing", "bj", "北京"], // i18n-ok: BOSS 城市与省份协议值
  ["101020100", "上海", "shanghai", "sh", "上海"], // i18n-ok: BOSS 城市与省份协议值
  ["101280100", "广州", "guangzhou", "gz", "广东"], // i18n-ok: BOSS 城市与省份协议值
  ["101280600", "深圳", "shenzhen", "sz", "广东"], // i18n-ok: BOSS 城市与省份协议值
  ["101210100", "杭州", "hangzhou", "hz", "浙江"], // i18n-ok: BOSS 城市与省份协议值
  ["101030100", "天津", "tianjin", "tj", "天津"], // i18n-ok: BOSS 城市与省份协议值
  ["101110100", "西安", "xian", "xa", "陕西"], // i18n-ok: BOSS 城市与省份协议值
  ["101190400", "苏州", "suzhou", "sz", "江苏"], // i18n-ok: BOSS 城市与省份协议值
  ["101200100", "武汉", "wuhan", "wh", "湖北"], // i18n-ok: BOSS 城市与省份协议值
  ["101230200", "厦门", "xiamen", "xm", "福建"], // i18n-ok: BOSS 城市与省份协议值
  ["101250100", "长沙", "changsha", "cs", "湖南"], // i18n-ok: BOSS 城市与省份协议值
  ["101270100", "成都", "chengdu", "cd", "四川"], // i18n-ok: BOSS 城市与省份协议值
  ["101180100", "郑州", "zhengzhou", "zz", "河南"], // i18n-ok: BOSS 城市与省份协议值
  ["101040100", "重庆", "chongqing", "cq", "重庆"], // i18n-ok: BOSS 城市与省份协议值
].map(([code, name, pinyin, initials, province]) => ({
  code,
  name,
  pinyin,
  initials,
  province,
  hot: true,
}));

const FALLBACK_CATALOG: JobHuntCityCatalog = {
  cities: FALLBACK_CITIES,
  source: "fallback",
  fetched_at: null,
};

function isCity(value: unknown): value is JobHuntCity {
  if (!value || typeof value !== "object") return false;
  const { code, name, pinyin, initials, province, hot } = value as Partial<JobHuntCity>;
  return (
    typeof code === "string" &&
    /^[0-9]{9}$/.test(code) &&
    typeof name === "string" &&
    name.length > 0 &&
    typeof pinyin === "string" &&
    typeof initials === "string" &&
    typeof province === "string" &&
    typeof hot === "boolean"
  );
}

function isCatalog(value: unknown): value is JobHuntCityCatalog {
  if (!value || typeof value !== "object") return false;
  const { cities, source, fetched_at: fetchedAt } = value as Partial<JobHuntCityCatalog>;
  return (
    Array.isArray(cities) &&
    cities.length > 0 &&
    cities.every(isCity) &&
    (source === "fallback"
      ? fetchedAt === null
      : (source === "remote" ||
          source === "memory" ||
          source === "disk" ||
          source === "stale_cache") &&
        typeof fetchedAt === "number" &&
        Number.isFinite(fetchedAt))
  );
}

function readCityCatalog(): JobHuntCityCatalog | undefined {
  try {
    const cached: unknown = JSON.parse(window.localStorage.getItem(CITY_CATALOG_KEY) ?? "null");
    return isCatalog(cached) ? cached : undefined;
  } catch {
    return undefined;
  }
}

function isFresh(catalog: JobHuntCityCatalog | undefined): boolean {
  if (!catalog || catalog.fetched_at === null) return false;
  const age = Date.now() - catalog.fetched_at * 1000;
  return age >= 0 && age < CITY_CATALOG_TTL_MS;
}

let pendingCatalog: Promise<JobHuntCityCatalog> | undefined;

async function fetchCityCatalog(): Promise<JobHuntCityCatalog> {
  let catalog = FALLBACK_CATALOG;
  try {
    const response = await getJobHuntCities();
    // 离线时采用本机内置城市，保留省份字段与语言切换所需的完整信息。
    if (isCatalog(response) && response.source !== "fallback") catalog = response;
  } catch {
    // 旧版本接口不存在或浏览器离线时仍可选择城市。
  }
  try {
    window.localStorage.setItem(CITY_CATALOG_KEY, JSON.stringify(catalog));
  } catch {
    // 浏览器禁用存储时，当前页面仍可使用已返回的城市。
  }
  return catalog;
}

export function useCityCatalog(): JobHuntCity[] {
  const [cities, setCities] = useState(() => readCityCatalog()?.cities ?? FALLBACK_CITIES);
  useEffect(() => {
    if (isFresh(readCityCatalog())) return;
    let active = true;
    pendingCatalog ??= fetchCityCatalog().finally(() => {
      pendingCatalog = undefined;
    });
    void pendingCatalog.then((catalog) => {
      if (active) setCities(catalog.cities);
    });
    return () => {
      active = false;
    };
  }, []);
  return cities;
}

export function findCatalogCity(cities: JobHuntCity[], value: string): JobHuntCity | undefined {
  const query = value.trim().toLowerCase();
  return cities.find(
    (city) => city.code === query || city.name.toLowerCase() === query || city.pinyin === query,
  );
}
