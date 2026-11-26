import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { type ExecutionContext, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { MonitoringSnapshot } from '@lingdian/contracts';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { MetricsService } from './metrics.service';
import { MonitoringController } from './monitoring.controller';

test('monitoring delivers a live, bounded snapshot only to super administrators', async (t) => {
  const moduleRef = await Test.createTestingModule({
    controllers: [MonitoringController],
    providers: [MetricsService],
  }).overrideGuard(AccessTokenGuard).useValue({
    canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest();
      const role = request.headers.authorization;
      if (!role) throw new UnauthorizedException();
      request.user = { audience: role === 'MERCHANT' ? 'merchant-api' : 'admin-api', roles: [role] };
      return true;
    },
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new ResponseInterceptor());
  await app.listen(0, '127.0.0.1');
  t.after(async () => app.close());

  const { port } = app.getHttpServer().address() as { port: number };
  const url = `http://127.0.0.1:${port}/api/admin/monitoring`;
  const get = (query: string, role: string) => fetch(url + query, { headers: { authorization: role } });
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await get('', 'ADMIN')).status, 403);
  assert.equal((await get('', 'MERCHANT')).status, 403);
  assert.equal((await get('?minutes=120', 'SUPER_ADMIN')).status, 400);
  assert.equal((await get('?minutes=15&minutes=60', 'SUPER_ADMIN')).status, 400);

  moduleRef.get(MetricsService).observeHttpRequest({ method: 'GET', route: '/api/menu/current', statusCode: '200' }, 0.05);
  const response = await get('?minutes=60', 'SUPER_ADMIN');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { data } = await response.json() as { data: MonitoringSnapshot };
  assert.equal(data.minutes, 60);
  assert.equal(data.requests, 1);
  assert.equal(data.averageMs, 50);
  assert.ok(data.runtime.rssBytes > 0);
});
