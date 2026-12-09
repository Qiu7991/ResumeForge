// SPDX-License-Identifier: Apache-2.0
import { LinkOutlined } from "@ant-design/icons";
import { Button, Space, Table, Tag, Typography, type TableColumnsType } from "antd";
import type { CandidateJobSort } from "../../../api/candidateJob";
import CompanyName from "../../../components/common/CompanyName";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CandidateJob } from "../../../types";
import type { MaxAcceptableYears } from "../../../types/jobHunt";
import { safeExternalUrl } from "../../../utils/externalUrl";
import { formatDateTime } from "../../../utils/format";
import CandidateScoreCell from "../../jobs/candidate/CandidateScoreCell";
import JdExperienceBadge from "../../jobs/candidate/JdExperienceBadge";

interface Props {
  rows: CandidateJob[];
  experienceLimit?: MaxAcceptableYears;
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  sort: CandidateJobSort;
  onSort: (sort: CandidateJobSort) => void;
  onInspect: (id: number) => void;
  onDelete?: (id: number) => void;
  disabled: boolean;
}

export default function CollectCandidateTable({
  rows,
  experienceLimit,
  selectedIds,
  onSelect,
  sort,
  onSort,
  onInspect,
  onDelete,
  disabled,
}: Props) {
  useLocale();
  const columns: TableColumnsType<CandidateJob> = [
    {
      title: t("collectResult.column.title"),
      dataIndex: "title",
      render: (value: string, row) => (
        <Space orientation="vertical" size={0}>
          <Button
            className="collect-title-trigger"
            type="link"
            size="small"
            onClick={() => onInspect(row.id)}
          >
            {value || t("collectResult.row.unknownTitle")}
          </Button>
          <Space size={4} wrap>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {row.company ? (
                <CompanyName name={row.company} location={row.location} />
              ) : (
                t("collectResult.row.unknownCompany")
              )}
            </Typography.Text>
            <JdExperienceBadge experience={row.jd_experience} limit={experienceLimit} />
          </Space>
        </Space>
      ),
    },
    {
      title: t("collectResult.column.location"),
      dataIndex: "location",
      width: 140,
      render: (value: string) => value || "—",
    },
    {
      title: t("collectResult.column.salary"),
      dataIndex: "salary",
      width: 130,
      render: (value: string) => value || "—",
    },
    {
      title: t("collectResult.column.collectedAt"),
      dataIndex: "collected_at",
      width: 130,
      render: (value: string | null | undefined) =>
        value ? formatDateTime(value) : t("collectResult.cell.manual"),
    },
    {
      title: t("collectResult.column.queue"),
      dataIndex: "in_apply_queue",
      hidden: !!onDelete,
      width: 110,
      render: (value: boolean | undefined) =>
        value ? (
          <Tag color="green">{t("collectResult.cell.inQueue")}</Tag>
        ) : (
          <Typography.Text type="secondary">{t("collectResult.cell.notInQueue")}</Typography.Text>
        ),
    },
    {
      title: t("aiJobs.candidate.score"),
      key: "score_total",
      dataIndex: "score_total",
      width: 100,
      sorter: true,
      sortOrder: sort === "score_desc" ? "descend" : sort === "score_asc" ? "ascend" : null,
      render: (_value, row) => (
        <Button
          className="collect-score-trigger"
          type="link"
          size="small"
          onClick={() => onInspect(row.id)}
        >
          <CandidateScoreCell score={row.score_total} error={row.score_error} />
        </Button>
      ),
    },
    {
      title: t("collectResult.column.source"),
      dataIndex: "source_url",
      width: 90,
      render: (value: string, row) => {
        const url = safeExternalUrl(value);
        return url ? (
          <Typography.Link href={url} target="_blank" rel="noopener noreferrer">
            <LinkOutlined /> {t("collectResult.action.openSource")}
          </Typography.Link>
        ) : (
          <Tag>{row.source}</Tag>
        );
      },
    },
    {
      title: t("collectResult.column.actions"),
      key: "actions",
      hidden: !onDelete,
      width: 126,
      render: (_, row) => (
        <Space size={4} wrap>
          <Button type="link" size="small" onClick={() => onInspect(row.id)}>
            {t("collectResult.action.inspect")}
          </Button>
          <Button
            type="link"
            size="small"
            danger
            disabled={disabled || undefined}
            onClick={() => onDelete?.(row.id)}
          >
            {t("collectResult.action.discard")}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Table
      className="apply-collect-table"
      rowKey="id"
      size="small"
      columns={columns}
      dataSource={rows}
      scroll={{ x: "max-content" }}
      pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
      rowSelection={{
        preserveSelectedRowKeys: true,
        selectedRowKeys: selectedIds,
        onChange: (keys) => onSelect(keys as number[]),
      }}
      onChange={(_pagination, _filters, sorter, extra) => {
        if (extra.action !== "sort") return;
        const column = Array.isArray(sorter) ? sorter[0] : sorter;
        if (!column || (column.field && column.field !== "score_total")) return;
        onSort(
          column.order === "ascend"
            ? "score_asc"
            : column.order === "descend"
              ? "score_desc"
              : "created_desc",
        );
      }}
    />
  );
}
