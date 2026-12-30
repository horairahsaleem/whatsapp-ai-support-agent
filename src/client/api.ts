import type { AppState, ConversationDetail, LeadStage, ReplyMode } from "../shared/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

export const api = {
  state: () => request<AppState>("/api/state"),
  conversation: (id: string) => request<ConversationDetail>(`/api/conversations/${id}`),
  setReplyMode: (mode: ReplyMode) =>
    request<AppState>("/api/settings/reply-mode", { method: "POST", body: JSON.stringify({ mode }) }),
  advanceClock: (hours: number) =>
    request<AppState>("/api/clock/advance", { method: "POST", body: JSON.stringify({ hours }) }),
  reset: () => request<AppState>("/api/demo/reset", { method: "POST", body: "{}" }),
  inbound: (payload: { phone: string; name: string; text: string; kind?: "text" | "audio" }) =>
    request<{ state: AppState }>("/api/demo/inbound", { method: "POST", body: JSON.stringify(payload) }),
  ownerMessage: (id: string, text: string) =>
    request<ConversationDetail>(`/api/conversations/${id}/owner-message`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  resume: (id: string) =>
    request<ConversationDetail>(`/api/conversations/${id}/resume`, { method: "POST", body: "{}" }),
  approveDraft: (id: string, messageId: string, text: string) =>
    request<ConversationDetail>(`/api/conversations/${id}/drafts/${messageId}/approve`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  discardDraft: (id: string, messageId: string) =>
    request<ConversationDetail>(`/api/conversations/${id}/drafts/${messageId}/discard`, {
      method: "POST",
      body: "{}",
    }),
  setLeadStage: (id: string, stage: LeadStage) =>
    request(`/api/leads/${id}/stage`, { method: "POST", body: JSON.stringify({ stage }) }),
};
