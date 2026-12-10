---
name: truxera-billing
description: >-
  Use when working on TRUXERA billing — Paddle and Stripe boundaries, webhook
  signature verification, subscription status and access gates, plan/price
  environment variables, billing UI conventions, trial vs no-trial pricing,
  and customer portal behavior.
metadata:
  domain: billing
---

# TRUXERA Billing

Docs: `docs/billing.md`. Code: `src/billing/` (`provider.ts` abstraction, `paddle/`, `stripe/`, `subscription-gate.ts`, `trial.ts`). UI: `app/dashboard/billing/`, `app/dashboard/settings/billing-actions.ts`.

## Provider boundaries

- `BILLING_PROVIDER` env selects the active provider (`paddle` | `stripe`).
- Paddle is the primary path (`@paddle/paddle-node-sdk`); Stripe code exists behind the same provider interface.
- Never mix provider SDK calls outside `src/billing/<provider>/`.

## Webhook verification (mandatory)

- Paddle: `app/api/webhooks/paddle/route.ts` → `handlePaddleWebhook(rawBody, signature)` → `verifyPaddleSignature` in `src/billing/paddle/webhook.ts` using `PADDLE_WEBHOOK_SECRET`. Raw body is required — do not parse before verify.
- Stripe: `app/api/webhooks/stripe/route.ts` → `constructEventAsync` with `STRIPE_WEBHOOK_SECRET`.
- Webhook secrets come from env only; never log them or the raw payloads containing PII.

## Subscription state & gates

- `subscription-gate.ts` enforces plan access server-side; UI badges are display-only.
- Trials: `trial.ts` + `PADDLE_PRICE_*_MONTHLY` (trial) vs `PADDLE_PRICE_*_NO_TRIAL` price IDs are distinct env vars — keep the mapping explicit.
- Notifications hook into `subscription.updatedAt` / trial-end logic (`src/notifications/`).

## Env vars

`PADDLE_API_KEY`, `PADDLE_CLIENT_TOKEN`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_*`, `BILLING_PROVIDER`, Stripe equivalents. All are Vercel env vars — document in `.env.example`, never commit values.

## Conventions

- Billing pages are server components under `app/dashboard/billing/`; actions are server actions in settings.
- Customer portal/checkout links are generated server-side per provider.
- Tests: `tests/paddle-billing.test.mjs`, `tests/stripe-billing.test.mjs`, `tests/billing.test.mjs`, `tests/billing-page.test.mjs` — mocked provider boundaries.
