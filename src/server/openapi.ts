export const OPENAPI_DOCUMENT = {
  openapi: "3.0.3",
  info: {
    title: "Relay WhatsApp Support Agent",
    version: "1.1.0",
    description:
      "Reference implementation of a WhatsApp AI customer-support and lead-qualification service. Sandbox endpoints are available when Cloud API credentials are not configured.",
  },
  servers: [{ url: "http://127.0.0.1:8787" }],
  paths: {
    "/health": {
      get: {
        summary: "Liveness and mode",
        responses: { "200": { description: "Service is up" } },
      },
    },
    "/webhook": {
      get: {
        summary: "WhatsApp webhook verification handshake",
        parameters: [
          { name: "hub.mode", in: "query", schema: { type: "string" } },
          { name: "hub.verify_token", in: "query", schema: { type: "string" } },
          { name: "hub.challenge", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Challenge echoed" },
          "403": { description: "Verification failed" },
        },
      },
      post: {
        summary: "Inbound WhatsApp Cloud API webhook",
        parameters: [
          {
            name: "X-Hub-Signature-256",
            in: "header",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Accepted" },
          "401": { description: "Invalid signature" },
        },
      },
    },
    "/api/state": {
      get: { summary: "Console state", responses: { "200": { description: "Inbox, leads, and catalogue" } } },
    },
    "/api/conversations/{id}": {
      get: {
        summary: "Conversation detail",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Thread" }, "404": { description: "Not found" } },
      },
    },
    "/api/conversations/{id}/owner-message": {
      post: {
        summary: "Send an operator reply and pause the assistant",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated conversation" } },
      },
    },
    "/api/conversations/{id}/resume": {
      post: {
        summary: "Resume the assistant on a conversation",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated conversation" } },
      },
    },
    "/api/leads/{id}/stage": {
      post: {
        summary: "Update a lead stage",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated lead" } },
      },
    },
    "/api/sandbox/inbound": {
      post: {
        summary: "Inject a signed sample customer message (sandbox only)",
        responses: { "200": { description: "Processed" }, "403": { description: "Disabled when Cloud API is configured" } },
      },
    },
  },
} as const;

export function docsHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Relay API</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 40px auto; max-width: 760px; color: #1b2430; line-height: 1.5; }
      code, pre { background: #f4f6f8; }
      pre { padding: 12px; overflow: auto; }
      a { color: #1f4e79; }
    </style>
  </head>
  <body>
    <h1>Relay API</h1>
    <p>Machine-readable OpenAPI: <a href="/api/openapi.json"><code>/api/openapi.json</code></a></p>
    <h2>Health</h2>
    <pre>GET /health
GET /api/health</pre>
    <h2>WhatsApp webhook</h2>
    <pre>GET  /webhook?hub.mode=subscribe&amp;hub.verify_token=...&amp;hub.challenge=...
POST /webhook
X-Hub-Signature-256: sha256=&lt;hmac&gt;</pre>
    <h2>Console</h2>
    <pre>GET  /api/state
GET  /api/conversations/:id
POST /api/settings/reply-mode
POST /api/conversations/:id/owner-message
POST /api/conversations/:id/resume
POST /api/conversations/:id/drafts/:messageId/approve
POST /api/conversations/:id/drafts/:messageId/discard
POST /api/leads/:id/stage</pre>
    <h2>Sandbox</h2>
    <p>Available only when <code>WHATSAPP_ACCESS_TOKEN</code> and <code>WHATSAPP_PHONE_NUMBER_ID</code> are unset.</p>
    <pre>POST /api/sandbox/inbound
POST /api/sandbox/owner-echo
POST /api/sandbox/reset
POST /api/clock/advance</pre>
  </body>
</html>`;
}
