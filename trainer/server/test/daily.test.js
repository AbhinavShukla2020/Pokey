// The daily challenge: who may read whose answers, and that they stand.
import test from "node:test";
import assert from "node:assert/strict";
import { start, device } from "./help.js";
import { NOTICE } from "../src/people.js";

const at = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const [A, B] = ["fffffccccc", "xxxxxrrrr-"];
async function two(t) {
  const s = await start(t, { env: { REQUIRE_ACCOUNT: "1" } });
  const [ana, ben] = [device(s.base), device(s.base)];
  for (const [d, name] of [[ana, "ana"], [ben, "ben"]]) d.id = (await d.join(`${name}@example.com`)).user.id;
  const look = (d, day = at(0)) => d.get(`daily?day=${day}`);
  const send = (d, picks, day = at(0), ten = "0123456789ab") => d.post("daily", { day, ten, picks });
  return { s, ana, ben, look, send };
}

test("the others' answers can be read once one's own are in, and not before", async (t) => {
  const { ana, ben, look, send } = await two(t);
  const first = await send(ana, A);
  assert.deepEqual([first.status, first.mine, first.others], [200, A, []]);
  const before = await look(ben);
  assert.deepEqual([before.mine, before.done, before.others, before.open], [null, 1, null, true]);
  assert.ok(!JSON.stringify(before).includes(A) && !JSON.stringify(before).includes("ana"));
  assert.deepEqual((await send(ben, B)).others, [{ id: ana.id, name: "ana", picks: A }]);
  assert.deepEqual((await look(ana)).others, [{ id: ben.id, name: "ben", picks: B }]);
  assert.equal((await send(ben, A)).code, "answered");
  assert.equal((await look(ben)).mine, B);
  assert.equal((await look(ben, at(-1))).others, null, "another day is another day");
});
test("nobody without an account, no other day, nothing that is not an answer", async (t) => {
  const { s, ana, look, send } = await two(t);
  const out = device(s.base);
  assert.deepEqual([(await look(out)).status, (await send(out, A)).status], [401, 401]);
  for (const d of [at(-3), at(3)]) assert.equal((await send(ana, A, d)).code, "over");
  for (const d of ["", "2027-02-31", "2027-1-1", "x", "' OR 1=1"]) assert.equal((await look(ana, encodeURIComponent(d))).code, "bad_day", d);
  for (const p of [undefined, 7, "ffff", "fffffffffz", A + "f", [A]]) assert.equal((await send(ana, p)).code, "bad_picks");
  for (const x of [null, 7, "xyz", "0123456789AB"]) assert.equal((await send(ana, A, at(0), x)).code, "bad_picks");
  assert.equal(s.db.q("SELECT count(*) AS n FROM daily_answers").get().n, 0);
});
test("answers to other hands of the same day are not compared", async (t) => {
  const { ana, ben, look, send } = await two(t);
  await send(ana, A, at(0), "aaaaaaaaaaaa");
  assert.deepEqual((await send(ben, B)).others, []);
  assert.deepEqual((await look(ana)).others, []);
});
test("somebody who has not agreed to the notice or was switched off is not shown; export and deletion take the answers along", async (t) => {
  const { s, ana, ben, look, send } = await two(t);
  await send(ana, A);
  await send(ben, B);
  s.db.q("UPDATE users SET notice = ? WHERE id = ?").run(NOTICE - 1, ana.id);
  assert.deepEqual([(await look(ben)).others, (await look(ben)).done], [[], 0]);
  s.db.q("UPDATE users SET notice = ?, off = 1 WHERE id = ?").run(NOTICE, ana.id);
  assert.deepEqual((await look(ben)).others, []);
  s.db.q("UPDATE users SET off = 0 WHERE id = ?").run(ana.id);
  const own = await (await ben.raw("GET", "export")).text();
  assert.deepEqual(JSON.parse(own).daily.map((x) => [x.day, x.picks]), [[at(0), B]]);
  assert.ok(!own.includes(A));
  s.db.q("DELETE FROM users WHERE id = ?").run(ana.id);
  assert.deepEqual((await look(ben)).others, []);
  assert.equal(s.db.q("SELECT count(*) AS n FROM daily_answers").get().n, 1);
});
