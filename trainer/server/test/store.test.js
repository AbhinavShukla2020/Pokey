// The app's own side of sync, against the real server.
import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./help.js";
import { browser } from "./client.js";

const PW = "correct horse battery";
const MIN = 60e3;

/** Two devices signed in to one account. */
async function pair(t, one = {}, two = {}) {
  const s = await start(t);
  const a = browser(s.base, one);
  const b = browser(s.base, two);
  await a.open();
  await b.open();
  await a.store.signIn("signup", { email: "a@example.com", password: PW });
  await b.store.signIn("login", { email: "a@example.com", password: PW });
  await a.sync();
  await b.sync();
  return { s, a, b };
}

test("a card made again after a device with a fast clock deleted it is kept", async (t) => {
  const { s, a, b } = await pair(t, { clock: 10 * MIN });
  b.store.put("cards", "k", { box: 0 });
  await b.sync();
  await a.sync();
  a.store.remove("cards", "k");
  await a.sync();
  await b.sync();
  assert.equal(b.store.get("cards", "k"), undefined);
  b.store.put("cards", "k", { box: 1 });
  await b.sync();
  assert.equal(b.store.status.pending, 0);
  assert.match(s.db.q("SELECT body FROM docs WHERE id = 'k'").get().body, /"box":1/);
  await b.open();
  await b.sync();
  assert.equal(b.store.get("cards", "k")?.box, 1);
  await a.sync();
  assert.equal(a.store.get("cards", "k")?.box, 1);
});

test("a card made again after the clock was set back is kept", async (t) => {
  const { a } = await pair(t, { clock: 10 * MIN });
  a.store.put("cards", "k", { box: 0 });
  a.store.remove("cards", "k");
  await a.sync();
  a.clock = 0;
  a.store.put("cards", "k", { box: 1 });
  await a.sync();
  await a.open();
  await a.sync();
  assert.equal(a.store.get("cards", "k")?.box, 1);
});

test("lessons finished on two devices between syncs both count", async (t) => {
  const { a, b } = await pair(t);
  a.store.put("meta", "lessons", { done: { x: 1 } });
  await a.store.flush();
  await new Promise((r) => setTimeout(r, 5));
  b.store.put("meta", "lessons", { done: { y: 2 } }); // has not heard of x yet
  await b.store.flush();
  for (let i = 0; i < 2; i++) for (const d of [a, b]) await d.sync();
  for (const d of [a, b]) assert.deepEqual(d.store.get("meta", "lessons").done, { x: 1, y: 2 });
});

test("lessons: a write the account refuses as older still counts", async (t) => {
  const { a, b } = await pair(t, { clock: 10 * MIN });
  a.store.put("meta", "lessons", { done: { x: 1 } });
  await a.store.flush();
  b.store.put("meta", "lessons", { done: { y: 2 } });
  await b.store.flush();
  for (let i = 0; i < 2; i++) for (const d of [b, a]) await d.sync();
  for (const d of [a, b]) assert.deepEqual(d.store.get("meta", "lessons").done, { x: 1, y: 2 });
});

test("a deletion made offline with full storage is not undone", async (t) => {
  const { a } = await pair(t);
  a.store.put("chats", "c", { title: "delete me" });
  await a.sync();
  a.online = false;
  a.ls.fill(0);
  a.store.remove("chats", "c");
  await a.open();
  a.online = true;
  await a.sync();
  assert.equal(a.store.get("chats", "c"), undefined);
});

test("a deletion of something only the account holds, with full storage", async (t) => {
  const { a } = await pair(t);
  for (const id of ["c", "d"]) a.store.put("chats", id, { title: "x".repeat(300) });
  await a.sync();
  a.ls.removeItem(Object.keys(a.ls).find((k) => k.endsWith(":chats:c"))); // made room for something newer
  a.online = false;
  a.ls.fill(0);
  a.store.remove("chats", "c");
  await a.open();
  a.online = true;
  await a.sync();
  assert.equal(a.store.get("chats", "c"), undefined);
  assert.ok(a.store.get("chats", "d"));
});

test("a tab left open on one account cannot delete or change another", async (t) => {
  const s = await start(t);
  const a = browser(s.base);
  await a.open();
  await a.store.signIn("signup", { email: "ana@example.com", password: PW });
  const other = browser(s.base);
  await other.open();
  await other.store.signIn("signup", { email: "ben@example.com", password: PW });
  a.cookie = other.cookie; // Ben signed in from another tab
  await assert.rejects(a.store.deleteAccount(PW));
  assert.equal(s.db.q("SELECT count(*) n FROM users").get().n, 2);
});

test("history is not dropped without a word when the account is gone", async (t) => {
  const { s, a } = await pair(t);
  a.store.put("sessions", "s1", { hands: [1] });
  await a.sync();
  s.db.q("DELETE FROM users").run();
  await a.sync().catch(() => {});
  await a.until((x) => x.status.state === "signed-out");
  const r = await a.store.signOut();
  assert.equal(r.ok, false);
  assert.ok(a.store.get("sessions", "s1"));
});
