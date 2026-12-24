import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { forkRecords, writeFork } from "../fork.mjs";

// Session: u1 -> a1(tool A) -> a2(tool B, same msg) ; rA (result of A, parent a1) ; rB (parent a2) -> a3 -> u2 -> a4
// plus a rewind branch u2b off a3, a hidden api-request record and a side note off a1.
const S = "old-session";
const R = [
  { type: "user", uuid: "u1", parentUuid: null, sessionId: S, cwd: "C:/proj", message: { content: "hi" } },
  { type: "api-request", sessionId: S },
  { type: "assistant", uuid: "a1", parentUuid: "u1", sessionId: S, message: { id: "m1", content: [{ type: "tool_use", id: "tA" }] } },
  { type: "assistant", uuid: "a2", parentUuid: "a1", sessionId: S, message: { id: "m1", content: [{ type: "tool_use", id: "tB" }] } },
  { type: "user", uuid: "rA", parentUuid: "a1", sessionId: S, message: { content: [{ type: "tool_result", tool_use_id: "tA" }] } },
  { type: "user", uuid: "note", parentUuid: "a1", sessionId: S, isMeta: true, message: { content: "skill text" } },
  { type: "user", uuid: "rB", parentUuid: "a2", sessionId: S, message: { content: [{ type: "tool_result", tool_use_id: "tB" }] } },
  { type: "assistant", uuid: "a3", parentUuid: "rB", sessionId: S, message: { id: "m2", content: [{ type: "text", text: "done" }] } },
  { type: "user", uuid: "u2", parentUuid: "a3", sessionId: S, message: { content: "next" } },
  { type: "assistant", uuid: "a4", parentUuid: "u2", sessionId: S, message: { id: "m3", content: [{ type: "text", text: "ok" }] } },
  { type: "user", uuid: "u2b", parentUuid: "a3", sessionId: S, message: { content: "other branch" } },
  { type: "ai-title", aiTitle: "Old", sessionId: S },
];

test("fork keeps only the path to the chosen message, with every tool result on it", () => {
  const out = forkRecords(R, "u2", "new-id", "Old");
  assert.deepEqual(out.filter((r) => r.uuid).map((r) => r.uuid), ["u1", "a1", "a2", "rA", "rB", "a3", "u2"]);
});

test("fork drops later messages, other branches, side notes and internal records", () => {
  const ids = forkRecords(R, "u2", "new-id", "Old").map((r) => r.uuid ?? r.type);
  for (const gone of ["a4", "u2b", "note", "api-request"]) assert.ok(!ids.includes(gone), gone);
});

test("fork rewrites the session id and adds a title", () => {
  const out = forkRecords(R, "u2", "new-id", "Old");
  assert.ok(out.every((r) => r.sessionId === "new-id"));
  assert.deepEqual(out.at(-1), { type: "ai-title", aiTitle: "Fork of Old", sessionId: "new-id" });
  assert.equal(R[0].sessionId, S, "source records are not mutated");
});

test("fork follows compaction links", () => {
  const recs = [
    { type: "user", uuid: "x1", parentUuid: null, sessionId: S, message: { content: "before" } },
    { type: "system", uuid: "cb", parentUuid: null, logicalParentUuid: "x1", subtype: "compact_boundary", sessionId: S },
    { type: "user", uuid: "x2", parentUuid: "cb", sessionId: S, message: { content: "after" } },
  ];
  assert.deepEqual(forkRecords(recs, "x2", "n", "t").filter((r) => r.uuid).map((r) => r.uuid), ["x1", "cb", "x2"]);
});

test("unknown message is an error", () => {
  assert.throws(() => forkRecords(R, "nope", "n", "t"), /not in this session/);
});

test("writeFork creates a new file next to the source and never overwrites", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-"));
  const src = path.join(dir, "old-session.jsonl");
  fs.writeFileSync(src, R.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const before = fs.readFileSync(src, "utf8");
  const res = writeFork(src, "u2", "Old");
  assert.match(res.id, /^[0-9a-f-]{36}$/);
  assert.equal(res.cwd, "C:/proj");
  const lines = fs.readFileSync(path.join(dir, res.id + ".jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.filter((r) => r.uuid).length, 7);
  assert.equal(fs.readFileSync(src, "utf8"), before, "source untouched");
});

test("fork keeps every chunk of a parallel tool message even when results finish out of order", () => {
  const recs = [
    { type: "user", uuid: "u1", parentUuid: null, sessionId: S, message: { content: "go" } },
    { type: "assistant", uuid: "a1", parentUuid: "u1", sessionId: S, message: { id: "m1", content: [{ type: "tool_use", id: "tA" }] } },
    { type: "assistant", uuid: "a2", parentUuid: "a1", sessionId: S, message: { id: "m1", content: [{ type: "tool_use", id: "tB" }] } },
    { type: "user", uuid: "rB", parentUuid: "a2", sessionId: S, message: { content: [{ type: "tool_result", tool_use_id: "tB" }] } },
    { type: "user", uuid: "rA", parentUuid: "a1", sessionId: S, message: { content: [{ type: "tool_result", tool_use_id: "tA" }] } },
    { type: "assistant", uuid: "a3", parentUuid: "rA", sessionId: S, message: { id: "m2", content: [{ type: "text", text: "both done" }] } },
  ];
  assert.deepEqual(forkRecords(recs, "a3", "n", "t").filter((r) => r.uuid).map((r) => r.uuid), ["u1", "a1", "a2", "rB", "rA", "a3"]);
  assert.deepEqual(forkRecords(recs, "rA", "n", "t").filter((r) => r.uuid).map((r) => r.uuid), ["u1", "a1", "a2", "rB", "rA"]);
});
