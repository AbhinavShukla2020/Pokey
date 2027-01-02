// A grade only where it is on a list. This walks through every kind of decision that the app can deal or show, asks grade() itself, and tells the kind from the table and the betting, not from the app's own sorting (trust.js).
// PASSED has a test behind it, KEPT has not passed one and says so. Everything else is never graded, and the list of exceptions (OPEN) is empty.
// A new kind, or one that gets its grades back, fails here until it is on a list with its reason.   node --test trainer/test/core/graded-kinds.test.mjs   (under a minute)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyAllSpots = true; // also what only those see who ask for every kind of spot
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [M, S, E, T, C, D, B, L, N, Z, A] = await Promise.all(["model", "seats", "engine", "trust", "cards", "drills", "flop-pool", "multiway-lib", "bb-exact", "size-mark", "apart"].map((f) => import(`../../web/js/${f}.js`)));
await Promise.all([D.flopsIn, D.listsIn, N.loadBB()]);
after(stopWorkers);

// Kept, not passed: solved hand by hand with our own ranges, not yet tested with other ranges. Held against the charts of other trainings none of them met the limits (bot/eval/ONE-RAISE-SOURCES.md); the hands that those
// contradict are out (apart.js). Nothing may be added here.
// Since TSolver's chart is the standard before the flop, its decisions. No test stands behind them: the player this app is made for decided to trust that chart (bot/eval/TSOLVER-STANDARD.md).
const KEPT = {
  "first in before the small blind": "TSolver's chart",
  "big blind against one raise to 2.5 bb": "TSolver's chart",
  "button against one raise to 2.5 bb": "TSolver's chart",
  "opener against a 3-bet by the button to 8.5 or the big blind to 11": "TSolver's chart",
};
const PASSED = {
  "flop: btn-bb": "bot/eval/pot-trust.md, 582 flops",
  "size on a flop: btn-bb": "bot/eval/SIZE-FLOP.md, last part: only \"fine\"",
  "flop: agreed": "agree.json, bot/eval/THREEBET-AGREE.md and FOURBET-AGREE.md: play by play",
};
const OPEN = {}; // graded without a passed test: nothing, since 1 January 2027, and nothing may be added
const seen = new Map(); // kind to [asked, graded]
const note = (kind, graded, where) => {
  const x = seen.get(kind) || seen.set(kind, [0, 0]).get(kind);
  x[0]++;
  if (!graded) return;
  x[1]++;
  assert.ok(kind in PASSED || kind in KEPT || kind in OPEN, `${kind} has a grade and is on no list: ${where}`);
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
  if (extra && ups < 2) return "one raise, with a seat that six do not have";
  if (ups === 1) {
    if (line.length === n - 3 && n >= 6 && line[first] === "r2.5") return "button against one raise to 2.5 bb";
    if (line.length < n - 1) return "one raise, not in the big blind";
    if (n < 6) return "big blind against one raise at a table of three to five";
    return line[first] === "r2.5" ? "big blind against one raise to 2.5 bb" : +line[first].slice(1) <= 3.5 ? "big blind against a size in between" : "big blind against a bigger raise";
  }
  if (ups === 2 && n >= 6 && !extra && line.length === n && line[first] === "r2.5" && (line[n - 1] === "r11" || (line[n - 3] === "r8.5" && first < n - 3))) return "opener against a 3-bet by the button to 8.5 or the big blind to 11";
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
    const kind = ((k) => (!T.tsolverPre() && k in KEPT && N.isOut(l, n, C.classOf(...h), [stack]) ? "a single hand that is left out" : k))(kindOf(l, n, stack));
    const graded = isGraded(d);
    note(kind, graded, `${l.join(" ")}, ${n} seats, ${stack} bb, ${C.className(C.classOf(...h))}`);
  }
}
/** At most `most` lines of each kind of line, evenly spread. */
const some = (l, most) => [...Map.groupBy(l, (x) => x.spot).values()].flatMap((g) => g.filter((_, i) => i % Math.ceil(g.length / most) === 0));

test("before the flop: two to eight seats, 20 to 200 bb, every kind of line", async () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) for (const { line } of some(S.linesOf(n), n === 6 ? 40 : 10)) await ask(line, n, 100);
  for (const stack of [20, 40, 200]) for (const { line } of some(S.linesOf(6), 6)) await ask(line, 6, stack);
  for (const open of [2, 2.2, 2.5, 3, 3.5, 4, 5]) for (const { line } of S.linesOf(6).filter((x) => x.spot === "vs_open")) await ask(line, 6, 100, open);
  for (const line of ["f f f r2.5 f r10", "f f f r2.5 r10 f", "f f r2.5 r7.5 f f", "r2.5 r7.5", "f f f r2.5 f r10 r24", "f f f r2.5 f r11", "f f r2.5 r8.5 f f", "f r2.5 f r8.5 f f", "f f f r2.5 r11 f", "f r2.5 r8.5 f f f", "r2.5 c", "c", "f f f f c", "f f f f r3"]) await ask(line.split(" "), 6, 100);
  for (const k of ["one raise, not in the big blind", "big blind against a bigger raise", "first in at a table of three to five", "big blind against one raise at a table of three to five", "first in from a seat that six do not have", "one raise, with a seat that six do not have", "raise against a 3-bet", "stacks far from 100 bb", "table of two", "small blind first in", "blind against blind", "a limper or a caller", "after a 4-bet", "a raise and a 3-bet, not in yet", "raise against a 3-bet"]) assert.ok(seen.get(k)?.[0] > 5 && !seen.get(k)[1], `${k}: ${seen.get(k)}`);
});

test("the single hands that are left out: none is graded or dealt, at any table and for any size, and every other hand in those spots can be", async (t) => {
  // Of our own chart, which has the say again should TSolver's be taken back. TSolver's own hands without a grade: tsolver.test.mjs.
  globalThis.pokeyTsolver = "off";
  t.after(() => delete globalThis.pokeyTsolver);
  const lines = { UTG: "", HJ: "f", CO: "f f", BTN: "f f f" };
  const words = (l) => l.split(" ").filter(Boolean);
  let [out, left] = [0, 0];
  const names = new Set(Array.from({ length: 169 }, (_, k) => C.className(k)));
  for (const by of Object.values(A.APART)) for (const l of Object.values(by)) for (const h of l.split(" ")) assert.ok(names.has(h), h);
  for (const what of ["first", "bb"]) for (const [seat, before] of Object.entries(lines)) for (const to of what === "bb" ? [2, 2.5, 3] : [0]) for (const n of [6, 8]) {
    const front = [...Array(n - 6).fill("f"), ...words(before)];
    const l = what === "bb" ? [...front, `r${to}`, ...Array(n - 2 - front.length).fill("f")] : front;
    const pf = await S.openingChart(l, S.preOpt(100, n));
    const list = new Set(A.APART[what][seat].split(" "));
    for (let k = 0; k < 169; k++) {
      if (!pf.grid?.[k]) continue;
      const d = M.preflopDecision(pf, l, C.COMBOS.find((c) => C.classOf(...c) === k));
      const h = C.className(k);
      // Besides the list: hands that our own count turns against a chart that never plays so (isOut() in bb-exact.js), 23 of them at six seats and at eight.
      assert.ok(!list.has(h) || N.isOut(l, n, k));
      if (N.isOut(l, n, k)) { assert.ok(!isGraded(d) && M.doubtful(d) && !N.mayDeal(d), `${what} ${seat} ${to} ${h}`); assert.equal(M.aloneOf(d), "apart"); out++; }
      else { assert.equal(M.aloneOf(d), null, `${what} ${seat} ${h}`); left += isGraded(d); }
    }
  }
  assert.ok(out === 636 && left > 3500, `${out}, ${left}`);
});

/* ---------- after it, two players ---------- */
/** The size of a bet or raise has a verdict of its own: in what Practice says of an answer, and in the mark that every other page asks for. */
const sizes = (kind, d, where) => d.acts.forEach((a, i) => M.isAggro(a) && Z.sizesOf(d, i).length > 1 && (assert.notEqual(Z.sizeMark(d, i).mark, "wrong", where), note(kind, [Z.sizeMark(d, i).mark, Z.gradeAnswer(d, i).size?.mark ?? "unsure"].some((m) => m !== "unsure") || Z.gradeAnswer(d, i).wrongSize, where)));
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
      for (let i = 0; i < all.length; i += Math.ceil(all.length / 25)) {
        const d = { ...way(v, `${e.id}|${steps.join(".")}`), hero: { cards: C.COMBOS[all[i][0]] }, freq: all[i][1].freq, ev: all[i][1].ev };
        note(kind, isGraded(d), `${e.id} after ${steps}`);
        sizes(kind.replace("flop", "size on a flop"), d, `${e.id} after ${steps}`);
      }
    }
  }
  for (const k of [...["utg", "hj", "co"].map((x) => `flop: a raise by ${x}, the big blind called`), "flop: other pots", "size on a flop: agreed"]) assert.ok(seen.get(k)[0] > 50, k);
});
test("sizes: only the button's flops, only \"fine\"; older marks that are off count for nothing, and whether to bet is graded as before", async () => {
  const e = D.flops().find((x) => x.match === "btn-bb" && !x.live);
  const v = await (await B.openBook(e)).node([0]);
  const all = [...v.hands].map(([c, h]) => ({ ...way(v, `${e.id}|0`), hero: { cards: C.COMBOS[c] }, freq: h.freq, ev: h.ev }));
  const marks = () => new Set(all.flatMap((d) => d.acts.map((_, i) => Z.sizeMark(d, i).mark)));
  const plays = () => JSON.stringify(all.map((d) => d.acts.map((_, i) => M.grade(d, i, { simple: true }).grade)));
  const was = plays();
  assert.deepEqual([...marks()].sort(), ["fine", "unsure"]);
  assert.ok(all.every((d) => !Z.oneSize(d)), "nothing to ask \"How much?\" about: no size can be missed");
  const a = { s: 1, k: `${e.id}|0`, g: "best", pg: "mistake", sz: "w", sb: 1, sl: 0.4, a: 3, acts: ["x", "b2", "b4", "b7"], f: [0, 90, 9, 1], pot: 5.5 };
  assert.deepEqual([Z.gradeStored(a).size.mark, Z.gradeStored(a).score, Z.keptSize(a), Z.keptSize({ ...a, sz: "f" })], ["unsure", 100, "u", "f"]);
  globalThis.pokeyFlopSizes = { fine: "on", wrong: "on" };
  try { assert.equal(Z.gradeStored({ ...a }).size.mark, "wrong"); assert.equal(plays(), was); } finally { delete globalThis.pokeyFlopSizes; }
});
test("turns and rivers of two players: none, to bet or facing a bet", () => {
  const big = (street) => ({ kind: "postflop", street, pot: 20, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 7 }, { t: "b", to: 15 }, { t: "b", to: 30 }], freq: [0, 1, 0, 0], ev: [5, 9, 6, 4], view: { mix: [0.3, 0.5, 0.1, 0.1] }, hero: { cards: [0, 5] } });
  for (const street of [2, 3]) sizes(`size on a ${street === 2 ? "turn" : "river"}`, big(street), "a clear size");
  globalThis.pokeyLate = "on";
  try { assert.equal(Z.sizeMark(big(2), 3).mark, "wrong", "it is the switch that takes the mark away"); } finally { delete globalThis.pokeyLate; }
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
test("no kind is graded without a passed test, and every one that passed was met and has grades: else this test looks past it", () => {
  assert.deepEqual(Object.keys(OPEN), []);
  assert.deepEqual(Object.keys(KEPT), ["first in before the small blind", "big blind against one raise to 2.5 bb", "button against one raise to 2.5 bb", "opener against a 3-bet by the button to 8.5 or the big blind to 11"]);
  for (const k of [...Object.keys(PASSED), ...Object.keys(KEPT)]) assert.ok(seen.get(k)?.[1] > 0, `${k}: ${seen.get(k)}`);
  if (process.env.SAY) for (const [k, [a, g]] of seen) console.log(`${k}: ${g} of ${a} graded`);
});
test("what chooses for the player deals only what passed", () => {
  for (const id of T.SURE) assert.ok(["open", "bb-defend", "vs-open", "vs-3bet", "cbet-ip", "vs-cbet", "draws", "vs-raise", T.THREE, T.FOUR].includes(id), id);
  const flop = (l) => T.sureLine(l.split(" "), { flop: true });
  assert.deepEqual(["f f f r2.5 f c", "r2.5 f f f f c", "f r2.5 f f f c", "f f r2.5 f f c", "f f f f r3 c", "f f r2.5 c f f"].map(flop), [true, false, false, false, false, false]);
});
