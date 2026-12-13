# Coding Standards

## Language and tooling
- TypeScript, `strict` on, ESM everywhere. Node >= 22, pnpm 9.
- Gate before every commit: `pnpm typecheck && pnpm test && pnpm build`. CI runs the same.
- No `any` unless a library forces it; prefer `unknown` and narrow.
- Prefer the standard library and installed dependencies over new ones.

## Repository rules
- **Tenant scope is mandatory.** Every tenant query filters by `workspace_id`; every Redis channel, cache key and queue payload includes it. No exceptions, including internal helpers.
- **Secrets**: use `getWorkspaceSecret` / `upsertWorkspaceSecret`. Never log, return or store plaintext keys; never put them in URLs.
- **Money and quotas**: go through `assertQuotaAvailable` / `withQuota`; never read-then-write quota yourself.
- **Idempotency**: handlers that providers can retry must be safe to run twice.
- **Migrations**: change `packages/db/src/schema`, run `db:generate`, review the SQL, commit both. Never edit an applied migration.
- Route files export only HTTP handlers. Shared logic goes in `apps/web/src/lib` or a package.
- Do not modify the reference folders `libredesk/`, `OpenGMB/`, `wacrm/`, `coze-studio/`.

## Structure and naming
- Files: `kebab-case.ts`; React components `PascalCase` exports; hooks `useThing`.
- Tables/columns: `snake_case` in SQL, `camelCase` in Drizzle properties.
- One module, one responsibility. Keep functions short; extract when logic is reused or tested.
- Comments explain *why*, not what. Mark deliberate shortcuts with `ponytail:` and the upgrade path.

## Errors and validation
- Validate at trust boundaries (HTTP bodies, webhooks, CSV, env); trust internal calls.
- Throw `HttpError(status, message)` in routes; let unexpected errors surface as 500 and log them.
- Best-effort side effects (CSAT email, quota notice) are wrapped so they never fail the main action, and log on failure.

## Database code
- Use transactions for multi-step writes. Lock the narrowest row that serializes the race (`FOR UPDATE`, advisory lock).
- Prefer constraints (unique, FK, check) over application checks; use `ON CONFLICT` for idempotent inserts.
- Select only needed columns for list endpoints and cap row counts.

## Frontend
- Server components by default; `'use client'` only for interactive pages.
- Fetch through `src/lib/client.ts` (`api`, `useApi`); show loading, error and empty states.
- Use components from `@engage/ui`; Tailwind utility classes; see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- Next.js 16: `params`, `cookies()` and `headers()` are async; `await` them.

## Testing
- Vitest. Unit-test pure logic (quota policy, RBAC, signature checks, CSV, workflow engine).
- DB logic runs on PGlite with the real migrations via `@engage/db/testing` (`createTestDb`, `seedTenant`). Test isolation, idempotency and quota behavior, not just happy paths.
- Concurrency across connections is verified in the Docker smoke test.
- A bug fix ships with a test that fails without the fix.

## Git
- Branches: `feat/...`, `fix/...`, `docs/...`. Small, reviewable commits.
- Conventional Commits: `feat(scope): summary`, `fix: ...`, `docs: ...`, `chore: ...`.
- Never commit `.env`, keys, tokens or build output.
