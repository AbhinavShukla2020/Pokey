// "Which is the better call?": the pairs against the measured tables, the mix, and what a question says (bot/eval/WHICH-HAND.md).
//   node --test trainer/test/core/which-hand.test.mjs
import "./own-chart.mjs";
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
const opens = new Map(table("opens-marks.tsv").flatMap((r) => Object.entries({ utg: "8, 7: LJ; 6: UTG", hj: "HJ", co: "CO", btn: "BTN" }).filter(([, n]) => n === r.seat).map(([s]) => [`${s} ${r.hand}`, r])));
test("the lists for one drill: sure orders of the right spots, and as many easier pairs as hard ones", () => {
  const FITS = { open: /^(utg|hj|co|btn)$/, three: /b3$|n3$/, big3: /-3$/ };
  assert.deepEqual(Object.keys(file.parts).sort(), Object.keys(FITS).sort());
  for (const [part, l] of Object.entries(file.parts)) {
    assert.ok(l.filter((p) => p.kind === "hard").length >= 20 && l.filter((p) => p.kind === "hard").length * 2 === l.length, part);
    for (const p of l) for (const s of p.s) {
      assert.match(s[0], FITS[part]);
      const [w, x] = [p.h[s[1]], p.h[1 - s[1]]].map((h) => (part === "open" ? opens : known).get(`${s[0]} ${h}`));
      assert.ok(w.mark !== "fold" && x.mark !== "fold", `${p.h} ${s[0]}`);
      const [d, e] = part === "open" ? [w.value_bb - x.value_bb, 1.4 * (+w.error_bb + +x.error_bb)] : [w.call_value_bb - x.call_value_bb, 0.199];
      assert.ok(d > e && d > 0.099 && Math.abs(d - s[2]) < 0.012, `${p.h} ${s[0]} ${d} ${e}`);
    }
  }
});
test("a drill's list is asked once through, and then there is none left", async () => {
  for (const [part, l] of Object.entries(file.parts)) {
    const seen = new Set();
    for (let q; (q = await W.whichQuestion({ avoid: [...seen], part })); ) {
      assert.ok(!seen.has(q.sig) && q.hands[q.right] && q.note && q.after.length, q.sig);
      assert.equal(q.ask, part === "open" ? "Which is the better open?" : "Which is the better call?");
      seen.add(q.sig);
    }
    // None about a call of a 3-bet (BLIND_THREES in trust.js), none with a hand that is left out (apart.js); what is left is still enough to ask.
    if (part === "three") assert.equal(seen.size, 0);
    else assert.ok(seen.size >= 0.5 * l.length && seen.size <= l.length, `${part}: ${seen.size} of ${l.length}`);
  }
});
test("a hand is in at most six pairs of a kind, and looks give nothing away", () => {
  for (const pairs of [file.pairs, ...Object.values(file.parts)]) {
  for (const kind of ["hard", "easy"]) {
    const n = {};
    for (const h of pairs.filter((p) => p.kind === kind).flatMap((p) => p.h)) n[h] = (n[h] || 0) + 1;
    assert.ok(Math.max(...Object.values(n)) <= 6);
  }
  const rank = (c) => "23456789TJQKA".indexOf(c);
  const [hi, lo, st, pair] = [(h) => rank(h[0]), (h) => rank(h[1]), (h) => h[2] === "s" || h.length === 2, (h) => h.length === 2];
  const high = (h) => hi(h) * 13 + lo(h);
  const players = { high, sum: (h) => hi(h) + lo(h), pair: (h) => pair(h) * 1e3 + high(h), ace: (h) => (pair(h) || hi(h) === 12) * 2e3 + (h[2] === "s") * 1e3 + high(h), suited: (h) => st(h) * 1e3 + high(h), pretty: (h) => (2 * pair(h) + (h[2] === "s") + (hi(h) - lo(h) === 1) + (lo(h) >= 8)) * 1e3 + high(h) };
  for (const [name, f] of Object.entries(players)) {
    let [right, wrong] = [0, 0];
    for (const p of pairs) {
      // A pair whose answer turns with the spot is dealt either way equally often.
      const sides = p.kind === "turned" ? [0, 1] : [p.s[0][1]];
      for (const s of sides) { const x = f(p.h[s]) - f(p.h[1 - s]); right += (x > 0) / sides.length; wrong += (x < 0) / sides.length; }
    }
    const share = right / (right + wrong);
    assert.ok(share >= 0.4 && share <= 0.6, `${name} ${share}`);
  }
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
