import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, helpArticles, helpCollections, workspaces } from '@engage/db';

export const dynamic = 'force-dynamic';

/** Public Help Center. Article bodies render as plain text (no HTML injection). */
export default async function HelpCenter({ params, searchParams }: { params: Promise<{ workspaceSlug: string }>; searchParams: Promise<{ a?: string }> }) {
  const { workspaceSlug } = await params;
  const { a } = await searchParams;
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.slug, workspaceSlug));
  if (!ws) notFound();
  const articles = await db.select().from(helpArticles).where(and(eq(helpArticles.workspaceId, ws.id), eq(helpArticles.published, true)));
  const collections = await db.select().from(helpCollections).where(eq(helpCollections.workspaceId, ws.id));
  const open = a ? articles.find((x) => x.slug === a) : undefined;

  return (
    <main className="mx-auto max-w-3xl p-6">
      <header className="mb-6"><Link href={`/help/${ws.slug}`} className="text-2xl font-bold">{ws.name} Help Center</Link></header>
      {open ? (
        <article>
          <h1 className="mb-3 text-xl font-semibold">{open.title}</h1>
          <div className="whitespace-pre-wrap leading-relaxed text-slate-800">{open.body}</div>
          <Link href={`/help/${ws.slug}`} className="mt-6 inline-block text-indigo-600">← All articles</Link>
        </article>
      ) : articles.length === 0 ? <p className="text-slate-500">No articles published yet.</p> : (
        <div className="space-y-6">
          {[...collections, { id: null, title: 'General' } as { id: string | null; title: string }].map((c) => {
            const list = articles.filter((x) => (x.collectionId ?? null) === c.id);
            return list.length ? (
              <section key={c.id ?? 'general'}><h2 className="mb-2 font-semibold">{c.title}</h2>
                <ul className="space-y-1">{list.map((x) => <li key={x.id}><Link className="text-indigo-600 hover:underline" href={`/help/${ws.slug}?a=${x.slug}`}>{x.title}</Link></li>)}</ul></section>
            ) : null;
          })}
        </div>
      )}
    </main>
  );
}
