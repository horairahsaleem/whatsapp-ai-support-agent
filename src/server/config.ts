import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const here = path.dirname(fileURLToPath(import.meta.url));

export function repoRoot(): string {
  return path.resolve(here, "../..");
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export interface AppConfig {
  port: number;
  verifyToken: string;
  appSecret: string;
  openaiApiKey: string;
  openaiModel: string;
  crmWebhookUrl: string;
  followUpAfterMinutes: number;
  rateLimitMax: number;
  rateLimitWindowSeconds: number;
  databasePath: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: overrides.port ?? readNumber("PORT", 8787),
    verifyToken: overrides.verifyToken ?? process.env.WHATSAPP_VERIFY_TOKEN ?? "cedar-demo-verify",
    appSecret: overrides.appSecret ?? process.env.WHATSAPP_APP_SECRET ?? "cedar-demo-app-secret",
    openaiApiKey: overrides.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "",
    openaiModel: overrides.openaiModel ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    crmWebhookUrl: overrides.crmWebhookUrl ?? process.env.CRM_WEBHOOK_URL ?? "",
    followUpAfterMinutes: overrides.followUpAfterMinutes ?? readNumber("FOLLOW_UP_AFTER_MINUTES", 45),
    rateLimitMax: overrides.rateLimitMax ?? readNumber("RATE_LIMIT_MAX", 6),
    rateLimitWindowSeconds:
      overrides.rateLimitWindowSeconds ?? readNumber("RATE_LIMIT_WINDOW_SECONDS", 60),
    databasePath:
      overrides.databasePath ??
      process.env.DATABASE_PATH ??
      path.join(repoRoot(), "data", "demo.sqlite"),
  };
}
