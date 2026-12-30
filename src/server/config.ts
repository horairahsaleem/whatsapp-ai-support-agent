import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setLogLevel } from "./logger.js";

dotenv.config();

const here = path.dirname(fileURLToPath(import.meta.url));

export function repoRoot(): string {
  return path.resolve(here, "../..");
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  logLevel: string;
  verifyToken: string;
  appSecret: string;
  whatsappAccessToken: string;
  whatsappPhoneNumberId: string;
  whatsappApiVersion: string;
  publicBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  crmWebhookUrl: string;
  crmWebhookMaxAttempts: number;
  followUpAfterMinutes: number;
  rateLimitMax: number;
  rateLimitWindowSeconds: number;
  databasePath: string;
  whatsappEnabled: boolean;
}

function readString(name: string, fallback = ""): string {
  const raw = process.env[name];
  return raw == null ? fallback : raw.trim();
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new ConfigError(`${name} must be a number`);
  }
  return value;
}

function requirePositive(name: string, value: number, options: { integer?: boolean; max?: number } = {}): number {
  if (options.integer && !Number.isInteger(value)) {
    throw new ConfigError(`${name} must be an integer`);
  }
  if (value <= 0) {
    throw new ConfigError(`${name} must be greater than 0`);
  }
  if (options.max != null && value > options.max) {
    throw new ConfigError(`${name} must be at most ${options.max}`);
  }
  return value;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const whatsappAccessToken = overrides.whatsappAccessToken ?? readString("WHATSAPP_ACCESS_TOKEN");
  const whatsappPhoneNumberId = overrides.whatsappPhoneNumberId ?? readString("WHATSAPP_PHONE_NUMBER_ID");
  const tokenSet = Boolean(whatsappAccessToken);
  const phoneSet = Boolean(whatsappPhoneNumberId);
  if (tokenSet !== phoneSet) {
    throw new ConfigError("WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID must be set together");
  }

  const whatsappEnabled = tokenSet && phoneSet;
  const verifyToken =
    overrides.verifyToken ?? readString("WHATSAPP_VERIFY_TOKEN", whatsappEnabled ? "" : "local-verify-token");
  const appSecret =
    overrides.appSecret ?? readString("WHATSAPP_APP_SECRET", whatsappEnabled ? "" : "local-app-secret");

  if (!verifyToken) {
    throw new ConfigError("WHATSAPP_VERIFY_TOKEN is required");
  }
  if (!appSecret) {
    throw new ConfigError("WHATSAPP_APP_SECRET is required");
  }

  const port = requirePositive("PORT", overrides.port ?? readNumber("PORT", 8787), { integer: true, max: 65535 });
  const config: AppConfig = {
    port,
    nodeEnv: overrides.nodeEnv ?? readString("NODE_ENV", "development"),
    logLevel: overrides.logLevel ?? readString("LOG_LEVEL", "info"),
    verifyToken,
    appSecret,
    whatsappAccessToken,
    whatsappPhoneNumberId,
    whatsappApiVersion: overrides.whatsappApiVersion ?? readString("WHATSAPP_API_VERSION", "v21.0"),
    publicBaseUrl: (overrides.publicBaseUrl ?? readString("PUBLIC_BASE_URL", `http://127.0.0.1:${port}`)).replace(
      /\/$/,
      "",
    ),
    openaiApiKey: overrides.openaiApiKey ?? readString("OPENAI_API_KEY"),
    openaiModel: overrides.openaiModel ?? readString("OPENAI_MODEL", "gpt-4o-mini"),
    crmWebhookUrl: overrides.crmWebhookUrl ?? readString("CRM_WEBHOOK_URL"),
    crmWebhookMaxAttempts: requirePositive(
      "CRM_WEBHOOK_MAX_ATTEMPTS",
      overrides.crmWebhookMaxAttempts ?? readNumber("CRM_WEBHOOK_MAX_ATTEMPTS", 3),
      { integer: true, max: 8 },
    ),
    followUpAfterMinutes: requirePositive(
      "FOLLOW_UP_AFTER_MINUTES",
      overrides.followUpAfterMinutes ?? readNumber("FOLLOW_UP_AFTER_MINUTES", 45),
    ),
    rateLimitMax: requirePositive("RATE_LIMIT_MAX", overrides.rateLimitMax ?? readNumber("RATE_LIMIT_MAX", 6), {
      integer: true,
    }),
    rateLimitWindowSeconds: requirePositive(
      "RATE_LIMIT_WINDOW_SECONDS",
      overrides.rateLimitWindowSeconds ?? readNumber("RATE_LIMIT_WINDOW_SECONDS", 60),
    ),
    databasePath:
      overrides.databasePath ?? readString("DATABASE_PATH", path.join(repoRoot(), "data", "relay.sqlite")),
    whatsappEnabled: overrides.whatsappEnabled ?? whatsappEnabled,
  };

  if (config.crmWebhookUrl) {
    try {
      const parsed = new URL(config.crmWebhookUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("unsupported protocol");
      }
    } catch {
      throw new ConfigError("CRM_WEBHOOK_URL must be an http or https URL");
    }
  }

  setLogLevel(config.logLevel);
  return config;
}
