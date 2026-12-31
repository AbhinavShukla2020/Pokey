// The way to Claude. The browser sends the conversation and its tool list; the key stays here.
import Anthropic from "@anthropic-ai/sdk";
import { clean } from "./config.js";

export const MODEL = "claude-opus-5-6";
const EFFORT = new Set(["low", "medium", "high"]);

// Never changes between requests, so it sits at the front of the cached prefix.
const SYSTEM = `You are the tutor inside Pokey, a no-limit hold'em trainer for one player who is learning to play closer to a solver.
The first message of each conversation comes from the app: it says how to answer and gives the solver's facts about the hand. Later messages come from the player.
Keep to poker, this app and learning. If asked for something unrelated, say in one sentence that you can only help with poker here.`;

export class TutorError extends Error {
  /** `why` is for the owner of the server alone. */
  constructor(status, code, message, why) {
    super(message);
    this.status = status;
    this.code = code;
    this.why = why;
  }
}

/* What a question costs.
 *
 * Everything is counted in "tokens of input at full price" (weigh below). Claude Opus 5.6 costs, per million tokens, $4 for input, $20 for
 * output (5 times), $5 to write the five-minute cache (1.25 times) and $0.20 to read it (0.05 times):
 * https://platform.claude.com/docs/en/about-claude/pricing, read on 26 December 2026. So one counted token is $4 / 1,000,000, and
 *   $1 a day for one person  =   250,000 counted tokens, for example 10 answers of 3,000 tokens (150,000) and 100,000 tokens read,
 *   $5 a day for everybody   = 1,250,000 counted tokens,
 *   $30 a month for everybody = 7,500,000 counted tokens.
 * (The limit for everybody used to be 3,000,000 counted tokens, which is $12 a day.) */
const PRICE = 4;
export const dollars = (tokens) => (tokens * PRICE) / 1e6;
export const tokensFor = (usd) => Math.floor((usd * 1e6) / PRICE);
/** Older models that may answer when Opus 5.6 declines cost $5 for input, and a tenth of that to read the cache. */
const DEARER = /^claude-opus-(4|5(?!-[5-9]))/;
/** An answer shorter than this is not worth starting. */
const LEAST = 1500;
const SHUT = "The tutor is not available right now. Everything else works.";
const LIMITED = "You have used today's share of the tutor. Everything else keeps working, and the tutor is back after midnight UTC.";
const ALL_LIMITED = "The tutor has reached this site's limit for today. Everything else keeps working, and the tutor is back after midnight UTC.";
const MONTH_LIMITED = "The tutor has reached this site's limit for this month. Everything else keeps working, and the tutor is back on the 1st.";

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
  const old = DEARER.test(u.model || "");
  return Math.ceil((old ? 1.25 : 1) * ((u.input_tokens || 0) + 1.25 * (u.cache_creation_input_tokens || 0) + (old ? 0.1 : 0.05) * (u.cache_read_input_tokens || 0) + 5 * (u.output_tokens || 0)));
}

/** The most tokens a text can come to: a piece for every four letters, two digits, sign or line. Ordinary English comes to fewer. */
export const most = (s) => (s.match(/[A-Za-z]{1,4}|\d{1,2}|[^\sA-Za-z\d]|\n/g)?.length || 0) + Buffer.byteLength(s.replace(/[\x00-\x7f]+/g, ""));

/** A question of the person's own, and not the second half of a lookup. */
const asks = (messages) => {
  const c = messages.at(-1).content;
  return typeof c === "string" || !c.some((b) => b.type === "tool_result");
};

export function tutor(db, cfg, client) {
  const key = clean(process.env.ANTHROPIC_API_KEY);
  if (client === undefined) client = cfg.on ? new Anthropic({ maxRetries: 2, ...(key && { apiKey: key }) }) : null;
  const busy = new Map();
  const today = () => new Date().toISOString().slice(0, 10);
  // An API key, a token, or a profile from `ant auth login`, which the client looks up by itself.
  const ready = () => !!(cfg.on && client && (client.apiKey || client.authToken || client.credentials));

  /* What the owner set in the app goes before what the environment says. */
  const setting = (name) => {
    const v = db.q("SELECT value FROM settings WHERE name = ?").get(name)?.value;
    return v === undefined ? undefined : +v;
  };
  const limits = () => ({ person: setting("dollars-person") ?? cfg.dailyDollars, total: setting("dollars-total") ?? cfg.dailyTotalDollars, month: setting("dollars-month") ?? cfg.monthlyDollars });
  function setLimits(v) {
    for (const k of ["person", "total", "month"]) if (v[k] !== undefined) db.q("INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").run("dollars-" + k, String(v[k]));
  }

  /** The last time Claude would not work with this key, for the owner's page: {at, why}. An answer clears it. */
  let trouble = null;
  const shut = (why) => ((trouble = { at: Date.now(), why }), new TutorError(503, "no_key", SHUT, why));

  /** Turn anything that went wrong upstream into a code the app knows. Details stay in the log. */
  function explain(e) {
    if (e instanceof TutorError) return e;
    console.error("tutor:", e?.constructor?.name, e?.status ?? "", e?.requestID ?? "", e?.type ?? "");
    const said = String(e?.message || "");
    if (e?.status === 402 || (e?.status < 500 && /credit balance|usage limit|spend(ing)? limit|billing/i.test(said))) return shut("The Claude account of this key has no credit left or has reached its spend limit. See Billing and Spend limits in the Claude Console.");
    if (e instanceof Anthropic.AuthenticationError) return shut("Claude refused the key in ANTHROPIC_API_KEY. It may be wrong, expired or deleted.");
    if (e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return shut("The key may not use the model " + MODEL + ". Check its workspace in the Claude Console.");
    if (e instanceof Anthropic.RateLimitError) return new TutorError(429, "rate_limited", "Claude is busy with this key right now. Try again in a minute.");
    if (e?.status === 413) return new TutorError(413, "prompt_too_large", "This chat has grown too long.");
    if (e instanceof Anthropic.BadRequestError) return new TutorError(400, "upstream_rejected", "Claude could not read that request.");
    if (e instanceof Anthropic.APIConnectionError) return new TutorError(502, "upstream_unreachable", "The server could not reach Claude.");
    return new TutorError(502, "upstream_error", "The answer was interrupted.");
  }

  const missing = () => (cfg.on ? "There is no key: ANTHROPIC_API_KEY is not set on the server." : "The tutor is turned off with TUTOR=off.");

  /**
   * `who`: {id, dollars: this person's own limit or null, owner: no limit but the one for everybody}.
   *
   * Before Claude is asked, the most this answer can cost is written down as spent, and max_tokens is cut to what is left of the day. Afterwards
   * it is replaced by the real cost. So questions sent at the same moment cannot together pass a limit, and an answer that is broken off, or a
   * server that stops in the middle of one, never comes out as free.
   */
  async function answer(who, body, res) {
    const user = who.id;
    if (!ready()) throw new TutorError(503, "no_key", SHUT, missing());
    const ask = checkRequest(body);
    const day = today();
    const used = db.q("SELECT requests, tokens FROM usage WHERE user = ? AND day = ?").get(user, day) || { requests: 0, tokens: 0 };
    // Counted apart from the accounts, so that deleting one does not give its share back.
    const all = db.q("SELECT tokens FROM spent WHERE day = ?").get(day)?.tokens || 0;
    const ever = db.q("SELECT coalesce(sum(tokens), 0) AS n FROM spent WHERE day >= ?").get(day.slice(0, 8) + "01").n;
    const { person, total, month } = limits();
    const mine = who.owner ? Infinity : tokensFor(who.dollars ?? person) - used.tokens;
    const left = tokensFor(month) - ever;
    const everybody = Math.min(tokensFor(total) - all, left);
    const input = Math.ceil(1.25 * most(SYSTEM + JSON.stringify([ask.messages, ask.tools])));
    const room = Math.min(cfg.maxTokens, Math.floor((Math.min(mine, everybody) - input) / 5));
    if ((!who.owner && used.requests >= cfg.dailyRequests) || room < Math.min(LEAST, cfg.maxTokens)) {
      if (mine <= everybody || used.requests >= cfg.dailyRequests) throw new TutorError(429, "day_limit", LIMITED);
      if (left <= tokensFor(total) - all) throw new TutorError(429, "day_limit", MONTH_LIMITED, `The limit for everybody together, $${month} a month, does not leave enough for this answer. You can raise it on the Friends page.`);
      throw new TutorError(429, "day_limit", ALL_LIMITED, `The limit for everybody together, $${total} a day, does not leave enough for this answer. You can raise it on the Friends page.`);
    }
    if ((busy.get(user) || 0) >= cfg.concurrent) throw new TutorError(429, "rate_limited", "Wait for the other answer to finish first.");
    const held = input + 5 * room;
    const count = (requests, tokens, questions = 0) => {
      if (tokens) db.q("INSERT INTO spent (day, tokens) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET tokens = tokens + excluded.tokens").run(day, tokens);
      db.q(`INSERT INTO usage (user, day, requests, tokens, questions) SELECT id, ?, ?, ?, ? FROM users WHERE id = ?
            ON CONFLICT (user, day) DO UPDATE SET requests = requests + excluded.requests, tokens = tokens + excluded.tokens, questions = questions + excluded.questions`).run(day, requests, tokens, questions, user);
    };
    count(1, held, asks(ask.messages) ? 1 : 0);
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
        max_tokens: room,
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
      trouble = null;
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
        send("error", { error: x.message, code: x.code, ...(who.owner && x.why && { why: x.why }) });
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
      if (!whole && began) out = Math.max(out, Math.min(room, Math.ceil(((Date.now() - began) / 1000) * TOKENS_PER_SECOND)));
      // Left before Claude said how long the question was: it keeps the careful estimate made above. Four letters to a token would be far too few for
      // digits or Chinese, and asking and leaving again and again would then cost much more than is counted.
      if (!began && stop.signal.aborted) usage = { input_tokens: input };
      const tokens = Math.max(weigh(usage), weigh({ ...usage, iterations: null, output_tokens: out }));
      count(0, tokens - held);
      res.end();
    }
  }
  /** Does Claude take this key for this model? Asked once when the server starts. It names the model only: nothing is generated, so nothing is paid. */
  async function check() {
    if (!ready()) return missing();
    try {
      await client.models.retrieve(MODEL, {}, { timeout: 15000, maxRetries: 1 });
      return "";
    } catch (e) {
      const x = explain(e);
      return x.why || x.message;
    }
  }
  return { ready, check, answer, explain, limits, setLimits, dollars, trouble: () => (ready() ? trouble : { at: 0, why: missing() }) };
}
