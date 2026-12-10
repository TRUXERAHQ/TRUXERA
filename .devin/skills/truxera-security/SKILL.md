---
name: truxera-security
description: >-
  Use when handling TRUXERA secrets, credentials, authentication,
  authorization, or security-sensitive code — AES-256-GCM integration vault,
  redactSecrets, NextAuth sessions, org isolation, OAuth state/replay
  protection, webhook verification, and safe error/logging practices.
metadata:
  domain: security
---

# TRUXERA Security

## Secrets & credentials

- `.env*` is gitignored; `.env.example` holds names only. Never commit values.
- `INTEGRATION_CREDENTIALS_KEY`: base64 32-byte AES-256-GCM key encrypting all stored provider credentials (`src/integrations/vault.ts`). Rotating it invalidates stored credentials.
- Provider secrets live only in env vars (Vercel) or the vault — never in code, fixtures, tests (use obviously-fake tokens like `test-token-not-real`), logs, or reports.

## Vault usage

- `IntegrationCredentialVault` encrypt/decrypt is server-side only (`src/prisma/integration-data.ts`).
- `parseCredential`/`serializeCredential` in `src/integrations/auth.ts` define per-kind payload shapes; secrets never appear in `Integration.config` or API responses.
- `redactSecrets` (`src/integrations/errors.ts`) strips bearer/token/key patterns from error text — route all provider-facing error messages through `toSafeIntegrationError`.

## Authentication & sessions

- NextAuth v5 (`auth.ts`), Google OIDC only, JWT sessions (`maxAge` 8h), `session.user.id` = persisted user id.
- Proxy (`proxy.ts`) gates non-public paths; `/api/integrations/*`, `/api/auth/*`, `/api/webhooks/*` are excluded from proxy auth and must self-authorize.
- OAuth flows: signed state (`createOAuthState`/`verifyOAuthState` in `src/integrations/oauth.ts`), 10-min expiry, org-bound, single-use pending state consumed on callback.

## Authorization & isolation

- `authorizeOrgAdmin` / membership checks in `src/prisma/integration-data.ts` — OWNER/ADMIN administer integrations; members read.
- Every query is organization-scoped; never trust client-supplied `organizationId` without the membership check.
- Webhook endpoints verify signatures before processing (Paddle HMAC, Stripe `constructEventAsync`).

## Safe errors & logging

- Throw `IntegrationError` with safe codes (`AUTHENTICATION_FAILED`, `RATE_LIMITED`, etc.); wrap unknown errors via `toSafeIntegrationError`.
- Never include tokens, secrets, raw credential payloads, or decrypted vault contents in error messages, `Integration.lastSyncError`, or `recordIntegrationEvent` metadata.
