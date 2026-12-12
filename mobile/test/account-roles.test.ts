import assert from 'node:assert/strict';
import test from 'node:test';
import { assignmentFields, editableRoles, maxRank, toggleRole } from '../src/account-roles';

const root = maxRank(['SUPER_ADMIN', 'ADMIN']);

test('new administrators are independent of customers, merchants and previously selected stores', () => {
  assert.deepEqual(editableRoles(root), ['USER', 'MERCHANT', 'ADMIN']);
  assert.deepEqual(editableRoles(maxRank(['ADMIN'])), ['USER', 'MERCHANT']);
  const roles = toggleRole(['USER', 'MERCHANT'], 'ADMIN');
  assert.deepEqual(roles, ['ADMIN']);
  assert.deepEqual(assignmentFields(undefined, roles, ['store']), { roles, storeIds: [] });
  assert.deepEqual(toggleRole(roles, 'USER'), ['USER']);
  assert.deepEqual(toggleRole(roles, 'MERCHANT'), ['MERCHANT']);
});

test('existing customer and merchant accounts can combine their roles without switching to the platform', () => {
  assert.deepEqual(editableRoles(root, ['USER']), ['USER', 'MERCHANT']);
  assert.deepEqual(editableRoles(root, ['MERCHANT']), ['USER', 'MERCHANT']);
  const roles = toggleRole(['USER'], 'MERCHANT');
  assert.deepEqual(roles, ['USER', 'MERCHANT']);
  assert.deepEqual(assignmentFields({ roles: ['USER'], storeIds: [] }, roles, ['store']), { roles, storeIds: ['store'] });
  assert.deepEqual(assignmentFields({ roles, storeIds: ['store'] }, toggleRole(roles, 'MERCHANT'), ['store']), { roles: ['USER'], storeIds: [] });
});

test('administrator profile edits preserve existing roles and any legacy store scope', () => {
  assert.deepEqual(editableRoles(root, ['ADMIN']), []);
  assert.deepEqual(editableRoles(root, ['ADMIN', 'USER', 'MERCHANT']), []);
  assert.deepEqual(assignmentFields({ roles: ['ADMIN'], storeIds: [] }, ['USER'], []), {});
  assert.deepEqual(assignmentFields({ roles: ['ADMIN', 'USER', 'MERCHANT'], storeIds: ['store'] }, ['ADMIN'], []), {});
});
