# API Guidelines

All endpoints are Next.js route handlers under `apps/web/src/app/api`. JSON in, JSON out, unless noted.

## Authentication and workspace context
- Session: signed HttpOnly cookie `engage_session` (set by `/api/auth/login` and `/register`).
- Active workspace: `x-workspace-id` header, else `engage_ws` cookie. The server verifies membership on every call.
- Public endpoints (no session): `webhooks/*`, `livechat/[workspaceId]`, `csat`, `auth/*`. They authenticate by signature, token or signed link instead.
- Use the shared helper `workspaceContext(action, minRole)` (`src/lib/auth/session.ts`) in every protected handler. Never read `workspace_id` from the request body.

## Status codes

| Code | Meaning |
|---|---|
| 200 / 201 | OK / created |
| 202 | Accepted, work queued (workflow run, resume) |
| 400 | Validation failed (body explains) |
| 401 | No or invalid session / signature |
| 403 | Authenticated but no access, **or** workspace unknown (same response by design), **or** quota hard-block |
| 404 | Resource not found inside the caller's workspace |
| 409 | Conflict (e.g. already rated) |
| 503 | Required server configuration missing |

Errors: `{ "error": "message" }`. Throw `HttpError(status, message)` from `src/lib/http.ts`; the wrapper converts it.

## Conventions
- Validate every body and query with a schema before use; reject unknown shapes with 400.
- Every query filters by `workspace_id` from the verified context.
- Lists return `{ <plural>: [...] }`; single items `{ <singular>: {...} }`. Cap list size (default 100-300) instead of unbounded reads.
- Mutations that can be retried must be idempotent (provider message id, resume token, job id).
- Secrets are write-only: responses contain a masked `hint`, never the value or ciphertext.
- Route files export only HTTP verbs (`GET`, `POST`, ...). Put helpers in `src/lib`.
- Quota-consuming writes use `withQuota` so the check and insert share one transaction.

## Endpoint map

| Area | Endpoints |
|---|---|
| Auth | `POST auth/register`, `auth/login`, `auth/logout`, `auth/accept-invite` |
| Workspaces / members | `GET,POST workspaces`, `GET,POST members` |
| Inbox | `GET conversations`, `GET,PATCH conversations/[id]`, `GET,POST conversations/[id]/messages`, `GET,POST macros`, `GET,POST sla`, `POST csat` |
| Real time | `GET events` (SSE) |
| CRM | `GET,POST contacts`, `POST contacts/import` (CSV), `POST contacts/merge`, `GET,POST,PATCH deals` |
| WhatsApp | `GET,POST whatsapp/templates`, `GET,POST broadcasts` |
| GBP | `GET gmb/overview`, `POST gmb/manage`, `GET,POST gmb/approvals`, `GET,POST gmb/comments`, `GET gmb/connect`, `GET gmb/callback`, `GET gmb/discover` |
| Help | `GET,POST help/articles`, `POST help/index` |
| AI | `GET,POST ai/workflows`, `ai/agents`, `ai/knowledge`, `ai/tools`, `GET,POST ai/runs`, `POST ai/runs/[id]/resume` |
| Settings | `GET,PUT settings/secrets` |
| Billing | `GET billing`, `POST billing/checkout` |
| Files | `POST media/presign` |
| Webhooks | `GET,POST webhooks/whatsapp/[workspaceId]`, `POST webhooks/email/[workspaceId]?token=`, `POST webhooks/stripe` |
| Live chat | `POST livechat/[workspaceId]` (called by `public/widget.js`) |

## Webhook rules
- WhatsApp: GET verifies `hub.verify_token` and echoes `hub.challenge`. POST requires `x-hub-signature-256` (HMAC-SHA256 of the raw body with the workspace `app_secret`); bad signature returns 401. Always return 200 quickly for valid deliveries, including duplicates.
- Email: shared token per workspace in the query string.
- Stripe: `Stripe-Signature` verified with 5-minute tolerance; unsigned requests get 400.
- Read the raw body before parsing; never re-serialize before verifying.

## Adding an endpoint
1. Create `route.ts` under the right folder; export only verbs.
2. Wrap with the shared handler, call `workspaceContext` with the minimum role.
3. Validate input, scope by `workspace_id`, return typed JSON.
4. Add a test for any non-trivial logic (put logic in `src/lib` so it is testable).
5. Update the endpoint map above.
