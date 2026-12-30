import crypto from "node:crypto";
import type Database from "better-sqlite3";
import type {
  AppState,
  ConversationDetail,
  ConversationSummary,
  Language,
  Lead,
  LeadStage,
  Message,
  ReplyMode,
} from "../shared/types.js";
import { resolveAgentMode, runAgent } from "./agent/run.js";
import { CATALOGUE, getProduct, PRODUCT_NAME } from "./catalogue.js";
import type { Clock } from "./clock.js";
import type { AppConfig } from "./config.js";
import { deliverQualifiedLead, lastCrmDelivery } from "./crm.js";
import {
  getReplyMode,
  mapLead,
  mapMessage,
  setSetting,
  type ConversationRow,
  type LeadRow,
  type MessageRow,
} from "./db.js";
import { enforceCataloguePrices } from "./guardrails.js";
import { log } from "./logger.js";
import { RateLimiter } from "./rateLimit.js";
import { canAssistantReply, detectLanguage, evaluateFollowUp } from "./rules.js";
import type { WhatsAppClient } from "./whatsapp.js";

export class ConversationStore {
  constructor(
    readonly db: Database.Database,
    readonly clock: Clock,
    readonly config: AppConfig,
    readonly limiter: RateLimiter,
    readonly whatsapp: WhatsAppClient,
  ) {}

  nowIso(): string {
    return this.clock.now().toISOString();
  }

  getState(): AppState {
    const agentMode = resolveAgentMode(this.config.openaiApiKey);
    const channelMode = this.config.whatsappEnabled ? "cloud" : "sandbox";
    return {
      productName: PRODUCT_NAME,
      channelMode,
      agentMode,
      replyMode: getReplyMode(this.db),
      now: this.nowIso(),
      clockOffsetMs: this.clock.offsetMs(),
      followUpAfterMinutes: this.config.followUpAfterMinutes,
      conversations: this.listConversations(),
      leads: this.listLeads(),
      catalogue: CATALOGUE,
      lastCrmDelivery: lastCrmDelivery(this.db),
      notice:
        channelMode === "cloud"
          ? agentMode === "offline"
            ? "Cloud API is configured. Replies are generated locally until OPENAI_API_KEY is set."
            : "Cloud API and OpenAI are configured. Outbound messages use the WhatsApp Cloud API."
          : agentMode === "offline"
            ? "Sandbox mode. Cloud API credentials are not set, so messages stay in this console. Replies are generated locally."
            : "Sandbox mode with OpenAI replies. Cloud API credentials are not set, so messages stay in this console.",
    };
  }

  listConversations(): ConversationSummary[] {
    const rows = this.db
      .prepare("SELECT * FROM conversations ORDER BY updated_at DESC")
      .all() as ConversationRow[];
    return rows.map((row) => this.toSummary(row));
  }

  getConversation(id: string): ConversationDetail | null {
    const row = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as
      | ConversationRow
      | undefined;
    if (!row) return null;
    this.db.prepare("UPDATE conversations SET unread = 0 WHERE id = ?").run(id);
    const messages = (
      this.db
        .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC")
        .all(id) as MessageRow[]
    ).map(mapMessage);
    const leadRow = this.db.prepare("SELECT * FROM leads WHERE conversation_id = ?").get(id) as
      | LeadRow
      | undefined;
    return {
      ...this.toSummary(row),
      unread: 0,
      messages,
      lead: leadRow ? mapLead(leadRow) : null,
    };
  }

  setReplyMode(mode: ReplyMode): void {
    setSetting(this.db, "reply_mode", mode);
  }

  markProcessed(eventId: string): boolean {
    const existing = this.db.prepare("SELECT event_id FROM processed_events WHERE event_id = ?").get(eventId);
    if (existing) return false;
    this.db
      .prepare("INSERT INTO processed_events (event_id, received_at) VALUES (?, ?)")
      .run(eventId, this.nowIso());
    return true;
  }

  async handleCustomerMessage(input: {
    phone: string;
    name: string;
    text: string;
    waMessageId: string;
    kind: "text" | "image" | "audio" | "unsupported";
  }): Promise<{ duplicate: boolean; rateLimited: boolean }> {
    if (!this.markProcessed(input.waMessageId)) {
      return { duplicate: true, rateLimited: false };
    }

    const conversation = this.upsertConversation(input.phone, input.name, detectLanguage(input.text));
    const body =
      input.kind === "audio"
        ? "[Voice note received. Audio is stored and not transcribed.]"
        : input.kind === "image"
          ? input.text || "[Image received]"
          : input.text;

    this.insertMessage({
      conversationId: conversation.id,
      sender: "customer",
      body,
      status: "received",
      waMessageId: input.waMessageId,
    });
    this.touchConversation(conversation.id, { customer: true, unread: true });

    if (input.kind === "audio") {
      const notice = "Voice transcription is not enabled. Ask the customer to type the request.";
      this.insertMessage({
        conversationId: conversation.id,
        sender: "system",
        body: notice,
        status: "sent",
      });
      await this.dispatchOutbound(conversation.phone, notice);
      return { duplicate: false, rateLimited: false };
    }

    if (!this.limiter.allow(input.phone)) {
      this.insertMessage({
        conversationId: conversation.id,
        sender: "system",
        body: "Rate limit reached for this chat. The assistant waited instead of sending another reply.",
        status: "sent",
      });
      return { duplicate: false, rateLimited: true };
    }

    await this.maybeReply(conversation.id, body);
    return { duplicate: false, rateLimited: false };
  }

  handleOwnerMessage(input: { phone: string; text: string; waMessageId: string }): { duplicate: boolean } {
    if (!this.markProcessed(input.waMessageId)) {
      return { duplicate: true };
    }
    const conversation = this.upsertConversation(input.phone, "Customer", "en");
    this.insertMessage({
      conversationId: conversation.id,
      sender: "owner",
      body: input.text,
      status: "sent",
      waMessageId: input.waMessageId,
    });
    this.db
      .prepare("UPDATE conversations SET assistant_paused = 1, updated_at = ? WHERE id = ?")
      .run(this.nowIso(), conversation.id);
    this.touchConversation(conversation.id, { business: true });
    this.insertMessage({
      conversationId: conversation.id,
      sender: "system",
      body: "Operator takeover: the assistant is paused in this chat until it is resumed.",
      status: "sent",
    });
    return { duplicate: false };
  }

  async sendOwnerMessage(conversationId: string, text: string): Promise<ConversationDetail | null> {
    const conversation = this.getConversation(conversationId);
    if (!conversation) return null;
    this.handleOwnerMessage({
      phone: conversation.phone,
      text,
      waMessageId: `owner.${crypto.randomUUID()}`,
    });
    await this.dispatchOutbound(conversation.phone, text);
    return this.getConversation(conversationId);
  }

  resumeAssistant(conversationId: string): ConversationDetail | null {
    const conversation = this.getConversation(conversationId);
    if (!conversation) return null;
    this.db
      .prepare("UPDATE conversations SET assistant_paused = 0, updated_at = ? WHERE id = ?")
      .run(this.nowIso(), conversationId);
    this.insertMessage({
      conversationId,
      sender: "system",
      body: "Assistant resumed. The next eligible customer message can receive a reply.",
      status: "sent",
    });
    return this.getConversation(conversationId);
  }

  async approveDraft(conversationId: string, messageId: string, editedBody?: string): Promise<ConversationDetail | null> {
    const message = this.db
      .prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?")
      .get(messageId, conversationId) as MessageRow | undefined;
    if (!message || message.status !== "draft") return this.getConversation(conversationId);

    const conversation = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(conversationId) as
      | ConversationRow
      | undefined;
    if (!conversation) return null;

    const gate = this.replyGate(conversation);
    if (!gate.allowed) {
      this.insertMessage({
        conversationId,
        sender: "system",
        body: gate.reason,
        status: "sent",
      });
      return this.getConversation(conversationId);
    }

    const body = editedBody?.trim() || message.body;
    this.db
      .prepare("UPDATE messages SET body = ?, status = 'sent', created_at = ? WHERE id = ?")
      .run(body, this.nowIso(), messageId);
    this.touchConversation(conversationId, { business: true });
    await this.dispatchOutbound(conversation.phone, body, message.image_sku);
    return this.getConversation(conversationId);
  }

  discardDraft(conversationId: string, messageId: string): ConversationDetail | null {
    this.db
      .prepare("UPDATE messages SET status = 'discarded' WHERE id = ? AND conversation_id = ? AND status = 'draft'")
      .run(messageId, conversationId);
    return this.getConversation(conversationId);
  }

  updateLeadStage(leadId: string, stage: LeadStage): Lead | null {
    const row = this.db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as LeadRow | undefined;
    if (!row) return null;
    this.db
      .prepare("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ?")
      .run(stage, this.nowIso(), leadId);
    const updated = this.db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as LeadRow;
    return mapLead(updated);
  }

  attemptProactiveSend(conversationId: string, text: string): { allowed: boolean; reason: string } {
    const conversation = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(conversationId) as
      | ConversationRow
      | undefined;
    if (!conversation) {
      return { allowed: false, reason: "Unknown conversation." };
    }
    const gate = this.replyGate(conversation);
    if (!gate.allowed) {
      return gate;
    }
    this.insertMessage({
      conversationId,
      sender: "assistant",
      body: text,
      status: "sent",
    });
    this.touchConversation(conversationId, { business: true });
    return { allowed: true, reason: "Reply stored." };
  }

  private async maybeReply(conversationId: string, customerText: string): Promise<void> {
    const conversation = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(conversationId) as
      | ConversationRow
      | undefined;
    if (!conversation) return;

    const gate = this.replyGate(conversation);
    if (!gate.allowed) {
      this.insertMessage({
        conversationId,
        sender: "system",
        body: gate.reason,
        status: "sent",
      });
      return;
    }

    const history = (
      this.db
        .prepare(
          "SELECT * FROM messages WHERE conversation_id = ? AND sender IN ('customer', 'assistant', 'owner') AND status != 'discarded' ORDER BY created_at ASC",
        )
        .all(conversationId) as MessageRow[]
    )
      .slice(-8)
      .map((row) => ({
        role: row.sender === "customer" ? ("user" as const) : ("assistant" as const),
        content: row.body,
      }));

    const reply = await runAgent({
      customerText,
      history,
      apiKey: this.config.openaiApiKey,
      model: this.config.openaiModel,
      context: {
        conversationId,
        customerName: conversation.name,
        phone: conversation.phone,
        qualifyLead: (input) => this.qualifyLead(conversation, input),
        handOff: (reason) => {
          this.db
            .prepare("UPDATE conversations SET assistant_paused = 1, updated_at = ? WHERE id = ?")
            .run(this.nowIso(), conversationId);
          const lead = this.ensureLead(conversation, "handed_off", reason);
          this.updateLeadStage(lead.id, "handed_off");
        },
      },
    });

    const guarded = enforceCataloguePrices(reply.text);
    if (guarded.rewritten) {
      log("warn", "guardrail.price_rewrite", {
        conversationId,
        blockedPrices: guarded.blockedPrices,
      });
    }

    const mode = getReplyMode(this.db);
    if (mode === "draft") {
      this.db
        .prepare("UPDATE messages SET status = 'discarded' WHERE conversation_id = ? AND status = 'draft'")
        .run(conversationId);
    }
    this.insertMessage({
      conversationId,
      sender: "assistant",
      body: guarded.text,
      imageSku: reply.imageSku,
      status: mode === "draft" ? "draft" : "sent",
      toolTrace: reply.toolTrace,
      agentMode: reply.agentMode,
    });

    if (mode === "auto") {
      this.touchConversation(conversationId, { business: true });
      await this.dispatchOutbound(conversation.phone, guarded.text, reply.imageSku);
    }

    if (reply.handoff) {
      this.insertMessage({
        conversationId,
        sender: "system",
        body: "The assistant handed this chat to an operator and paused.",
        status: "sent",
      });
    }
  }

  private async dispatchOutbound(phone: string, text: string, imageSku?: string | null): Promise<void> {
    if (!this.whatsapp.enabled) return;

    const textResult = await this.whatsapp.sendText(phone, text);
    if (!textResult.ok) {
      this.insertMessage({
        conversationId: this.conversationIdForPhone(phone),
        sender: "system",
        body: `WhatsApp send failed: ${textResult.error ?? "unknown error"}`,
        status: "sent",
      });
      return;
    }

    if (!imageSku) return;
    const product = getProduct(imageSku);
    if (!product) return;
    const imageUrl = `${this.config.publicBaseUrl}${product.imagePath}`;
    const imageResult = await this.whatsapp.sendImage(phone, imageUrl, `${product.name} · $${product.priceUsd}`);
    if (!imageResult.ok) {
      this.insertMessage({
        conversationId: this.conversationIdForPhone(phone),
        sender: "system",
        body: `WhatsApp image send failed: ${imageResult.error ?? "unknown error"}`,
        status: "sent",
      });
    }
  }

  private conversationIdForPhone(phone: string): string {
    const row = this.db.prepare("SELECT id FROM conversations WHERE phone = ?").get(phone) as
      | { id: string }
      | undefined;
    return row?.id ?? "";
  }

  private replyGate(conversation: ConversationRow) {
    const followUp = evaluateFollowUp({
      lastCustomerAt: conversation.last_customer_at ? Date.parse(conversation.last_customer_at) : null,
      lastBusinessAt: conversation.last_business_at ? Date.parse(conversation.last_business_at) : null,
      now: this.clock.now().getTime(),
      followUpAfterMs: this.config.followUpAfterMinutes * 60 * 1000,
    });
    return canAssistantReply({
      hasCustomerMessage: Boolean(conversation.last_customer_at),
      assistantPaused: conversation.assistant_paused === 1,
      windowOpen: followUp.windowOpen,
    });
  }

  private async qualifyLead(
    conversation: ConversationRow,
    input: { intent: string; productSku: string | null; notes: string; score: number },
  ): Promise<{ stage: LeadStage; leadId: string }> {
    const lead = this.ensureLead(conversation, "qualified", input.notes, input);
    const updated = this.updateLeadStage(lead.id, "qualified") ?? lead;
    await deliverQualifiedLead({
      db: this.db,
      lead: updated,
      webhookUrl: this.config.crmWebhookUrl,
      now: this.clock.now(),
      maxAttempts: this.config.crmWebhookMaxAttempts,
    });
    return { stage: "qualified", leadId: updated.id };
  }

  private ensureLead(
    conversation: ConversationRow,
    stage: LeadStage,
    notes: string,
    extra?: { intent: string; productSku: string | null; score: number },
  ): Lead {
    const existing = this.db.prepare("SELECT * FROM leads WHERE conversation_id = ?").get(conversation.id) as
      | LeadRow
      | undefined;
    const now = this.nowIso();
    if (existing) {
      this.db
        .prepare(
          "UPDATE leads SET stage = ?, intent = ?, product_sku = ?, notes = ?, score = ?, updated_at = ? WHERE id = ?",
        )
        .run(
          stage,
          extra?.intent ?? existing.intent,
          extra?.productSku ?? existing.product_sku,
          notes || existing.notes,
          extra?.score ?? existing.score,
          now,
          existing.id,
        );
      return mapLead(this.db.prepare("SELECT * FROM leads WHERE id = ?").get(existing.id) as LeadRow);
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO leads (id, conversation_id, customer_name, phone, stage, intent, product_sku, notes, score, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        conversation.id,
        conversation.name,
        conversation.phone,
        stage,
        extra?.intent ?? "inquiry",
        extra?.productSku ?? null,
        notes,
        extra?.score ?? 50,
        now,
        now,
      );
    return mapLead(this.db.prepare("SELECT * FROM leads WHERE id = ?").get(id) as LeadRow);
  }

  private upsertConversation(phone: string, name: string, language: Language): ConversationRow {
    const existing = this.db.prepare("SELECT * FROM conversations WHERE phone = ?").get(phone) as
      | ConversationRow
      | undefined;
    if (existing) {
      if (name && name !== "Customer" && existing.name !== name) {
        this.db.prepare("UPDATE conversations SET name = ?, language = ? WHERE id = ?").run(name, language, existing.id);
      } else {
        this.db.prepare("UPDATE conversations SET language = ? WHERE id = ?").run(language, existing.id);
      }
      return this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(existing.id) as ConversationRow;
    }

    const id = crypto.randomUUID();
    const now = this.nowIso();
    this.db
      .prepare(
        `INSERT INTO conversations (id, phone, name, language, assistant_paused, unread, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?)`,
      )
      .run(id, phone, name, language, now, now);
    this.ensureLead(
      this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as ConversationRow,
      "new",
      "New inbound chat",
    );
    return this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as ConversationRow;
  }

  private insertMessage(input: {
    conversationId: string;
    sender: Message["sender"];
    body: string;
    imageSku?: string | null;
    status: Message["status"];
    waMessageId?: string | null;
    toolTrace?: Message["toolTrace"];
    agentMode?: Message["agentMode"];
  }): void {
    if (!input.conversationId) return;
    this.db
      .prepare(
        `INSERT INTO messages (id, conversation_id, sender, body, image_sku, status, wa_message_id, tool_trace, agent_mode, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        input.conversationId,
        input.sender,
        input.body,
        input.imageSku ?? null,
        input.status,
        input.waMessageId ?? null,
        JSON.stringify(input.toolTrace ?? []),
        input.agentMode ?? null,
        this.nowIso(),
      );
  }

  private touchConversation(
    conversationId: string,
    flags: { customer?: boolean; business?: boolean; unread?: boolean },
  ): void {
    const now = this.nowIso();
    if (flags.customer) {
      this.db
        .prepare("UPDATE conversations SET last_customer_at = ?, updated_at = ?, unread = unread + ? WHERE id = ?")
        .run(now, now, flags.unread ? 1 : 0, conversationId);
    }
    if (flags.business) {
      this.db
        .prepare("UPDATE conversations SET last_business_at = ?, updated_at = ? WHERE id = ?")
        .run(now, now, conversationId);
    }
    if (!flags.customer && !flags.business) {
      this.db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
    }
  }

  private toSummary(row: ConversationRow): ConversationSummary {
    const followUp = evaluateFollowUp({
      lastCustomerAt: row.last_customer_at ? Date.parse(row.last_customer_at) : null,
      lastBusinessAt: row.last_business_at ? Date.parse(row.last_business_at) : null,
      now: this.clock.now().getTime(),
      followUpAfterMs: this.config.followUpAfterMinutes * 60 * 1000,
    });
    const last = this.db
      .prepare(
        "SELECT body FROM messages WHERE conversation_id = ? AND status != 'discarded' ORDER BY created_at DESC LIMIT 1",
      )
      .get(row.id) as { body: string } | undefined;
    const drafts = this.db
      .prepare("SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ? AND status = 'draft'")
      .get(row.id) as { count: number };

    return {
      id: row.id,
      phone: row.phone,
      name: row.name,
      language: row.language,
      assistantPaused: row.assistant_paused === 1,
      lastCustomerAt: row.last_customer_at,
      lastBusinessAt: row.last_business_at,
      followUpDue: followUp.due,
      windowOpen: followUp.windowOpen,
      windowClosesAt: followUp.windowClosesAt ? new Date(followUp.windowClosesAt).toISOString() : null,
      preview: last?.body ?? "",
      pendingDrafts: drafts.count,
      unread: row.unread,
      updatedAt: row.updated_at,
    };
  }

  listLeads(): Lead[] {
    return (this.db.prepare("SELECT * FROM leads ORDER BY updated_at DESC").all() as LeadRow[]).map(mapLead);
  }

  resetAll(): void {
    this.db.exec(`
      DELETE FROM crm_deliveries;
      DELETE FROM leads;
      DELETE FROM messages;
      DELETE FROM conversations;
      DELETE FROM processed_events;
      DELETE FROM settings;
    `);
    this.limiter.reset();
    this.clock.reset();
  }
}

export { ConversationStore as DemoStore };
