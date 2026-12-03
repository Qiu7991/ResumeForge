// SPDX-License-Identifier: Apache-2.0
/** 公司名展示：工商全名直达详情页，品牌简称走搜索页，匿名雇主只给纯文本。 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { t } from "../../i18n";
import CompanyName from "./CompanyName";

describe("CompanyName", () => {
  it("工商全名直达风鸟详情页，不显示简称标记", () => {
    const name = "示例市示例传媒科技有限公司";
    render(<CompanyName name={name} location="示例市·示例区" />);

    const link = screen.getByRole("link", { name });
    expect(link).toHaveAttribute(
      "href",
      `https://www.riskbird.com/ent/${encodeURIComponent(name)}.html`,
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByText(t("company.shortBadge"))).not.toBeInTheDocument();
  });

  it("品牌简称显示简称标记，主链走搜索页并带城市兜底链接", async () => {
    render(<CompanyName name="示例科技" location="测试市·测试区" />);

    const link = screen.getByRole("link", { name: "示例科技" });
    expect(link).toHaveAttribute(
      "href",
      `https://www.riskbird.com/search/company?keyword=${encodeURIComponent("示例科技")}`,
    );
    expect(screen.getByText(t("company.shortBadge"))).toBeInTheDocument();

    fireEvent.mouseEnter(link);
    const tooltip = await screen.findByRole("tooltip");
    const cityLink = within(tooltip).getByRole("link");
    expect(cityLink).toHaveAttribute(
      "href",
      `https://www.riskbird.com/search/company?keyword=${encodeURIComponent("测试 示例科技")}`,
    );
    expect(cityLink).toHaveTextContent(
      t("company.searchWithCity", { city: "测试", name: "示例科技" }),
    );
  });

  it("匿名雇主渲染纯文本，没有链接", async () => {
    const name = "某示例科技公司";
    render(<CompanyName name={name} location="示例市" />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByText(name));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent(t("company.anonymousHint"));
  });
});
