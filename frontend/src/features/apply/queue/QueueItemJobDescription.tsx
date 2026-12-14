// SPDX-License-Identifier: Apache-2.0
import { App, Button, Space, Spin, Typography } from "antd";
import { useEffect, useState } from "react";
import { getJob } from "../../../api/jobs";
import { useApi } from "../../../hooks/useApi";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";

export default function QueueItemJobDescription({ jobId }: { jobId: number | null | undefined }) {
  useLocale();
  const { message } = App.useApp();
  // 岗位 JD：写招呼语时要能对照职位描述，否则只能凭标题猜「贵司岗位 JD」写了什么。
  const [jdOpen, setJdOpen] = useState(jobId != null);
  const {
    data: jd,
    loading: jdLoading,
    error: jdError,
    reload: reloadJd,
  } = useApi(
    async () => {
      if (jobId == null) return;
      try {
        const job = await getJob(jobId);
        return { description: job.description || "", requirements: job.requirements || "" };
      } catch (error) {
        if (error instanceof Error) throw error;
        throw Object.assign(new Error(t("applyQueue.editor.jdFailed")), { cause: error });
      }
    },
    [jobId],
    { enabled: jobId != null, refreshOnRequest: false },
  );
  useEffect(() => {
    if (jdError) message.error(jdError);
  }, [jdError, message]);
  const toggleJd = () => {
    setJdOpen(!jdOpen);
    if (!jdOpen && jdError && !jdLoading) void reloadJd();
  };

  return (
    <div className="apply-queue-jd">
      <Button
        type="link"
        size="small"
        style={{ paddingInline: 0 }}
        onClick={toggleJd}
        disabled={jobId == null}
        aria-expanded={jdOpen}
      >
        {jdOpen ? t("applyQueue.editor.hideJd") : t("applyQueue.editor.viewJd")}
      </Button>
      {jobId == null && (
        <Typography.Text type="secondary">{t("applyQueue.editor.jdNoJob")}</Typography.Text>
      )}
      {jdOpen && jobId != null && (
        <div
          className="apply-queue-jd-body"
          role="region"
          aria-label={t("applyQueue.editor.viewJd")}
        >
          {jdLoading ? (
            <Space size={8}>
              <Spin size="small" />
              <Typography.Text type="secondary">{t("applyQueue.editor.jdLoading")}</Typography.Text>
            </Space>
          ) : !jd ? null : !jd.description.trim() && !jd.requirements.trim() ? (
            <Typography.Text type="secondary">{t("applyQueue.editor.jdEmpty")}</Typography.Text>
          ) : (
            <Space orientation="vertical" size={6} style={{ width: "100%" }}>
              {jd.description.trim() ? (
                <div>
                  <Typography.Text strong>{t("applyQueue.editor.jdDescription")}</Typography.Text>
                  <Typography.Paragraph style={{ whiteSpace: "pre-wrap", margin: "2px 0 0" }}>
                    {jd.description}
                  </Typography.Paragraph>
                </div>
              ) : null}
              {jd.requirements.trim() ? (
                <div>
                  <Typography.Text strong>{t("applyQueue.editor.jdRequirements")}</Typography.Text>
                  <Typography.Paragraph style={{ whiteSpace: "pre-wrap", margin: "2px 0 0" }}>
                    {jd.requirements}
                  </Typography.Paragraph>
                </div>
              ) : null}
            </Space>
          )}
        </div>
      )}
    </div>
  );
}
