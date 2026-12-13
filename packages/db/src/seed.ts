/** Dev seed: demo agency, workspace, pipeline, SLA, macros and sample contacts. Safe to re-run. */
import { scrypt, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './client';
import {
  aiAgents, aiWorkflows, contactIdentities, contacts, conversations, csatRatings, deals, gmbLocations, gmbReviews, helpArticles, helpCollections, macros, messages, organizationMembers, organizations, pipelineStages, pipelines, slaPolicies, subscriptions, users, workspaceMembers, workspaces,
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
const W = ws!.id;
const people = [
  { name: "Alex Rivera", email: "alex@example.com", phone: "+15550100001", channel: "whatsapp" as const },
  { name: "Sam Lee", email: "sam@example.com", phone: "+15550100002", channel: "email" as const },
  { name: "Priya Shah", email: "priya@example.com", phone: "+15550100003", channel: "livechat" as const },
  { name: "Jordan Kim", email: "jordan@example.com", phone: "+15550100004", channel: "whatsapp" as const },
];
const cs = await db.insert(contacts).values(people.map(({ name, email, phone }) => ({ workspaceId: W, name, email, phone }))).returning();
await db.insert(contactIdentities).values(cs.map((c, i) => ({ workspaceId: W, contactId: c.id, channel: people[i]!.channel, externalId: people[i]!.channel === "email" ? people[i]!.email : people[i]!.phone })));

const ago = (min: number) => new Date(Date.now() - min * 60_000);
const threads = [
  { i: 0, status: "open" as const, subject: null, msgs: [["in", "Hi, do you do emergency repairs on weekends?", 95], ["out", "Hello Alex! Yes, we do. What is the address?", 90], ["in", "14 Park Lane. A pipe burst in the kitchen.", 85]] },
  { i: 1, status: "pending" as const, subject: "Quote for bathroom renovation", msgs: [["in", "Could you send a quote for a full bathroom renovation?", 600], ["out", "Sure Sam, can you share the room size and photos?", 540]] },
  { i: 2, status: "open" as const, subject: null, msgs: [["in", "What are your opening hours?", 30]] },
  { i: 3, status: "resolved" as const, subject: null, msgs: [["in", "Thanks for fixing the boiler so fast!", 3000], ["out", "Glad we could help, Jordan!", 2990]] },
];
const convs = [];
for (const t of threads) {
  const [c] = await db.insert(conversations).values({ workspaceId: W, contactId: cs[t.i]!.id, channel: people[t.i]!.channel, status: t.status, subject: t.subject, lastMessageAt: ago(t.msgs.at(-1)![2] as number) }).returning();
  convs.push(c!);
  await db.insert(messages).values(t.msgs.map(([d, body, m]) => ({ workspaceId: W, conversationId: c!.id, direction: d === "in" ? ("inbound" as const) : ("outbound" as const), senderType: d === "in" ? ("contact" as const) : ("agent" as const), senderId: d === "in" ? null : user!.id, body: body as string, createdAt: ago(m as number) })));
}
await db.insert(csatRatings).values({ workspaceId: W, conversationId: convs[3]!.id, score: 5, comment: "Fast and friendly." });

const stages = await db.select().from(pipelineStages).where(eq(pipelineStages.pipelineId, pipe!.id));
const stage = (n: string) => stages.find((x) => x.name === n)!.id;
await db.insert(deals).values([
  { workspaceId: W, contactId: cs[0]!.id, pipelineId: pipe!.id, stageId: stage("Qualified"), title: "Emergency pipe repair", value: "450.00" },
  { workspaceId: W, contactId: cs[1]!.id, pipelineId: pipe!.id, stageId: stage("Proposal"), title: "Bathroom renovation", value: "8200.00" },
  { workspaceId: W, contactId: cs[3]!.id, pipelineId: pipe!.id, stageId: stage("Won"), title: "Boiler service plan", value: "320.00" },
]);

const [loc] = await db.insert(gmbLocations).values({ workspaceId: W, googleLocationId: "demo-location-1", name: "Acme Plumbing - Downtown", trackedKeywords: ["plumber near me", "emergency plumber"] }).returning();
await db.insert(gmbReviews).values([
  { workspaceId: W, locationId: loc!.id, googleReviewId: "demo-r1", reviewerName: "Maria G.", rating: 5, comment: "Arrived within the hour and fixed everything. Highly recommend!", replyStatus: "published", replyText: "Thank you Maria!" },
  { workspaceId: W, locationId: loc!.id, googleReviewId: "demo-r2", reviewerName: "Tom B.", rating: 2, comment: "Waited two days for a callback.", replyStatus: "none" },
  { workspaceId: W, locationId: loc!.id, googleReviewId: "demo-r3", reviewerName: "Lena S.", rating: 4, comment: "Good work, a bit pricey.", replyStatus: "pending_approval", replyText: "Thanks Lena, we appreciate the feedback." },
]);

const [col] = await db.insert(helpCollections).values({ workspaceId: W, title: "Getting started", slug: "getting-started" }).returning();
await db.insert(helpArticles).values([
  { workspaceId: W, collectionId: col!.id, title: "Opening hours", slug: "opening-hours", body: "We are open Monday to Saturday, 8am to 6pm. Emergency callouts are available 24/7.", published: true },
  { workspaceId: W, collectionId: col!.id, title: "How to book a visit", slug: "book-a-visit", body: "Message us on WhatsApp or use the chat widget. We confirm a time slot within one hour.", published: true },
]);

await db.insert(aiAgents).values({ workspaceId: W, name: "Front desk assistant", systemPrompt: "You answer customer questions politely using the knowledge base.", model: "gpt-4o-mini" });
await db.insert(aiWorkflows).values({
  workspaceId: W,
  name: "Approve refund",
  graph: {
    nodes: [
      { id: "n1", type: "start", position: { x: 0, y: 0 }, data: {} },
      { id: "n2", type: "human_approval", position: { x: 220, y: 0 }, data: {} },
      { id: "n3", type: "set_variable", position: { x: 440, y: 0 }, data: { set: { approved: "yes" } } },
    ],
    edges: [{ id: "e1", source: "n1", target: "n2" }, { id: "e2", source: "n2", target: "n3" }],
  },
});
console.log(`Seeded. Sign in as ${EMAIL} (password is in packages/db/src/seed.ts).`);
process.exit(0);
