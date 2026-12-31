// "Which is the better call?": the pairs against the measured tables, the mix, and what a question says (bot/eval/WHICH-HAND.md).
//   node --test trainer/test/core/which-hand.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const { load, stop } = await import("../tutor/app.mjs");
const [W, C, R, L] = await Promise.all(["which-hand.js", "cards.js", "range-questions.js", "leaks.js"].map(load));
after(stop);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/which-hand.json", import.meta.url)));
const table = (f) => {
  const [head, ...rows] = fs.readFileSync(new URL(`../../../bot/eval/${f}`, import.meta.url), "utf8").split("\n").filter((l) => l && l[0] !== "#").map((l) => l.split("\t"));
  return rows.map((r) => Object.fromEntries(head.map((n, i) => [n, r[i]])));
};
const known = new Map([...table("bb-sizes-marks.tsv").map((r) => [`${r.opener.toLowerCase()}-${r.size} ${r.hand}`, r]), ...table("vs-threebet-marks.tsv").map((r) => [`${r.pot} ${r.hand}`, r])]);
const each = file.pairs.flatMap((p) => p.s.map((s) => ({ p, s, w: known.get(`${s[0]} ${p.h[s[1]]}`), l: known.get(`${s[0]} ${p.h[1 - s[1]]}`) })));

test("every order is that of the measured values, by at least 0.2 bb, and nothing rests on 2.5 bb", () => {
  for (const { p, s, w, l } of each) {
    assert.ok(w && l, `${p.h} ${s[0]}`);
    const d = w.call_value_bb - l.call_value_bb;
    assert.ok(d >= 0.199 && Math.abs(d - s[2]) < 0.012, `${p.h} ${s[0]} ${d} ${s[2]}`);
    assert.notEqual(w.mark, "fold");
    if (p.kind !== "turned") assert.notEqual(l.mark, "fold");
  }
});
test("a hand is in at most six pairs of a kind, and looks give nothing away", () => {
  for (const kind of ["hard", "easy"]) {
    const n = {};
    for (const h of file.pairs.filter((p) => p.kind === kind).flatMap((p) => p.h)) n[h] = (n[h] || 0) + 1;
    assert.ok(Math.max(...Object.values(n)) <= 6);
  }
  const rank = (c) => "23456789TJQKA".indexOf(c);
  const [hi, lo, st, pair] = [(h) => rank(h[0]), (h) => rank(h[1]), (h) => h[2] === "s" || h.length === 2, (h) => h.length === 2];
  const high = (h) => hi(h) * 13 + lo(h);
  const players = { high, sum: (h) => hi(h) + lo(h), pair: (h) => pair(h) * 1e3 + high(h), ace: (h) => (pair(h) || hi(h) === 12) * 2e3 + (h[2] === "s") * 1e3 + high(h), suited: (h) => st(h) * 1e3 + high(h), pretty: (h) => (2 * pair(h) + (h[2] === "s") + (hi(h) - lo(h) === 1) + (lo(h) >= 8)) * 1e3 + high(h) };
  for (const [name, f] of Object.entries(players)) {
    let [right, wrong] = [0, 0];
    for (const p of file.pairs) {
      // A pair whose answer turns with the spot is dealt either way equally often.
      const sides = p.kind === "turned" ? [0, 1] : [p.s[0][1]];
      for (const s of sides) { const x = f(p.h[s]) - f(p.h[1 - s]); right += (x > 0) / sides.length; wrong += (x < 0) / sides.length; }
    }
    const share = right / (right + wrong);
    assert.ok(share >= 0.4 && share <= 0.6, `${name} ${share}`);
  }
});
test("a question: two hands without a shared card, the right one marked, and a cause only where the file has one", async () => {
  const seen = new Set();
  for (let i = 0; i < 150; i++) {
    const q = await W.whichQuestion({ avoid: [...seen] });
    assert.ok(!seen.has(q.sig)); // none twice while there are others
    seen.add(q.sig);
    const names = q.options.map((o) => C.className(C.classOf(...o.cards)));
    assert.deepEqual(names, q.hands);
    assert.equal(new Set(q.options.flatMap((o) => o.cards)).size, 4);
    const p = file.pairs.find((x) => `which:${x.h.join("-")}` === q.sig);
    const spot = p.s.find((s) => { const x = W.spotOf(s[0]); return String(x.line) === String(q.d.line) && p.h[s[1]] === names[q.right]; });
    assert.ok(spot, q.sig);
    assert.equal(q.d.seats[q.d.hero.seat].name, W.spotOf(spot[0]).me);
    assert.equal(q.after.some((t) => /domination/.test(t)), spot[3] === "dominated");
    assert.equal(q.after.some((t) => /shared suit/.test(t)), spot[3] === "suited");
    assert.ok(q.after[0].startsWith(names[q.right]));
    // Stored apart from hands, so nothing of it is in the statistics.
    const r = R.record(q, q.right, 1000);
    assert.equal(r.y, "which");
    assert.equal(r.ok, 1);
    assert.equal(L.flatten([{ hands: [], asks: [r] }]).length, 0);
  }
});
