// Challenge a friend, and above all who may read what of it.
import test from "node:test";
import assert from "node:assert/strict";
import { start, device } from "./help.js";
import { WAITING } from "../src/challenges.js";
import { NOTICE } from "../src/people.js";

const code = (n = 0) => "pokey1." + String(n).padStart(4, "0") + "A".repeat(200);
const MINE = "fffffccccc";
const YOURS = "xxxxxrrrr-";
/** Three people on a server where everybody has read the notice. */
async function three(t, opt = {}) {
  const s = await start(t, { ...opt, env: { REQUIRE_ACCOUNT: "1", ...opt.env } });
  const [ana, ben, eve] = [device(s.base), device(s.base), device(s.base)];
  for (const [d, name] of [[ana, "ana"], [ben, "ben"], [eve, "eve"]]) d.id = (await d.join(`${name}@example.com`)).user.id;
  const one = async (d, i = 0) => (await d.get("challenges")).list[i];
  const act = (d, body, extra) => d.post("challenge", body, extra);
  return { s, ana, ben, eve, one, act };
}

test("a friend's answers can be read once one's own are in, and not before", async (t) => {
  const { ana, ben, one, act } = await three(t);
  const r = await act(ana, { do: "new", to: ben.id, code: code() });
  assert.equal(r.status, 200, JSON.stringify(r));
  const { id } = r.list[0];
  assert.deepEqual(r.list[0], { id, sent: true, friend: { id: ben.id, name: "ben" }, state: "asked", created: r.list[0].created, code: code(), mine: null, done: false, theirs: null });
  assert.equal((await act(ana, { do: "answer", id, picks: MINE })).status, 200);
  const waiting = await one(ben);
  assert.deepEqual([waiting.code, waiting.theirs, waiting.done, waiting.sent, waiting.friend.name], [undefined, null, true, false, "ana"]);
  assert.ok(!JSON.stringify(await ben.get("challenges")).includes(MINE));
  assert.equal((await act(ben, { do: "answer", id, picks: YOURS })).code, "not_on");
  const on = (await act(ben, { do: "accept", id })).list[0];
  assert.deepEqual([on.code, on.theirs, on.done], [code(), null, true]);
  assert.equal((await one(ana)).theirs, null);
  assert.deepEqual([(await act(ben, { do: "answer", id, picks: YOURS })).list[0].theirs, (await one(ana)).theirs, (await one(ana)).mine], [MINE, YOURS, MINE]);
  // Whoever has seen the other's cannot change their own.
  for (const d of [ana, ben]) assert.equal((await act(d, { do: "answer", id, picks: "ffffffffff" })).status, 409);
  assert.equal((await one(ana)).theirs, YOURS);
});

test("nobody else finds a challenge or can touch it, and the wrong side cannot answer for the other", async (t) => {
  const { s, ana, ben, eve, one, act } = await three(t);
  const { id } = (await act(ana, { do: "new", to: ben.id, code: code() })).list[0];
  assert.deepEqual((await eve.get("challenges")).list, []);
  for (const what of ["accept", "decline", "remove", "answer"]) assert.equal((await act(eve, { do: what, id, picks: MINE })).status, 404, what);
  for (const what of ["accept", "decline"]) assert.equal((await act(ana, { do: what, id })).status, 403, what);
  const out = device(s.base);
  assert.equal((await out.get("challenges")).status, 401);
  assert.equal((await act(out, { do: "remove", id })).status, 401);
  assert.equal((await one(ana)).state, "asked");
  const declined = (await act(ben, { do: "decline", id })).list[0];
  assert.deepEqual([declined.state, declined.code], ["no", undefined]);
  assert.equal((await act(ben, { do: "accept", id })).status, 409);
  assert.equal((await act(ana, { do: "answer", id, picks: MINE })).status, 409);
  assert.deepEqual((await act(ben, { do: "remove", id })).list, []);
  await act(ana, { do: "new", to: ben.id, code: code(1) });
  s.db.q("UPDATE challenges SET created = created - 181 * 86400000").run();
  assert.deepEqual((await ana.get("challenges")).list, []);
});

test("others are shown by name only, and only those who agreed to that and are not switched off", async (t) => {
  const { s, ana, ben, eve, act } = await three(t);
  const seen = await ana.get("challenges");
  assert.deepEqual(seen.people, [{ id: ben.id, name: "ben" }, { id: eve.id, name: "eve" }]);
  assert.ok(!JSON.stringify(seen).includes("@"));
  s.db.q("UPDATE users SET notice = 1 WHERE id = ?").run(ben.id); // agreed to the notice from before challenges
  s.db.q("UPDATE users SET off = 1 WHERE id = ?").run(eve.id);
  assert.deepEqual((await ana.get("challenges")).people, []);
  for (const to of [ben.id, eve.id, ana.id, "nobody", undefined, { a: 1 }]) assert.equal((await act(ana, { do: "new", to, code: code() })).status, 404);
  assert.equal((await ben.get("challenges")).code, "notice");
  assert.equal((await ben.get("me")).user.wait, "notice");
  assert.equal((await eve.get("challenges")).code, "switched_off");
  assert.equal((await ben.post("accept", { accept: true })).user.wait, undefined);
  assert.equal(s.db.q("SELECT notice FROM users WHERE id = ?").get(ben.id).notice, NOTICE);
  assert.deepEqual((await ana.get("challenges")).people, [{ id: ben.id, name: "ben" }]);
});

test("without the notice there are no challenges", async (t) => {
  const { ana, ben, act } = await three(t, { env: { REQUIRE_ACCOUNT: "0" } });
  const r = await ana.get("challenges");
  assert.deepEqual([r.on, r.people], [false, []]);
  assert.equal((await act(ana, { do: "new", to: ben.id, code: code() })).status, 404);
});

test("what is sent is held to its letters, its length and its number", async (t) => {
  const { ana, ben, act } = await three(t);
  const id = (await act(ana, { do: "new", to: ben.id, code: code() })).list[0].id;
  // pokey2 has the sender's answers in it, which must not go out before the friend is done.
  for (const c of [undefined, 7, "", "pokey1.AA", "pokey2." + "A".repeat(200), code() + "<", code() + "A".repeat(1200), [code()]]) assert.equal((await act(ana, { do: "new", to: ben.id, code: c })).status, 400, String(c).slice(0, 20));
  for (const p of [undefined, 7, "", "fffff", MINE + "f", "fffffffff<", MINE + "\n", { length: 10 }, [MINE]]) assert.equal((await act(ana, { do: "answer", id, picks: p })).status, 400, String(p));
  for (const b of [{}, { do: "toString" }, { do: "__proto__", id }, { do: ["new"], to: ben.id }]) assert.ok([400, 404].includes((await act(ana, b)).status), JSON.stringify(b));
  for (const x of [undefined, 1, {}, "%", "' OR 1=1"]) assert.equal((await act(ana, { do: "remove", id: x })).status, 404);
  assert.equal((await act(ana, { do: "new", to: ben.id, code: code() })).code, "same");
  assert.equal((await act(ben, { do: "new", to: ana.id, code: code() })).code, "same");
  for (let i = 1; i < WAITING; i++) assert.equal((await act(ana, { do: "new", to: ben.id, code: code(i) })).status, 200);
  assert.equal((await act(ana, { do: "new", to: ben.id, code: code(9) })).code, "waiting");
  assert.equal((await act(ana, { do: "remove", id }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await act(ana, { do: "remove", id }, { "x-pokey-user": ben.id })).code, "other_account");
  assert.equal((await ana.raw("GET", "challenges", undefined, { "x-pokey-user": ben.id })).status, 409);
  assert.equal((await act(ana, { do: "new", to: ben.id, code: "A".repeat(9000) })).status, 413);
});

test("a day's number of new challenges is limited", async (t) => {
  const s = await start(t, { env: { REQUIRE_ACCOUNT: "1" }, change: (c) => (c.limits.newChallengePerUser = [2, 60e3]) });
  const [ana, ben] = [device(s.base), device(s.base)];
  await ana.join("ana@example.com");
  const to = (await ben.join("ben@example.com")).user.id;
  const got = [];
  for (let i = 0; i < 3; i++) got.push((await ana.post("challenge", { do: "new", to, code: code(i) })).status);
  assert.deepEqual(got, [200, 200, 429]);
});

test("the copy of one's data has the challenges as one may see them, and an account that goes takes them along", async (t) => {
  const { s, ana, ben, one, act } = await three(t);
  const { id } = (await act(ana, { do: "new", to: ben.id, code: code() })).list[0];
  await act(ana, { do: "answer", id, picks: MINE });
  await act(ben, { do: "accept", id });
  const before = await ben.get("export");
  assert.deepEqual([before.challenges.length, before.challenges[0].theirs, before.challenges[0].friend.name], [1, null, "ana"]);
  assert.ok(!JSON.stringify(before).includes(MINE));
  assert.ok(Array.isArray(before.docs));
  await act(ben, { do: "answer", id, picks: YOURS });
  assert.deepEqual([(await ben.get("export")).challenges[0].theirs, (await ana.get("export")).challenges[0].mine], [MINE, MINE]);
  assert.equal((await one(ana)).theirs, YOURS);
  assert.equal((await ben.post("delete-account", { password: "correct horse battery" })).status, 200);
  assert.deepEqual((await ana.get("challenges")).list, []);
  for (const table of ["challenges", "challenge_answers"]) assert.equal(s.db.q(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table);
});
