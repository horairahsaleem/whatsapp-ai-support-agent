import type { LeadStage, ToolTrace } from "../shared/types.js";
import { CATALOGUE, findProduct, getProduct, searchCatalogue } from "./catalogue.js";

export interface ToolContext {
  conversationId: string;
  customerName: string;
  phone: string;
  qualifyLead: (input: {
    intent: string;
    productSku: string | null;
    notes: string;
    score: number;
  }) => Promise<{ stage: LeadStage; leadId: string }>;
  handOff: (reason: string) => void;
}

export interface ToolResult {
  trace: ToolTrace;
  imageSku?: string;
  handoff?: boolean;
}

export const TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "search_catalogue",
      description: "Search the sample catalogue by product name, SKU, or customer wording.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Customer wording or product name" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "check_stock",
      description: "Check current stock for a catalogue SKU.",
      parameters: {
        type: "object",
        properties: {
          sku: { type: "string" },
        },
        required: ["sku"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "send_product_image",
      description: "Attach a catalogue product image to the reply. In sandbox mode the image stays in the console.",
      parameters: {
        type: "object",
        properties: {
          sku: { type: "string" },
        },
        required: ["sku"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "qualify_lead",
      description: "Record a qualified lead when the customer wants to buy, order in quantity, or plan an event.",
      parameters: {
        type: "object",
        properties: {
          intent: { type: "string" },
          productSku: { type: "string" },
          notes: { type: "string" },
          score: { type: "number" },
        },
        required: ["intent", "notes", "score"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "hand_off_to_human",
      description: "Pause the assistant and hand the chat to a human operator.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string" },
        },
        required: ["reason"],
      },
    },
  },
];

export async function runTool(
  name: string,
  args: Record<string, unknown>,
  context: ToolContext,
): Promise<ToolResult> {
  if (name === "search_catalogue") {
    const query = String(args.query ?? "");
    const products = searchCatalogue(query).map((product) => ({
      sku: product.sku,
      name: product.name,
      priceUsd: product.priceUsd,
      stock: product.stock,
      summary: product.summary,
    }));
    return { trace: { name, args, result: products } };
  }

  if (name === "check_stock") {
    const sku = String(args.sku ?? "");
    const product = getProduct(sku) ?? findProduct(sku);
    const result = product
      ? { sku: product.sku, name: product.name, stock: product.stock, inStock: product.stock > 0 }
      : { error: "Unknown product" };
    return { trace: { name, args, result } };
  }

  if (name === "send_product_image") {
    const sku = String(args.sku ?? "");
    const product = getProduct(sku) ?? findProduct(sku);
    if (!product) {
      return { trace: { name, args, result: { error: "Unknown product" } } };
    }
    return {
      trace: {
        name,
        args,
        result: { sku: product.sku, name: product.name, imagePath: product.imagePath },
      },
      imageSku: product.sku,
    };
  }

  if (name === "qualify_lead") {
    const productSku = args.productSku ? String(args.productSku) : null;
    const qualified = await context.qualifyLead({
      intent: String(args.intent ?? "purchase"),
      productSku,
      notes: String(args.notes ?? ""),
      score: Number(args.score ?? 70),
    });
    return { trace: { name, args, result: qualified } };
  }

  if (name === "hand_off_to_human") {
    const reason = String(args.reason ?? "Customer asked for a person");
    context.handOff(reason);
    return {
      trace: { name, args, result: { paused: true, reason } },
      handoff: true,
    };
  }

  return { trace: { name, args, result: { error: "Unknown tool", catalogueSize: CATALOGUE.length } } };
}
