import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  sendFeedbackReplyNotification,
  sendSupportReplyNotification,
  sendTransactionalEmail,
} from "../src/lib/email.ts";

const ENV_KEYS = ["RESEND_API_KEY", "RESEND_FROM_EMAIL"];

function withEnv(vars, fn) {
  const saved = ENV_KEYS.map((k) => [k, process.env[k]]);
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, vars);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of saved) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

const CONFIGURED = {
  RESEND_API_KEY: "re_test_key",
  RESEND_FROM_EMAIL: "TRUXERA Support <support@truxera.net>",
};

// --- sendTransactionalEmail --------------------------------------------------

test("missing Resend configuration skips sending without throwing", async () => {
  await withEnv({}, async () => {
    const result = await sendTransactionalEmail({
      to: "customer@example.com",
      subject: "hi",
      html: "<p>hi</p>",
    });
    assert.equal(result.ok, false);
    assert.equal(result.skipped, true);
    assert.equal(result.error, "email_not_configured");
  });
});

test("missing recipient skips sending even when configured", async () => {
  await withEnv(CONFIGURED, async () => {
    for (const to of ["", "   ", null, undefined]) {
      const result = await sendTransactionalEmail({
        to,
        subject: "hi",
        html: "<p>hi</p>",
      });
      assert.equal(result.ok, false);
      assert.equal(result.skipped, true);
      assert.equal(result.error, "no_recipient");
    }
  });
});

test("successful send returns ok and delivers expected payload", async () => {
  await withEnv(CONFIGURED, async () => {
    let sent = null;
    const result = await sendTransactionalEmail(
      { to: "customer@example.com", subject: "Subj", html: "<p>x</p>", text: "x" },
      {
        send: async (email) => {
          sent = email;
          return { error: null };
        },
      },
    );
    assert.equal(result.ok, true);
    assert.equal(sent.to, "customer@example.com");
    assert.equal(sent.from, CONFIGURED.RESEND_FROM_EMAIL);
    assert.equal(sent.subject, "Subj");
    assert.equal(sent.html, "<p>x</p>");
  });
});

test("provider error result resolves to failure, never throws", async () => {
  await withEnv(CONFIGURED, async () => {
    const result = await sendTransactionalEmail(
      { to: "customer@example.com", subject: "Subj", html: "<p>x</p>" },
      { send: async () => ({ error: { message: "rate limited" } }) },
    );
    assert.equal(result.ok, false);
    assert.equal(result.error, "rate limited");
  });
});

test("provider exception resolves to failure, never throws", async () => {
  await withEnv(CONFIGURED, async () => {
    const result = await sendTransactionalEmail(
      { to: "customer@example.com", subject: "Subj", html: "<p>x</p>" },
      {
        send: async () => {
          throw new Error("socket hangup");
        },
      },
    );
    assert.equal(result.ok, false);
    assert.equal(result.error, "socket hangup");
  });
});

// --- notification helpers ----------------------------------------------------

test("support reply notification sends branded email with CTA and escaped content", async () => {
  await withEnv(CONFIGURED, async () => {
    let sent = null;
    const result = await sendSupportReplyNotification(
      {
        to: "customer@example.com",
        recipientName: "Ada",
        requestSubject: "Truck <script>alert(1)</script> offline",
        replyPreview: "We restarted <b>telemetry</b> & verified.",
        conversationUrl: "https://truxera.net/dashboard/support/abc-123",
      },
      {
        send: async (email) => {
          sent = email;
          return { error: null };
        },
      },
    );
    assert.equal(result.ok, true);
    assert.equal(sent.subject, "TRUXERA Support replied to your request");
    assert.equal(sent.to, "customer@example.com");
    assert.ok(sent.html.includes("TRUXERA"));
    assert.ok(sent.html.includes("View Conversation"));
    assert.ok(sent.html.includes("https://truxera.net/dashboard/support/abc-123"));
    // User-controlled content is HTML-escaped — no raw markup injection.
    assert.ok(!sent.html.includes("<script>alert(1)</script>"));
    assert.ok(sent.html.includes("&lt;script&gt;"));
    assert.ok(!sent.html.includes("<b>telemetry</b>"));
    assert.ok(sent.html.includes("&lt;b&gt;telemetry&lt;/b&gt;"));
  });
});

test("feedback reply notification sends correct subject and CTA", async () => {
  await withEnv(CONFIGURED, async () => {
    let sent = null;
    const result = await sendFeedbackReplyNotification(
      {
        to: "customer@example.com",
        feedbackSubject: "Dark mode please",
        responsePreview: "Coming soon!",
        conversationUrl: "https://truxera.net/dashboard/feedback/fb-9",
      },
      {
        send: async (email) => {
          sent = email;
          return { error: null };
        },
      },
    );
    assert.equal(result.ok, true);
    assert.equal(sent.subject, "TRUXERA replied to your feedback");
    assert.ok(sent.html.includes("View Feedback"));
    assert.ok(sent.html.includes("/dashboard/feedback/fb-9"));
    assert.ok(sent.text.includes("https://truxera.net/dashboard/feedback/fb-9"));
  });
});

test("notification helpers resolve skipped when recipient email is missing", async () => {
  await withEnv(CONFIGURED, async () => {
    let called = false;
    const result = await sendSupportReplyNotification(
      {
        to: null,
        requestSubject: "Help",
        replyPreview: "Sure",
        conversationUrl: "https://truxera.net/dashboard/support/1",
      },
      {
        send: async () => {
          called = true;
          return { error: null };
        },
      },
    );
    assert.equal(result.ok, false);
    assert.equal(result.skipped, true);
    assert.equal(called, false);
  });
});

test("notification helpers never throw and report skipped without config", async () => {
  await withEnv({}, async () => {
    const support = await sendSupportReplyNotification({
      to: "customer@example.com",
      requestSubject: "Help",
      replyPreview: "Sure",
      conversationUrl: "https://truxera.net/dashboard/support/1",
    });
    const feedback = await sendFeedbackReplyNotification({
      to: "customer@example.com",
      feedbackSubject: "Love it",
      responsePreview: "Thanks!",
      conversationUrl: "https://truxera.net/dashboard/feedback/1",
    });
    assert.equal(support.ok, false);
    assert.equal(support.skipped, true);
    assert.equal(feedback.ok, false);
    assert.equal(feedback.skipped, true);
  });
});

// --- wiring (source-level, matching repo test conventions) -------------------

const actionsSrc = readFileSync("app/admin/admin-actions.ts", "utf8");
const adminDataSrc = readFileSync("src/prisma/admin-data.ts", "utf8");
const emailSrc = readFileSync("src/lib/email.ts", "utf8");

test("support reply action saves first, then notifies, and never fails on email", () => {
  const saveIdx = actionsSrc.indexOf("replyToSupportRequestForStaff(");
  const notifyIdx = actionsSrc.indexOf("sendSupportReplyNotification(");
  assert.ok(saveIdx > -1 && notifyIdx > saveIdx, "notify must run after save");
  assert.ok(
    actionsSrc.includes("if (!result.ok) return"),
    "failed saves must return before notify",
  );
  assert.ok(
    actionsSrc.indexOf("sendSupportReplyNotification") >
      actionsSrc.indexOf("if (!result.ok) return { ok: false, error: result.error };\n  // Email"),
    "notify runs only after ok",
  );
});

test("feedback reply action notifies after save", () => {
  const saveIdx = actionsSrc.indexOf("respondToFeedbackForStaff(");
  const notifyIdx = actionsSrc.indexOf("sendFeedbackReplyNotification(");
  assert.ok(saveIdx > -1 && notifyIdx > saveIdx);
});

test("email failures are swallowed by the action layer", () => {
  // Both notify blocks are wrapped in try/catch and their results ignored.
  const matches = actionsSrc.match(/await send(?:Support|Feedback)ReplyNotification\(/g);
  assert.equal(matches?.length, 2);
  assert.ok((actionsSrc.match(/\} catch \{/g) ?? []).length >= 2);
});

test("data layer returns recipient contact info for notifications", () => {
  assert.ok(adminDataSrc.includes("recipient:"));
  assert.ok(adminDataSrc.includes('select("email", "name")'));
});

test("email module uses env vars only, no hardcoded secrets", () => {
  assert.ok(emailSrc.includes('process.env["RESEND_API_KEY"]'));
  assert.ok(emailSrc.includes('process.env["RESEND_FROM_EMAIL"]'));
  assert.ok(!emailSrc.includes("re_" + "live_"));
});

test("customer conversation URLs stay behind normal auth routes", () => {
  assert.ok(actionsSrc.includes("/dashboard/support/${input.requestId}"));
  assert.ok(actionsSrc.includes("/dashboard/feedback/${input.feedbackId}"));
  // No public tokenized URLs are constructed.
  assert.ok(!actionsSrc.includes("token="));
});
