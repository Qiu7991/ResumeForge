// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tMcp as tr } from "../mcpMessages";
import LocalMcpServerCard from "./LocalMcpServerCard";

const { getStatus, saveEnabled, copyText } = vi.hoisted(() => ({
  getStatus: vi.fn(),
  saveEnabled: vi.fn(),
  copyText: vi.fn(),
}));
vi.mock("../../../api/localMcpServer", () => ({
  getLocalMcpStatus: getStatus,
  setLocalMcpEnabled: saveEnabled,
}));
vi.mock("../../../utils/clipboard", () => ({ copyTextToClipboard: copyText }));

const status = {
  enabled: false,
  endpoint_url: "http://127.0.0.1:8013/mcp",
  tools: ["search_jobs", "get_profile_and_portrait", "list_job_mails", "get_job_mail_detail"],
  tool_count: 4,
  stdio: {
    command: "C:\\Python\\python.exe",
    args: [
      "C:\\JobForge Workspace\\scripts\\jobforge_mcp_stdio.py",
      "--url",
      "http://127.0.0.1:8013/mcp",
    ],
  },
};

beforeEach(() => {
  getStatus.mockResolvedValue(status);
  saveEnabled.mockResolvedValue({ enabled: true });
  copyText.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("Local MCP service", () => {
  it("loads the persisted setting and switches it on after saving", async () => {
    render(<LocalMcpServerCard />);
    const toggle = await screen.findByRole("switch", { name: tr("mcp.local.enable") });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("search_jobs")).toBeTruthy();
    expect(screen.getByText("list_job_mails")).toBeTruthy();
    expect(screen.getByText("get_job_mail_detail")).toBeTruthy();
    expect(screen.getByText(tr("mcp.local.tools", { count: status.tool_count }))).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(saveEnabled).toHaveBeenCalledWith(true);
  });

  it("copies Streamable HTTP and stdio configuration separately", async () => {
    render(<LocalMcpServerCard />);
    const button = await screen.findByRole("button", { name: tr("mcp.local.copyHttp") });
    fireEvent.click(button);
    await screen.findByText(tr("mcp.local.copied"));
    expect(JSON.parse(copyText.mock.calls[0][0])).toEqual({
      mcpServers: { jobforge: { serverUrl: new URL("/mcp", window.location.origin).href } },
    });
    fireEvent.click(screen.getByRole("button", { name: tr("mcp.local.copyStdio") }));
    expect(JSON.parse(copyText.mock.calls[1][0])).toEqual({
      mcpServers: { jobforge: status.stdio },
    });
  });

  it("retries a failed load and preserves the switch when saving fails", async () => {
    getStatus.mockRejectedValueOnce(new Error("load failed"));
    saveEnabled.mockRejectedValueOnce(new Error("save failed"));
    render(<LocalMcpServerCard />);
    await screen.findByText(tr("mcp.local.loadFailed"));
    fireEvent.click(screen.getByRole("button", { name: tr("mcp.local.retry") }));
    const toggle = await screen.findByRole("switch");
    fireEvent.click(toggle);
    await screen.findByText(tr("mcp.local.savedFailed"));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});
