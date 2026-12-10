---
name: truxera-integrations
description: >-
  Use when adding, modifying, or debugging TRUXERA external-system connectors
  (Samsara, McLeod Track & Trace, Motive) — connector descriptors and
  registration, OAuth/API-token auth, credential vault storage, entity
  normalization/extraction, operational signals, sync cursors, env vars,
  integration tests, and org isolation.
metadata:
  domain: integrations
---

# TRUXERA Integrations

Framework docs: `docs/integrations-framework.md`. Connector contract:
`src/integrations/connector.ts`. Registration: `src/integrations/connectors/index.ts`.

## Architecture

```
provider API → connector.fetchChanges → NormalizedEntity[] + ConnectorSignal[]
→ sync orchestration (src/integrations/sync.ts) → materialize → V1 tables
```

- `IntegrationConnector`: `descriptor`, optional `verifyConnection`, `fetchChanges`, `parseWebhook`, `oauth`.
- Descriptors declare `type` (e.g. `GPS_TELEMATICS`), `auth.kinds`, `capabilities` (entities, polling, webhooks, incrementalSync).
- Register in `registerBuiltinConnectors()`; also register in `src/prisma/integration-data.ts`: `registerProviderSyncInterval`, `registerFleetEntityExtractor`, `registerSignalPolicy`.

## Auth & credentials

- Kinds: `API_KEY`, `API_KEY_BEARER`, `BEARER_TOKEN`, `BASIC`, `OAUTH2` (`src/integrations/auth.ts`).
- OAuth: shared helpers in `src/integrations/oauth.ts` (signed state, 10-min TTL, code exchange, refresh). Per-provider env-driven adapters: `samsara-oauth.ts`, `motive-oauth.ts` — fail closed via `isConfigured()`.
- OAuth routes are provider-generic: `/api/integrations/oauth/[providerKey]/{start,callback}` — no per-provider route code.
- Credentials are AES-256-GCM vault-encrypted (`src/integrations/vault.ts`), keyed by `INTEGRATION_CREDENTIALS_KEY`. Never log or return decrypted credentials.
- Connections UI: "Connect with X" shows only when `connector.oauth.isConfigured()`; token form shows for `API_KEY_BEARER` connectors.

## Entities & signals

- Entity kinds: `LOAD, DELIVERY, TRUCK, DRIVER, ASSIGNMENT, CUSTOMER`.
- Signal kinds: `VEHICLE_LOCATION, VEHICLE_MOTION_STATE, DRIVER_DUTY_STATUS, DRIVER_HOURS_REMAINING, SOURCE_ETA, ACTUAL_ARRIVAL, ACTUAL_DEPARTURE, SOURCE_STATUS` — do not invent new kinds without updating the model.
- Fleet entity extractor per provider (`registerFleetEntityExtractor`) matches TRUCK by `unitNumber`/`vin`, DRIVER by `licenseNumber` — deterministic keys only.
- Only emit fields the provider actually returns; skip malformed records, never fabricate.

## Sync semantics

- Cursors are opaque strings; persist per-integration. Use provider `updated_after`-style params only where documented; snapshot feeds drain fully each sync.
- Loop protection + max-page/entry/signal limits are mandatory (see `MAX_PAGES`, `MAX_ENTRIES_PER_FEED`, `MAX_SIGNALS_PER_SYNC` in connectors).
- Non-fatal feed failures → `warnings[]`; core feed failures → throw `IntegrationError`.

## Env vars

Provider OAuth uses `<PROVIDER>_OAUTH_*` vars (client id/secret required; URLs/scopes/redirect optional). Document additions in `.env.example` only — never commit real values. Vercel env changes require a redeploy to take effect (see `docs/agent-memory.md`).

## Tests

Follow `tests/samsara.test.mjs` / `tests/motive.test.mjs`: `node:test` + `assert`, mocked `fetchImpl` returning `{ok,status,headers:{get},json}`, `connectorWith(routes)` helper, `CTX`/`syncCtx()` fixtures. Add the file to the explicit list in `package.json` `test` script.

## Org isolation

Every operation is organization-scoped via `authorizeOrgAdmin` / org membership checks in `src/prisma/integration-data.ts`. Provider keys and entity IDs are always org-scoped. Never bypass.
