import test from "node:test";
import assert from "node:assert/strict";
import { start, device, fakeClaude, streamMessage, parseEvents, pause } from "./help.js";
import { usable, weigh } from "../src/tutor.js";

const Q = { messages: [{ role: "user", content: "Why fold here?" }] };
const TOOL = { name: "equity", description: "Equity of a hand", input_schema: { type: "object", properties: { hand: { type: "string" } }, required: ["hand"] } };

async function set(t, reply, opt) {
  const fake = await fakeClaude(t, reply);
  const s = await start(t, { claude: fake.client, ...opt });
  const a = device(s.base);
  await a.join("a@example.com");
  const ask = async (body, d = a) => {
    const r = await d.raw("POST", "tutor", body);
    const text = await r.text();
    return { status: r.status, events: r.headers.get("content-type").startsWith("text/event-stream") ? parseEvents(text) : [], ...(r.status !== 200 && JSON.parse(text)), text };
  };
  return { ...fake, s, a, ask };
}

test("streams an answer and asks for it the right way", async (t) => {
  const { ask, seen, a, s } = await set(t, (_, res) => streamMessage(res, [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: "Fold: you are behind their range." }], "end_turn"));
  assert.equal((await a.get("me")).tutor, true);
  const r = await ask({ ...Q, effort: "low" });
  const said = r.events.filter((e) => e.event === "text").map((e) => e.data.text);
  assert.ok(said.length > 1);
  assert.equal(said.join(""), "Fold: you are behind their range.");
  const done = r.events.at(-1);
  assert.equal(done.event, "done");
  assert.equal(done.data.stop_reason, "end_turn");
  assert.deepEqual(done.data.content.map((b) => b.type), ["thinking", "text"]);
  const { body, headers } = seen[0];
  assert.equal(body.model, "claude-opus-5-6");
  assert.deepEqual(body.thinking, { type: "adaptive" });
  assert.deepEqual(body.output_config, { effort: "low" });
  assert.deepEqual(body.cache_control, { type: "ephemeral" });
  assert.equal(body.fallbacks, "default");
  assert.match(headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.equal("tools" in body, false);
  assert.equal(JSON.stringify(r).includes("test-key"), false);
  assert.ok(s.db.q("SELECT tokens FROM usage").get().tokens >= 200);
});

test("tool calls go out and come back unchanged", async (t) => {
  const blocks = [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: "Checking." }, { type: "tool_use", id: "toolu_1", name: "equity", input: { hand: "AKs" } }];
  const { ask, seen } = await set(t, (_, res, n) => (n === 1 ? streamMessage(res, blocks, "tool_use") : streamMessage(res, [{ type: "text", text: "It has 47%." }], "end_turn")));
  const one = (await ask({ ...Q, tools: [TOOL] })).events.at(-1).data;
  assert.equal(one.stop_reason, "tool_use");
  assert.deepEqual(one.content.at(-1).input, { hand: "AKs" });
  const messages = [...Q.messages, { role: "assistant", content: one.content }, { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "47%" }] }];
  const two = (await ask({ messages, tools: [TOOL] })).events.at(-1).data;
  assert.equal(two.stop_reason, "end_turn");
  assert.deepEqual(seen[1].body.messages, messages);
  assert.deepEqual(seen[1].body.tools, [TOOL]);
  assert.equal(seen[1].body.output_config.effort, "medium");
});

test("standing instructions in a block of their own are marked for the cache, and nothing else is", async (t) => {
  const { ask, seen } = await set(t, (_, res) => streamMessage(res, [{ type: "text", text: "Yes." }], "end_turn"));
  const text = (x) => ({ type: "text", text: x });
  const messages = [{ role: "user", content: [text("Rules."), text("This hand.")] }, { role: "assistant", content: "Hm." }, { role: "user", content: [text("a"), text("b")] }];
  assert.equal((await ask({ messages })).status, 200);
  const got = seen[0].body.messages;
  assert.deepEqual(got[0].content, [{ ...text("Rules."), cache_control: { type: "ephemeral" } }, text("This hand.")]);
  assert.deepEqual(got.slice(1), messages.slice(1));
  await ask({ messages: [{ role: "user", content: [text("Only one.")] }] });
  assert.deepEqual(seen[1].body.messages, [{ role: "user", content: [text("Only one.")] }]);
});

test("refusals and cut answers", async (t) => {
  let how;
  const { ask } = await set(t, (_, res) => streamMessage(res, ...how));
  how = [[{ type: "text", text: "Part" }], "refusal"];
  assert.deepEqual((await ask(Q)).events.at(-1).data, { content: [], stop_reason: "refusal", model: "claude-opus-5-6" });
  how = [[{ type: "text", text: "Long" }, { type: "tool_use", id: "t", name: "equity", input: { hand: "A" } }], "max_tokens"];
  const cut = (await ask({ ...Q, tools: [TOOL] })).events.at(-1).data;
  assert.equal(cut.stop_reason, "max_tokens");
  assert.deepEqual(cut.content.map((b) => b.type), ["text"]);
  how = [[], "model_context_window_exceeded"];
  assert.equal((await ask(Q)).events.at(-1).data.code, "prompt_too_large");
});

test("after a fallback only what counts is kept", () => {
  const c = [{ type: "thinking" }, { type: "text", text: "a" }, { type: "tool_use" }, { type: "fallback" }, { type: "thinking" }, { type: "tool_use", id: 2 }];
  assert.deepEqual(usable(c, "tool_use").map((b) => b.type), ["text", "fallback", "thinking", "tool_use"]);
  assert.deepEqual(usable(c, "end_turn").map((b) => b.type), ["text", "fallback", "thinking"]);
  assert.equal(weigh({ input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 }), 325);
  assert.equal(weigh({ input_tokens: 5, iterations: [{ input_tokens: 10 }, { output_tokens: 2 }] }), 20);
});

test("signed-in players only", async (t) => {
  const { ask, seen, s } = await set(t, (_, res) => streamMessage(res, [], "end_turn"));
  const r = await ask(Q, device(s.base));
  assert.equal(r.status, 401);
  assert.equal(r.code, "signed_out");
  assert.equal(seen.length, 0);
});

test("says so when there are no credentials", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  assert.equal((await a.get("me")).tutor, false);
  const r = await a.post("tutor", Q);
  assert.deepEqual([r.status, r.code], [503, "no_key"]);
});

test("daily limits", async (t) => {
  const { ask, seen, s } = await set(t, (_, res) => streamMessage(res, [{ type: "text", text: "ok" }], "end_turn"), { change: (c) => (c.tutor.dailyRequests = 2) });
  assert.equal((await ask(Q)).status, 200);
  assert.equal((await ask(Q)).status, 200);
  const r = await ask(Q);
  assert.deepEqual([r.status, r.code], [429, "day_limit"]);
  assert.equal(seen.length, 2);
  s.db.q("UPDATE usage SET requests = 0, tokens = 250000").run();
  const x = await ask(Q);
  assert.deepEqual([x.status, x.code], [429, "day_limit"]);
  assert.match(x.error, /Everything else keeps working/);
});

test("all accounts share one daily limit, and deleting an account does not give its part back", async (t) => {
  const { ask, seen, s, a } = await set(t, (_, res) => streamMessage(res, [{ type: "text", text: "ok" }], "end_turn"), { change: (c) => (c.tutor.dailyTotalDollars = 0.1) });
  assert.equal((await ask(Q)).status, 200);
  await pause(50);
  s.db.q("UPDATE spent SET tokens = 24000").run();
  assert.equal((await a.post("delete-account", { password: "correct horse battery" })).status, 200);
  assert.equal(s.db.q("SELECT count(*) AS n FROM usage").get().n, 0);
  const b = device(s.base);
  await b.join("b@example.com");
  const r = await ask(Q, b);
  assert.deepEqual([r.status, r.code], [429, "day_limit"]);
  assert.equal(seen.length, 1);
});

test("only plain conversations and plain tools get through", async (t) => {
  const { ask, seen } = await set(t, (_, res) => streamMessage(res, [], "end_turn"));
  const user = (content) => ({ messages: [{ role: "user", content }] });
  const bad = [
    {}, { messages: [] }, { messages: [{ role: "assistant", content: "x" }] }, { messages: [{ role: "system", content: "x" }] },
    { messages: [{ role: "constructor", content: "x" }] }, { messages: [...Q.messages, { role: "assistant", content: "x" }] },
    user(""), user([]), user([{ type: "image", source: { type: "url", url: "http://x" } }]), user([{ type: "document" }]),
    user([{ type: "text", text: "x", cache_control: { type: "ephemeral", ttl: "1h" } }]),
    user([{ type: "tool_result", tool_use_id: "x", content: [{ type: "image" }] }]),
    { ...Q, effort: "max" }, { ...Q, tools: [{ type: "web_search_20260318", name: "web_search" }] }, { ...Q, tools: [TOOL, TOOL] }, { ...Q, tools: "x" },
  ];
  for (const b of bad) {
    const r = await ask(b);
    assert.equal(r.status, 400, JSON.stringify(b));
  }
  assert.equal(seen.length, 0);
  await ask({ ...Q, model: "claude-fable-5-2", max_tokens: 1e6, tools: [{ ...TOOL, type: "custom", defer_loading: true }] });
  assert.equal(seen[0].body.model, "claude-opus-5-6");
  assert.equal(seen[0].body.max_tokens, 16000);
  assert.deepEqual(seen[0].body.tools, [TOOL]);
  assert.equal((await ask(user("x".repeat(600 * 1024)))).code, "prompt_too_large");
});

test("errors upstream become codes, never details", async (t) => {
  let status;
  const { ask } = await set(t, (_, res) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "x", message: "upstream-detail" } })));
  t.mock.method(console, "error", () => {});
  for (const [st, code] of [[401, "no_key"], [429, "rate_limited"], [413, "prompt_too_large"], [400, "upstream_rejected"], [529, "upstream_error"], [500, "upstream_error"]]) {
    status = st;
    const r = await ask(Q);
    assert.equal(r.events.at(-1).event, "error");
    assert.equal(r.events.at(-1).data.code, code);
    assert.equal(r.text.includes("upstream-detail"), false);
  }
});

test("leaving stops Claude, and frees the place", async (t) => {
  const { a, seen, s } = await set(t, (_, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (d) => res.write(`event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
    ev({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, usage: { input_tokens: 700, output_tokens: 1 } } });
    ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
    ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hold on" } });
  });
  const go = async () => {
    const stop = new AbortController();
    const r = await fetch(s.base + "/api/tutor", { method: "POST", signal: stop.signal, headers: { origin: s.base, cookie: a.cookie, "content-type": "application/json" }, body: JSON.stringify(Q) });
    if (r.status === 200) for await (const c of r.body) if (Buffer.from(c).includes("Hold on")) break;
    return { stop, status: r.status };
  };
  for (let i = 0; i < 3; i++) {
    const { stop, status } = await go();
    assert.equal(status, 200);
    stop.abort();
    await pause(100);
    assert.equal(seen[i].closed, true);
  }
  assert.ok(s.db.q("SELECT tokens FROM usage").get().tokens >= 2100, "what was read is still counted");
});

test("two answers at a time per player, and a time limit", async (t) => {
  const { ask } = await set(t, () => {}, { change: (c) => (c.tutor.maxMillis = 300) });
  const all = await Promise.all([ask(Q), ask(Q), ask(Q)]);
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 429]);
  assert.equal(all.find((r) => r.status === 200).events.at(-1).data.code, "timeout");
});
