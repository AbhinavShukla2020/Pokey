// The evaluation set without a model: every request can be built and holds what its answer needs, every lookup named in a
// case is really made, and the reference answers pass the same checks a real answer will have to pass.
import "./eval/sample-only.mjs"; // before anything that opens the library
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { CASES } from "./eval/cases.mjs";
import { app, faultsOf, playCase } from "./eval/play.mjs";
import { checkRequest } from "../../server/src/tutor.js";
after(app.stop);

test("25 cases, each with its own name", () => {
  assert.ok(CASES.length >= 25);
  assert.equal(new Set(CASES.map((x) => x.id)).size, CASES.length);
  for (const x of CASES) for (const t of x.turns) assert.ok(t.want?.length && t.must, `${x.id} says what a good answer holds`);
});
const whole = (c) => (typeof c === "string" ? c : c.map((b) => b.text).join(""));
/** What the app sent: the server only adds one mark for the cache, on the standing instructions in front. */
function sent(messages) {
  const l = structuredClone(messages);
  const [a, ...rest] = Array.isArray(l[0].content) ? l[0].content : [{}];
  if (rest.length) {
    assert.deepEqual(a.cache_control, { type: "ephemeral" });
    delete a.cache_control;
  }
  assert.doesNotMatch(JSON.stringify(l), /"cache_control"/);
  return l;
}
// A whole flop solve is left to run.mjs --requests, or to SLOW=1.
for (const x of CASES.filter((y) => !y.slow || process.env.SLOW)) test(x.id, async () => {
  const r = await playCase(x);
  assert.ok(r.requests.length, `Claude was never asked: ${r.turns.map((t) => t.error).filter(Boolean).join("; ") || "no error given"}. The app's side or server/src/tutor.js stopped before the request`);
  for (const b of r.requests) {
    checkRequest({ messages: sent(b.messages), tools: b.tools, effort: b.output_config.effort });
    assert.ok(b.tools === undefined || b.tools.length <= 16);
  }
  const first = whole(r.requests[0].messages[0].content);
  for (const re of x.facts || []) assert.match(first, re);
  assert.ok(first.split("\n").filter((l) => /^- How exact:/.test(l)).length <= 1, "how exact it is, once");
  const lines = first.split("\n").filter((l) => l.startsWith("- ") && l.length > 40);
  assert.equal(new Set(lines).size, lines.length, "no line twice");
  // The first message stays as it was, or nothing of it can be read from the cache.
  const heads = r.requests.map((b) => whole(b.messages[0].content));
  const chat = heads.slice(x.turns[0].ask === null ? 1 : 0);
  assert.equal(new Set(chat).size, Math.min(1, chat.length), "the first message changes during the talk");
  r.turns.forEach((t, i) => {
    assert.equal(t.error, null);
    for (const y of t.results) assert.ok(!y.bad, y.text);
    if (process.env.SHOW) console.log(x.id, i, t.results.map((y) => y.text.slice(0, +process.env.SHOW)).join("\n"));
    if (x.turns[i].good) assert.deepEqual(faultsOf(x, i, t, r.d), [], x.turns[i].good);
  });
});
