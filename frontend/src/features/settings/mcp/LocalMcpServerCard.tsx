// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { Alert, Button, Card, Flex, Spin, Switch, Tag, Typography } from "antd";
import {
  getLocalMcpStatus,
  setLocalMcpEnabled,
  type LocalMcpStatus,
} from "../../../api/localMcpServer";
import { tMcp as t } from "../mcpMessages";
import { useLocale } from "../../../i18n/i18nContext";
import { copyTextToClipboard } from "../../../utils/clipboard";

export default function LocalMcpServerCard() {
  useLocale();
  const [status, setStatus] = useState<LocalMcpStatus>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"savedFailed" | "copied" | "copyFailed">();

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
  async function copy(config: object) {
    const copied = await copyTextToClipboard(
      JSON.stringify({ mcpServers: { jobforge: config } }, null, 2),
    );
    setNotice(copied ? "copied" : "copyFailed");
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
              <Button onClick={() => void copy({ serverUrl: endpoint })}>
                {t("mcp.local.copyHttp")}
              </Button>
              <Button onClick={() => void copy(status.stdio)}>{t("mcp.local.copyStdio")}</Button>
            </Flex>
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
            type={notice === "copied" ? "success" : "error"}
            title={t(`mcp.local.${notice}`)}
          />
        )}
      </Flex>
    </Card>
  );
}
