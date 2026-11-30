# LingDian 系统架构与模块演进

本文基于 2026-11-26 的仓库工作区，包含本轮审查后的代码。面向修改客户端、API 或部署配置的开发者。图中表示代码支持的运行关系，具体环境启用哪些渠道由部署配置决定。

**建议保留 NestJS 模块化单体。** 一笔订单的成交快照、配方原料预占和已启用的集成事件需要在同一个 MySQL 事务中提交。接下来优先统一两个顾客端的下单契约，再从订单事务中提取可独立测试的报价逻辑。商家工作台则应由各业务模块管理切店时的页面状态。[下单实现](../backend/src/modules/orders/orders.service.ts) · [商家切店入口](../web/src/layouts/admin-layout/index.vue)

## 运行架构

```mermaid
flowchart LR
    U["顾客小程序 / H5 · uniapp"]
    W["商家工作台 · web"]
    A["平台后台 · admin"]
    M["顾客、商家、管理员 App · mobile"]
    G["Nginx · HTTPS"]
    API["NestJS 业务 API"]
    DB[("MySQL · 业务数据")]
    Files[("uploads · 媒体文件")]
    Ext["身份、支付、消息提供方与外部 Connector"]
    Obs["可选的独立观测服务"]
    Events[("SQLite · 错误、性能与告警")]
    U --> G
    W --> G
    A --> G
    M --> G
    G -->|业务请求| API
    API --> DB
    API --> Files
    API --> Ext
    Ext -->|签名支付回调| G
    API -->|上报与查询| Obs
    Obs --> Events
```

- **交付单元。** 主 Compose 提供 `api`、`app`、`merchant` 和 `admin`。这里的 `app` 是 uni-app 的 H5 静态产物。微信小程序另行构建，`mobile/` 是单独的 Expo 工程。生产 MySQL 可随 Compose 运行或使用外部数据库，API 与迁移任务共用数据库配置。[部署清单](../deploy/compose.yml) · [前端镜像](../Dockerfile.frontend) · [App 工程说明](../mobile/README.md)
- **业务数据。** 账号及门店授权、商品、订单、支付、库存、采购和系统日志保存在 MySQL。商品图片等媒体使用持久化目录。恢复业务时需要配套的数据库备份和上传文件。[数据模型](../packages/db/prisma/schema.prisma) · [发布与恢复手册](../deploy/README.md)
- **观测数据。** `packages/observability` 是 Web、后台和小程序使用的上报库。API 先保存系统日志，再按配置转发筛选后的事件。`services/observability` 是独立 Node.js 进程，以项目和环境隔离 SQLite 数据。Prometheus、Grafana、Loki 等运维组件另有 Compose 配置。Alertmanager 可以向独立服务推送告警。[客户端上报库](../packages/observability/src/index.ts) · [服务端日志入口](../backend/src/modules/system-log/system-log.service.ts) · [独立服务](../services/observability/README.md) · [观测栈](../deploy/observability/compose.yml)
- **本地开发。** 本机 API 通过 SSH 转发连接指定预览库 `lingdian_cf_preview`。启动时检查连接目标和实际库名，readiness 核对主门店。生产发布的迁移、备份和初始化走独立运维入口。[开发指南](./06-development-guide.md) · [Prisma 启动入口](../backend/src/prisma/prisma.service.ts)

## 客户端与共享代码

| 工程 | 自己管理的状态和行为 | 与其他模块的交界 |
| --- | --- | --- |
| 顾客小程序及 H5 · `uniapp/` | 菜单快照、内存购物车、结算页、地址和订单。H5 使用 Cookie 刷新会话，小程序可用平台登录码恢复身份 | 读取当前菜单，向 `/api/order/create` 提交订单。平台登录、上传和页面生命周期留在本端。[会话](../uniapp/src/services/auth.ts) · [订单适配](../uniapp/src/services/orders.ts) |
| 多身份 App · `mobile/` | Expo / React Native。按顾客、商家、管理员工作区管理会话、可访问门店、导航和查询缓存。原生端将 refresh token 按环境和工作区存入 SecureStore，access token 和用户信息保存在内存。待确认的下单尝试写入加密文件，密钥保存在 SecureStore | 顾客向 `/api/mobile/orders` 下单，商家请求携带授权门店。原生与 Web 预览使用各自的存储适配。[工作区上下文](../mobile/src/context.tsx) · [会话管理](../mobile/src/auth-manager.ts) · [下单恢复](../mobile/src/checkout-attempt.ts) |
| 商家工作台 · `web/` | Vue 页面持有商品编辑草稿、订单筛选、仓库详情和路由状态。会话与当前门店由应用级模块管理 | 业务服务组织查询和数据转换，API 客户端附加身份及门店，并处理刷新重试。[门店选择](../web/src/auth/merchant-store.ts) · [请求客户端](../web/src/auth/api-client.ts) |
| 平台后台 · `admin/` | Vue 路由声明账号、品牌、日志、监控和告警页面所需权限，列表与详情使用平台布局 | 管理操作通过平台 API，后端守卫校验权限。平台会话和商家会话各有独立的 audience。[后台路由](../admin/src/router/index.ts) · [后台请求客户端](../admin/src/auth/api-client.ts) |

`packages/contracts` 定义跨端请求、响应和事件的公共类型。`common` 提供业务响应码、响应格式检测、商品文案处理和浏览器图标工具。Nest DTO 负责运行时校验。两套 Vue 管理端通过 `@lingdian/console-ui/<组件目录>` 复用 New York v4 / Reka UI 组件，从 `@lingdian/icons` 取图标。管理端有效主题由 `theme/console.css` 与应用样式组合，弹窗正文、日期选择等通用交互放在共享组件中，库存表单和 SKU 编辑草稿留在业务端。[契约出口](../packages/contracts/src/index.ts) · [共享组件配置](../packages/console-ui/components.json) · [管理端主题](../theme/console.css)

## 后端模块与数据归属

下表按修改业务时应首先查找的模块划分。各领域共用 Prisma，部分查询和状态变更会跨表。需要保持一致的写入由调用方传递同一个事务客户端。[模块装配](../backend/src/app.module.ts) · [数据模型](../packages/db/prisma/schema.prisma)

| 业务边界 | 主要模块 | 权责与依赖 |
| --- | --- | --- |
| 身份、授权与门店上下文 | `auth`、`admin-users`、`stores`、`merchant`、`addresses` | 认证会话确定身份和 audience。商家门店范围源于服务端授权，多店账号须选定一个获准门店。顾客订单另按用户归属校验。公开菜单的门店参数只影响公开读取。[商家范围校验](../backend/src/modules/merchant/merchant-store-scope.ts) · [门店解析](../backend/src/modules/stores/store-context.resolver.ts) |
| 商品、菜单与品牌 | `products`、`menu`、`branding` | 商品模块管理分类、SKU、选择组和发布。菜单复用商品模块的门店查询，并返回收款设置。品牌模块管理平台及门店品牌配置。[菜单入口](../backend/src/modules/menu/menu.controller.ts) · [商品查询](../backend/src/modules/products/product-query-shapes.ts) · [品牌模块](../backend/src/modules/branding/branding.module.ts) |
| 订单与支付 | `orders`、`payments` | 订单负责幂等、成交快照、取餐码和履约状态。支付负责支付意图、网关、交易凭据和回调核验。支付成功时结算逻辑在同一事务记录收款、推进待支付订单并扣减已预占的原料。[订单模块](../backend/src/modules/orders/orders.module.ts) · [支付结算](../backend/src/modules/payments/payment-settlement.ts) |
| 库存与采购 | `inventory`，含 `purchasing`、`stocktakes`、`trend` | 配方把 SKU 映射到原料。订单和支付通过 `OrderStockService` 执行预占、扣减或释放。采购收货和盘点过账写入库存台账。未配置配方的 SKU 不产生原料预占。[库存模块](../backend/src/modules/inventory/inventory.module.ts) · [订单库存接口](../backend/src/modules/inventory/order-stock.service.ts) |
| 异步集成与取餐提醒 | `integrations`、`orders` 下的取餐通知 | 外部 Connector 消费已登记的订单事件。微信取餐提醒有独立订阅和发送状态。两者在 API 进程内定时扫描持久化任务，恢复规则不同。[集成投递](../backend/src/modules/integrations/integration-outbox.service.ts) · [取餐提醒](../backend/src/modules/orders/order-pickup-notification.service.ts) |
| 跨域读取与运维 | `merchant` 经营概览、`mobile-inbox`、`system-log`、`metrics`、`health` | 概览在一致快照中读取经营数据。App 收件箱按身份聚合多个业务来源并保存已读状态。监控与健康检查提供运行状态。[经营概览](../backend/src/modules/merchant/merchant-dashboard.service.ts) · [App 收件箱](../backend/src/modules/mobile-inbox/mobile-inbox.service.ts) · [监控查询](../backend/src/modules/metrics/monitoring.controller.ts) |

下图展示交易链路的主要模块依赖，箭头从调用方指向提供能力的模块。支付结算会直接写订单表，订单状态和扣料的原子性由同一个 Prisma 事务维护。修改状态机时，需同时检查商家手工收款和支付回调两条入口。[订单模块装配](../backend/src/modules/orders/orders.module.ts) · [支付模块装配](../backend/src/modules/payments/payments.module.ts) · [支付回调入口](../backend/src/modules/payments/payments.controller.ts)

```mermaid
flowchart LR
    Orders["orders · 下单与履约"]
    Payments["payments · 收款与支付核查"]
    Inventory["inventory · OrderStockService"]
    Integrations["integrations · 事件登记与投递"]
    Addresses["addresses · 顾客地址"]
    Orders -->|配送地址| Addresses
    Orders -->|到期预占核查支付| Payments
    Orders -->|预占、扣减或释放| Inventory
    Orders -->|同一事务登记事件| Integrations
    Payments -->|确认收款时扣料| Inventory
```

## 一笔顾客订单如何落库

```mermaid
sequenceDiagram
    participant C as 顾客端
    participant O as OrdersService
    participant D as MySQL
    participant W as 集成投递任务
    participant X as 外部 Connector
    C->>O: 提交 SKU、选项、数量、请求 ID 和所见金额
    O->>D: 按门店、顾客、请求 ID 查找已有订单
    alt 命中已有订单
        O-->>C: 返回原订单
    else 新请求
        O->>D: 事务内复核幂等、门店目录和报价
        alt 所见金额与服务端报价冲突
            O->>D: 回滚事务
            O-->>C: 返回 409，顾客重新确认
        else 校验通过
            O->>D: 写订单快照和状态，校验并预占配方原料，按配置登记集成事件
            D-->>O: 提交
            O-)W: 触发一次异步扫描，另有定时扫描兜底
            par 响应顾客
                O-->>C: 返回订单
            and 已登记事件的异步投递
                opt 有到期事件
                    W->>D: 领取事件
                    W->>X: 投递带稳定事件 ID 的签名请求
                    W->>D: 记录结果或安排重试
                end
            end
        end
    end
```

**重试与改价。** `Order` 的唯一约束组合是 `storeId + customerUserId + clientRequestId`。App 和小程序进入同一订单服务，来源由各自的路由确定。服务端按分重算 SKU、所选选项和应付金额。提交了预期金额的客户端可得到改价冲突，旧请求仍支持省略这些字段。提交超时且结果未知时，可查看本人的订单列表，也可用原请求 ID 再次提交。命中幂等记录时，服务端返回原订单。[订单路由](../backend/src/modules/orders/orders.controller.ts) · [订单写入与重放](../backend/src/modules/orders/orders.service.ts)

**资金与库存。** 直接顾客下单入口接受线下支付。免收款配置下，服务端可直接进入制作并扣减配方原料。App 能展示应付零元，小程序结算页当前要求门店启用收款。商家微信 Native 收款码是另一条入口。经核实的支付成功事实会驱动订单和扣料。存在结果未明的支付尝试时，库存到期任务先核查支付结果，再尝试终止订单和释放预占。[App 结算](../mobile/src/checkout.tsx) · [小程序结算](../uniapp/src/pages/checkout/checkout.vue) · [微信 Native 网关](../backend/src/modules/payments/wechat-native.gateway.ts) · [占用到期处理](../backend/src/modules/orders/order-stock-expiry.service.ts)

## 模块优化顺序

**本次已修复商家服务层对页面的反向依赖。** 订单和商品服务直接使用共享 HTTP 契约。服务层负责订单查询参数和旧数据中可为空的订单来源，页面负责展示模型与 SKU 编辑草稿。以后调整页面类型时，可分别检查 HTTP 契约和编辑状态。[订单服务](../web/src/services/orders.ts) · [商品服务](../web/src/services/products.ts) · [商品视图类型](../web/src/views/products/types.ts)

其余四项按建议实施顺序排列。每项都可以在现有发布单元中独立验收。

| 优先级 | 当前摩擦与第一步 | 验收标准 |
| --- | --- | --- |
| 1 · 统一顾客下单契约 | App 定义自己的下单请求，小程序在提交时组装，后端另有 DTO。先在 `packages/contracts/src/order.ts` 定义两端共同发送的字段和改价原因，保留旧字段可选性、已有错误码与原生 App 的地址版本扩展。[App 请求](../mobile/src/checkout-attempt.ts) · [小程序请求](../uniapp/src/services/orders.ts) · [后端 DTO](../backend/src/modules/orders/dto/create-order.dto.ts) | 同一组样例覆盖 SKU 或选项改价、停售、应付金额变更、回执丢失和旧客户端省略报价。改价后须再次确认。丢回执重试返回同一订单。 |
| 2 · 拆清下单事务内的职责 | `createOrder` 同时处理目录读取、选项验证、计价、成交快照、库存和事件。先提取接收现有 `tx` 的报价与快照函数，事务开启、幂等回查、预占和提交仍由订单用例统一编排。[下单用例](../backend/src/modules/orders/orders.service.ts) · [库存接口](../backend/src/modules/inventory/order-stock.service.ts) | 同请求并发创建、历史数据的跨店关联隔离、缺料、免收款和报价冲突均保持现有行为。故意使预占或事件登记失败时，订单和库存写入一起回滚。 |
| 3 · 明确商家切店状态归属 | 布局组件手列订单、商品和仓库详情的 URL 参数。各页面分别组织缓存键。先迁移订单详情，让订单模块声明切店时清除的状态，由共用读取逻辑绑定会话和门店，再迁移商品、仓库。[切店入口](../web/src/layouts/admin-layout/index.vue) · [视图缓存](../web/src/lib/merchant-view-data.ts) | 从 A 店详情切到 B 店，A 店晚到的结果不能更新 B 店页面。401 刷新后重试仍绑定原请求门店。用返回导航、手动刷新和登出换号覆盖同一场景。 |
| 4 · 度量后台任务积压，再评估独立运行 | 集成投递、取餐通知和库存到期随 API 实例启动。先记录各任务最老待处理时间、失败状态数和处理时长。集成事件允许按稳定 ID 重投，取餐通知遇到发送结果未知会进入 `UNKNOWN`。[投递任务](../backend/src/modules/integrations/integration-outbox.service.ts) · [通知状态](../backend/src/modules/orders/order-pickup-notification.service.ts) | 用进程中断和两个消费者竞争验证认领、陈旧回写和通知去重。只有当持续积压或 API 扩容产生可测的资源争用时，再将消费入口独立部署。 |

第一步可用现有下单用例确认共享契约兼容旧客户端，再调整后端报价与快照的实现。两步都要保留现有事务边界。创建订单时一起写入原料预占，确认待支付订单收款时一起扣减已预占原料。[后端订单用例](../backend/src/modules/orders/orders.service.spec.ts) · [小程序下单用例](../uniapp/src/services/orders.spec.ts) · [App 测试](../mobile/test)
