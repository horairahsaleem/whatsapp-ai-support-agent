# Relay

![Relay support console](docs/inbox.png)

Relay is an open-source reference implementation of a WhatsApp AI customer-support and lead-qualification service. It accepts WhatsApp Cloud API webhooks, verifies signatures, runs a tool-using reply agent, supports operator takeover and draft approval, and emits a generic JSON webhook when a lead is qualified.

The bundled conversations, catalogue, and phone numbers are sample data. The production deployment's code and customer data are private.

## Features

- WhatsApp Cloud API webhook verification (`GET /webhook`) and signed inbound events (`POST /webhook`).
- Outbound Cloud API client for text and image messages. The client is active only when `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are both set.
- Sandbox simulator as the default when those credentials are absent. Sample customer traffic stays in the local console.
- Reply-only policy, 24-hour customer-care window, per-chat rate limit, and idempotent message IDs.
- Tool use for catalogue search, stock, product images, lead qualification, and human handoff.
- Guardrail that rewrites replies quoting prices that are not in the catalogue.
- Visible tool-call traces in the support console.
- Auto-reply and draft/approval modes.
- Operator takeover and resume.
- Follow-up detection when the business sent last and the customer is quiet inside the open window.
- OpenAI replies when `OPENAI_API_KEY` is set, with a local fallback agent otherwise.
- English and Roman Urdu handling in the fallback agent.
- Qualified-lead webhook with retries, plus an importable n8n workflow.
- Structured JSON logs, config validation, input validation, health checks, OpenAPI docs, Docker, and Compose.

Voice transcription is not implemented. Audio payloads are stored, and the service asks the customer to type.

## Architecture

```mermaid
flowchart LR
  wa[WhatsApp Cloud API] -->|GET/POST /webhook| api[Express service]
  console[Support console] --> api
  sandbox[Sandbox injector] --> api
  api --> sig[Signature and idempotency]
  sig --> rules[Reply-only, takeover, rate limit, 24h window]
  rules --> agent[Tool-using agent]
  agent --> tools[Catalogue, stock, image, lead, handoff]
  agent --> guard[Catalogue price guardrail]
  guard --> store[(SQLite)]
  guard -->|when configured| wa
  tools --> crm[CRM webhook with retries]
  crm --> n8n[n8n workflow]
  console --> store
```

Inbound Cloud API events and sandbox injections share the same webhook handler. The sandbox signs sample payloads with the local app secret so signature checks and idempotency stay on the production path.

## Quick start

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/horairahsaleem/whatsapp-ai-support-agent.git
cd whatsapp-ai-support-agent
npm install
cp .env.example .env
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). API notes are at [http://127.0.0.1:8787/docs](http://127.0.0.1:8787/docs).

No API key is required. Without Cloud API credentials the console runs in sandbox mode. Without `OPENAI_API_KEY`, replies come from the local fallback agent.

For development with hot reload:

```bash
npm run dev
```

Then open [http://127.0.0.1:5173](http://127.0.0.1:5173). The Vite server proxies API and webhook traffic to port 8787.

### Docker

```bash
cp .env.example .env
docker compose up --build
```

The Compose file publishes port 8787 and stores SQLite on a named volume.

## Configuration

See [`.env.example`](.env.example). Startup fails if required values are missing or inconsistent.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Default `8787`. |
| `WHATSAPP_VERIFY_TOKEN` | Token Meta sends during webhook verification. |
| `WHATSAPP_APP_SECRET` | App secret used to verify `X-Hub-Signature-256`. |
| `WHATSAPP_ACCESS_TOKEN` | Cloud API token. Leave empty for sandbox mode. |
| `WHATSAPP_PHONE_NUMBER_ID` | Cloud API phone number ID. Must be set with the access token. |
| `WHATSAPP_API_VERSION` | Graph API version. Default `v21.0`. |
| `PUBLIC_BASE_URL` | Public origin used when sending catalogue image links. |
| `OPENAI_API_KEY` | Optional. Enables model-backed replies. |
| `OPENAI_MODEL` | Chat model. Default `gpt-4o-mini`. |
| `CRM_WEBHOOK_URL` | Optional JSON webhook for `lead.qualified`. |
| `CRM_WEBHOOK_MAX_ATTEMPTS` | Retry budget for the CRM webhook. Default `3`. |
| `DATABASE_PATH` | SQLite path. |
| `LOG_LEVEL` | `debug`, `info`, `warn`, or `error`. |

`WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` must be set together. Sandbox endpoints are disabled when Cloud API credentials are present.

## Production setup

1. Create a Meta app with WhatsApp Cloud API access.
2. Set `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, and `WHATSAPP_PHONE_NUMBER_ID`.
3. Set `PUBLIC_BASE_URL` to the public HTTPS origin of this service.
4. Point the Meta webhook at `https://<host>/webhook` and complete the verification handshake.
5. Optionally set `OPENAI_API_KEY` and `CRM_WEBHOOK_URL`.
6. Run behind TLS. Persist `DATABASE_PATH` on durable storage.
7. Restrict console and sandbox routes if the process is reachable from the public internet. This reference implementation does not include operator authentication.

Webhook verification:

```bash
curl "http://127.0.0.1:8787/webhook?hub.mode=subscribe&hub.verify_token=local-verify-token&hub.challenge=12345"
```

Signed sample payload:

```bash
BODY='{"object":"whatsapp_business_account","entry":[{"id":"WABA_ID","changes":[{"field":"messages","value":{"messaging_product":"whatsapp","metadata":{"display_phone_number":"15550001111","phone_number_id":"PHONE_NUMBER_ID"},"contacts":[{"profile":{"name":"Sample Customer"},"wa_id":"15550101001"}],"messages":[{"from":"15550101001","id":"wamid.readme.1","timestamp":"1712916000","type":"text","text":{"body":"Hi, do you have the Stoneware Mug?"}}]}}]}]}'
SIG=$(node -e "const c=require('crypto'); const b=process.argv[1]; process.stdout.write('sha256='+c.createHmac('sha256','local-app-secret').update(b).digest('hex'))" "$BODY")
curl -X POST http://127.0.0.1:8787/webhook \
  -H "content-type: application/json" \
  -H "X-Hub-Signature-256: $SIG" \
  --data "$BODY"
```

Operator takeover can also arrive as a Cloud API-style echo payload with `message_echoes` or `smb_message_echoes`.

## CRM webhook and n8n

When a lead is qualified, the service emits:

```json
{
  "event": "lead.qualified",
  "source": "whatsapp-ai-support-agent",
  "occurredAt": "2026-04-12T10:00:00.000Z",
  "lead": {
    "customerName": "Sample Customer",
    "phone": "15550101005",
    "stage": "qualified"
  }
}
```

Set `CRM_WEBHOOK_URL` to any endpoint that accepts generic JSON. Failed deliveries retry with backoff. Import [`n8n/qualified-lead-webhook.json`](n8n/qualified-lead-webhook.json) into n8n, activate the workflow, and point `CRM_WEBHOOK_URL` at the production webhook URL shown by the Webhook node.

This project does not integrate with a named CRM product.

## Design decisions

- **Reply-only.** Follow-ups are flagged for an operator. The assistant does not send them on its own.
- **One webhook path.** Sandbox actions build signed sample payloads so local runs exercise signature checks and idempotency.
- **Cloud API is opt-in.** Outbound sends stay off until both Cloud API credentials are present.
- **Catalogue prices are authoritative.** Tool results and a post-reply guardrail keep quoted prices on the catalogue.
- **Draft mode is an operator control.** The agent still writes a reply; the console decides whether it is stored as a draft.
- **The 24-hour window is evaluated from the last customer message.** The sandbox clock exists so that rule can be exercised without waiting a day.
- **SQLite keeps a single-node deployment self-contained.** Replace it if you need a shared multi-instance store.
- **Outbound CRM is a generic webhook.** The payload is plain JSON so n8n or another receiver can map it.

## Testing

```bash
npm test
npm run build
```

The tests cover signature verification, webhook handshake, Cloud API client calls with a mocked `fetch`, CRM retries, catalogue price guardrails, config validation, HTTP health and input checks, the reply-only rule, follow-up detection, operator takeover, idempotency, draft mode, rate limiting, Roman Urdu fallback replies, and skipped voice transcription.

## Health and docs

- `GET /health` and `GET /api/health`
- `GET /docs`
- `GET /api/openapi.json`

## Limitations

- This is a reference implementation, not a hosted WhatsApp product.
- Bundled records are sample data.
- The console has no built-in operator authentication.
- The local fallback agent is rule-based and narrower than a live model.
- SQLite is intended for a single process.
- Audio is stored and not transcribed.

## Development note

Parts of this repository were written with AI-assisted development and then reviewed against the tests and runtime checks above.

## License

MIT © 2026 Horairah Saleem
