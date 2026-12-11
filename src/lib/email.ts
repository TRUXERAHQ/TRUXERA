import { Resend } from "resend";

/**
 * TRUXERA transactional email (Resend).
 *
 * Email delivery is a SECONDARY side effect of support/feedback replies:
 * every function here resolves to a result object and NEVER throws, so a
 * missing configuration or provider failure can never break the admin
 * operation that triggered it. Callers should still wrap invocation in
 * try/catch defensively.
 *
 * Required environment (server-only, never NEXT_PUBLIC_):
 *   RESEND_API_KEY     — Resend API key
 *   RESEND_FROM_EMAIL  — e.g. "TRUXERA Support <support@truxera.net>"
 */

export type EmailSendResult = {
  ok: boolean;
  /** True when the email was intentionally not attempted (config/recipient). */
  skipped?: boolean;
  error?: string;
};

type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text?: string;
};

export type ResendSend = (email: OutgoingEmail & { from: string }) => Promise<{
  error?: { message?: string } | null;
}>;

let resendClient: Resend | null = null;
let warnedMissingConfig = false;

function getResendClient(apiKey: string): Resend {
  if (!resendClient) resendClient = new Resend(apiKey);
  return resendClient;
}

function defaultSend(apiKey: string): ResendSend {
  const client = getResendClient(apiKey);
  return async (email) => {
    const { error } = await client.emails.send({
      from: email.from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    return { error };
  };
}

function logMissingConfig() {
  if (warnedMissingConfig) return;
  warnedMissingConfig = true;
  console.warn(
    "[email] RESEND_API_KEY or RESEND_FROM_EMAIL is not configured; " +
      "transactional email is disabled. Support/feedback replies still work.",
  );
}

export async function sendTransactionalEmail(
  input: OutgoingEmail,
  deps?: { send?: ResendSend },
): Promise<EmailSendResult> {
  const to = input.to?.trim();
  if (!to) return { ok: false, skipped: true, error: "no_recipient" };

  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["RESEND_FROM_EMAIL"]?.trim();
  if (!apiKey || !from) {
    logMissingConfig();
    return { ok: false, skipped: true, error: "email_not_configured" };
  }

  const send = deps?.send ?? defaultSend(apiKey);
  try {
    const { error } = await send({ ...input, to, from });
    if (error) {
      console.error(
        `[email] Resend delivery failed for "${input.subject}": ${error.message ?? "unknown error"}`,
      );
      return { ok: false, error: error.message ?? "send_failed" };
    }
    return { ok: true };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[email] Resend delivery threw for "${input.subject}": ${message}`);
    return { ok: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function previewText(body: string, max = 600): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function renderEmail(input: {
  greetingName: string;
  headline: string;
  detail: string;
  preview?: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
}): { html: string; text: string } {
  const name = escapeHtml(input.greetingName || "there");
  const headline = escapeHtml(input.headline);
  const detail = escapeHtml(input.detail);
  const ctaUrl = escapeHtml(input.ctaUrl);
  const preview = input.preview
    ? `<blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid #4f46e5;background:#f5f5f7;color:#333;font-size:14px;line-height:1.5;">${escapeHtml(previewText(input.preview))}</blockquote>`
    : "";
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;">
  <div style="max-width:560px;margin:0 auto;padding:32px 16px;">
    <div style="background:#111827;color:#ffffff;padding:16px 24px;border-radius:8px 8px 0 0;font-size:18px;font-weight:700;letter-spacing:0.5px;">TRUXERA</div>
    <div style="background:#ffffff;padding:24px;border:1px solid #e5e5ea;border-top:none;border-radius:0 0 8px 8px;">
      <p style="margin:0 0 12px;font-size:15px;">Hi ${name},</p>
      <p style="margin:0 0 12px;font-size:15px;"><strong>${headline}</strong></p>
      <p style="margin:0 0 4px;font-size:14px;color:#444;">${detail}</p>
      ${preview}
      <p style="margin:20px 0 8px;">
        <a href="${ctaUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 20px;border-radius:6px;">${escapeHtml(input.ctaLabel)}</a>
      </p>
      <p style="margin:16px 0 0;font-size:12px;color:#888;">If the button doesn't work, paste this link into your browser:<br/><a href="${ctaUrl}" style="color:#4f46e5;word-break:break-all;">${ctaUrl}</a></p>
    </div>
    <p style="margin:16px 0 0;font-size:11px;color:#999;text-align:center;">${escapeHtml(input.footerNote)}</p>
  </div>
</body></html>`;
  const text = [
    "TRUXERA",
    "",
    `Hi ${input.greetingName || "there"},`,
    "",
    input.headline,
    "",
    input.detail,
    input.preview ? `\n"""\n${previewText(input.preview)}\n"""\n` : "",
    `${input.ctaLabel}: ${input.ctaUrl}`,
    "",
    input.footerNote,
  ].join("\n");
  return { html, text };
}

const FOOTER =
  "TRUXERA — Fleet Operations Intelligence. You received this email because you have a TRUXERA account. This message contains no confidential internal information.";

// ---------------------------------------------------------------------------
// Public notification helpers — safe to await; never throw.
// ---------------------------------------------------------------------------

export async function sendSupportReplyNotification(
  input: {
    to: string | null | undefined;
    recipientName?: string | null;
    requestSubject: string;
    replyPreview: string;
    conversationUrl: string;
  },
  deps?: { send?: ResendSend },
): Promise<EmailSendResult> {
  const { html, text } = renderEmail({
    greetingName: input.recipientName ?? "",
    headline: "TRUXERA Support replied to your request",
    detail: `Our team responded to your support request “${input.requestSubject}”. Sign in to view the full conversation.`,
    preview: input.replyPreview,
    ctaLabel: "View Conversation",
    ctaUrl: input.conversationUrl,
    footerNote: FOOTER,
  });
  return sendTransactionalEmail(
    {
      to: input.to ?? "",
      subject: "TRUXERA Support replied to your request",
      html,
      text,
    },
    deps,
  );
}

export async function sendFeedbackReplyNotification(
  input: {
    to: string | null | undefined;
    recipientName?: string | null;
    feedbackSubject: string;
    responsePreview: string;
    conversationUrl: string;
  },
  deps?: { send?: ResendSend },
): Promise<EmailSendResult> {
  const { html, text } = renderEmail({
    greetingName: input.recipientName ?? "",
    headline: "TRUXERA replied to your feedback",
    detail: `Our team responded to your feedback “${input.feedbackSubject}”. Sign in to view the response.`,
    preview: input.responsePreview,
    ctaLabel: "View Feedback",
    ctaUrl: input.conversationUrl,
    footerNote: FOOTER,
  });
  return sendTransactionalEmail(
    {
      to: input.to ?? "",
      subject: "TRUXERA replied to your feedback",
      html,
      text,
    },
    deps,
  );
}
