// SPDX-License-Identifier: Apache-2.0
import {
  CheckCircleFilled,
  CopyOutlined,
  ExclamationCircleFilled,
  FileSearchOutlined,
  LinkOutlined,
  MoreOutlined,
  PictureOutlined,
  StarFilled,
} from "@ant-design/icons";
import { App, Button, Dropdown, Space, Table, Tag, Tooltip, Typography } from "antd";
import type { TableColumnsType } from "antd";
import type { TableRowSelection } from "antd/es/table/interface";
import { type KeyboardEvent as ReactKeyboardEvent, useMemo, useState } from "react";
import { openBrowserUrl } from "../../../api/apply";
import { formatErrorGuidance } from "../../../api/errorGuidance";
import {
  DEFAULT_PAGE_SIZE_OPTIONS,
  usePageSizePreference,
} from "../../../hooks/usePageSizePreference";
import { t, type MessageKey } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import { applyResumeLabel } from "../resumeLinkLabel";
import { useContextMenu } from "../../context-menu/contextMenuContext";
import HintDetail from "../../../components/common/HintDetail";
import {
  useRowActionMenu,
  useRowActionRunner,
  type RowMenuItem,
} from "../../../components/common/rowActionMenu";
import type { ApplyQueueItem } from "../../../types";
import { safeExternalUrl } from "../../../utils/externalUrl";
import { formatDateTime } from "../../../utils/format";
import { AdmissionTag } from "./AdmissionTag";
import { QueueStatusCell } from "./QueueStatusCell";
import CompanyName from "../../../components/common/CompanyName";
import GhostBadge from "../insights/GhostBadge";
import {
  effectiveScore,
  firstLine,
  nextSortKey,
  scoreBand,
  sortQueueItems,
  type QueueSortColumn,
  type QueueSortKey,
} from "./queueSort";
import "../applyQueueTable.css";

const IMPORTED_AT_WIDTH = 136;

export function QueueTable({
  items,
  busy,
  selectedIds,
  setSelectedIds,
  setDetail,
  setEditing,
  rowMenuItems,
  onInspect,
  greetingFailures,
  onCopyGreeting,
}: {
  items: ApplyQueueItem[];
  busy: boolean;
  selectedIds: number[];
  setSelectedIds: (ids: number[]) => void;
  setDetail: (item: ApplyQueueItem) => void;
  /** Open the editor from a greeting or a readiness tag. */
  setEditing: (item: ApplyQueueItem) => void;
  rowMenuItems: (record: ApplyQueueItem) => RowMenuItem[];
  /** #15C 行内「体检」：由面板打开岗位体检小卡片（抽屉），本组件只管回调。 */
  onInspect: (item: ApplyQueueItem) => void;
  greetingFailures?: Record<number, string>;
  onCopyGreeting?: (item: ApplyQueueItem) => void;
}) {
  // 本组件用模块级 t()：必须订阅语言变化，否则切语言后列头停在旧文案。
  useLocale();
  /** 招呼语格子兼作编辑入口：Enter / 空格与点击同效（移植自 1.x）。 */
  const activateEdit = (event: ReactKeyboardEvent<HTMLElement>, item: ApplyQueueItem) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setEditing(item);
    }
  };
  const buildMenu = useRowActionMenu();
  const run = useRowActionRunner();
  /** 右键菜单走全局单实例浮层（问题 25）：贴鼠标、夹进视口、层级取 `layer.aiPolish`。 */
  const contextMenu = useContextMenu();
  const { message } = App.useApp();
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);

  async function handleOpenSource(url: string) {
    if (openingUrl !== null) return;
    setOpeningUrl(url);
    try {
      await openBrowserUrl(url);
      message.success(t("applyQueue.alternatives.opened"));
    } catch (error) {
      const fallback = t("applyQueue.alternatives.openError");
      message.error(
        error instanceof Error && error.message ? formatErrorGuidance(error, fallback) : fallback,
      );
    } finally {
      setOpeningUrl(null);
    }
  }

  const [sortKey, setSortKey] = useState<QueueSortKey>("joined");
  const rows = useMemo(() => sortQueueItems(items, sortKey), [items, sortKey]);
  const sortHeader = (column: QueueSortColumn, labelKey: MessageKey, sortLabelKey: MessageKey) => {
    const active = sortKey === column;
    const label = `${t(labelKey)}${active ? " ↓" : ""}`;
    return {
      title: (
        <Button
          type="text"
          size="small"
          className="apply-queue-sort"
          aria-label={`${label} · ${t(active ? "applyQueue.score.sortByJoinedAt" : sortLabelKey)}`}
          onClick={() => setSortKey((current) => nextSortKey(current, column))}
        >
          {label}
        </Button>
      ),
      onHeaderCell: () => ({ "aria-sort": active ? ("descending" as const) : undefined }),
    };
  };
  const initialPageSize = typeof window !== "undefined" && window.innerHeight >= 900 ? 20 : 10;
  // 每页条数：本地偏好 > 视口默认（10 / 20）。受控分页，切换条数回第 1 页（Q1）。
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSizePreference({
    scope: "applyQueue",
    options: DEFAULT_PAGE_SIZE_OPTIONS,
    fallback: initialPageSize,
  });

  /**
   * 打开某一行的右键菜单：菜单项与「···」下拉同源，二次确认也走同一套（`run`）。
   * `source` 决定首项是否聚焦——键盘打开才聚焦第一个可用项。
   */
  const openRowMenu = (
    record: ApplyQueueItem,
    point: { x: number; y: number },
    source: "pointer" | "keyboard",
  ) => {
    contextMenu.open({
      x: point.x,
      y: point.y,
      source,
      ariaLabel: t("applyQueue.table.moreActionsAria", { job: record.job_title }),
      items: rowMenuItems(record).map((item) =>
        item.type === "divider" ? item : { ...item, onClick: run(item) },
      ),
    });
  };

  const handleRowKeyDown = (event: ReactKeyboardEvent<HTMLElement>, record: ApplyQueueItem) => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    // 键盘没有指针落点：用行右下角兜底（与指针打开的落位方向一致）。
    openRowMenu(record, { x: rect.right, y: rect.bottom }, "keyboard");
  };

  /**
   * 列宽全部写死、`tableLayout="fixed"`：
   * 招呼语是用户可编辑的长文本，之前不设宽度时它会跟「准入 / 状态」抢空间——编辑过一条
   * 队列条目之后整张表就挤成一团。定宽 + 省略号让每列宽度只由表头决定，内容长短不再影响排版。
   */
  const columns: TableColumnsType<ApplyQueueItem> = [
    {
      title: t("applyQueue.column.job"),
      dataIndex: "job_title",
      width: 316,
      render: (title: string, item) => (
        // 外层 Tooltip 只包**岗位标题按钮**，不再包整个单元格：单元格里的「来源不支持」
        // 标签有自己的提示，两层 Tooltip 叠在同一个触发区上会同时弹出两句
        // （2026-10-25 用户截图：鼠标悬停时提示叠在一起）。
        <Space orientation="vertical" size={0} style={{ width: "100%" }}>
          <Tooltip
            title={t("applyQueue.table.joinedAt", { time: formatDateTime(item.created_at) })}
          >
            <Button
              type="link"
              className="table-text-link"
              onClick={() => setDetail(item)}
              aria-label={t("applyQueue.table.viewDetailAria", {
                title: title || t("applyQueue.table.deletedJobShort"),
              })}
            >
              {title || t("applyQueue.detail.deletedJob")}
            </Button>
          </Tooltip>
          <Space size={4} wrap>
            {item.company && (
              <Typography.Text type="secondary" ellipsis>
                <CompanyName name={item.company} />
              </Typography.Text>
            )}
            {item.favorite && (
              // #14B 收藏标记：和岗位名同一行，扫一眼就知道"这条是我特意留的"。
              <Tooltip title={t("applyQueue.table.favorite")}>
                <StarFilled
                  className="apply-queue-favorite"
                  aria-label={t("applyQueue.table.favorite")}
                />
              </Tooltip>
            )}
            {item.apply_supported === false && (
              // 和岗位广场上的「采集 / 手动」同一个位置放来源类标签：用户看来源就看这里。
              // 2026-11-13：红实底 -> 灰描边。每行一个红块是这张表最吵的地方，而"来源不支持"
              // 是既定事实、不是需要立刻处理的告警（真要处理有右上那个 chip）。
              <Tooltip title={t("applyQueue.table.unsupportedHint")}>
                <Tag className="apply-queue-unsupported">
                  {t("applyQueue.table.unsupportedTag")}
                </Tag>
              </Tooltip>
            )}
            {/* #15A 僵尸岗雷达：只有后端给了分且用户没忽略过才出现（组件自己判空，
                所以这里不写条件——条件写两处早晚会漂移）。点开是证据 + 「忽略此岗位」。 */}
            <GhostBadge
              queueId={item.id}
              score={item.ghost_score}
              evidence={item.ghost_evidence}
              ignored={item.ghost_ignored}
            />
          </Space>
        </Space>
      ),
    },
    {
      // 「匹配」= 参考分 + 准入（2026-11-13 合并）。两个窄列（96 / 140）里各只有一行字，
      // 横向空掉一半，而岗位列与投递材料列被挤到换行；合成一列后分数在上、准入在下，
      // 省出的 ~104px 还给内容列。
      // I-17：免责文案原本藏在这一格的 tooltip 里——59 字、悬停才看得见，等于没有免责。
      // 现在移到表格下方的脚注（常驻一句 + `ⓘ` 展开全文）。列头只剩排序开关本身。
      ...sortHeader("score", "applyQueue.column.match", "applyQueue.score.sortByScore"),
      key: "match",
      width: 132,
      render: (_, item) => {
        const displayScore = effectiveScore(item);
        const band = scoreBand(displayScore);
        const isCandidateScore = item.match_score == null && item.candidate_score != null;
        return (
          <div className="apply-queue-match">
            {band === "none" ? (
              // 未分析不显示成 0 分（那会被读成"不匹配"）：一个破折号 + 悬浮说明，
              // 准入那一格会同时给出「未分析」的结论。
              <Tooltip title={t("applyQueue.score.unanalyzed")}>
                <span className="apply-queue-score" data-band="none">
                  —
                </span>
              </Tooltip>
            ) : (
              <div className="apply-queue-score-row">
                <span className="apply-queue-score" data-band={band}>
                  {displayScore}
                </span>
                {isCandidateScore && (
                  <span className="apply-queue-score-source">
                    {t("applyQueue.score.fromCollect")}
                  </span>
                )}
              </div>
            )}
            <AdmissionTag item={item} variant="inline" />
          </div>
        );
      },
    },
    {
      title: t("applyQueue.column.deliveryStatus"),
      key: "deliveryStatus",
      width: 188,
      render: (_, item) => <QueueStatusCell item={item} onEditGreeting={setEditing} />,
    },
    {
      ...sortHeader(
        "createdAt",
        "applyQueue.column.importedAt",
        "applyQueue.table.sortByImportedAt",
      ),
      key: "createdAt",
      width: IMPORTED_AT_WIDTH,
      render: (_, item) => (item.created_at ? formatDateTime(item.created_at) : "—"),
    },
    {
      title: t("applyQueue.column.assets"),
      key: "assets",
      width: 324,
      render: (_, item) => {
        // T8：这一条单独选了配图才出角标（空数组 = 跟随设置里的默认图，不在这里显示，
        // 否则"默认图"会被误读成"这条特意选了图"）。
        const imageCount = (item.image_ids ?? []).length;
        const greetingConfirmed = item.greeting_confirmed === true;
        const greetingStatus = t(
          greetingConfirmed
            ? "applyQueue.greeting.confirmedHint"
            : "applyQueue.greeting.reviewHint",
        );
        const GreetingIcon = greetingConfirmed ? CheckCircleFilled : ExclamationCircleFilled;
        return (
          <div className="apply-queue-assets">
            <Tag className="apply-queue-resume-tag">
              {applyResumeLabel(item, t("applyQueue.detail.defaultResume"))}
            </Tag>
            {imageCount > 0 && (
              // 配图角标：只报张数，不带文件名（一列里塞文件名会把招呼语挤成省略号）。
              // 悬停给出后果（"会补发这几张"），读屏走 aria-label——Tag 里的数字单独读
              // 没有意义。
              <Tooltip title={t("applyQueue.image.rowBadgeHint", { count: imageCount })}>
                <Tag
                  className="apply-queue-image-tag"
                  aria-label={t("applyQueue.image.rowAria", { count: imageCount })}
                  icon={<PictureOutlined />}
                >
                  {t("applyQueue.image.rowBadge", { count: imageCount })}
                </Tag>
              </Tooltip>
            )}
            {!item.greeting.trim() && greetingFailures?.[item.id] && (
              <Tooltip title={greetingFailures[item.id]}>
                <Tag color="warning">{t("applyQueue.greeting.failedTag")}</Tag>
              </Tooltip>
            )}
            {item.greeting.trim() && (
              <div
                className="apply-queue-greeting-content apply-queue-greeting-edit"
                role="button"
                tabIndex={0}
                aria-label={t("applyQueue.greeting.editAria", { job: item.job_title })}
                onClick={() => setEditing(item)}
                onKeyDown={(event) => activateEdit(event, item)}
              >
                <Tooltip title={greetingStatus}>
                  <GreetingIcon
                    className="apply-queue-greeting-icon"
                    data-confirmed={greetingConfirmed}
                    aria-label={greetingStatus}
                  />
                </Tooltip>
                <Tooltip title={`${item.greeting} · ${t("applyQueue.greeting.clickToEdit")}`}>
                  <Typography.Text type="secondary" className="apply-queue-greeting" ellipsis>
                    {firstLine(item.greeting)}
                  </Typography.Text>
                </Tooltip>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: t("applyQueue.column.actions"),
      key: "actions",
      width: 108,
      // 表头与单元格一起右对齐：否则「操作」两字靠左、按钮靠右，看起来像没对齐（用户反馈过）。
      align: "right",
      render: (_, item) => {
        const sourceUrl = safeExternalUrl(item.source_url ?? "");
        return (
          <div
            className="apply-queue-actions"
            style={{ display: "flex", justifyContent: "flex-end", marginLeft: "auto" }}
          >
            {item.greeting.trim() && onCopyGreeting && (
              <Tooltip title={t("applyQueue.action.copyGreeting")}>
                <Button
                  type="text"
                  size="small"
                  className="apply-queue-row-action is-always"
                  aria-label={t("applyQueue.action.copyGreeting")}
                  icon={<CopyOutlined />}
                  onClick={() => onCopyGreeting(item)}
                />
              </Tooltip>
            )}
            {sourceUrl && (
              <Tooltip title={t("applyQueue.action.openSource")}>
                <Button
                  type="text"
                  size="small"
                  className="apply-queue-row-action is-always"
                  aria-label={t("applyQueue.action.openSource")}
                  icon={<LinkOutlined />}
                  loading={openingUrl === sourceUrl}
                  disabled={(openingUrl !== null && openingUrl !== sourceUrl) || undefined}
                  onClick={() => void handleOpenSource(sourceUrl)}
                />
              </Tooltip>
            )}
            {/* #15C 体检：只读、随时可点，结果在抽屉里（行内不展开，避免把行高撑开）。 */}
            <Tooltip title={t("applyQueue.insights.inspect.action")}>
              <Button
                type="text"
                size="small"
                className="apply-queue-row-action"
                aria-label={t("applyQueue.insights.inspect.action")}
                icon={<FileSearchOutlined />}
                onClick={() => onInspect(item)}
              />
            </Tooltip>
            <Dropdown trigger={["click"]} menu={{ items: buildMenu(rowMenuItems(item)) }}>
              <Button
                type="text"
                size="small"
                className="apply-queue-row-action is-always"
                aria-label={t("applyQueue.table.moreActionsAria", { job: item.job_title })}
                icon={<MoreOutlined />}
              />
            </Dropdown>
          </div>
        );
      },
    },
  ];

  const rowSelection: TableRowSelection<ApplyQueueItem> = {
    selectedRowKeys: selectedIds,
    onChange: (keys) => setSelectedIds(keys.map(Number)),
    getCheckboxProps: (item) => ({
      // 来源不支持的条目**不可勾选**：勾了也投不出去，不如一开始就不让选（后端还会再拦一次）。
      disabled:
        item.status !== "pending" ||
        item.job_id === null ||
        item.apply_supported === false ||
        busy ||
        undefined,
    }),
  };

  return (
    <>
      <Table<ApplyQueueItem>
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={rows}
        // 高视口首屏展示更多队列条目；条数切换仍由 Table 内部状态管理。
        pagination={{
          current: page,
          pageSize,
          pageSizeOptions: [...DEFAULT_PAGE_SIZE_OPTIONS],
          hideOnSinglePage: true,
          showSizeChanger: true,
          showTotal: (total) => t("applyQueue.table.total", { total }),
          onChange: (nextPage, nextPageSize) => {
            if (nextPageSize !== pageSize) {
              setPageSize(nextPageSize);
              setPage(1);
              return;
            }
            setPage(nextPage);
          },
        }}
        rowSelection={rowSelection}
        tableLayout="fixed"
        // Enable horizontal scrolling only when the fixed-width columns contain data.
        scroll={items.length ? { x: 1068 + IMPORTED_AT_WIDTH } : undefined}
        onRow={(record) => ({
          // 行本身可聚焦：键盘用户要能按 Shift+F10 / 菜单键打开这一行的操作菜单。
          tabIndex: 0,
          onKeyDown: (event) => handleRowKeyDown(event, record),
          onContextMenu: (event) => {
            event.preventDefault();
            openRowMenu(record, { x: event.clientX, y: event.clientY }, "pointer");
          },
        })}
      />
      {/* I-17：参考分免责声明是**必须让人看见**的一句，不是悬停彩蛋。脚注常驻一句，
          完整的 59 字措辞（含"投递准入仍以五类匹配结论为准"）在 `ⓘ` 后面；提示模式下
          直接内联展开。 */}
      <p className="apply-queue-score-note">
        <HintDetail
          summary={t("applyQueue.score.disclaimerSummary")}
          detail={t("applyQueue.score.disclaimer")}
          label={t("applyQueue.score.disclaimerAria")}
        />
      </p>
    </>
  );
}
