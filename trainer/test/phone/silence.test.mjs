// The tutor's answer stops arriving because the phone had the app in the background. The browser may never say that the
// connection is gone, so the app has to notice, keep what was written and offer another try. A slow answer is not one that is lost.
import test, { mock } from "node:test";
import assert from "node:assert/strict";

globalThis.window = {};
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
const { server } = await import("../../web/js/store.js");
server.info = { tutor: true, user: { id: "u" } };
const { ask } = await import("../../web/js/ai.js");

let feed;
globalThis.fetch = async () => new Response(new ReadableStream({ start: (c) => (feed = (s) => (s === null ? c.close() : c.enqueue(new TextEncoder().encode(s)))) }));
const say = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const pass = async (s) => { for (let i = 0; i < s; i++) mock.timers.tick(1000), await settle(); };

test("an answer that falls silent ends with what there was and can be tried again", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const p = ask([{ role: "user", content: "Why?" }]).then(() => null, (e) => e);
  await settle();
  feed(say("text", { text: "Because the" }));
  await settle();
  await pass(41);
  const e = await Promise.race([p, new Promise((r) => setImmediate(r, "still waiting"))]);
  mock.timers.reset();
  assert.notEqual(e, "still waiting");
  assert.equal(e.text, "Because the");
  assert.ok(e.retry);
});
test("a long think with signs of life is waited for", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const p = ask([{ role: "user", content: "Why?" }]);
  await settle();
  for (let i = 0; i < 10; i++) await pass(15), feed(": thinking\n\n"), await settle();
  feed(say("text", { text: "Done." }));
  feed(say("done", { stop_reason: "end_turn", content: [] }));
  await settle();
  mock.timers.reset();
  assert.equal((await p).text, "Done.");
});
