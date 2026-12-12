// A platform contact is unique within the admin console. Only a plain E.164
// subject may identify a phone/WeChat sign-in or a verified SMS destination.
export const ADMIN_CONTACT_PREFIX = 'admin:';

export function adminContactIdentity(phone: string) {
  if (!/^\+861[3-9]\d{9}$/.test(phone)) throw new Error('Expected a normalized administrator phone.');
  return {
    provider: 'PHONE' as const,
    subject: ADMIN_CONTACT_PREFIX + phone,
    phoneE164: null,
    verifiedAt: null,
  };
}

export function adminContactNumber(subject?: string | null): string | null {
  if (!subject?.startsWith(ADMIN_CONTACT_PREFIX)) return null;
  const phone = subject.slice(ADMIN_CONTACT_PREFIX.length);
  return /^\+861[3-9]\d{9}$/.test(phone) ? phone : null;
}
