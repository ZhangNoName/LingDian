import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { type ExecutionContext, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { BrandingConfig } from '@lingdian/contracts';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { PrismaService } from '../../prisma/prisma.service';
import { MerchantStoreScope } from '../merchant/merchant-store-scope';
import { StoreContextResolver } from '../stores/store-context.resolver';
import { AdminBrandingController, BrandingController, MerchantBrandingController } from './branding.controller';
import { BrandingService } from './branding.service';

const sharp = require('sharp') as typeof import('sharp').default;
const defaultBranding: BrandingConfig = { name: null, logoUrl: null, iconUrl: null, hasStoreIcon: false };

test('branding uploads are scoped and public readers resolve the right image after updates and resets', async (t) => {
  type Image = { icon: Buffer; iconVersion: string };
  type Platform = { name: string | null; logo?: Buffer | null; logoVersion?: string | null; icon?: Buffer | null; iconVersion?: string | null };
  const platform: Platform = { name: null };
  const icons = new Map<string, Image>();
  const audit: string[] = [];
  const database = {
    platformBranding: {
      findUnique: ({ where }: { where: { logoVersion?: string; iconVersion?: string } }) =>
        (where.logoVersion && where.logoVersion !== platform.logoVersion)
        || (where.iconVersion && where.iconVersion !== platform.iconVersion) ? null : platform,
      update: ({ data }: { data: Platform }) => Object.assign(platform, data),
    },
    storeBranding: {
      findUnique: ({ where }: { where: { storeId: string; iconVersion?: string } }) => {
        const row = icons.get(where.storeId);
        return !where.iconVersion || where.iconVersion === row?.iconVersion ? row : null;
      },
      upsert: ({ create }: { create: Image & { storeId: string } }) => icons.set(create.storeId, create),
      deleteMany: ({ where }: { where: { storeId: string } }) => icons.delete(where.storeId),
    },
    authAuditLog: { create: ({ data }: { data: { event: string } }) => audit.push(data.event) },
    $queryRaw: (_query: TemplateStringsArray, id: string) => [{ id }],
    $transaction: (work: (client: unknown) => Promise<unknown>) => work(database),
  };
  const session = { userId: 'user', sessionId: 'session' };
  const users: Record<string, AuthenticatedUser> = {
    'Bearer super-admin': { ...session, audience: 'admin-api', roles: ['SUPER_ADMIN'] },
    'Bearer admin': { ...session, audience: 'admin-api', roles: ['ADMIN'] },
    'Bearer merchant': { ...session, audience: 'merchant-api', roles: ['MERCHANT'], merchantStoreIds: ['store-b'] },
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [BrandingController, AdminBrandingController, MerchantBrandingController],
    providers: [
      BrandingService,
      MerchantStoreScope,
      { provide: PrismaService, useValue: database },
      { provide: StoreContextResolver, useValue: {
        resolveRequestedStoreId: (id?: string) => id ?? 'store-a',
        resolveStoreIds: (ids: string[]) => ids,
      } },
    ],
  }).overrideGuard(AccessTokenGuard).useValue({
    canActivate: (context: ExecutionContext) => {
      const request = context.switchToHttp().getRequest<{ headers: { authorization?: string }; user?: AuthenticatedUser }>();
      const user = users[request.headers.authorization ?? ''];
      if (!user) throw new UnauthorizedException();
      request.user = user;
      return true;
    },
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new ResponseInterceptor());
  await app.listen(0, '127.0.0.1');
  t.after(async () => app.close());

  const { port } = app.getHttpServer().address() as { port: number };
  const base = `http://127.0.0.1:${port}/api`;
  const png = await sharp({ create: { width: 200, height: 100, channels: 4, background: 'red' } }).png().toBuffer();
  const upload = () => new Blob([new Uint8Array(png)], { type: 'image/png' });
  const read = async (response: Response) => {
    assert.equal(response.status, 200);
    return (await response.json() as { data: BrandingConfig }).data;
  };

  assert.deepEqual(await read(await fetch(base + '/branding')), defaultBranding);
  const update = new FormData();
  update.set('name', '  测试品牌  ');
  update.set('logo', upload());
  update.set('icon', upload());
  const patch = (role: string, body = update) => fetch(base + '/admin/branding', {
    method: 'PATCH', headers: { Authorization: `Bearer ${role}` }, body,
  });
  assert.equal((await patch('merchant')).status, 403);
  assert.equal((await patch('admin')).status, 403);
  const invalid = new FormData();
  invalid.set('name', '不应保存');
  invalid.set('icon', new Blob(['invalid image'], { type: 'image/png' }));
  assert.equal((await patch('super-admin', invalid)).status, 400);
  assert.deepEqual(await read(await fetch(base + '/branding')), defaultBranding);

  const saved = await read(await patch('super-admin'));
  assert.equal(saved.name, '测试品牌');
  assert.ok(saved.logoUrl && saved.iconUrl);
  const logo = await fetch(base + saved.logoUrl);
  assert.equal(logo.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await logo.arrayBuffer())).metadata()).width, 200);
  const icon = await fetch(base + saved.iconUrl);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  assert.match(icon.headers.get('cache-control') ?? '', /immutable/);
  assert.equal((await sharp(Buffer.from(await icon.arrayBuffer())).metadata()).width, 128);
  assert.deepEqual(await read(await fetch(base + '/branding/store')), saved);

  const storeUpload = new FormData();
  storeUpload.set('icon', upload());
  const storeIconPath = (id: string) => base + `/merchant/stores/${id}/branding/icon`;
  const merchantHeaders = { Authorization: 'Bearer merchant' };
  assert.equal((await fetch(storeIconPath('store-a'), { method: 'PUT', headers: merchantHeaders, body: storeUpload })).status, 403);
  const custom = await read(await fetch(storeIconPath('store-b'), { method: 'PUT', headers: merchantHeaders, body: storeUpload }));
  assert.equal(custom.hasStoreIcon, true);
  assert.notEqual(custom.iconUrl, saved.iconUrl);
  assert.equal(custom.logoUrl, saved.logoUrl);
  assert.deepEqual(await read(await fetch(base + '/branding/store?storeId=store-b')), custom);
  assert.deepEqual(await read(await fetch(base + '/branding/store?storeId=store-a')), saved);
  assert.deepEqual(await read(await fetch(storeIconPath('store-b'), { method: 'DELETE', headers: merchantHeaders })), saved);
  assert.equal((await fetch(base + custom.iconUrl)).status, 404);

  const reset = new FormData();
  reset.set('name', '');
  reset.set('removeLogo', 'true');
  reset.set('removeIcon', 'true');
  assert.deepEqual(await read(await patch('super-admin', reset)), defaultBranding);
  assert.deepEqual(audit, ['PLATFORM_BRANDING_UPDATED', 'STORE_BRANDING_ICON_UPDATED', 'STORE_BRANDING_ICON_REMOVED', 'PLATFORM_BRANDING_UPDATED']);
});
