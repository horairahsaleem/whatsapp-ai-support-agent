import { describe, expect, it, vi } from "vitest";
import { openDatabase } from "../src/server/db.js";
import { deliverQualifiedLead } from "../src/server/crm.js";
import type { Lead } from "../src/shared/types.js";

const lead: Lead = {
  id: "lead-1",
  conversationId: "c1",
  customerName: "Sample Customer",
  phone: "15550101001",
  stage: "qualified",
  intent: "purchase",
  productSku: "ST-MUG-01",
  notes: "Wants 12 mugs",
  score: 80,
  createdAt: "2026-04-12T10:00:00.000Z",
  updatedAt: "2026-04-12T10:00:00.000Z",
};

describe("CRM webhook retries", () => {
  it("retries a failed delivery and records success", async () => {
    const db = openDatabase(":memory:");
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    const delivery = await deliverQualifiedLead({
      db,
      lead,
      webhookUrl: "https://example.test/crm",
      now: new Date("2026-04-12T10:00:00.000Z"),
      maxAttempts: 3,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(delivery.status).toBe("delivered");
    expect(delivery.payload).toMatchObject({ source: "whatsapp-ai-support-agent" });
  });
});
