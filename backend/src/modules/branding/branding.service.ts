import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { BrandingConfig } from '@lingdian/contracts';
import type { Prisma } from '@lingdian/db';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { PrismaService } from '../../prisma/prisma.service';
import { MerchantStoreScope } from '../merchant/merchant-store-scope';
import { StoreContextResolver } from '../stores/store-context.resolver';
import type { UpdatePlatformBrandingDto } from './branding.dto';
import { normalizeBrandingImage, type BrandingImageFile, type BrandingImageKind } from './branding-image';

const platformId = 1;
const platformSelection = { name: true, logoVersion: true, iconVersion: true } as const;
type PlatformBranding = Prisma.PlatformBrandingGetPayload<{ select: typeof platformSelection }>;

@Injectable()
export class BrandingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stores: StoreContextResolver,
    private readonly scope: MerchantStoreScope,
  ) {}

  private readPlatform() {
    return this.prisma.platformBranding.findUnique({ where: { id: platformId }, select: platformSelection });
  }

  private present(platform: PlatformBranding | null, store?: { id: string; iconVersion: string }): BrandingConfig {
    return {
      name: platform?.name ?? null,
      logoUrl: platform?.logoVersion ? `/branding/assets/logo/${platform.logoVersion}` : null,
      iconUrl: store
        ? `/branding/stores/${encodeURIComponent(store.id)}/icon/${store.iconVersion}`
        : platform?.iconVersion ? `/branding/assets/icon/${platform.iconVersion}` : null,
      hasStoreIcon: !!store,
    };
  }

  async platform() {
    return this.present(await this.readPlatform());
  }

  async store(requestedStoreId?: string) {
    const storeId = this.stores.resolveRequestedStoreId(requestedStoreId);
    const [platform, store] = await Promise.all([
      this.readPlatform(),
      this.prisma.storeBranding.findUnique({ where: { storeId }, select: { iconVersion: true } }),
    ]);
    return this.present(platform, store ? { id: storeId, iconVersion: store.iconVersion } : undefined);
  }

  async updatePlatform(user: AuthenticatedUser, body: UpdatePlatformBrandingDto, logo?: BrandingImageFile, icon?: BrandingImageFile) {
    if ((logo && body.removeLogo) || (icon && body.removeIcon)) {
      throw new BadRequestException('上传和移除图片请分开操作。');
    }
    const [newLogo, newIcon] = await Promise.all([
      logo && normalizeBrandingImage(logo, 'logo'),
      icon && normalizeBrandingImage(icon, 'icon'),
    ]);
    const data: Prisma.PlatformBrandingUpdateInput = {};
    if (body.name !== undefined) data.name = body.name.trim() || null;
    if (newLogo || body.removeLogo) {
      data.logo = newLogo?.bytes ?? null;
      data.logoVersion = newLogo?.version ?? null;
    }
    if (newIcon || body.removeIcon) {
      data.icon = newIcon?.bytes ?? null;
      data.iconVersion = newIcon?.version ?? null;
    }
    const fields = Object.keys(data);
    if (!fields.length) return this.platform();
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.platformBranding.update({ where: { id: platformId }, data, select: platformSelection });
      await tx.authAuditLog.create({ data: {
        event: 'PLATFORM_BRANDING_UPDATED',
        userId: user.userId,
        sessionId: user.sessionId,
        metadata: { fields: fields.filter((field) => !field.endsWith('Version')) },
      } });
      return saved;
    });
    return this.present(row);
  }

  async setStoreIcon(user: AuthenticatedUser, storeId: string, file: BrandingImageFile | null) {
    this.scope.forRequest(user, storeId);
    const image = file && await normalizeBrandingImage(file, 'icon');
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM stores WHERE id = ${storeId} FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('未找到门店。');
      if (image) {
        const data = { icon: image.bytes, iconVersion: image.version };
        await tx.storeBranding.upsert({ where: { storeId }, create: { storeId, ...data }, update: data });
      } else {
        await tx.storeBranding.deleteMany({ where: { storeId } });
      }
      await tx.authAuditLog.create({ data: {
        event: image ? 'STORE_BRANDING_ICON_UPDATED' : 'STORE_BRANDING_ICON_REMOVED',
        userId: user.userId,
        sessionId: user.sessionId,
        metadata: { storeId },
      } });
    });
    return this.store(storeId);
  }

  async asset(kind: BrandingImageKind, version: string, storeId?: string) {
    if (!/^[a-f0-9]{64}$/.test(version)) throw new NotFoundException();
    if (storeId !== undefined) {
      const authorizedId = this.stores.resolveRequestedStoreId(storeId);
      const row = await this.prisma.storeBranding.findUnique({
        where: { storeId: authorizedId, iconVersion: version }, select: { icon: true },
      });
      return row?.icon;
    }
    if (kind === 'icon') {
      const row = await this.prisma.platformBranding.findUnique({
        where: { id: platformId, iconVersion: version }, select: { icon: true },
      });
      return row?.icon;
    }
    const row = await this.prisma.platformBranding.findUnique({
      where: { id: platformId, logoVersion: version }, select: { logo: true },
    });
    return row?.logo;
  }
}
