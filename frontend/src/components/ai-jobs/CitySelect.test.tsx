// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { JobHuntCity } from "../../types/jobHunt";
import CitySelect from "./CitySelect";

const cities: JobHuntCity[] = [
  { code: "100010000", name: "全国", pinyin: "quanguo", initials: "qg", province: "", hot: true },
  {
    code: "101280100",
    name: "广州",
    pinyin: "guangzhou",
    initials: "gz",
    province: "广东",
    hot: true,
  },
  {
    code: "101210800",
    name: "嘉兴",
    pinyin: "jiaxing",
    initials: "jx",
    province: "浙江",
    hot: false,
  },
];

afterEach(cleanup);

function openSearch(query: string) {
  const input = screen.getByRole("combobox", { name: t("aiJobs.native.city") });
  fireEvent.mouseDown(input);
  fireEvent.change(input, { target: { value: query } });
}

it.each(["广", "GUANGZHOU", "Gz", "广东", "101280100"])(
  "matches cities by Chinese name, full pinyin, initials, province or code (%s)",
  async (query) => {
    const onChange = vi.fn();
    render(<CitySelect cities={cities} value="" onChange={onChange} />);
    openSearch(query);
    expect(screen.queryByText(cities[2].name)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText(cities[1].name));
    expect(onChange).toHaveBeenCalledWith("101280100");
  },
);

it.each(["火星城", "123456789"])("allows selecting a custom name or code (%s)", async (custom) => {
  const onChange = vi.fn();
  render(<CitySelect cities={cities} value="" onChange={onChange} />);
  openSearch(` ${custom} `);
  fireEvent.click(await screen.findByText(t("aiJobs.hunt.cityCustom", { city: custom })));
  expect(onChange).toHaveBeenCalledWith(custom);
});

it("groups nationwide and other cities once, then clears the selected value", async () => {
  const onChange = vi.fn();
  function ControlledCitySelect() {
    const [value, setValue] = useState("");
    return (
      <CitySelect
        cities={[...cities, cities[0]]}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  const { container } = render(<ControlledCitySelect />);
  openSearch("");
  expect(await screen.findByText(t("aiJobs.hunt.cityHot"))).toBeInTheDocument();
  expect(screen.getByText(t("aiJobs.hunt.cityOther"))).toBeInTheDocument();
  fireEvent.click(screen.getByText(t("aiJobs.hunt.cityNationwide")));
  expect(onChange).toHaveBeenLastCalledWith("100010000");
  const clear = container.querySelector(".ant-select-clear");
  if (!clear) throw new Error("City Select clear button is missing");
  fireEvent.click(clear);
  expect(onChange).toHaveBeenLastCalledWith("");
  expect(screen.getByText(t("aiJobs.hunt.cityPlaceholder"))).toBeVisible();
});
