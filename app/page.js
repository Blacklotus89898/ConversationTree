"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "conversation-tree-sessions";

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function newSession(messages = [], name = "New branch") {
  return {
    id: generateId(),
    messages: [...messages],
    name,
  };
}

function ChatPanel({ session, onMessagesChange, onBranch }) {
  const { messages, sendMessage, status, setMessages } = useChat({
    id: session.id,
    messages: session.messages,
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: ({ messages: nextMessages }) => {
      onMessagesChange(session.id, nextMessages);
    },
  });

  // Sync messages back to parent when stream finishes so sessions state stays in sync for branching/persistence
  useEffect(() => {
    if (status === "ready" && messages.length > 0) {
      onMessagesChange(session.id, messages);
    }
  }, [session.id, status, messages, onMessagesChange]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-slate-500 text-center py-8">
            Send a message to start the conversation.
          </p>
        )}
        {messages.map((message, index) => (
          <div
            key={message.id}
            className={`flex gap-3 ${
              message.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                message.role === "user"
                  ? "bg-emerald-600/80 text-white"
                  : "bg-slate-800 text-slate-200 border border-slate-700"
              }`}
            >
              <div className="text-sm font-medium opacity-80 mb-1">
                {message.role === "user" ? "You" : "Assistant"}
              </div>
              <div className="whitespace-pre-wrap break-words">
                {message.parts?.length
                  ? message.parts.map((part, i) =>
                      part.type === "text" ? (
                        <span key={i}>{part.text}</span>
                      ) : null
                    )
                  : (message.content != null ? String(message.content) : "")}
              </div>
              {message.role === "assistant" && (
                <button
                  type="button"
                  onClick={() => onBranch(index)}
                  className="mt-2 text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  title="Branch from here"
                >
                  <BranchIcon />
                  Branch
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <form
        className="p-4 border-t border-slate-800"
        onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.input;
          const text = input?.value?.trim();
          if (text) {
            sendMessage({ text });
            input.value = "";
          }
        }}
      >
        <div className="flex gap-2">
          <input
            name="input"
            type="text"
            placeholder="Type a message..."
            disabled={status !== "ready"}
            className="flex-1 rounded-xl bg-slate-800 border border-slate-700 px-4 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
          <button
            type="submit"
            disabled={status !== "ready"}
            className="rounded-xl bg-emerald-600 px-4 py-2.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
        {status === "streaming" && (
          <p className="text-slate-500 text-sm mt-2">Thinking...</p>
        )}
      </form>
    </div>
  );
}

function BranchIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3v12" />
      <path d="M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M15 6a9 9 0 0 0-9 9" />
    </svg>
  );
}

const getInitialSessions = () => [newSession([], "New chat")];

export default function Page() {
  const [sessions, setSessions] = useState(getInitialSessions);
  const [activeSessionId, setActiveSessionId] = useState(null);

  // Load from localStorage after mount to avoid hydration mismatch
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          return;
        }
      }
    } catch (_) {}
    setActiveSessionId(sessions[0]?.id);
  }, []);

  const effectiveActiveId = activeSessionId ?? sessions[0]?.id;
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === effectiveActiveId) ?? sessions[0],
    [sessions, effectiveActiveId]
  );

  const branchSession = useCallback(
    (messageIndex) => {
      if (!activeSession) return;
      const newHistory = activeSession.messages.slice(0, messageIndex + 1);
      const session = newSession(newHistory, `Branch at message ${messageIndex + 1}`);
      setSessions((prev) => [...prev, session]);
      setActiveSessionId(session.id);
    },
    [activeSession]
  );

  const onMessagesChange = useCallback((sessionId, messages) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId ? { ...s, messages } : s
      )
    );
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch (_) {}
  }, [sessions]);

  // Ensure activeSessionId points to an existing session
  useEffect(() => {
    if (sessions.length && effectiveActiveId && !sessions.some((s) => s.id === effectiveActiveId)) {
      setActiveSessionId(sessions[0].id);
    }
  }, [sessions, effectiveActiveId]);

  return (
    <div className="flex h-screen">
      <aside className="w-64 border-r border-slate-800 bg-slate-900/50 flex flex-col">
        <div className="p-3 border-b border-slate-800">
          <h1 className="font-semibold text-slate-200">Conversation Tree</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Click Branch on any reply to fork the chat.
          </p>
        </div>
        <nav className="flex-1 overflow-y-auto p-2">
          {sessions.map((session) => (
            <button
              key={session.id}
              type="button"
              onClick={() => setActiveSessionId(session.id)}
              className={`w-full text-left rounded-lg px-3 py-2 text-sm truncate ${
                session.id === effectiveActiveId
                  ? "bg-emerald-600/30 text-emerald-300 border border-emerald-500/50"
                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              }`}
            >
              {session.name}
            </button>
          ))}
        </nav>
      </aside>
      <main className="flex-1 flex flex-col min-w-0">
        {activeSession && (
          <ChatPanel
            key={activeSession.id}
            session={activeSession}
            onMessagesChange={onMessagesChange}
            onBranch={branchSession}
          />
        )}
      </main>
    </div>
  );
}
