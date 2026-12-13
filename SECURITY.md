# Security

## Reporting a vulnerability
Do not open a public issue. Email the repository owner privately with steps to reproduce. Expect an acknowledgement within 3 business days.

## Threat model summary
Assets: customer conversations and contact data, third-party credentials (WhatsApp, Google, Stripe, LLM keys), billing state. Main threats: cross-tenant data access, credential leakage, forged webhooks, quota/billing abuse, session theft.

## Controls

### Authentication and sessions
- Passwords hashed with scrypt (random 16-byte salt), compared in constant time.
- Session = HMAC-signed token in an HttpOnly cookie (`SameSite=Lax`, `Secure` in production, 7-day expiry). Signing key `AUTH_SECRET` (>= 32 chars).
- Invite tokens (7-day expiry) and OAuth-state tokens (10-minute expiry) use derived keys, so one token type cannot be replayed as another (invite tokens cannot be used as sessions).

### Authorization
- Org roles: `org_owner`, `org_admin`, `org_member`. Workspace roles: `ws_admin`, `ws_agent`, `ws_viewer`.
- Org owner/admin inherit `ws_admin` in their org. Viewers can read and approve GBP items only.
- Every protected route calls `workspaceContext(action, minRole)`. A workspace the caller cannot access and one that does not exist both return **403**, so ids cannot be enumerated.
- Workspace id is never trusted from request bodies.

### Tenant isolation
- Every tenant table carries `workspace_id`; every query, Redis channel (`ws:{id}:events`), cache key, queue payload and storage key prefix (`workspaces/{id}/...`) includes it.
- Postgres RLS policies exist on 35 tables (`app.workspace_id`). They are **permissive when the setting is unset** and not forced for the table owner. For defense in depth in production: connect with a non-owner role and `FORCE ROW LEVEL SECURITY`, and run requests through `withWorkspaceScope`.
- Verified: cross-org access returns 403; tests prove RLS isolation with a non-owner role.

### Secrets
- Channel credentials and BYOK keys are encrypted with AES-256-GCM (`ENCRYPTION_KEY`, 32 bytes hex; random IV and auth tag per value).
- The API returns only a masked hint. Secrets are never logged and never placed in URLs.
- Rotating `ENCRYPTION_KEY` requires re-encrypting `workspace_secrets` (no automatic rotation yet).

### Webhooks and external input
- WhatsApp: HMAC-SHA256 signature on the raw body (`x-hub-signature-256`); mismatch returns 401.
- Stripe: signature verified, 5-minute timestamp tolerance, constant-time compare.
- Email inbound: per-workspace token.
- CSV import, presign filenames (sanitized, no path traversal), and all JSON bodies are validated.
- Provider message ids are deduplicated by a unique index, so replays are harmless.

### Abuse and billing integrity
- Quota checks run under a row lock; concurrent requests cannot overshoot hard limits.
- BYOK usage is recorded but never consumes platform credits.
- Resume tokens for workflow runs are single-use under a row lock.

### Transport and headers
- Terminate TLS at the proxy/load balancer; set `APP_URL` to the https origin. Session cookies are already `Secure` when `NODE_ENV=production`.
- Add standard headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`) at the proxy or via Next.js config.

## Known gaps (tracked)
1. RLS not enforced by default (needs non-owner DB role).
2. No rate limiting on login, register, live chat and webhooks; add at the proxy or with Redis.
3. No MFA, no password reset email flow yet.
4. No automated key rotation or audit log of secret access.
5. Dependency and container scanning not yet in CI.
6. Live-chat endpoint is public by design; add origin allow-list and abuse limits per workspace.

## Operational checklist
- [ ] Unique, random `AUTH_SECRET` and `ENCRYPTION_KEY` per environment; store in a secret manager, not in git.
- [ ] Back up `ENCRYPTION_KEY` separately from the database; losing it makes stored secrets unrecoverable.
- [ ] Database not exposed publicly; Redis requires auth/TLS in production.
- [ ] Object storage bucket private; access only through presigned URLs with short expiry.
- [ ] Stripe and Meta webhook secrets set; test with a bad signature.
- [ ] Remove or change the seeded demo user before any shared deployment.
