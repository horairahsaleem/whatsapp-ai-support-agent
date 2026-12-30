import { createRuntime, type Runtime } from "../src/server/app.js";
import { FixedClock } from "../src/server/clock.js";
import { buildCustomerPayload, buildOwnerEchoPayload } from "../src/server/payload.js";
import { signBody } from "../src/server/signature.js";
import { handleWebhookPost } from "../src/server/webhook.js";
import type { WhatsAppClient } from "../src/server/whatsapp.js";

export function createTestRuntime(
  now = new Date("2026-04-12T10:00:00.000Z"),
  whatsapp?: WhatsAppClient,
): Runtime & { clock: FixedClock } {
  const clock = new FixedClock(now);
  const runtime = createRuntime(
    {
      databasePath: ":memory:",
      openaiApiKey: "",
      appSecret: "test-secret",
      verifyToken: "test-verify",
      followUpAfterMinutes: 45,
      rateLimitMax: 3,
      rateLimitWindowSeconds: 60,
      crmWebhookUrl: "",
      whatsappAccessToken: "",
      whatsappPhoneNumberId: "",
      whatsappEnabled: false,
      logLevel: "error",
    },
    clock,
    whatsapp,
  );
  return { ...runtime, clock };
}

export async function postCustomer(
  runtime: Runtime,
  input: { phone: string; name: string; text: string; id: string; kind?: "text" | "audio" },
) {
  const payload = buildCustomerPayload({
    phone: input.phone,
    name: input.name,
    text: input.text,
    waMessageId: input.id,
    kind: input.kind,
  });
  const raw = Buffer.from(JSON.stringify(payload));
  return handleWebhookPost(raw, signBody(raw, runtime.config.appSecret), runtime.store, runtime.config);
}

export async function postOwner(runtime: Runtime, input: { phone: string; text: string; id: string }) {
  const payload = buildOwnerEchoPayload({
    phone: input.phone,
    text: input.text,
    waMessageId: input.id,
  });
  const raw = Buffer.from(JSON.stringify(payload));
  return handleWebhookPost(raw, signBody(raw, runtime.config.appSecret), runtime.store, runtime.config);
}
