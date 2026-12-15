import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDueScheduledIntegrationSyncs } from "@/src/prisma/integration-data";
import { redactSecrets } from "@/src/integrations/errors";

function cronSecretMatches(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Vercel Cron entry point for scheduled integration syncs.
 *
 * Vercel invokes this route with `Authorization: Bearer $CRON_SECRET`
 * when the CRON_SECRET environment variable is configured. The route
 * self-authorizes (it is excluded from proxy session auth) and fails
 * closed when the secret is unset. The response contains only coarse
 * counts and integration IDs — never credentials or provider payloads.
 */
export async function GET(request: Request) {
  if (!cronSecretMatches(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runDueScheduledIntegrationSyncs();
    return NextResponse.json({
      evaluated: summary.evaluated,
      due: summary.due,
      dispatched: summary.dispatched,
      succeeded: summary.succeeded,
      failed: summary.failed,
      skipped: summary.skipped.length,
      results: summary.results.map((result) => ({
        integrationId: result.integrationId,
        status: result.status,
        ...(result.error ? { error: redactSecrets(result.error) } : {}),
      })),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Scheduled sync dispatch failed.";
    console.error(
      `[cron/sync] dispatch failed: ${redactSecrets(message).slice(0, 300)}`,
    );
    return NextResponse.json(
      { error: "Scheduled sync dispatch failed." },
      { status: 500 },
    );
  }
}
