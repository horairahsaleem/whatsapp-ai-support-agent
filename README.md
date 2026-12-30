# WhatsApp customer assistant demo

![Cedar & Clay demo inbox](docs/inbox.png)

A sanitized, local demo of a WhatsApp customer assistant for **Cedar & Clay**, a fictional home-goods shop. It shows the same shape of system used for a small shop inbox: a signed webhook, a tool-using reply agent, draft approval, owner takeover, follow-up detection, and a lead handoff.

This repository is a sanitized demo inspired by an assistant that runs for the author's own business. It uses fictional customers, fictional products, and sample media only. It does not send real WhatsApp messages.

Built with AI-assisted development.

## What it does

- Accepts WhatsApp Cloud API-shaped webhook payloads and verifies `X-Hub-Signature-256`.
- Ignores duplicate message IDs.
- Replies only after a customer writes. The assistant never starts a chat.
- Uses tools to search the catalogue, check stock, attach a sample product image, qualify a lead, or hand off to a human.
- Calls the OpenAI API when `OPENAI_API_KEY` is set. With no key, it runs in a labeled **offline demo mode**.
- Handles English and Roman Urdu sample messages.
- Supports auto-reply and draft/approval mode.
- Pauses a chat when the owner takes over, and resumes when asked.
- Marks a follow-up as due when the business sent last, the customer is quiet, and the chat is still inside the 24-hour window.
- Applies a simple per-chat rate limit.
- Shows a small lead pipeline and can POST a generic JSON webhook when a lead is qualified.
- Includes an importable n8n workflow that receives those qualified-lead payloads.

Voice transcription is out of scope. A voice-note payload is stored, and the demo asks the customer to type instead.

## Architecture

```mermaid
flowchart LR
  inbox[Demo inbox UI] --> api[Express API]
  sample[Sample Cloud API payload] --> webhook[POST /webhook]
  webhook --> sig[Signature and idempotency]
  sig --> rules[Reply-only, takeover, rate limit, 24h window]
  rules --> agent[Tool-using agent]
  agent --> tools[Catalogue, stock, image, lead, handoff]
  agent --> db[(SQLite)]
  tools --> crm[Generic CRM webhook]
  crm --> n8n[n8n workflow]
  api --> db
  inbox --> db
```

The inbox never talks to WhatsApp. Sample customer messages are turned into Cloud API-shaped payloads, signed with the local demo secret, and passed through the same webhook handler.

## Quick start

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/horairahsaleem/whatsapp-customer-assistant-demo.git
cd whatsapp-customer-assistant-demo
npm install
cp .env.example .env
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787).

No API key is required. Without `OPENAI_API_KEY`, the banner reads **Offline demo mode** and replies are generated locally.

For development with hot reload:

```bash
npm run dev
```

Then open [http://127.0.0.1:5173](http://127.0.0.1:5173). The Vite server proxies API and webhook traffic to port 8787.

## Try the rules

1. Open Amina Rahman's chat. The business sent last and the customer has been quiet, so the chat is marked **Follow-up due**.
2. Switch the top control to **Draft**, then send a sample customer message. The reply waits for approval.
3. Open Omar Hussain's chat. The assistant is paused after owner takeover. Use **Resume assistant** to turn it back on.
4. Use **+1h**, **+6h**, or **+25h** to advance the demo clock. After 25 hours, Hana Yusuf's chat shows a closed 24-hour window.
5. Send `Main shaadi ke liye 12 Cedar Mugs order karna chahti hoon.` to see a Roman Urdu reply and a qualified lead.
6. Send the **Voice note** chip to confirm that transcription is skipped.

## Webhook

Verification:

```bash
curl "http://127.0.0.1:8787/webhook?hub.mode=subscribe&hub.verify_token=cedar-demo-verify&hub.challenge=12345"
```

Signed sample payload:

```bash
BODY='{"object":"whatsapp_business_account","entry":[{"id":"DEMO_WABA_ID","changes":[{"field":"messages","value":{"messaging_product":"whatsapp","metadata":{"display_phone_number":"15550001111","phone_number_id":"DEMO_PHONE_NUMBER_ID"},"contacts":[{"profile":{"name":"Amina Rahman"},"wa_id":"15550101001"}],"messages":[{"from":"15550101001","id":"wamid.readme.1","timestamp":"1712916000","type":"text","text":{"body":"Hi, do you have the Cedar Mug?"}}]}}]}]}'
SIG=$(node -e "const c=require('crypto'); const b=process.argv[1]; process.stdout.write('sha256='+c.createHmac('sha256','cedar-demo-app-secret').update(b).digest('hex'))" "$BODY")
curl -X POST http://127.0.0.1:8787/webhook \
  -H "content-type: application/json" \
  -H "X-Hub-Signature-256: $SIG" \
  --data "$BODY"
```

Owner takeover can also arrive as a Cloud API-style echo payload with `message_echoes` or `smb_message_echoes`.

## CRM webhook and n8n

When a lead is qualified, the demo emits:

```json
{
  "event": "lead.qualified",
  "source": "cedar-and-clay-demo",
  "occurredAt": "2026-04-12T10:00:00.000Z",
  "lead": {
    "customerName": "Noor Fatima",
    "phone": "15550101005",
    "stage": "qualified"
  }
}
```

Set `CRM_WEBHOOK_URL` to any endpoint that accepts generic JSON. Import [`n8n/qualified-lead-webhook.json`](n8n/qualified-lead-webhook.json) into n8n, activate the workflow, and point `CRM_WEBHOOK_URL` at the production webhook URL shown by the Webhook node.

This demo does not integrate with GoHighLevel or any other named CRM product.

## Design decisions

- **Reply-only.** Follow-ups are flagged for a person. The assistant does not send them on its own.
- **Same webhook path for the UI.** Inbox actions build signed sample payloads so the demo exercises signature checks and idempotency.
- **Offline mode is a first-class path.** Reviewers can run the project with one command and still see tool use, bilingual replies, and handoff.
- **Draft mode is a shop control, not a model feature.** The agent still writes a reply; the inbox decides whether it is stored as a draft.
- **The 24-hour window is evaluated from the last customer message.** The demo clock exists so that rule can be shown without waiting a day.
- **SQLite keeps the demo self-contained.** There is no hosted database and no real customer store.
- **Outbound CRM is a generic webhook.** The payload is plain JSON so n8n or another receiver can map it.

## Tests

```bash
npm test
npm run build
```

The tests cover signature verification, the reply-only rule, follow-up detection, owner takeover, idempotency, draft mode, rate limiting, Roman Urdu offline replies, and skipped voice transcription.

## Environment

See [`.env.example`](.env.example). The verify token and app secret in that file are local demo values.

## Limitations

- This is a local demo, not a production WhatsApp integration.
- It does not send, receive, or store real WhatsApp traffic.
- Offline replies are rule-based. They are useful for review, and they are narrower than a live model.
- Product images are sample SVGs.
- The lead pipeline is intentionally small.

## License

MIT © 2026 Horairah Saleem
