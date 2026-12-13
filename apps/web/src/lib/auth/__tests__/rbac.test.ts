import { describe, it, expect } from 'vitest';
import { resolveEffectiveWorkspaceRole, canPerformAction, roleAtLeast } from '../rbac';
import { hashPassword, signSession, verifyPassword, verifySession } from '../token';

describe('RBAC inheritance and permissions', () => {
  it('grants org_owner and org_admin ws_admin on all org workspaces', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_admin', wsRole: null })).toBe('ws_admin');
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_owner', wsRole: 'ws_viewer' })).toBe('ws_admin');
  });
  it('denies org_member without explicit workspace_members row', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_member', wsRole: null })).toBeNull();
  });
  it('denies a user with no membership at all (cross-tenant IDOR)', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: null, wsRole: null })).toBeNull();
  });
  it('uses the explicit role for org_member', () => {
    expect(resolveEffectiveWorkspaceRole({ orgRole: 'org_member', wsRole: 'ws_agent' })).toBe('ws_agent');
  });
  it('restricts ws_viewer to read and approve_gmb only', () => {
    expect(canPerformAction('ws_viewer', 'read')).toBe(true);
    expect(canPerformAction('ws_viewer', 'approve_gmb')).toBe(true);
    expect(canPerformAction('ws_viewer', 'write_inbox')).toBe(false);
    expect(canPerformAction('ws_agent', 'manage_workspace')).toBe(false);
    expect(canPerformAction('nonsense', 'read')).toBe(false);
  });
  it('orders roles', () => {
    expect(roleAtLeast('ws_agent', 'ws_viewer')).toBe(true);
    expect(roleAtLeast('ws_viewer', 'ws_agent')).toBe(false);
  });
});

describe('session tokens and passwords', () => {
  const secret = 'test-secret-0123456789';
  it('round-trips, rejects tamper and expiry', () => {
    const t = signSession({ userId: 'u1', email: 'a@b.co' }, secret, 60, 0);
    expect(verifySession(t, secret, 1000)?.userId).toBe('u1');
    expect(verifySession(t, 'other-secret-0123456789', 1000)).toBeNull();
    expect(verifySession(t, secret, 61_000)).toBeNull();
    expect(verifySession(t.replace(/.$/, 'x'), secret, 1000)).toBeNull();
    expect(verifySession(undefined, secret)).toBeNull();
  });
  it('hashes and verifies passwords', async () => {
    const h = await hashPassword('hunter2hunter2');
    expect(await verifyPassword('hunter2hunter2', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
  });
});
