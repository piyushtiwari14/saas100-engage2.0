import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid, vector } from 'drizzle-orm/pg-core';
import { pk, createdAt, updatedAt } from './_shared';
import { workspaces } from './tenancy';

const ws = () => uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' });

export const runStatus = pgEnum('workflow_run_status', ['running', 'waiting', 'completed', 'failed', 'cancelled']);

export const aiAgents = pgTable('ai_agents', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  systemPrompt: text('system_prompt').notNull().default(''),
  model: text('model').notNull(),
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const aiWorkflows = pgTable('ai_workflows', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  graph: jsonb('graph').$type<{ nodes: unknown[]; edges: unknown[] }>().notNull().default({ nodes: [], edges: [] }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const aiWorkflowRuns = pgTable(
  'ai_workflow_runs',
  {
    id: pk(),
    workspaceId: ws(),
    workflowId: uuid('workflow_id').notNull().references(() => aiWorkflows.id, { onDelete: 'cascade' }),
    status: runStatus('status').notNull().default('running'),
    waitingNodeId: text('waiting_node_id'),
    state: jsonb('state').$type<Record<string, unknown>>().notNull().default({}),
    resumeAt: timestamp('resume_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('ai_runs_ws_status_idx').on(t.workspaceId, t.status)],
);

export const aiWorkflowSteps = pgTable(
  'ai_workflow_steps',
  {
    id: pk(),
    workspaceId: ws(),
    runId: uuid('run_id').notNull().references(() => aiWorkflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    status: text('status').notNull(),
    input: jsonb('input'),
    output: jsonb('output'),
    createdAt: createdAt(),
  },
  (t) => [index('ai_steps_run_idx').on(t.runId)],
);

export const knowledgeBases = pgTable('knowledge_bases', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  // Fixed at creation: vectors from different providers must not be mixed in one base.
  embeddingProvider: text('embedding_provider').notNull().default('openai'), // openai | gemini
  createdAt: createdAt(),
});

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: pk(),
  workspaceId: ws(),
  knowledgeBaseId: uuid('knowledge_base_id').notNull().references(() => knowledgeBases.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  mediaAssetId: uuid('media_asset_id'),
  createdAt: createdAt(),
});

export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: pk(),
    workspaceId: ws(),
    documentId: uuid('document_id').notNull().references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    content: text('content').notNull(),
    embedding: vector('embedding', { dimensions: 1536 }),
  },
  (t) => [
    index('knowledge_chunks_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('knowledge_chunks_ws_idx').on(t.workspaceId),
  ],
);

export const mcpTools = pgTable('mcp_tools', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  kind: text('kind').notNull(), // 'mcp' | 'webhook'
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});
