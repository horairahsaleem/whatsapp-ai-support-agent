import { afterEach, describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/server/config.js";

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("config validation", () => {
  it("loads sandbox defaults when Cloud API credentials are absent", () => {
    const config = loadConfig({
      databasePath: ":memory:",
      whatsappAccessToken: "",
      whatsappPhoneNumberId: "",
    });
    expect(config.whatsappEnabled).toBe(false);
    expect(config.verifyToken).toBeTruthy();
    expect(config.appSecret).toBeTruthy();
  });

  it("rejects a partial Cloud API configuration", () => {
    expect(() =>
      loadConfig({
        databasePath: ":memory:",
        whatsappAccessToken: "token",
        whatsappPhoneNumberId: "",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects an invalid CRM webhook URL", () => {
    expect(() =>
      loadConfig({
        databasePath: ":memory:",
        crmWebhookUrl: "not-a-url",
      }),
    ).toThrow(/CRM_WEBHOOK_URL/);
  });
});
