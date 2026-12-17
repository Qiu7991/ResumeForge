// SPDX-License-Identifier: Apache-2.0
import CandidateSignals from "./CandidateSignals";
import { Alert, Button, Card, Drawer, Progress, Space, Table, Tag, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useNavigate } from "react-router-dom";
import { getCandidateJob } from "../../../api/candidateJob";
import CompanyName from "../../../components/common/CompanyName";
import EmptyState from "../../../components/common/EmptyState";
import ErrorState from "../../../components/common/ErrorState";
import PageSkeleton from "../../../components/common/PageSkeleton";
import { useApi } from "../../../hooks/useApi";
import { t, type MessageKey } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CandidateJobDetail } from "../../../types";
import type { MaxAcceptableYears, SkillMatch } from "../../../types/jobHunt";
import { safeExternalUrl } from "../../../utils/externalUrl";
import { formatDateTime } from "../../../utils/format";
import JdExperienceBadge from "../../jobs/candidate/JdExperienceBadge";

const { Text, Link, Paragraph } = Typography;

const CAP_KEYS = new Map<string, MessageKey>([
  ["technical_required", "aiJobs.score.cap.technical_required"],
  ["sales_acquisition_core", "aiJobs.score.cap.sales_acquisition_core"],
  ["weak_core_transfer", "aiJobs.score.cap.weak_core_transfer"],
  ["experience_stretch", "aiJobs.score.cap.experience_stretch"],
  ["experience_gap_hard", "aiJobs.score.cap.experience_gap_hard"],
]);

const SKILL_STATUS = {
  matched: { color: "green", key: "aiJobs.score.skill.matched" },
  partial: { color: "gold", key: "aiJobs.score.skill.partial" },
  missing: { color: "red", key: "aiJobs.score.skill.missing" },
} as const;

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asScore(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asEntries(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function asLabels(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && !!item.trim())
    : [];
}

function InspectScore({ detail }: { detail: CandidateJobDetail }) {
  useLocale();
  const score = detail.score_payload;
  const total = asScore(score?.total) ?? asScore(detail.score_total);
  const raw = asScore(score?.raw_total);
  const summary = asText(score?.role_summary);
  const reason = asText(score?.reason);
  const resume = asText(score?.resume_title);
  const missing = asText(score?.missing);
  const caps = asLabels(score?.caps);
  const gaps = asLabels(score?.hard_gaps);
  const components = asEntries(score?.components).flatMap((item) => {
    const label = asText(item.label) || asText(item.key);
    const value = asScore(item.score);
    const limit = asScore(item.limit);
    return label && value !== undefined && limit !== undefined && limit > 0
      ? [{ label, value, limit, evidence: asText(item.evidence) }]
      : [];
  });
  const skills = asEntries(score?.skill_compare).flatMap((item): SkillMatch[] => {
    const skill = asText(item.skill);
    const status = item.status;
    return skill && (status === "matched" || status === "partial" || status === "missing")
      ? [{ skill, status, resume_evidence: asText(item.resume_evidence) }]
      : [];
  });
  const columns: TableColumnsType<SkillMatch> = [
    { title: t("aiJobs.score.skill.name"), dataIndex: "skill" },
    {
      title: t("aiJobs.score.skill.status"),
      dataIndex: "status",
      render: (status: SkillMatch["status"]) => (
        <Tag color={SKILL_STATUS[status].color}>{t(SKILL_STATUS[status].key)}</Tag>
      ),
    },
    { title: t("aiJobs.score.skill.evidence"), dataIndex: "resume_evidence" },
  ];

  if (!score && total === undefined && !detail.score_error) {
    return <Text type="secondary">{t("aiJobs.hunt.unscored")}</Text>;
  }

  return (
    <Card size="small" title={t("aiJobs.score.title")}>
      <Space orientation="vertical" size={12} className="candidate-inspect-score">
        {detail.score_error && (
          <Alert
            type="error"
            showIcon
            title={t("aiJobs.candidate.scoreFailed")}
            description={detail.score_error}
          />
        )}
        <Space wrap size={16}>
          {total !== undefined && (
            <Progress type="circle" percent={total} size={64} format={() => String(total)} />
          )}
          <Space orientation="vertical" size={4}>
            {summary && <Text strong>{summary}</Text>}
            {reason && <Text>{reason}</Text>}
            {resume && (
              <Text type="secondary">{t("aiJobs.score.usedResume", { title: resume })}</Text>
            )}
            {raw !== undefined && total !== undefined && raw !== total && (
              <Text type="warning">{t("aiJobs.score.cappedFrom", { raw, total })}</Text>
            )}
          </Space>
        </Space>
        {caps.length > 0 && (
          <Space wrap size={4}>
            <Text type="secondary">{t("aiJobs.score.caps")}</Text>
            {caps.map((cap, index) => {
              const key = CAP_KEYS.get(cap);
              return (
                <Tag color="warning" key={index}>
                  {key ? t(key) : cap}
                </Tag>
              );
            })}
          </Space>
        )}
        {components.map(({ label, value, limit, evidence }, index) => (
          <div key={index}>
            <Space wrap>
              <Text strong>{label}</Text>
              <Text type="secondary">
                {value} / {limit}
              </Text>
            </Space>
            <Progress percent={(value / limit) * 100} showInfo={false} size="small" />
            {evidence && <Text type="secondary">{evidence}</Text>}
          </div>
        ))}
        {skills.length > 0 && (
          <Table<SkillMatch>
            title={() => t("aiJobs.score.skill.title")}
            rowKey={(row) => `${row.skill}-${row.status}`}
            columns={columns}
            dataSource={skills}
            size="small"
            pagination={false}
          />
        )}
        {gaps.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={t("aiJobs.score.hardGaps")}
            description={
              <ul>
                {gaps.map((gap, index) => (
                  <li key={index}>{gap}</li>
                ))}
              </ul>
            }
          />
        )}
        {missing && (
          <Text type="secondary">{t("aiJobs.score.missingLabel", { text: missing })}</Text>
        )}
      </Space>
    </Card>
  );
}

interface Props {
  candidateId: number | null;
  experienceLimit?: MaxAcceptableYears;
  refreshKey: string | number;
  disabled: boolean;
  scoreRunning: boolean;
  onClose: () => void;
  onImportOne: (id: number) => Promise<void>;
  onDeleteOne: (id: number) => void;
  onScoreOne?: (id: number, force: boolean) => void;
}

export default function CandidateInspectDrawer({
  candidateId,
  experienceLimit,
  refreshKey,
  disabled,
  scoreRunning,
  onClose,
  onImportOne,
  onDeleteOne,
  onScoreOne,
}: Props) {
  useLocale();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApi(
    () => getCandidateJob(candidateId as number),
    [candidateId, refreshKey],
    { enabled: candidateId !== null },
  );
  const detail = data?.id === candidateId ? data : undefined;
  const source = detail && safeExternalUrl(detail.source_url);
  const pending = detail?.status === "pending";
  const scored = detail?.score_total != null;
  const sections: [MessageKey, string | undefined][] = [
    ["collectResult.inspect.description", detail?.description],
    ["collectResult.inspect.requirements", detail?.requirements],
    ["collectResult.inspect.additional", detail?.additional_info],
    ["collectResult.inspect.raw", detail?.raw_text],
  ];
  const jd = sections.filter(([, content]) => content?.trim());
  return (
    <Drawer
      size="min(720px, 100vw)"
      title={detail?.title || t("collectResult.inspect.title")}
      open={candidateId !== null}
      destroyOnHidden
      onClose={onClose}
      footer={
        pending ? (
          <Space wrap>
            <Button
              type="primary"
              disabled={disabled || undefined}
              onClick={() => void onImportOne(detail.id).then(reload)}
            >
              {t("collectResult.inspect.import")}
            </Button>
            {onScoreOne && (
              <Button
                disabled={disabled || scoreRunning || undefined}
                loading={scoreRunning}
                onClick={() => onScoreOne(detail.id, scored)}
              >
                {t(scored ? "aiJobs.score.rescore" : "collectResult.inspect.score")}
              </Button>
            )}
            <Button danger disabled={disabled || undefined} onClick={() => onDeleteOne(detail.id)}>
              {t("collectResult.inspect.discard")}
            </Button>
          </Space>
        ) : detail?.status === "imported" &&
          !!detail.imported_job_id &&
          !detail.imported_job_missing ? (
          <Button type="primary" onClick={() => navigate(`/jobs?job_id=${detail.imported_job_id}`)}>
            {t("collectResult.import.successAction")}
          </Button>
        ) : null
      }
    >
      {error ? (
        <ErrorState description={error} retrying={loading} onRetry={() => void reload()} />
      ) : detail ? (
        <Space orientation="vertical" size={16} className="candidate-inspect-score">
          <Space wrap>
            {detail.company && <CompanyName name={detail.company} location={detail.location} />}
            {detail.location && <Text>{detail.location}</Text>}
            {detail.salary && <Text>{detail.salary}</Text>}
            <Text type="secondary">
              {detail.collected_at
                ? formatDateTime(detail.collected_at)
                : t("collectResult.cell.manual")}
            </Text>
            <Tag>{detail.source}</Tag>
            <JdExperienceBadge experience={detail.jd_experience} limit={experienceLimit} />
            {source && (
              <Link href={source} target="_blank" rel="noopener noreferrer">
                {t("collectResult.action.openSource")}
              </Link>
            )}
          </Space>
          <CandidateSignals row={detail} expanded />
          <InspectScore detail={detail} />
          <Card size="small" title={t("collectResult.inspect.jd")}>
            {jd.length === 0 ? (
              <EmptyState inline description={t("collectResult.inspect.jdEmpty")} />
            ) : (
              jd.map(([key, content]) => (
                <section key={key} className="candidate-inspect-jd">
                  <Text strong>{t(key)}</Text>
                  <Paragraph>{content}</Paragraph>
                </section>
              ))
            )}
          </Card>
        </Space>
      ) : candidateId !== null ? (
        <PageSkeleton rows={4} card={false} />
      ) : null}
    </Drawer>
  );
}
