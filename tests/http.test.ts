import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { createTestRuntime } from "./helpers.js";

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const runtime = createTestRuntime();
  const server = createServer(runtime.app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Server did not bind");
  }
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

describe("HTTP surface", () => {
  it("returns health and OpenAPI documents", async () => {
    await withServer(async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ status: "ok", channel: "sandbox" });

      const docs = await fetch(`${baseUrl}/api/openapi.json`);
      expect(docs.status).toBe(200);
      expect(await docs.json()).toMatchObject({ openapi: "3.0.3" });
    });
  });

  it("completes the webhook verification handshake", async () => {
    await withServer(async (baseUrl) => {
      const ok = await fetch(
        `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=abc123`,
      );
      expect(ok.status).toBe(200);
      expect(await ok.text()).toBe("abc123");

      const denied = await fetch(
        `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123`,
      );
      expect(denied.status).toBe(403);
    });
  });

  it("rejects invalid sandbox input", async () => {
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/sandbox/inbound`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: "nope", name: "Sample", text: "Hello" }),
      });
      expect(response.status).toBe(400);
    });
  });
});
