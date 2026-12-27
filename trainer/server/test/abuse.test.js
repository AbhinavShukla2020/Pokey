// Faults found by attacking a local copy, each kept as a test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { start, device, fakeClaude, pause } from "./help.js";

const PW = "correct horse battery";

/** Ask for something and never read the answer. Resolves to the open connections. */
const stall = async (t, port, n, head) => {
  const all = Array.from({ length: n }, () => {
    const c = net.connect(port, "127.0.0.1");
    c.on("error", () => {});
    c.pause();
    c.write(`GET ${head}\r\n\r\n`);
    return c;
  });
  t.after(() => all.forEach((c) => c.destroy()));
  await pause(500);
  return all;
};

test("readers who stall do not each hold a file in memory, and are let go", async (t) => {
  const s = await start(t);
  const size = fs.statSync(new URL("../../web/data/preflop.bin", import.meta.url)).size;
  await fetch(s.base + "/data/preflop.bin", { headers: { "accept-encoding": "identity" } }).then(async (r) => assert.equal((await r.arrayBuffer()).byteLength, size));
  const held = () => process.memoryUsage().external + process.memoryUsage().arrayBuffers;
  const before = held();
  await stall(t, s.port, 60, "/data/preflop.bin HTTP/1.1\r\nHost: localhost");
  assert.ok(held() - before < 15 * size, `${held() - before} bytes held`);
  assert.ok(s.server.timeout > 15000, "longer than the tutor's sign of life");
});

test("a connection nobody reads is closed", async (t) => {
  const s = await start(t);
  s.server.timeout = 300;
  await stall(t, s.port, 3, "/data/preflop.bin HTTP/1.1\r\nHost: localhost");
  await pause(1200);
  assert.equal(await new Promise((r) => s.server.getConnections((_, n) => r(n))), 0);
});

test("one player can only have a few sync answers on their way", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  for (let i = 0; i < 8; i++) await a.doc("sessions", "s" + i, { at: 1, x: "y".repeat(500000) });
  const open = await stall(t, s.port, 12, `/api/sync?since=0 HTTP/1.1\r\nHost: localhost\r\nCookie: ${a.cookie}`);
  assert.equal((await a.get("sync?since=0")).code, "rate_limited");
  open.forEach((c) => c.destroy());
  await pause(200);
  assert.equal((await a.get("sync?since=0")).status, 200);
});

test("of two password changes at once only one holds", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  const { cookie } = a;
  const tries = ["first new password", "second new password"].map((next) => {
    const d = device(s.base);
    d.cookie = cookie;
    return d.post("password", { current: PW, next }).then((r) => ({ status: r.status, next }));
  });
  const done = await Promise.all(tries);
  assert.deepEqual(done.map((r) => r.status).sort(), [200, 403]);
  assert.equal((await device(s.base).post("login", { email: "a@example.com", password: done.find((r) => r.status === 200).next })).status, 200);
});

test("a deleted account leaves nothing in the files", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("gone@example.com");
  await a.doc("chats", "c", { at: 1, title: "VERY-PRIVATE-WORDS" });
  assert.equal((await a.post("delete-account", { password: PW })).status, 200);
  for (const f of fs.readdirSync(s.dir)) {
    const b = fs.readFileSync(path.join(s.dir, f));
    assert.equal(b.includes("VERY-PRIVATE-WORDS") || b.includes("gone@example.com"), false, f);
  }
});

test("only the owner can read the database files", { skip: process.platform === "win32" }, async (t) => {
  const s = await start(t);
  await device(s.base).join("a@example.com");
  for (const f of fs.readdirSync(s.dir)) assert.equal(fs.statSync(path.join(s.dir, f)).mode & 0o077, 0, f);
});

test("a document nested without end is refused", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  const r = await a.raw("POST", "doc", `{"kind":"meta","id":"d","doc":{"at":1,"x":${"[".repeat(200000)}${"]".repeat(200000)}}}`);
  assert.equal((await r.json()).code, "bad_doc");
});

test("tools without a name are refused before Claude is asked", async (t) => {
  const c = await fakeClaude(t, (_, res) => res.end());
  const s = await start(t, { claude: c.client });
  const a = device(s.base);
  await a.join("a@example.com");
  for (const tool of [null, 5, {}, { input_schema: { type: "object" } }, { name: 7, input_schema: { type: "object" } }]) {
    const r = await a.post("tutor", { messages: [{ role: "user", content: "x" }], tools: [tool] });
    assert.deepEqual([r.status, r.code], [400, "bad_request"], JSON.stringify(tool));
  }
  assert.equal(c.seen.length, 0);
});

test("leaving early does not make thinking or a long question free", async (t) => {
  const c = await fakeClaude(t, (call, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (call.body.messages[0].content.length > 1000) return res.write(": nothing yet\n\n");
    const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
  });
  const s = await start(t, { claude: c.client });
  const a = device(s.base);
  await a.join("a@example.com");
  const used = () => s.db.q("SELECT tokens FROM usage").get().tokens;
  const leave = async (content) => {
    const stop = new AbortController();
    const asked = c.seen.length;
    await a.raw("POST", "tutor", { messages: [{ role: "user", content }] }, { signal: stop.signal }).catch(() => {});
    while (c.seen.length === asked) await pause(20);
    // A second in short steps: on a busy machine one long wait can end before the server has read the first event.
    for (let i = 0; i < 50; i++) await pause(20);
    // While an answer runs, the most it can cost stands as spent. The real cost replaces that once the server has noticed that nobody listens.
    const held = used();
    stop.abort();
    for (let i = 0; i < 500 && used() === held; i++) await pause(20);
  };
  // help.js passes `signal` on; the answer is left while it is still open.
  await leave("think");
  const first = used();
  assert.ok(first > 400 && first < 5000, `${first} counted after a second of thinking`);
  await leave("x".repeat(40000));
  assert.ok(used() - first >= 10000, `${used() - first} counted for a long question`);
});
