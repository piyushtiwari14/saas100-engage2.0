import { resolveOrCreateContact } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { parseCsv } from "@/lib/csv";
import { handle, HttpError, json } from '@/lib/http';

/** POST text/csv body with header row containing name,email,phone. */
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const rows = parseCsv(await req.text());
  if (rows.length < 2) throw new HttpError(400, 'CSV needs a header and at least one row');
  if (rows.length > 5001) throw new HttpError(413, 'Max 5000 rows per import');
  const head = rows[0]!.map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  let created = 0, linked = 0, skipped = 0;
  for (const r of rows.slice(1)) {
    const email = r[col('email')]?.trim(), phone = r[col('phone')]?.trim(), name = r[col('name')]?.trim();
    const key = email ? { channel: 'email' as const, externalId: email } : phone ? { channel: 'whatsapp' as const, externalId: phone } : null;
    if (!key) { skipped++; continue; }
    const res = await resolveOrCreateContact(workspaceId, { ...key, name, email, phone });
    res.created ? created++ : linked++;
  }
  return json({ created, linked, skipped });
});
