import { describe, expect, it } from "vitest";
import { signBody, verifySignature } from "../src/server/signature.js";
import { createTestRuntime } from "./helpers.js";
import { handleWebhookPost } from "../src/server/webhook.js";

describe("WhatsApp signature check", () => {
  it("accepts a matching X-Hub-Signature-256 header", () => {
    const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const header = signBody(body, "test-secret");
    expect(verifySignature(body, header, "test-secret")).toBe(true);
  });

  it("rejects a missing, malformed, or tampered signature", () => {
    const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const header = signBody(body, "test-secret");
    expect(verifySignature(body, undefined, "test-secret")).toBe(false);
    expect(verifySignature(body, "sha256=deadbeef", "test-secret")).toBe(false);
    expect(verifySignature(Buffer.from('{"tampered":true}'), header, "test-secret")).toBe(false);
  });

  it("returns 401 when the webhook signature is invalid", async () => {
    const runtime = createTestRuntime();
    const raw = Buffer.from("{}");
    const result = await handleWebhookPost(raw, "sha256=nope", runtime.store, runtime.config);
    expect(result.status).toBe(401);
  });
});
