// Local viewer for Claude Code transcripts (~/.claude/projects). Binds to 127.0.0.1 only and
// answers only requests addressed to it by that name (no DNS rebinding). It never changes a
// transcript; its one write is "Fork here", which creates a new session file next to the source.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { writeFork } from "./fork.mjs";

const ROOT = path.resolve(process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), ".claude", "projects"));
const PORT = Number(process.env.PORT || 4777);
const HERE = path.dirname(fileURLToPath(import.meta.url));

function safePath(rel) {
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep) || !full.endsWith(".jsonl")) return null;
  return full;
}

function readLines(file) {
  const out = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip partial line */ }
  }
  return out;
}

const metaCache = new Map(); // file -> { mtime, title, firstPrompt, count }; re-read only when the file changes
function fileMeta(full, mtime) {
  const hit = metaCache.get(full);
  if (hit && hit.mtime === mtime) return hit;
  let title = "", firstPrompt = "", count = 0;
  for (const r of readLines(full)) {
    if (r.type === "ai-title" && r.aiTitle) title = r.aiTitle;
    if (r.type === "user" || r.type === "assistant") count++;
    if (!firstPrompt && r.type === "user" && typeof r.message?.content === "string" && !r.isMeta)
      firstPrompt = r.message.content.slice(0, 120);
  }
  const entry = { mtime, title, firstPrompt, count };
  metaCache.set(full, entry);
  return entry;
}

function listSessions() {
  const sessions = [];
  for (const proj of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const dir = path.join(ROOT, proj.name);
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".jsonl")) continue;
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      const { title, firstPrompt, count } = fileMeta(full, stat.mtimeMs);
      const subDir = path.join(dir, f.replace(/\.jsonl$/, ""), "subagents");
      const subagents = fs.existsSync(subDir)
        ? fs.readdirSync(subDir).filter((s) => s.endsWith(".jsonl")).map((s) => path.relative(ROOT, path.join(subDir, s)))
        : [];
      sessions.push({
        rel: path.relative(ROOT, full),
        project: proj.name,
        title: title || firstPrompt || f,
        mtime: stat.mtimeMs,
        count,
        subagents,
      });
    }
  }
  return sessions.sort((a, b) => b.mtime - a.mtime);
}

// Keep only fields the UI needs; drop internal records (api-request, snapshots, ...).
const KEEP_TYPES = new Set(["user", "assistant", "system"]);
function loadSession(file) {
  const links = {}; // uuid -> parentUuid for every record, so hidden records can be skipped over
  const nodes = [];
  for (const r of readLines(file)) {
    const parent = r.parentUuid || r.logicalParentUuid || null; // compaction keeps the link in logicalParentUuid
    if (r.uuid) links[r.uuid] = parent;
    if (!KEEP_TYPES.has(r.type) || !r.uuid) continue;
    nodes.push({
      uuid: r.uuid,
      parentUuid: parent,
      compacted: r.subtype === "compact_boundary",
      type: r.type,
      isMeta: !!r.isMeta,
      isSidechain: !!r.isSidechain,
      timestamp: r.timestamp,
      subtype: r.subtype,
      msgId: r.message?.id,
      model: r.message?.model,
      content: r.message?.content ?? r.content ?? null,
    });
  }
  return { links, nodes };
}

// ---------- global search ----------
const textCache = new Map(); // file -> { mtime, title, rows: [{uuid, type, tool, text, timestamp}] }
function blockText(c, withTools) {
  if (typeof c === "string") return [c, false];
  if (!Array.isArray(c)) return ["", false];
  let tool = false;
  const parts = [];
  for (const b of c) {
    if (b.type === "text") parts.push(b.text);
    else if (withTools && b.type === "tool_use") { tool = true; parts.push(b.name + " " + JSON.stringify(b.input)); }
    else if (withTools && b.type === "tool_result") {
      tool = true;
      parts.push(typeof b.content === "string" ? b.content : (b.content || []).map((x) => x.text || "").join("\n"));
    }
  }
  return [parts.join("\n"), tool];
}
function indexFile(full) {
  const mtime = fs.statSync(full).mtimeMs;
  const hit = textCache.get(full);
  if (hit && hit.mtime === mtime) return hit;
  let title = "";
  const rows = [];
  for (const r of readLines(full)) {
    if (r.type === "ai-title" && r.aiTitle) title = r.aiTitle;
    if ((r.type !== "user" && r.type !== "assistant") || !r.uuid || r.isMeta) continue;
    const [text, tool] = blockText(r.message?.content, true);
    if (text) rows.push({ uuid: r.uuid, type: r.type, tool, text, timestamp: r.timestamp });
  }
  const entry = { mtime, title, rows };
  textCache.set(full, entry);
  return entry;
}
function search(q, withTools, limit = 300) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits = [];
  for (const s of listSessions()) {
    const full = path.join(ROOT, s.rel);
    const { rows } = indexFile(full);
    for (const r of rows) {
      if (r.tool && !withTools) continue;
      const low = r.text.toLowerCase();
      if (!terms.every((t) => low.includes(t))) continue;
      const at = low.indexOf(terms[0]);
      const snippet = r.text.slice(Math.max(0, at - 60), at + 140).replace(/\s+/g, " ");
      hits.push({ rel: s.rel, title: s.title, uuid: r.uuid, type: r.type, tool: r.tool, timestamp: r.timestamp, snippet });
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

const SELF = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
function readBody(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > max) { reject(new Error("body too large")); req.destroy(); } });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

async function fork(req, res) {
  // A page on another site can POST to localhost: insist on our own origin and a JSON body
  // (which a cross-site form cannot send without a CORS preflight we never answer).
  const origin = req.headers.origin || "";
  if (![...SELF].some((h) => origin === `http://${h}`)) return send(res, 403, { error: "cross-origin request refused" });
  if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { error: "JSON only" });
  const { rel, uuid } = JSON.parse(await readBody(req));
  const file = safePath(String(rel || ""));
  if (!file || !fs.existsSync(file) || /[\\/]subagents[\\/]/.test(String(rel))) return send(res, 404, { error: "not found" });
  const title = indexFile(file).title;
  return send(res, 200, writeFork(file, String(uuid || ""), title));
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (!SELF.has(req.headers.host || "")) return send(res, 421, { error: "wrong host" });
    try {
      if (url.pathname === "/api/fork" && req.method === "POST") return await fork(req, res);
      if (url.pathname === "/") return send(res, 200, fs.readFileSync(path.join(HERE, "index.html")), "text/html; charset=utf-8");
      if (url.pathname === "/api/sessions") return send(res, 200, listSessions());
      if (url.pathname === "/api/search")
        return send(res, 200, search(url.searchParams.get("q") || "", url.searchParams.get("tools") === "1"));
      if (url.pathname === "/api/session") {
        const file = safePath(url.searchParams.get("rel") || "");
        if (!file || !fs.existsSync(file)) return send(res, 404, { error: "not found" });
        return send(res, 200, loadSession(file));
      }
      send(res, 404, { error: "not found" });
    } catch (e) {
      send(res, 500, { error: String(e.message || e) });
    }
  })
  .listen(PORT, "127.0.0.1", () => console.log(`Transcript viewer: http://127.0.0.1:${PORT}  (reading ${ROOT})`));
