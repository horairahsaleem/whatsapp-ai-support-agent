import { describe, expect, it, vi } from "vitest";
import { createWhatsAppClient } from "../src/server/whatsapp.js";

describe("WhatsApp Cloud API client", () => {
  it("stays inactive when credentials are missing", async () => {
    const fetchImpl = vi.fn();
    const client = createWhatsAppClient({
      accessToken: "",
      phoneNumberId: "",
      apiVersion: "v21.0",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(client.enabled).toBe(false);
    await expect(client.sendText("15550101001", "Hello")).resolves.toMatchObject({ skipped: true, ok: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends a text message to the Cloud API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: "wamid.out.1" }] }),
    });
    const client = createWhatsAppClient({
      accessToken: "token",
      phoneNumberId: "12345",
      apiVersion: "v21.0",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const result = await client.sendText("15550101001", "Stoneware Mug is $28.");
    expect(result).toMatchObject({ ok: true, skipped: false, messageId: "wamid.out.1" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/12345/messages");
    expect(init.headers).toMatchObject({ authorization: "Bearer token" });
    expect(JSON.parse(String(init.body))).toMatchObject({
      messaging_product: "whatsapp",
      to: "15550101001",
      type: "text",
      text: { body: "Stoneware Mug is $28." },
    });
  });

  it("sends an image message and retries a 500 response", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: "temporary" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ messages: [{ id: "wamid.img.1" }] }),
      });
    const client = createWhatsAppClient({
      accessToken: "token",
      phoneNumberId: "12345",
      apiVersion: "v21.0",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      maxAttempts: 3,
    });

    const result = await client.sendImage("15550101001", "https://example.test/products/st-mug-01.svg", "Mug");
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const payload = JSON.parse(String((fetchImpl.mock.calls[1] as [string, RequestInit])[1].body));
    expect(payload).toMatchObject({
      type: "image",
      image: { link: "https://example.test/products/st-mug-01.svg", caption: "Mug" },
    });
  });
});
