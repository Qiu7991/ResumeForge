# 本机只读 MCP 服务

在「设置 → 连接」启用本机 MCP 服务，也可以在「技能工作台 → MCP 服务器」打开同一开关。它默认关闭，并按当前数据集保存。开启后，本机进程可读取岗位、资料库、简历、求职画像和投递面试记录。请只在信任所用客户端时开启。如果客户端使用云端模型，客户端可能会把工具结果发送给其模型服务。

## Antigravity

在 MCP 服务器管理页打开原始配置，把卡片复制的 Streamable HTTP 配置合并到已有的 `mcpServers`。下面是默认端口的示例。

```json
{
  "mcpServers": {
    "jobforge": {
      "serverUrl": "http://127.0.0.1:8013/mcp"
    }
  }
}
```

仅支持 stdio 的客户端可以使用卡片中的另一份配置。卡片会填入运行求职通的 Python 解释器和 `scripts/jobforge_mcp_stdio.py` 的绝对路径。桥接脚本需要求职通保持运行。手动配置时，`--url` 优先于 `JOBFORGE_MCP_URL`，两者均省略时使用默认地址。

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
