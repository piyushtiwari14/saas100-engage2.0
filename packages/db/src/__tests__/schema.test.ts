import { describe, it, expect, vi, afterEach } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from '../schema';
import {
  organizations,
  workspaces,
  contacts,
  contactIdentities,
  conversations,
  aiWorkflowRuns,
  usageEvents,
  knowledgeChunks,
} from '../schema';
import { db, withWorkspaceScope } from '../index';

describe('schema definitions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes core multi-tenant tables with workspaceId', () => {
    expect(contacts.workspaceId).toBeDefined();
    expect(conversations.workspaceId).toBeDefined();
    expect(aiWorkflowRuns.workspaceId).toBeDefined();
    expect(usageEvents.fundingSource).toBeDefined();
    expect(organizations.id).toBeDefined();
    expect(workspaces.organizationId).toBeDefined();
  });

  it('exports all 40 unified domain tables', () => {
    const expectedTables = [
      'organizations',
      'workspaces',
      'users',
      'organizationMembers',
      'workspaceMembers',
      'mediaAssets',
      'subscriptions',
      'usageEvents',
      'workspaceSecrets',
      'contacts',
      'contactIdentities',
      'tags',
      'contactTags',
      'pipelines',
      'pipelineStages',
      'deals',
      'slaPolicies',
      'conversations',
      'messages',
      'macros',
      'csatRatings',
      'helpCollections',
      'helpArticles',
      'whatsappTemplates',
      'broadcasts',
      'broadcastRecipients',
      'gmbLocations',
      'gmbReviews',
      'gmbPosts',
      'gmbApprovalRules',
      'gmbApprovalRequests',
      'gmbRankSnapshots',
      'aiAgents',
      'aiWorkflows',
      'aiWorkflowRuns',
      'aiWorkflowSteps',
      'knowledgeBases',
      'knowledgeDocuments',
      'knowledgeChunks',
      'mcpTools',
    ] as const;

    for (const tableName of expectedTables) {
      expect(schema[tableName], `Missing schema table: ${tableName}`).toBeDefined();
    }
  });

  it('enforces unique constraint on contactIdentities (workspaceId, channel, externalId)', () => {
    const config = getTableConfig(contactIdentities);
    const hasUnique = config.uniqueConstraints.some((uq) => {
      const cols = uq.columns.map((c) => c.name);
      return (
        cols.length === 3 &&
        cols.includes('workspace_id') &&
        cols.includes('channel') &&
        cols.includes('external_id')
      );
    });
    expect(hasUnique).toBe(true);
  });

  it('configures 1536-dim pgvector embedding on knowledgeChunks', () => {
    const config = getTableConfig(knowledgeChunks);
    const embeddingCol = config.columns.find((c) => c.name === 'embedding');
    expect(embeddingCol).toBeDefined();
    expect(embeddingCol?.getSQLType()).toBe('vector(1536)');
  });

  it('rejects empty or whitespace workspaceId in withWorkspaceScope', async () => {
    const txSpy = vi.spyOn(db, 'transaction');
    await expect(withWorkspaceScope('', async () => 'ok')).rejects.toThrow(
      /workspaceId is required/
    );
    await expect(withWorkspaceScope('   ', async () => 'ok')).rejects.toThrow(
      /workspaceId is required/
    );
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('sets local app.workspace_id inside transaction in withWorkspaceScope', async () => {
    const executeMock = vi.fn().mockResolvedValue([]);
    const fakeTx = { execute: executeMock } as unknown as Parameters<
      Parameters<typeof db.transaction>[0]
    >[0];

    const txSpy = vi
      .spyOn(db, 'transaction')
      .mockImplementation(async (callback) => callback(fakeTx));

    const result = await withWorkspaceScope('ws_123', async (tx) => {
      expect(tx).toBe(fakeTx);
      return { scoped: true };
    });

    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(executeMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ scoped: true });
  });
});
