import crypto from "node:crypto";
import type Database from "better-sqlite3";
import type { CrmDelivery, Lead } from "../shared/types.js";
import { mapDelivery } from "./db.js";
import { log } from "./logger.js";
import { fetchWithRetry } from "./retry.js";

export interface CrmPayload {
  event: "lead.qualified";
  source: "whatsapp-ai-support-agent";
  occurredAt: string;
  lead: Lead;
}

export async function deliverQualifiedLead(options: {
  db: Database.Database;
  lead: Lead;
  webhookUrl: string;
  now: Date;
  maxAttempts?: number;
  fetchImpl?: typeof fetch;
}): Promise<CrmDelivery> {
  const payload: CrmPayload = {
    event: "lead.qualified",
    source: "whatsapp-ai-support-agent",
    occurredAt: options.now.toISOString(),
    lead: options.lead,
  };

  const id = crypto.randomUUID();
  let status: CrmDelivery["status"] = "skipped";
  let destination = "local-sandbox-sink";
  let error: string | null = null;

  if (options.webhookUrl.trim()) {
    destination = options.webhookUrl;
    try {
      const response = await fetchWithRetry(
        options.webhookUrl,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
        {
          attempts: options.maxAttempts ?? 3,
          baseDelayMs: 200,
          timeoutMs: 4000,
        },
        options.fetchImpl ?? fetch,
      );
      if (!response.ok) {
        status = "failed";
        error = `CRM webhook returned ${response.status}`;
      } else {
        status = "delivered";
      }
    } catch (caught) {
      status = "failed";
      error = caught instanceof Error ? caught.message : "CRM webhook failed";
    }
    log(status === "delivered" ? "info" : "warn", "crm.delivery", {
      leadId: options.lead.id,
      status,
      destination,
      error,
    });
  }

  options.db
    .prepare(
      `INSERT INTO crm_deliveries (id, lead_id, status, destination, payload, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, options.lead.id, status, destination, JSON.stringify(payload), error, options.now.toISOString());

  return {
    id,
    leadId: options.lead.id,
    status,
    destination,
    payload,
    error,
    createdAt: options.now.toISOString(),
  };
}

export function lastCrmDelivery(db: Database.Database): CrmDelivery | null {
  const row = db
    .prepare("SELECT * FROM crm_deliveries ORDER BY created_at DESC LIMIT 1")
    .get() as
    | {
        id: string;
        lead_id: string;
        status: CrmDelivery["status"];
        destination: string;
        payload: string;
        error: string | null;
        created_at: string;
      }
    | undefined;
  return row ? mapDelivery(row) : null;
}
