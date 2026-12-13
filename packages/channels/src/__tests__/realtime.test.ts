import { describe, it, expect } from 'vitest';
import { getWorkspaceChannel } from '../realtime';
import { buildMediaObjectKey } from '../storage';

describe('realtime and storage isolation', () => {
  it('scopes Redis channel and S3 object key by workspaceId', () => {
    expect(getWorkspaceChannel('ws_123')).toBe('ws:ws_123:events');
    expect(buildMediaObjectKey('ws_123', 'asset_1', 'logo.png')).toMatch(/^workspaces\/ws_123\/asset_1\/logo\.png$/);
  });
  it('neutralizes path traversal in filenames', () => {
    expect(buildMediaObjectKey('ws_1', 'a', '../../etc/passwd')).toBe('workspaces/ws_1/a/passwd');
    expect(buildMediaObjectKey('ws_1', 'a', 'my file (1).png')).toBe('workspaces/ws_1/a/my_file_1_.png');
  });
});
