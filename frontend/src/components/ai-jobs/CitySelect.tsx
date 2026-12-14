// SPDX-License-Identifier: Apache-2.0
import { Select } from "antd";
import { useMemo, useState } from "react";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { JobHuntCity } from "../../types/jobHunt";
import { findCatalogCity, NATIONWIDE_CITY_CODE } from "./cityCatalogCache";

interface Props {
  cities: JobHuntCity[];
  value: string;
  onChange: (value: string) => void;
}

interface CityOption {
  value: string;
  label: string;
  searchable: string[];
  province?: string;
  custom?: boolean;
}

interface CityOptionGroup {
  label: string;
  options: CityOption[];
}

export default function CitySelect({ cities, value, onChange }: Props) {
  useLocale();
  const [search, setSearch] = useState("");
  const nationwideLabel = t("aiJobs.hunt.cityNationwide");
  const hotLabel = t("aiJobs.hunt.cityHot");
  const otherLabel = t("aiJobs.hunt.cityOther");
  const groups = useMemo(() => {
    const hot: CityOption[] = [];
    const others: CityOption[] = [];
    const seen = new Set<string>();
    for (const city of cities) {
      if (seen.has(city.code)) continue;
      seen.add(city.code);
      const label = city.code === NATIONWIDE_CITY_CODE ? nationwideLabel : city.name;
      (city.hot ? hot : others).push({
        value: city.code,
        label,
        searchable: [city.name, label, city.pinyin, city.initials, city.code].map((part) =>
          part.toLowerCase(),
        ),
        province: city.province.toLowerCase(),
      });
    }
    const result: CityOptionGroup[] = [];
    if (hot.length) result.push({ label: hotLabel, options: hot });
    if (others.length) result.push({ label: otherLabel, options: others });
    return result;
  }, [cities, nationwideLabel, hotLabel, otherLabel]);
  const query = search.trim();
  const exactMatch = groups.some(({ options }) =>
    options.some(({ searchable }) => searchable.includes(query.toLowerCase())),
  );
  const custom: CityOption = {
    value: query,
    label: t("aiJobs.hunt.cityCustom", { city: query }),
    searchable: [],
    custom: true,
  };
  const selected = findCatalogCity(cities, value)?.code ?? value;

  return (
    <Select<string | undefined, CityOption | CityOptionGroup>
      aria-label={t("aiJobs.native.city")}
      placeholder={t("aiJobs.hunt.cityPlaceholder")}
      value={selected || undefined}
      options={query && !exactMatch ? [...groups, custom] : groups}
      showSearch={{
        searchValue: search,
        onSearch: setSearch,
        filterOption: (input, option) => {
          if (!option || !("searchable" in option)) return false;
          const normalized = input.trim().toLowerCase();
          return Boolean(
            option.custom ||
            option.searchable.some((part) => part.includes(normalized)) ||
            option.province?.includes(normalized),
          );
        },
      }}
      allowClear
      style={{ width: "100%" }}
      onOpenChange={(open) => {
        if (!open) setSearch("");
      }}
      onChange={(next) => {
        setSearch("");
        onChange(next ?? "");
      }}
    />
  );
}
