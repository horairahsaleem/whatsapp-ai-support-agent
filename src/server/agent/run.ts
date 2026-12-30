import type { AgentMode } from "../../shared/types.js";
import type { ToolContext } from "../tools.js";
import { runOfflineAgent, type AgentReply } from "./offline.js";
import { runOpenAiAgent } from "./openai.js";

export function resolveAgentMode(apiKey: string): AgentMode {
  return apiKey.trim() ? "openai" : "offline";
}

export async function runAgent(options: {
  customerText: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  context: ToolContext;
  apiKey: string;
  model: string;
}): Promise<AgentReply> {
  if (!options.apiKey.trim()) {
    return runOfflineAgent(options.customerText, options.context);
  }

  try {
    return await runOpenAiAgent(
      options.customerText,
      options.history,
      options.context,
      options.apiKey,
      options.model,
    );
  } catch {
    const fallback = await runOfflineAgent(options.customerText, options.context);
    return {
      ...fallback,
      text: `${fallback.text} (The model was unavailable, so this reply used the local fallback agent.)`,
    };
  }
}
