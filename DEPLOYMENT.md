# Deployment

Two containers (web, worker) plus managed Postgres (pgvector), Redis and S3-compatible storage.

## Environments

| Env | How |
|---|---|
| Local dev | `docker compose up -d` for infra; run web and worker with pnpm |
| Local full stack | `docker compose --profile app up --build` |
| Staging / production | Build the two images, run them on any container platform, point at managed services |

## Configuration (environment variables)

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres 16 with `vector` extension available |
| `REDIS_URL` | yes | BullMQ and pub/sub |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION` | yes | Any S3-compatible store (AWS S3, Cloudflare R2) |
| `AUTH_SECRET` | yes | >= 32 random chars |
| `ENCRYPTION_KEY` | yes | 64 hex chars (32 bytes). Generate: `openssl rand -hex 32` |
| `APP_URL` | yes | Public https origin; used in invite, CSAT and OAuth links |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER/AGENCY/SCALE` | for billing | |
| `STRIPE_METER_WHATSAPP`, `STRIPE_METER_STORAGE` | for overage | Meter event names |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | optional | Platform-funded AI; workspaces can bring their own |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for GBP | OAuth client; redirect URI `APP_URL/api/gmb/callback` |
| `SERPAPI_KEY` or `DATAFORSEO_LOGIN/PASSWORD` | optional | Rank tracking (mock provider otherwise) |

Both services read the same variables. Never bake secrets into images.

## Build images

```powershell
docker build -f docker/web.Dockerfile    -t engage-web:<tag> .
docker build -f docker/worker.Dockerfile -t engage-worker:<tag> .
```

The web image uses Next.js `output: standalone` (start with `node apps/web/server.js` inside the image). The worker runs `pnpm --filter @engage/worker start`.

## First deploy
1. Provision Postgres with pgvector, Redis, and a private bucket.
2. Set variables (above) in your platform's secret store.
3. Run migrations once, from a job or CI step with `DATABASE_URL` set:
   ```powershell
   pnpm --filter @engage/db db:migrate
   ```
4. Start `web` (scale horizontally, stateless) and `worker` (1+ replicas; repeatable jobs are deduplicated by BullMQ).
5. Configure webhooks:
   - Stripe: `APP_URL/api/webhooks/stripe`
   - Meta WhatsApp (per workspace): `APP_URL/api/webhooks/whatsapp/<workspaceId>`
   - Inbound email (per workspace): `APP_URL/api/webhooks/email/<workspaceId>?token=...`
6. Do **not** run `db:seed` in production.

## Releases and rollback
- CI (`.github/workflows/ci.yml`) runs typecheck, tests and build on every push and PR.
- Deploy order: migrate -> worker -> web. Migrations must be backward compatible with the previous app version (add before use, drop later).
- Rollback = redeploy the previous image tag. Do not roll back a migration; ship a forward fix.

## Health and operations
- Web: `GET /login` returns 200 when up.
- Worker: logs `worker started: ...` on boot; job failures log `[queue] job <id> failed`.
- Backups: daily Postgres snapshots + point-in-time recovery; back up `ENCRYPTION_KEY` separately.
- Scaling: web scales on CPU/requests; worker scales on queue depth. SSE connections hold one Redis subscription each.

## Production hardening
Follow [SECURITY.md](SECURITY.md): non-owner DB role with forced RLS, TLS, rate limits at the proxy, secret manager. See [INFRASTRUCTURE.md](INFRASTRUCTURE.md) for sizing and topology.
