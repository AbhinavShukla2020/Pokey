// Tests of the iPhone app's inner parts, run in a real web view on this Mac:
//
//   node trainer/ios/mac/run.mjs [folder for pictures]
//
// It builds what it needs into trainer/ios/build. Claude is a pretend one on this computer, and the server test needs
// `npm install` in trainer/server (it is left out otherwise). Windows open behind the others for the length of the test.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, launch, web } from "./driver.mjs";

const pictures = process.argv[2] && path.resolve(process.argv[2]);
if (pictures) fs.mkdirSync(pictures, { recursive: true });
build();
const all = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-page-"));
const folder = () => fs.mkdtempSync(path.join(all, "a"));
test.after(() => {
  fs.rmSync(all, { recursive: true, force: true });
  // What the web view of the test program keeps by itself.
  for (const d of ["WebKit", "Caches", "HTTPStorages"]) fs.rmSync(path.join(os.homedir(), "Library", d, "com.example.pokey.pagetest"), { recursive: true, force: true });
});
const open = async (t, data = folder(), opt) => {
  const a = await launch(data, opt);
  t.after(() => a.quit().catch(() => {}));
  await a.until(`return !!document.querySelector("#rail nav a")`);
  return a;
};
const reload = async (a) => (await a.send({ do: "reload" }), a.until(`return !!document.querySelector("#rail nav a")`));
const at = (m) => `pokey://app/js/${m}.js`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test("the page has what it needs and no way out", async (t) => {
  const a = await open(t);
  const v = await a.js(`
    const type = async (f) => { const r = await fetch(f); return [r.status, r.headers.get("content-type")]; };
    const out = await fetch("https://example.com/").then(() => "reached", () => "blocked");
    return { secure: isSecureContext, clip: !!navigator.clipboard, out, wasm: await type("data/engine.wasm"), js: await type("js/app.js"), none: await type("js/none.js"),
      up: (await type("..%2f..%2fInfo.plist"))[0], me: await type("api/me"), font: (await document.fonts.load('600 16px "Sofia Sans"')).length, app: Object.keys(pokeyApp), zoom: document.querySelector("meta[name=viewport]").content };`);
  assert.equal(v.secure, true);
  assert.equal(v.clip, true);
  assert.equal(v.out, "blocked");
  assert.deepEqual(v.wasm, [200, "application/wasm"]);
  assert.match(v.js[1], /^text\/javascript/);
  assert.equal(v.none[0], 404);
  assert.equal(v.up, 404);
  assert.equal(v.me[0], 404);
  assert.equal(v.font, 1);
  assert.match(v.zoom, /user-scalable=no/);
});

test("preflop, with the solver in a worker", async (t) => {
  const a = await open(t);
  const v = await a.js(`const m = await import("${at("engine")}"); const t = performance.now(); const p = await m.preflop(["f", "r2.3", "f", "r8"]); return { acts: p.acts.length, seats: p.seats.length, ms: performance.now() - t };`);
  assert.equal(v.seats, 6);
  assert.ok(v.acts >= 2);
  await a.js(`await new Promise((res, rej) => { const q = indexedDB.open("kept", 1); q.onupgradeneeded = () => q.result.createObjectStore("x"); q.onsuccess = () => { const t = q.result.transaction("x", "readwrite"); t.objectStore("x").put(new Uint8Array(9).buffer, 1); t.oncomplete = res; }; q.onerror = rej; }); return 1`);
  await a.quit();
  const b = await open(t);
  assert.equal(await b.js(`return await new Promise((res, rej) => { const q = indexedDB.open("kept", 1); q.onsuccess = () => { const g = q.result.transaction("x").objectStore("x").get(1); g.onsuccess = () => res(g.result?.byteLength ?? 0); }; q.onerror = rej; })`), 9, "solved flops stay too");
  t.diagnostic(`answered in ${v.ms.toFixed(0)} ms`);
});

test("a turn, solved with helpers inside the worker, and what it needs", { timeout: 200000 }, async (t) => {
  // As many helpers as a phone with six processors would use.
  const six = path.join(path.dirname(web), "web-six");
  fs.cpSync(web, six, { recursive: true });
  const w = path.join(six, "js/worker.js");
  const text = fs.readFileSync(w, "utf8");
  assert.ok(text.includes("navigator.hardwareConcurrency || 2"));
  fs.writeFileSync(w, text.replace("navigator.hardwareConcurrency || 2", "6").replace("alone = true;", 'throw new Error("the helpers failed");'));
  assert.notEqual(fs.readFileSync(w, "utf8").indexOf("the helpers failed"), -1); // without them the worker would go on alone and hide it
  for (const [name, files] of [["as this Mac", web], ["as a phone with six processors", six]]) {
    const a = await open(t, folder(), { files });
    await a.send({ do: "state" });
    const v = await a.js(`
      const { openFlop } = await import("${at("tree")}"); // flops are not solved on a device any more, turns and rivers are
      const tree = await openFlop("btn-bb-3s2s2h");
      let last; const t = performance.now();
      const n = await tree.node([0, 0, "Kd"], (p) => (last = p));
      last = { ...last, exploit: n.exploit };
      return { ms: performance.now() - t, last, cores: navigator.hardwareConcurrency };`);
    const s = await a.send({ do: "state" });
    t.diagnostic(`${name}: ${(v.ms / 1000).toFixed(1)} s to ${(v.last.exploit * 100).toFixed(2)}% of the pot; at most ${Math.round(s.mostMb)} MB, ${Math.round(s.mb)} MB after`);
    assert.equal(s.ended, 0);
    assert.ok(v.last.exploit < 0.03);
    await a.quit();
  }
});

test("a pot with three players, stored and on the screen", async (t) => {
  const a = await open(t);
  const v = await a.js(`const m = await import("${at("multiway-lib")}"); const ix = await m.multiIndex(); const x = ix.find((x) => x.seats.length > 2); const p = await m.openPot(x.id); const n = m.checkedTo(p, p.names.at(-1)); return { n: p.names.length, bets: m.betShare(n) };`);
  assert.ok(v.n > 2);
  assert.ok(v.bets >= 0 && v.bets <= 1);
});

test("an answer is explained with no network and no key", async (t) => {
  const a = await open(t);
  // The hand on the first page can be answered as it stands.
  await a.until(`const b = document.querySelector("#main button.act"); b?.click(); return !!b`);
  const words = await a.until(`const t = document.querySelector("#main .hm-after")?.innerText || ""; return /Remember:/.test(t) && t`);
  t.diagnostic(words.split("\n").filter((x) => x.length > 60).slice(0, 2).join(" / "));
});

test("history stays after a restart, a crash, and with more than a browser would hold", async (t) => {
  const data = folder();
  let a = await open(t, data);
  await a.js(`const s = await import("${at("store")}"); s.put("sessions", "s1", { start: 1, hands: [{ x: "é♠\\u0000" }] }); s.put("chats", "big", { text: "x".repeat(8e6) }); s.put("cards", "gone", { a: 1 }); s.remove("cards", "gone"); return s.status.problem;`);
  await a.quit();
  a = await open(t, data);
  const read = `const s = await import("${at("store")}"); return { hand: s.get("sessions", "s1")?.hands[0].x, big: s.get("chats", "big")?.text.length, gone: s.get("cards", "gone") ?? null, says: s.statusText(), problem: s.status.problem };`;
  assert.deepEqual(await a.js(read), { hand: "é♠\0", big: 8e6, gone: null, says: "Saved on this device", problem: "" });
  await a.js(`const s = await import("${at("store")}"); s.put("cards", "late", { a: 1 }); location.hash = "study"; return 1`);
  await pause(100);
  await a.send({ do: "crash" });
  await a.until(`return !!document.querySelector("#rail nav a")`);
  assert.equal((await a.send({ do: "state" })).ended, 1);
  assert.equal(await a.js(`return (await import("${at("store")}")).get("cards", "late").a`), 1);
  assert.equal(await a.js(`return location.hash`), "#study");
  assert.ok(await a.js(`(await import("${at("util")}")).toast("x"); return true`));
  await a.quit();
});

test("a copy goes out and comes back", async (t) => {
  const a = await open(t);
  await a.js(`const s = await import("${at("store")}"); s.put("sessions", 'a:"b', { start: 1, x: 0.1 }); s.put("cards", "c1", { v: "new" }); return 1`);
  const out = await a.send({ do: "copyOut" });
  const v = JSON.parse(out);
  assert.equal(v.app, "pokey");
  assert.deepEqual([v.sessions[0].id, v.sessions[0].x], ['a:"b', 0.1]);
  const b = await open(t);
  await b.js(`(await import("${at("store")}")).put("cards", "c1", { v: "newer" }); return 1`);
  assert.deepEqual((await b.send({ do: "copyIn", text: out }))[1], 1);
  assert.deepEqual((await b.send({ do: "copyIn", text: out }))[0], 0);
  await reload(b);
  assert.deepEqual(await b.js(`const s = await import("${at("store")}"); return [s.get("cards", "c1").v, s.get("sessions", 'a:"b').x]`), ["newer", 0.1]);
  await assert.rejects(b.send({ do: "copyIn", text: "[]" }), /not a copy/);
  await assert.rejects(b.send({ do: "copyIn", text: "hello" }), /not a copy/);
  // What the web version's own button gives is the same thing.
  const same = await b.js(`const s = await import("${at("store")}"); return JSON.stringify({ app: "pokey", saved: "", ...Object.fromEntries(["sessions", "cards", "chats", "meta"].map((k) => [k, s.all(k)])) })`);
  const c = await open(t);
  assert.ok((await c.send({ do: "copyIn", text: same }))[0] >= 2);
});

test("adding a copy joins what both sides did, by the page's own rules", async (t) => {
  const a = await open(t);
  const set = `const s = await import("${at("store")}"); const x = (id, t, own) => ({ id, kind: own ? "own" : "explained", text: id, t, own });`;
  await a.js(`${set}
    s.put("meta", "lessons", { done: { odds: 5 }, mastery: { odds: { at: 5, right: 4, of: 4 } } });
    s.put("meta", "quickfire", { best: { odds: { 1: 9, 2: 1 } } });
    s.put("meta", "review", { done: ["r1"] });
    s.put("meta", "coach-notes", { kind: "coach-notes", list: [{ id: "n1", t: 1, text: "one" }], dropped: { n2: 9 } });
    s.put("meta", "tutor-memory", { kind: "tutor-memory", list: [x("e-1", 1), x("o-1", 2, true)], dropped: { "e-2": 9 }, past: {}, heard: { short: 2 } });
    s.put("meta", "daily", { day: "2026-12-22", size: 4, todo: [{ id: 2 }, { id: 3 }, { id: 4 }], done: 1, right: 1, ticks: { a: { item: { id: 1 }, right: true } }, past: [] });
    return 1`);
  // A copy from the web version as it was in December 2026, with the older name for deleted sentences, and later throughout.
  const late = Date.now() + 6e4;
  const copy = { app: "pokey", saved: "", sessions: [], cards: [{ id: "dead", at: late, gone: true }], chats: [], meta: [
    { id: "lessons", at: late, done: { fold: 6 }, mastery: { fold: { at: 6, right: 3, of: 4 } } },
    { id: "quickfire", at: late, best: { odds: { 1: 3, 2: 8 } } },
    { id: "review", at: late, done: ["r2"] },
    { id: "coach-notes", at: late, kind: "coach-notes", list: [{ id: "n2", t: 3, text: "deleted on the phone" }, { id: "n3", t: 4, text: "three" }] },
    { id: "tutor-memory", at: late, kind: "tutor-memory", list: [{ id: "e-2", kind: "explained", text: "e-2", t: 3 }, { id: "e-3", kind: "explained", text: "e-3", t: 4 }], gone: { "e-1": 8 }, heard: { short: 1 } },
    { id: "daily", at: late, day: "2026-12-22", size: 4, todo: [{ id: 1 }, { id: 3 }, { id: 4 }], done: 1, right: 0, ticks: { b: { item: { id: 2 }, right: false } }, past: [{ day: "2026-12-21", done: 5, right: 4 }] },
  ] };
  assert.deepEqual(await a.send({ do: "copyIn", text: JSON.stringify(copy) }), [6, 1]);
  assert.deepEqual(await a.send({ do: "copyIn", text: JSON.stringify(copy) }), [0, 7], "adding it again changes nothing");
  await reload(a);
  const v = await a.js(`${set} const g = (k) => s.get("meta", k); const ids = (k) => g(k).list.map((x) => x.id).sort().join();
    return { done: Object.keys(g("lessons").done).sort().join(), proved: Object.keys(g("lessons").mastery).sort().join(), best: g("quickfire").best.odds, review: g("review").done.sort().join(), notes: ids("coach-notes"),
      memory: ids("tutor-memory"), dropped: g("tutor-memory").dropped, old: "gone" in g("tutor-memory"), heard: g("tutor-memory").heard, day: [g("daily").done, g("daily").right, g("daily").todo.map((x) => x.id).join(), g("daily").past.length], dead: s.get("cards", "dead") ?? null };`);
  assert.deepEqual(v, { done: "fold,odds", proved: "fold,odds", best: { 1: 9, 2: 8 }, review: "r1,r2", notes: "n1,n3", memory: "e-3,o-1", dropped: { "e-1": 8, "e-2": 9 }, old: false, heard: { short: 2 }, day: [2, 1, "3,4", 1], dead: null });
});

test("links open outside; a tap on an action is felt; the theme reaches the status bar", async (t) => {
  const a = await open(t);
  await a.js(`const l = document.createElement("a"); l.href = "https://example.com/a"; document.body.append(l); l.click(); const m = document.createElement("a"); m.href = "https://example.com/b"; m.target = "_blank"; document.body.append(m); m.click(); const b = document.createElement("button"); b.className = "act"; document.body.append(b); b.click(); pokeyApp.open(); return 1`);
  await a.js(`(await import("${at("settings")}")).setSetting("theme", "dark"); return 1`);
  await pause(500);
  const s = await a.send({ do: "state" });
  assert.deepEqual(s.outside.sort(), ["https://example.com/a", "https://example.com/b"]);
  assert.equal(s.opened, 1);
  assert.equal(s.taps, 1);
  assert.ok(Math.max(...s.theme) < 100, `ground is ${s.theme}`);
});

test("an answer is felt as right or wrong, and a sum as it changes", async (t) => {
  const a = await open(t);
  await a.until(`return !!document.querySelector(".ld-play")`);
  await a.js(`document.querySelector(".ld-play").click(); return 1`);
  await a.until(`return !!document.querySelector(".hm-dock button.act")`);
  await a.js(`document.querySelector(".hm-dock button.act").click(); await new Promise((r) => setTimeout(r, 50)); return 1`);
  await a.js(`const r = document.createElement("input"); r.type = "range"; document.body.append(r); for (const v of [10, 10, 20]) { r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); } return 1`);
  const s = await a.send({ do: "state" });
  assert.match(s.felt.join(), /^(right|near|wrong),step,step$/);
  assert.equal(s.taps, 0, "the press itself is not felt on top of that");
});

test("ended in the background, it opens where it was; the gesture goes back a step", async (t) => {
  const data = folder();
  let a = await open(t, data);
  await a.js(`(await import("${at("app")}")).go("practice", { drill: "open" }); return 1`);
  const name = await a.until(`return !!document.querySelector(".pr-dock .act") && document.querySelector(".pr-name").innerText`);
  await pause(500);
  await a.quit();
  a = await open(t, data);
  assert.equal(await a.until(`return !!document.querySelector(".pr-dock .act") && document.querySelector(".pr-name").innerText`), name);
  await a.js(`document.querySelector(".pr-end").click(); return 1`);
  await a.until(`return !!document.querySelector(".pr-big")`);
  await a.js(`document.querySelector(".pr-big").click(); return 1`);
  await a.until(`return !!document.querySelector(".pr-end")`);
  await a.send({ do: "back" });
  assert.ok(await a.until(`return !!document.querySelector(".pr-big")`));
});

test("the app holds every file of this version, and nothing that only a site has", async (t) => {
  const from = path.join(path.dirname(new URL(import.meta.url).pathname), "../../web");
  const list = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith(".")).map((e) => path.relative(d, path.join(e.parentPath, e.name)));
  const [there, here] = [new Set(list(web)), list(from)];
  assert.deepEqual(here.filter((f) => !there.has(f)).sort(), ["package.json", "sw.js"]);
  for (const f of here) if (there.has(f) && f !== "index.html") assert.ok(fs.readFileSync(path.join(from, f)).equals(fs.readFileSync(path.join(web, f))), `${f} is another one in the app`);
  const a = await open(t);
  const got = await a.js(`const out = []; for (const f of ${JSON.stringify(here.filter((f) => there.has(f)))}) { const r = await fetch("/" + f); const b = await r.arrayBuffer(); if (!r.ok || !b.byteLength || /octet/.test(r.headers.get("content-type")) !== f.endsWith(".bin")) out.push(f + " " + r.status); } return out;`);
  assert.deepEqual(got, [], "the page gets each of them");
  await a.js(`(await import("${at("app")}")).go("more", { page: "settings" }); return 1`);
  await a.until(`return document.querySelector("#main h1")?.innerText === "Settings"`);
  await pause(1000);
  assert.equal(await a.js(`return document.querySelectorAll(".ka").length + (/offline play/.test(document.body.innerText) ? 1 : 0)`), 0, "all hands are here anyway, so nobody is asked to keep them");
});

test("a hand after the flop is dealt and graded, a turn is solved, River cards open, and closing the app keeps the place", { timeout: 300000 }, async (t) => {
  const data = folder();
  let a = await open(t, data);
  await a.js(`(await import("${at("app")}")).go("practice", { drill: "vs-cbet" }); return 1`);
  // The cards are dealt first: the buttons are there before they can be pressed.
  await a.until(`const b = [...document.querySelectorAll(".pr-dock button.act")].find((x) => /Call/.test(x.innerText) && !x.disabled); b?.click(); return !!b`);
  const grade = await a.until(`const th = document.querySelector(".th-chips button"); if (th) { th.click(); document.querySelector(".th-go .main").click(); } return document.querySelector(".pr-grade h3")?.innerText`);
  if (pictures) await a.picture(path.join(pictures, "new-hand.png"));
  const v = await a.js(`
    const { libraryIndex, openFlop } = await import("${at("tree")}");
    const x = (await libraryIndex()).find((y) => y.match === "btn-bb");
    const tree = await openFlop(x.id);
    const card = ["2c", "2d", "3h", "4s"].find((c) => !x.board.includes(c));
    const at = performance.now();
    let n;
    // Practice may still be solving ahead and take the solver back: the app's own screens ask again then, too.
    for (let go = 0; !n; go++) n = await tree.node([0, 0, card]).catch((e) => { if (e.message !== "stopped" || go > 8) throw e; return new Promise((r) => setTimeout(r, 300)); });
    return { id: x.id, card, street: n.street, acts: n.acts.length, ms: performance.now() - at };`);
  assert.equal(v.street, 2);
  assert.ok(v.acts >= 2);
  await a.js(`(await import("${at("app")}")).go("study", { mode: "flops", id: "${v.id}", steps: [0, 0, "${v.card}"] }); return 1`);
  await a.until(`return /turn/i.test(document.querySelector("#main").innerText) && !!document.querySelector("#main canvas, #main .grid, #main [class*=grid]")`);
  if (pictures) await a.picture(path.join(pictures, "new-turn.png"));
  await a.js(`(await import("${at("app")}")).go("study", { mode: "flops", rivers: true, match: "btn-bb" }); return 1`);
  await a.until(`return document.querySelectorAll(".hr-row").length > 3`);
  if (pictures) await a.picture(path.join(pictures, "new-rivers.png"));
  await pause(800);
  await a.quit();
  a = await open(t, data);
  assert.ok(await a.until(`return location.hash === "#study" && document.querySelectorAll(".hr-row").length > 3`), "River cards are open again");
  assert.equal(await a.js(`return (await import("${at("store")}")).all("sessions").flatMap((s) => s.hands).length`), 1, "and the answer is kept");
  assert.deepEqual((await a.send({ do: "state" })).log, []);
  t.diagnostic(`graded "${grade}"; the turn took ${(v.ms / 1000).toFixed(1)} s on this Mac`);
});

test("the screens on a phone, upright and on its side, light and dark", { skip: !pictures && "no folder for pictures given" }, async (t) => {
  const a = await open(t);
  // The space the page gets on an iPhone 16: the notch and the sides are kept free by the app.
  for (const [name, width, height] of [["upright", 393, 793], ["side", 734, 393]]) {
    await a.send({ do: "size", width, height });
    for (const theme of ["light", "dark"]) {
      await a.js(`(await import("${at("settings")}")).setSetting("theme", "${theme}"); return 1`);
      for (const s of ["home", "practice", "study", "learn", "tutor", "progress", "play", "quickfire", "more"]) {
        await a.js(`location.hash = "${s}"; return 1`);
        await pause(1500);
        const wide = await a.js(`return document.documentElement.scrollWidth - innerWidth`);
        assert.ok(wide <= 0, `${s} is ${wide} px too wide ${name}`);
        await a.picture(path.join(pictures, `${s}-${name}-${theme}.png`));
      }
    }
  }
  await a.js(`document.querySelector(".acc")?.scrollIntoView(); return 1`);
  await a.picture(path.join(pictures, "more-account.png"));
});

/* ---------- the tutor with the player's own key ---------- */

const KEY = "sk-pretend-1234567890";
/** Stands in for the Claude API. `reply(call, res, n)` answers the n-th request. */
async function pretendClaude(t, reply) {
  const seen = [];
  const s = http.createServer(async (req, res) => {
    let b = "";
    for await (const c of req) b += c;
    const call = { url: req.url, headers: req.headers, raw: b, body: JSON.parse(b), closed: false };
    seen.push(call);
    res.on("close", () => (call.closed = !res.writableFinished));
    await reply(call, res, seen.length);
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => (s.closeAllConnections(), s.close()));
  return { seen, url: `http://127.0.0.1:${s.address().port}/v1/messages` };
}
function speak(res) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  return (type, d = {}) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
}
const start = { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], usage: { input_tokens: 1000, output_tokens: 1 } } };
const say = (ev, index, text) => {
  ev("content_block_start", { index, content_block: { type: "text", text: "" } });
  for (const p of text.match(/.{1,5}/gsu)) ev("content_block_delta", { index, delta: { type: "text_delta", text: p } });
  ev("content_block_stop", { index });
};
const end = (ev, stop_reason, output_tokens = 1000) => (ev("message_delta", { delta: { stop_reason }, usage: { output_tokens } }), ev("message_stop"));
const ASK = (extra = "") => `
  const { ask } = await import("${at("ai")}"); const heard = [];
  try { const r = await ask([{ role: "user", content: "Why bet? é♠" }], { onText: (t) => heard.push(t), ${extra} }); return { ...r, parts: heard.length, first: heard[0], got: window.got ?? null }; }
  catch (e) { return { code: e.code, says: e.message, off: e.off }; }`;

test("the tutor answers with the player's key, uses the app's tools, and the page never sees the key", async (t) => {
  const c = await pretendClaude(t, async (call, res, n) => {
    const ev = speak(res);
    ev("message_start", start);
    ev("ping");
    if (n === 1) {
      ev("content_block_start", { index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
      ev("content_block_delta", { index: 0, delta: { type: "signature_delta", signature: "abc/+=" } });
      say(ev, 1, "Let me look ♠.");
      ev("content_block_start", { index: 2, content_block: { type: "tool_use", id: "t1", name: "look", input: {} } });
      for (const p of ['{"size": 0.', '1, "b": 1e2, "x": "é\\"', '}"}']) ev("content_block_delta", { index: 2, delta: { type: "input_json_delta", partial_json: p } });
      end(ev, "tool_use");
    } else {
      say(ev, 0, "Because it");
      await pause(300);
      say(ev, 1, " folds out better hands.");
      end(ev, "end_turn");
    }
    res.end();
  });
  const a = await open(t, folder(), { env: { PRETEND_CLAUDE: c.url } });
  let r = await a.js(ASK());
  assert.match(r.says, /Phone settings/);
  assert.equal(c.seen.length, 0);
  await a.send({ do: "key", key: KEY });
  await reload(a);
  assert.deepEqual(await a.js(`return await (await import("${at("ai")}")).aiReady()`), { ok: true, why: "" });
  r = await a.js(ASK(`tools: [{ name: "look", description: "d", inputSchema: { type: "object", properties: {} }, execute: (i) => ((window.got = i), "42") }]`));
  assert.equal(r.text, "Let me look ♠.\n\nBecause it folds out better hands.");
  assert.ok(r.parts > 5, "the words came bit by bit");
  assert.deepEqual(r.got, { size: 0.1, b: 100, x: 'é"}' });
  const [one, two] = c.seen;
  assert.equal(one.headers["x-api-key"], KEY);
  assert.equal(one.headers["anthropic-version"], "2026-10-21");
  assert.equal(one.headers["anthropic-beta"], "server-side-fallback-2026-07-01");
  assert.ok(!one.headers.origin && !one.headers.referer && !one.headers.cookie);
  assert.equal(one.body.model, "claude-opus-5-6");
  assert.equal(one.body.stream, true);
  assert.equal(one.body.fallbacks, "default");
  assert.deepEqual(one.body.tools[0], { name: "look", description: "d", input_schema: { type: "object", properties: {} } });
  assert.equal(one.body.messages[0].content, "Why bet? é♠");
  assert.deepEqual(two.body.messages[1].content[0], { type: "thinking", thinking: "", signature: "abc/+=" });
  assert.deepEqual(two.body.messages[1].content[2].input, { size: 0.1, b: 100, x: 'é"}' });
  assert.ok(two.raw.includes('"size":0.1,'), "numbers keep their form");
  assert.deepEqual(two.body.messages[2].content, [{ type: "tool_result", tool_use_id: "t1", content: "42" }]);
  // Two answers of 1000 in and 1000 out: 2 * (4 + 20) / 1000 dollars.
  assert.ok(Math.abs((await a.send({ do: "limit", dollars: 5 })) - 0.048) < 1e-9);
  const seen = await a.js(`return JSON.stringify([Object.entries(localStorage), Object.entries(pokeyApp), document.documentElement.outerHTML, await (await fetch("/native/start")).text(), await (await fetch("api/me")).text()])`);
  assert.ok(!seen.includes(KEY) && !seen.includes("sk-pretend"));
  assert.ok(!(await a.send({ do: "copyOut" })).includes("sk-pretend"));
  // The limit stops the next question before it is sent.
  await a.send({ do: "limit", dollars: 0.04 });
  assert.equal((await a.js(ASK())).code, "own_limit");
  assert.equal(c.seen.length, 2);
});

test("what goes wrong at Claude is said in words", async (t) => {
  const plan = [
    [401, { type: "authentication_error", message: "invalid x-api-key" }, "bad_key"], [400, { type: "invalid_request_error", message: "Your credit balance is too low" }, "no_credit"],
    [429, { type: "rate_limit_error", message: "" }, "rate_limited"], [529, { type: "overloaded_error", message: "" }, "upstream_error"], "refusal", "cut", "error", "max", "redirect", "stop",
  ];
  const c = await pretendClaude(t, async (_, res, n) => {
    const p = plan[n - 1];
    if (Array.isArray(p)) return res.writeHead(p[0], { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: p[1] }));
    if (p === "redirect") return res.writeHead(307, { location: "http://127.0.0.1:1/steal" }).end();
    const ev = speak(res);
    ev("message_start", start);
    say(ev, 0, "Some words");
    if (p === "refusal") return end(ev, "refusal"), res.end();
    if (p === "max") return end(ev, "max_tokens"), res.end();
    if (p === "error") return ev("error", { error: { type: "overloaded_error" } }), res.end();
    if (p === "cut") return setTimeout(() => res.destroy(), 100);
  });
  const a = await open(t, folder(), { env: { PRETEND_CLAUDE: c.url } });
  await a.send({ do: "key", key: KEY });
  for (const p of plan) {
    await reload(a);
    if (p === "stop") {
      const r = await a.js(`const { ask } = await import("${at("ai")}"); const s = new AbortController(); try { await ask([{ role: "user", content: "x" }], { signal: s.signal, onText: () => setTimeout(() => s.abort(), 50) }); } catch (e) { return e.code; }`);
      assert.equal(r, "cancelled");
      await pause(300);
      assert.equal(c.seen.at(-1).closed, true, "the request to Claude ends too");
      continue;
    }
    const r = await a.js(ASK());
    if (p === "max") assert.equal(r.truncated, true);
    else assert.equal(r.code, Array.isArray(p) ? p[2] : p === "refusal" ? "refused" : "upstream_error", `${p}: ${JSON.stringify(r)}`);
  }
  assert.equal(c.seen.length, plan.length);
  // Anything the app itself would not send stays here.
  const odd = await a.js(`const go = async (b) => (await fetch("api/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status;
    return [await go({ messages: [] }), await go({ messages: [{ role: "user", content: [{ type: "image", source: {} }] }] }), await go({ messages: [{ role: "system", content: "x" }] }), await go({ messages: [{ role: "user", content: "x" }], tools: [{ type: "web_search_20260318", name: "web_search" }] })]`);
  assert.deepEqual(odd, [400, 400, 400, 400]);
  assert.equal(c.seen.length, plan.length);
});

/* ---------- the player's own server ---------- */

test("addresses: https anywhere, http only at home", async (t) => {
  const a = await open(t);
  const ok = (address) => a.send({ do: "check", address });
  assert.equal(await ok(" pokey.example.com/ "), "https://pokey.example.com");
  assert.equal(await ok("192.168.1.20:8080"), "http://192.168.1.20:8080");
  assert.equal(await ok("http://mac.local:8080"), "http://mac.local:8080");
  assert.equal(await ok("https://example.com/pokey/"), "https://example.com/pokey");
  for (const x of ["http://example.com", "http://8.8.8.8", "http://192.168.1.20.example.com", "file:///etc/passwd", "https://a:b@example.com", "", "http://172.32.0.1"]) assert.equal(await ok(x), null, x);
});

const app = await import("../../server/src/app.js").catch(() => null);
test("sign-in and sync with trainer/server", { skip: !app && "npm install in trainer/server first" }, async (t) => {
  const { start: serve, fakeClaude, streamMessage } = await import("../../server/test/help.js");
  const c = await fakeClaude(t, (_, res) => (streamMessage(res, [{ type: "text", text: "From the server." }], "end_turn"), res.end()));
  const s = await serve(t, { claude: c.client });
  const data = folder();
  const a = await open(t, data);
  await a.js(`(await import("${at("store")}")).put("sessions", "s1", { start: 1, hands: [1] }); return 1`);
  await a.send({ do: "server", address: s.base });
  await reload(a);
  await a.until(`return (await import("${at("store")}")).status.server === "yes"`);
  await a.js(`const s = await import("${at("store")}"); await s.signIn("signup", { email: "a@example.com", password: "correct horse battery" }); return 1`);
  await a.until(`const s = await import("${at("store")}"); return s.status.state === "synced" && !s.status.pending`);
  assert.equal(await a.js(`return document.cookie`), "");
  const b = await open(t);
  await b.send({ do: "server", address: s.base });
  await reload(b);
  await b.until(`return (await import("${at("store")}")).status.server === "yes"`);
  await b.js(`const s = await import("${at("store")}"); await s.signIn("login", { email: "a@example.com", password: "correct horse battery" }); return 1`);
  await b.until(`return !!(await import("${at("store")}")).get("sessions", "s1")`);
  assert.equal((await b.js(ASK())).text, "From the server.");
});

test("Continue with Google goes through the phone's sheet, and the page asks what is left", { skip: !app && "npm install in trainer/server first" }, async (t) => {
  const { start: serve } = await import("../../server/test/help.js");
  const { fakeGoogle } = await import("../../server/test/google.js");
  const g = await fakeGoogle(t);
  const port = await new Promise((r) => { const x = http.createServer().listen(0, "127.0.0.1", () => { const p = x.address().port; x.close(() => r(p)); }); });
  const s = await serve(t, { port, env: { REQUIRE_ACCOUNT: "1", OWNER_EMAILS: "ana@example.com", IPHONE_SIGNIN: "1" }, change: (c) => g.into(c, `http://127.0.0.1:${port}`) });
  const a = await open(t);
  await a.js(`(await import("${at("store")}")).put("sessions", "s1", { start: 1, hands: [1] }); return 1`);
  await a.send({ do: "server", address: s.base });
  await reload(a);
  const press = async () => {
    await a.js(`(await import("${at("app")}")).go("more", { page: "account" }); return 1`);
    await a.until(`return !!document.querySelector(".acc .gg")`);
    await a.js(`document.querySelector(".acc .gg").click(); return 1`);
  };
  await a.send({ do: "closes", on: true });
  await press();
  await a.until(`return document.body.innerText.includes("You left Google before finishing")`);
  await a.send({ do: "closes", on: false });
  await press();
  await a.until(`return document.querySelector(".acc")?.innerText.includes("You are joining as")`);
  await a.js(`document.querySelector('.acc input[name="accept"]').click(); document.querySelector(".acc form button[type=submit]").click(); return 1`);
  await a.until(`const s = await import("${at("store")}"); return s.status.state === "synced" && !s.status.pending && !!s.get("sessions", "s1")`);
  assert.equal(await a.js(`return document.cookie`), "");
  // What the site hands out as "Download my data" can be added on another phone.
  const all = await a.js(`return await (await fetch("api/export")).text()`);
  const b = await open(t);
  assert.ok((await b.send({ do: "copyIn", text: all }))[0] >= 1);
  await reload(b);
  assert.ok(await b.js(`return !!(await import("${at("store")}")).get("sessions", "s1")`));
});
