# Conversation Tree

A **state-first** demo: branch conversations (tree) instead of a linear list. Uses the Vercel AI SDK for LLM streaming and React state for branching.

## Prerequisites

1. **Gemini API key:** [Google AI Studio](https://aistudio.google.com/) (free).
2. **Environment:** Copy `.env.local.example` to `.env.local` and set:
   ```bash
   GOOGLE_GENERATIVE_AI_API_KEY=your_key_here
   ```

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Features

- **Sessions (tabs):** Multiple conversation branches in the sidebar.
- **Branch:** On any assistant message, click **Branch** to start a new session with history up to that message.
- **Persistence:** Sessions are saved to `localStorage` so they survive refresh.

## Stack

- Next.js 15 (App Router)
- Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google`)
- Gemini 2.5 Flash
- Tailwind CSS
