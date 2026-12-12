import type { AuthRole, PlatformUserSummary } from '@lingdian/contracts';

const roleRank: Record<AuthRole, number> = { USER: 0, MERCHANT: 1, ADMIN: 2, SUPER_ADMIN: 3 };
const isAdmin = (role: AuthRole) => role === 'ADMIN' || role === 'SUPER_ADMIN';
export const hasAdminRole = (roles: AuthRole[]) => roles.some(isAdmin);
export const maxRank = (roles: AuthRole[]) => Math.max(-1, ...roles.map((role) => roleRank[role]));

export function editableRoles(rank: number, original?: AuthRole[]) {
  if (original && hasAdminRole(original)) return [];
  return (Object.keys(roleRank) as AuthRole[]).filter((role) => roleRank[role] < rank && (!original || !isAdmin(role)));
}

export function toggleRole(roles: AuthRole[], role: AuthRole): AuthRole[] {
  if (roles.includes(role)) return roles.filter((value) => value !== role);
  if (isAdmin(role)) return [role];
  return [...roles.filter((value) => !isAdmin(value)), role];
}

export function assignmentFields(record: Pick<PlatformUserSummary, 'roles' | 'storeIds'> | undefined, roles: AuthRole[], storeIds: string[]) {
  // Keep legacy combinations unchanged when editing the profile.
  if (record && hasAdminRole(record.roles)) return {};
  const selectedStores = roles.includes('MERCHANT') ? storeIds : [];
  const changed = (left: string[], right: string[]) => left.length !== right.length || left.some((item) => !right.includes(item));
  return {
    ...(!record || changed(roles, record.roles) ? { roles } : {}),
    ...(!record || changed(selectedStores, record.storeIds) ? { storeIds: selectedStores } : {}),
  };
}
