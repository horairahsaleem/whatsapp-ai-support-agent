import crypto from "node:crypto";
import type { ConversationStore } from "./store.js";

interface SeedMessage {
  sender: "customer" | "assistant" | "owner" | "system";
  body: string;
  hoursAgo: number;
  imageSku?: string;
  status?: "received" | "sent" | "draft";
  agentMode?: "offline";
}

interface SeedChat {
  phone: string;
  name: string;
  language: "en" | "ur-Latn";
  paused?: boolean;
  leadStage: "new" | "qualified" | "handed_off";
  leadIntent: string;
  leadNotes: string;
  productSku?: string;
  score: number;
  messages: SeedMessage[];
}

const CHATS: SeedChat[] = [
  {
    phone: "15550101001",
    name: "Amina Rahman",
    language: "en",
    leadStage: "new",
    leadIntent: "inquiry",
    leadNotes: "Asked about the Stoneware Mug and requested an image.",
    productSku: "ST-MUG-01",
    score: 48,
    messages: [
      { sender: "customer", body: "Hi, do you have the Stoneware Mug?", hoursAgo: 3.1, status: "received" },
      {
        sender: "assistant",
        body: "Stoneware Mug is $28. A 300 ml stoneware mug with a matte glaze. 14 are in stock.",
        hoursAgo: 3.05,
        agentMode: "offline",
      },
      { sender: "customer", body: "Can you send a photo?", hoursAgo: 2.2, status: "received" },
      {
        sender: "assistant",
        body: "Stoneware Mug is $28. A 300 ml stoneware mug with a matte glaze. 14 are in stock. I attached the catalogue image in this chat.",
        hoursAgo: 2.1,
        imageSku: "ST-MUG-01",
        agentMode: "offline",
      },
    ],
  },
  {
    phone: "15550101002",
    name: "Bilal Khan",
    language: "ur-Latn",
    leadStage: "new",
    leadIntent: "inquiry",
    leadNotes: "Roman Urdu price question about the serving bowl.",
    productSku: "ST-BWL-02",
    score: 44,
    messages: [
      {
        sender: "customer",
        body: "Assalam o alaikum, Serving Bowl kitne ka hai?",
        hoursAgo: 0.4,
        status: "received",
      },
      {
        sender: "assistant",
        body: "Wa alaikum assalam. Serving Bowl ki qeemat $46 hai. Phal, roti ya shared meal ke liye wide serving bowl. 6 pieces stock mein hain.",
        hoursAgo: 0.35,
        agentMode: "offline",
      },
    ],
  },
  {
    phone: "15550101003",
    name: "Sara Malik",
    language: "en",
    leadStage: "new",
    leadIntent: "inquiry",
    leadNotes: "Asked what is included in the Table Gift Set.",
    productSku: "ST-GFT-06",
    score: 58,
    messages: [
      { sender: "customer", body: "What is in the Table Gift Set?", hoursAgo: 0.3, status: "received" },
      {
        sender: "assistant",
        body: "The Table Gift Set is $84. It includes two stoneware mugs and two dinner plates, boxed. 4 are in stock.",
        hoursAgo: 0.2,
        status: "draft",
        agentMode: "offline",
      },
    ],
  },
  {
    phone: "15550101004",
    name: "Omar Hussain",
    language: "en",
    paused: true,
    leadStage: "handed_off",
    leadIntent: "handoff",
    leadNotes: "Customer asked to speak with an operator about a cracked plate.",
    productSku: "ST-PLT-04",
    score: 61,
    messages: [
      {
        sender: "customer",
        body: "The dinner plate arrived with a hairline crack. I want to talk to a person.",
        hoursAgo: 1.2,
        status: "received",
      },
      {
        sender: "assistant",
        body: "Understood. I am handing this chat to an operator, and the assistant will pause here.",
        hoursAgo: 1.15,
        agentMode: "offline",
      },
      {
        sender: "system",
        body: "The assistant handed this chat to an operator and paused.",
        hoursAgo: 1.14,
      },
      {
        sender: "owner",
        body: "Omar, sorry about the plate. I will arrange a replacement today.",
        hoursAgo: 1.0,
      },
      {
        sender: "system",
        body: "Operator takeover: the assistant is paused in this chat until it is resumed.",
        hoursAgo: 0.99,
      },
    ],
  },
  {
    phone: "15550101005",
    name: "Noor Fatima",
    language: "ur-Latn",
    leadStage: "qualified",
    leadIntent: "purchase",
    leadNotes: "Wants 12 Stoneware Mugs for a family event.",
    productSku: "ST-MUG-01",
    score: 86,
    messages: [
      {
        sender: "customer",
        body: "Main event ke liye 12 Stoneware Mugs order karna chahti hoon.",
        hoursAgo: 0.8,
        status: "received",
      },
      {
        sender: "assistant",
        body: "Stoneware Mug ki qeemat $28 hai. 300 ml stoneware mug, matte glaze ke saath. 14 pieces stock mein hain. Maine isay qualified lead mark kar diya hai.",
        hoursAgo: 0.75,
        agentMode: "offline",
      },
    ],
  },
  {
    phone: "15550101006",
    name: "Hana Yusuf",
    language: "en",
    leadStage: "new",
    leadIntent: "inquiry",
    leadNotes: "Asked about the planter yesterday. The 24-hour window has closed.",
    productSku: "ST-PLN-05",
    score: 40,
    messages: [
      { sender: "customer", body: "Is the Planter still available?", hoursAgo: 26, status: "received" },
      {
        sender: "assistant",
        body: "Planter is $38. A small planter with a drainage hole and saucer. 9 are in stock.",
        hoursAgo: 25.8,
        agentMode: "offline",
      },
    ],
  },
];

export function seedSampleData(store: ConversationStore): void {
  const now = store.clock.now().getTime();

  for (const chat of CHATS) {
    const conversationId = crypto.randomUUID();
    const createdAt = new Date(now - chat.messages[0].hoursAgo * 3600_000).toISOString();
    const lastCustomer = [...chat.messages].reverse().find((message) => message.sender === "customer");
    const lastBusiness = [...chat.messages]
      .reverse()
      .find((message) => message.sender === "assistant" || message.sender === "owner");
    const updatedAt = new Date(now - chat.messages[chat.messages.length - 1].hoursAgo * 3600_000).toISOString();

    store.db
      .prepare(
        `INSERT INTO conversations (id, phone, name, language, assistant_paused, last_customer_at, last_business_at, unread, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        conversationId,
        chat.phone,
        chat.name,
        chat.language,
        chat.paused ? 1 : 0,
        lastCustomer ? new Date(now - lastCustomer.hoursAgo * 3600_000).toISOString() : null,
        lastBusiness && lastBusiness.status !== "draft"
          ? new Date(now - lastBusiness.hoursAgo * 3600_000).toISOString()
          : null,
        createdAt,
        updatedAt,
      );

    for (const message of chat.messages) {
      store.db
        .prepare(
          `INSERT INTO messages (id, conversation_id, sender, body, image_sku, status, wa_message_id, tool_trace, agent_mode, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          conversationId,
          message.sender,
          message.body,
          message.imageSku ?? null,
          message.status ?? "sent",
          message.sender === "customer" ? `wamid.seed.${crypto.randomUUID()}` : null,
          message.agentMode ?? null,
          new Date(now - message.hoursAgo * 3600_000).toISOString(),
        );
    }

    store.db
      .prepare(
        `INSERT INTO leads (id, conversation_id, customer_name, phone, stage, intent, product_sku, notes, score, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        conversationId,
        chat.name,
        chat.phone,
        chat.leadStage,
        chat.leadIntent,
        chat.productSku ?? null,
        chat.leadNotes,
        chat.score,
        createdAt,
        updatedAt,
      );
  }
}

export function ensureSeeded(store: ConversationStore): void {
  const count = store.db.prepare("SELECT COUNT(*) AS count FROM conversations").get() as { count: number };
  if (count.count === 0) {
    seedSampleData(store);
  }
}

export { seedSampleData as seedDemoData };
