import { fetchWithRetry } from "./retry.js";
import { log } from "./logger.js";

export interface WhatsAppClientOptions {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
}

export interface WhatsAppSendResult {
  ok: boolean;
  skipped: boolean;
  status?: number;
  messageId?: string;
  error?: string;
}

export class WhatsAppClient {
  readonly enabled: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly maxAttempts: number;

  constructor(private readonly options: WhatsAppClientOptions) {
    this.enabled = Boolean(options.accessToken.trim() && options.phoneNumberId.trim());
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxAttempts = options.maxAttempts ?? 3;
  }

  async sendText(to: string, body: string): Promise<WhatsAppSendResult> {
    return this.send({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body },
    });
  }

  async sendImage(to: string, link: string, caption?: string): Promise<WhatsAppSendResult> {
    return this.send({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "image",
      image: caption ? { link, caption } : { link },
    });
  }

  private async send(payload: Record<string, unknown>): Promise<WhatsAppSendResult> {
    if (!this.enabled) {
      return { ok: true, skipped: true };
    }

    const url = `https://graph.facebook.com/${this.options.apiVersion}/${this.options.phoneNumberId}/messages`;
    try {
      const response = await fetchWithRetry(
        url,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${this.options.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(payload),
        },
        { attempts: this.maxAttempts, baseDelayMs: 200, timeoutMs: 8000 },
        this.fetchImpl,
      );

      const body = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!response.ok) {
        const error = body.error?.message ?? `WhatsApp API returned ${response.status}`;
        log("error", "whatsapp.send_failed", { status: response.status, error });
        return { ok: false, skipped: false, status: response.status, error };
      }

      const messageId = body.messages?.[0]?.id;
      log("info", "whatsapp.sent", { to: payload.to, type: payload.type, messageId });
      return { ok: true, skipped: false, status: response.status, messageId };
    } catch (caught) {
      const error = caught instanceof Error ? caught.message : "WhatsApp send failed";
      log("error", "whatsapp.send_failed", { error });
      return { ok: false, skipped: false, error };
    }
  }
}

export function createWhatsAppClient(options: WhatsAppClientOptions): WhatsAppClient {
  return new WhatsAppClient(options);
}
