// Google sign-in, the locked door, the notice and the owner's page, against a pretend Google.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { start, device, fakeClaude, streamMessage, pause } from "./help.js";
import { fakeGoogle } from "./google.js";
import { readConfig, refusal } from "../src/config.js";
import { google } from "../src/google.js";

const PW = "correct horse battery";
const OWNER = "owner@example.com";
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); }); });

/** A server that needs an account, with the pretend Google behind it. */
async function site(t, { env = {}, change, claude } = {}) {
  const g = await fakeGoogle(t);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const s = await start(t, { env: { REQUIRE_ACCOUNT: "1", OWNER_EMAILS: OWNER, ...env }, claude, port, change: (c) => (g.into(c, base), change?.(c)) });
  /** The whole way there and back. Resolves to where the browser ends up. */
  const go = async (d, { body = {}, bend, before } = {}) => {
    const a = await d.post("google/start", body);
    if (a.status !== 200) return a;
    const there = await fetch(a.url, { redirect: "manual" });
    let back = new URL(there.headers.get("location"));
    if (bend) back = bend(back) || back;
    await before?.();
    const r = await d.raw("GET", back.pathname.slice(5) + back.search);
    return { status: r.status, to: r.headers.get("location"), cookies: r.headers.getSetCookie(), back };
  };
  const as = (sub, email, extra = {}) => (g.person = { sub, email, email_verified: true, name: "N " + sub, ...extra });
  /** Somebody new, all the way in. */
  const joined = async (sub, email, more = {}) => {
    as(sub, email);
    const d = device(s.base);
    await go(d);
    const r = await d.post("google/join", { accept: true, ...more });
    assert.equal(r.status, 200, JSON.stringify(r));
    d.id = r.user.id;
    return d;
  };
  return { s, g, go, as, joined, base };
}
const hand = (g, extra = {}) => ({ t: 1000, k: "pf|f f f", d: "btn-rfi", s: 0, c: [34, 33], b: [], p: "BTN", a: 0, acts: ["f", "r2.5"], f: [20, 80], g, l: null, pot: 1.5, n: "BTN first in", ...extra });

test("Google: there, the notice, in, and in again without it", async (t) => {
  const { s, g, go, base } = await site(t);
  const d = device(s.base);
  const r = await go(d);
  assert.deepEqual([r.status, r.to], [303, "/?signin=join"]);
  const q = g.seen[0];
  assert.deepEqual([q.response_type, q.scope, q.redirect_uri, q.code_challenge_method], ["code", "openid email profile", base + "/api/google/callback", "S256"]);
  assert.ok(q.state.length >= 43 && q.nonce.length >= 43 && q.state !== q.nonce);
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 0, "nothing is stored before they agree");
  assert.deepEqual(await d.get("google/pending"), { status: 200, kind: "join", email: "ana@example.com", invite: false });
  assert.equal((await d.post("google/join", {})).code, "notice");
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 0);
  const made = await d.post("google/join", { accept: true });
  assert.equal(made.user.email, "ana@example.com");
  assert.ok(made.user.accepted > Date.now() - 5000);
  assert.match(made.setCookie, /HttpOnly; SameSite=Lax/);
  assert.equal((await d.post("google/join", { accept: true })).code, "expired", "works once");
  const old = d.cookie;
  g.person.email = "ana.new@example.com"; // the same person with another address
  const again = await go(d);
  assert.equal(again.to, "/");
  assert.notEqual(d.cookie, old, "a new session");
  const stale = device(s.base);
  stale.cookie = old;
  assert.equal((await stale.get("me")).user, null, "the old one is over");
  assert.equal((await d.get("me")).user.id, made.user.id, "known by sub, not by address");
});

test("Google: cookies are Secure behind https", async (t) => {
  const { s } = await site(t);
  const r = await device(s.base, { "x-forwarded-proto": "https" }).post("google/start");
  assert.match(r.setCookie, /^pokey_google=[\w-]{43}; Path=\/api\/google; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
});

test("Google: wrong state, another browser, a second time, no", async (t) => {
  const { s, g, go } = await site(t);
  t.mock.method(console, "warn", () => {});
  const wrong = await go(device(s.base), { bend: (u) => void u.searchParams.set("state", "x".repeat(43)) });
  assert.equal(wrong.to, "/?signin=failed");
  const none = await go(device(s.base), { bend: (u) => void u.searchParams.delete("state") });
  assert.equal(none.to, "/?signin=failed");
  assert.equal(g.tokens, 0, "the code is not even tried");
  // Someone's link with a code of their own, opened by somebody else
  const a = device(s.base);
  const { back } = await go(a);
  const r = await device(s.base).raw("GET", "google/callback" + back.search);
  assert.equal(r.headers.get("location"), "/?signin=expired");
  assert.equal((await a.raw("GET", "google/callback" + back.search)).headers.get("location"), "/?signin=failed", "and not twice");
  const cancel = await go(device(s.base), { bend: (u) => new URL("/api/google/callback?error=access_denied&state=" + u.searchParams.get("state"), u) });
  assert.equal(cancel.to, "/?signin=cancelled");
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 0);
});

test("Google: where people are sent is never taken from the address", async (t) => {
  const { s, g, go } = await site(t);
  const r = await go(device(s.base), { body: { redirect: "https://evil.example", returnTo: "//evil.example" }, bend: (u) => void u.searchParams.set("next", "https://evil.example") });
  assert.equal(r.to, "/?signin=join");
  assert.equal(new URL(g.seen[0].redirect_uri).origin, s.base);
  const h = await device(s.base, { "x-forwarded-host": "evil.example" }).post("google/start");
  assert.equal(new URL(new URL(h.url).searchParams.get("redirect_uri")).origin, s.base);
});

test("Google: forged, expired and foreign tokens", async (t) => {
  const { s, g, go } = await site(t);
  const said = [];
  t.mock.method(console, "warn", (...x) => said.push(x.join(" ")));
  const now = Math.floor(Date.now() / 1000);
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const cases = {
    "another key": { forge: (c) => g.sign(c, { key: g.other.privateKey }) },
    "unknown key id": { forge: (c) => g.sign(c, { head: { kid: "zz" } }) },
    "no signature": { forge: (c) => b64({ alg: "none", kid: "k1" }) + "." + b64(c) + "." },
    "alg none with something": { forge: (c) => b64({ alg: "none", kid: "k1" }) + "." + b64(c) + ".AAAA" },
    "public key as a password": { forge: (c) => { const h = b64({ alg: "HS256", kid: "k1" }) + "." + b64(c); return h + "." + crypto.createHmac("sha256", g.key.publicKey.export({ type: "spki", format: "pem" })).update(h).digest("base64url"); } },
    "changed after signing": { forge: (c) => { const [a, , z] = g.sign(c).split("."); return [a, b64({ ...c, sub: "9" }), z].join("."); } },
    expired: { bend: (c) => (c.exp = now - 1) },
    "no end": { bend: (c) => delete c.exp },
    "from tomorrow": { bend: (c) => (c.iat = now + 86400) },
    "another app": { bend: (c) => (c.aud = c.azp = "other") },
    "made for several": { bend: (c) => (c.aud = ["test-client", "other"]) },
    "asked for by another app": { bend: (c) => (c.azp = "other") },
    "another issuer": { bend: (c) => (c.iss = "https://evil.example") },
    "wrong nonce": { bend: (c) => (c.nonce = "x".repeat(43)) },
    "no nonce": { bend: (c) => delete c.nonce },
    "nobody": { bend: (c) => delete c.sub },
    "no token": { forge: () => undefined },
    "not a token": { forge: () => "a.b" },
  };
  for (const [name, how] of Object.entries(cases)) {
    Object.assign(g, { bend: null, forge: null, ...how });
    assert.equal((await go(device(s.base))).to, "/?signin=failed", name);
  }
  Object.assign(g, { forge: null, bend: (c) => (c.email_verified = false) });
  assert.equal((await go(device(s.base))).to, "/?signin=unverified");
  g.bend = (c) => (c.email_verified = "true");
  assert.equal((await go(device(s.base))).to, "/?signin=unverified");
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n + s.db.q("SELECT count(*) n FROM sessions").get().n, 0);
  assert.equal(said.length, Object.keys(cases).length);
  assert.equal(/eyJ|example\.com|test-secret|100\d/.test(said.join()), false, "nothing of the token in the log: " + said);
  assert.ok(g.keysAsked <= 2, "a made-up key id does not make us ask Google every time");
});

test("Google: a new key is found", async () => {
  const g = await fakeGoogle();
  try {
    const cfg = { google: {} };
    g.into(cfg, "http://x");
    const v = google(cfg.google);
    const c = () => ({ iss: g.issuer, aud: "test-client", iat: Date.now() / 1000, exp: Date.now() / 1000 + 60, nonce: "n", sub: "1", email: "a@example.com", email_verified: true });
    assert.equal((await v.verify(g.sign(c()), "n")).sub, "1");
    await assert.rejects(v.verify(g.sign(c()), ""), /nonce/);
    await assert.rejects(v.verify(g.sign(c()), undefined), /nonce/);
  } finally {
    g.close();
  }
});

test("Google never joins an account that was here first without its password", async (t) => {
  const { s, go, as } = await site(t);
  const first = device(s.base);
  await first.join("ana@example.com");
  await first.doc("chats", "c", { at: 5, title: "mine", turns: [] });
  as("7", "Ana@Example.com");
  const d = device(s.base);
  assert.equal((await go(d)).to, "/?signin=link");
  assert.equal((await d.get("me")).user, null);
  assert.equal((await d.post("google/join", { accept: true })).code, "expired", "nor can a second account be made");
  assert.equal((await d.post("google/link", { password: "wrong wrong wrong" })).code, "wrong_password");
  assert.equal(s.db.q("SELECT google FROM users").get().google, null);
  const r = await d.post("google/link", { password: PW });
  assert.deepEqual([r.status, r.user.google, r.user.password], [200, true, true]);
  assert.equal((await d.get("sync?since=0")).docs.length, 1);
  const e = device(s.base);
  assert.equal((await go(e)).to, "/", "only once");
  as("8", "ana@example.com");
  assert.equal((await go(device(s.base))).to, "/?signin=taken", "another Google person with the same address");
});

test("guessing that password is limited", async (t) => {
  const { s, go } = await site(t, { change: (c) => (c.limits.loginPerAccount = [3, 60e3]) });
  await device(s.base).join("ana@example.com");
  const d = device(s.base);
  await go(d);
  const all = await Promise.all(Array.from({ length: 5 }, () => d.post("google/link", { password: "wrong wrong wrong" })));
  assert.deepEqual(all.map((r) => r.status).sort(), [403, 403, 403, 429, 429]);
});

test("invite codes, closed doors and the list hold for Google too", async (t) => {
  const inv = await site(t, { env: { INVITE_CODE: "river-rat", ALLOW_EMAILS: "Listed@example.com" } });
  const d = device(inv.s.base);
  await inv.go(d);
  assert.equal((await d.get("google/pending")).invite, true);
  assert.equal((await d.post("google/join", { accept: true })).code, "bad_invite");
  assert.equal((await d.post("google/join", { accept: true, invite: "river-ra" })).code, "bad_invite");
  assert.equal((await d.post("google/join", { accept: true, invite: " river-rat " })).status, 200);
  await inv.joined("2", "listed@example.com");
  assert.equal((await device(inv.s.base).join("listed@example.com")).code, "bad_invite", "typing a listed address proves nothing");
  await inv.joined("3", OWNER);

  const shut = await site(t, { env: { SIGNUPS: "closed", ALLOW_EMAILS: "listed@example.com" } });
  assert.equal((await shut.go(device(shut.s.base))).to, "/?signin=closed");
  await shut.joined("3", OWNER);

  const list = await site(t, { env: { ALLOW_EMAILS: "listed@example.com" } });
  assert.equal((await device(list.s.base).get("me")).signups, "list");
  assert.equal((await list.go(device(list.s.base))).to, "/?signin=closed");
  assert.equal((await device(list.s.base).join("listed@example.com")).code, "google_only");
  await list.joined("2", "listed@example.com");
});

test("other sites cannot start or finish a sign-in", async (t) => {
  const { s } = await site(t);
  for (const n of ["google/start", "google/join", "google/link", "accept", "owner/person", "owner/limits"]) assert.equal((await device(s.base).post(n, {}, { origin: "https://evil.example" })).code, "bad_origin", n);
});

const raw = (port, p, headers = {}, method = "GET") => new Promise((ok, no) => {
  http.request({ port, host: "127.0.0.1", path: p, headers, method }, (r) => (r.resume(), r.on("end", () => ok({ status: r.statusCode, headers: r.headers })))).on("error", no).end();
});

test("without an account there is only the way in", async (t) => {
  const { s, joined } = await site(t);
  const d = device(s.base);
  for (const n of ["sync?since=0", "export", "owner/people"]) assert.equal((await d.get(n)).status, 401, n);
  for (const n of ["tutor", "doc", "accept", "delete-account"]) assert.equal((await d.post(n)).status, 401, n);
  const open = ["/", "/js/app.js", "/css/app.css", "/sw.js", "/precache.json", "/healthz"];
  for (const p of open) assert.equal((await raw(s.port, p)).status, 200, p);
  const data = ["/data/preflop.bin", "/data/flops/index.json", "/%64ata/preflop.bin", "/data%2fpreflop.bin", "//data/preflop.bin", "/data//preflop.bin", "/data/preflop.bin?x=/js/app.js", "/DATA/preflop.bin", "/Data/engine.wasm"];
  for (const p of data) for (const m of ["GET", "HEAD"]) assert.ok([401, 404].includes((await raw(s.port, p, {}, m)).status), p);
  assert.equal((await raw(s.port, data[0])).status, 401);
  assert.equal((await raw(s.port, data[0], { cookie: "pokey_session=" + "a".repeat(43) })).status, 401);
  const a = await joined("1", "ana@example.com");
  const r = await raw(s.port, data[0], { cookie: a.cookie });
  assert.equal(r.status, 200);
  assert.match(r.headers["cache-control"], /private/);
  assert.equal((await raw(s.port, data[0], { "if-none-match": r.headers.etag })).status, 401, "not even whether it changed");
});

test("REQUIRE_ACCOUNT follows whether others can reach the server", () => {
  const need = (env) => readConfig(env).requireAccount;
  assert.deepEqual([need({}), need({ HOST: "0.0.0.0" }), need({ PUBLIC_ORIGIN: "https://p.example" }), need({ TRUST_PROXY: "1" }), need({ HOST: "0.0.0.0", REQUIRE_ACCOUNT: "off" }), need({ REQUIRE_ACCOUNT: "on" })], [false, true, true, true, false, true]);
});

test("a public server does not start with open sign-ups and a key", () => {
  const why = (env, key = true) => refusal(readConfig(env), key);
  const pub = { PUBLIC_ORIGIN: "https://p.example" };
  const g = { GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" };
  assert.match(why(pub), /INVITE_CODE/);
  assert.match(why({ HOST: "0.0.0.0" }), /INVITE_CODE/);
  assert.equal(why({}), "");
  assert.equal(why(pub, false), "");
  for (const e of [{ INVITE_CODE: "x7-river-41" }, { SIGNUPS: "closed" }, { TUTOR: "off" }, { ALLOW_EMAILS: "a@example.com", ...g }]) assert.equal(why({ ...pub, ...e }), "", JSON.stringify(e));
  assert.match(why({ ...pub, ALLOW_EMAILS: "a@example.com" }), /GOOGLE_CLIENT_ID/);
  for (const o of ["http://p.example", "https://p.example/app", "p.example"]) assert.match(why({ PUBLIC_ORIGIN: o, SIGNUPS: "closed", ...g }), /PUBLIC_ORIGIN/, o);
  assert.equal(readConfig({ ...pub, PUBLIC_ORIGIN: "https://p.example/", ...g }).google.redirect, "https://p.example/api/google/callback");
});

test("only the owner has the owner's page, and it is looked up every time", async (t) => {
  const { s, joined, as, go } = await site(t);
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com");
  assert.equal((await boss.get("me")).user.owner, true);
  assert.equal("owner" in (await ana.get("me")).user, false);
  const gets = ["people", "person?id=" + boss.id, "hands?id=" + boss.id, "runs?id=" + boss.id, "chats?id=" + boss.id, "chat?id=" + boss.id + "&chat=c"];
  for (const n of gets) {
    const r = await ana.get("owner/" + n);
    assert.deepEqual([r.status, r.code, r.error], [404, "not_found", "There is nothing here."], n);
  }
  assert.equal((await ana.post("owner/person", { id: boss.id, off: true })).status, 404);
  assert.equal((await ana.post("owner/limits", { total: 500 })).status, 404);
  assert.equal((await boss.get("owner/people")).people.length, 2);
  // Google no longer vouches for the address: no longer the owner, in the same session too
  as("1", "other@example.com");
  await go(device(s.base));
  assert.equal((await boss.get("owner/people")).status, 404);
});

test("signing up with the owner's address makes nobody owner; the command on the server does", async (t) => {
  const { s } = await site(t, { change: (c) => (c.google.id = "") }); // with Google that address cannot even sign up like this
  const d = device(s.base);
  await d.join(OWNER);
  assert.equal((await d.get("owner/people")).status, 404);
  s.db.q("UPDATE users SET made_owner = 1").run(); // what src/owner.js does
  assert.equal((await d.get("owner/people")).status, 200);
  const e = device(s.base);
  await e.join("eve@example.com");
  s.db.q("UPDATE users SET made_owner = 1").run();
  assert.equal((await e.get("owner/people")).status, 404, "and the address has to be named as well");
});

test("nothing is shown of anybody who has not agreed, and nothing works for them", async (t) => {
  const { s, joined } = await site(t);
  const boss = await joined("1", OWNER);
  const old = await joined("2", "old@example.com");
  await old.doc("sessions", "s", { at: 5, hands: [hand("best")] });
  s.db.q("UPDATE users SET accepted = NULL WHERE id = ?").run(old.id); // an account from before there was a notice
  const p = await boss.get("owner/people");
  assert.deepEqual([p.people.map((x) => x.id), p.waiting], [[boss.id], 1]);
  assert.equal(JSON.stringify(p).includes("old@"), false);
  for (const n of ["person", "hands", "runs", "chats"]) assert.equal((await boss.get(`owner/${n}?id=${old.id}`)).status, 404, n);
  assert.equal((await boss.post("owner/person", { id: old.id, off: true })).status, 404);
  assert.equal((await old.get("me")).user.wait, "notice");
  for (const [m, n] of [["get", "sync?since=0"], ["post", "tutor"], ["post", "doc"], ["post", "password"]]) assert.deepEqual([(await old[m](n)).status, (await old[m](n)).code], [403, "notice"], n);
  assert.equal((await raw(s.port, "/data/preflop.bin", { cookie: old.cookie })).status, 403);
  assert.equal((await old.get("export")).docs.length, 1, "their own data they can have");
  assert.equal((await old.post("accept", {})).code, "notice");
  assert.equal((await device(s.base).join("x@example.com")).status, 200);
  assert.equal((await device(s.base).post("signup", { email: "y@example.com", password: PW })).code, "notice");
  assert.ok((await old.post("accept", { accept: true })).user.accepted);
  assert.equal((await old.get("sync?since=0")).status, 200);
  assert.equal((await boss.get("owner/hands?id=" + old.id)).total, 1);
});

test("the owner sees hands, leaks and chats, in pages", async (t) => {
  const { s, joined } = await site(t);
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com");
  for (let i = 0; i < 4; i++) await ana.doc("sessions", "s" + i, { at: 10 + i, mode: "drill", start: 1, hands: Array.from({ length: 20 }, (_, j) => hand(j % 4 ? "best" : "mistake", { t: i * 100 + j })) });
  await ana.doc("sessions", "u", { at: 3, hands: [hand("unsure", { t: 0 })] });
  const evil = "<script>window.pwned = 1</script>";
  await ana.doc("chats", "c1", { at: 50, title: evil, facts: ["secret of the app"], turns: [{ role: "user", text: evil }, { role: "assistant", text: "No." }, { role: "user", text: "Why?" }] });
  await ana.doc("meta", "study", { at: 9, kind: "study", recent: [{ name: "BTN vs BB", sub: "Ks 7d 2c", opts: {}, t: 8 }] });
  await ana.doc("meta", "spot-1", { at: 9, kind: "spot", name: "Kept", opts: {}, created: 7 });
  const [x] = (await boss.get("owner/people")).people.filter((p) => p.id === ana.id);
  assert.deepEqual([x.hands, x.graded, x.good, x.messages, x.off, x.limit], [81, 80, 60, 2, false, null]);
  assert.ok(x.seen > Date.now() - 60e3);
  let all = [];
  for (let more = true; more; ) {
    const r = await boss.get(`owner/hands?id=${ana.id}&skip=${all.length}`);
    assert.equal(r.total, 81);
    all.push(...r.hands);
    more = r.more;
  }
  assert.equal(all.length, 81);
  assert.deepEqual(all.map((a) => a.t), [...all.map((a) => a.t)].sort((a, b) => b - a), "latest first");
  const bad = await boss.get(`owner/hands?id=${ana.id}&only=wrong&skip=10`);
  assert.deepEqual([bad.total, bad.hands.length, bad.more, bad.hands.every((a) => a.g === "mistake")], [20, 10, false, true]);
  assert.equal((await boss.get("owner/runs?id=" + ana.id)).runs.length, 5);
  const [c] = (await boss.get("owner/chats?id=" + ana.id)).chats;
  assert.deepEqual([c.title, c.n, c.at], [evil, 2, 50]);
  const chat = await boss.get(`owner/chat?id=${ana.id}&chat=c1`);
  assert.deepEqual(chat.turns.map((y) => y.text), [evil, "No.", "Why?"]);
  assert.equal(JSON.stringify(chat).includes("secret of the app"), false);
  const one = await boss.get("owner/person?id=" + ana.id);
  assert.deepEqual([one.spots[0].name, one.saved[0].name], ["BTN vs BB", "Kept"]);
  await ana.doc("sessions", "s0", { at: 99, gone: true });
  assert.equal((await boss.get("owner/hands?id=" + ana.id)).total, 61, "what they delete is gone here too");
  for (const q of ["skip=-1", "skip=1.5", "skip=x"]) assert.equal((await boss.get(`owner/hands?id=${ana.id}&${q}`)).status, 400);
  assert.equal((await boss.get("owner/chat?id=" + ana.id + "&chat=nope")).status, 404);
});

test("many hands do not make it slow", async (t) => {
  const { s, joined } = await site(t);
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com");
  const body = JSON.stringify({ at: 1, hands: Array.from({ length: 100 }, (_, j) => hand("best", { t: j })) });
  s.db.tx(() => {
    for (let i = 0; i < 1000; i++) {
      s.db.q("INSERT INTO docs (user, kind, id, at, seq, body) VALUES (?, 'sessions', ?, 1, ?, ?)").run(ana.id, "b" + i, 1000 + i, body);
      s.db.q("INSERT INTO tally (user, kind, id, n, graded, good, wrong, last) VALUES (?, 'sessions', ?, 100, 100, 100, 0, ?)").run(ana.id, "b" + i, i);
    }
  });
  const from = performance.now();
  assert.equal((await boss.get("owner/people")).people.find((p) => p.id === ana.id).hands, 100000);
  assert.equal((await boss.get(`owner/hands?id=${ana.id}&skip=90000`)).hands.length, 30);
  assert.ok(performance.now() - from < 500, `${performance.now() - from} ms`);
});

test("switched off: nothing works but reading one's own data and leaving, and a new account does not help", async (t) => {
  const { s, joined, go, as } = await site(t, { env: { INVITE_CODE: "code" } });
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com", { invite: "code" });
  await ana.doc("chats", "c", { at: 1, title: "t", turns: [] });
  assert.equal((await boss.post("owner/person", { id: boss.id, off: true })).code, "refused");
  assert.equal((await boss.post("owner/person", { id: ana.id, off: "yes" })).status, 400);
  assert.equal((await boss.post("owner/person", { id: ana.id, off: true })).off, true);
  assert.equal((await ana.get("me")).user.wait, "off");
  for (const [m, n] of [["get", "sync?since=0"], ["post", "tutor"], ["post", "doc"]]) assert.equal((await ana[m](n)).code, "switched_off", n);
  assert.equal((await raw(s.port, "/data/preflop.bin", { cookie: ana.cookie })).status, 403);
  assert.equal((await ana.get("export")).docs.length, 1);
  await boss.post("owner/person", { id: ana.id, off: false });
  assert.equal((await ana.get("sync?since=0")).status, 200);
  await boss.post("owner/person", { id: ana.id, off: true });
  assert.equal((await ana.post("delete-account")).status, 200);
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 1);
  as("2", "ana@example.com");
  assert.equal((await go(device(s.base))).to, "/?signin=closed");
  assert.equal((await device(s.base).post("signup", { email: "ana@example.com", password: PW, invite: "code", accept: true })).code, "signups_closed");
  assert.equal(JSON.stringify(s.db.q("SELECT * FROM barred").all()).includes("ana"), false, "only a fingerprint is kept");
});

test("an account without a password: no password works, and deleting it asks Google again", async (t) => {
  const { s, joined, go, as } = await site(t);
  const ana = await joined("2", "ana@example.com");
  for (const password of ["", "undefined", PW, null]) assert.equal((await device(s.base).post("login", { email: "ana@example.com", password })).status, 401);
  assert.equal((await ana.post("password", { current: "", next: PW })).code, "no_password");
  s.db.q("UPDATE sessions SET proved = ?").run(Date.now() - 3600e3);
  assert.equal((await ana.post("delete-account", { password: "" })).code, "prove_first");
  as("3", "eve@example.com");
  assert.equal((await go(ana, { body: { prove: true } })).to, "/?signin=other", "somebody else's Google account proves nothing");
  assert.equal((await ana.post("delete-account")).code, "prove_first");
  as("2", "ana@example.com");
  assert.equal((await go(ana, { body: { prove: true } })).to, "/?signin=proved");
  assert.equal((await ana.post("delete-account")).status, 200);
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 0);
});

/* What the tutor may cost */

const Q = { messages: [{ role: "user", content: "Why fold?" }] };
const ask = async (d, body = Q) => {
  const r = await d.raw("POST", "tutor", body);
  const text = await r.text();
  return { status: r.status, text, ...(r.status !== 200 && JSON.parse(text)) };
};

test("the arithmetic: a dollar is 250,000 counted tokens, and 3,000,000 were twelve dollars", async () => {
  const { dollars, tokensFor, weigh, most } = await import("../src/tutor.js");
  assert.deepEqual([tokensFor(1), tokensFor(5), dollars(3_000_000)], [250_000, 1_250_000, 12]);
  // Claude Opus 5.6, dollars for a million: input 4, output 20, writing the cache 5, reading it 0.20
  const million = (k) => dollars(weigh({ [k]: 1e6 }));
  assert.deepEqual(["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"].map(million), [4, 20, 5, 0.2]);
  // One that stands in: 5, 25, 6.25, 0.50
  const old = (model) => ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"].map((k) => dollars(weigh({ model, [k]: 1e6 })));
  for (const m of ["claude-opus-5", "claude-opus-4-8"]) assert.deepEqual(old(m), [5, 25, 6.25, 0.625].map((x, i) => (i === 3 ? 0.5 : x)), m);
  assert.deepEqual(old("claude-opus-5-5"), [4, 20, 5, 0.2]);
  assert.equal(most("abcdefgh 12 ?"), 4);
  const c = readConfig({});
  assert.deepEqual([c.tutor.dailyDollars, c.tutor.dailyTotalDollars], [1, 5]);
  assert.equal(readConfig({ TUTOR_DAILY_DOLLARS: "0.5" }).tutor.dailyDollars, 0.5);
});

test("questions at the same moment cannot pass a limit together", async (t) => {
  const max = [];
  // Every answer uses all it was given.
  const fake = await fakeClaude(t, async (c, res) => {
    max.push(c.body.max_tokens);
    await pause(150);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, usage: { input_tokens: 150, output_tokens: 1 } } });
    ev("message_delta", { delta: { stop_reason: "max_tokens" }, usage: { output_tokens: c.body.max_tokens } });
    ev("message_stop", {});
    res.end();
  });
  const { s, joined } = await site(t, { claude: fake.client, env: { TUTOR_DAILY_DOLLARS: "0.4", TUTOR_DAILY_TOTAL_DOLLARS: "1" }, change: (c) => (c.tutor.concurrent = 20) });
  const all = [];
  for (const n of ["2", "3", "4", "5"]) all.push(await joined(n, n + "@example.com"));
  const r = await Promise.all(all.flatMap((d) => Array.from({ length: 5 }, () => ask(d))));
  assert.ok(r.some((x) => x.status === 200) && r.some((x) => x.code === "day_limit"));
  for (const u of s.db.q("SELECT tokens FROM usage").all()) assert.ok(u.tokens <= 100_000, `${u.tokens}`);
  assert.ok(s.db.q("SELECT tokens FROM spent").get().tokens <= 250_000);
  assert.ok(max.some((m) => m < 16000), "the last answer is cut to what is left");
});

test("an answer that is running counts in full, whatever happens to it", async (t) => {
  const fake = await fakeClaude(t, () => {});
  const { s, joined } = await site(t, { claude: fake.client });
  const ana = await joined("2", "ana@example.com");
  const stop = new AbortController();
  const going = ana.raw("POST", "tutor", Q, { signal: stop.signal }).then((r) => r.text()).catch(() => {});
  await pause(200);
  assert.ok(s.db.q("SELECT tokens FROM usage").get().tokens > 80_000, "a crash now would leave it counted, not free");
  stop.abort();
  await going;
  await pause(200);
  const left = s.db.q("SELECT tokens FROM usage").get().tokens;
  assert.ok(left > 0 && left < 1000, `${left}`);
  assert.equal(s.db.q("SELECT tokens FROM spent").get().tokens, left);
});

test("the owner sets limits, sees estimates, and has no limit of their own", async (t) => {
  const fake = await fakeClaude(t, (_, res) => streamMessage(res, [{ type: "text", text: "ok" }], "end_turn"));
  const { s, joined } = await site(t, { claude: fake.client });
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com");
  for (const v of [-1, 101, "1", null, NaN]) assert.equal((await boss.post("owner/limits", { person: v })).status, 400);
  assert.deepEqual((await boss.post("owner/limits", { person: 0, total: 2 })).limits, { person: 0, total: 2, month: 30 });
  assert.equal((await ask(ana)).code, "day_limit");
  assert.equal((await ask(boss)).status, 200);
  assert.equal((await boss.post("owner/person", { id: ana.id, limit: 0.5 })).limit, 0.5);
  assert.equal((await ask(ana)).status, 200);
  assert.equal((await boss.post("owner/person", { id: ana.id, limit: null })).limit, null);
  assert.equal((await ask(ana)).code, "day_limit");
  s.db.q("UPDATE spent SET tokens = 500000").run();
  s.db.q("INSERT INTO spent (day, tokens) VALUES ('2020-01-01', 9000000)").run();
  s.db.q("UPDATE usage SET tokens = 250000 WHERE user = ?").run(ana.id);
  const p = await boss.get("owner/people");
  assert.deepEqual([p.today, p.month, p.limits.total], [2, 2, 2]);
  const x = p.people.find((y) => y.id === ana.id);
  assert.deepEqual([x.today.dollars, x.today.questions, x.month.dollars], [1, 1, 1]);
  const full = await ask(boss);
  assert.equal(full.code, "day_limit");
  assert.match(full.why, /Friends page/);
  assert.equal("why" in (await ask(ana)), false);
  assert.equal((await ana.get("sync?since=0")).status, 200, "everything else goes on");
});

test("no key, a refused key, no credit: friends are told that it is not available, the owner why", async (t) => {
  let how;
  const secret = "test-key-not-real";
  const logged = [];
  t.mock.method(console, "error", (...x) => logged.push(x.join(" ")));
  const fake = await fakeClaude(t, (_, res) => res.writeHead(how[0], { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: how[1], message: how[2] + " " + secret } })));
  const { joined } = await site(t, { claude: fake.client });
  const boss = await joined("1", OWNER);
  const ana = await joined("2", "ana@example.com");
  const seen = [];
  for (const [h, why] of [[[401, "authentication_error", "invalid x-api-key"], /refused the key/], [[402, "billing_error", "x"], /credit/], [[400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."], /credit/], [[403, "permission_error", "x"], /may not use/]]) {
    how = h;
    const a = await ask(ana);
    assert.match(a.text, /The tutor is not available right now/);
    assert.equal(/why|credit|key[^"]* in|Console/.test(a.text.replace('"no_key"', "")), false, a.text);
    const b = await ask(boss);
    assert.match(b.text, why);
    const p = await boss.get("owner/people");
    assert.match(p.tutor.trouble.why, why);
    seen.push(a.text, b.text, JSON.stringify(p));
  }
  assert.equal(seen.concat(logged).join().includes(secret), false);

  const none = await site(t, {});
  const o = await none.joined("1", OWNER);
  const f = await none.joined("2", "ana@example.com");
  assert.equal((await ask(f)).error, "The tutor is not available right now. Everything else works.");
  assert.equal("why" in (await ask(f)), false);
  assert.match((await ask(o)).why, /ANTHROPIC_API_KEY/);
  assert.match((await o.get("me")).tutorWhy, /ANTHROPIC_API_KEY/);
  assert.equal("tutorWhy" in (await f.get("me")), false);
});

test("a database from before all this still opens, and is counted once", async (t) => {
  const { openDb } = await import("../src/db.js");
  const { DatabaseSync } = await import("node:sqlite");
  const fs = await import("node:fs");
  const dir = fs.mkdtempSync((await import("node:os")).tmpdir() + "/pokey-old-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const old = new DatabaseSync(dir + "/pokey.db");
  old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, created INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0, ndocs INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE sessions (hash BLOB PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL, renewed INTEGER NOT NULL, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE docs (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (user, kind, id)) STRICT;
    CREATE TABLE usage (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, day)) STRICT;
    INSERT INTO users (id, email, pw, created) VALUES ('u', 'a@example.com', 'x', 1);`);
  old.prepare("INSERT INTO docs VALUES ('u', 'sessions', 's', 5, 1, ?)").run(JSON.stringify({ at: 5, hands: [hand("best"), hand("blunder")] }));
  old.close();
  for (let i = 0; i < 2; i++) {
    const db = openDb(dir + "/pokey.db");
    assert.deepEqual({ ...db.q("SELECT n, graded, good, wrong, last FROM tally").get() }, { n: 2, graded: 2, good: 1, wrong: 1, last: 1000 });
    assert.deepEqual({ ...db.q("SELECT accepted, off, made_owner FROM users").get() }, { accepted: null, off: 0, made_owner: 0 });
    db.q("DELETE FROM users").run();
    assert.equal(db.q("SELECT count(*) n FROM tally").get().n, 0);
    db.q("INSERT INTO users (id, email, pw, created) VALUES ('u', 'a@example.com', 'x', 1)").run();
    db.q("INSERT INTO docs VALUES ('u', 'sessions', 's', 5, 1, '{}')").run();
    db.q("INSERT INTO tally VALUES ('u', 'sessions', 's', 2, 2, 1, 1, 1000)").run();
    db.close();
  }
});

test("a turn or river of the bot table whose flop was not stored counts as answered, and neither right nor wrong", async () => {
  const { tallyOf, isWrong } = await import("../src/tally.js");
  const play = (s, x, g = "blunder") => ({ t: 1000, d: "play", k: "play|Kd8c5h2s", s, g, x });
  const t = tallyOf("sessions", { hands: [play(2, { hand: "a" }), play(3, { hand: "a" }, "best"), play(2, { hand: "b", rg: 1 }), play(1, undefined), play(0, undefined, "best")] });
  assert.deepEqual([t.n, t.graded, t.good, t.wrong], [5, 3, 1, 2]);
  assert.deepEqual([isWrong(play(3, { hand: "a" })), isWrong(play(3, { hand: "b", rg: 1, tq: 1 }))], [false, true]);
});

test("Google in the iPhone app: the code from the sheet works once, and only with the app's own secret", async (t) => {
  const { s, as } = await site(t, { env: { IPHONE_SIGNIN: "1", ALLOW_EMAILS: "guest@example.com" } });
  const sha = (x) => crypto.createHash("sha256").update(x).digest("base64url");
  const secret = crypto.randomBytes(32).toString("base64url");
  /** What the sheet does: a browser of its own, all the way to the app's address. */
  const sheet = async (challenge = sha(secret), bend) => {
    const d = device(s.base);
    const a = await d.raw("GET", "google/app?challenge=" + challenge);
    if (a.status !== 303) return a.status;
    const there = await fetch(a.headers.get("location"), { redirect: "manual" });
    const back = new URL(there.headers.get("location"));
    bend?.(back);
    const r = await d.raw("GET", back.pathname.slice(5) + back.search);
    assert.equal((await d.get("me")).user, null, "the sheet itself is never signed in");
    const to = new URL(r.headers.get("location"));
    assert.equal(to.protocol + "//" + to.host, "pokey-signin://done");
    return to.searchParams;
  };
  assert.equal(await sheet("short"), 400);
  assert.equal((await sheet(undefined, (u) => u.searchParams.set("state", "x"))).get("signin"), "failed");
  assert.equal((await sheet(undefined, (u) => (u.search = "?error=access_denied"))).get("signin"), "cancelled");
  as("7", "seven@example.com");
  const phone = device(s.base);
  let code = (await sheet()).get("code");
  assert.equal((await phone.post("google/app", { code, verifier: "somebody else's" })).code, "expired");
  assert.equal((await phone.post("google/app", { code, verifier: secret })).code, "expired", "a wrong try uses it up");
  code = (await sheet()).get("code");
  assert.equal((await phone.post("google/app", { code, verifier: secret })).signin, "closed", "the list of guests holds here too");
  as("1001", OWNER);
  code = (await sheet()).get("code");
  assert.equal((await phone.post("google/app", { code, verifier: secret })).signin, "join");
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 0, "nothing is stored before they agree");
  assert.equal((await phone.post("google/join", { accept: true })).user.email, OWNER);
  const next = device(s.base);
  code = (await sheet()).get("code");
  assert.equal((await next.post("google/app", { code, verifier: secret, prove: true })).code, "signed_out");
  code = (await sheet()).get("code");
  assert.equal((await next.post("google/app", { code, verifier: secret })).signin, "");
  assert.equal((await next.get("me")).user.email, OWNER);
  assert.equal((await next.post("google/app", { code, verifier: secret })).code, "expired", "works once");
  code = (await sheet()).get("code");
  assert.equal((await next.post("google/app", { code, verifier: secret, prove: true })).signin, "proved");
  as("8", "eight@example.com");
  code = (await sheet()).get("code");
  assert.equal((await next.post("google/app", { code, verifier: secret, prove: true })).signin, "other");
});

test("Google in the iPhone app is off unless the site turns it on", async (t) => {
  const { s } = await site(t);
  const d = device(s.base);
  assert.equal((await d.raw("GET", "google/app?challenge=" + "A".repeat(43))).status, 404);
  assert.equal((await d.post("google/app", { code: "x", verifier: "y" })).status, 404);
  const { google, googleApp } = await d.get("me");
  assert.deepEqual([google, googleApp], [true, false]);
});

test("Google in the iPhone app: no web page can begin it, and it leaves the browser's own sign-ins alone", async (t) => {
  const { s, go, as, joined } = await site(t, { env: { IPHONE_SIGNIN: "1", ALLOW_EMAILS: "ana@example.com,ben@example.com" } });
  const sha = (x) => crypto.createHash("sha256").update(x).digest("base64url");
  const start = (d, headers) => d.raw("GET", "google/app?challenge=" + sha("theirs"), undefined, headers);
  const ana = await joined("1", "ana@example.com");
  for (const from of ["cross-site", "same-site", "same-origin"]) {
    const r = await start(ana, { "sec-fetch-site": from });
    assert.deepEqual([r.status, r.headers.get("set-cookie"), r.headers.get("location")], [403, null, null], from);
  }
  // As the phone opens it, in the browser where ana is signed in, and another account is picked.
  as("2", "ben@example.com");
  const there = await fetch((await start(ana, { "sec-fetch-site": "none" })).headers.get("location"), { redirect: "manual" });
  const back = new URL(there.headers.get("location"));
  const to = (await ana.raw("GET", back.pathname.slice(5) + back.search)).headers.get("location");
  assert.match(to, /^pokey-signin:\/\/done\?code=[\w-]{43}$/);
  assert.equal((await ana.get("me")).user.email, "ana@example.com");
  const code = to.split("code=")[1];
  // The code is no sign-in under way, and the web's way back takes neither it nor a second look at Google's own code.
  const other = device(s.base);
  other.cookie = "pokey_google=" + code;
  assert.equal((await other.get("google/pending")).kind, null);
  assert.equal((await other.post("google/join", { accept: true })).code, "expired");
  assert.match((await other.raw("GET", back.pathname.slice(5) + back.search)).headers.get("location"), /signin=expired$/);
  // Another page cannot turn it in, and without the secret it is worth nothing.
  assert.equal((await ana.post("google/app", { code, verifier: "theirs" }, { origin: "https://evil.example" })).status, 403);
  for (const verifier of [undefined, null, "", ["theirs"], sha("theirs")]) assert.equal((await other.post("google/app", { code, verifier })).code, "expired");
  assert.equal((await other.post("google/app", { code, verifier: "theirs" })).code, "expired", "used up by the first wrong try");
  assert.equal((await go(ana)).status, 303);
});

test("Google in the iPhone app: a code is worth nothing after two minutes", async (t) => {
  const { s, as } = await site(t, { env: { IPHONE_SIGNIN: "1", ALLOW_EMAILS: "ana@example.com" } });
  as("1", "ana@example.com");
  const d = device(s.base);
  const there = await fetch((await d.raw("GET", "google/app?challenge=" + crypto.createHash("sha256").update("mine").digest("base64url"))).headers.get("location"), { redirect: "manual" });
  const back = new URL(there.headers.get("location"));
  const code = (await d.raw("GET", back.pathname.slice(5) + back.search)).headers.get("location").split("code=")[1];
  const real = Date.now;
  Date.now = () => real() + 121e3;
  t.after(() => (Date.now = real));
  assert.equal((await d.post("google/app", { code, verifier: "mine" })).code, "expired");
});

test("answers are counted by the app's rules: sizes, what has no grade any more, and nothing a browser sends stops a save", async () => {
  const { tallyOf, isWrong } = await import("../src/tally.js");
  const { flatten } = await import("../../web/js/leaks.js");
  const bet = { t: 1000, k: "btn-bb-Kd8c5h|0.1.1.2s.0", d: "turn-barrel", s: 2, c: [47, 43], b: [46, 24, 13, 3], p: "BTN", acts: ["x", "b3.3", "b7.5", "b13"], f: [0, 100, 0, 0], e: [4, 6, 5.9, 4.6], pot: 10, off: 0.001, n: "BTN vs BB, raised pot" };
  const river = { ...bet, s: 3, b: [46, 24, 13, 3, 22] };
  const hands = [
    { ...bet, a: 1, g: "best", l: 0 },
    { ...bet, a: 3, g: "blunder", l: 1.4, sz: "w", pg: "blunder", sb: 1, sl: 1.4 }, // a wrong size
    { ...bet, a: 3, g: "blunder", l: 1.4 }, // the same from before sizes were kept
    { ...bet, a: 2, g: "unsure", l: null, sz: "u", pg: "best" }, // right, and its size open
    { ...river, a: 2, g: "blunder", l: 0.9 }, // marked down for the size of a river bet
    { ...bet, a: 0, g: "blunder", l: 2 },
  ];
  const t = tallyOf("sessions", { hands });
  const app = hands.map((a) => flatten([{ start: 1, hands: [a] }])[0]?.score ?? null);
  assert.deepEqual([t.n, t.graded, t.good, t.wrong], [6, app.filter((x) => x !== null).length, app.filter((x) => x === 100).length, app.filter((x) => x !== null && x < 100).length]);
  assert.deepEqual(hands.map(isWrong), app.map((x) => x !== null && x < 100));
  assert.deepEqual(hands.slice(0, 4).map(isWrong), [false, true, true, false]);
  const odd = [null, 7, "x", {}, { g: "toString" }, { g: "best", sz: "w", pg: "constructor" }, { g: "blunder", s: 2, acts: [1, 2], f: [1, 2], e: [1, 2], a: 1, off: 0, pot: 0, b: "zz", c: [1] }];
  assert.equal(tallyOf("sessions", { hands: odd }).n, odd.length);
});
