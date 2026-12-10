# TRUXERA Agent Memory

Durable engineering and operational learnings for anyone (human or agent)
working on TRUXERA. Entries are dated and record **verified facts only** —
never secrets, credentials, tokens, or customer data. Supersede stale entries
rather than deleting history.

## Entries

### 2026-12-07 — Vercel env vars require a redeploy

Environment variable changes in the Vercel dashboard do **not** affect
already-running deployments — vars are bound at deployment creation. After
adding/changing env vars, a new deployment of the target branch is required
before the runtime sees them. Verified when `MOTIVE_OAUTH_*` Preview vars
existed but the serving staging deployment predated them; an empty-commit
push to `staging` produced the required new Preview deployment.

### 2026-12-07 — staging.truxera.net is a Preview deployment of `staging`

`staging.truxera.net` aliases to the newest Preview deployment built from the
`staging` branch (currently auto-updates on push). `truxera.net` serves
`main` (Production) — different code, different env scope. Always confirm
which host/deployment a reported issue occurred on before debugging; env var
scope is per-environment (Production vs Preview are separate).

### 2026-12-07 — Vercel hobby runtime/request log retention ≈ 30 minutes

`vercel logs` on the hobby plan only retains ~30 min of runtime and request
logs. Pull logs immediately after reproducing an issue; older exceptions are
unrecoverable. Runtime logs only capture `console`/stderr output — request
paths/statuses come from `vercel logs requests`.

### 2026-12-07 — Auth.js (NextAuth v5) error pages look like server outages

"There is a problem with the server configuration. Check the server logs for
more information." is the Auth.js `Configuration` error page
(`@auth/core`), reachable via `/api/auth/error`. Non-client-safe Auth.js
errors (e.g., `InvalidCheck: pkceCodeVerifier`) are mapped to `Configuration`.
Observed cause: Google OAuth callback landing on a different host than the
one that set the PKCE cookie (cross-environment `staging` vs `truxera.net`
cookie contamination). Debug via runtime logs for `/api/auth/*` requestPaths,
not the visible page alone.

### 2026-12-07 — Motive OAuth defaults and open questions

`src/integrations/connectors/motive-oauth.ts` defaults: authorize
`https://gomotive.com/oauth/authorize`, token `https://keeptruckin.com/oauth/token`,
scopes `vehicles.read users.read locations.vehicle_locations_list
hos_logs.hours_of_service`. The audit flagged `keeptruckin.com` vs
`api.gomotive.com` token-host ambiguity — if token exchange fails on a real
account, override `MOTIVE_OAUTH_TOKEN_URL` (no code change). Motive scopes
selected in the developer portal should be mirrored via `MOTIVE_OAUTH_SCOPES`
if the defaults don't match the app's granted permissions.

### 2026-12-07 — npm test uses an explicit file list

`package.json` `test` enumerates every `tests/*.test.mjs` file — a new test
file that isn't added to the script silently never runs. Always add new test
files to the list.

### 2026-12-07 — Verification baseline for this repo

`npx tsc --noEmit` (clean), `npm test` (node:test, currently 410 tests),
`npm run lint`, `npm run build` (Next.js 16.4.6 Turbopack), `npm run verify`
(fast subset). Full suite must pass before reporting work complete; report
pre-existing unrelated failures rather than fixing them silently.

### 2026-12-07 — Provider connector conventions (verified across Samsara/McLeod/Motive)

- Provider response envelopes vary (`{items:[]}`, `{vehicles:[{vehicle:{}}]}`) — unwrap defensively, throw `INVALID_PAYLOAD` on missing list keys.
- Motive `pickPresent` lookups are keyed by output name — snake_case source fields (`lat`, `kph`, `license_plate_number`) need closure mappers, not bare `str`/`num`.
- `FleetEntityExtractor` returns a match shell with null keys when nothing matches; the linker treats all-null as no-match (same as Samsara).
- OAuth callback does not auto-sync — user triggers "Sync now" (existing behavior).
- `Integration.config` holds non-secret per-connection settings (e.g., McLeod `tenantId`/`baseUrl`, Motive `locationsVersion`); secrets go through the vault only.

### 2026-12-09 — TRUXERA internal staff boundary (env allowlist)

`src/auth/truxera-staff.ts` implements internal staff authz via
`TRUXERA_STAFF_EMAILS` (comma-separated, exact match after trim+lowercase,
fails closed when unset). It is NOT an org role — customer OWNER/ADMIN gets
no staff access. `resolveTruxeraStaffAccess(getSession?)` returns
`unauthenticated | not_staff` for route handlers (map to HTTP 403);
`requireTruxeraStaff()` in `require-truxera-staff.ts` is the page guard
(redirect /login, notFound() for non-staff — same pattern as the support
staff inbox). `forbidden()`/`unauthorized()` exist in Next 16 but require
`experimental.authInterrupts` (not enabled). The allowlist must never be
exposed to the client; only `{userId, email}` leaves the boundary.
