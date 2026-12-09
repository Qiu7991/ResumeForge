// SPDX-License-Identifier: Apache-2.0
import { request } from "./client";

export interface LocalMcpStatus {
  enabled: boolean;
  endpoint_url: string;
  tools: string[];
  tool_count: number;
  stdio: { command: string; args: string[] };
}

export function getLocalMcpStatus(signal?: AbortSignal): Promise<LocalMcpStatus> {
  return request("/mcp-server/status", { signal });
}

export function setLocalMcpEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
  return request("/mcp-server/settings", {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
}
