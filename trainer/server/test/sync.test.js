import test from "node:test";
import assert from "node:assert/strict";
import { start, device } from "./help.js";

const both = async (t, opt) => {
  const s = await start(t, opt);
  const a = device(s.base);
  const b = device(s.base);
  const { user } = await a.join("a@example.com");
  await b.post("login", { email: "a@example.com", password: "correct horse battery" });
  return { s, a, b, user };
};

test("a write on one device reaches the other", async (t) => {
  const { a, b } = await both(t);
  await a.doc("sessions", "s1", { at: 5, start: 5, hands: [{ x: "é♠" }] });
  const r = await b.get("sync?since=0");
  assert.deepEqual(r.docs, [{ kind: "sessions", id: "s1", doc: { at: 5, start: 5, hands: [{ x: "é♠" }] } }]);
  assert.deepEqual((await b.get("sync?since=" + r.now)).docs, []);
});

test("accounts never see each other", async (t) => {
  const { s, a } = await both(t);
  await a.doc("chats", "c1", { at: 1, title: "private" });
  const c = device(s.base);
  const { user } = await c.join("c@example.com");
  assert.deepEqual((await c.get("sync?since=0")).docs, []);
  await c.doc("chats", "c1", { at: 9, title: "mine" });
  assert.equal((await a.get("sync?since=0")).docs[0].doc.title, "private");
  assert.equal((await a.post("doc", { kind: "chats", id: "c2", doc: { at: 1 } }, { "x-pokey-user": user.id })).code, "other_account");
  assert.equal((await (await a.raw("GET", "sync?since=0", undefined, { "x-pokey-user": user.id })).json()).code, "other_account");
  assert.equal((await device(s.base).get("sync?since=0")).status, 401);
  assert.equal((await device(s.base).doc("chats", "c1", { at: 99 })).status, 401);
});

test("the newest time wins, whatever order writes arrive in", async (t) => {
  const { a, b } = await both(t);
  assert.equal((await a.doc("meta", "settings", { at: 20, v: "new" })).kept, true);
  assert.equal((await b.doc("meta", "settings", { at: 10, v: "old" })).kept, false);
  assert.equal((await b.doc("meta", "settings", { at: 20, v: "tie" })).kept, false);
  assert.equal((await b.get("sync?since=0")).docs[0].doc.v, "new");
  assert.equal((await b.doc("meta", "settings", { at: 21, v: "newer" })).kept, true);
  assert.equal((await a.get("sync?since=0")).docs[0].doc.v, "newer");
});

test("a write with an old clock is still delivered", async (t) => {
  const { a, b } = await both(t);
  await a.doc("cards", "k1", { at: 1000 });
  const { now } = await b.get("sync?since=0");
  await a.doc("cards", "k2", { at: 3 });
  assert.deepEqual((await b.get("sync?since=" + now)).docs.map((d) => d.id), ["k2"]);
});

test("a document with something else than true under `gone` is not a deletion", async (t) => {
  const { a, b } = await both(t);
  const doc = { gone: { "l-short": 5 }, list: ["kept"], at: 7 };
  await a.doc("meta", "other", doc);
  // The tutor's memory of older devices gets the new name, so that devices like them do not delete it.
  await a.doc("meta", "tutor-memory", doc);
  assert.deepEqual((await b.get("sync?since=0")).docs.map((d) => d.doc), [doc, { list: ["kept"], at: 7, dropped: { "l-short": 5 } }]);
});

test("deletions travel and hold against older copies", async (t) => {
  const { a, b } = await both(t);
  await a.doc("cards", "k", { at: 1, big: "x".repeat(100) });
  const { now } = await b.get("sync?since=0");
  await a.doc("cards", "k", { gone: true, at: 2, junk: "dropped" });
  assert.deepEqual((await b.get("sync?since=" + now)).docs, [{ kind: "cards", id: "k", doc: { gone: true, at: 2 } }]);
  assert.equal((await b.doc("cards", "k", { at: 1 })).kept, false);
  assert.equal((await b.doc("cards", "k", { at: 3 })).kept, true);
});

test("nothing is missed while many writes land", async (t) => {
  const { a, b } = await both(t);
  const got = new Set();
  let since = 0;
  let writing = true;
  const work = Promise.all(Array.from({ length: 120 }, (_, i) => a.doc("sessions", "s" + i, { at: 1000 - i }))).then(() => (writing = false));
  const pull = async () => {
    const r = await b.get("sync?since=" + since);
    since = r.now;
    r.docs.forEach((d) => got.add(d.id));
  };
  while (writing) await pull();
  await work;
  await pull();
  assert.equal(got.size, 120);
});

test("long histories come in pages", async (t) => {
  const { a, b } = await both(t, { change: (c) => (c.syncPageBytes = 2000) });
  for (let i = 0; i < 10; i++) await a.doc("sessions", "s" + i, { at: 1, x: "y".repeat(900) });
  const ids = [];
  let r = { now: 0, more: true };
  let pages = 0;
  while (r.more) {
    r = await b.get("sync?since=" + r.now);
    ids.push(...r.docs.map((d) => d.id));
    pages++;
  }
  assert.equal(new Set(ids).size, 10);
  assert.equal(ids.length, 10);
  assert.ok(pages > 2);
});

test("bad documents are refused", async (t) => {
  const { a } = await both(t);
  const code = async (kind, id, doc) => (await a.doc(kind, id, doc)).code;
  assert.equal(await code("secrets", "x", { at: 1 }), "bad_kind");
  for (const id of ["", "a/b", "../x", "a b", "x".repeat(129), 7]) assert.equal(await code("meta", id, { at: 1 }), "bad_id");
  for (const doc of [null, [], "x", {}, { at: "1" }, { at: -1 }, { at: 1.5 }, { at: 1e300 }]) assert.equal(await code("meta", "x", doc), "bad_doc");
  assert.equal((await a.get("sync?since=-1")).status, 400);
  assert.equal((await a.get("sync?since=x")).status, 400);
});

test("size limits, and room can be made again", async (t) => {
  const { a, s, user } = await both(t, { change: (c) => Object.assign(c, { maxDocBytes: 1000, maxUserBytes: 2500 }) });
  const big = (at) => ({ at, x: "y".repeat(900) });
  assert.equal((await a.doc("meta", "huge", { at: 1, x: "y".repeat(1100) })).code, "doc_too_large");
  assert.equal((await a.doc("chats", "a", big(1))).kept, true);
  assert.equal((await a.doc("chats", "b", big(1))).kept, true);
  assert.equal((await a.doc("chats", "c", big(1))).code, "account_full");
  assert.equal((await a.doc("chats", "a", { gone: true, at: 2 })).kept, true);
  assert.equal((await a.doc("chats", "c", big(1))).kept, true);
  const real = s.db.q("SELECT sum(length(CAST(body AS BLOB))) b, count(*) n FROM docs WHERE user = ?").get(user.id);
  const kept = s.db.q("SELECT bytes b, ndocs n FROM users WHERE id = ?").get(user.id);
  assert.deepEqual({ ...kept }, { ...real });
});
