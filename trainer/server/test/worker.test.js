// web/sw.js itself, with a pretend browser around it: updates, broken updates, no connection. No page ever gets files of two versions.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const code = fs.readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8");
const AT = "https://pokey.test/";
const hash = (s) => crypto.createHash("sha256").update(s).digest("base64url").slice(0, 22);

/** A browser with one address. `site`: path -> text, `net`: is there a connection, or a function (path) -> Response or nothing. */
function browser(site) {
  const disk = new Map(); // what the browser keeps when the worker is stopped
  const b = { site, net: true, clients: [], asked: [] };
  const text = (x) => (typeof x === "string" ? x : x.url);
  const caches = { open: async (name) => {
    if (!disk.has(name)) disk.set(name, new Map());
    const m = disk.get(name);
    return {
      match: async (k) => m.get(text(k))?.clone(), put: async (k, r) => void m.set(text(k), r), delete: async (k) => m.delete(text(k)),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  } };
  const list = () => {
    const all = Object.entries(b.site).map(([p, t]) => [p, hash(t), t.length]);
    const [shell, flops] = [all.filter(([p]) => !p.endsWith(".bin")), all.filter(([p]) => p.endsWith(".bin"))];
    return JSON.stringify({ version: hash(JSON.stringify(all)).slice(0, 16), shell, flops });
  };
  const fetch = async (x) => {
    const path = text(x).slice(AT.length) || "index.html";
    b.asked.push(path);
    const own = typeof b.net === "function" ? b.net(path) : null;
    if (!b.net) throw new TypeError("Failed to fetch");
    if (own) return own;
    if (path === "precache.json") return new Response(list());
    return path in b.site ? new Response(b.site[path]) : new Response("{}", { status: 404 });
  };
  /** Start the worker's script anew, as a browser does whenever it likes. */
  b.wake = () => {
    const on = {};
    const g = { caches, fetch, crypto, URL, Response, TextDecoder, btoa, console, location: { origin: AT.slice(0, -1) }, Map, Set, Promise,
      registration: { scope: AT }, clients: { matchAll: async () => b.clients.map((id) => ({ id })), claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (k, f) => (on[k] = f) };
    g.self = g;
    vm.runInNewContext(code, g);
    b.fire = async (kind, e = {}) => {
      const waits = [];
      let answer;
      on[kind]({ waitUntil: (p) => waits.push(p), respondWith: (p) => (answer = p), ...e });
      return { answer: await answer, rest: () => Promise.all(waits) };
    };
  };
  b.wake();
  const get = async (path, more) => {
    const r = await b.fire("fetch", { request: { url: AT + path, method: "GET", mode: "same-origin" }, clientId: "", resultingClientId: "", ...more });
    const a = r.answer;
    return { ...r, status: a.status, text: a.status === 200 ? await a.text() : null };
  };
  /** Open the app in a tab called `id`; resolves to its page. The look for a new version goes on behind it: `rest()`. */
  b.open = async (id) => {
    const r = await get("", { request: { url: AT, method: "GET", mode: "navigate" }, resultingClientId: id });
    b.clients.push(id);
    return r;
  };
  b.get = (id, path) => get(path, { clientId: id });
  b.update = () => b.fire("message", { data: "update" }).then((r) => r.rest());
  return b;
}
const site = (v) => ({ "index.html": `page ${v}`, "js/app.js": `app ${v}`, "js/same.js": "same", "js/late.js": `late ${v}`, "data/flops/index.json": `list ${v}`, "data/flops/a.bin": `flop a ${v}`, "data/flops/b.bin": `flop b ${v}` });
async function installed() {
  const b = browser(site(1));
  await (await b.fire("install")).rest();
  assert.equal((await b.open("one")).text, "page 1");
  return b;
}

test("a page that is open during an update goes on with its own files, also after the worker was stopped", async () => {
  const b = await installed();
  b.site = site(2);
  await b.update();
  b.wake();
  assert.equal((await b.get("one", "js/late.js")).text, "late 1");
  assert.equal((await b.open("two")).text, "page 2");
  assert.equal((await b.get("two", "js/late.js")).text, "late 2");
  assert.equal((await b.get("one", "js/app.js")).text, "app 1");
});

test("after an update the app opens without a connection, all of one version", async () => {
  const b = await installed();
  b.site = site(2);
  await (await b.open("one")).rest();
  b.net = false;
  b.wake();
  b.clients = [];
  assert.equal((await b.open("two")).text, "page 2");
  for (const f of ["js/app.js", "js/late.js", "data/flops/index.json"]) assert.match((await b.get("two", f)).text, / 2$/);
  assert.equal((await b.get("two", "js/same.js")).text, "same");
});

test("an update that breaks off halfway changes nothing, and the next one ends it", async () => {
  const b = await installed();
  b.site = site(2);
  let left = 3; // the list and two files arrive
  b.net = () => { if (left-- <= 0) throw new TypeError("Failed to fetch"); };
  await b.update();
  b.net = false;
  b.wake();
  assert.equal((await b.open("two")).text, "page 1");
  for (const f of ["js/app.js", "js/late.js", "data/flops/index.json"]) assert.match((await b.get("two", f)).text, / 1$/);
  b.net = true;
  await b.update();
  b.net = false;
  assert.equal((await b.open("three")).text, "page 2");
  assert.equal((await b.get("three", "js/late.js")).text, "late 2");
});

test("a file that is another one by now is never handed to an older page", async () => {
  const b = await installed();
  assert.equal((await b.get("one", "data/flops/a.bin")).text, "flop a 1");
  b.site = site(2);
  assert.equal((await b.get("one", "data/flops/a.bin")).text, "flop a 1", "opened before: still here");
  // Flops are fetched when they are opened, and this one has a new solution. 410 tells the page why (js/stored.js).
  const r = await b.get("one", "data/flops/b.bin");
  assert.deepEqual([r.status, r.text], [410, null]);
  assert.equal((await b.get("one", "js/late.js")).text, "late 1", "the rest of the page goes on");
  assert.equal((await b.open("two"), await b.get("two", "data/flops/b.bin")).text, "flop b 2", "loading the page again is enough");
  delete b.site["data/flops/a.bin"];
  b.net = (p) => (p === "data/flops/a.bin" ? new Response("{}", { status: 404 }) : null);
  assert.equal((await b.get("two", "data/flops/a.bin")).status, 410, "one that is gone altogether");
});

test("without a connection a file that is not on the device fails, and an answer of the server goes through as it is", async () => {
  const b = await installed();
  b.net = false;
  await assert.rejects(b.get("one", "data/flops/b.bin"), /Failed to fetch/);
  b.net = (p) => (p.startsWith("data/") ? new Response("{}", { status: 401 }) : null);
  assert.equal((await b.get("one", "data/flops/b.bin")).status, 401);
});

test("the page of the first visit, opened before there was a worker, keeps its files through an update too", async () => {
  const b = browser(site(1));
  b.clients = ["first"]; // it came from the server, and the worker takes it over
  await (await b.fire("install")).rest();
  await (await b.fire("activate")).rest();
  b.site = site(2);
  b.wake();
  await b.update();
  b.wake();
  assert.equal((await b.get("first", "js/late.js")).text, "late 1");
  assert.equal((await b.open("two")).text, "page 2");
  assert.equal((await b.get("two", "js/late.js")).text, "late 2");
  assert.equal((await b.get("first", "js/app.js")).text, "app 1");
});

/* All solved spots at once (web/js/keep-all.js) */
const say = async (b, id, m) => {
  let got;
  const r = await b.fire("message", { data: m, ports: [{ postMessage: (x) => (got = x) }], source: { id } });
  await r.rest();
  return got;
};
test("all solved spots can be kept, counted, played without a connection and removed again", async () => {
  const b = await installed();
  const s = await say(b, "one", { keep: "state" });
  assert.deepEqual([s.all, s.files, s.have, s.kept.length, s.todo.length], [false, 2, 0, 0, 2]);
  await say(b, "one", { keep: "want", on: true });
  for (const [path] of s.todo) assert.equal((await say(b, "one", { keep: "spot", path })).ok, true);
  b.net = false;
  b.wake();
  assert.equal((await b.get("one", "data/flops/b.bin")).text, "flop b 1");
  const t = await say(b, "one", { keep: "state" });
  assert.deepEqual([t.all, t.have === t.bytes, t.todo.length], [true, true, 0]);
  await say(b, "one", { keep: "clear" });
  const u = await say(b, "one", { keep: "state" });
  assert.deepEqual([u.all, u.have, u.todo.length], [false, 0, 2]);
  assert.equal((await b.get("one", "js/late.js")).text, "late 1", "the app itself stays");
});
test("why a spot cannot be kept is told apart: no connection, no room, no account, another version, no spot", async () => {
  const b = await installed();
  const why = async (path = "data/flops/a.bin") => (await say(b, "one", { keep: "spot", path })).why;
  b.net = false;
  assert.equal(await why(), "away");
  b.net = (p) => (p.startsWith("data/") ? new Response("{}", { status: 401 }) : null);
  assert.equal(await why(), "account");
  b.net = () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); };
  assert.equal(await why(), "room");
  b.net = true;
  assert.equal(await why("js/app.js"), "newer");
  b.site = site(2);
  assert.equal(await why(), "newer");
  assert.equal(await say(b, "one", { keep: "constructor" }), undefined);
});
