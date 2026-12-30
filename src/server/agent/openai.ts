import OpenAI from "openai";
import type { ToolTrace } from "../../shared/types.js";
import { CATALOGUE, SHOP_NAME } from "../catalogue.js";
import { detectLanguage } from "../rules.js";
import { runTool, TOOL_DEFINITIONS, type ToolContext } from "../tools.js";
import type { AgentReply } from "./offline.js";

const SYSTEM_PROMPT = `You are the WhatsApp customer assistant for ${SHOP_NAME}, a fictional home-goods shop.
Rules:
- Reply only. Never start a conversation.
- Use tools for catalogue, stock, product images, lead qualification, and human handoff.
- Never invent prices or stock. The catalogue is: ${CATALOGUE.map((item) => `${item.name} (${item.sku}) $${item.priceUsd}, stock ${item.stock}`).join("; ")}.
- Keep replies short enough for WhatsApp.
- Match the customer's language. If they write Roman Urdu, reply in Roman Urdu.
- This is a demo. Never claim a real message was sent on WhatsApp.
- If the customer wants a person, a complaint handled, or something outside the catalogue, hand off to a human.`;

export async function runOpenAiAgent(
  customerText: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  context: ToolContext,
  apiKey: string,
  model: string,
): Promise<AgentReply> {
  const client = new OpenAI({ apiKey });
  const language = detectLanguage(customerText);
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    {
      role: "user",
      content: `${customerText}\n\nDetected language: ${language === "ur-Latn" ? "Roman Urdu" : "English"}`,
    },
  ];

  const toolTrace: ToolTrace[] = [];
  let imageSku: string | null = null;
  let handoff = false;

  for (let step = 0; step < 6; step += 1) {
    const completion = await client.chat.completions.create({
      model,
      messages,
      tools: TOOL_DEFINITIONS,
      temperature: 0.3,
    });

    const choice = completion.choices[0]?.message;
    if (!choice) {
      break;
    }

    if (choice.tool_calls && choice.tool_calls.length > 0) {
      messages.push({
        role: "assistant",
        content: choice.content ?? "",
        tool_calls: choice.tool_calls,
      });

      for (const call of choice.tool_calls) {
        if (call.type !== "function") continue;
        const args = safeParse(call.function.arguments);
        const result = await runTool(call.function.name, args, context);
        toolTrace.push(result.trace);
        if (result.imageSku) imageSku = result.imageSku;
        if (result.handoff) handoff = true;
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result.trace.result),
        });
      }
      continue;
    }

    return {
      text: choice.content?.trim() || fallbackText(language),
      imageSku,
      toolTrace,
      agentMode: "openai",
      handoff,
    };
  }

  return {
    text: fallbackText(language),
    imageSku,
    toolTrace,
    agentMode: "openai",
    handoff,
  };
}

function safeParse(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function fallbackText(language: "en" | "ur-Latn"): string {
  return language === "ur-Latn"
    ? "Main abhi is message ka jawab nahi de saka. Owner se baat karni ho to bata dein."
    : "I could not complete that reply. If you want the owner, say so and I will hand the chat over.";
}
