## Conversation Tree – State-First Branching Chat

A small but complete demo of a **conversation graph** UI built with **Next.js 15** and the **Vercel AI SDK**.  
Instead of a single linear history, every assistant message can become a **branch**, producing a tree of alternative conversations that you can navigate like a lightweight Git graph for chat.

![Conversation Tree UI](./assets/image.png)
> Screenshot of UI  from the app

---

## Features

- **Graph view sidebar**  
  Visual tree of all chats and branches with colored levels for easier orientation.

- **Branch from any assistant message**  
  Click **Branch** under an assistant turn to fork the conversation from that point.

- **Rename branches**  
  Click the pencil icon on any node in the graph to give it a descriptive name.

- **Delete branches (and sub-branches)**  
  Click the trash icon to remove a branch and all of its descendants. The app automatically picks a sensible new active branch or creates a fresh chat if you delete the last one.

- **New clean chats**  
  Use the **New chat** button at the top of the sidebar to start from a completely empty conversation (a new root node).

- **Auto-scrolling chat panel**  
  The main chat view always scrolls to the latest message when you send, receive, or switch branches.

- **Local persistence**  
  All sessions and branches are stored in `localStorage`, so refreshing the page keeps your tree intact.

---

## Getting Started

### 1. Prerequisites

1. **Node.js** 18+ (or any version supported by Next.js 15).
2. **Gemini API key** from [Google AI Studio](https://aistudio.google.com/) (there is a generous free tier).

### 2. Environment variables

Copy `.env.local.example` to `.env.local` and set your key:

```bash
GOOGLE_GENERATIVE_AI_API_KEY=your_key_here
```

### 3. Install dependencies

```bash
npm install
```

### 4. Run the dev server

```bash
npm run dev
```

Then open `http://localhost:3000` in your browser.

---

## How it Works (High Level)

- **Next.js App Router**  
  The UI lives in `app/page.js` and the streaming AI endpoint in `app/api/chat/route.js`.

- **Vercel AI SDK + Gemini**  
  The client uses `useChat` with `DefaultChatTransport` to stream responses from `gemini-2.5-flash` via the `/api/chat` route.

- **State-first conversation tree**  
  Sessions are stored as an array of `{ id, parentId, name, messages }`.  
  `parentId` turns this flat list into a tree, which the sidebar renders as a branching graph.

- **Local persistence**  
  On each change, the sessions array is serialized to `localStorage` and rehydrated safely on the client after mount to avoid hydration mismatches.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router)
- **LLM tooling:** Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google`)
- **Model:** Google Gemini 2.5 Flash
- **Styling:** Tailwind CSS

You can fork this as a starting point for:

- Playground-style UX for prompt engineering
- A/B testing different conversation paths
- Visual explainers / demos for branching reasoning chains

---

## Claude Code transcript viewer (spike)

A local tree view of your Claude Code sessions (`~/.claude/projects`). Each message is a node; branches and compactions are drawn like a git graph, and side notes (skill text, image notes, status notices) sit inline instead of as fake branches. Select nodes and copy them as a markdown "context pack" to seed a fresh session, or click a message and **Fork here** to start a new session that continues from that point (`claude --resume <id>`; the command is shown to copy).

```bash
npm run viewer   # http://127.0.0.1:4777  (no install needed, Node 18+)
```

- Binds to 127.0.0.1 only and answers only requests for that host. It never changes a transcript: Fork here writes a new session file next to the original, holding the path from the start to the chosen message. Forking needs a same-origin JSON request, so other web pages can't trigger it. Transcripts can hold secrets: do not expose this server.
- `?s=<session path>&all=1` opens a session directly; `all=1` also shows tools, thinking and meta.
- Tests: `node --test viewer/test/`.
- `CLAUDE_PROJECTS_DIR` and `PORT` override the defaults.
