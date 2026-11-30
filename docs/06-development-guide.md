# 本地开发与协作

## 前置条件

- Node.js LTS；pnpm 版本以根目录 `packageManager` 为准；
- 已有 `backend/.env`、预览库访问权限和 Lighthouse SSH 登录权限；
- 微信/QQ 小程序原生能力需要对应开发者工具与真实体验账号。

## 启动与验证

本地 API 使用现有 `backend/.env` 的 `DATABASE_URL`。确认其主机、端口和库名分别为 `127.0.0.1`、`43306` 和 `lingdian_cf_preview`，并保留既有凭据和 `PRIMARY_STORE_ID`。

开发服务首次启动和热重启时检查 SSH 监听进程。端口空闲时会使用本机 OpenSSH 恢复转发，需能以 `lighthouse@81.70.43.189` 非交互登录。端口被其他进程占用或无法识别转发目标时，启动会中止。

排查时，在 macOS 上可用 `lsof -nP -iTCP:43306 -sTCP:LISTEN` 查找监听进程，再用 `ps -p <PID> -o args=` 核对远端转发地址为 `127.0.0.1:3306`。需要交互登录且端口空闲时，可在独立终端建立转发并保持连接。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:43306:127.0.0.1:3306 lighthouse@81.70.43.189
```

首次安装依赖后启动应用。开发模式的 API 连接数据库后执行 `SELECT DATABASE()` 校验实际库名，并检查主门店。启动后在另一终端确认 readiness（默认端口 9000）。

```bash
pnpm install
pnpm dev
```

```bash
curl --fail --silent --show-error http://127.0.0.1:9000/api/health/ready
```

本地启动只使用现有数据。结构变更、演示数据重置和账号初始化均为独立操作。

## 环境变量

- `backend/.env.example` 提供字段说明，真实配置保存在未纳入版本控制的 `backend/.env`。
- 后端单店运行时设置 `STORE_MODE=single` 和 `PRIMARY_STORE_ID`；启动时校验指定门店行。
- `db:seed:demo` 会重置演示业务数据，只允许可丢弃的开发/测试库使用；必须是 `NODE_ENV=development` 或 `NODE_ENV=test`，并显式设置 `ALLOW_DEMO_SEED=true`。生产和共享数据库禁止运行。
- 在独立的可丢弃本机测试库中，`db:seed:demo` 会为 `PRIMARY_STORE_ID` 创建默认商家账号 `admin`。该测试库已有主门店时可运行 `pnpm run db:seed:merchant` 单独建号。重复运行会保留已有账号和密码，平台账号也不能与该商家账号同名。
- 认证 bootstrap 的 `AUTH_BOOTSTRAP_MERCHANT_STORE_IDS` 必须只包含 `PRIMARY_STORE_ID`，不能再配置多个门店 ID。
- 小程序：公开 API 入口使用 `VITE_API_BASE`，示例见 `uniapp/.env.example`；生产必须 HTTPS。
- `WECHAT_*_SECRET`、`QQ_*_SECRET`、短信 token 和 integration signing secret 只允许出现在服务端密钥系统。
- Swagger 在非生产默认启用；生产默认关闭，仅排障环境可显式设置 `SWAGGER_ENABLED=true`。

## 变更规则

- API 契约先更新 `packages/contracts/`，再改调用方；破坏性事件变更提升 schema version。
- Prisma schema 变更必须同时提交 migration，并执行 generate/build。
- 页面颜色优先使用 `theme/` 语义令牌；管理端禁止另建主色体系。
- 外部平台逻辑通过 integration port/connector 接入，订单模块不得出现厂商 SDK。
- 合并前至少运行与改动相关的测试；共享包、主题、数据库或部署脚本变更运行全量测试和构建。
