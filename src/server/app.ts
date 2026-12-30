import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { LeadStage, ReplyMode } from "../shared/types.js";
import { DemoClock, type Clock } from "./clock.js";
import { loadConfig, repoRoot, type AppConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { buildCustomerPayload, buildOwnerEchoPayload } from "./payload.js";
import { RateLimiter } from "./rateLimit.js";
import { ensureSeeded, seedDemoData } from "./seed.js";
import { signBody } from "./signature.js";
import { DemoStore } from "./store.js";
import { handleWebhookPost, verifyWebhookChallenge } from "./webhook.js";

export interface Runtime {
  app: express.Express;
  store: DemoStore;
  config: AppConfig;
  clock: Clock;
}

export function createRuntime(overrides: Partial<AppConfig> = {}, clock: Clock = new DemoClock()): Runtime {
  const config = loadConfig(overrides);
  const db = openDatabase(config.databasePath);
  const limiter = new RateLimiter(
    config.rateLimitMax,
    config.rateLimitWindowSeconds * 1000,
    clock,
  );
  const store = new DemoStore(db, clock, config, limiter);
  if (config.databasePath !== ":memory:") {
    ensureSeeded(store);
  }

  const app = express();
  const root = repoRoot();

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

  app.use(express.json());
  app.use("/products", express.static(path.join(root, "public", "products")));
  app.use(express.static(path.join(root, "public")));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, shop: "Cedar & Clay" });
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
    const mode = req.body?.mode === "draft" ? "draft" : "auto";
    store.setReplyMode(mode as ReplyMode);
    res.json(store.getState());
  });

  app.post("/api/clock/advance", (req, res) => {
    const hours = Number(req.body?.hours ?? 1);
    clock.advance(Math.max(0, hours) * 3600_000);
    res.json(store.getState());
  });

  app.post("/api/demo/reset", (_req, res) => {
    store.resetAll();
    seedDemoData(store);
    res.json(store.getState());
  });

  app.post("/api/demo/inbound", async (req, res) => {
    const phone = String(req.body?.phone ?? "15550101999");
    const name = String(req.body?.name ?? "Demo Customer");
    const text = String(req.body?.text ?? "");
    const kind = req.body?.kind === "audio" || req.body?.kind === "image" ? req.body.kind : "text";
    const payload = buildCustomerPayload({
      phone,
      name,
      text,
      kind,
      waMessageId: `wamid.demo.${Date.now()}.${Math.random().toString(16).slice(2)}`,
      timestamp: Math.floor(clock.now().getTime() / 1000),
    });
    const raw = Buffer.from(JSON.stringify(payload));
    const result = await handleWebhookPost(raw, signBody(raw, config.appSecret), store, config);
    res.status(result.status).json({ webhook: result.body, state: store.getState() });
  });

  app.post("/api/demo/owner-echo", async (req, res) => {
    const payload = buildOwnerEchoPayload({
      phone: String(req.body?.phone ?? ""),
      text: String(req.body?.text ?? ""),
      waMessageId: `wamid.owner.${Date.now()}`,
      timestamp: Math.floor(clock.now().getTime() / 1000),
    });
    const raw = Buffer.from(JSON.stringify(payload));
    const result = await handleWebhookPost(raw, signBody(raw, config.appSecret), store, config);
    res.status(result.status).json({ webhook: result.body, state: store.getState() });
  });

  app.post("/api/conversations/:id/owner-message", (req, res) => {
    const conversation = store.sendOwnerMessage(req.params.id, String(req.body?.text ?? ""));
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
  });

  app.post("/api/conversations/:id/resume", (req, res) => {
    const conversation = store.resumeAssistant(req.params.id);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
  });

  app.post("/api/conversations/:id/drafts/:messageId/approve", (req, res) => {
    const conversation = store.approveDraft(
      req.params.id,
      req.params.messageId,
      typeof req.body?.text === "string" ? req.body.text : undefined,
    );
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(conversation);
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
    const stage = String(req.body?.stage ?? "") as LeadStage;
    const lead = store.updateLeadStage(req.params.id, stage);
    if (!lead) {
      res.status(404).json({ error: "Lead not found" });
      return;
    }
    res.json(lead);
  });

  app.post("/api/demo/crm-sink", (req, res) => {
    res.json({ ok: true, received: req.body });
  });

  const clientDir = path.join(root, "dist", "client");
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api") || req.path.startsWith("/webhook")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDir, "index.html"));
    });
  }

  return { app, store, config, clock };
}
