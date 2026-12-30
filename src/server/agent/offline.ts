import type { Language, ToolTrace } from "../../shared/types.js";
import { findProduct, getProduct, searchCatalogue } from "../catalogue.js";
import { detectLanguage } from "../rules.js";
import { runTool, type ToolContext } from "../tools.js";

export interface AgentReply {
  text: string;
  imageSku: string | null;
  toolTrace: ToolTrace[];
  agentMode: "openai" | "offline";
  handoff: boolean;
}

function includesAny(text: string, words: string[]): boolean {
  return words.some((word) => text.includes(word));
}

export async function runOfflineAgent(
  customerText: string,
  context: ToolContext,
): Promise<AgentReply> {
  const language = detectLanguage(customerText);
  const text = customerText.toLowerCase();
  const toolTrace: ToolTrace[] = [];
  let imageSku: string | null = null;
  let handoff = false;

  const wantsHuman = includesAny(text, [
    "owner",
    "human",
    "manager",
    "person",
    "insan",
    "complaint",
    "shikayat",
    "baat karni",
    "baat karo",
  ]);
  const wantsImage = includesAny(text, ["photo", "picture", "image", "tasveer", "pic", "dikhao"]);
  const wantsLead = includesAny(text, [
    "order",
    "buy",
    "purchase",
    "wedding",
    "shaadi",
    "bulk",
    "wholesale",
    "pieces",
    "event",
    "lena",
    "chahiye",
    "book",
  ]);
  const wantsStock = includesAny(text, ["stock", "available", "left", "mojood", "hai kya"]);
  const wantsCatalogue = includesAny(text, [
    "price",
    "cost",
    "catalogue",
    "catalog",
    "product",
    "kitna",
    "kitne",
    "qeemat",
    "daam",
    "kya hai",
    "menu",
  ]);
  const isGreeting = includesAny(text, ["hi", "hello", "hey", "salam", "assalam", "aoa", "adaab"]);

  const product = findProduct(text) ?? searchCatalogue(text).find((item) =>
    item.aliases.some((alias) => text.includes(alias)),
  );

  if (wantsHuman) {
    const result = await runTool("hand_off_to_human", { reason: customerText }, context);
    toolTrace.push(result.trace);
    handoff = true;
    return {
      text:
        language === "ur-Latn"
          ? "Theek hai. Main owner ko yeh chat de raha hoon. Woh yahan se continue karenge."
          : "Understood. I am handing this chat to the shop owner, and the assistant will pause here.",
      imageSku,
      toolTrace,
      agentMode: "offline",
      handoff,
    };
  }

  if (product) {
    const search = await runTool("search_catalogue", { query: product.name }, context);
    const stock = await runTool("check_stock", { sku: product.sku }, context);
    toolTrace.push(search.trace, stock.trace);

    if (wantsImage) {
      const image = await runTool("send_product_image", { sku: product.sku }, context);
      toolTrace.push(image.trace);
      imageSku = image.imageSku ?? null;
    }

    if (wantsLead) {
      const lead = await runTool(
        "qualify_lead",
        {
          intent: "purchase",
          productSku: product.sku,
          notes: customerText,
          score: 82,
        },
        context,
      );
      toolTrace.push(lead.trace);
    }

    return {
      text: composeProductReply(language, product.sku, wantsImage, wantsLead, wantsStock || wantsCatalogue),
      imageSku,
      toolTrace,
      agentMode: "offline",
      handoff,
    };
  }

  if (wantsCatalogue || wantsStock) {
    const search = await runTool("search_catalogue", { query: customerText }, context);
    toolTrace.push(search.trace);
    return {
      text:
        language === "ur-Latn"
          ? "Cedar & Clay mein Cedar Mug $28, Clay Serving Bowl $46, Wick Bud Vase $32, Hearth Dinner Plate $24, Loom Planter $38, aur Hearth Gift Set $84 hai. Kaunsi cheez ki detail chahiye?"
          : "Cedar & Clay currently lists the Cedar Mug at $28, Clay Serving Bowl at $46, Wick Bud Vase at $32, Hearth Dinner Plate at $24, Loom Planter at $38, and Hearth Gift Set at $84. Which piece should I check?",
      imageSku,
      toolTrace,
      agentMode: "offline",
      handoff,
    };
  }

  if (wantsLead) {
    const lead = await runTool(
      "qualify_lead",
      { intent: "purchase", notes: customerText, score: 74 },
      context,
    );
    toolTrace.push(lead.trace);
    return {
      text:
        language === "ur-Latn"
          ? "Shukriya. Maine aapki request lead pipeline mein qualified mark kar di hai. Kaunsa piece aur kitni quantity chahiye?"
          : "Thank you. I have marked this as a qualified lead. Which piece and quantity do you need?",
      imageSku,
      toolTrace,
      agentMode: "offline",
      handoff,
    };
  }

  if (isGreeting) {
    return {
      text:
        language === "ur-Latn"
          ? "Wa alaikum assalam! Cedar & Clay mein aapka khush amdeed. Mug, bowl, plate, vase, planter, ya gift set ke baare mein pooch sakte hain."
          : "Hello, and welcome to Cedar & Clay. I can help with mugs, bowls, plates, vases, planters, and the gift set.",
      imageSku,
      toolTrace,
      agentMode: "offline",
      handoff,
    };
  }

  return {
    text:
      language === "ur-Latn"
        ? "Main catalogue, stock, product tasveer, order, ya owner se baat mein madad kar sakta hoon. Aap kya dekhna chahte hain?"
        : "I can help with the catalogue, stock, a product photo, an order, or a handoff to the owner. What would you like to look at?",
    imageSku,
    toolTrace,
    agentMode: "offline",
    handoff,
  };
}

function composeProductReply(
  language: Language,
  sku: string,
  wantsImage: boolean,
  wantsLead: boolean,
  _askedDetails: boolean,
): string {
  const product = getProduct(sku);
  if (!product) {
    return language === "ur-Latn" ? "Yeh product catalogue mein nahi mila." : "I could not find that product.";
  }

  const stockLine =
    product.stock > 0
      ? language === "ur-Latn"
        ? `${product.stock} pieces stock mein hain.`
        : `${product.stock} are in stock.`
      : language === "ur-Latn"
        ? "Yeh piece abhi stock mein nahi hai."
        : "This piece is currently out of stock.";

  if (language === "ur-Latn") {
    const imageLine = wantsImage ? " Sample tasveer is chat mein laga di hai." : "";
    const leadLine = wantsLead ? " Maine isay qualified lead mark kar diya hai." : "";
    return `${product.name} ki qeemat $${product.priceUsd} hai. ${product.summaryUr} ${stockLine}${imageLine}${leadLine}`;
  }

  const imageLine = wantsImage ? " I attached a sample photo in this chat." : "";
  const leadLine = wantsLead ? " I marked this as a qualified lead." : "";
  return `${product.name} is $${product.priceUsd}. ${product.summary} ${stockLine}${imageLine}${leadLine}`;
}
