// SPDX-License-Identifier: Apache-2.0
/** 公司名 → 风鸟链接（工商全名直达详情页，品牌短名走搜索页）。 */
import { describe, expect, it } from "vitest";

import {
  companyLookupName,
  extractCityHint,
  isAnonymousCompanyName,
  isFullCompanyName,
  needsCompanyFullName,
  riskbirdSearchUrlWithCity,
  riskbirdUrl,
} from "./companyLookup";

describe("riskbirdUrl", () => {
  it("工商全名生成公司详情页链接", () => {
    // URL 格式是实测确认的：ent/{全名}.html，不需要 entid。
    const name = "示例市示例传媒科技有限公司";
    expect(isFullCompanyName(name)).toBe(true);
    expect(riskbirdUrl(name)).toBe(`https://www.riskbird.com/ent/${encodeURIComponent(name)}.html`);
  });

  it("股份公司是工商全名", () => {
    const name = "示例科技股份公司";
    expect(isFullCompanyName(name)).toBe(true);
    expect(riskbirdUrl(name)).toBe(`https://www.riskbird.com/ent/${encodeURIComponent(name)}.html`);
  });

  it("括号等特殊字符被正确编码", () => {
    // 公司名里常有全角括号，裸拼会让 URL 断在第一个特殊字符上。
    const url = riskbirdUrl("示例网络科技（示例）有限公司");
    expect(url).not.toBeNull();
    expect(url).toContain("%EF%BC%88"); // （ 的 UTF-8 编码
    expect(url).toContain(".html");
  });

  it("品牌短名走风鸟「查公司」搜索页，避免 /ent/ 落空白页", () => {
    for (const shortName of ["示例品牌", "示例科技", "示例公司", "示例电商科技", "示例"]) {
      expect(isFullCompanyName(shortName)).toBe(false);
      expect(riskbirdUrl(shortName)).toBe(
        `https://www.riskbird.com/search/company?keyword=${encodeURIComponent(shortName)}`,
      );
    }
  });

  it("截断名不给链接", () => {
    // `示例市示例国际贸...` 去掉三点是 `示例市示例国际贸`，风鸟照样查不到。
    // 给一个必然失败的链接比不给更差——用户会以为功能坏了。
    expect(riskbirdUrl("示例市示例国际贸...")).toBeNull();
    expect(riskbirdUrl("示例市示例国际贸…")).toBeNull();
  });

  it("匿名雇主占位不给链接", () => {
    expect(isAnonymousCompanyName("猎头代招（示例）")).toBe(true);
    expect(isAnonymousCompanyName("某示例科技公司")).toBe(true);
    expect(riskbirdUrl("猎头代招（示例）")).toBeNull();
    expect(riskbirdUrl("某示例科技公司")).toBeNull();
    expect(riskbirdUrl("雇主未公开")).toBeNull();
  });

  it("界面噪声文本不给链接", () => {
    // 后端解析详情页时可能命中导航菜单「公司」。
    expect(riskbirdUrl("公司")).toBeNull();
    expect(riskbirdUrl("查看")).toBeNull();
  });

  it("空串或单字碎片不给链接", () => {
    expect(riskbirdUrl("a")).toBeNull();
    expect(riskbirdUrl("")).toBeNull();
    expect(riskbirdUrl(null)).toBeNull();
  });
});

describe("companyLookupName", () => {
  it("返回清理过的名字或 null", () => {
    expect(companyLookupName("  示例市示例传媒科技有限公司  ")).toBe("示例市示例传媒科技有限公司");
    expect(companyLookupName("  示例  ")).toBe("示例");
    expect(companyLookupName("x")).toBeNull();
  });
});

describe("extractCityHint", () => {
  it("取地区文本第一段并去掉末尾「市」", () => {
    expect(extractCityHint("示例市·示例区·某地")).toBe("示例");
    expect(extractCityHint("示例-高新")).toBe("示例");
    expect(extractCityHint("示例/某区")).toBe("示例");
  });

  it("过长、含数字或空段返回 null", () => {
    expect(extractCityHint("示例123")).toBeNull();
    expect(extractCityHint("示例示例示例示例示例市")).toBeNull();
    expect(extractCityHint("")).toBeNull();
    expect(extractCityHint(null)).toBeNull();
  });
});

describe("riskbirdSearchUrlWithCity", () => {
  it("品牌简称拼上城市生成兜底搜索链接", () => {
    expect(riskbirdSearchUrlWithCity("示例科技", "测试市·测试区")).toEqual({
      city: "测试",
      url: `https://www.riskbird.com/search/company?keyword=${encodeURIComponent("测试 示例科技")}`,
    });
  });

  it("简称已含城市名、已是全名或没有城市时返回 null", () => {
    expect(riskbirdSearchUrlWithCity("示例科技", "示例市")).toBeNull();
    expect(riskbirdSearchUrlWithCity("示例市示例传媒科技有限公司", "示例市")).toBeNull();
    expect(riskbirdSearchUrlWithCity("示例科技", "")).toBeNull();
  });
});

describe("needsCompanyFullName", () => {
  const bossDetail = "https://www.zhipin.com/job_detail/example.html";

  it("BOSS 详情页的品牌简称需要补全", () => {
    expect(needsCompanyFullName("示例科技", bossDetail)).toBe(true);
  });

  it("非法 URL 与非详情路径不补", () => {
    expect(needsCompanyFullName("示例科技", "not a URL")).toBe(false);
    expect(needsCompanyFullName("示例科技", "https://example.com/job/1")).toBe(false);
  });

  it("非 BOSS 链接、已是全名或匿名占位都不补", () => {
    expect(needsCompanyFullName("示例科技", "https://example.com/job/1")).toBe(false);
    expect(needsCompanyFullName("示例科技有限公司", bossDetail)).toBe(false);
    expect(needsCompanyFullName("某示例科技公司", bossDetail)).toBe(false);
    expect(needsCompanyFullName("", bossDetail)).toBe(false);
  });
});
