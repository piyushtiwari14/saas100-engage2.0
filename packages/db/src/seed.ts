/** Dev seed: demo agency, workspace, pipeline, SLA, macros and sample contacts. Safe to re-run. */
import { scrypt, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './client';
import {
  contacts, macros, organizationMembers, organizations, pipelineStages, pipelines, slaPolicies, subscriptions, users, workspaceMembers, workspaces,
} from './schema';

const EMAIL = 'demo@example.com';
const PASSWORD = 'demo-password-123'; // dev only

const hash = (pw: string) =>
  new Promise<string>((res, rej) => {
    const salt = randomBytes(16);
    scrypt(pw, salt, 64, (e, k) => (e ? rej(e) : res(`${salt.toString('hex')}:${k.toString('hex')}`)));
  });

const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, EMAIL));
if (existing) {
  console.log('Seed already applied.');
  process.exit(0);
}

const [user] = await db.insert(users).values({ email: EMAIL, name: 'Demo Owner', passwordHash: await hash(PASSWORD) }).returning();
const [org] = await db.insert(organizations).values({ name: 'Demo Agency' }).returning();
await db.insert(organizationMembers).values({ organizationId: org!.id, userId: user!.id, role: 'org_owner' });
await db.insert(subscriptions).values({ organizationId: org!.id });
const [ws] = await db.insert(workspaces).values({ organizationId: org!.id, name: 'Acme Plumbing', slug: 'acme-plumbing' }).returning();
await db.insert(workspaceMembers).values({ workspaceId: ws!.id, userId: user!.id, role: 'ws_admin' });

const [pipe] = await db.insert(pipelines).values({ workspaceId: ws!.id, name: 'Sales' }).returning();
await db.insert(pipelineStages).values(['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'].map((name, position) => ({ workspaceId: ws!.id, pipelineId: pipe!.id, name, position })));
await db.insert(slaPolicies).values({ workspaceId: ws!.id, name: 'Standard', firstResponseMinutes: 60, resolutionMinutes: 1440 });
await db.insert(macros).values([
  { workspaceId: ws!.id, name: 'Greeting', body: 'Hi! Thanks for reaching out. How can we help?' },
  { workspaceId: ws!.id, name: 'Closing', body: 'Glad we could help. Anything else?' },
]);
await db.insert(contacts).values([
  { workspaceId: ws!.id, name: 'Alex Rivera', email: 'alex@example.com', phone: '+15550100001' },
  { workspaceId: ws!.id, name: 'Sam Lee', email: 'sam@example.com', phone: '+15550100002' },
]);
console.log(`Seeded. Sign in as ${EMAIL} (password is in packages/db/src/seed.ts).`);
process.exit(0);
