# LingDian 文档中心

文档分为“当前实现”“目标产品”“工程指南”和“历史记录”。阅读时先确认类型，避免把 PRD、页面壳或历史方案当成已上线能力。

## 当前实现基线

| 文档 | 用途 |
| --- | --- |
| [系统架构与模块演进](./40-system-architecture.md) | 2026-11-26 架构总览、各端与后端模块职责、下单事务、优化顺序和验收条件 |
| [11-system-structure.md](./11-system-structure.md) | 8 月系统结构审查，含截至 11 月 18 日的库存和多店增量 |
| [12-module-catalog.md](./12-module-catalog.md) | 截至 11 月 18 日的逐模块实现记录，覆盖客户端、后端、共享包和运维 |
| [13-permission-and-gap-analysis.md](./13-permission-and-gap-analysis.md) | 8 月权限审查基线、当期 P0–P2、目标 RBAC 与上线条件 |
| [26-merchant-catalog-2026-11-17.md](./26-merchant-catalog-2026-11-17.md) | 商家分类/商品草稿建档、资料维护和菜单发布/下架 |
| [27-replenishment-follow-through-2026-11-17.md](./27-replenishment-follow-through-2026-11-17.md) | 预警/库存定位补货、未收采购追查与已收齐原料口径修正 |
| [28-stocktakes-2026-11-18.md](./28-stocktakes-2026-11-18.md) | 盘点单、实盘草稿、版本复核与整单库存过账 |
| [29-category-management-2026-11-18.md](./29-category-management-2026-11-18.md) | 商家分类改名/排序/展示、版本审计与菜单门店关联过滤 |
| [30-product-images-2026-11-18.md](./30-product-images-2026-11-18.md) | 商家图片上传/替换/移除、版本审计、幂等与过期文件清理 |
| [31-inventory-analysis-2026-11-18.md](./31-inventory-analysis-2026-11-18.md) | 原料损耗率/盘盈盘亏分析、同快照完整导出与精确区间追查 |
| [32-purchase-delivery-2026-11-18.md](./32-purchase-delivery-2026-11-18.md) | 预计到货/空日期未收跟进、服务端筛选和采购/供应商列表链接恢复 |
| [33-inventory-lifecycle-2026-11-18.md](./33-inventory-lifecycle-2026-11-18.md) | 原料停用/恢复、依赖与并发保护、预警解除原因和历史保留 |
| [37-material-profile-history-2026-11-18.md](./37-material-profile-history-2026-11-18.md) | 原料名称维护、更名/启停档案记录、历史迁移与验证 |
| [38-inventory-daily-trend-2026-11-18.md](./38-inventory-daily-trend-2026-11-18.md) | 单原料按日账面/可用结余、时区、逐日流水返回、完整快照 CSV 和空值口径 |
| [39-proxy-trust-dependency-2026-11-18.md](./39-proxy-trust-dependency-2026-11-18.md) | 代理地址依赖补丁、真实 HTTP 转发链与审计告警复核 |
| [36-material-workspace-2026-11-18.md](./36-material-workspace-2026-11-18.md) | 原料详情、清单链接恢复、手机卡片与记录/报表返回 |
| [35-alert-workspace-2026-11-18.md](./35-alert-workspace-2026-11-18.md) | 预警链接定位、最新详情、冲突跟进复核和手机卡片 |
| [34-material-related-records-2026-11-18.md](./34-material-related-records-2026-11-18.md) | 原料关联配方/未收采购/盘点草稿追查、处理后返回与分页导出 |
| [25-account-settings-2026-11-17.md](./25-account-settings-2026-11-17.md) | 全局语言、账号/设置中英文、昵称预填与集成审计 |
| [24-purchasing-analysis-2026-11-17.md](./24-purchasing-analysis-2026-11-17.md) | 收货期间/供应商/原料报表、完整快照导出与未收采购补货建议 |
| [23-purchasing-2026-11-17.md](./23-purchasing-2026-11-17.md) | 供应商、采购单、分批收货、取消剩余与原子入库 |
| [22-product-catalog-2026-11-17.md](./22-product-catalog-2026-11-17.md) | 商品中英文配置、手机卡片、版本冲突保护与配方/共享组隔离 |
| [21-order-workflow-2026-11-17.md](./21-order-workflow-2026-11-17.md) | 商家订单中英文、筛选链接、手机交互与汇总口径修复 |
| [20-merchant-operations-2026-11-17.md](./20-merchant-operations-2026-11-17.md) | 真实经营概览、汇总快照与到期原料占用安全核验 |
| [19-inventory-alerts-2026-11-17.md](./19-inventory-alerts-2026-11-17.md) | 站内预警、确认跟进、自动解除、历史记录与升级验证 |
| [18-order-inventory-2026-11-17.md](./18-order-inventory-2026-11-17.md) | 销售配方、订单原料预占/扣减/释放、真实 MySQL 与迁移修正 |
| [17-inventory-reports-2026-11-17.md](./17-inventory-reports-2026-11-17.md) | 损耗登记、历史筛选、库存收支报表与完整快照导出 |
| [16-multi-store-iteration-2026-11-17.md](./16-multi-store-iteration-2026-11-17.md) | 多店运行时、统一选店、租户边界与验证记录 |
| [15-inventory-iteration-2026-11-17.md](./15-inventory-iteration-2026-11-17.md) | 原料库存台账、预警、流水、报表与后续迭代计划 |
| [14-codebase-review-2026-08-30.md](./14-codebase-review-2026-08-30.md) | 本轮全仓审查范围、bug 修复、长文件/循环依赖治理、验证结果和剩余风险 |
| [10-payment-order-architecture.md](./10-payment-order-architecture.md) | 当前工作区支付/订单服务端设计；顾客端支付、退款和对账尚未闭环 |
| [08-integration-architecture.md](./08-integration-architecture.md) | Connector、outbox 和可插拔外部系统边界 |
| [09-architecture-review-2026-08-29.md](./09-architecture-review-2026-08-29.md) | 2026-08-29 架构审查记录 |

新成员先读[系统架构与模块演进](./40-system-architecture.md)，再按业务主题查阅迭代文档。11–14 可用于追溯早期的设计依据、权限审查与修复记录。

## 目标产品文档

| 文档 | 类型与说明 |
| --- | --- |
| [00-prd.md](./00-prd.md) | 全产品目标 PRD；不代表全部已实现 |
| [07-web-prd.md](./07-web-prd.md) | 商家 Web 目标页面与模块 PRD；当前多个一级模块仍是占位 |
| [2026-06-20-miniapp-prd.md](./2026-06-20-miniapp-prd.md) | 小程序阶段 PRD |
| [2026-06-21-miniapp-component-tree.md](./2026-06-21-miniapp-component-tree.md) | 小程序历史组件设计树，不是当前组件清单 |

## 工程指南

| 文档 | 说明 |
| --- | --- |
| [../README.md](../README.md) | 仓库启动、构建与常用命令 |
| [../deploy/README.md](../deploy/README.md) | 当前唯一生产部署 Runbook：新机初始化、TLS、监控、备份、回滚与恢复 |
| [../backend/README.md](../backend/README.md) | NestJS 后端与认证运维入口 |
| [01-overview.md](./01-overview.md) | 项目背景与早期架构概览 |
| [02-directory-structure.md](./02-directory-structure.md) | 目录说明 |
| [03-frontend-uniapp.md](./03-frontend-uniapp.md) | uni-app 基础说明和发布前法律信息要求；模块现状见 12 |
| [04-frontend-admin.md](./04-frontend-admin.md) | 管理端基础说明；权限现状见 13 |
| [05-backend-nestjs.md](./05-backend-nestjs.md) | NestJS 后端分层、安全边界与常用验证入口 |
| [06-development-guide.md](./06-development-guide.md) | 开发指南 |
| [2026-07-27-zsf-shopping-lighthouse-deployment.md](./2026-07-27-zsf-shopping-lighthouse-deployment.md) | 已废弃的历史部署方案，不可用于新服务器部署 |

## 文档维护规则

- PRD 只描述目标；模块目录用“已实现 / 部分实现 / 占位 / 缺失”描述代码事实；
- 运行单元、领域职责或跨模块事务变化时，同步更新[架构总览](./40-system-architecture.md)。
- 新增页面、API、权限或数据表时，同步更新 11、12、13 中受影响部分；14 作为日期化审查记录不滚动改写；
- 金额、订单、库存、退款和授权规则必须以服务端实现与测试为准；
- 历史方案不直接作为运行手册，发生偏差时先更新或明确归档；
- 正式发布前，由实际运营方补齐并审核法律文本中的真实主体、服务商、联系渠道和数据留存信息。

## 认证运维

[后端认证 runbook](../backend/README.md#authentication-operations) 覆盖部署配置、微信/QQ 注册、短信提供方替换、管理员 bootstrap、密钥轮换、审计与事件响应。认证设计记录位于 [authentication design](./superpowers/specs/2026-07-11-authentication-design.md)。
