// The way to Claude. The browser sends the conversation and its tool list; the key stays here.
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-6";
const EFFORT = new Set(["low", "medium", "high"]);

// Never changes between requests, so it sits at the front of the cached prefix.
const SYSTEM = `You are the tutor inside Pokey, a no-limit hold'em trainer for one player who is learning to play closer to a solver.
The first message of each conversation comes from the app: it says how to answer and gives the solver's facts about the hand. Later messages come from the player.
Keep to poker, this app and learning. If asked for something unrelated, say in one sentence that you can only help with poker here.`;

export class TutorError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const bad = (m) => new TutorError(400, "bad_request", m);
const isText = (v) => typeof v === "string" && v.length > 0;
/** What an answer is taken to have cost for each second it ran, when it was cut off before saying. */
const TOKENS_PER_SECOND = 100;
const only = (o, keys) => Object.keys(o).every((k) => keys.includes(k));

// What the app itself can have in a conversation. Files, links and Anthropic's own paid tools are
// left out, so the endpoint cannot be used to run up other kinds of cost.
const BLOCK = {
  user: {
    text: (b) => isText(b.text) && only(b, ["type", "text"]),
    tool_result: (b) => isText(b.tool_use_id) && only(b, ["type", "tool_use_id", "content", "is_error"])
      && (typeof b.content === "string" || (Array.isArray(b.content) && b.content.every((c) => c?.type === "text" && BLOCK.user.text(c)))),
  },
  // Claude's own blocks come back exactly as they were sent; their inner fields are its business.
  assistant: Object.fromEntries(["text", "thinking", "redacted_thinking", "tool_use", "fallback"].map((t) => [t, (b) => !("cache_control" in b)])),
};

export function checkRequest(body) {
  const { messages, tools = [], effort = "medium" } = body || {};
  if (!Array.isArray(messages) || !messages.length || messages.length > 400) throw bad("The conversation is missing or too long.");
  for (const m of messages) {
    const kinds = Object.hasOwn(BLOCK, m?.role) ? BLOCK[m.role] : null;
    if (!kinds) throw bad("A message has an unknown role.");
    if (isText(m.content)) continue;
    if (!Array.isArray(m.content) || !m.content.length) throw bad("A message is empty.");
    for (const b of m.content) if (!Object.hasOwn(kinds, b?.type) || !kinds[b.type](b)) throw bad("A message holds something the tutor does not take.");
  }
  if (messages[0].role !== "user" || messages.at(-1).role !== "user") throw bad("The conversation must start and end with the player.");
  if (!Array.isArray(tools) || tools.length > 16) throw bad("Too many tools.");
  const names = new Set();
  const list = tools.map((t) => {
    if (!isText(t?.name) || !/^[A-Za-z0-9_-]{1,64}$/.test(t.name) || names.has(t.name) || t.input_schema?.type !== "object") throw bad("A tool is not described properly.");
    names.add(t.name);
    // Tool inputs here are a line or a hand, so the API's own buffering and checking is worth more
    // than streaming them early: `eager_input_streaming` stays off.
    return { name: t.name, description: String(t.description || "").slice(0, 4000), input_schema: t.input_schema };
  });
  if (!EFFORT.has(effort)) throw bad("Effort must be low, medium or high.");
  return { messages: messages.map(({ role, content }) => ({ role, content })), tools: list, effort };
}

/** The app sends its standing instructions as a text block of their own in front. They are the same in every chat, so the
 *  cache may keep them apart from the hand: the next hand then pays in full only for what is new. */
export function marked(messages) {
  const [m, ...rest] = messages;
  if (!Array.isArray(m.content) || m.content.length < 2 || m.content[0].type !== "text") return messages;
  return [{ ...m, content: [{ ...m.content[0], cache_control: { type: "ephemeral" } }, ...m.content.slice(1)] }, ...rest];
}

/** Content that is safe to show, act on and send back next round. */
export function usable(content, stop) {
  let out = content;
  // After a refusal in mid-answer another model carries on in the same message. What the first one
  // was thinking or about to call does not count, and the API does not want it back.
  const cut = out.findLastIndex((b) => b.type === "fallback");
  if (cut > 0) out = out.filter((b, i) => i >= cut || b.type === "text");
  // A call cut short by a limit can look complete; it must not be run.
  if (stop !== "tool_use") out = out.filter((b) => b.type !== "tool_use");
  return out;
}

/** Size of a request in "input tokens at full price", so cached reading counts little and writing counts five times. */
export function weigh(u = {}) {
  // With a fallback, each model's part is listed on its own and the total covers only the last.
  if (u.iterations?.length) return u.iterations.reduce((n, x) => n + weigh({ ...x, iterations: null }), 0);
  return Math.ceil((u.input_tokens || 0) + 1.25 * (u.cache_creation_input_tokens || 0) + 0.05 * (u.cache_read_input_tokens || 0) + 5 * (u.output_tokens || 0));
}

export function tutor(db, cfg, client) {
  if (client === undefined) client = cfg.on ? new Anthropic({ maxRetries: 2 }) : null;
  const busy = new Map();
  const today = () => new Date().toISOString().slice(0, 10);
  // An API key, a token, or a profile from `ant auth login`, which the client looks up by itself.
  const ready = () => !!(cfg.on && client && (client.apiKey || client.authToken || client.credentials));

  /** Turn anything that went wrong upstream into a code the app knows. Details stay in the log. */
  function explain(e) {
    if (e instanceof TutorError) return e;
    console.error("tutor:", e?.constructor?.name, e?.status ?? "", e?.requestID ?? "", e?.type ?? "");
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError || e?.status === 402) {
      return new TutorError(503, "no_key", "The tutor is not set up properly on this server.");
    }
    if (e instanceof Anthropic.RateLimitError) return new TutorError(429, "rate_limited", "Claude is busy with this key right now. Try again in a minute.");
    if (e?.status === 413) return new TutorError(413, "prompt_too_large", "This chat has grown too long.");
    if (e instanceof Anthropic.BadRequestError) return new TutorError(400, "upstream_rejected", "Claude could not read that request.");
    if (e instanceof Anthropic.APIConnectionError) return new TutorError(502, "upstream_unreachable", "The server could not reach Claude.");
    return new TutorError(502, "upstream_error", "The answer was interrupted.");
  }

  async function answer(user, body, res) {
    if (!ready()) throw new TutorError(503, "no_key", "The tutor is not set up on this server.");
    const ask = checkRequest(body);
    const day = today();
    const used = db.q("SELECT requests, tokens FROM usage WHERE user = ? AND day = ?").get(user, day) || { requests: 0, tokens: 0 };
    if (used.requests >= cfg.dailyRequests || used.tokens >= cfg.dailyTokens) throw new TutorError(429, "rate_limited", "You have reached today's limit for the tutor. It starts again at midnight UTC.");
    // Counted apart from the accounts, so that deleting one does not give its share back.
    const all = db.q("SELECT tokens FROM spent WHERE day = ?").get(day)?.tokens || 0;
    if (all >= cfg.dailyTotal) throw new TutorError(429, "rate_limited", "The tutor has reached this server's limit for today. It starts again at midnight UTC.");
    if ((busy.get(user) || 0) >= cfg.concurrent) throw new TutorError(429, "rate_limited", "Wait for the other answer to finish first.");
    const count = (requests, tokens) => {
      if (tokens) db.q("INSERT INTO spent (day, tokens) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET tokens = tokens + excluded.tokens").run(day, tokens);
      db.q(`INSERT INTO usage (user, day, requests, tokens) SELECT id, ?, ?, ? FROM users WHERE id = ?
            ON CONFLICT (user, day) DO UPDATE SET requests = requests + excluded.requests, tokens = tokens + excluded.tokens`).run(day, requests, tokens, user);
    };
    count(1, 0);
    busy.set(user, (busy.get(user) || 0) + 1);

    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
    const send = (event, data) => res.writableEnded || res.destroyed || res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.write(": open\n\n");

    const stop = new AbortController();
    let late = false;
    const gone = () => stop.abort();
    res.once("close", gone);
    if (res.destroyed || res.closed) gone(); // left while the question was still arriving
    // Claude can think for a while before the first word; the comments keep proxies from hanging up.
    const beat = setInterval(() => res.destroyed || res.write(": thinking\n\n"), 15000);
    const limit = setTimeout(() => ((late = true), stop.abort()), cfg.maxMillis);
    let usage = {};
    let chars = 0;
    let began = 0; // when Claude started to answer
    let whole = false;
    try {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: cfg.maxTokens,
        thinking: { type: "adaptive" },
        output_config: { effort: ask.effort },
        system: SYSTEM,
        messages: marked(ask.messages),
        ...(ask.tools.length && { tools: ask.tools }),
        cache_control: { type: "ephemeral" },
        // If a safety check declines a harmless question, another Claude model answers in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }, { signal: stop.signal });
      stream.on("streamEvent", (_, soFar) => {
        began ||= Date.now();
        usage = soFar.usage || usage;
      });
      stream.on("text", (delta) => {
        chars += delta.length;
        send("text", { text: delta });
      });
      const m = await stream.finalMessage();
      whole = true;
      switch (m.stop_reason) {
        case "refusal":
          send("done", { content: [], stop_reason: "refusal", model: m.model });
          break;
        case "model_context_window_exceeded":
          send("error", { error: "This chat has grown too long.", code: "prompt_too_large" });
          break;
        default:
          send("done", { content: usable(m.content, m.stop_reason), stop_reason: m.stop_reason, model: m.model });
      }
    } catch (e) {
      if (late) send("error", { error: "That took too long. Try a narrower question.", code: "timeout" });
      else if (!stop.signal.aborted) {
        const x = explain(e);
        send("error", { error: x.message, code: x.code });
      }
    } finally {
      clearInterval(beat);
      clearTimeout(limit);
      res.off("close", gone);
      const n = busy.get(user) - 1;
      n ? busy.set(user, n) : busy.delete(user);
      // An interrupted answer never reports its final size. Its text and its time are measured instead:
      // thinking is paid for but not seen, and leaving early must not make it free.
      let out = Math.ceil(chars / 4);
      if (!whole && began) out = Math.max(out, Math.min(cfg.maxTokens, Math.ceil(((Date.now() - began) / 1000) * TOKENS_PER_SECOND)));
      if (!began && stop.signal.aborted) usage = { input_tokens: Math.ceil(JSON.stringify(ask).length / 4) };
      const tokens = Math.max(weigh(usage), weigh({ ...usage, iterations: null, output_tokens: out }));
      if (tokens) count(0, tokens);
      res.end();
    }
  }
  return { ready, answer, explain };
}
