'use client';
import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from '@engage/ui';
import { api, useApi } from '@/lib/client';

export default function Gmb() {
  const ov = useApi<{ locations: any[]; reviews: any[]; posts: any[]; ranks: any[]; rules: any[]; comments: any[]; googleConnected: boolean }>('/api/gmb/overview');
  const ap = useApi<{ approvals: any[] }>('/api/gmb/approvals');
  const [msg, setMsg] = useState('');
  const [loc, setLoc] = useState({ name: '', resourceName: '', placeId: '', lat: '', lng: '', keywords: '' });
  const [post, setPost] = useState({ locationId: '', body: '', scheduledAt: '' });
  const [rule, setRule] = useState({ actionType: 'review_reply', maxStarRating: '3' });
  const [found, setFound] = useState<any[]>([]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg(ok); await Promise.all([ov.reload(), ap.reload()]); } catch (e) { setMsg((e as Error).message); } };
  const decide = (id: string, decision: 'approve' | 'reject') => run(() => api('/api/gmb/approvals', { method: 'POST', json: { id, decision } }), decision === 'approve' ? 'Approved and published' : 'Rejected');
  const latestRank = (locationId: string, keyword: string) => ov.data?.ranks.find((r) => r.locationId === locationId && r.keyword === keyword);

  return (
    <>
      <PageHeader title="Reputation & Google Business Profile" />
      {msg && <p role="status" className="mb-3 text-sm text-slate-600">{msg}</p>}
      <Card className="mb-4">
        <h2 className="mb-2 font-medium">Approval queue</h2>
        {ap.data?.approvals.length === 0 && <p className="text-sm text-slate-500">Nothing waiting for approval.</p>}
        {ap.data?.approvals.map((a) => (
          <div key={a.id} className="mb-2 flex items-start justify-between gap-3 rounded border border-slate-200 p-3 text-sm">
            <div>
              {a.review ? <><div className="font-medium">{'★'.repeat(a.review.rating)} {a.review.reviewerName}</div><div className="text-slate-600">{a.review.comment}</div><div className="mt-1 rounded bg-slate-50 p-2">Draft reply: {a.review.replyText}</div></>
                : <><div className="font-medium">Scheduled post</div><div className="whitespace-pre-wrap">{a.post?.body}</div></>}
            </div>
            <div className="flex gap-1"><Button onClick={() => decide(a.id, 'approve')}>Approve</Button><Button variant="secondary" onClick={() => decide(a.id, 'reject')}>Reject</Button></div>
          </div>
        ))}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><h2 className="mb-2 font-medium">Reviews</h2>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {ov.data?.reviews.map((r) => (
              <div key={r.id} className="rounded border border-slate-100 p-2 text-sm">
                <div className="flex justify-between"><span>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)} {r.reviewerName}</span><Badge tone={r.replyStatus === 'published' ? 'green' : r.replyStatus === 'pending_approval' ? 'amber' : 'slate'}>{r.replyStatus}</Badge></div>
                <div className="text-slate-600">{r.comment}</div>
                {ov.data?.comments.filter((c) => c.reviewId === r.id).map((c) => <div key={c.id} className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs">💬 {c.body}</div>)}
                <button className="mt-1 text-xs text-indigo-600" onClick={() => { const t = prompt('Internal comment'); if (t) void run(() => api('/api/gmb/comments', { method: 'POST', json: { reviewId: r.id, body: t } }), 'Comment added'); }}>Add comment</button>
              </div>
            ))}
            {ov.data?.reviews.length === 0 && <p className="text-sm text-slate-500">No reviews synced yet.</p>}
          </div>
        </Card>
        <Card><h2 className="mb-2 font-medium">Local rank tracking</h2>
          {ov.data?.locations.map((l) => (
            <div key={l.id} className="mb-2 text-sm"><div className="font-medium">{l.name}</div>
              {l.trackedKeywords.map((k: string) => <div key={k} className="flex justify-between"><span>{k}</span><span>{latestRank(l.id, k)?.rank ?? '—'}</span></div>)}
            </div>
          ))}
          {ov.data?.locations.length === 0 && <p className="text-sm text-slate-500">Add a location to start tracking.</p>}
        </Card>
        <Card className="space-y-2"><h2 className="font-medium">Google connection</h2>
          <a className="inline-block rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white" href="/api/gmb/connect">Connect Google Business Profile</a>
          <Button variant="secondary" onClick={() => run(async () => setFound((await api('/api/gmb/discover')).locations), 'Locations loaded')}>Import locations</Button>
          {found.map((l) => <div key={l.resourceName} className="flex items-center justify-between text-sm"><span>{l.title}</span><Button variant="ghost" onClick={() => run(() => api('/api/gmb/manage', { method: 'POST', json: { kind: 'location', name: l.title, resourceName: l.resourceName, placeId: l.placeId, lat: l.lat, lng: l.lng } }), 'Location added')}>Add</Button></div>)}
        </Card>
        <Card className="space-y-2"><h2 className="font-medium">Add location manually</h2>
          <Input placeholder="Name" value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} />
          <Input placeholder="accounts/123/locations/456" value={loc.resourceName} onChange={(e) => setLoc({ ...loc, resourceName: e.target.value })} />
          <Input placeholder="Google Place ID" value={loc.placeId} onChange={(e) => setLoc({ ...loc, placeId: e.target.value })} />
          <div className="flex gap-2"><Input placeholder="Lat" value={loc.lat} onChange={(e) => setLoc({ ...loc, lat: e.target.value })} /><Input placeholder="Lng" value={loc.lng} onChange={(e) => setLoc({ ...loc, lng: e.target.value })} /></div>
          <Input placeholder="Keywords, comma separated" value={loc.keywords} onChange={(e) => setLoc({ ...loc, keywords: e.target.value })} />
          <Button onClick={() => run(() => api('/api/gmb/manage', { method: 'POST', json: { kind: 'location', ...loc, lat: loc.lat ? Number(loc.lat) : null, lng: loc.lng ? Number(loc.lng) : null, trackedKeywords: loc.keywords.split(',').map((s) => s.trim()).filter(Boolean) } }), 'Location added')}>Add</Button>
        </Card>
        <Card className="space-y-2"><h2 className="font-medium">Schedule post</h2>
          <Select value={post.locationId} onChange={(e) => setPost({ ...post, locationId: e.target.value })} aria-label="Location"><option value="">Location…</option>{ov.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
          <Textarea rows={3} placeholder="Post text" value={post.body} onChange={(e) => setPost({ ...post, body: e.target.value })} />
          <Input type="datetime-local" value={post.scheduledAt} onChange={(e) => setPost({ ...post, scheduledAt: e.target.value })} aria-label="Publish at" />
          <Button onClick={() => run(() => api('/api/gmb/manage', { method: 'POST', json: { kind: 'post', ...post, scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString() : undefined } }), 'Post scheduled')}>Schedule</Button>
          <div className="text-xs text-slate-500">{ov.data?.posts.length ?? 0} posts · latest: {ov.data?.posts[0]?.status ?? '—'}</div>
        </Card>
        <Card className="space-y-2 md:col-span-2"><h2 className="font-medium">Human-in-the-loop rules</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Select className="w-40" value={rule.actionType} onChange={(e) => setRule({ ...rule, actionType: e.target.value })} aria-label="Action"><option value="review_reply">Review replies</option><option value="post">Posts</option></Select>
            {rule.actionType === 'review_reply' && <>at or below <Input className="w-20" type="number" min={1} max={5} value={rule.maxStarRating} onChange={(e) => setRule({ ...rule, maxStarRating: e.target.value })} aria-label="Max stars" /> stars</>}
            <span>need approval</span>
            <Button variant="secondary" onClick={() => run(() => api('/api/gmb/manage', { method: 'POST', json: { kind: 'rule', actionType: rule.actionType, maxStarRating: rule.actionType === 'post' ? undefined : Number(rule.maxStarRating) } }), 'Rule added')}>Add rule</Button>
          </div>
          <div className="flex flex-wrap gap-1">{ov.data?.rules.map((r) => <Badge key={r.id} tone="indigo">{r.kind}{r.maxAutoRating ? ` ≤${r.maxAutoRating}★` : ''}</Badge>)}</div>
        </Card>
      </div>
    </>
  );
}
