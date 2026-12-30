import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type {
  AgentMode,
  CrmDelivery,
  Language,
  Lead,
  LeadStage,
  Message,
  MessageSender,
  MessageStatus,
  ReplyMode,
  ToolTrace,
} from "../shared/types.js";

export interface ConversationRow {
  id: string;
  phone: string;
  name: string;
  language: Language;
  assistant_paused: number;
  last_customer_at: string | null;
  last_business_at: string | null;
  unread: number;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender: MessageSender;
  body: string;
  image_sku: string | null;
  status: MessageStatus;
  wa_message_id: string | null;
  tool_trace: string;
  agent_mode: AgentMode | null;
  created_at: string;
}

export interface LeadRow {
  id: string;
  conversation_id: string;
  customer_name: string;
  phone: string;
  stage: LeadStage;
  intent: string;
  product_sku: string | null;
  notes: string;
  score: number;
  created_at: string;
  updated_at: string;
}

export function openDatabase(databasePath: string): Database.Database {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      language TEXT NOT NULL,
      assistant_paused INTEGER NOT NULL DEFAULT 0,
      last_customer_at TEXT,
      last_business_at TEXT,
      unread INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      image_sku TEXT,
      status TEXT NOT NULL,
      wa_message_id TEXT,
      tool_trace TEXT NOT NULL DEFAULT '[]',
      agent_mode TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id)
    );

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      stage TEXT NOT NULL,
      intent TEXT NOT NULL,
      product_sku TEXT,
      notes TEXT NOT NULL,
      score INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id)
    );

    CREATE TABLE IF NOT EXISTS processed_events (
      event_id TEXT PRIMARY KEY,
      received_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crm_deliveries (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      status TEXT NOT NULL,
      destination TEXT NOT NULL,
      payload TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

export function getSetting(db: Database.Database, key: string, fallback: string): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? fallback;
}

export function setSetting(db: Database.Database, key: string, value: string): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function getReplyMode(db: Database.Database): ReplyMode {
  return getSetting(db, "reply_mode", "auto") === "draft" ? "draft" : "auto";
}

export function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    sender: row.sender,
    body: row.body,
    imageSku: row.image_sku,
    status: row.status,
    waMessageId: row.wa_message_id,
    toolTrace: JSON.parse(row.tool_trace) as ToolTrace[],
    agentMode: row.agent_mode,
    createdAt: row.created_at,
  };
}

export function mapLead(row: LeadRow): Lead {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    customerName: row.customer_name,
    phone: row.phone,
    stage: row.stage,
    intent: row.intent,
    productSku: row.product_sku,
    notes: row.notes,
    score: row.score,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapDelivery(row: {
  id: string;
  lead_id: string;
  status: CrmDelivery["status"];
  destination: string;
  payload: string;
  error: string | null;
  created_at: string;
}): CrmDelivery {
  return {
    id: row.id,
    leadId: row.lead_id,
    status: row.status,
    destination: row.destination,
    payload: JSON.parse(row.payload) as unknown,
    error: row.error,
    createdAt: row.created_at,
  };
}
