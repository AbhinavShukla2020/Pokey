import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { start, device } from "./help.js";
import { ipKey } from "../src/limits.js";

const PW = "correct horse battery";

test("sign up, sign out, sign in", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  assert.deepEqual(await a.get("me"), { status: 200, user: null, tutor: false, signups: "open", required: false, google: false, googleApp: false, notice: false });
  const made = await a.join("  Ana@Example.com ");
  assert.equal(made.status, 200);
  assert.equal(made.user.email, "ana@example.com");
  assert.match(made.setCookie, /HttpOnly/);
  assert.match(made.setCookie, /SameSite=Lax/);
  assert.doesNotMatch(made.setCookie, /Secure/);
  assert.equal((await a.get("me")).user.email, "ana@example.com");
  const old = a.cookie;
  await a.post("logout");
  a.cookie = old;
  assert.equal((await a.get("me")).user, null, "an ended session stays ended");
  assert.equal((await a.post("login", { email: "ANA@example.com", password: PW })).status, 200);
  assert.equal((await a.get("me")).user.id, made.user.id);
});

test("cookies are Secure behind https", async (t) => {
  const s = await start(t);
  const r = await device(s.base, { "x-forwarded-proto": "https" }).join("a@example.com");
  assert.match(r.setCookie, /; Secure/);
});

test("nothing usable is stored", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  const token = a.cookie.split("=")[1];
  const files = fs.readdirSync(s.dir).map((f) => fs.readFileSync(path.join(s.dir, f)));
  for (const b of files) {
    assert.equal(b.includes(token), false);
    assert.equal(b.includes(PW), false);
  }
  assert.match(s.db.q("SELECT pw FROM users").get().pw, /^scrypt\$32768\$8\$3\$/);
});

test("same password, different salt", async (t) => {
  const s = await start(t);
  await device(s.base).join("a@example.com");
  await device(s.base).join("b@example.com");
  const [x, y] = s.db.q("SELECT pw FROM users").all();
  assert.notEqual(x.pw, y.pw);
});

test("wrong email and wrong password look the same", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  const x = await a.post("login", { email: "a@example.com", password: "wrong wrong wrong" });
  const y = await a.post("login", { email: "nobody@example.com", password: "wrong wrong wrong" });
  assert.equal(x.status, 401);
  assert.deepEqual([x.status, x.error, x.code], [y.status, y.error, y.code]);
});

test("bad sign-ups are refused", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  assert.equal((await a.join("not-an-email")).code, "bad_email");
  assert.equal((await a.join("a@example.com", "short")).code, "weak_password");
  assert.equal((await a.post("signup", { email: { a: 1 }, password: ["x"] })).status, 400);
  await a.join("a@example.com");
  assert.equal((await device(s.base).join("A@example.com", "another password")).status, 409);
});

test("sign-ups can be closed or need a code", async (t) => {
  const shut = await start(t, { env: { SIGNUPS: "closed" } });
  assert.equal((await device(shut.base).join("a@example.com")).code, "signups_closed");
  const inv = await start(t, { env: { INVITE_CODE: "river-rat, second" } });
  const a = device(inv.base);
  assert.equal((await a.get("me")).signups, "invite");
  assert.equal((await a.join("a@example.com")).code, "bad_invite");
  assert.equal((await a.post("signup", { email: "a@example.com", password: PW, invite: "second" })).status, 200);
});

test("tries are limited per account", async (t) => {
  const s = await start(t, { change: (c) => (c.limits.loginPerAccount = [3, 60e3]) });
  await device(s.base).join("a@example.com");
  const tries = await Promise.all(Array.from({ length: 6 }, () => device(s.base).post("login", { email: "a@example.com", password: "wrong wrong wrong" })));
  assert.deepEqual(tries.map((r) => r.status).sort(), [401, 401, 401, 429, 429, 429]);
  assert.equal((await device(s.base).post("login", { email: "a@example.com", password: PW })).status, 429);
  assert.equal((await device(s.base).join("b@example.com")).status, 200, "other accounts are not affected");
});

test("tries are limited per address, and the address cannot be faked", async (t) => {
  const s = await start(t, { change: (c) => (c.limits.authPerIp = [2, 60e3]) });
  const go = (base, ip) => device(base, { "x-forwarded-for": ip }).post("login", { email: "x@example.com", password: PW }).then((r) => r.status);
  assert.deepEqual([await go(s.base, "1.1.1.1"), await go(s.base, "2.2.2.2"), await go(s.base, "3.3.3.3")], [401, 401, 429]);
  const p = await start(t, { env: { TRUST_PROXY: "1" }, change: (c) => (c.limits.authPerIp = [1, 60e3]) });
  assert.deepEqual([await go(p.base, "9.9.9.9, 1.1.1.1"), await go(p.base, "8.8.8.8, 1.1.1.1"), await go(p.base, "9.9.9.9, 2.2.2.2")], [401, 429, 401]);
});

test("IPv6 neighbours count as one", () => {
  assert.equal(ipKey("2001:db8:1:2:aaaa::1"), ipKey("2001:db8:1:2:bbbb:1:2:3"));
  assert.notEqual(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:3::1"));
  assert.equal(ipKey("::ffff:10.0.0.1"), "10.0.0.1");
});

test("other sites cannot post", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  for (const origin of ["https://evil.example", "null", "http://127.0.0.1:1"]) assert.equal((await a.post("logout", {}, { origin })).code, "bad_origin");
  const bare = await fetch(s.base + "/api/logout", { method: "POST", headers: { cookie: a.cookie, "content-type": "application/json" }, body: "{}" });
  assert.equal(bare.status, 403);
  assert.ok((await a.get("me")).user, "still signed in");
  assert.equal((await a.raw("POST", "login", "{}", { "content-type": "text/plain" })).status, 415);
});

test("changing the password signs out other devices", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  const b = device(s.base);
  await a.join("a@example.com");
  await b.post("login", { email: "a@example.com", password: PW });
  assert.equal((await a.post("password", { current: "nope nope nope", next: "a brand new one" })).code, "wrong_password");
  assert.equal((await a.post("password", { current: PW, next: "a brand new one" })).status, 200);
  assert.ok((await a.get("me")).user);
  assert.equal((await b.get("me")).user, null);
  assert.equal((await b.post("login", { email: "a@example.com", password: PW })).status, 401);
  assert.equal((await b.post("login", { email: "a@example.com", password: "a brand new one" })).status, 200);
});

test("deleting an account removes everything", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  await a.join("a@example.com");
  await a.doc("chats", "c1", { at: 1, title: "x" });
  assert.equal((await a.post("delete-account", { password: "nope nope nope" })).code, "wrong_password");
  assert.equal((await a.post("delete-account", { password: PW })).status, 200);
  for (const tb of ["users", "sessions", "docs", "usage"]) assert.equal(s.db.q(`SELECT count(*) n FROM ${tb}`).get().n, 0, tb);
  assert.equal((await a.post("login", { email: "a@example.com", password: PW })).status, 401);
});

test("bodies are limited and must be JSON", async (t) => {
  const s = await start(t);
  const a = device(s.base);
  assert.equal((await a.raw("POST", "login", "x".repeat(9000))).status, 413);
  assert.equal((await a.raw("POST", "login", "{nope")).status, 400);
  assert.equal((await a.raw("POST", "login", "[]")).status, 400);
  assert.equal((await a.raw("GET", "login")).status, 404);
  assert.equal((await a.raw("POST", "constructor", "{}")).status, 404);
  assert.equal((await a.raw("DELETE", "me")).status, 405);
});

test("a stranger's domain pointed at this machine cannot post", async (t) => {
  const post = (port, host, extra = {}) => new Promise((ok, no) => {
    const r = http.request({ port, host: "127.0.0.1", path: "/api/logout", method: "POST", headers: { host, origin: "http://" + host, "content-type": "application/json", ...extra } }, (x) => (x.resume(), ok(x.statusCode)));
    r.on("error", no).end("{}");
  });
  t.mock.method(console, "warn", () => {});
  const s = await start(t);
  assert.equal(await post(s.port, "evil.example"), 403);
  for (const h of ["localhost:" + s.port, "127.0.0.1", "192.168.1.20:8080", "my-mac.local:8080", "[::1]:8080"]) assert.equal(await post(s.port, h), 200, h);
  const p = await start(t, { env: { PUBLIC_ORIGIN: "https://pokey.example/" } });
  assert.equal(await post(p.port, "pokey.example", { origin: "https://pokey.example" }), 200);
  assert.equal(await post(p.port, "evil.example"), 403);
  const q = await start(t, { env: { TRUST_PROXY: "1" } });
  assert.equal(await post(q.port, "inner", { origin: "https://pokey.example", "x-forwarded-host": "pokey.example" }), 200);
  assert.equal(await post(q.port, "inner", { origin: "https://evil.example", "x-forwarded-host": "pokey.example" }), 403);
});

test("a stranger's wrong tries do not lock the owner out", async (t) => {
  const s = await start(t, { env: { TRUST_PROXY: "1" }, change: (c) => Object.assign(c.limits, { loginPerAccount: [2, 60e3], loginPerEmail: [6, 60e3] }) });
  const from = (ip) => device(s.base, { "x-forwarded-for": ip });
  const owner = from("1.1.1.1");
  await owner.join("a@example.com");
  const bad = async (ip) => (await from(ip).post("login", { email: "a@example.com", password: "wrong wrong wrong" })).status;
  assert.deepEqual([await bad("2.2.2.2"), await bad("2.2.2.2"), await bad("2.2.2.2")], [401, 401, 429]);
  assert.equal((await from("1.1.1.1").post("login", { email: "a@example.com", password: PW })).status, 200);
  assert.deepEqual([await bad("3.3.3.3"), await bad("3.3.3.3"), await bad("4.4.4.4"), await bad("5.5.5.5")], [401, 401, 401, 429]);
  assert.equal((await owner.post("password", { current: PW, next: "a brand new one" })).status, 200, "someone signed in is not affected");
});
