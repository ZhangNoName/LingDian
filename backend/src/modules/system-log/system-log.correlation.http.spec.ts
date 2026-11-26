import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Controller, Get, ServiceUnavailableException, ValidationPipe, type ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { corsOptions } from '../../common/auth/http-security';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { createHttpObservabilityMiddleware } from '../../common/observability/http-observability.middleware';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import { SystemLogAdminController, SystemLogClientController } from './system-log.controller';
import { SystemLogService } from './system-log.service';

@Controller('test')
class FailureController {
  @Get('failure')
  get() {
    throw new ServiceUnavailableException('Example failure');
  }
}

test('finds backend and browser errors by the ID echoed on the failed HTTP request', async (t) => {
  const rows: Record<string, unknown>[] = [];
  const matching = ({ where }: { where: Record<string, unknown> }) =>
    rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
  const moduleRef = await Test.createTestingModule({
    controllers: [FailureController, SystemLogClientController, SystemLogAdminController],
    providers: [
      MetricsService,
      SystemLogService,
      { provide: PrismaService, useValue: { systemLog: {
        create: ({ data }: { data: Record<string, unknown> }) => rows.push({ ...data, createdAt: new Date() }),
        deleteMany: async () => undefined,
        count: (input: { where: Record<string, unknown> }) => matching(input).length,
        findMany: matching,
      } } },
    ],
  }).overrideGuard(AccessTokenGuard).useValue({
    canActivate: (context: ExecutionContext) => {
      const request = context.switchToHttp().getRequest();
      request.user = { audience: 'admin-api', roles: ['SUPER_ADMIN'], userId: 'test-admin' };
      return true;
    },
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.use(createHttpObservabilityMiddleware(moduleRef.get(MetricsService), () => undefined));
  app.enableCors(corsOptions({ CORS_ALLOWED_ORIGINS: 'https://admin.example.test' }));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter(moduleRef.get(SystemLogService)));
  await app.listen(0, '127.0.0.1');
  t.after(async () => app.close());

  const { port } = app.getHttpServer().address() as { port: number };
  const base = `http://127.0.0.1:${port}/api`;
  const failed = await fetch(base + '/test/failure', { headers: { Origin: 'https://admin.example.test' } });
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('access-control-expose-headers'), 'X-Request-Id');
  const requestId = failed.headers.get('x-request-id');
  assert.ok(requestId);

  const send = (id: string) => fetch(base + '/system-logs/client-events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'ADMIN_WEB', level: 'ERROR', event: 'HTTP_5XX', message: 'HTTP 503', requestId: id }),
  });
  assert.equal((await send('invalid request ID')).status, 400);
  assert.equal((await send(requestId)).status, 202);
  const response = await fetch(base + '/admin/system-logs?requestId=' + encodeURIComponent(requestId));
  assert.equal(response.status, 200);
  const { data } = await response.json() as { data: { items: { source: string; requestId: string }[]; total: number } };
  assert.equal(data.total, 2);
  assert.deepEqual(data.items.map(({ source }) => source), ['SERVER', 'ADMIN_WEB']);
  assert.ok(data.items.every((row) => row.requestId === requestId));
});
