// Stored rivers with three or more players keep only the marks that two longer solves repeat (bot/eval/RIVER-STEADY.md), and old answers and cards follow today's file.
//   node --test trainer/test/multiway/steady.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import { load, stop } from "../tutor/app.mjs";

const [L, M, MW, C, G, K, X, D] = await Promise.all(["multiway-lib", "model", "multiway", "cards", "guessed-answers", "tutor-spotcard", "mix", "drills"].map((f) => load(`${f}.js`)));
after(stop);
await MW.pots;
const ix = (await L.multiIndex()).filter((e) => e.live > 2);
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex").slice(0, 16);
/** What the files say of the marks: raise RIVERS in model.js and write the new value here when they change, so that stored answers are looked up again. */
const OF = { rivers: 1, marks: "9b1f479f8a5b1aff" };

test("every stored river was held against longer solves with the very numbers it has", () => {
  const all = [];
  for (const e of ix) {
    const raw = fs.readFileSync(new URL(`../../web/data/multi/${e.id}.bin`, import.meta.url));
    const buf = raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw;
    const n = buf.readUInt32LE(0);
    for (const s of JSON.parse(buf.subarray(4, 4 + n)).streets.filter((x) => x.board.length === 10)) {
      assert.equal(s.steady, sha(buf.subarray(4 + n)), `${e.id} ${s.board}: stored anew. Solve it longer and run bot/eval/river-steady/keep.mjs (bot/eval/RIVER-STEADY.md)`);
      all.push(e.id, s.steady, s.nodes.map((x) => [x.s, x.wide || 0]));
    }
  }
  assert.ok(all.length >= 15);
  assert.deepEqual({ rivers: M.RIVERS, marks: sha(JSON.stringify(all)) }, OF, "other marks than before: raise RIVERS in model.js, then write both down here");
});

/** A hand of a stored river with a play whose grade is gone, as an answer from before that: {a, i, d, ok: a play that still has a grade, or -1}. */
async function* old() {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const x of s.nodes) {
      if (!x.wide) continue;
      const v = pot.node(s.k, x.s);
      const [c, h] = [...v.hands].find(([, y]) => y.wide) || [];
      if (!h) continue;
      const d = MW.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-late" });
      const { rv, ...a } = M.attempt(d, h.wide[0]);
      assert.equal(rv, M.RIVERS);
      yield { a: { ...a, g: "blunder", l: 3 }, i: h.wide[0], d, ok: d.acts.findIndex((_, i) => M.counts(M.grade(d, i))) };
    }
  }
}

test("an old answer counts only if today's file still grades it, and a new one at once", async () => {
  const Leaks = await load("leaks.js");
  let [gone, kept] = [0, 0];
  for await (const { a, i, d, ok } of old()) {
    const n = (y) => Leaks.flatten([{ start: 1, hands: [y] }]).length;
    const right = ok >= 0 && { ...a, a: ok, g: M.grade(d, ok).grade, l: 1 };
    assert.equal(n(a), 0, "not looked up yet");
    if (right) assert.equal(n(right), 0);
    await G.riversToday([a]);
    assert.ok(G.noLonger(a) && n(a) === 0, `${a.k} ${i}`);
    gone++;
    if (right) assert.ok(!G.noLonger(right) && n(right) === 1, `${a.k} ${ok}`), kept++, assert.equal(n(M.attempt(d, ok)), 1);
  }
  assert.ok(gone > 60 && kept > 10, `${gone} ${kept}`);
  // Neither a pot of two players nor a river solved on the device is touched, and no file means no grade.
  assert.ok(!G.lostRiver({ s: 3, k: "mw|btn-bb-Kd8c5h|2", c: [1, 2], a: 0, acts: ["x"] }) && !G.lostRiver({ s: 3, k: "mw|btn-sb-bb-Kd8c5h|0.0.0~2s", c: [1, 2], a: 0, acts: ["x"] }));
  const warn = console.warn;
  console.warn = () => {};
  const none = { s: 3, k: "mw|btn-sb-bb-2c2d2h|2", c: [1, 2], a: 0, acts: ["x"], g: "best" };
  await G.riversToday([none, null, {}]);
  assert.ok(G.noLonger(none));
  console.warn = warn;
});

test("an old card says nothing against a play that has no grade today, and a card kept now stays as it is", async () => {
  let n = 0;
  for await (const { a, i, d, ok } of old()) {
    if (n++ > 40) break;
    const now = JSON.parse(JSON.stringify(K.pack(d)));
    assert.equal(now.rv, M.RIVERS);
    const { rv, un, ...rest } = now;
    const left = (un || []).filter((j) => !d.again.includes(j)); // as it was packed before the marks went
    const q = { ...rest, ...(left.length && { un: left }) };
    for (const card of [q, JSON.parse(JSON.stringify(K.unpack(a)))]) {
      const was = JSON.stringify(card);
      await K.marksToday(card);
      assert.equal(K.gradeOf(card, i).grade, "unsure", a.k);
      assert.ok(K.lostMark(card));
      assert.doesNotMatch(K.spotSay(card, i), /mistake|blunder/i);
      assert.equal(JSON.stringify(card), was, "the card itself is not changed");
      if (ok >= 0 && card === q) assert.equal(K.gradeOf(card, ok).grade, K.gradeOf({ ...card, rv }, ok).grade, "what still has a grade is as it was");
    }
    assert.ok(!K.lostMark(now) && K.gradeOf(now, i).grade === "unsure");
  }
  assert.ok(n > 40);
});

test("Betting into a crowd has no Hard, says why, and deals as before", async () => {
  const d = D.drill("mw-bet");
  assert.ok(!X.canHard(d) && /no Hard here/.test(d.blurb));
  for (const id of ["mw-face", "mw-limp", "mw-late", "mw-flop"]) assert.ok(X.canHard(D.drill(id)), id);
  assert.ok(!(await d.make({ level: 2 })).picked);
});
