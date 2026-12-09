# 本机只读 MCP 服务

在「设置 → 连接」启用本机 MCP 服务，也可以在「工作台 → MCP 服务器」打开同一开关。它默认关闭，并按当前数据集保存。开启后，本机客户端可读取岗位、备选岗位、个人画像、简历、投递记录、面经和已同步的求职邮件。请只在信任所用客户端时开启。如果客户端使用云端模型，客户端可能会把工具结果发送给其模型服务。

## 让 AI 配置连接

1. 打开「启用本机 MCP 服务」，保持求职通运行。
2. 点击「复制 AI 自接入提示词」，发给本机的反重力（Antigravity）或其他 AI 客户端。提示词会带上当前地址、只读工具数量和 stdio 备选配置，并要求客户端配置连接时保留已有的 MCP 服务器。
3. 刷新客户端的 MCP 连接或新开对话。展开卡片的「接入说明与常用提示词」，即可复制收藏岗位匹配、简历改写或投递跟进的示例。

## 手动配置

点击「复制 Streamable HTTP 配置」，把 `jobforge` 合并到客户端现有的 `mcpServers`，保留其他服务器和配置。下面是默认端口的示例。

```json
{
  "mcpServers": {
    "jobforge": {
      "url": "http://127.0.0.1:8013/mcp"
    }
  }
}
```

Antigravity 可在 MCP 服务器管理页打开原始配置，全局配置文件为 `~/.gemini/config/mcp_config.json`。如果所用版本要求 `serverUrl`，请用它作为 `jobforge` 节点的地址字段。其他配置格式请按客户端的 MCP 配置说明填写。 [Antigravity 官方 MCP 文档](https://antigravity.google/docs/mcp/)

仅支持 stdio 的客户端可以点击「复制 stdio 配置」。卡片会填入运行求职通的 Python 解释器和 `scripts/jobforge_mcp_stdio.py` 的绝对路径。桥接脚本需要求职通保持运行。手动配置时，`--url` 优先于 `JOBFORGE_MCP_URL`，两者均省略时使用默认地址。

## 10 个只读工具

| 工具 | 示例参数 |
| --- | --- |
| `search_jobs` | `{"keyword":"Python","favorite":true,"page":1,"page_size":10}` |
| `get_job_detail` | `{"job_id":1}` |
| `list_candidate_jobs` | `{"min_score":75,"imported":false}` |
| `get_candidate_job_detail` | `{"candidate_id":1}` |
| `get_profile_and_portrait` | `{}` |
| `list_resumes` | `{"kind":"internal","page_size":10}` |
| `get_resume_detail` | `{"resume_id":1,"kind":"internal"}` |
| `list_applications_and_interviews` | `{"job_id":1,"limit":10}` |
| `list_job_mails` | `{"keyword":"面试","job_id":1,"exclude_sent":true,"page":1,"page_size":20}` |
| `get_job_mail_detail` | `{"mail_id":1}` |

内外部简历详情均含备注。外部简历读取已存入求职通的文本。如果尚未提取文本，工具会返回空文本。岗位参保人数随已有招聘信息或公司调研正文返回。

邮件工具仅访问当前数据集本地已同步的求职邮件。列表按收信时间倒序分页，保留已在远端删除邮件的标记。详情返回本地正文，只有 HTML 时转为纯文本，正文尚未同步时返回空文本。附件仅返回文件名、大小和类型。读取不会更改已读状态、请求邮件服务器或访问邮箱凭据。
