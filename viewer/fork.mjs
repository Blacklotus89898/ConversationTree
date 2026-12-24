// "Fork here": copy the path from a session's start to one message into a new session file,
// so `claude --resume <id>` continues from that message. The source file is never changed.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const isToolResult = (r) =>
  r.type === "user" && Array.isArray(r.message?.content) && r.message.content.some((b) => b.type === "tool_result");

// Records on the path root -> leaf (following compaction links), plus the tool results that
// answer tool calls on that path (parallel calls hang their results off different chunks),
// in file order and cut at the leaf, each moved to session `newId`.
export function forkRecords(records, leafUuid, newId, title) {
  const at = new Map();
  records.forEach((r, i) => r.uuid && at.set(r.uuid, i));
  if (!at.has(leafUuid)) throw new Error("message is not in this session");
  const onPath = new Set();
  for (let u = leafUuid, guard = 0; u && at.has(u) && guard++ < 1e6; ) {
    onPath.add(u);
    const r = records[at.get(u)];
    u = r.parentUuid || r.logicalParentUuid || null;
  }
  // One API message streams as several chunks; parallel tool calls can finish in any order, so
  // the path may pass through only one chunk. Keep every chunk of each message on the path
  // (up to the leaf), plus their ancestors.
  const msgIds = new Set([...onPath].map((u) => records[at.get(u)].message?.id).filter(Boolean));
  const end = at.get(leafUuid);
  for (let i = 0; i <= end; i++) {
    const r = records[i];
    if (r.uuid && r.type === "assistant" && msgIds.has(r.message?.id)) {
      for (let u = r.uuid, guard = 0; u && at.has(u) && !onPath.has(u) && guard++ < 1e6; ) {
        onPath.add(u);
        const p = records[at.get(u)];
        u = p.parentUuid || p.logicalParentUuid || null;
      }
    }
  }
  const keep = records.filter(
    (r, i) => i <= end && r.uuid && (onPath.has(r.uuid) || (isToolResult(r) && onPath.has(r.parentUuid))),
  );
  const moved = keep.map((r) => ({ ...r, sessionId: newId, ...("session_id" in r ? { session_id: newId } : {}) }));
  return [...moved, { type: "ai-title", aiTitle: `Fork of ${title || "session"}`, sessionId: newId }];
}

export function writeFork(sourceFile, leafUuid, title) {
  const records = [];
  for (const line of fs.readFileSync(sourceFile, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); } catch { /* partial line */ }
  }
  const id = randomUUID();
  const out = forkRecords(records, leafUuid, id, title);
  const target = path.join(path.dirname(sourceFile), id + ".jsonl");
  fs.writeFileSync(target, out.map((r) => JSON.stringify(r)).join("\n") + "\n", { flag: "wx" });
  const cwd = [...out].reverse().find((r) => r.cwd)?.cwd ?? null;
  return { id, cwd, file: target, messages: out.filter((r) => r.uuid).length };
}
