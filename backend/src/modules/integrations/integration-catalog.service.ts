import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { IntegrationCapabilityContract, IntegrationProvider } from '@lingdian/contracts';
import { INTEGRATION_PROVIDERS } from '@lingdian/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@lingdian/db';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { SignedConnectorAdapter, type IntegrationAdapter } from './connector.adapter';
import { readConnectorSettings, type ConnectorSettings } from './integration.config';
import { connectorUrl, openConnectorSecret, sealConnectorSecret, storeConnectorFetch } from './store-connector';
import type { ConnectStoreIntegrationDto } from './dto/connect-store-integration.dto';
import { StoreContextResolver } from '../stores/store-context.resolver';

@Injectable()
export class IntegrationCatalogService {
  private readonly settings = readConnectorSettings();
  private readonly adapters = new Map<IntegrationProvider, IntegrationAdapter>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly stores: StoreContextResolver,
  ) {
    for (const setting of this.settings) {
      if (this.isAvailable(setting)) {
        this.adapters.set(setting.provider, new SignedConnectorAdapter(setting));
      }
    }
  }

  enabledRoutes() {
    return this.settings.filter(setting => setting.deploymentEnabled).map(setting => ({
      provider: setting.provider,
      enabled: true as const,
      ...(this.isAvailable(setting) ? {} : { connectorEndpoint: { not: null }, connectorSecret: { not: null } }),
    }));
  }

  async adapter(storeId: string, provider: IntegrationProvider): Promise<IntegrationAdapter | undefined> {
    const setting = this.setting(provider);
    if (!setting.deploymentEnabled) return undefined;
    const row = await this.prisma.storeIntegration.findUnique({ where: { storeId_provider: { storeId, provider } } });
    if (!row?.enabled) return undefined;
    if (!row.connectorEndpoint && !row.connectorSecret) return this.adapters.get(provider);
    if (!row.connectorEndpoint || !row.connectorSecret) return undefined;
    const secret = openConnectorSecret(row.connectorSecret, JSON.stringify([storeId, provider, row.connectorEndpoint]));
    return new SignedConnectorAdapter({ ...setting, endpoint: row.connectorEndpoint, signingSecret: secret }, storeConnectorFetch);
  }

  async connect(
    storeId: string, providerValue: string, input: ConnectStoreIntegrationDto,
    actor: Pick<AuthenticatedUser, 'userId' | 'sessionId'>,
  ) {
    storeId = this.stores.resolveRequestedStoreId(storeId);
    const provider = this.parseProvider(providerValue);
    await this.assertStoreExists(storeId);
    const setting = this.setting(provider);
    if (!setting.deploymentEnabled) throw new BadRequestException('此渠道尚未开放接入。');
    let endpoint: string;
    try {
      endpoint = connectorUrl(input.endpoint).href;
      if (endpoint.length > 2048) throw new Error('URL too long');
      const connector = new SignedConnectorAdapter({ ...setting, endpoint, signingSecret: input.signing_secret }, storeConnectorFetch);
      await connector.probe(storeId);
    } catch {
      throw new BadRequestException('连接验证失败，请检查公网 HTTPS 地址、签名密钥及连接器的测试事件响应。');
    }
    const connectorSecret = sealConnectorSecret(input.signing_secret, JSON.stringify([storeId, provider, endpoint]));
    const values = { enabled: true, connectorEndpoint: endpoint, connectorSecret };
    await this.prisma.$transaction(async tx => {
      await tx.storeIntegration.upsert({
        where: { storeId_provider: { storeId, provider } },
        create: { storeId, provider, ...values }, update: values,
      });
      await tx.authAuditLog.create({ data: {
        event: 'INTEGRATION_SETTING_UPDATED', userId: actor.userId, sessionId: actor.sessionId,
        metadata: { storeId, provider, enabled: true, operation: 'CONNECT' },
      } });
    });
    return this.capability(storeId, provider);
  }

  private async capability(storeId: string, provider: IntegrationProvider) {
    const result = (await this.list(storeId)).find(item => item.provider === provider);
    if (!result) throw new BadRequestException('Unknown integration provider');
    return result;
  }

  async list(storeId: string): Promise<IntegrationCapabilityContract[]> {
    storeId = this.stores.resolveRequestedStoreId(storeId);
    await this.assertStoreExists(storeId);
    const rows = await this.prisma.storeIntegration.findMany({ where: { storeId }, select: { provider: true, enabled: true, connectorEndpoint: true } });
    const byProvider = new Map(rows.map((row) => [row.provider, row]));

    return this.settings.map((setting) => {
      const row = byProvider.get(setting.provider);
      const available = setting.deploymentEnabled && (!!row?.connectorEndpoint || this.isAvailable(setting));
      return {
        provider: setting.provider,
        display_name: setting.displayName,
        category: setting.category,
        available,
        enabled: available && row?.enabled === true,
        connector_endpoint: row?.connectorEndpoint ?? null,
        can_configure: setting.deploymentEnabled,
        store_id: storeId,
        reason: available ? null : this.unavailableReason(setting),
        reason_code: !setting.deploymentEnabled
          ? 'DEPLOYMENT_DISABLED'
          : !available
            ? 'NOT_CONFIGURED'
            : null,
      };
    });
  }

  async setEnabled(
    storeId: string,
    providerValue: string,
    enabled: boolean,
    actor?: Pick<AuthenticatedUser, 'userId' | 'sessionId'>,
  ) {
    storeId = this.stores.resolveRequestedStoreId(storeId);
    await this.assertStoreExists(storeId);
    const provider = this.parseProvider(providerValue);
    const setting = this.setting(provider);
    if (enabled && (!setting.deploymentEnabled || !this.isAvailable(setting))) {
      const existing = setting.deploymentEnabled && await this.prisma.storeIntegration.findUnique({
        where: { storeId_provider: { storeId, provider } }, select: { connectorEndpoint: true },
      });
      if (!existing || !existing.connectorEndpoint) throw new BadRequestException(this.unavailableReason(setting) ?? 'Integration is unavailable');
    }
    await this.prisma.$transaction(
      async (tx) => {
        await tx.storeIntegration.upsert({
          where: { storeId_provider: { storeId, provider } },
          create: { storeId, provider, enabled },
          update: { enabled },
        });
        if (actor)
          await tx.authAuditLog.create({
            data: {
              event: 'INTEGRATION_SETTING_UPDATED',
              userId: actor.userId,
              sessionId: actor.sessionId,
              metadata: { storeId, provider, enabled },
            },
          });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    return this.capability(storeId, provider);
  }

  private async assertStoreExists(storeId: string): Promise<void> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true },
    });
    if (!store) throw new NotFoundException('Store not found');
  }

  private parseProvider(value: string): IntegrationProvider {
    if (!(INTEGRATION_PROVIDERS as readonly string[]).includes(value)) {
      throw new BadRequestException('Unknown integration provider');
    }
    return value as IntegrationProvider;
  }

  private setting(provider: IntegrationProvider): ConnectorSettings {
    const result = this.settings.find((item) => item.provider === provider);
    if (!result) throw new BadRequestException('Unknown integration provider');
    return result;
  }

  private isAvailable(setting: ConnectorSettings): boolean {
    return Boolean(setting.endpoint && setting.signingSecret);
  }

  private unavailableReason(setting: ConnectorSettings): string | null {
    if (!setting.deploymentEnabled) return '部署级开关未启用';
    if (!setting.endpoint || !setting.signingSecret) return '连接器地址或签名密钥未配置';
    return null;
  }
}
