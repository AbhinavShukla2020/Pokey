// Run: node --test trainer/test/study/boards.test.mjs   Kinds of board over all pots of one part: which pots count, "too few", and the averages counted a second way.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FLOPS, LEAST, POTS, groupsOf, kindsIn } from "../../web/js/boards.js";
const { load, stop } = await import("../tutor/app.mjs");
after(stop);

const row = (match, board, f, o = {}) => ({ x: { match, who: match, id: match + board }, p: 1, pot: "3-bet pot", by: "BTN", to: "CO", w: 1, f, folds: 0.4, cards: board, ...o });
const K = [[44, 20, 5]], A = [[48, 21, 6]]; // a king-high flop and an ace-high one
const pot = (m, kings, aces, f, o) => [...Array(kings)].map(() => row(m, K[0], f, o)).concat([...Array(aces)].map(() => row(m, A[0], f / 2, o)));

test("a pot needs enough flops, a line enough of the kind, a figure enough pots", () => {
  const rows = [...pot("a", 15, 5, 0.8), ...pot("b", 15, 5, 0.6), ...pot("c", 14, 6, 0.4), ...pot("d", 6, 6, 1), ...pot("a5", 20, 0, 1, { w: 0 })];
  const [g] = groupsOf(rows);
  assert.deepEqual([g.pots.length, g.thin.map((q) => q.x.match)], [3, ["d"]]);
  const [king, ace] = ["king", "ace"].map((k) => kindsIn(g).flatMap((t) => t.kinds).find((y) => y.key === k));
  assert.ok(Math.abs(king.f - 0.6) < 1e-9 && king.lo === 0.4 && Math.abs(king.hi - 0.8) < 1e-9 && king.of === 3);
  assert.deepEqual([ace.f, ace.folds, ace.of, ace.pots.filter((q) => q.few).length], [null, null, 1, 2]);
  assert.equal(groupsOf(rows.filter((r) => r.x.match !== "c")).length, 0);
});

test("the stored flops: every figure rests on what it says it rests on", async () => {
  const D = await load("drills.js"), F = await load("flop-find.js"), Kinds = await load("flop-kinds.js");
  await D.flopsIn;
  const rows = F.rowsOf(D.flops()), groups = groupsOf(rows);
  assert.deepEqual(groups.map((g) => g.id), ["31", "30", "r1", "r0"]);
  const lines = groups.map((g) => {
    assert.ok(g.pots.length >= POTS && g.pots.every((q) => q.rows.length >= FLOPS) && g.thin.every((q) => q.rows.length < FLOPS));
    const all = kindsIn(g).flatMap((t) => t.kinds);
    for (const k of all) {
      const fits = Kinds.FACETS.flatMap(([, l]) => l).find(([key]) => key === k.key)?.[2] || (() => true);
      const own = g.pots.map((q) => rows.filter((r) => r.x.match === q.x.match && r.w > 0 && fits(r.cards))).filter((l) => l.length >= LEAST);
      assert.equal(own.length, k.of);
      if (own.length < POTS) assert.equal(k.f, null);
      else {
        const f = own.map((l) => l.reduce((a, r) => a + r.w * r.f, 0) / l.reduce((a, r) => a + r.w, 0));
        assert.ok(Math.abs(f.reduce((a, x) => a + x, 0) / f.length - k.f) < 1e-9 && k.lo <= k.f && k.f <= k.hi);
      }
    }
    // No sentence about a kind the table has too few flops for.
    const said = F.patterns(g.pots.flatMap((q) => q.rows), { least: LEAST });
    assert.ok(said.length && said.every((s) => { const k = all.find((y) => y.key === s.id); return k.f !== null && new RegExp(`in (all|\\d of) ${k.of} pots`).test(s.text); }), g.title);
    return `${g.title}: ${g.pots.map((q) => `${q.x.who} ${q.rows.length}`).join(", ")}; too few: ${g.thin.length}\n   ${all.map((k) => `${k.name} ${k.f === null ? "-" : `${Math.round(k.f * 100)} (${Math.round(k.lo * 100)}-${Math.round(k.hi * 100)}), folds ${k.folds === null ? "-" : Math.round(k.folds * 100)}, ${k.of}`}`).join(" | ")}\n   ${said.map((s) => `${s.head}. ${s.text} ${s.figures}`).join("\n   ")}`;
  });
  console.log(lines.join("\n"));
  assert.ok(!/loads|app\.js/.test((await readFile(new URL("../../web/js/boards.js", import.meta.url), "utf8")).match(/^import.*$/gm).join()));
});
