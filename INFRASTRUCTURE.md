# Infrastructure

## Topology

```
Internet ── CDN / WAF ── Load balancer (TLS) ──┬── web x N   (Next.js standalone, stateless)
                                               └── worker x M (BullMQ, stateless)
                                                    │
        ┌───────────────────────────────────────────┼───────────────────────┐
   PostgreSQL 16 + pgvector                 Redis 7 (queues + pub/sub)   S3 / R2 bucket (private)
   primary + read replica optional          persistence on (AOF)          presigned access only
```

## Local development (docker-compose.yml)

| Service | Image | Host port | Notes |
|---|---|---|---|
| postgres | `pgvector/pgvector:pg16` | 5433 | Remapped from 5432 to avoid clashing with a local Postgres |
| redis | `redis:7-alpine` | 6380 | Remapped from 6379 for the same reason |
| s3 | `adobe/s3mock` | 9090 | S3-compatible stand-in; bucket `engage-media` created on start. MinIO images are no longer published to public registries |
| web (profile `app`) | built from `docker/web.Dockerfile` | 3000 | |
| worker (profile `app`) | built from `docker/worker.Dockerfile` | none | |

Data lives in named volumes `postgres_data`, `redis_data`, `s3_data`. Reset with `docker compose down -v`.

## Production sizing (starting point)

| Component | Small (< 20 workspaces) | Medium (< 200 workspaces) |
|---|---|---|
| web | 2 x 1 vCPU / 1 GB | 4 x 2 vCPU / 2 GB |
| worker | 1 x 1 vCPU / 1 GB | 2-3 x 1 vCPU / 2 GB |
| Postgres | 2 vCPU / 4 GB / 50 GB SSD | 4 vCPU / 16 GB / 200 GB SSD + replica |
| Redis | 1 GB, AOF on | 4 GB, AOF on, replica |
| Object storage | pay-as-you-go | pay-as-you-go + lifecycle rules |

Scale web on CPU and concurrent SSE connections; scale worker on queue depth and broadcast volume. Postgres memory matters most for pgvector HNSW indexes: keep the index in RAM.

## Postgres
- Extensions: `vector` (created by migration `0000`).
- Use a non-owner application role in production and `FORCE ROW LEVEL SECURITY` ([SECURITY.md](SECURITY.md)).
- Connection pooling: postgres-js pool in each process; use PgBouncer (transaction mode is fine, but `SET LOCAL app.workspace_id` must stay inside a transaction) when running many replicas.
- Backups: daily snapshot + WAL archiving; test restores quarterly.

## Redis
- Used for BullMQ queues (`broadcast`, `sla`, `gmb`, `workflow`, `billing`) and pub/sub channels `ws:{workspaceId}:events`.
- Enable AOF persistence so queued jobs survive restarts; set `maxmemory-policy noeviction`.
- Require auth and TLS outside a private network.

## Object storage
- Private bucket. Uploads and downloads use presigned URLs; keys are prefixed `workspaces/{workspaceId}/`.
- Configure CORS for browser PUT from `APP_URL`; add a lifecycle rule for abandoned uploads.
- Any S3-compatible provider works by setting `S3_ENDPOINT`.

## Networking and DNS
- One public hostname for the app (`APP_URL`). Webhooks (Stripe, Meta, email) must reach it over https.
- Database and Redis stay on a private network; only web/worker can reach them.
- Allow outbound HTTPS from web and worker to Meta, Google, Resend, Stripe and LLM providers.

## Observability
- Logs: stdout JSON/lines from both services, shipped to a log service.
- Metrics to watch: p95 API latency, queue depth and failed jobs per queue, SSE connection count, Postgres connections and replication lag, Stripe webhook failures.
- Alerts: failed-job rate, queue age over 5 minutes, DB disk over 80%, 5xx rate, SLA scan not running.

## Cost drivers
LLM tokens (platform-funded AI), WhatsApp conversation fees (passed through by Meta), object storage and egress, Postgres size. Quotas and overage metering in the app exist to keep these per-plan.
