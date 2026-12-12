import { ConflictException } from '@nestjs/common';
import type { AuthRole } from '@lingdian/contracts';
import { ADMIN_CONTACT_PREFIX, adminContactIdentity, adminContactNumber, type AuthIdentity, type Prisma } from '@lingdian/db';

type Contact = Pick<AuthIdentity, 'provider' | 'subject' | 'phoneE164'>;
const scopedPhone = { provider: 'PHONE', subject: { startsWith: ADMIN_CONTACT_PREFIX } } as const;

export function isAdministrator(role: AuthRole) {
  return role === 'ADMIN' || role === 'SUPER_ADMIN';
}

export function contactNumber(identities: Contact[], administrator: boolean): string | null {
  if (administrator) {
    const scoped = identities.find(identity => identity.provider === 'PHONE' && adminContactNumber(identity.subject));
    if (scoped) return adminContactNumber(scoped.subject);
  }
  return identities.find(identity => identity.provider === 'PHONE' && identity.phoneE164)?.phoneE164 ?? null;
}

export function phoneFilters(keyword: string): Prisma.UserWhereInput[] {
  if (!/^\+?\d+$/.test(keyword)) return [];
  return [
    { identities: { some: { provider: 'PHONE', phoneE164: { contains: keyword } }, none: scopedPhone } },
    { identities: { some: { provider: 'PHONE', subject: { startsWith: ADMIN_CONTACT_PREFIX, contains: keyword } } } },
  ];
}

export async function newAdminContact(tx: Prisma.TransactionClient, phone: string, userId?: string) {
  const contact = adminContactIdentity(phone);
  // Legacy administrators may still use an unscoped PHONE. A customer's match is unrelated.
  const taken = await tx.authIdentity.findFirst({
    where: {
      provider: 'PHONE', ...(userId ? { userId: { not: userId } } : {}),
      OR: [
        { subject: contact.subject },
        { phoneE164: phone, user: {
          roles: { some: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } } },
          identities: { none: scopedPhone },
        } },
      ],
    },
    select: { id: true },
  });
  if (taken) throw new ConflictException('该手机号已被其他平台管理员使用。');
  return contact;
}

export async function updateContact(tx: Prisma.TransactionClient, userId: string, roles: AuthRole[],
  identities: Array<Contact & { id: string }>, phone: string) {
  const plain = identities.find(identity => identity.provider === 'PHONE' && identity.phoneE164);
  if (!roles.some(isAdministrator)) {
    if (plain) await tx.authIdentity.update({ where: { id: plain.id }, data: { subject: phone, phoneE164: phone } });
    return;
  }
  const data = await newAdminContact(tx, phone, userId);
  const scoped = identities.find(identity => identity.provider === 'PHONE' && adminContactNumber(identity.subject));
  // Preserve a legacy customer's or merchant's sign-in and verified SMS destination.
  const shared = roles.some(role => !isAdministrator(role))
    || identities.some(identity => identity.provider === 'WECHAT' || identity.provider === 'QQ');
  const target = scoped ?? (shared ? undefined : plain);
  if (target) await tx.authIdentity.update({ where: { id: target.id }, data });
  else await tx.authIdentity.create({ data: { userId, ...data } });
}
