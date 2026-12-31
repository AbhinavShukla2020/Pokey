// What a review before going online found, each kept as a test: one person's reach into the machine, the owner's page and the owner's money.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { start, device, fakeClaude, streamMessage, pause } from "./help.js";
import { fakeGoogle } from "./google.js";
import { browser } from "./client.js";
import { readConfig, refusal } from "../src/config.js";

const PW = "correct horse battery";
const OWNER = "owner@example.com";
const src = (f) => new URL("../src/" + f, import.meta.url).pathname;
const node = (args, env) => spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", ...args], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8", timeout: 20000 });
const folder = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-online-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const ok = (_, res) => streamMessage(res, [{ type: "text", text: "ok" }], "end_turn");
const ask = async (d) => {
  const r = await d.raw("POST", "tutor", { messages: [{ role: "user", content: "Why?" }] });
  const text = await r.text();
  return { status: r.status, ...(r.status !== 200 && JSON.parse(text)) };
};
async function site(t, opt = {}) {
  const g = await fakeGoogle(t);
  const s = await start(t, { ...opt, env: { REQUIRE_ACCOUNT: "1", OWNER_EMAILS: OWNER, ...opt.env }, change: (c) => (g.into(c, "http://127.0.0.1:1"), opt.change?.(c)) });
  const go = async (sub, email, d = device(s.base)) => {
    g.person = { sub, email, email_verified: true, name: "N" };
    const a = await d.post("google/start", {});
    const back = new URL((await fetch(a.url, { redirect: "manual" })).headers.get("location"));
    const r = await d.raw("GET", back.pathname.slice(5) + back.search);
    return { d, to: r.headers.get("location") };
  };
  const joined = async (sub, email) => {
    const { d } = await go(sub, email);
    const r = await d.post("google/join", { accept: true });
    assert.equal(r.status, 200, JSON.stringify(r));
    d.id = r.user.id;
    return d;
  };
  return { s, g, go, joined };
}

test("the tutor stops at a month's limit too, and the owner can change it", async (t) => {
  const c = await fakeClaude(t, ok);
  const { s, joined } = await site(t, { claude: c.client, env: { TUTOR_MONTHLY_DOLLARS: "3" } });
  const [boss, ana] = [await joined("1", OWNER), await joined("2", "ana@example.com")];
  assert.equal((await ask(ana)).status, 200);
  const day = new Date().toISOString().slice(0, 8);
  // Another day of this month, whichever day it is now.
  s.db.q("INSERT INTO spent (day, tokens) VALUES (?, 750000)").run(day + (new Date().getUTCDate() === 1 ? "02" : "01"));
  const r = await ask(ana);
  assert.deepEqual([r.status, r.code], [429, "day_limit"]);
  assert.match(r.error, /this month/);
  assert.match((await ask(boss)).why, /\$3 a month/);
  assert.equal(c.seen.length, 1);
  assert.equal((await boss.get("owner/people")).limits.month, 3);
  assert.equal((await boss.post("owner/limits", { month: 10 })).limits.month, 10);
  assert.equal((await ask(ana)).status, 200);
});

test("deleting the account and joining again does not start a new tutor share, nor lift a limit the owner set", async (t) => {
  const c = await fakeClaude(t, ok);
  const { s, joined } = await site(t, { claude: c.client });
  const boss = await joined("1", OWNER);
  let ana = await joined("2", "ana@example.com");
  assert.equal((await ask(ana)).status, 200);
  s.db.q("UPDATE usage SET tokens = 250000 WHERE user = ?").run(ana.id);
  assert.equal((await ask(ana)).code, "day_limit");
  await ana.post("delete-account");
  ana = await joined("2", "ana@example.com");
  assert.equal((await ask(ana)).code, "day_limit");
  await boss.post("owner/person", { id: ana.id, limit: 0 });
  s.db.q("DELETE FROM usage").run();
  await ana.post("delete-account");
  ana = await joined("2", "ana@example.com");
  assert.equal((await ask(ana)).code, "day_limit", "the owner had turned the tutor off for them");
  await ana.post("delete-account");
  assert.equal(JSON.stringify(s.db.q("SELECT * FROM carried").all()).includes("ana"), false, "only a fingerprint is kept");
});

test("nobody can take the owner's or a listed address with a password first", async (t) => {
  const { s, joined } = await site(t, { env: { INVITE_CODE: "river-rat-77", ALLOW_EMAILS: "ben@example.com" } });
  for (const email of [OWNER, "BEN@example.com "]) assert.equal((await device(s.base).post("signup", { email, password: PW, invite: "river-rat-77", accept: true })).code, "google_only", email);
  await joined("1", OWNER);
  assert.equal((await device(s.base).post("signup", { email: "eve@example.com", password: PW, invite: "river-rat-77", accept: true })).status, 200);
});

test("an address that becomes the owner's only when tidied up is refused", async (t) => {
  const { go } = await site(t);
  assert.equal((await go("9", "ｏwner@example.com")).to, "/?signin=unverified");
});

test("a document cannot break the owner's page or hide a chat from it", async (t) => {
  const { joined } = await site(t);
  const [boss, eve] = [await joined("1", OWNER), await joined("2", "eve@example.com")];
  await eve.doc("chats", "c", { at: 5, title: "What they asked", turns: [] });
  let deep = 1;
  for (let i = 0; i < 1500; i++) deep = [deep];
  assert.equal((await eve.doc("chats", "deep", { at: 6, title: "x", turns: [], deep })).code, "bad_doc");
  assert.equal((await boss.get("owner/chats?id=" + eve.id)).chats[0]?.title, "What they asked");
  const odd = { valueOf: 1, toString: 1 };
  await eve.doc("meta", "study", { at: 5, recent: [{ name: "Spot", t: odd }] });
  await eve.doc("meta", "spot-1", { at: 5, name: "Kept", created: odd });
  const p = await boss.get("owner/person?id=" + eve.id);
  assert.deepEqual([p.status, p.spots?.[0].name, p.saved?.[0].name], [200, "Spot", "Kept"]);
});

const open = async (t, port, n, head, body) => {
  const all = Array.from({ length: n }, () => {
    const c = net.connect(port, "127.0.0.1");
    c.said = "";
    c.on("error", () => {});
    body === undefined ? c.pause() : c.on("data", (b) => (c.said += b));
    c.write(head + (body ?? ""));
    return c;
  });
  t.after(() => all.forEach((c) => c.destroy()));
  await pause(500);
  return all;
};

test("one person cannot fill the memory with uploads that never end", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  const head = `POST /api/doc HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nOrigin: ${s.base}\r\nContent-Type: application/json\r\nContent-Length: 500000\r\nCookie: ${a.cookie}\r\n\r\n`;
  const all = await open(t, s.port, 40, head, "x".repeat(1000));
  assert.equal(all.filter((c) => /^HTTP\/1.1 429/.test(c.said)).length, 28);
  all.forEach((c) => c.destroy());
  await pause(200);
  assert.equal((await a.doc("meta", "x", { at: 1 })).status, 200);
});

test("taking one's data along is one at a time and does not hold the account in memory", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  for (let i = 0; i < 60; i++) await a.doc("sessions", "s" + i, { at: 1, x: "y".repeat(500000) });
  const held = () => (globalThis.gc?.(), process.memoryUsage().rss);
  const before = held();
  const [c] = await open(t, s.port, 1, `GET /api/export HTTP/1.1\r\nHost: localhost\r\nCookie: ${a.cookie}\r\n\r\n`);
  assert.equal((await a.raw("GET", "export")).status, 429);
  assert.ok(held() - before < 25e6, `${held() - before} bytes held`);
  c.destroy();
  await pause(200);
  const r = await a.raw("GET", "export");
  assert.equal(JSON.parse(await r.text()).docs.length, 60);
});

test("there is an end to the number of accounts, but not for the owner", async (t) => {
  const { s, go, joined } = await site(t, { env: { MAX_ACCOUNTS: "1" } });
  await device(s.base).join("a@example.com");
  assert.equal((await device(s.base).join("b@example.com")).code, "full");
  assert.equal((await go("3", "c@example.com")).to, "/?signin=full");
  await joined("1", OWNER);
});

test("a lost phone can be signed out from another device", async (t) => {
  const s = await start(t);
  const [phone, desk] = [device(s.base), device(s.base)];
  await phone.join("a@example.com");
  await desk.post("login", { email: "a@example.com", password: PW });
  assert.equal((await desk.post("logout-others")).status, 200);
  assert.equal((await phone.get("me")).user, null);
  assert.equal((await desk.get("me")).user.email, "a@example.com");
  assert.equal((await device(s.base).post("logout-others")).status, 401);
});

test("values left as in the instructions, or badly pasted, stop the start with a reason", () => {
  const why = (env) => refusal(readConfig(env), true, env);
  const good = { PUBLIC_ORIGIN: "https://p.example", GOOGLE_CLIENT_ID: "1-a.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "GOCSPX-x", OWNER_EMAILS: OWNER, ALLOW_EMAILS: "a@example.com", ANTHROPIC_API_KEY: "sk-ant-x" };
  assert.equal(why(good), "");
  for (const [k, v, word] of [["PUBLIC_ORIGIN", "https://pick-a-name.fly.dev", "fly.toml"], ["GOOGLE_CLIENT_SECRET", "", "GOOGLE_CLIENT_SECRET"], ["GOOGLE_CLIENT_ID", "...", "GOOGLE_CLIENT_ID"], ["ANTHROPIC_API_KEY", "...", "ANTHROPIC_API_KEY"],
    ["OWNER_EMAILS", "the Google address you sign in with", "OWNER_EMAILS"], ["INVITE_CODE", "poker", "INVITE_CODE"], ["INVITE_CODE", "a long random word for your friends", "INVITE_CODE"]]) assert.match(why({ ...good, [k]: v }), new RegExp(word), k);
  const c = readConfig({ ...good, GOOGLE_CLIENT_SECRET: ' "GOCSPX-x"\r\n', OWNER_EMAILS: `'${OWNER}' ` });
  assert.deepEqual([c.google.secret, c.ownerEmails], ["GOCSPX-x", [OWNER]]);
});

test("the start says whether Claude takes the key, and never prints it", async (t) => {
  const secret = "sk-ant-very-secret";
  const http = await import("node:http");
  let status = 401;
  const seen = [];
  const claude = http.createServer((req, res) => (seen.push(req.url), res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(status === 200 ? { id: "claude-opus-5-6", type: "model" } : { type: "error", error: { type: "authentication_error", message: "bad " + secret } }))));
  await new Promise((r) => claude.listen(0, "127.0.0.1", r));
  t.after(() => claude.close());
  const run = async (env) => {
    const p = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", src("main.js")], { env: { PATH: process.env.PATH, DATA_DIR: folder(t), PORT: "0", ANTHROPIC_BASE_URL: `http://127.0.0.1:${claude.address().port}`, ...env } });
    let out = "";
    p.stdout.on("data", (b) => (out += b));
    p.stderr.on("data", (b) => (out += b));
    for (let i = 0; i < 100 && !/Tutor: /.test(out); i++) await pause(100);
    const over = new Promise((r) => p.once("exit", r));
    p.kill();
    await over;
    return out;
  };
  const wrong = await run({ ANTHROPIC_API_KEY: secret });
  assert.match(wrong, /NOT WORKING.*refused the key/);
  status = 200;
  const right = await run({ ANTHROPIC_API_KEY: ` "${secret}" ` });
  assert.match(right, /Claude accepts the key/);
  assert.equal((wrong + right).includes(secret), false);
  assert.ok(seen.every((u) => u.startsWith("/v1/models/")), "nothing that costs");
  assert.match(await run({}), /no Claude credentials/);
});

test("a copy made while the server runs can be put back, and the wrong file changes nothing", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  await a.doc("chats", "c", { at: 1, title: "kept" });
  const made = node([src("backup.js")], { DATA_DIR: s.dir });
  assert.match(made.stdout, /1 account copied/, made.stderr);
  assert.equal(fs.statSync(path.join(s.dir, "backup.db")).mode & 0o077, 0);
  assert.equal(node([src("backup.js"), path.join(s.dir, "pokey.db")], { DATA_DIR: s.dir }).status, 1);

  const dir = folder(t);
  const { restore } = await import("../src/restore.js");
  const { openDb } = await import("../src/db.js");
  const look = (f) => {
    const db = openDb(path.join(dir, f));
    const n = db.q("SELECT count(*) AS n FROM docs").get().n;
    db.close();
    return n;
  };
  look("pokey.db");
  assert.equal(restore(dir), "");
  fs.writeFileSync(path.join(dir, "restore.db"), "not a database");
  assert.match(restore(dir), /Nothing was changed/);
  assert.equal(look("pokey.db"), 0);
  fs.copyFileSync(path.join(s.dir, "backup.db"), path.join(dir, "restore.db"));
  assert.match(restore(dir), /Restored: 1 account\./);
  assert.equal(look("pokey.db"), 1);
  assert.equal(look(fs.readdirSync(dir).find((f) => /^before-restore-.*\.db$/.test(f))), 0);
  assert.equal(fs.existsSync(path.join(dir, "restore.db")), false);
});

test("a history from claude.ai comes along, once, with nothing here lost", async (t) => {
  const s = await start(t);
  const old = browser("http://127.0.0.1:1"); // a place of its own, such as the page on claude.ai
  old.online = false;
  const from = await old.open();
  for (let i = 0; i < 30; i++) from.put("sessions", "s" + i, { hands: [{ g: "best", t: i }, { g: "mistake", t: i }] });
  from.put("chats", "c1", { title: "Why fold?", turns: [{ role: "user", text: "Why?" }] });
  from.put("meta", "settings", { theme: "dark", stakes: "NL5" });
  from.put("meta", "lessons", { done: { a: 1 } });
  const text = from.copyOut();

  const b = browser(s.base);
  let st = await b.open();
  await st.signIn("signup", { email: "a@example.com", password: PW, accept: true });
  await b.sync();
  st.put("meta", "settings", { theme: "light" }); // what a new account begins with
  st.put("meta", "lessons", { done: { b: 1 } });
  st.put("sessions", "here", { hands: [{ g: "good", t: 1 }] });
  const r = st.copyIn("\uFEFF" + text + "\n");
  assert.deepEqual([r.hands, r.taken], [60, 33]);
  assert.equal(await b.sync(), 0);
  assert.equal(st.copyIn(text).taken, 0, "a second time changes nothing");

  const other = browser(s.base);
  st = await other.open();
  await st.signIn("login", { email: "a@example.com", password: PW });
  await other.sync();
  assert.equal(st.all("sessions").length, 31);
  assert.equal(st.get("meta", "settings").stakes, "NL5");
  assert.deepEqual(st.get("meta", "lessons").done, { a: 1, b: 1 });
  assert.equal(st.get("chats", "c1").title, "Why fold?");

  // The file that our own server gives is taken as well.
  const d = device(s.base);
  await d.post("login", { email: "a@example.com", password: PW });
  const file = await (await d.raw("GET", "export")).text();
  const alone = browser("http://127.0.0.1:1");
  alone.online = false;
  const third = await alone.open();
  assert.equal(third.copyIn(file).hands, 61);
  assert.equal(third.all("sessions").length, 31);
  for (const bad of ["", "{}", text.slice(0, -5), '{"app":"pokey"}', "[1]"]) assert.throws(() => third.copyIn(bad), /not a whole copy/, bad.slice(0, 20));
  assert.equal(third.copyIn('{"app":"pokey","docs":[null,{"kind":"x"},{"kind":"meta","id":"../a","doc":{}},{"kind":"meta","id":"g","doc":{"gone":true,"at":9}}]}').taken, 0);
});

test("the container's compressed files are the ones that are served", async (t) => {
  const web = folder(t);
  const packed = folder(t);
  fs.writeFileSync(path.join(web, "a.js"), "let a = 1;\n".repeat(200));
  assert.equal(node([src("prepack.js"), web, packed]).status, 0);
  const s = await start(t, { web, env: { PACK_DIR: packed } });
  const get = async () => ((r) => r.text())(await fetch(s.base + "/a.js", { headers: { "accept-encoding": "br" } }));
  assert.equal(await get(), "let a = 1;\n".repeat(200));
  fs.writeFileSync(path.join(web, "a.js"), "let b = 2;\n".repeat(300));
  assert.equal(await get(), "let b = 2;\n".repeat(300), "a file changed since is compressed afresh");
});
