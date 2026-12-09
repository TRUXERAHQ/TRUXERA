---
name: truxera-testing
description: >-
  Use when writing or running TRUXERA tests and verification — node:test
  conventions, mocked fetch/DB patterns, the explicit npm test file list,
  typecheck, lint, build, and staging smoke verification.
metadata:
  domain: testing
---

# TRUXERA Testing & Verification

## Test conventions

- Runner: `node --test` with `--experimental-strip-types` (TypeScript run directly, `.mjs` test files importing `.ts` sources).
- Assertions: `node:assert/strict` (`assert.equal`, `assert.deepEqual`, `assert.rejects`, `assert.throws`).
- No DB in unit tests — Prisma/DB layers are injected or mocked; HTTP is mocked via `fetchImpl`.

## Mocked HTTP pattern (connectors)

```js
function jsonResponse(status, body, headers = {}) {
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    json: async () => body };
}
const connector = createXConnector({ fetchImpl: async (url, init) => {...} });
```

See `tests/samsara.test.mjs`, `tests/motive.test.mjs`, `tests/mcleod-track-and-trace.test.mjs` for full fixtures (`CTX`, `syncCtx`, route tables keyed by `"GET /v1/path"`).

## Commands

- `npm test` — runs the **explicit file list** in `package.json`; new test files MUST be added there or they won't run.
- `npx tsc --noEmit` — typecheck (must be clean).
- `npm run lint` — eslint (next/core-web-vitals + typescript).
- `npm run build` — production build (also typechecks).
- `npm run verify` — fast subset: `tsc --noEmit && npm test && npm run lint`.

## What to test for integrations

Descriptor shape, auth header construction, token non-leakage in errors, pagination/envelope tolerance, entity mapping (present fields only), signal extraction + dedupe keys, incremental cursor params, error classification (401/403/429/5xx), malformed-record skipping, idempotent re-sync, non-OAuth2 credential rejection, OAuth config fail-closed + exchange/refresh.

## Staging smoke verification

For user-facing changes: push to `staging`, confirm the new Vercel **Preview** deployment is Ready and `staging.truxera.net` aliases to it, then verify behavior in the browser. Env var changes require a redeploy to take effect (see `docs/agent-memory.md`).

## Regression

Run the full `npm test` suite — never a subset — before reporting done. Note pre-existing failures rather than fixing unrelated code.
