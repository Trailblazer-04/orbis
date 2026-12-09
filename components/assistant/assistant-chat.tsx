"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { askBusinessAssistant } from "@/app/dashboard/command-center/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";

type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  provider?: "gemini" | "groq";
  isError?: boolean;
};

const suggestions = [
  "How much revenue did we generate this month?",
  "Which products are running low on stock?",
  "Who are our top customers?",
  "Summarize our recent orders.",
  "What should we focus on improving?",
];

export function AssistantChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isPending, setIsPending] = useState(false);
  const messageEndRef = useRef<HTMLDivElement>(null);
  const requestPendingRef = useRef(false);
  const nextIdRef = useRef(0);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isPending]);

  async function sendQuestion(value: string) {
    const trimmedQuestion = value.trim();
    if (requestPendingRef.current || trimmedQuestion.length < 2) {
      return;
    }

    requestPendingRef.current = true;
    setIsPending(true);
    setQuestion("");

    const previousMessages = messages;
    setMessages((current) => [
      ...current,
      { id: nextIdRef.current++, role: "user", content: trimmedQuestion },
    ]);

    const history = previousMessages
      .filter((message) => !message.isError)
      .slice(-10)
      .map(({ role, content }) => ({ role, content }));

    try {
      const result = await askBusinessAssistant({
        question: trimmedQuestion,
        history,
      });

      setMessages((current) => [
        ...current,
        {
          id: nextIdRef.current++,
          role: "assistant",
          content: result.success ? result.answer : result.message,
          provider: result.success ? result.provider : undefined,
          isError: !result.success,
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: nextIdRef.current++,
          role: "assistant",
          content: "We couldn't send your message. Check your connection and try again.",
          isError: true,
        },
      ]);
    } finally {
      requestPendingRef.current = false;
      setIsPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(question);
  }

  function clearConversation() {
    if (requestPendingRef.current) {
      return;
    }
    setMessages([]);
    nextIdRef.current = 0;
  }

  return (
    <section aria-labelledby="assistant-title" className="assistant-page">
      <header className="assistant-page-header">
        <div>
          <p className="overview-eyebrow">ORBIS INTELLIGENCE</p>
          <h1 id="assistant-title">AI Command Center</h1>
          <p className="assistant-page-description">
            Ask questions about your business and get answers grounded in your
            latest Orbis data.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            className="assistant-clear-button"
            disabled={isPending}
            onClick={clearConversation}
            type="button"
          >
            Clear conversation
          </button>
        )}
      </header>

      <div className="assistant-data-notice">
        <span aria-hidden="true">i</span>
        Your business summary is sent securely to the configured AI provider to
        answer each question. Customer contact details are not included.
      </div>

      <div aria-live="polite" className="assistant-chat-panel">
        {messages.length === 0 ? (
          <div className="assistant-welcome">
            <span className="assistant-welcome-icon">
              <DashboardIcon name="command-center" />
            </span>
            <h2>Your business, in context</h2>
            <p>
              I can help you understand sales, customers, orders, and inventory
              using the data in your workspace.
            </p>
            <div className="assistant-suggestions">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => void sendQuestion(suggestion)}
                  type="button"
                >
                  {suggestion}
                  <span aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="assistant-message-list">
            {messages.map((message) => (
              <article
                className={`assistant-message assistant-message-${message.role}${
                  message.isError ? " assistant-message-error" : ""
                }`}
                key={message.id}
              >
                {message.role === "assistant" && (
                  <span aria-hidden="true" className="assistant-message-avatar">
                    <DashboardIcon name="command-center" />
                  </span>
                )}
                <div className="assistant-message-content">
                  <span className="assistant-message-author">
                    {message.role === "user" ? "You" : "Orbis Assistant"}
                  </span>
                  <p>{message.content}</p>
                  {message.provider && (
                    <span className="assistant-provider-label">
                      Answered with {message.provider === "gemini" ? "Gemini" : "Groq"}
                    </span>
                  )}
                </div>
              </article>
            ))}
            {isPending && (
              <div className="assistant-message assistant-message-assistant">
                <span aria-hidden="true" className="assistant-message-avatar">
                  <DashboardIcon name="command-center" />
                </span>
                <div className="assistant-message-content">
                  <span className="assistant-message-author">Orbis Assistant</span>
                  <p className="assistant-thinking">Checking your business data…</p>
                </div>
              </div>
            )}
            <div ref={messageEndRef} />
          </div>
        )}
      </div>

      <form className="assistant-composer" onSubmit={handleSubmit}>
        <label className="visually-hidden" htmlFor="assistant-question">
          Ask a question about your business
        </label>
        <textarea
          id="assistant-question"
          maxLength={1200}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendQuestion(question);
            }
          }}
          placeholder="Ask a question about your business…"
          rows={2}
          value={question}
        />
        <div className="assistant-composer-footer">
          <span>Enter to send · Shift + Enter for a new line</span>
          <button
            aria-label={isPending ? "Sending question" : "Send question"}
            disabled={isPending || question.trim().length < 2}
            type="submit"
          >
            {isPending ? "Thinking…" : "Ask Orbis"}
            <span aria-hidden="true">↑</span>
          </button>
        </div>
      </form>

      <p className="assistant-history-note">
        This conversation stays in this page only and is cleared when you leave
        or refresh.
      </p>
    </section>
  );
}
