# SPDX-License-Identifier: Apache-2.0
"""自研求职采集的平台适配器抽象：统一「搜什么 / 怎么解析」的接口。

分工与 ``services/sites/`` 的思路一致：**通用层**（``runner.py``）负责翻页、去重、
进度与断点，平台无关；**平台适配器**只做「这个站点特有的事」——拼搜索 URL、从列表页
HTML 抠出岗位卡片、从详情页抠出 JD。

解析输入一律是**本地 HTML 夹具或页面快照的文本**（夜间无登录态，测试不连真实网站）。
解析失败抛 ``JobParseError``，携带可展示的中文诊断；缺字段返回空串而不是 None，让上层
不用到处判空。
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


class JobParseError(Exception):
    """一次解析失败：``detail`` 是可直接展示的中文诊断（页面改版 / 结构不符）。"""

    def __init__(self, detail: str, *, site_key: str = "") -> None:
        super().__init__(detail)
        self.detail = detail
        self.site_key = site_key


@dataclass
class JobStub:
    """列表页抠出的岗位卡片（够入队、够展示，详情字段留空）。"""

    title: str = ""
    company: str = ""
    location: str = ""
    # 站点原样薪资文本（BOSS 是字体编码的乱码，还原见 sites/boss_font.py）。
    salary_raw: str = ""
    # 还原后的薪资。列表页就能给出（BOSS 有已知字体映射），不必等详情页；
    # 无法还原时与 salary_raw 相同、decoded_ok 为 False。
    salary_decoded: str = ""
    salary_decoded_ok: bool = False
    url: str = ""
    # 发布时间原文（"昨天"、"3 天前" 等）；解析不出就空串。
    posted_at: str = ""
    # 列表页就能看到的经验/学历标签（"1-3年" "本科"）。BOSS 的 tag-list 里本来就有，
    # 之前只用来兜底地区、其余丢弃。现在留着做**采集后本地二次筛选**：站点侧筛选
    # （URL 参数）是主路径，本地这道是兜底——站点改版或参数失效时，至少不会把
    # "10年经验" 的岗位混进应届生的池子里。
    experience: str = ""
    education: str = ""
    # 求职类型（校招/社招/实习）。**列表页本身不带这个字段**——它是用户采集时选的
    # 筛选条件（BOSS 的 jobType 参数）传下来的，由 worker 统一回填。
    #
    # 为什么必须带上：候选导入岗位广场时 `job_type_from_title(title) or candidate.job_type
    # or "校招"` —— 前两项都为空就落"校招"兜底。采集来的岗位标题普遍不带类型词，
    # 于是**全部显示成校招**（用户实测反馈）。用户明明选了「全职」，这个信息不该丢。
    job_type: str = ""


@dataclass
class JobDetail(JobStub):
    """详情页抠出的完整岗位（列表字段 + JD 正文 + 解码后的薪资）。"""

    recruiter_name: str = ""
    recruiter_title: str = ""
    hr_active: str = ""
    description: str = ""
    # 岗位要求（部分站点的 JD 分「职责 / 要求」两段；不分就与 description 相同）。
    requirements: str = ""
    # 还原后的薪资（如 "8-12K·14薪"）；无法还原时与 salary_raw 相同。
    salary_decoded: str = ""
    # 薪资是否完成了字体/编码还原；False 表示 salary_decoded 只是原文兜底。
    salary_decoded_ok: bool = False


@dataclass
class HuntCriteria:
    """一次采集的搜索条件。字段是各平台搜索 URL 的**公共交集**，放不下的平台特有
    条件由适配器自行从 ``extra`` 取。"""

    keywords: str = ""
    city: str = ""
    page_size: int = 0  # 0 = 用平台默认
    extra: dict = field(default_factory=dict)


class JobSiteAdapter(ABC):
    """平台适配器接口。加一个平台 = 加一个子类 + 注册一行，通用层一行不改。"""

    # 站点标识（'boss' | 'zhilian' | 'job51' | 'liepin'）与显示名，子类必填。
    key: str = ""
    name: str = ""
    scroll_accumulates_cards: bool = False

    @abstractmethod
    def build_search_url(self, criteria: HuntCriteria, page: int = 1) -> str:
        """把搜索条件 + 页码拼成该平台的搜索 URL（只拼 URL，不发请求）。"""

    @abstractmethod
    def parse_list(self, html: str) -> list[JobStub]:
        """从搜索结果页 HTML 抠出岗位卡片列表；一个都抠不出时抛 ``JobParseError``。"""

    @abstractmethod
    def parse_detail(self, html: str) -> JobDetail:
        """从岗位详情页 HTML 抠出完整 JD；结构不符时抛 ``JobParseError``。"""

    @abstractmethod
    def supports(self, url: str) -> bool:
        """该 URL 是否属于本平台（按主机名判断，供注册表分发）。"""

    def max_pages(self) -> int:
        """该平台允许抓的最大页数（防呆上限；子类可覆盖）。"""
        return 10

    def content_ready_selector(self) -> str:
        """**列表页**内容就绪判据：等这个 CSS 选择器命中后再取 HTML。

        返回空串表示不声明，抓取层退化为「等固定时长」。它只描述搜索结果页——
        详情页有独立的结构，见 ``detail_ready_selector``。
        """
        return ""

    def fetch_page(self, client: Any, url: str, page: int, *, fetch: Any) -> str:
        """取一页搜索结果的 HTML。``page`` 从 1 开始。

        默认实现：**每页都导航** ``url`` 再取 outerHTML——这是 ``job_hunt`` 一直以来的
        行为，所有平台都走这条，改动为零。

        子类可覆写以支持「第 1 页导航、后续滚动加载」的站点（当前只有 BOSS 需要：它
        **不吃 URL 的 page 参数**，第 2 页起无论 page 写几都返回同一批推荐位——这就是
        「每轮采到的都是那十几条、过一会全显示重复」的根因）。

        ``fetch`` 是已构造好的抓取器（``cdp_fetcher(client, adapter)``），默认实现直接
        用它；覆写时通常也先调 ``fetch(url)`` 拿第 1 页。
        """
        return fetch(url)

    def detail_ready_selector(self) -> str:
        """**详情页**内容就绪判据：等这个 CSS 选择器命中后再取 HTML。

        为什么必须与列表页分开（2026-11-11 实测）：``cdp_fetcher`` 原本只问
        ``content_ready_selector``，而 BOSS 返回的是列表页的 ``li.job-card-box``。
        详情页永远等不到这个元素（实测真实夹具里详情页出现 0 次、列表页出现 15 次），
        于是每次都白等满 ``content_wait_seconds``（8s）超时，然后**拿还没渲染完的
        DOM 去解析**——表现出来的不是报错，而是 JD 又短又不完整：整段正文变成技能
        标签（220 号："PostgreSQL MySQL LangChain…"）、或停在半句话
        （216 号结尾「…任职」）。同样的详情页夹具静态解析是完整的（501 字），
        所以只吃夹具的测试发现不了这个时序问题。

        返回空串表示不声明，抓取层退化为「等固定时长」。
        """
        return ""


__all__ = ["JobSiteAdapter", "JobStub", "JobDetail", "HuntCriteria", "JobParseError"]
