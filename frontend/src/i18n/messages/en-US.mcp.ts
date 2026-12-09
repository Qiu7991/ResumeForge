// SPDX-License-Identifier: Apache-2.0
/** Settings "MCP servers" card messages (English). Paired with `zh-CN.mcp.ts`. */
const enUSMcp = {
  "mcp.title": "External MCP servers",
  "mcp.local.title": "Local MCP service for AI clients",
  "mcp.local.hint":
    "Loopback only (127.0.0.1). Reads jobs, resumes, profiles, applications and synced mail in this dataset. AI clients may send results to their model provider.",
  "mcp.local.enable": "Enable local MCP service",
  "mcp.local.copySetupPrompt": "Copy AI setup prompt",
  "mcp.local.copyHttp": "Copy Streamable HTTP config",
  "mcp.local.copyStdio": "Copy stdio config",
  "mcp.local.setupIntro":
    "I have enabled JobForge’s read-only MCP service on this machine at {endpoint}. It is accessible only over local loopback.",
  "mcp.local.setupFindConfig":
    "Find the MCP configuration file your client uses. For Antigravity, the global path is ~/.gemini/config/mcp_config.json.",
  "mcp.local.setupMerge":
    "Merge the jobforge entry below into mcpServers. Preserve all existing MCP servers and other settings.",
  "mcp.local.setupClientFormat":
    "Use your client’s native configuration format. If it requires serverUrl, rename the url field to serverUrl.",
  "mcp.local.setupStdio": "If your client only supports stdio, use this configuration instead:",
  "mcp.local.setupVerify":
    "Once connected, confirm that {count} read-only tools are available for jobs, candidate jobs, profiles, resumes, applications, interviews and job-search mail.",
  "mcp.local.setupWait":
    "Then wait for my instructions on job-search analysis or resume revisions.",
  "mcp.local.guide": "Setup guide and example prompts",
  "mcp.local.guideEnable": "Turn on “Enable local MCP service” and keep JobForge running.",
  "mcp.local.guideConfigure":
    "Click “Copy AI setup prompt” and send it to Antigravity or another local AI client. Or copy a config and merge it into mcpServers.",
  "mcp.local.guideAsk":
    "Refresh your client’s MCP connection or start a new chat to ask questions in natural language.",
  "mcp.local.copyExample": "Copy",
  "mcp.local.promptMatch":
    "Compare my profile with my saved jobs. Rank the jobs by fit and explain the evidence, the main gaps, and what I should address first.",
  "mcp.local.promptResume":
    "Compare the target job description with my current resume. Identify what to revise, suggest wording I can use, and flag any facts I need to supply.",
  "mcp.local.promptFollowUp":
    "Summarize my recent applications and synced job-search mail. Prioritize follow-ups and include the role, current status, next action, and any known deadline.",
  "mcp.local.tools": "Read-only tools ({count})",
  "mcp.local.loadFailed": "Could not load local MCP settings.",
  "mcp.local.savedFailed": "Could not save local MCP settings.",
  "mcp.local.retry": "Retry",
  "mcp.local.copied": "Configuration copied.",
  "mcp.local.promptCopied": "Prompt copied.",
  "mcp.local.copyFailed": "Could not copy. Check clipboard permissions and try again.",
  "mcp.hint":
    "Enabling a server means you trust it: its tool results reach the assistant as reference material, and a remote server can see the resume content you ask about.",
  "mcp.empty.body": "Add a server, test the connection, then pick the tools the assistant may use.",
  "mcp.action.add": "Add server",
  "mcp.action.test": "Test connection",
  "mcp.action.edit": "Edit",
  "mcp.action.delete": "Delete",
  "mcp.action.tools": "Allowed tools",
  "mcp.action.save": "Save server",
  "mcp.action.saveTools": "Save tool list",
  "mcp.action.selectReadOnly": "Select read-only tools",
  "mcp.action.cancel": "Cancel",
  "mcp.field.name": "Name",
  "mcp.field.nameHint":
    "Lowercase letters, digits, underscores or hyphens; becomes the tool name prefix",
  "mcp.field.transport": "Transport",
  "mcp.field.url": "Endpoint URL",
  "mcp.field.urlHint": "For example http://127.0.0.1:8123/mcp",
  "mcp.field.command": "Command",
  "mcp.field.args": "Arguments",
  "mcp.field.argsHint": "One argument per line",
  "mcp.field.env": "Environment variables",
  "mcp.field.envHint":
    "One KEY=VALUE per line, passed only to that command; other app variables are not inherited",
  "mcp.field.enabled": "Enabled",
  "mcp.field.readOnly": "Read-only mode",
  "mcp.field.readOnlyHint": "Only read-only tools are offered; write tools stay hidden",
  "mcp.transport.http": "HTTP",
  "mcp.transport.stdio": "Local command",
  "mcp.stdio.confirm": "I understand this command runs on this machine with my user permissions",
  "mcp.stdio.commandLine": "Command to run",
  "mcp.state.enabled": "Enabled",
  "mcp.state.disabled": "Disabled",
  "mcp.state.readOnly": "Read-only",
  "mcp.state.writable": "Write tools allowed",
  "mcp.state.lastOk": "Last connected: {time}",
  "mcp.state.lastError": "Last error: {message}",
  "mcp.state.neverTested": "Never tested",
  "mcp.state.toolCount": "{count} tools available",
  "mcp.probe.success": "Connected, {count} tools listed",
  "mcp.probe.hidden": "{count} write tools are hidden in read-only mode",
  "mcp.probe.failed": "Connection failed: {message}",
  "mcp.error.load": "Failed to load MCP servers: {message}",
  "mcp.error.save": "Save failed: {message}",
  "mcp.whitelist.title": "Allowed tools",
  "mcp.whitelist.hint": "Unchecked tools never reach the model",
  "mcp.whitelist.empty": "Test the connection first to load the tool list",
  "mcp.whitelist.readOnly": "Read-only",
  "mcp.whitelist.saved": "Saved {count} tools",
  "mcp.delete.title": "Delete server",
  "mcp.delete.body": "Its tool list is removed too",
  "mcp.delete.ok": "Delete",
} as const;

export default enUSMcp;
