"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "conversation-tree-sessions";

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function newSession(messages = [], name = "New branch", parentId = null) {
  return {
    id: generateId(),
    messages: [...messages],
    name,
    parentId,
  };
}

function buildSessionTree(sessions) {
  const nodesById = new Map();

  sessions.forEach((session) => {
    nodesById.set(session.id, { ...session, children: [] });
  });

  const roots = [];

  nodesById.forEach((node) => {
    const parentId = node.parentId ?? null;
    if (parentId && nodesById.has(parentId)) {
      nodesById.get(parentId).children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

function ChatPanel({ session, onMessagesChange, onBranch }) {
  const { messages, sendMessage, status } = useChat({
    id: session.id,
    messages: session.messages,
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: ({ messages: nextMessages }) => {
      onMessagesChange(session.id, nextMessages);
    },
  });

  const scrollRef = useRef(null);

  // Sync messages back to parent when a turn finishes so sessions state stays in sync
  useEffect(() => {
    if (status === "ready" && messages.length > 0) {
      onMessagesChange(session.id, messages);
    }
  }, [session.id, status, messages, onMessagesChange]);

  // Auto-scroll to newest message whenever messages change or session switches
  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [session.id, messages.length]);

  return (
    <div className="flex flex-col h-full">
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth"
      >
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

const BRANCH_LEVEL_STYLES = [
  {
    horizontal: "bg-emerald-500/60",
    verticalBorder: "border-emerald-500/60",
    dotActive: "bg-emerald-200",
    dotInactive: "bg-emerald-500/80",
    pillActive:
      "bg-emerald-500/90 text-slate-950 shadow-lg shadow-emerald-500/40",
    pillInactive:
      "bg-slate-900/80 text-slate-200 border border-emerald-500/60 hover:border-emerald-400 hover:text-emerald-100",
  },
  {
    horizontal: "bg-sky-500/60",
    verticalBorder: "border-sky-500/60",
    dotActive: "bg-sky-200",
    dotInactive: "bg-sky-500/80",
    pillActive: "bg-sky-500/90 text-slate-950 shadow-lg shadow-sky-500/40",
    pillInactive:
      "bg-slate-900/80 text-slate-200 border border-sky-500/60 hover:border-sky-400 hover:text-sky-100",
  },
  {
    horizontal: "bg-violet-500/60",
    verticalBorder: "border-violet-500/60",
    dotActive: "bg-violet-200",
    dotInactive: "bg-violet-500/80",
    pillActive:
      "bg-violet-500/90 text-slate-950 shadow-lg shadow-violet-500/40",
    pillInactive:
      "bg-slate-900/80 text-slate-200 border border-violet-500/60 hover:border-violet-400 hover:text-violet-100",
  },
  {
    horizontal: "bg-amber-500/60",
    verticalBorder: "border-amber-500/60",
    dotActive: "bg-amber-200",
    dotInactive: "bg-amber-500/80",
    pillActive: "bg-amber-500/90 text-slate-950 shadow-lg shadow-amber-500/40",
    pillInactive:
      "bg-slate-900/80 text-slate-200 border border-amber-500/60 hover:border-amber-400 hover:text-amber-100",
  },
];

const getInitialSessions = () => [newSession([], "New chat", null)];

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

  const sessionTree = useMemo(() => buildSessionTree(sessions), [sessions]);

  const branchSession = useCallback(
    (messageIndex) => {
      if (!activeSession) return;
      const newHistory = activeSession.messages.slice(0, messageIndex + 1);
      const session = newSession(
        newHistory,
        `Branch at message ${messageIndex + 1}`,
        activeSession.id
      );
      setSessions((prev) => [...prev, session]);
      setActiveSessionId(session.id);
    },
    [activeSession]
  );

  const onMessagesChange = useCallback((sessionId, messages) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, messages } : s))
    );
  }, []);

  const renameSession = useCallback((sessionId, name) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, name } : s))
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
      <aside className="w-80 border-r border-slate-800 bg-slate-900/60 flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <h1 className="font-semibold text-slate-100 tracking-tight">
            Conversation Graph
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Each node is a branch. Click to switch or rename.
          </p>
          <button
            type="button"
            onClick={() => {
              const session = newSession([], "New chat", null);
              setSessions((prev) => [...prev, session]);
              setActiveSessionId(session.id);
            }}
            className="mt-3 w-full rounded-md border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-200 hover:border-emerald-500/60 hover:text-emerald-200"
          >
            New chat
          </button>
        </div>
        <SessionGraph
          sessions={sessionTree}
          activeId={effectiveActiveId}
          onSelect={setActiveSessionId}
          onRename={renameSession}
          onDelete={(sessionId) => {
            setSessions((prev) => {
              const toDelete = new Set();
              const stack = [sessionId];

              while (stack.length) {
                const id = stack.pop();
                if (toDelete.has(id)) continue;
                toDelete.add(id);
                prev.forEach((s) => {
                  if (s.parentId === id) stack.push(s.id);
                });
              }

              const next = prev.filter((s) => !toDelete.has(s.id));

              if (!next.length) {
                const fresh = getInitialSessions();
                setActiveSessionId(fresh[0].id);
                return fresh;
              }

              if (toDelete.has(effectiveActiveId)) {
                setActiveSessionId(next[0].id);
              }

              return next;
            });
          }}
        />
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

function SessionGraph({ sessions, activeId, onSelect, onRename, onDelete }) {
  if (!sessions.length) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
        No sessions yet. Start chatting to create the first node.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto p-4">
      <div className="space-y-4">
        {sessions.map((root) => (
          <SessionNodeTree
            key={root.id}
            node={root}
            depth={0}
            activeId={activeId}
            onSelect={onSelect}
            onRename={onRename}
            onDelete={onDelete}
          />
        ))}
      </div>
    </div>
  );
}

function SessionNodeTree({
  node,
  depth,
  activeId,
  onSelect,
  onRename,
  onDelete,
}) {
  const isActive = node.id === activeId;
  const style =
    BRANCH_LEVEL_STYLES[Math.min(depth, BRANCH_LEVEL_STYLES.length - 1)];

  const handleRename = () => {
    const current = node.name || `Branch ${depth + 1}`;
    const next = window.prompt("Rename branch", current);
    if (!next) return;
    const trimmed = next.trim();
    if (!trimmed) return;
    onRename(node.id, trimmed);
  };

  const horizontalClass = "h-px flex-1 " + style.horizontal;
  const verticalClass = "mt-2 ml-4 pl-3 border-l-2 " + style.verticalBorder;
  const pillClass =
    "flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-colors " +
    (isActive ? style.pillActive : style.pillInactive);
  const dotClass =
    "inline-flex h-2 w-2 rounded-full " +
    (isActive ? style.dotActive : style.dotInactive);

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        {depth > 0 && <div className={horizontalClass} aria-hidden="true" />}
        <button
          type="button"
          onClick={() => onSelect(node.id)}
          className={pillClass}
        >
          <span className={dotClass} />
          <span className="truncate max-w-[7rem]">
            {node.name || `Branch ${depth + 1}`}
          </span>
        </button>
        <button
          type="button"
          onClick={handleRename}
          className="p-1 rounded-full text-[10px] text-slate-500 hover:text-slate-200 hover:bg-slate-800/80"
          title="Rename branch"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(
                "Delete this branch and all its sub-branches? This cannot be undone."
              )
            ) {
              onDelete(node.id);
            }
          }}
          className="p-1 rounded-full text-[10px] text-slate-500 hover:text-red-300 hover:bg-slate-800/80"
          title="Delete branch"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
          </svg>
        </button>
      </div>

      {node.children && node.children.length > 0 && (
        <div className={verticalClass}>
          <div className="space-y-2">
            {node.children.map((child) => (
              <SessionNodeTree
                key={child.id}
                node={child}
                depth={depth + 1}
                activeId={activeId}
                onSelect={onSelect}
                onRename={onRename}
                onDelete={onDelete}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
