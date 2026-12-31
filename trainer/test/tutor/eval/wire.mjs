// The app's own chat joined to the server's own code in one process, so that a request is exactly what would be sent:
// tutor.js and coach.js write the conversation, ai.js runs the tools and the rounds, server/src/tutor.js adds the system
// text and the settings. Only the last step differs: a stand-in answers, or, when asked for, the real model.
import { app } from "./load.mjs";
import { tutor as proxy } from "../../../server/src/tutor.js";

/** A database that counts nothing, and limits an evaluation will not meet. */
const db = { q: (sql) => ({ get: () => (/coalesce\(sum/.test(sql) ? { n: 0 } : null), run() {} }) }; // a sum always comes back as a row, as in SQLite
const cfg = { on: true, dailyRequests: 1e9, dailyTokens: 1e12, dailyTotal: 1e12, maxTokens: 16000, concurrent: 9, maxMillis: 300000 };

/**
 * A stand-in for the model. `plan` is a list with one entry per request: [{name, input}] for tool calls, or a text.
 * Once it is used up, it answers "Answer.".
 */
export function standIn(plan, seen) {
  let id = 0;
  return {
    apiKey: "none",
    beta: { messages: { stream(body) {
      seen.push(JSON.parse(JSON.stringify(body)));
      const next = plan.shift() ?? "Answer.";
      const content = typeof next === "string" ? [{ type: "text", text: next }] : next.map((c) => ({ type: "tool_use", id: `toolu_${++id}`, name: c.name, input: c.input || {} }));
      const on = {};
      const s = { on: (k, f) => ((on[k] = f), s), async finalMessage() {
        const m = { content, stop_reason: typeof next === "string" ? "end_turn" : "tool_use", model: body.model, usage: {} };
        on.streamEvent?.({}, m);
        if (typeof next === "string") on.text?.(next);
        return m;
      } };
      return s;
    } } },
  };
}

/** The real client with every request written down. `sum` gathers what it used. */
export function real(client, seen, sum) {
  return {
    apiKey: client.apiKey, authToken: client.authToken, credentials: client.credentials,
    beta: { messages: { stream(body, opt) {
      seen.push(JSON.parse(JSON.stringify(body)));
      const s = client.beta.messages.stream(body, opt);
      s.on("finalMessage", (m) => {
        const u = m.usage || {};
        sum.requests++;
        sum.in += u.input_tokens || 0;
        sum.wrote += u.cache_creation_input_tokens || 0;
        sum.read += u.cache_read_input_tokens || 0;
        sum.out += u.output_tokens || 0;
      });
      return s;
    } } },
  };
}

let way = null; // the server's code around the client in use
const plain = globalThis.fetch;
globalThis.fetch = async (u, opt) => {
  if (u !== "api/tutor") return plain(u, opt);
  const parts = [];
  let done;
  const ended = new Promise((r) => (done = r));
  const res = {
    writeHead() {}, write: (t) => parts.push(t), end: () => done(), once() {}, off() {},
  };
  // Through JSON, as over the wire.
  const job = way.answer("eval", JSON.parse(opt.body), res);
  job.catch((e) => {
    if (!e.code || !e.status) console.error("eval: the server's code failed:", e); // a fault of the code, or of the stand-ins here, and no answer it gives on purpose
    done();
  });
  await ended;
  await job;
  return new Response(parts.join(""), { status: 200 });
};
export const use = (client) => (way = proxy(db, cfg, client));

/** Ask the questions of a case one after another. Returns the chat. `each(i, chat)` is called after every answer. */
export async function talk(chat, asks, each) {
  for (let i = 0; i < asks.length; i++) {
    const q = asks[i];
    await chat.send(q.q, q.how || {});
    await each?.(i, chat);
  }
  return chat;
}
export { app };
