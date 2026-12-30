export type ReplyMode = "auto" | "draft";
export type AgentMode = "openai" | "offline";
export type ChannelMode = "sandbox" | "cloud";
export type MessageSender = "customer" | "assistant" | "owner" | "system";
export type MessageStatus = "received" | "sent" | "draft" | "discarded";
export type LeadStage = "new" | "qualified" | "handed_off" | "won" | "lost";
export type Language = "en" | "ur-Latn";

export interface Product {
  sku: string;
  name: string;
  priceUsd: number;
  stock: number;
  summary: string;
  summaryUr: string;
  imagePath: string;
  aliases: string[];
}

export interface ToolTrace {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
}

export interface Message {
  id: string;
  conversationId: string;
  sender: MessageSender;
  body: string;
  imageSku: string | null;
  status: MessageStatus;
  waMessageId: string | null;
  toolTrace: ToolTrace[];
  agentMode: AgentMode | null;
  createdAt: string;
}

export interface Lead {
  id: string;
  conversationId: string;
  customerName: string;
  phone: string;
  stage: LeadStage;
  intent: string;
  productSku: string | null;
  notes: string;
  score: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  phone: string;
  name: string;
  language: Language;
  assistantPaused: boolean;
  lastCustomerAt: string | null;
  lastBusinessAt: string | null;
  followUpDue: boolean;
  windowOpen: boolean;
  windowClosesAt: string | null;
  preview: string;
  pendingDrafts: number;
  unread: number;
  updatedAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: Message[];
  lead: Lead | null;
}

export interface CrmDelivery {
  id: string;
  leadId: string;
  status: "delivered" | "skipped" | "failed";
  destination: string;
  payload: unknown;
  error: string | null;
  createdAt: string;
}

export interface AppState {
  productName: string;
  channelMode: ChannelMode;
  agentMode: AgentMode;
  replyMode: ReplyMode;
  now: string;
  clockOffsetMs: number;
  followUpAfterMinutes: number;
  conversations: ConversationSummary[];
  leads: Lead[];
  catalogue: Product[];
  lastCrmDelivery: CrmDelivery | null;
  notice: string;
}
