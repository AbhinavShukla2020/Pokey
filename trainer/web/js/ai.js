// Claude, from wherever the app is running.
//
// Hosted on claude.ai, the page asks through the reader's own account (`claude.use("sample")`).
// On our own server it goes through `api/tutor`. Both sit behind one function:
//
//   ask(turns, {onText, onTool, signal, tools, effort}) -> {text, truncated, model}
//
//   turns   [{role: "user" | "assistant", content: string}], starting and ending with the user.
//           The first turn holds the standing instructions and is never dropped.
//   onText  (textSoFar) the whole answer up to now, never a fragment
//   onTool  (name, input) a tool is about to run
//   tools   [{name, description, inputSchema, execute(input)}] functions of this page
//   model   the model that answered when it was the one asked for, otherwise null
//
// Failures are AiError: `code`, a `message` fit to show, `text` (what may stay on screen),
// `off` (hide the feature for now) and `retry` (offering another try makes sense).
import { server } from "./store.js";

export const MODEL = "claude-opus-5-6";
const ROUNDS = 6;
/** Well under the 256 KB the platform reads, so a long chat never fails on size. */
const MAX_CHARS = 120000;
/** A chat that got too long is cut back to this share of it at once, so that it is not cut anew, and paid for in full, with every question. */
const KEEP = 0.6;
const CUT = "[From the app: the part of this chat after this question was left out, because the chat is long. If the player refers to it, ask.]";
/** The longest one lookup may take, in ms: a turn to solve on a slow phone fits, a job that hangs does not. */
export const PATIENCE = 90000;

const SAY = {
  not_granted: "The tutor needs your permission to use Claude. Reload the page and allow it when asked.",
  sampling_disabled: "Claude is not available for this account, so the tutor is off.",
  rate_limited: "You have reached a usage limit for now. Try again later.",
  session_expired: "Sign in again to use the tutor.",
  refused: "Claude declined to answer that. Try asking it another way.",
  empty_completion: "No answer came back. Try a shorter question.",
  prompt_too_large: "This chat has grown too long. Start a new one for the next question.",
  offline: "You are offline. The tutor needs a connection.",
  signed_out: "Sign in to use the tutor.",
  no_key: "The tutor is not available right now. Everything else works.",
  day_limit: "You have used today's share of the tutor. Everything else keeps working, and the tutor is back after midnight UTC.",
  // These come from the iPhone app (ios/), where questions can go through the player's own Claude key.
  no_way: "To chat, add your own Claude key or a server in Phone settings, on the More screen. Everything else works without.",
  bad_key: "Claude did not accept your key. Check it in Phone settings, on the More screen.",
  no_credit: "The Claude account of your key has no credit left. Add some in the Claude Console.",
  own_limit: "You have reached the monthly limit you set for your key. You can change it in Phone settings, on the More screen.",
  too_many_steps: "That took too many lookups. Try a narrower question.",
  other: "The answer was interrupted.",
};
const OFF = new Set(["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed", "no_key", "bad_key", "own_limit"]);

/** Our server tells its owner, and nobody else, what is behind it. */
const reason = (text, why) => (why ? `${text} Only you see this: ${why}` : text);
/** What the server itself says about its limits, which it knows better. */
const said = (v) => (v.code === "day_limit" || v.why ? reason(v.error, v.why) : undefined);

export class AiError extends Error {
  constructor(code, text = "", say) {
    super(say || SAY[code] || (OFF.has(code) ? "Claude is not available here, so the tutor is off." : SAY.other));
    this.code = code;
    this.text = code === "refused" ? "" : text;
    this.off = OFF.has(code);
    this.retry = !this.off && code !== "day_limit" && code !== "refused" && code !== "cancelled" && code !== "prompt_too_large";
  }
}

let blocked = null; // the refusal that switched the feature off for this visit
let hosted; // promise of the sample function, or null

const wait = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(undefined), ms))]);

async function backend() {
  if (window.claude?.use) {
    hosted ??= Promise.resolve(window.claude.use("sample")).catch(() => null);
    const sample = await wait(hosted, 75000);
    return sample ? { kind: "claude", sample } : { why: "Claude is not available in this view, so the tutor is off. Everything else works." };
  }
  if (window.pokeyApp && !window.pokeyApp.tutor && !window.pokeyApp.server) return { why: SAY.no_way };
  if (!navigator.onLine) return { why: SAY.offline };
  if (window.pokeyApp?.tutor) return { kind: "server" }; // the app answers api/tutor itself, with the player's key
  try {
    const me = server.info || (await server.call("me"));
    if (me.tutor && me.user) return { kind: "server" };
    return { why: me.tutor ? SAY.signed_out : reason(SAY.no_key, me.tutorWhy) };
  } catch (e) {
    return { why: e.status === 401 ? SAY.signed_out : "The tutor needs a connection to Claude, and this copy of the app has none." };
  }
}

/** Whether questions can be asked, and if not, why in words for the player. */
export async function aiReady() {
  if (blocked) return { ok: false, why: blocked.message };
  const b = await backend();
  return { ok: !!b.kind, why: b.why || "" };
}

/** Same-role neighbours joined, and the middle of a very long chat left out. */
export function tidy(turns) {
  const out = [];
  for (const t of turns) {
    const content = String(t.content ?? "").trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last?.role === t.role) last.content += "\n\n" + content;
    else out.push({ role: t.role, content, ...(t.fixed && !out.length && { fixed: t.fixed }) });
  }
  while (out.length && out[out.length - 1].role !== "user") out.pop();
  // Leave out the oldest exchanges in pairs (answer, question), so roles keep alternating. Worked out from the start each
  // time, so a longer chat is cut at the same place until it is too long again, and what was sent before can come from the cache.
  const len = (k) => out[k].content.length;
  let size = len(0);
  let from = 1;
  for (let k = 1; k < out.length; k++) {
    size += len(k);
    if (size > MAX_CHARS) while (size > MAX_CHARS * KEEP && from + 2 < k + 1 && from + 2 < out.length) size -= len(from) + len(from + 1), (from += 2);
  }
  if (from > 1) {
    out.splice(1, from - 1);
    out[0].content += "\n\n" + CUT;
  }
  return out;
}

/** Tool failures go back to Claude as words, so it can correct itself or say what is missing. */
async function run(tool, input, onTool, signal) {
  onTool?.(tool.name, input || {});
  let timer;
  let quit;
  // Stop works during a lookup too, and one that never ends does not hold up the answer.
  const out = await Promise.race([
    Promise.resolve(tool.execute(input && typeof input === "object" && !Array.isArray(input) ? input : {})),
    new Promise((_, no) => (timer = setTimeout(() => no(new Error("This lookup took too long and was given up. Answer without it and say what you could not check.")), PATIENCE))),
    new Promise((_, no) => signal?.addEventListener("abort", (quit = () => no(new Error("Stopped."))), { once: true })),
  ]).finally(() => (clearTimeout(timer), quit && signal?.removeEventListener("abort", quit)));
  return typeof out === "string" ? out : JSON.stringify(out);
}

export async function ask(turns, { onText, onTool, signal, tools = [], effort = "high" } = {}) {
  if (blocked) throw blocked;
  // Stop works while the page is still waiting for the platform.
  const b = await Promise.race([backend(), new Promise((r) => signal?.addEventListener("abort", () => r({}), { once: true }))]);
  if (signal?.aborted) throw new AiError("cancelled");
  if (!b.kind) throw new AiError("unavailable", "", b.why);
  const opt = { onText, onTool, signal, tools, effort };
  try {
    return await (b.kind === "claude" ? viaClaude(b.sample, tidy(turns), opt) : viaServer(tidy(turns), opt));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError(signal?.aborted ? "cancelled" : e?.code || "upstream_error", e?.text);
    if (err.off) blocked = err;
    throw err;
  }
}

async function viaClaude(sample, turns, { onText, onTool, signal, tools, effort }) {
  const caps = tools.length ? await sample.limits().catch(() => null) : null;
  const list = caps?.tools ? tools.slice(0, caps.tools.maxCount || tools.length) : [];
  const r = await sample(turns, {
    model: MODEL, modelTier: "complex", effort, cache: false, signal,
    onText: ({ text }) => onText?.(text),
    ...(list.length && { tools: list.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: (input) => run(t, input, onTool, signal).catch((e) => "Error: " + (e?.message || e)) })) }),
  });
  return { text: r.text, truncated: !!r.truncated, model: r.modelApplied || null };
}

/** The server sends something every 15 seconds, also while Claude thinks. After this long without a word the connection is
 *  gone, as happens when a phone had the app in the background, and nothing would ever say so. */
const QUIET = 40;
/** `p`, or a failure after `QUIET` seconds, counted in ticks: time the page spent frozen is no silence of the server's. */
const heard = (p) => new Promise((res, rej) => {
  let n = 0;
  const t = setInterval(() => ++n >= QUIET && rej(new Error("silence")), 1000);
  p.then(res, rej).finally(() => clearInterval(t));
});

/** Read server-sent events off a response: yields {event, data}. */
async function* events(res) {
  const dec = new TextDecoder();
  const reader = res.body.getReader();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await heard(reader.read());
      buf += dec.decode(value, { stream: !done });
      if (done) buf += "\n\n";
      const parts = buf.split(/\r?\n\r?\n/);
      buf = done ? "" : parts.pop();
      for (const p of parts) {
        let event = "message";
        const data = [];
        for (const l of p.split(/\r?\n/)) {
          if (l.startsWith("event:")) event = l.slice(6).trim();
          else if (l.startsWith("data:")) data.push(l.slice(5).replace(/^ /, ""));
        }
        if (data.length) yield { event, data: JSON.parse(data.join("\n")) };
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

async function viaServer(turns, { onText, onTool, signal, tools, effort }) {
  // The standing instructions are the same in every chat, so they go in a block of their own that the server lets Claude cache.
  const messages = turns.map((t) => ({ role: t.role, content: t.fixed && t.fixed < t.content.length ? [{ type: "text", text: t.content.slice(0, t.fixed) }, { type: "text", text: t.content.slice(t.fixed) }] : t.content }));
  const spec = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
  let text = "";
  for (let round = 0; round < ROUNDS; round++) {
    // Each round starts a new paragraph, as on claude.ai.
    let gap = text ? "\n\n" : "";
    let done = null;
    let res;
    try {
      res = await fetch("api/tutor", { method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ messages, tools: spec, effort }) });
    } catch {
      throw new AiError(signal?.aborted ? "cancelled" : navigator.onLine ? "upstream_error" : "offline", text);
    }
    if (!res.ok) {
      const v = await res.json().catch(() => ({}));
      throw new AiError(v.code || { 401: "session_expired", 429: "rate_limited", 413: "prompt_too_large" }[res.status] || "upstream_error", text, said(v));
    }
    try {
      for await (const { event, data } of events(res)) {
        if (event === "text" && data.text) {
          text += gap + data.text;
          gap = "";
          onText?.(text);
        } else if (event === "error") throw new AiError(data.code || "upstream_error", text, said(data));
        else if (event === "done") {
          done = data;
          break;
        }
      }
    } catch (e) {
      throw e instanceof AiError ? e : new AiError(signal?.aborted ? "cancelled" : "upstream_error", text);
    }
    if (!done) throw new AiError("upstream_error", text);
    if (done.stop_reason === "refusal") throw new AiError("refused");
    if (done.stop_reason !== "tool_use") {
      if (!text.trim()) throw new AiError("empty_completion");
      return { text, truncated: done.stop_reason === "max_tokens", model: !done.model || String(done.model).startsWith(MODEL) ? MODEL : null };
    }
    const results = await Promise.all(done.content.filter((c) => c.type === "tool_use").map(async (c) => {
      const tool = tools.find((t) => t.name === c.name);
      try {
        if (!tool) throw new Error("There is no tool with that name.");
        return { type: "tool_result", tool_use_id: c.id, content: await run(tool, c.input, onTool, signal) };
      } catch (e) {
        return { type: "tool_result", tool_use_id: c.id, content: "Error: " + (e.message || e), is_error: true };
      }
    }));
    if (signal?.aborted) throw new AiError("cancelled", text);
    // Rather than ending in an error after the last lookup, Claude is told that it was the last.
    const last = round === ROUNDS - 2 && [{ type: "text", text: "[From the app: that was the last lookup for this question. Answer now with what you have, and say what you could not check.]" }];
    messages.push({ role: "assistant", content: done.content }, { role: "user", content: [...results, ...(last || [])] });
  }
  if (text.trim()) return { text, truncated: true, model: MODEL };
  throw new AiError("too_many_steps", text);
}
