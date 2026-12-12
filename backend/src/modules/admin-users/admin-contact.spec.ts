import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { AuthRole } from '@lingdian/contracts';
import type { Prisma } from '@lingdian/db';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { AdminUsersService } from './admin-users.service';
import { contactNumber, phoneFilters } from './admin-contact';

const operator: AuthenticatedUser = { userId: 'owner', sessionId: 's', roles: ['SUPER_ADMIN'], audience: 'admin-api' };
const number = '+8613800000000';
const customerPhone = { id: 'customer-phone', provider: 'PHONE' as const, phoneE164: number, subject: number };
const scoped = { provider: 'PHONE' as const, phoneE164: null, subject: 'admin:' + number, verifiedAt: null };
const adminPhone = { id: 'platform-phone', ...scoped };
const input = { username: 'operator', phone: number.slice(3), storeIds: [], password: 'temporary-test-password' };

function fixture(roles: AuthRole[], identities: unknown[], taken = false) {
  const writes: unknown[] = [];
  const reads: Prisma.AuthIdentityWhereInput[] = [];
  const user = {
    id: 'target', status: 'ACTIVE', createdAt: new Date(), identities,
    roles: roles.map(role => ({ role, status: 'ACTIVE' })),
  };
  const tx = {
    $queryRaw: async () => [],
    user: {
      findUnique: async () => user,
      create: async ({ data }: { data: { identities: { create: unknown[] } } }) => {
        writes.push(data.identities.create[1]);
        return user;
      },
      update: async () => user,
    },
    authIdentity: {
      findFirst: async ({ where }: { where: Prisma.AuthIdentityWhereInput }) => {
        reads.push(where);
        return taken ? { id: 'other' } : null;
      },
      update: async (args: unknown) => writes.push(args),
      create: async (args: unknown) => writes.push(args),
    },
    authAuditLog: { create: async () => ({}) },
  };
  const prisma = { ...tx, $transaction: async (run: (client: typeof tx) => unknown) => run(tx) };
  const service = new AdminUsersService(prisma as never, { hash: async () => 'test-hash' } as never, {} as never);
  return { service, writes, reads };
}

test('creating an administrator with an existing customer number stores a separate non-login contact', async () => {
  const { service, writes, reads } = fixture([], [customerPhone]);
  await service.create(operator, { ...input, roles: ['ADMIN'] });
  assert.deepEqual(writes, [scoped]);
  assert.deepEqual(reads[0]?.OR, [
    { subject: scoped.subject },
    { phoneE164: number, user: {
      roles: { some: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } } },
      identities: { none: { provider: 'PHONE', subject: { startsWith: 'admin:' } } },
    } },
  ]);
  const duplicate = fixture([], [], true);
  await assert.rejects(duplicate.service.create(operator, { ...input, roles: ['ADMIN'] }), /已被其他平台管理员使用/);
  assert.deepEqual(duplicate.writes, []);
});

test('display and keyword searches support both platform contacts and normal phone identities', async () => {
  const different = { ...customerPhone, subject: '+8613800000001', phoneE164: '+8613800000001' };
  for (const role of ['ADMIN', 'SUPER_ADMIN'] as const) {
    const { service } = fixture([role], [different, adminPhone]);
    assert.equal((await service.get('target')).phone, number);
  }
  assert.equal(contactNumber([different, adminPhone], false), different.phoneE164);
  assert.equal(contactNumber([different], true), different.phoneE164);
  assert.equal(contactNumber([adminPhone], false), null);
  assert.deepEqual(phoneFilters('admin'), []);
  assert.deepEqual(phoneFilters('138').map(filter => filter.identities?.some), [
    { provider: 'PHONE', phoneE164: { contains: '138' } },
    { provider: 'PHONE', subject: { startsWith: 'admin:', contains: '138' } },
  ]);
});

test('editing a platform contact leaves verified customer destinations alone and handles legacy administrators', async () => {
  const phone = '+8613800000002';
  const data = { ...scoped, subject: 'admin:' + phone };
  const separate = fixture(['ADMIN'], [customerPhone, adminPhone]);
  await separate.service.update(operator, 'target', { phone });
  assert.deepEqual(separate.writes, [{ where: { id: adminPhone.id }, data }]);
  assert.deepEqual(separate.reads[0]?.userId, { not: 'target' });
  const shared = fixture(['ADMIN', 'USER'], [customerPhone]);
  await shared.service.update(operator, 'target', { phone });
  assert.deepEqual(shared.writes, [{ data: { userId: 'target', ...data } }]);
  const legacy = fixture(['ADMIN'], [customerPhone]);
  await legacy.service.update(operator, 'target', { phone });
  assert.deepEqual(legacy.writes, [{ where: { id: customerPhone.id }, data }]);
  const customer = fixture(['USER'], [customerPhone]);
  await customer.service.update(operator, 'target', { phone });
  assert.deepEqual(customer.writes, [{ where: { id: customerPhone.id }, data: { subject: phone, phoneE164: phone } }]);
});

test('an administrator cannot be combined with, converted from, or converted to a customer or merchant', async () => {
  for (const role of ['USER', 'MERCHANT'] as const) {
    const customer = fixture([role], [customerPhone]);
    const admin = fixture(['ADMIN'], [adminPhone]);
    await assert.rejects(customer.service.create(operator, { ...input, roles: ['ADMIN', role] }), /独立账号/);
    await assert.rejects(customer.service.update(operator, 'target', { roles: ['ADMIN'] }), /独立账号/);
    await assert.rejects(admin.service.update(operator, 'target', { roles: [role] }), /独立账号/);
    assert.deepEqual(customer.writes, []);
    assert.deepEqual(admin.writes, []);
  }
});
