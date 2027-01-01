// A grade only where it is on a list. This walks through every kind of decision that the app can deal or show, asks grade() itself, and tells the kind from the table and the betting, not from the app's own sorting (trust.js).
// Three lists: PASSED has a test behind it. OPEN is graded today without one, by our own solution alone: it is here so that everybody can read it, and it may only get shorter. Everything else is never graded.
// A new kind, or one that gets its grades back, fails here until it is on a list with its reason.   node --test trainer/test/core/graded-kinds.test.mjs   (under a minute)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyAllSpots = true; // also what only those see who ask for every kind of spot
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [M, S, E, T, C, D, B, L, N, W] = await Promise.all(["model", "seats", "engine", "trust", "cards", "drills", "flop-pool", "multiway-lib", "bb-exact", "preflop-why"].map((f) => import(`../../web/js/${f}.js`)));
await Promise.all([D.flopsIn, D.listsIn, N.loadBB()]);
after(stopWorkers);

const PASSED = {
  "first in before the small blind": "close-opens.json, bot/eval: hand by hand",
  "big blind against one raise to 2, 2.5 or 3 bb": "bb-exact.json: hand by hand",
  "raise against a 3-bet, measured": "vs-threebet.json, bot/eval/VS-THREEBET.md and VS-THREEBET-SETS.md: hand by hand",
  "flop: btn-bb": "bot/eval/pot-trust.md, 582 flops",
  "flop: agreed": "agree.json, bot/eval/THREEBET-AGREE.md and FOURBET-AGREE.md: play by play",
};
const OPEN = {
  "one raise, not in the big blind": "4.6% turned with other trainings (bot/eval/PREFLOP-AGREE.md); not in the mixes",
  "big blind against a bigger raise": "6.6% turned (the same); not in the mixes",
  "first in at a table of three to five": "not measured at these tables",
  "big blind against one raise at a table of three to five": "not measured at these tables",
  "first in from a seat that six do not have": "not measured",
  "flop: other pots": "a raise called outside the big blind: 5 to 6% turned (bot/eval/pot-trust.md); blind against blind, limped and big opens, 3-bet pots without verdicts: not measured. Not in the mixes",
};
const seen = new Map(); // kind to [asked, graded]
const note = (kind, graded, where) => {
  const x = seen.get(kind) || seen.set(kind, [0, 0]).get(kind);
  x[0]++;
  if (!graded) return;
  x[1]++;
  assert.ok(kind in PASSED || kind in OPEN, `${kind} has a grade and is on no list: ${where}`);
};
const isGraded = (d) => d.acts.some((_, i) => [false, true].some((simple) => M.counts(M.grade(d, i, { simple }))));

/* ---------- before the flop ---------- */
const HANDS = ["AA", "AKs", "AQo", "JJ", "77", "KJo", "A5s", "T8s", "K7o", "72o"].map((h) => C.COMBOS.find((c) => C.className(C.classOf(...c)) === h));
function kindOf(line, n, stack) {
  if (stack !== 100) return "stacks far from 100 bb";
  if (n === 2) return "table of two";
  const first = line.findIndex((t) => t !== "f");
  const ups = line.filter((t) => /^[ra]/.test(t)).length;
  const extra = n > 6 && (line.length < n - 6 || line.slice(0, n - 6).some((t) => t !== "f"));
  if (first < 0) return line.length === n - 2 ? "small blind first in" : extra ? "first in from a seat that six do not have" : n < 6 ? "first in at a table of three to five" : "first in before the small blind";
  if (first === n - 2) return "blind against blind";
  if (line.includes("c")) return "a limper or a caller";
  if (ups === 1) {
    if (line.length < n - 1) return "one raise, not in the big blind";
    if (n < 6) return "big blind against one raise at a table of three to five";
    return [2, 2.5, 3].includes(+line[first].slice(1)) ? "big blind against one raise to 2, 2.5 or 3 bb" : +line[first].slice(1) <= 3.5 ? "big blind against a size in between" : "big blind against a bigger raise";
  }
  return ups > 2 ? "after a 4-bet" : line.length < n ? "a raise and a 3-bet, not in yet" : "raise against a 3-bet";
}
async function sized(line, opt, open) {
  const out = [];
  for (const t of line) out.push(t !== "R" ? t : open && !out.some((x) => x !== "f") ? `r${open}` : ((a) => (a ? "r" + a.to : "a"))((await E.preflop(out, opt)).acts?.find((a) => a.t === "r" && !a.allin)));
  return out;
}
async function ask(line, n, stack, open) {
  const opt = S.preOpt(stack, n);
  const l = await sized(line, opt, open);
  const pf = await S.openingChart(l, opt);
  if (pf.over || !pf.acts) return;
  for (const h of HANDS) {
    if (!pf.grid?.[C.classOf(...h)]) continue;
    const d = M.preflopDecision(pf, l, h);
    const kind = ((k) => (k === "raise against a 3-bet" && N.recordOf(d)?.three ? "raise against a 3-bet, measured" : k))(kindOf(l, n, stack));
    // Some reasons are found only when a decision is made ready to be shown (weigh), which every page does. It takes grades away, never gives any.
    const graded = isGraded(d) && (kind in PASSED || kind in OPEN || isGraded(await W.weigh(d, opt)));
    note(kind, graded, `${l.join(" ")}, ${n} seats, ${stack} bb, ${C.className(C.classOf(...h))}`);
  }
}
/** At most `most` lines of each kind of line, evenly spread. */
const some = (l, most) => [...Map.groupBy(l, (x) => x.spot).values()].flatMap((g) => g.filter((_, i) => i % Math.ceil(g.length / most) === 0));

test("before the flop: two to eight seats, 20 to 200 bb, every kind of line", async () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) for (const { line } of some(S.linesOf(n), n === 6 ? 40 : 10)) await ask(line, n, 100);
  for (const stack of [20, 40, 200]) for (const { line } of some(S.linesOf(6), 6)) await ask(line, 6, stack);
  for (const open of [2, 2.2, 2.5, 3, 3.5, 4, 5]) for (const { line } of S.linesOf(6).filter((x) => x.spot === "vs_open")) await ask(line, 6, 100, open);
  for (const line of ["f f f r2.5 f r10", "f f f r2.5 r10 f", "f f r2.5 r7.5 f f", "r2.5 r7.5", "f f f r2.5 f r10 r24", "r2.5 c", "c", "f f f f c", "f f f f r3"]) await ask(line.split(" "), 6, 100);
  for (const k of ["stacks far from 100 bb", "table of two", "small blind first in", "blind against blind", "a limper or a caller", "after a 4-bet", "a raise and a 3-bet, not in yet", "raise against a 3-bet"]) assert.ok(seen.get(k)?.[0] > 5 && !seen.get(k)[1], `${k}: ${seen.get(k)}`);
});

/* ---------- after it, two players ---------- */
const flops = () => [...Map.groupBy(D.flops().filter((e) => !e.live), (e) => `${e.match}${D.agreedFlop(e) ? " agreed" : ""}`).values()].map((g) => g[0]);
const way = (v, steps) => ({ kind: "postflop", street: 1, pot: v.pot, toCall: v.toCall, acts: v.acts, view: v, key: steps });
test("flops: one of every pot in the library, and of every pot with verdicts of its own", async () => {
  for (const e of flops()) {
    const tree = await B.openBook(e);
    const kind = D.agreedFlop(e) ? "flop: agreed" : e.match === "btn-bb" ? "flop: btn-bb" : /^(utg|hj|co)-bb5?$/.test(e.match) ? `flop: a raise by ${e.match.split("-")[0]}, the big blind called` : e.match === "hj-bb3" ? "flop: hj-bb3" : "flop: other pots";
    for (const steps of [[], [0], [1]]) {
      const v = await tree.node(steps).catch(() => null);
      if (!v?.hands) continue;
      const all = [...v.hands];
      for (let i = 0; i < all.length; i += Math.ceil(all.length / 25)) note(kind, isGraded({ ...way(v, `${e.id}|${steps.join(".")}`), hero: { cards: C.COMBOS[all[i][0]] }, freq: all[i][1].freq, ev: all[i][1].ev }), `${e.id} after ${steps}`);
    }
  }
  for (const k of ["utg", "hj", "co"]) assert.ok(seen.get(`flop: a raise by ${k}, the big blind called`)[0] > 50);
});
test("turns and rivers of two players: none, to bet or facing a bet", () => {
  const late = (street, toCall) => ({ kind: "postflop", street, pot: 20, toCall, acts: toCall ? [{ t: "f" }, { t: "c", to: 10 }] : [{ t: "x" }, { t: "b", to: 10 }], freq: [1, 0], ev: [9, 1], view: { mix: [0.5, 0.5] } });
  for (const street of [2, 3]) for (const toCall of [0, 10]) {
    note(`${street === 2 ? "turn" : "river"}${toCall ? " facing a bet" : ""}`, isGraded(late(street, toCall)), "a clear play");
    globalThis.pokeyLate = "on";
    try { assert.ok(isGraded(late(street, toCall)), "it is the switch that takes the grade away"); } finally { delete globalThis.pokeyLate; }
  }
});
test("three and more players: the streets that have a line of their own, and no others", () => {
  const on = [];
  for (const here of [false, true]) for (const s of [1, 2, 3]) for (const n of [3, 4]) if (L.gradedStreets({ street: [s] }, { saw: [n], here }).length) on.push(`${here ? "solved here" : "stored"}, ${["", "flop", "turn", "river"][s]}, ${n === 4 ? "4 and more" : n}`);
  assert.deepEqual(on, ["stored, river, 3", "stored, river, 4 and more", "solved here, river, 3"]); // why: the notes over DOUBT in multiway-lib.js. Not in the mixes
});
test("every kind on the lists was met, and has grades: else this test looks past it", () => {
  for (const k of [...Object.keys(PASSED), ...Object.keys(OPEN)]) assert.ok(seen.get(k)?.[1] > 0, `${k}: ${seen.get(k)}`);
  if (process.env.SAY) for (const [k, [a, g]] of seen) console.log(`${k}: ${g} of ${a} graded`);
});
test("what chooses for the player deals only what passed", () => {
  for (const id of T.SURE) assert.ok(["open", "bb-defend", "vs-3bet", "cbet-ip", "vs-cbet", "draws", "vs-raise", T.THREE, T.FOUR].includes(id), id);
  const flop = (l) => T.sureLine(l.split(" "), { flop: true });
  assert.deepEqual(["f f f r2.5 f c", "r2.5 f f f f c", "f r2.5 f f f c", "f f r2.5 f f c", "f f f f r3 c", "f f r2.5 c f f"].map(flop), [true, false, false, false, false, false]);
});
