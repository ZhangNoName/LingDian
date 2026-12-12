# 点餐台 CLI 与 MCP

两种入口共用门店菜单、报价、待收款下单和查单逻辑。所有价格单位均为人民币分。报价不占库存，提交时由商家 API 再次核价并锁库存。收款和取消留在商家端处理。

## 启动配置

在仓库根目录用 `corepack pnpm install --frozen-lockfile` 安装依赖。商家 API 的启动和数据库检查见[本地开发指南](./06-development-guide.md)。命令行和 MCP 进程只访问 HTTP API，不读取后端数据库配置。

| 进程环境变量 | 用途 |
| --- | --- |
| `LINGDIAN_API_BASE` | 含 API 前缀，默认 `http://127.0.0.1:9000/api`。远端须使用 HTTPS |
| `LINGDIAN_STORE_ID` | 固定门店 ID，由 API 校验商家权限 |
| `LINGDIAN_MERCHANT_TOKEN` | 已授权的 `merchant-api` 短期访问令牌，仅传令牌本身。过期后由宿主更新并重启常驻进程 |
| `LINGDIAN_POS_ALLOW_SUBMIT` | 默认只读。仅值为 `1` 时注册提交命令，仍须逐单确认 |
| `LINGDIAN_MCP_TOKEN` | 仅 HTTP 模式需要。使用独立的临时随机值，建议从密钥管理服务注入 32 字节随机数的 base64url 编码，禁止复用商家令牌 |
| `LINGDIAN_MCP_PORT` | 仅 HTTP 模式使用，默认 `9101`，只监听 `127.0.0.1` |

令牌由受信任的宿主注入。不要写进代码、命令行参数、MCP 工具输入或日志。HTTP 入口令牌在进程存活期间有效，轮换时重启并同步更新 SW 连接。每个进程仅服务一个受信任的门店和调用方。

## CLI

直接传参给 Node 可得到纯 JSON。成功时 stdout 输出单个 JSON，失败时 stderr 输出错误 JSON 并以非零状态退出。`inspect` 仅展示启用的能力、读写属性及 JSON Schema，可以离线执行。

```sh
node scripts/lingdian.mjs inspect
node scripts/lingdian.mjs pos menu
node scripts/lingdian.mjs pos menu --input '{"keyword":"拿铁","page":1,"pageSize":5}'
node scripts/lingdian.mjs pos quote --input '{"orderType":"pickup","items":[{"skuId":"SKU_ID","quantity":2}]}'
node scripts/lingdian.mjs pos order --input '{"orderId":"ORDER_ID"}'
```

将占位 ID 替换为菜单的 `skuId` 和提交结果的 `orderId`。堂食使用 `dine_in`，自提使用 `pickup`。商品下的 `groups` 列出可选项和数量限制，`targetSkuId` 为空表示适用于全部规格。加料示例如下。

```json
{
  "orderType": "dine_in",
  "items": [{
    "skuId": "SKU_ID",
    "quantity": 2,
    "selections": [{"selectionGroupId": "GROUP_ID", "selectionOptionId": "OPTION_ID", "quantity": 1}],
    "remark": "少冰"
  }]
}
```

报价结果包含 `items`、`payableCents` 和 `draft`。核对门店、规格、数量和合计，得到明确下单确认后，才可将 **draft 对象本身** 送到提交命令标准输入。

```sh
node scripts/lingdian.mjs pos submit --input - --confirm < confirmed-draft.json
```

每次报价会生成新的 `clientRequestId`。遇到超时或连接中断，先在商家端检查是否已生成订单。重试须原样复用同一份 draft。遇到价格变动应重新报价并确认，遇到请求编号冲突应核对原订单。

## MCP 与 SW

| 工具 | 参数 |
| --- | --- |
| `lingdian_pos_menu` | 可选 `keyword`、`page`、`pageSize`，默认每页 10 个商品 |
| `lingdian_pos_quote` | 同 CLI 报价 JSON |
| `lingdian_pos_order` | `{"orderId":"ORDER_ID"}`，仅返回本门店 POS 订单，不返回联系方式或状态日志 |
| `lingdian_pos_submit` | `{"draft": <报价返回的完整 draft>, "confirm": true}`，仅在允许提交时可见 |

**本地 stdio** 使用 Node 可执行文件的绝对路径作为 command，args 为脚本绝对路径和 `mcp`，令牌经宿主环境注入。使用直接的 Node 命令可避免包管理器启动信息干扰协议。

```sh
node scripts/lingdian.mjs mcp
```

**SW 远程 MCP** 使用 Streamable HTTP。执行以下命令在本机启动无状态端点。

```sh
node scripts/lingdian.mjs mcp --http
```

1. 通过 HTTPS 反向代理将独立域名的 `/mcp` 精确映射到 `http://127.0.0.1:9101/mcp`。上游 Host 设为 `127.0.0.1:9101`，传递 Authorization、Accept 和 MCP 协议请求头，禁用响应压缩。端点仅接受服务端 POST，拒绝带 Origin 或查询参数的请求。
2. 在 SW 的 MCP 主机允许列表中登记公开域名。连接 URL 使用 `https://<域名>/mcp` 的 443 端口，Bearer 填独立的 `LINGDIAN_MCP_TOKEN`。SW 要求域名解析到允许的公网地址，无法直接使用回环地址。发现工具后，先以只读模式测试菜单与报价。
3. SW 每次调用需在其外层请求确认 `confirmed: true`。提交还要求内部工具参数 `confirm: true`。启用写入并重启后需刷新工具目录。大量商品优先使用关键词和小分页，以适应网关结果长度限制。

**SW 本地 CLI 适配器** 可用绝对路径的 Node 作为 binary，首个参数固定为脚本绝对路径，doctor 参数接 `inspect`，命令参数接 `pos`、操作名、`--input` 和 JSON 字符串。SW 进程执行器不提供 stdin，应使用参数数组传值并在命令预览中隐藏订单信息。运行环境只放行上表所需的 CLI 变量。提交能力需额外声明为 write 并经确认后添加 `--confirm`。本仓库未修改 SW 的注册表或线上连接。

执行 `node --test scripts/lingdian.test.mjs` 可通过回环模拟 API 验证 CLI、MCP stdio 和 Streamable HTTP 的发现、参数校验、门店隔离及提交行为，不会产生真实订单。
