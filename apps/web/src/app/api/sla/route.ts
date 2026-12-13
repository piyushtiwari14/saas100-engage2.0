import { eq } from 'drizzle-orm';
import { db, slaPolicies } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  return json({ policies: await db.select().from(slaPolicies).where(eq(slaPolicies.workspaceId, workspaceId)) });
});
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { name, firstResponseMinutes, resolutionMinutes } = await body<any>(req);
  if (!name || !(firstResponseMinutes > 0) || !(resolutionMinutes > 0)) throw new HttpError(400, 'name, firstResponseMinutes, resolutionMinutes required');
  const [p] = await db.insert(slaPolicies).values({ workspaceId, name, firstResponseMinutes, resolutionMinutes }).returning();
  return json({ policy: p }, 201);
});
