export type OrgRole = 'org_owner' | 'org_admin' | 'org_member';
export type WsRole = 'ws_admin' | 'ws_agent' | 'ws_viewer';
export type Action = 'read' | 'write_inbox' | 'manage_workspace' | 'approve_gmb';

const WS_RANK: Record<WsRole, number> = { ws_viewer: 1, ws_agent: 2, ws_admin: 3 };

/** org_owner/org_admin inherit ws_admin everywhere in their org; org_member needs an explicit workspace role. */
export function resolveEffectiveWorkspaceRole(input: { orgRole: OrgRole | null; wsRole: WsRole | null }): WsRole | null {
  if (input.orgRole === 'org_owner' || input.orgRole === 'org_admin') return 'ws_admin';
  return input.wsRole;
}

export const roleAtLeast = (role: WsRole, min: WsRole) => WS_RANK[role] >= WS_RANK[min];

export function canPerformAction(role: string, action: Action): boolean {
  switch (role) {
    case 'ws_admin': return true;
    case 'ws_agent': return action !== 'manage_workspace';
    case 'ws_viewer': return action === 'read' || action === 'approve_gmb';
    default: return false;
  }
}
