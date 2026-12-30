import { useEffect, useMemo, useRef, useState } from "react";
import type { AppState, ConversationDetail, ConversationSummary, Lead, Product, ToolTrace } from "../shared/types";
import { api } from "./api";

const SAMPLE_PROMPTS = [
  { label: "Price question", phone: "15550101001", name: "Amina Rahman", text: "Do you still have the Stoneware Mug?" },
  { label: "Roman Urdu", phone: "15550101002", name: "Bilal Khan", text: "Bowl ki tasveer bhej do" },
  { label: "Bulk order", phone: "15550101991", name: "Layla Noor", text: "I want to order 10 gift sets for an event." },
  { label: "Ask for a person", phone: "15550101992", name: "Hamza Ali", text: "I need to speak with an operator" },
];

function formatTime(iso: string | null, nowIso: string): string {
  if (!iso) return "—";
  const delta = Date.parse(nowIso) - Date.parse(iso);
  const minutes = Math.max(0, Math.round(delta / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function productBySku(catalogue: Product[], sku: string | null): Product | undefined {
  return catalogue.find((item) => item.sku === sku);
}

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [composer, setComposer] = useState("");
  const [sandboxText, setSandboxText] = useState("");
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);

  async function refresh(nextSelected = selectedId) {
    const nextState = await api.state();
    setState(nextState);
    const id = nextSelected ?? nextState.conversations[0]?.id ?? null;
    setSelectedId(id);
    if (id) {
      setConversation(await api.conversation(id));
    } else {
      setConversation(null);
    }
  }

  useEffect(() => {
    refresh().catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : "Could not load the console");
    });
  }, []);

  useEffect(() => {
    const pane = messagesRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [conversation?.id, conversation?.messages.length]);

  const selectedSummary = useMemo(
    () => state?.conversations.find((item) => item.id === selectedId) ?? null,
    [state, selectedId],
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return <div className="boot">{error ?? "Loading support console…"}</div>;
  }

  const pendingDraft = [...(conversation?.messages ?? [])]
    .reverse()
    .find((message) => message.status === "draft");
  const sandbox = state.channelMode === "sandbox";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true" />
          <div>
            <strong>Relay</strong>
            <span>WhatsApp support console</span>
          </div>
        </div>
        <div className="top-actions">
          <span className={`mode-pill ${state.channelMode}`}>{state.channelMode === "sandbox" ? "Sandbox" : "Cloud API"}</span>
          <span className={`mode-pill ${state.agentMode}`}>{state.agentMode === "offline" ? "Local agent" : "OpenAI"}</span>
          <div className="segmented">
            <button
              className={state.replyMode === "auto" ? "active" : ""}
              onClick={() => run(async () => setState(await api.setReplyMode("auto")))}
            >
              Auto
            </button>
            <button
              className={state.replyMode === "draft" ? "active" : ""}
              onClick={() => run(async () => setState(await api.setReplyMode("draft")))}
            >
              Draft
            </button>
          </div>
          <button className="ghost" onClick={() => run(async () => refresh())} disabled={busy}>
            Refresh
          </button>
          {sandbox ? (
            <button className="ghost" onClick={() => setSandboxOpen((open) => !open)}>
              {sandboxOpen ? "Hide sandbox" : "Sandbox tools"}
            </button>
          ) : null}
        </div>
      </header>

      <p className="notice">{state.notice}</p>
      {error ? <p className="error">{error}</p> : null}

      {sandbox && sandboxOpen ? (
        <section className="sandbox-panel">
          <div>
            <h2>Sandbox</h2>
            <p>Inject sample customer traffic, advance the clock, or reset the local dataset.</p>
          </div>
          <form
            className="sandbox-form"
            onSubmit={(event) => {
              event.preventDefault();
              const text = sandboxText.trim();
              if (!text || !conversation) return;
              run(async () => {
                await api.inbound({ phone: conversation.phone, name: conversation.name, text });
                setSandboxText("");
                await refresh(conversation.id);
              });
            }}
          >
            <input
              value={sandboxText}
              onChange={(event) => setSandboxText(event.target.value)}
              placeholder="Sample customer message"
            />
            <button type="submit" disabled={busy || !conversation}>
              Inject inbound
            </button>
          </form>
          <div className="chips">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt.label}
                className="chip"
                onClick={() =>
                  run(async () => {
                    await api.inbound({
                      phone: prompt.phone,
                      name: prompt.name,
                      text: prompt.text,
                    });
                    const next = await api.state();
                    const match = next.conversations.find((chat) => chat.phone === prompt.phone);
                    await refresh(match?.id ?? selectedId);
                  })
                }
              >
                {prompt.label}
              </button>
            ))}
          </div>
          <div className="clock-actions">
            <span className="muted">Clock {formatClock(state.now)}</span>
            {[1, 6, 25].map((hours) => (
              <button
                key={hours}
                className="ghost"
                onClick={() =>
                  run(async () => {
                    await api.advanceClock(hours);
                    await refresh(selectedId);
                  })
                }
              >
                +{hours}h
              </button>
            ))}
            <button
              className="ghost"
              onClick={() =>
                run(async () => {
                  await api.reset();
                  await refresh(null);
                })
              }
              disabled={busy}
            >
              Reset sample data
            </button>
          </div>
        </section>
      ) : null}

      <main className="workspace">
        <aside className="rail">
          <div className="rail-head">
            <h2>Inbox</h2>
            <span>{state.conversations.length} conversations</span>
          </div>
          <div className="chat-list">
            {state.conversations.map((chat) => (
              <ChatRow
                key={chat.id}
                chat={chat}
                now={state.now}
                active={chat.id === selectedId}
                onSelect={() =>
                  run(async () => {
                    setSelectedId(chat.id);
                    setConversation(await api.conversation(chat.id));
                  })
                }
              />
            ))}
          </div>
        </aside>

        <section className="thread">
          {conversation && selectedSummary ? (
            <>
              <div className="thread-head">
                <div>
                  <h2>{conversation.name}</h2>
                  <p>
                    +{conversation.phone} · {conversation.language === "ur-Latn" ? "Roman Urdu" : "English"}
                  </p>
                </div>
                <div className="thread-flags">
                  {conversation.followUpDue ? <span className="flag due">Follow-up due</span> : null}
                  {conversation.assistantPaused ? <span className="flag paused">Operator takeover</span> : null}
                  {!conversation.windowOpen ? <span className="flag closed">Window closed</span> : null}
                  {conversation.pendingDrafts > 0 ? <span className="flag draft">Draft waiting</span> : null}
                </div>
              </div>

              <div className="messages" ref={messagesRef}>
                {conversation.messages
                  .filter((message) => message.status !== "discarded")
                  .map((message) => {
                    const product = productBySku(state.catalogue, message.imageSku);
                    return (
                      <article key={message.id} className={`bubble ${message.sender} ${message.status}`}>
                        <header>
                          <span>{labelFor(message.sender)}</span>
                          <time>{formatClock(message.createdAt)}</time>
                        </header>
                        <p>{message.body}</p>
                        {product ? (
                          <figure className="product-card">
                            <img src={product.imagePath} alt="" />
                            <figcaption>
                              {product.sku} · {product.name} · ${product.priceUsd}
                            </figcaption>
                          </figure>
                        ) : null}
                        {message.toolTrace.length > 0 ? <ToolTraceView traces={message.toolTrace} /> : null}
                        {message.status === "draft" ? <em>Waiting for approval</em> : null}
                      </article>
                    );
                  })}
              </div>

              {pendingDraft ? (
                <div className="draft-bar">
                  <label>
                    Review draft
                    <textarea
                      value={draftEdits[pendingDraft.id] ?? pendingDraft.body}
                      onChange={(event) =>
                        setDraftEdits((current) => ({ ...current, [pendingDraft.id]: event.target.value }))
                      }
                    />
                  </label>
                  <div>
                    <button
                      onClick={() =>
                        run(async () => {
                          const updated = await api.approveDraft(
                            conversation.id,
                            pendingDraft.id,
                            draftEdits[pendingDraft.id] ?? pendingDraft.body,
                          );
                          setConversation(updated);
                          await refresh(conversation.id);
                        })
                      }
                    >
                      Approve and send
                    </button>
                    <button
                      className="ghost"
                      onClick={() =>
                        run(async () => {
                          setConversation(await api.discardDraft(conversation.id, pendingDraft.id));
                          await refresh(conversation.id);
                        })
                      }
                    >
                      Discard
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="composer">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const text = composer.trim();
                    if (!text) return;
                    run(async () => {
                      await api.ownerMessage(conversation.id, text);
                      setComposer("");
                      await refresh(conversation.id);
                    });
                  }}
                >
                  <input
                    value={composer}
                    onChange={(event) => setComposer(event.target.value)}
                    placeholder="Reply as operator. This pauses the assistant on this conversation."
                  />
                  <button type="submit" disabled={busy}>
                    Send
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="empty">Select a conversation to review the thread.</div>
          )}
        </section>

        <aside className="side">
          {conversation ? (
            <section>
              <h3>Conversation</h3>
              <dl>
                <div>
                  <dt>Window</dt>
                  <dd>{conversation.windowOpen ? "Open" : "Closed"}</dd>
                </div>
                <div>
                  <dt>Follow-up</dt>
                  <dd>{conversation.followUpDue ? "Due" : "Not due"}</dd>
                </div>
                <div>
                  <dt>Assistant</dt>
                  <dd>{conversation.assistantPaused ? "Paused" : "Active"}</dd>
                </div>
                <div>
                  <dt>Lead</dt>
                  <dd>{conversation.lead?.stage.replace("_", " ") ?? "None"}</dd>
                </div>
              </dl>
              {conversation.assistantPaused ? (
                <button
                  onClick={() =>
                    run(async () => {
                      setConversation(await api.resume(conversation.id));
                      await refresh(conversation.id);
                    })
                  }
                >
                  Resume assistant
                </button>
              ) : (
                <p className="muted">Send an operator reply to take over this conversation.</p>
              )}
            </section>
          ) : null}

          <section>
            <h3>Lead pipeline</h3>
            <div className="pipeline">
              {(["new", "qualified", "handed_off", "won", "lost"] as const).map((stage) => (
                <div key={stage} className="stage">
                  <strong>{stage.replace("_", " ")}</strong>
                  {state.leads
                    .filter((lead) => lead.stage === stage)
                    .map((lead) => (
                      <LeadCard
                        key={lead.id}
                        lead={lead}
                        onOpen={() =>
                          run(async () => {
                            setSelectedId(lead.conversationId);
                            setConversation(await api.conversation(lead.conversationId));
                          })
                        }
                        onStage={(next) =>
                          run(async () => {
                            await api.setLeadStage(lead.id, next);
                            await refresh(selectedId);
                          })
                        }
                      />
                    ))}
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3>CRM webhook</h3>
            {state.lastCrmDelivery ? (
              <p className="muted">
                Last delivery: {state.lastCrmDelivery.status} → {state.lastCrmDelivery.destination}
              </p>
            ) : (
              <p className="muted">Qualified leads emit a generic JSON webhook. Nothing has been sent yet.</p>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}

function ToolTraceView({ traces }: { traces: ToolTrace[] }) {
  return (
    <details className="trace">
      <summary>Tool trace · {traces.map((trace) => trace.name).join(", ")}</summary>
      <ol>
        {traces.map((trace, index) => (
          <li key={`${trace.name}-${index}`}>
            <strong>{trace.name}</strong>
            <pre>{JSON.stringify({ args: trace.args, result: trace.result }, null, 2)}</pre>
          </li>
        ))}
      </ol>
    </details>
  );
}

function ChatRow({
  chat,
  now,
  active,
  onSelect,
}: {
  chat: ConversationSummary;
  now: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button className={`chat-row ${active ? "active" : ""}`} onClick={onSelect}>
      <div className="avatar">{chat.name.slice(0, 1)}</div>
      <div>
        <div className="chat-row-top">
          <strong>{chat.name}</strong>
          <time>{formatTime(chat.updatedAt, now)}</time>
        </div>
        <p>{chat.preview}</p>
        <div className="chat-flags">
          {chat.followUpDue ? <span>Follow-up</span> : null}
          {chat.pendingDrafts > 0 ? <span>Draft</span> : null}
          {chat.assistantPaused ? <span>Paused</span> : null}
          {!chat.windowOpen ? <span>Closed</span> : null}
        </div>
      </div>
    </button>
  );
}

function LeadCard({
  lead,
  onOpen,
  onStage,
}: {
  lead: Lead;
  onOpen: () => void;
  onStage: (stage: Lead["stage"]) => void;
}) {
  return (
    <article className="lead-card">
      <button className="linkish" onClick={onOpen}>
        {lead.customerName}
      </button>
      <p>{lead.notes}</p>
      <div className="lead-actions">
        {lead.stage !== "won" ? <button onClick={() => onStage("won")}>Won</button> : null}
        {lead.stage !== "lost" ? <button onClick={() => onStage("lost")}>Lost</button> : null}
      </div>
    </article>
  );
}

function labelFor(sender: ConversationDetail["messages"][number]["sender"]): string {
  if (sender === "customer") return "Customer";
  if (sender === "assistant") return "Assistant";
  if (sender === "owner") return "Operator";
  return "System";
}
