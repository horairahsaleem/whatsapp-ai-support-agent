import { useEffect, useMemo, useRef, useState } from "react";
import type { AppState, ConversationDetail, ConversationSummary, Lead, Product } from "../shared/types";
import { api } from "./api";

const SAMPLE_PROMPTS = [
  { label: "English mug", phone: "15550101001", name: "Amina Rahman", text: "Do you still have the Cedar Mug?" },
  { label: "Roman Urdu bowl", phone: "15550101002", name: "Bilal Khan", text: "Bowl ki tasveer bhej do" },
  { label: "Wedding order", phone: "15550101991", name: "Layla Noor", text: "I want to order 10 gift sets for a wedding." },
  { label: "Ask for owner", phone: "15550101992", name: "Hamza Ali", text: "Owner se baat karni hai" },
  { label: "Voice note", phone: "15550101993", name: "Rania Shah", text: "", kind: "audio" as const },
];

function formatTime(iso: string | null, nowIso: string): string {
  if (!iso) return "—";
  const delta = Date.parse(nowIso) - Date.parse(iso);
  const minutes = Math.max(0, Math.round(delta / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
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
  const [composerRole, setComposerRole] = useState<"customer" | "owner">("customer");
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
      setError(caught instanceof Error ? caught.message : "Could not load the inbox");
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
    return <div className="boot">{error ?? "Opening the Cedar & Clay inbox…"}</div>;
  }

  const pendingDraft = conversation?.messages.find((message) => message.status === "draft");

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true" />
          <div>
            <strong>Cedar & Clay</strong>
            <span>WhatsApp customer assistant · demo inbox</span>
          </div>
        </div>
        <div className="top-actions">
          <span className={`mode-pill ${state.agentMode}`}>{state.agentMode === "offline" ? "Offline demo mode" : "OpenAI mode"}</span>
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
            Reset demo
          </button>
        </div>
      </header>

      <p className="notice">{state.notice}</p>
      {error ? <p className="error">{error}</p> : null}

      <main className="workspace">
        <aside className="rail">
          <div className="rail-head">
            <h2>Inbox</h2>
            <span>{state.conversations.length} chats</span>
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
                  {conversation.assistantPaused ? <span className="flag paused">Owner takeover</span> : null}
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
                          <figure>
                            <img src={product.imagePath} alt={product.name} />
                            <figcaption>
                              {product.name} · ${product.priceUsd}
                            </figcaption>
                          </figure>
                        ) : null}
                        {message.toolTrace.length > 0 ? (
                          <small>Tools: {message.toolTrace.map((trace) => trace.name).join(", ")}</small>
                        ) : null}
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
                <div className="segmented">
                  <button className={composerRole === "customer" ? "active" : ""} onClick={() => setComposerRole("customer")}>
                    As customer
                  </button>
                  <button className={composerRole === "owner" ? "active" : ""} onClick={() => setComposerRole("owner")}>
                    As owner
                  </button>
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const text = composer.trim();
                    if (!text) return;
                    run(async () => {
                      if (composerRole === "customer") {
                        await api.inbound({ phone: conversation.phone, name: conversation.name, text });
                      } else {
                        await api.ownerMessage(conversation.id, text);
                      }
                      setComposer("");
                      await refresh(conversation.id);
                    });
                  }}
                >
                  <input
                    value={composer}
                    onChange={(event) => setComposer(event.target.value)}
                    placeholder={
                      composerRole === "customer"
                        ? "Type a sample customer message in English or Roman Urdu"
                        : "Reply as the owner. This pauses the assistant."
                    }
                  />
                  <button type="submit" disabled={busy}>
                    Send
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
                            kind: prompt.kind,
                          });
                          const next = await api.state();
                          const match = next.conversations.find((chat) => chat.phone === prompt.phone);
                          await refresh(match?.id ?? conversation.id);
                        })
                      }
                    >
                      {prompt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="empty">Select a conversation to review the thread.</div>
          )}
        </section>

        <aside className="side">
          <section>
            <h3>Demo clock</h3>
            <p className="clock">{formatClock(state.now)}</p>
            <p className="muted">Advance time to test follow-ups and the 24-hour window.</p>
            <div className="clock-actions">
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
            </div>
          </section>

          {conversation ? (
            <section>
              <h3>Chat controls</h3>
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
                <p className="muted">Send as owner to take over this chat.</p>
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
  if (sender === "owner") return "Owner";
  return "System";
}
