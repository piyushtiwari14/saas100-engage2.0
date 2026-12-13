import { and, asc, eq } from 'drizzle-orm';
import { contacts, db, deals, pipelines, pipelineStages } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

const DEFAULT_STAGES = ['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'];

async function ensurePipeline(workspaceId: string) {
  const [p] = await db.select().from(pipelines).where(eq(pipelines.workspaceId, workspaceId)).orderBy(asc(pipelines.createdAt)).limit(1);
  if (p) return p;
  return db.transaction(async (tx) => {
    const [np] = await tx.insert(pipelines).values({ workspaceId, name: 'Sales' }).returning();
    await tx.insert(pipelineStages).values(DEFAULT_STAGES.map((name, position) => ({ workspaceId, pipelineId: np!.id, name, position })));
    return np!;
  });
}

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const pipeline = await ensurePipeline(workspaceId);
  const stages = await db.select().from(pipelineStages).where(and(eq(pipelineStages.workspaceId, workspaceId), eq(pipelineStages.pipelineId, pipeline.id))).orderBy(asc(pipelineStages.position));
  const rows = await db.select({ deal: deals, contactName: contacts.name }).from(deals)
    .innerJoin(contacts, eq(contacts.id, deals.contactId))
    .where(and(eq(deals.workspaceId, workspaceId), eq(deals.pipelineId, pipeline.id)));
  return json({ pipeline, stages, deals: rows.map((r) => ({ ...r.deal, contactName: r.contactName })) });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { title, contactId, stageId, value, conversationId } = await body<any>(req);
  if (!title || !contactId) throw new HttpError(400, 'title and contactId required');
  const pipeline = await ensurePipeline(workspaceId);
  const [contact] = await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.workspaceId, workspaceId)));
  if (!contact) throw new HttpError(404, 'Contact not found');
  let stage = stageId;
  if (stage) {
    const [s] = await db.select({ id: pipelineStages.id }).from(pipelineStages).where(and(eq(pipelineStages.id, stage), eq(pipelineStages.workspaceId, workspaceId)));
    if (!s) throw new HttpError(404, 'Stage not found');
  } else {
    const [first] = await db.select({ id: pipelineStages.id }).from(pipelineStages).where(eq(pipelineStages.pipelineId, pipeline.id)).orderBy(asc(pipelineStages.position)).limit(1);
    stage = first!.id;
  }
  const [d] = await db.insert(deals).values({ workspaceId, title, contactId, pipelineId: pipeline.id, stageId: stage, value: value != null ? String(value) : null, conversationId: conversationId ?? null }).returning();
  return json({ deal: d }, 201);
});

/** PATCH {id, stageId}: move a card between Kanban columns. */
export const PATCH = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { id, stageId } = await body<{ id?: string; stageId?: string }>(req);
  if (!id || !stageId) throw new HttpError(400, 'id and stageId required');
  const [s] = await db.select().from(pipelineStages).where(and(eq(pipelineStages.id, stageId), eq(pipelineStages.workspaceId, workspaceId)));
  if (!s) throw new HttpError(404, 'Stage not found');
  const closed = ['won', 'lost'].includes(s.name.toLowerCase()) ? new Date() : null;
  const res = await db.update(deals).set({ stageId, closedAt: closed }).where(and(eq(deals.id, id), eq(deals.workspaceId, workspaceId), eq(deals.pipelineId, s.pipelineId))).returning({ id: deals.id });
  if (!res.length) throw new HttpError(404, 'Deal not found');
  return json({ ok: true });
});
