export interface InboundText {
  phone: string;
  name: string;
  text: string;
  waMessageId: string;
  kind: "text" | "image" | "audio" | "unsupported";
}

export interface OwnerEcho {
  phone: string;
  text: string;
  waMessageId: string;
}

export function buildCustomerPayload(input: {
  phone: string;
  name: string;
  text: string;
  waMessageId: string;
  kind?: "text" | "image" | "audio";
  timestamp?: number;
}): unknown {
  const kind = input.kind ?? "text";
  const message: Record<string, unknown> = {
    from: input.phone,
    id: input.waMessageId,
    timestamp: String(input.timestamp ?? Math.floor(Date.now() / 1000)),
    type: kind,
  };
  if (kind === "text") message.text = { body: input.text };
  if (kind === "image") message.image = { caption: input.text, mime_type: "image/jpeg" };
  if (kind === "audio") message.audio = { mime_type: "audio/ogg", voice: true };

  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "DEMO_WABA_ID",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "15550001111",
                phone_number_id: "DEMO_PHONE_NUMBER_ID",
              },
              contacts: [{ profile: { name: input.name }, wa_id: input.phone }],
              messages: [message],
            },
          },
        ],
      },
    ],
  };
}

export function buildOwnerEchoPayload(input: {
  phone: string;
  text: string;
  waMessageId: string;
  timestamp?: number;
}): unknown {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "DEMO_WABA_ID",
        changes: [
          {
            field: "smb_message_echoes",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "15550001111",
                phone_number_id: "DEMO_PHONE_NUMBER_ID",
              },
              message_echoes: [
                {
                  from: "15550001111",
                  to: input.phone,
                  id: input.waMessageId,
                  timestamp: String(input.timestamp ?? Math.floor(Date.now() / 1000)),
                  type: "text",
                  text: { body: input.text },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

export function extractEvents(payload: unknown): { inbound: InboundText[]; echoes: OwnerEcho[] } {
  const inbound: InboundText[] = [];
  const echoes: OwnerEcho[] = [];
  if (!payload || typeof payload !== "object") return { inbound, echoes };

  const entries = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entries)) return { inbound, echoes };

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> }).value;
      if (!value) continue;
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const nameByPhone = new Map<string, string>();
      for (const contact of contacts) {
        const waId = String((contact as { wa_id?: string }).wa_id ?? "");
        const name = String((contact as { profile?: { name?: string } }).profile?.name ?? "Customer");
        if (waId) nameByPhone.set(waId, name);
      }

      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const raw of messages) {
        const message = raw as {
          from?: string;
          id?: string;
          type?: string;
          text?: { body?: string };
          image?: { caption?: string };
        };
        if (!message.from || !message.id) continue;
        const kind =
          message.type === "text"
            ? "text"
            : message.type === "image"
              ? "image"
              : message.type === "audio"
                ? "audio"
                : "unsupported";
        inbound.push({
          phone: message.from,
          name: nameByPhone.get(message.from) ?? "Customer",
          text: message.text?.body ?? message.image?.caption ?? "",
          waMessageId: message.id,
          kind,
        });
      }

      const echoLists = [value.message_echoes, value.smb_message_echoes].filter(Array.isArray);
      for (const list of echoLists) {
        for (const raw of list as Array<{ to?: string; id?: string; text?: { body?: string } }>) {
          if (!raw.to || !raw.id) continue;
          echoes.push({
            phone: raw.to,
            text: raw.text?.body ?? "",
            waMessageId: raw.id,
          });
        }
      }
    }
  }

  return { inbound, echoes };
}
