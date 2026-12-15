// SPDX-License-Identifier: Apache-2.0
/** 岗位详情抽屉：JD 全文、技能标签、投递链接与操作入口。 */
import {
  BulbOutlined,
  CheckCircleOutlined,
  EditOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  FunnelPlotOutlined,
  InfoCircleOutlined,
  LinkOutlined,
  MessageOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  PushpinOutlined,
  RobotOutlined,
  SearchOutlined,
  SendOutlined,
  StarFilled,
  StarOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Image,
  Space,
  Spin,
  Tooltip,
  Typography,
} from "antd";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Job, Track } from "../../types";
import { listTracksPage } from "../../api/tracker";
import TrackFormModal from "../tracker/TrackFormModal";
import { todayIsoDate } from "../../utils/format";
import { getMatchAnalyzingIds, subscribeMatchAnalysis } from "../../utils/jobMatchAnalysisState";
import RelatedKnowledgeBlock from "./RelatedKnowledgeBlock";
import JobResearchHistory from "./JobResearchHistory";
import { JobDetailNavigation, JobDetailQuickFolders } from "./JobDetailTriage";
import RiskbirdCompanionControl from "./RiskbirdCompanionControl";
import { showRiskbirdCompany } from "./riskbirdCompanion";
import { useRiskbirdCompanion } from "./useRiskbirdCompanion";
import type { JobTriageControls } from "./jobTriageContext";
import SkillTags from "./SkillTags";
// 二开（2026-11-10）：公司名换 CompanyName 组件（蓝底 chips + 悬停完整名）。
import CompanyName from "../../components/common/CompanyName";
import { t, type MessageKey } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { RevertAppliedJobResult } from "../../api/jobs";
import { RevertAppliedAction } from "./RevertAppliedAction";
import {
  jobRecognitionSourceLabelKey,
  jobStatusLabelKey,
  jobTypeLabelKey,
} from "../../i18n/enum/jobs";

/**
 * 协议值 → 展示名：岗位类型 / 状态 / 录入方式都按落库值查语言包。
 *
 * 表里没有的取值（历史落库值、后端新增值、采集站点名）一律按**原值**显示，不丢信息；
 * 空值仍显示 `-`，与同一张字段表里的其它空字段一致。
 */
function protocolLabel(key: MessageKey | undefined, value: string): string {
  return key ? t(key) : value || "-";
}

interface Props {
  job: Job | null;
  pending?: boolean;
  triage?: JobTriageControls;
  onClose: () => void;
  onGenerate: (job: Job) => void;
  onWrite: (job: Job) => void;
  onViewResumes: (job: Job) => void;
  onAnalyze: (job: Job) => void;
  onMatch: (job: Job) => void;
  onAddToQueue: (job: Job) => void;
  onAskAssistant: (job: Job) => void;
  onFavorite: (job: Job) => void;
  onOpenWebForm: (job: Job) => void;
  onAppliedReverted?: (result: RevertAppliedJobResult) => void;
  queueLoading?: boolean;
  webFormLoading?: boolean;
}

interface TextSectionProps {
  title: string;
  icon: ReactNode;
  content: string;
  emptyText: string;
  variant: "description" | "requirements" | "additional" | "note";
}

function TextSection({ title, icon, content, emptyText, variant }: TextSectionProps) {
  return (
    <section className={`job-detail-text-section job-detail-text-section--${variant}`}>
      <div className="job-detail-section-heading">
        <span className="job-detail-section-icon">{icon}</span>
        <Typography.Text strong>{title}</Typography.Text>
      </div>
      <Typography.Paragraph type={content ? undefined : "secondary"} className="job-detail-text">
        {content || emptyText}
      </Typography.Paragraph>
    </section>
  );
}

export default function JobDetailDrawer({
  job,
  pending = false,
  triage,
  onClose,
  onGenerate,
  onWrite,
  onViewResumes,
  onAnalyze,
  onMatch,
  onAddToQueue,
  onAskAssistant,
  onFavorite,
  onOpenWebForm,
  onAppliedReverted,
  queueLoading = false,
  webFormLoading = false,
}: Props) {
  useLocale();
  const navigate = useNavigate();
  const [trackFormJobId, setTrackFormJobId] = useState<number | null>(null);
  const [trackRefresh, setTrackRefresh] = useState(0);
  const [trackLink, setTrackLink] = useState<{ jobId: number; record: Track | null } | null>(null);
  const [trackLoadFailed, setTrackLoadFailed] = useState(false);
  const trackFormOpen = job != null && trackFormJobId === job.id;
  const companion = useRiskbirdCompanion(trackFormOpen ? null : job);
  const initialTrack = useMemo(
    () =>
      job
        ? {
            company: job.company,
            title: job.title,
            job_id: job.id,
            status: "applied" as const,
            applied_at: todayIsoDate(),
            channel: "unknown" as const,
            // 关联链接（T2）：从岗位详情新建进度时，岗位的投递链接就是这条记录的入口。
            // 空/空白一律给空串——`undefined` 漏进表单会变成受控/非受控切换。
            link: (job.source_url ?? "").trim(),
          }
        : undefined,
    [job],
  );
  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    listTracksPage({ jobId: job.id }, 1, 1)
      .then((page) => {
        if (cancelled) return;
        setTrackLoadFailed(false);
        setTrackLink({ jobId: job.id, record: page.items[0] ?? null });
      })
      .catch(() => {
        if (!cancelled) setTrackLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [job, trackRefresh]);
  // 匹配分析在弹窗（或用户已关掉弹窗）里后台进行时，这里也要看得见：
  // 订阅全局登记表，按钮转圈 + 文案点名，避免"后台在跑但界面毫无迹象"。
  const [matchAnalyzingIds, setMatchAnalyzingIds] =
    useState<ReadonlySet<number>>(getMatchAnalyzingIds);
  useEffect(
    () =>
      subscribeMatchAnalysis(() => {
        setMatchAnalyzingIds(new Set(getMatchAnalyzingIds()));
      }),
    [],
  );
  const matchAnalyzing = job != null && matchAnalyzingIds.has(job.id);
  const titleRow = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = titleRow.current?.closest<HTMLElement>(".job-detail-drawer-body");
    if (body) body.scrollTop = 0;
  }, [job?.id]);
  return (
    <>
      {!trackFormOpen && (
        <Drawer
          title={t("jobDetail.title")}
          extra={triage && (job || pending) && <JobDetailNavigation controls={triage} />}
          size="min(640px, 100vw)"
          open={!!job || pending}
          onClose={onClose}
          classNames={{ header: "job-detail-drawer-header", body: "job-detail-drawer-body" }}
          styles={{ footer: { padding: "12px 24px" } }}
          footer={
            job && (
              <div className="job-detail-actions">
                <Space className="job-detail-actions-primary" wrap>
                  <Button
                    type="primary"
                    icon={<FileTextOutlined />}
                    onClick={() => onGenerate(job)}
                  >
                    {t("jobDetail.action.generate")}
                  </Button>
                  <Button icon={<EditOutlined />} onClick={() => onWrite(job)}>
                    {t("jobDetail.action.write")}
                  </Button>
                  <Button icon={<FolderOpenOutlined />} onClick={() => onViewResumes(job)}>
                    {t("jobDetail.action.viewResume")}
                  </Button>
                </Space>
                {/* 辅助行保留有边框默认按钮 + 图标（用户偏好：无边框小字看不出可点），
                    并保留上游新增的就地求职进度入口。 */}
                <div className="job-detail-actions-secondary">
                  <Tooltip title={t("jobDetail.hint.readRequirement")}>
                    <Button icon={<BulbOutlined />} onClick={() => onAnalyze(job)}>
                      {t("jobDetail.action.readRequirement")}
                    </Button>
                  </Tooltip>
                  <Tooltip
                    title={
                      matchAnalyzing
                        ? t("jobDetail.hint.matchRunning")
                        : t("jobDetail.hint.matchIdle")
                    }
                  >
                    <Button
                      icon={<RobotOutlined />}
                      loading={matchAnalyzing}
                      onClick={() => onMatch(job)}
                    >
                      {matchAnalyzing
                        ? t("jobDetail.action.analyzing")
                        : t("jobDetail.action.match")}
                    </Button>
                  </Tooltip>
                  <Tooltip
                    title={
                      job.apply_supported === false
                        ? t("jobDetail.hint.unsupported")
                        : t("jobDetail.hint.applyDesk")
                    }
                  >
                    <Button
                      icon={<SendOutlined />}
                      loading={queueLoading}
                      disabled={queueLoading || job.apply_supported === false || undefined}
                      onClick={() => onAddToQueue(job)}
                    >
                      {t("jobDetail.action.applyDesk")}
                    </Button>
                  </Tooltip>
                  <Button icon={<MessageOutlined />} onClick={() => onAskAssistant(job)}>
                    {t("jobDetail.action.askAssistant")}
                  </Button>
                  <Button
                    icon={<FunnelPlotOutlined />}
                    loading={trackLink?.jobId !== job.id && !trackLoadFailed}
                    onClick={() => {
                      if (trackLoadFailed) {
                        setTrackRefresh((value) => value + 1);
                        return;
                      }
                      if (trackLink?.record) navigate(`/tracker?job_id=${job.id}`);
                      else setTrackFormJobId(job.id);
                    }}
                  >
                    {trackLoadFailed
                      ? t("jobDetail.error.loadTrack")
                      : trackLink?.record
                        ? t("jobDetail.action.viewTrack")
                        : t("jobDetail.action.addTrack")}
                  </Button>
                  <Button
                    icon={<PlayCircleOutlined />}
                    onClick={() => navigate(`/interview?job_id=${job.id}`)}
                  >
                    {t("jobDetail.action.interview")}
                  </Button>
                  {job.source_url && (
                    <Button
                      icon={<LinkOutlined />}
                      loading={webFormLoading}
                      disabled={webFormLoading || undefined}
                      title={t("jobDetail.tooltip.goApply")}
                      onClick={() => onOpenWebForm(job)}
                    >
                      {t("jobDetail.action.goApply")}
                    </Button>
                  )}
                  <RevertAppliedAction key={job.id} job={job} onReverted={onAppliedReverted} />
                </div>
              </div>
            )
          }
        >
          {job && <JobDetailQuickFolders controls={triage} job={job} />}
          {job && <RiskbirdCompanionControl {...companion} />}
          {pending && <Spin />}
          {job && (
            <>
              {job.source_url ? (
                <Typography.Paragraph type="secondary" style={{ margin: "0 0 8px", fontSize: 12 }}>
                  {t("jobDetail.hint.goApplyBrowser")}
                </Typography.Paragraph>
              ) : null}
              <div className="job-detail-title-row" ref={titleRow}>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {job.title}
                </Typography.Title>
                {/* I-22：调研入口。带 job_id 过去，落库的简报会挂在这个岗位上，
                岗位详情的「相关知识」立刻能看到。只预填、不自动提交（避免一进来就计费）。 */}
                <Button
                  size="small"
                  type="text"
                  icon={<SearchOutlined />}
                  disabled={!job.company}
                  onClick={() =>
                    navigate(
                      `/research?company=${encodeURIComponent(job.company || "")}` +
                        `&role=${encodeURIComponent(job.title || "")}&job_id=${job.id}`,
                    )
                  }
                >
                  {t("jobDetail.action.researchCompany")}
                </Button>
                <Tooltip
                  title={
                    job.favorite ? t("jobDetail.action.unfavorite") : t("jobDetail.action.favorite")
                  }
                >
                  <Button
                    type="text"
                    aria-label={
                      job.favorite
                        ? t("jobDetail.action.unfavorite")
                        : t("jobDetail.action.favorite")
                    }
                    className={`job-favorite-button${job.favorite ? " is-favorite" : ""}`}
                    icon={job.favorite ? <StarFilled /> : <StarOutlined />}
                    onClick={() => onFavorite(job)}
                  />
                </Tooltip>
              </div>

              {/* 把原因写在页面上而不是只禁用按钮：用户是"手动录了一个岗位"，看到灰按钮会以为是 bug。 */}
              {job.apply_supported === false && (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginTop: 12 }}
                  title={t("jobDetail.unsupported.title")}
                  description={
                    <Typography.Text type="secondary">
                      {t("jobDetail.unsupported.body")}
                    </Typography.Text>
                  }
                />
              )}

              <Descriptions column={2} size="small" style={{ marginTop: 16, marginBottom: 16 }}>
                <Descriptions.Item label={t("jobDetail.field.company")}>
                  <CompanyName
                    name={job.company}
                    location={job.location}
                    onLookup={companion.isOpen ? showRiskbirdCompany : undefined}
                  />
                </Descriptions.Item>
                <Descriptions.Item label={t("jobDetail.field.location")}>
                  {job.location || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("jobDetail.field.salary")}>
                  {job.salary || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("jobDetail.field.jobType")}>
                  {protocolLabel(jobTypeLabelKey(job.job_type), job.job_type)}
                </Descriptions.Item>
                <Descriptions.Item label={t("jobDetail.field.status")}>
                  {protocolLabel(jobStatusLabelKey(job.status), job.status)}
                </Descriptions.Item>
                <Descriptions.Item label={t("jobFolders.field")}>
                  {job.folder_name ?? t("jobFolders.uncategorized")}
                </Descriptions.Item>
                <Descriptions.Item label={t("jobDetail.field.postedAt")}>
                  {job.posted_at || "-"}
                </Descriptions.Item>
                {/* 「录入方式」是系统记录的这条岗位怎么进来的（手动填写/粘贴识别/采集…），
                与用户可编辑的「来源」是两回事；标签分开写，避免两个"来源"互相打架。 */}
                <Descriptions.Item label={t("jobDetail.field.recognitionSource")}>
                  {/* 录入方式是后端协议值（RECOGNITION_SOURCES），展示名走语言包；
                  空值表示"没有记录"（旧数据），不再冒充「手动填写」。 */}
                  {protocolLabel(
                    jobRecognitionSourceLabelKey(job.recognition_source),
                    job.recognition_source,
                  )}
                </Descriptions.Item>
                {/* 0042 起「来源」是用户可编辑的独立字段（不再追加进备注）；没填就不占一行，
                免得详情里出现一排"-"里唯一有内容的是录入方式，看着像重复。 */}
                {job.origin_source && (
                  <Descriptions.Item label={t("jobDetail.field.source")}>
                    {job.origin_source}
                  </Descriptions.Item>
                )}
              </Descriptions>

              {job.keywords.length > 0 && (
                <>
                  <Divider titlePlacement="start" plain style={{ margin: "8px 0" }}>
                    {t("jobDetail.section.skills")}
                  </Divider>
                  <SkillTags tags={job.keywords} max={20} />
                </>
              )}

              {/* #29D：按公司回溯知识库里与这个岗位相关的条目；0 条时整块不渲染。 */}
              <RelatedKnowledgeBlock company={job.company} jobId={job.id} />

              {/* T07：这个岗位的调研历史（知识库只留最新一份，历史在这里回看）。 */}
              <JobResearchHistory company={job.company} jobId={job.id} role={job.title} />

              <div className="job-detail-text-sections">
                <TextSection
                  title={t("jobDetail.section.description")}
                  icon={<FileTextOutlined />}
                  content={job.description}
                  emptyText={t("jobDetail.empty.description")}
                  variant="description"
                />
                <TextSection
                  title={t("jobDetail.section.requirements")}
                  icon={<CheckCircleOutlined />}
                  content={job.requirements}
                  emptyText={t("jobDetail.empty.requirements")}
                  variant="requirements"
                />
                <TextSection
                  title={t("jobDetail.section.extra")}
                  icon={<InfoCircleOutlined />}
                  content={job.additional_info}
                  emptyText={t("jobDetail.empty.extra")}
                  variant="additional"
                />
                <TextSection
                  title={t("jobDetail.section.note")}
                  icon={<PushpinOutlined />}
                  content={job.note}
                  emptyText={t("jobDetail.empty.note")}
                  variant="note"
                />
                {(job.note_images?.length ?? 0) > 0 && (
                  <section className="job-detail-text-section job-detail-text-section--note">
                    <div className="job-detail-section-heading">
                      <span className="job-detail-section-icon">
                        <PictureOutlined />
                      </span>
                      <Typography.Text strong>{t("jobDetail.section.noteImages")}</Typography.Text>
                    </div>
                    <Space wrap>
                      {job.note_images.map((source, index) => (
                        <Image
                          key={`${index}-${source.slice(-16)}`}
                          src={source}
                          alt={t("jobDetail.alt.noteImage", { index: index + 1 })}
                          width={150}
                        />
                      ))}
                    </Space>
                  </section>
                )}
              </div>
            </>
          )}
        </Drawer>
      )}
      {job && trackFormOpen && (
        <TrackFormModal
          key={job.id}
          open={trackFormOpen}
          track={null}
          initial={initialTrack}
          onClose={() => setTrackFormJobId(null)}
          onSaved={() => setTrackRefresh((value) => value + 1)}
        />
      )}
    </>
  );
}
