// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSnapshot, selectLocale } from "../../../i18n/localeStore";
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
const initialLocale = getSnapshot().locale;

beforeEach(() => {
  getStatus.mockResolvedValue(status);
  saveEnabled.mockResolvedValue({ enabled: true });
  copyText.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  selectLocale(initialLocale);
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
      mcpServers: { jobforge: { url: new URL("/mcp", window.location.origin).href } },
    });
    fireEvent.click(screen.getByRole("button", { name: tr("mcp.local.copyStdio") }));
    expect(JSON.parse(copyText.mock.calls[1][0])).toEqual({
      mcpServers: { jobforge: status.stdio },
    });
  });

  it.each(["zh-CN", "en-US"] as const)(
    "copies a localized setup prompt with the current configs and tool count in %s",
    async (locale) => {
      selectLocale(locale);
      render(<LocalMcpServerCard />);
      fireEvent.click(await screen.findByRole("button", { name: tr("mcp.local.copySetupPrompt") }));

      await screen.findByText(tr("mcp.local.promptCopied"));
      expect(screen.queryByText(tr("mcp.local.copied"))).toBeNull();
      const prompt: string = copyText.mock.calls[0][0];
      const endpoint = new URL("/mcp", window.location.origin).href;
      expect(prompt.split("\n\n")[0]).toContain(endpoint);
      expect(prompt).toContain(` ${status.tool_count} `);
      expect(prompt).toContain("~/.gemini/config/mcp_config.json");
      expect(/\p{Script=Han}/u.test(prompt)).toBe(locale === "zh-CN");
      const configs = Array.from(prompt.matchAll(/```json\n([\s\S]+?)\n```/g), ([, json]) =>
        JSON.parse(json),
      );
      expect(configs).toEqual([
        { mcpServers: { jobforge: { url: endpoint } } },
        { mcpServers: { jobforge: status.stdio } },
      ]);
    },
  );

  it("keeps the guide collapsed by default and copies each example separately", async () => {
    render(<LocalMcpServerCard />);
    const guide = await screen.findByRole("button", { name: tr("mcp.local.guide") });
    const copyLabel = tr("mcp.local.copyExample");
    expect(guide).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: copyLabel })).not.toBeInTheDocument();

    fireEvent.click(guide);
    expect(guide).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      tr("mcp.local.guideEnable"),
      tr("mcp.local.guideConfigure"),
      tr("mcp.local.guideAsk"),
    ]);
    const prompts = [
      tr("mcp.local.promptMatch"),
      tr("mcp.local.promptResume"),
      tr("mcp.local.promptFollowUp"),
    ];
    expect(screen.getAllByRole("button", { name: copyLabel })).toHaveLength(prompts.length);
    for (const description of prompts) {
      fireEvent.click(screen.getByRole("button", { name: copyLabel, description }));
    }
    await screen.findByText(tr("mcp.local.promptCopied"));
    expect(copyText.mock.calls).toEqual(prompts.map((prompt) => [prompt]));
  });

  it("shows an error when copying a prompt fails", async () => {
    copyText.mockResolvedValueOnce(false);
    render(<LocalMcpServerCard />);
    fireEvent.click(await screen.findByRole("button", { name: tr("mcp.local.copySetupPrompt") }));
    await screen.findByText(tr("mcp.local.copyFailed"));
    expect(screen.queryByText(tr("mcp.local.promptCopied"))).not.toBeInTheDocument();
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
