// SPDX-License-Identifier: Apache-2.0
import { useEffect, useId, useState } from "react";
import { Alert, Button, Card, Collapse, Flex, Spin, Switch, Tag, Typography } from "antd";
import {
  getLocalMcpStatus,
  setLocalMcpEnabled,
  type LocalMcpStatus,
} from "../../../api/localMcpServer";
import { tMcp as t } from "../mcpMessages";
import { useLocale } from "../../../i18n/i18nContext";
import { copyTextToClipboard } from "../../../utils/clipboard";

const examplePromptKeys = [
  "mcp.local.promptMatch",
  "mcp.local.promptResume",
  "mcp.local.promptFollowUp",
] as const;

function formatConfig(config: { url: string } | LocalMcpStatus["stdio"]) {
  return JSON.stringify({ mcpServers: { jobforge: config } }, null, 2);
}

export default function LocalMcpServerCard() {
  useLocale();
  const exampleId = useId();
  const [status, setStatus] = useState<LocalMcpStatus>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"savedFailed" | "copied" | "promptCopied" | "copyFailed">();

  useEffect(() => {
    const controller = new AbortController();
    void getLocalMcpStatus(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setStatus(data);
      },
      () => {
        if (!controller.signal.aborted) setLoadFailed(true);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function toggle(enabled: boolean) {
    setSaving(true);
    setNotice(undefined);
    try {
      const saved = await setLocalMcpEnabled(enabled);
      setStatus((previous) => previous && { ...previous, enabled: saved.enabled });
    } catch {
      setNotice("savedFailed");
    } finally {
      setSaving(false);
    }
  }

  const endpoint = new URL("/mcp", window.location.origin).href;
  const httpConfig = formatConfig({ url: endpoint });
  async function copy(text: string, success: "copied" | "promptCopied") {
    const copied = await copyTextToClipboard(text);
    setNotice(copied ? success : "copyFailed");
  }

  function copySetupPrompt({ tool_count: count, stdio }: LocalMcpStatus) {
    const prompt = [
      t("mcp.local.setupIntro", { endpoint }),
      t("mcp.local.setupFindConfig"),
      t("mcp.local.setupClientFormat"),
      t("mcp.local.setupMerge"),
      `\`\`\`json\n${httpConfig}\n\`\`\``,
      t("mcp.local.setupStdio"),
      `\`\`\`json\n${formatConfig(stdio)}\n\`\`\``,
      t("mcp.local.setupVerify", { count }),
      t("mcp.local.setupWait"),
    ].join("\n\n");
    return copy(prompt, "promptCopied");
  }

  return (
    <Card size="small" className="settings-card" title={t("mcp.local.title")}>
      <Flex vertical gap="small">
        <Typography.Text type="secondary">{t("mcp.local.hint")}</Typography.Text>
        {loadFailed && (
          <Alert
            type="error"
            title={t("mcp.local.loadFailed")}
            action={
              <Button
                size="small"
                aria-label={t("mcp.local.retry")}
                onClick={() => {
                  setLoadFailed(false);
                  setAttempt((value) => value + 1);
                }}
              >
                {t("mcp.local.retry")}
              </Button>
            }
          />
        )}
        {!status && !loadFailed && <Spin size="small" />}
        {status && (
          <>
            <Flex gap="small" align="center" wrap>
              <Switch
                aria-label={t("mcp.local.enable")}
                checked={status.enabled}
                loading={saving}
                onChange={(enabled) => void toggle(enabled)}
              />
              <Typography.Text>{t("mcp.local.enable")}</Typography.Text>
            </Flex>
            <Typography.Text code>{endpoint}</Typography.Text>
            <Flex gap="small" wrap>
              <Button type="primary" onClick={() => void copySetupPrompt(status)}>
                {t("mcp.local.copySetupPrompt")}
              </Button>
              <Button onClick={() => void copy(httpConfig, "copied")}>
                {t("mcp.local.copyHttp")}
              </Button>
              <Button onClick={() => void copy(formatConfig(status.stdio), "copied")}>
                {t("mcp.local.copyStdio")}
              </Button>
            </Flex>
            <Collapse
              size="small"
              items={[
                {
                  key: "guide",
                  label: t("mcp.local.guide"),
                  children: (
                    <Flex vertical gap="middle">
                      <ol style={{ marginBlock: 0, paddingInlineStart: 24 }}>
                        <li>{t("mcp.local.guideEnable")}</li>
                        <li>{t("mcp.local.guideConfigure")}</li>
                        <li>{t("mcp.local.guideAsk")}</li>
                      </ol>
                      {examplePromptKeys.map((key) => {
                        const prompt = t(key);
                        const promptId = `${exampleId}-${key}`;
                        return (
                          <Flex key={key} gap="small" align="baseline" wrap>
                            <Typography.Text id={promptId}>{prompt}</Typography.Text>
                            <Button
                              size="small"
                              autoInsertSpace={false}
                              aria-describedby={promptId}
                              onClick={() => void copy(prompt, "promptCopied")}
                            >
                              {t("mcp.local.copyExample")}
                            </Button>
                          </Flex>
                        );
                      })}
                    </Flex>
                  ),
                },
              ]}
            />
            <Typography.Text strong>
              {t("mcp.local.tools", { count: status.tool_count })}
            </Typography.Text>
            <Flex gap="small" wrap>
              {status.tools.map((tool) => (
                <Tag key={tool}>{tool}</Tag>
              ))}
            </Flex>
          </>
        )}
        {notice && (
          <Alert
            type={notice === "copied" || notice === "promptCopied" ? "success" : "error"}
            title={t(`mcp.local.${notice}`)}
          />
        )}
      </Flex>
    </Card>
  );
}
