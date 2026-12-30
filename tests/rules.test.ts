import { describe, expect, it } from "vitest";
import { canAssistantReply, evaluateFollowUp } from "../src/server/rules.js";
import { createTestRuntime, postCustomer, postOwner } from "./helpers.js";

describe("reply-only rule", () => {
  it("blocks the assistant from starting a conversation", () => {
    const gate = canAssistantReply({
      hasCustomerMessage: false,
      assistantPaused: false,
      windowOpen: false,
    });
    expect(gate.allowed).toBe(false);
    expect(gate.reason).toMatch(/Reply-only/);
  });

  it("does not let the store send a proactive assistant message", () => {
    const runtime = createTestRuntime();
    runtime.store.db
      .prepare(
        `INSERT INTO conversations (id, phone, name, language, assistant_paused, unread, created_at, updated_at)
         VALUES ('c1', '15550101001', 'Amina Rahman', 'en', 0, 0, ?, ?)`,
      )
      .run(runtime.clock.now().toISOString(), runtime.clock.now().toISOString());

    const result = runtime.store.attemptProactiveSend("c1", "Hello, just checking in");
    expect(result.allowed).toBe(false);
    const messages = runtime.store.db.prepare("SELECT * FROM messages").all();
    expect(messages).toHaveLength(0);
  });
});

describe("follow-up rule", () => {
  const hour = 60 * 60 * 1000;

  it("marks a chat due when the business sent last, the customer is quiet, and the window is open", () => {
    const now = Date.parse("2026-04-12T12:00:00.000Z");
    const result = evaluateFollowUp({
      lastCustomerAt: now - 3 * hour,
      lastBusinessAt: now - 2 * hour,
      now,
      followUpAfterMs: 45 * 60 * 1000,
    });
    expect(result.due).toBe(true);
    expect(result.windowOpen).toBe(true);
  });

  it("does not mark a follow-up when the customer spoke last", () => {
    const now = Date.parse("2026-04-12T12:00:00.000Z");
    const result = evaluateFollowUp({
      lastCustomerAt: now - 30 * 60 * 1000,
      lastBusinessAt: now - 2 * hour,
      now,
      followUpAfterMs: 45 * 60 * 1000,
    });
    expect(result.due).toBe(false);
  });

  it("does not mark a follow-up after the 24-hour window closes", () => {
    const now = Date.parse("2026-04-12T12:00:00.000Z");
    const result = evaluateFollowUp({
      lastCustomerAt: now - 26 * hour,
      lastBusinessAt: now - 25 * hour,
      now,
      followUpAfterMs: 45 * 60 * 1000,
    });
    expect(result.due).toBe(false);
    expect(result.windowOpen).toBe(false);
  });
});

describe("owner takeover", () => {
  it("pauses the assistant after an owner reply and stays quiet on the next customer message", async () => {
    const runtime = createTestRuntime();
    await postCustomer(runtime, {
      phone: "15550101004",
      name: "Omar Hussain",
      text: "Hi, do you have the Stoneware Mug?",
      id: "wamid.1",
    });

    const afterFirst = runtime.store.listConversations()[0];
    expect(afterFirst.assistantPaused).toBe(false);

    await postOwner(runtime, {
      phone: "15550101004",
      text: "I will take this chat from here.",
      id: "wamid.owner.1",
    });

    const paused = runtime.store.listConversations()[0];
    expect(paused.assistantPaused).toBe(true);

    await postCustomer(runtime, {
      phone: "15550101004",
      name: "Omar Hussain",
      text: "Can you send a photo?",
      id: "wamid.2",
    });

    const detail = runtime.store.getConversation(paused.id);
    const assistantMessages = detail?.messages.filter((message) => message.sender === "assistant") ?? [];
    expect(assistantMessages).toHaveLength(1);
    expect(detail?.messages.some((message) => message.body.includes("Operator takeover"))).toBe(true);

    runtime.store.resumeAssistant(paused.id);
    expect(runtime.store.getConversation(paused.id)?.assistantPaused).toBe(false);
  });
});
