import crypto from "node:crypto";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { LeadStage, ReplyMode } from "../shared/types.js";
import { DemoClock, type Clock } from "./clock.js";
import { loadConfig, repoRoot, type AppConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { log } from "./logger.js";
import { docsHtml, OPENAPI_DOCUMENT } from "./openapi.js";
import { buildCustomerPayload, buildOwnerEchoPayload } from "./payload.js";
import { RateLimiter } from "./rateLimit.js";
import { ensureSeeded, seedSampleData } from "./seed.js";
import { signBody } from "./signature.js";
import { ConversationStore } from "./store.js";
import {
  asRecord,
  PHONE_PATTERN,
  requireEnum,
  requireNumber,
  requireString,
  ValidationError,
} from "./validate.js";
import { handleWebhookPost, verifyWebhookChallenge } from "./webhook.js";
import { createWhatsAppClient, type WhatsAppClient } from "./whatsapp.js";

export interface Runtime {
  app: express.Express;
  store: ConversationStore;
  config: AppConfig;
  clock: Clock;
  whatsapp: WhatsAppClient;
}

const LEAD_STAGES = ["new", "qualified", "handed_off", "won", "lost"] as const;
const startedAt = Date.now();

export function createRuntime(
  overrides: Partial<AppConfig> = {},
  clock: Clock = new DemoClock(),
  whatsapp?: WhatsAppClient,
): Runtime {
  const config = loadConfig(overrides);
  const db = openDatabase(config.databasePath);
  const limiter = new RateLimiter(
    config.rateLimitMax,
    config.rateLimitWindowSeconds * 1000,
    clock,
  );
  const client =
    whatsapp ??
    createWhatsAppClient({
      accessToken: config.whatsappAccessToken,
      phoneNumberId: config.whatsappPhoneNumberId,
      apiVersion: config.whatsappApiVersion,
    });
  const store = new ConversationStore(db, clock, config, limiter, client);
  if (config.databasePath !== ":memory:") {
    ensureSeeded(store);
  }

  const app = express();
  const root = repoRoot();

  app.use((req, res, next) => {
    const requestId = req.header("x-request-id") || crypto.randomUUID();
    res.setHeader("x-request-id", requestId);
    const started = Date.now();
    res.on("finish", () => {
      log("info", "http.request", {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - started,
      });
    });
    next();
  });

  app.get("/webhook", (req, res) => {
    verifyWebhookChallenge(req, res, config);
  });

  app.post("/webhook", express.raw({ type: "*/*" }), async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? ""));
    const result = await handleWebhookPost(
      rawBody,
      req.header("x-hub-signature-256"),
      store,
      config,
    );
    res.status(result.status).json(result.body);
  });

  app.use(express.json({ limit: "256kb" }));
  app.use("/products", express.static(path.join(root, "public", "products")));
  app.use(express.static(path.join(root, "public")));

  const health = (_req: express.Request, res: express.Response) => {
    res.json({
      status: "ok",
      service: "whatsapp-ai-support-agent",
      channel: config.whatsappEnabled ? "cloud" : "sandbox",
      agent: config.openaiApiKey ? "openai" : "offline",
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    });
  };
  app.get("/health", health);
  app.get("/api/health", health);
  app.get("/api/openapi.json", (_req, res) => {
    res.json(OPENAPI_DOCUMENT);
  });
  app.get("/docs", (_req, res) => {
    res.type("html").send(docsHtml());
  });

  app.get("/api/state", (_req, res) => {
    res.json(store.getState());
  });

  app.get("/api/conversations/:id", (req, res) => {
    const conversation = store.getConversation(req.params.id);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
  });

  app.post("/api/settings/reply-mode", (req, res) => {
    try {
      const body = asRecord(req.body);
      const mode = requireEnum(body.mode, "mode", ["auto", "draft"] as const);
      store.setReplyMode(mode as ReplyMode);
      res.json(store.getState());
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/clock/advance", (req, res) => {
    try {
      requireSandbox(config);
      const body = asRecord(req.body ?? {});
      const hours = requireNumber(body.hours ?? 1, "hours", { min: 0, max: 168 });
      clock.advance(hours * 3600_000);
      res.json(store.getState());
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/sandbox/reset", (_req, res) => {
    try {
      requireSandbox(config);
      store.resetAll();
      seedSampleData(store);
      res.json(store.getState());
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/sandbox/inbound", async (req, res) => {
    try {
      requireSandbox(config);
      const body = asRecord(req.body);
      const phone = requireString(body.phone ?? "15550101999", "phone", { pattern: PHONE_PATTERN });
      const name = requireString(body.name ?? "Sample Customer", "name", { max: 80 });
      const kind = body.kind == null ? "text" : requireEnum(body.kind, "kind", ["text", "image"] as const);
      const text = kind === "text" ? requireString(body.text ?? "", "text") : String(body.text ?? "");
      const payload = buildCustomerPayload({
        phone,
        name,
        text,
        kind,
        waMessageId: `wamid.sandbox.${Date.now()}.${Math.random().toString(16).slice(2)}`,
        timestamp: Math.floor(clock.now().getTime() / 1000),
      });
      const raw = Buffer.from(JSON.stringify(payload));
      const result = await handleWebhookPost(raw, signBody(raw, config.appSecret), store, config);
      res.status(result.status).json({ webhook: result.body, state: store.getState() });
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/sandbox/owner-echo", async (req, res) => {
    try {
      requireSandbox(config);
      const body = asRecord(req.body);
      const payload = buildOwnerEchoPayload({
        phone: requireString(body.phone, "phone", { pattern: PHONE_PATTERN }),
        text: requireString(body.text, "text"),
        waMessageId: `wamid.owner.${Date.now()}`,
        timestamp: Math.floor(clock.now().getTime() / 1000),
      });
      const raw = Buffer.from(JSON.stringify(payload));
      const result = await handleWebhookPost(raw, signBody(raw, config.appSecret), store, config);
      res.status(result.status).json({ webhook: result.body, state: store.getState() });
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/conversations/:id/owner-message", async (req, res) => {
    try {
      const body = asRecord(req.body);
      const conversation = await store.sendOwnerMessage(req.params.id, requireString(body.text, "text"));
      if (!conversation) {
        res.status(404).json({ error: "Conversation not found" });
        return;
      }
      res.json(conversation);
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/conversations/:id/resume", (req, res) => {
    const conversation = store.resumeAssistant(req.params.id);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
  });

  app.post("/api/conversations/:id/drafts/:messageId/approve", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? asRecord(req.body) : {};
      const text = typeof body.text === "string" ? body.text : undefined;
      const conversation = await store.approveDraft(req.params.id, req.params.messageId, text);
      if (!conversation) {
        res.status(404).json({ error: "Conversation not found" });
        return;
      }
      res.json(conversation);
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/conversations/:id/drafts/:messageId/discard", (req, res) => {
    const conversation = store.discardDraft(req.params.id, req.params.messageId);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
  });

  app.post("/api/leads/:id/stage", (req, res) => {
    try {
      const body = asRecord(req.body);
      const stage = requireEnum(body.stage, "stage", LEAD_STAGES) as LeadStage;
      const lead = store.updateLeadStage(req.params.id, stage);
      if (!lead) {
        res.status(404).json({ error: "Lead not found" });
        return;
      }
      res.json(lead);
    } catch (caught) {
      sendValidation(res, caught);
    }
  });

  app.post("/api/sandbox/crm-sink", (req, res) => {
    res.json({ ok: true, received: req.body });
  });

  const clientDir = path.join(root, "dist", "client");
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.use((req, res, next) => {
      if (
        req.method !== "GET" ||
        req.path.startsWith("/api") ||
        req.path.startsWith("/webhook") ||
        req.path.startsWith("/health") ||
        req.path.startsWith("/docs")
      ) {
        next();
        return;
      }
      res.sendFile(path.join(clientDir, "index.html"));
    });
  }

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    log("error", "http.unhandled", { error: error instanceof Error ? error.message : "unknown" });
    res.status(500).json({ error: "Internal server error" });
  });

  return { app, store, config, clock, whatsapp: client };
}

function requireSandbox(config: AppConfig): void {
  if (config.whatsappEnabled) {
    throw new ValidationError("Sandbox endpoints are disabled when WhatsApp Cloud API credentials are set");
  }
}

function sendValidation(res: express.Response, caught: unknown): void {
  if (caught instanceof ValidationError) {
    const status = caught.message.includes("Sandbox endpoints") ? 403 : 400;
    res.status(status).json({ error: caught.message, field: caught.field ?? null });
    return;
  }
  throw caught;
}

export { createRuntime as createApp };
