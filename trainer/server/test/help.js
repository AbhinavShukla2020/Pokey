import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { readConfig } from "../src/config.js";
import { createApp } from "../src/app.js";

/** A server on a free port with its own empty database. */
export async function start(t, { env = {}, change, claude = null, web, port = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-test-"));
  const cfg = readConfig({ DATA_DIR: dir, ...(web && { WEB_DIR: web }), ...env });
  change?.(cfg);
  const app = await createApp(cfg, { claude });
  await new Promise((r) => app.server.listen(port, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { ...app, base, dir, port: app.server.address().port };
}

/** A browser of sorts: keeps its cookie and sends the right Origin. */
export function device(base, headers = {}) {
  let cookie = "";
  const call = async (method, name, body, extra = {}) => {
    const r = await fetch(`${base}/api/${name}`, {
      method,
      headers: { ...(method === "POST" && { origin: base, "content-type": "application/json" }), ...(cookie && { cookie }), ...headers, ...extra },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      signal: extra.signal,
      redirect: "manual",
    });
    const set = r.headers.get("set-cookie");
    if (set) for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const name = pair.split("=")[0];
      cookie = [...cookie.split("; ").filter((x) => x && !x.startsWith(name + "=")), ...(/Max-Age=0/.test(c) ? [] : [pair])].join("; ");
    }
    return r;
  };
  const me = {
    raw: call,
    get cookie() { return cookie; },
    set cookie(c) { cookie = c; },
    get: async (name) => ((r) => r.json().then((v) => ({ status: r.status, ...v })))(await call("GET", name)),
    post: async (name, body = {}, extra) => ((r) => r.json().then((v) => ({ status: r.status, setCookie: r.headers.get("set-cookie"), ...v })))(await call("POST", name, body, extra)),
    join: (email, password = "correct horse battery") => me.post("signup", { email, password, accept: true }),
    doc: (kind, id, doc) => me.post("doc", { kind, id, doc }),
  };
  return me;
}

/** Stands in for the Claude API, speaking its wire format to the real SDK. Never the real one. */
export async function fakeClaude(t, reply) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let s = "";
    for await (const c of req) s += c;
    const call = { headers: req.headers, body: JSON.parse(s), closed: false, url: req.url };
    seen.push(call);
    res.on("close", () => (call.closed = !res.writableFinished));
    await reply(call, res, seen.length);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => (server.closeAllConnections(), server.close()));
  return { seen, client: new Anthropic({ apiKey: "test-key-not-real", baseURL: `http://127.0.0.1:${server.address().port}`, maxRetries: 0 }) };
}

/** Stream a message made of content blocks, as the API would. */
export function streamMessage(res, content, stop_reason, usage = {}) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
  ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, ...usage } } });
  content.forEach((b, index) => {
    const open = { text: { ...b, text: "" }, tool_use: { ...b, input: {} }, thinking: { ...b, thinking: "", signature: "" } }[b.type] || b;
    ev("content_block_start", { index, content_block: open });
    if (b.type === "text") for (const p of b.text.match(/.{1,6}/gs)) ev("content_block_delta", { index, delta: { type: "text_delta", text: p } });
    if (b.type === "tool_use") ev("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    if (b.type === "thinking") ev("content_block_delta", { index, delta: { type: "signature_delta", signature: b.signature } });
    ev("content_block_stop", { index });
  });
  ev("message_delta", { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 20 } });
  ev("message_stop", {});
  res.end();
}

export const parseEvents = (text) =>
  text.split("\n\n").map((p) => ({ event: p.match(/^event: (.*)$/m)?.[1], data: p.match(/^data: (.*)$/m)?.[1] })).filter((e) => e.data).map((e) => ({ event: e.event, data: JSON.parse(e.data) }));
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
