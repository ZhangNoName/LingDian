# 独立观测服务

服务通过 HTTP 接收多个项目的结构化错误事件、性能快照和 Alertmanager 通知，按项目和环境隔离数据。每个项目可以查询性能统计、错误聚合和告警，用请求 ID 检索原始样本。

## 启动

使用 Node.js 24 或更新版本。将 `.env.example` 复制为 `.env`，为每个项目和环境分别生成写入、查询和告警密钥。

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))'
npm start
```

从本目录运行，默认监听 `127.0.0.1:9098`，SQLite 文件位于 `data/events.sqlite`。服务以单实例运行。部署时给数据目录挂持久卷或使用持久化本地目录。在本机之外连接时，使用私网入口或 HTTPS 反向代理。各项目的密钥仅配置在服务端。

默认保留 30 天，每个项目和环境每分钟清理超出最近 50,000 条的记录。按服务接收时间统计和保留数据。备份时通过 SQLite 在线备份机制生成一致快照，或停止服务后复制 SQLite 数据目录。

## HTTP 接口

除健康检查外，请求携带 `Authorization: Bearer <token>`。项目和环境由密钥确定。写密钥用于错误和性能上报，读密钥用于查询，告警密钥用于接收 Alertmanager webhook。

| 方法和路径 | 用途 |
| --- | --- |
| `GET /health` | 进程存活 |
| `POST /v1/events` | 写入 1–25 条事件，返回 `inserted` 与 `duplicates` |
| `GET /v1/groups?sinceHours=24&limit=50` | 按最近发生时间排列，返回分组、次数、起止时间和最新事件 |
| `GET /v1/events?groupId=…` | 查询某组最近样本，可按 `sinceHours` 与 `limit` 限制 |
| `GET /v1/events?requestId=…` | 查询同一项目和环境中该请求的上下游事件 |
| `POST /v1/metrics` | 写入一个服务的 15 分钟和 60 分钟性能快照 |
| `GET /v1/metrics?service=lingdian-api&minutes=15` | 读取所选服务最近收到的快照和是否过期 |
| `POST /v1/alertmanager` | 接收 Alertmanager 原生 webhook，更新告警触发与恢复状态 |
| `GET /v1/alerts?sinceHours=24&limit=100` | 查询进行中的告警总数及最近的触发、恢复记录 |

上报示例

```http
POST /v1/events
Authorization: Bearer $OBSERVABILITY_WRITE_TOKEN
Content-Type: application/json

{"events":[{"id":"unique-event-id","service":"blog-api","source":"server","level":"ERROR","event":"HTTP_REQUEST_FAILED","errorType":"TimeoutError","route":"/api/articles/:id","method":"GET","statusCode":503,"requestId":"request-123","release":"2026.11.26"}]}
```

必填字段为 `id`、`service`、`source`、`level` 和 `event`。级别可用 `WARN`、`ERROR` 或 `FATAL`。使用稳定事件 ID 重试，同一项目和环境只记录一次。聚合依据为服务、来源、事件、错误类型、请求方法、路由模板和状态码。请求 ID 和版本保留在样本中。查询数据默认覆盖 24 小时，最多返回 100 条。

协议使用固定字段。上报时传路由模板及短错误标识。请求体、自由文本、访问令牌、查询字符串和完整堆栈留在项目自身的日志边界内。

## 接入项目

**LingDian** 在 API 服务端配置 `OBSERVABILITY_SERVICE_URL`、`OBSERVABILITY_WRITE_TOKEN` 和 `OBSERVABILITY_READ_TOKEN`，可选 `OBSERVABILITY_RELEASE`。业务日志先写原系统日志；警告和错误随后异步转发。独立服务限流、超时或停机时，项目仍可从系统日志追查。平台超级管理员通过「运维中心 → 错误事件」查看最近 24 小时分组，并用请求 ID 回查本地日志。

**Sun World 或其他项目** 分配项目专属密钥，在服务端异常处理或原有上报适配器中调用 `POST /v1/events`。例如博客可以沿用现有请求 ID，增加 `service: "blog-api"` 和结构化错误字段。在自己的管理后台，用服务端读密钥代理分组和样本查询。

### 性能与告警

性能写入使用 `{ "service": "blog-api", "snapshots": [<快照>] }`。每批最多包含 15 分钟和 60 分钟各一份。逐分钟数据从旧到新连续排列，各分钟请求数及 5xx 次数之和与快照总数一致。P95 由各项目的采集端在对应时段计算。观测服务持久化各服务、各时段的最新快照，并在超过 45 秒未更新时标记过期。读取结果中的 `snapshot: null` 表示该服务和时段还没有有效数据。

一份 15 分钟快照的示例。开始采集后，每个已覆盖分钟对应一个 `points` 元素。

```json
{
  "minutes": 15,
  "updatedAt": "2026-11-26T06:00:15.000Z",
  "collectingSince": "2026-11-26T06:00:00.000Z",
  "requests": 18,
  "serverErrors": 1,
  "averageMs": 16,
  "p95Ms": 41,
  "p95Capped": false,
  "points": [{"minute":"2026-11-26T06:00:00.000Z","requests":18,"serverErrors":1,"p95Ms":41,"p95Capped":false}],
  "slowRoutes": [{"method":"GET","route":"/api/posts/:id","requests":18,"serverErrors":1,"averageMs":16}],
  "runtime": {"cpuPercent":1.8,"rssBytes":128000000,"uptimeSeconds":15}
}
```

零点复用 API 原有的观测采集链路，每 15 秒同步快照，后台优先读取独立服务。Prometheus 继续采集原有指标，用于长期历史与告警规则计算。

Alertmanager 使用原生 webhook、项目和环境专属告警密钥，并启用 `send_resolved: true`。观测服务按 fingerprint 保留最新一轮的开始和恢复时间，同一轮告警恢复后，延迟到达的旧触发消息无法把它改回进行中。零点现有部署脚本通过 `OBSERVABILITY_ALERT_WEBHOOK_URL` 与 `OBSERVABILITY_ALERT_TOKEN` 配置通知，超级管理员可在「运维中心 → 告警」查询。

```sh
npm test
```
