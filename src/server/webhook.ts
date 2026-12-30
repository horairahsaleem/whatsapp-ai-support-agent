import type { Request, Response } from "express";
import type { AppConfig } from "./config.js";
import { extractEvents } from "./payload.js";
import { verifySignature } from "./signature.js";
import type { DemoStore } from "./store.js";

export function verifyWebhookChallenge(req: Request, res: Response, config: AppConfig): void {
  const mode = String(req.query["hub.mode"] ?? "");
  const token = String(req.query["hub.verify_token"] ?? "");
  const challenge = String(req.query["hub.challenge"] ?? "");
  if (mode === "subscribe" && token === config.verifyToken) {
    res.status(200).send(challenge);
    return;
  }
  res.status(403).json({ error: "Verification failed" });
}

export async function handleWebhookPost(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  store: DemoStore,
  config: AppConfig,
): Promise<{ status: number; body: unknown }> {
  if (!verifySignature(rawBody, signatureHeader, config.appSecret)) {
    return { status: 401, body: { error: "Invalid X-Hub-Signature-256" } };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString("utf8")) as unknown;
  } catch {
    return { status: 400, body: { error: "Invalid JSON" } };
  }

  const events = extractEvents(payload);
  const results = [];

  for (const message of events.inbound) {
    results.push(await store.handleCustomerMessage(message));
  }
  for (const echo of events.echoes) {
    results.push(store.handleOwnerMessage(echo));
  }

  return { status: 200, body: { ok: true, results } };
}
