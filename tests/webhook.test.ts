import { describe, expect, it } from "vitest";
import { createTestRuntime, postCustomer } from "./helpers.js";

describe("webhook processing", () => {
  it("is idempotent for a repeated WhatsApp message id", async () => {
    const runtime = createTestRuntime();
    const first = await postCustomer(runtime, {
      phone: "15550101001",
      name: "Amina Rahman",
      text: "Hi",
      id: "wamid.same",
    });
    const second = await postCustomer(runtime, {
      phone: "15550101001",
      name: "Amina Rahman",
      text: "Hi",
      id: "wamid.same",
    });

    expect(first.status).toBe(200);
    expect(second.body).toMatchObject({ results: [{ duplicate: true }] });
    const customerMessages = runtime.store.db
      .prepare("SELECT * FROM messages WHERE sender = 'customer'")
      .all();
    expect(customerMessages).toHaveLength(1);
  });

  it("stores a draft instead of sending when draft mode is on", async () => {
    const runtime = createTestRuntime();
    runtime.store.setReplyMode("draft");
    await postCustomer(runtime, {
      phone: "15550101003",
      name: "Sara Malik",
      text: "What is the price of the Stoneware Mug?",
      id: "wamid.draft.1",
    });

    const conversation = runtime.store.listConversations()[0];
    const detail = runtime.store.getConversation(conversation.id);
    expect(detail?.messages.some((message) => message.status === "draft")).toBe(true);
    expect(detail?.lastBusinessAt).toBeNull();
  });

  it("rate limits a burst of messages from the same phone", async () => {
    const runtime = createTestRuntime();
    for (let index = 0; index < 4; index += 1) {
      await postCustomer(runtime, {
        phone: "15550101002",
        name: "Bilal Khan",
        text: `Message ${index}`,
        id: `wamid.rate.${index}`,
      });
    }

    const conversation = runtime.store.listConversations()[0];
    const detail = runtime.store.getConversation(conversation.id);
    expect(detail?.messages.some((message) => message.body.includes("Rate limit"))).toBe(true);
  });

  it("answers a Roman Urdu catalogue question in offline mode", async () => {
    const runtime = createTestRuntime();
    await postCustomer(runtime, {
      phone: "15550101002",
      name: "Bilal Khan",
      text: "Assalam o alaikum, Stoneware Mug kitne ka hai?",
      id: "wamid.ur.1",
    });

    const conversation = runtime.store.listConversations()[0];
    const detail = runtime.store.getConversation(conversation.id);
    const reply = detail?.messages.find((message) => message.sender === "assistant");
    expect(reply?.agentMode).toBe("offline");
    expect(reply?.body).toMatch(/qeemat|\$28/);
  });

  it("keeps only the latest draft when a newer customer message arrives", async () => {
    const runtime = createTestRuntime();
    runtime.store.setReplyMode("draft");
    await postCustomer(runtime, {
      phone: "15550101003",
      name: "Sara Malik",
      text: "What is the price of the Table Gift Set?",
      id: "wamid.draft.old",
    });
    await postCustomer(runtime, {
      phone: "15550101003",
      name: "Sara Malik",
      text: "What is the price of the Planter?",
      id: "wamid.draft.new",
    });

    const conversation = runtime.store.listConversations()[0];
    const detail = runtime.store.getConversation(conversation.id);
    const drafts = detail?.messages.filter((message) => message.status === "draft") ?? [];
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.body).toMatch(/Planter/);
  });

  it("does not transcribe voice notes", async () => {
    const runtime = createTestRuntime();
    await postCustomer(runtime, {
      phone: "15550101001",
      name: "Amina Rahman",
      text: "",
      id: "wamid.audio.1",
      kind: "audio",
    });

    const conversation = runtime.store.listConversations()[0];
    const detail = runtime.store.getConversation(conversation.id);
    expect(detail?.messages.some((message) => message.body.includes("not transcribed"))).toBe(true);
    expect(detail?.messages.some((message) => message.sender === "assistant")).toBe(false);
  });
});
