// Faults a coach found by reading what Practice says under its answers (audit-look.mjs prints it). Each was true to the letter for the
// checks of that time, or not looked at: here each has a rule of its own, held against the solution of every stored decision and choice.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { sample, show, truth } = await import("./claims.mjs");
const { cards: C, drills, load, model: M, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const low = await load("low-stakes.js");
after(stop);

/**
 * The hands of the library where some of these were found: [key, cards, seat, pot, solved]. The stored sample has none like them. `solved` holds the values of the day: a turn is
 * solved here in limited time, and on a busy machine it comes out differently, with another grade.
 */
const FOUND = [
  ["f:f-f-f-r2.5-f-c:100:8h8c5s|0.1", "6s5h", "BB", 7.31],
  ["f:r2.5-f-f-f-f-c:100:As9c3h|0.0.Jh.0.1.2.1.Kd.0", "AcTs", "UTG", 27.5],
  ["f:f-f-r2.5-c-f-f:100:KdJh4c|0.0.8s.1.2", "Th9d", "CO", 22.75],
  ["f:f-f-f-r2.5-f-c:100:9d6h2s|0", "6c5c", "BTN", 5.5],
  ["f:f-r2.5-f-f-f-c:100:QhJd7d|0", "3d3c", "HJ", 5.5],
  ["f:f-r2.5-c-f-f-f:100:AsAh9c|0.0.Ad.0.1.1.6s", "AcTc", "HJ", 13],
  ["f:f-f-f-r2.5-f-c:100:QdJh7h|0.0.8s.0.0.3d.0", "QcTd", "BTN", 5.5],
  ["f:f-f-f-r2.5-f-c:100:Ad9d4d|2.1.2h.2.1.Ah.0.2", "6h4h", "BB", 72.13],
  ["f:f-r2.5-f-f-f-c:100:AcJh7d|0.0.4s", "AsKs", "BB", 5.5, { freq: [0, 0.02, 0.19, 0.79], ev: [6.92, 6.88, 7.01, 7.15], exploit: 0.002 }],
];
async function* spots() {
  yield* sample(dir, 1);
  for (const [k, hole, p, pot, solved] of FOUND) {
    const d = await drills.replay({ k, c: C.parse(hole), p, pot });
    if (solved) Object.assign(d, solved);
    await drills.rangeEquity(d);
    yield { d, t: await truth(d) };
  }
}
const rows = [];
for await (const { d, t } of spots()) {
  if (!d.meet || d.multi) continue;
  await low.meetLow(d);
  d.acts.forEach((a, i) => { const p = why(d, i).plain; if (p) rows.push({ d, t, i, a, p, low: low.lowStakes(d, i)?.text || "", g: M.grade(d, i), b: M.isAggro(a) ? t.bets[i] : null }); });
}
const group = (d) => C.read(d.hero.cards, d.board).group;
const wrong = (x) => M.counts(x.g) && x.g.score < 100;
const share = (l, f) => l.reduce((s, [c, w]) => s + (f(c) ? w : 0), 0) / l.reduce((s, x) => s + x[1], 0);
/** [name, which answers it is about, what must not be said of them] */
const FAULTS = [
  ["a wrong answer is called wrong, a stack into a small pot too", (x) => wrong(x) && x.p.code !== "noise", (x) => !/mistake|wrong|^The right idea/.test(x.p.text)],
  ["nobody stays in on the river", (x) => x.t.river, (x) => /stay in too|stay in the pot with you|may bet again/.test(x.p.text)],
  ["a hand that is ahead is no bluff", (x) => x.t.river && x.t.beats > 0.52, (x) => /^Bluff with hands that cannot win|A bluff gives that up/.test(x.p.tip + x.p.text) || x.p.code === "showdown"],
  ["a weak hand is not called strong", (x) => group(x.d) < 4, (x) => /^A strong hand does not have to raise/.test(x.p.tip)],
  ["nearly always with a pair means that", (x) => share(x.t.theirs, (c) => C.read(C.COMBOS[c], x.d.board).group < 2) > 0.13, (x) => /nearly always with a pair or better/.test(x.p.text)],
  ["with three of a kind on the board two pair says nothing", (x) => x.d.board.some((c) => x.d.board.filter((y) => C.rank(y) === C.rank(c)).length > 2), (x) => /mostly two pair or better/.test(x.p.text)],
  ["a size graded right is not told off", (x) => M.counts(x.g) && x.g.score === 100, (x) => /^The right idea, but|at the wrong size/.test(x.p.text + why(x.d, x.i).lines.join(" "))],
  ["the nut flush is no full house", (x) => share(x.t.theirs, (c) => /full house|quads|straight flush/.test(C.read(C.COMBOS[c], x.d.board).cat)) < 0.49, (x) => /mostly a full house or better/.test(x.p.text)],
  ["a call worth nothing is not a good call", (x) => x.t.call && x.t.call.ev < 0.019 * x.t.pot, (x) => /this hand has a good call/.test(x.p.text)],
  ["a hand that nearly always wins is not only ahead more often than not", (x) => x.t.beats > 0.86, (x) => /better hand more often than not/.test(x.p.text)],
  ["a hand that beats next to nothing does not lose the calls of worse ones", (x) => x.t.river && x.t.beats < 0.29, (x) => x.p.code === "noGain"],
  ["a check is not told of another size", (x) => x.a.t === "x", (x) => /^Another size comes out|\. Another size comes out/.test(x.p.text)],
  ["no grade, no slip", (x) => !M.counts(x.g), (x) => /feels right, but ask|is too careful with|looks harmless here, but|A bluff only works when/.test(x.p.text)],
  ["a smaller size that is fine does not go with a word against every bet", (x) => /^This size is a mistake here\. A smaller/.test(x.p.text) && x.d.meet.bets[x.i], (x) => /So a bet needs folds|A raise would need a lot of folds|A bluff gives that up/.test(x.p.text)],
  ["the smaller bluff gets nearly as much done only where it does", (x) => /nearly as much done/.test(x.p.text), (x) => x.b.fold - x.t.bets[x.t.at].fold > 0.08],
  ["a draw without a pair is called for its cards to come, not for the hands it beats", (x) => x.d.toCall > 0 && !x.t.river && x.p.code === "price" && x.t.does === "c" && x.t.beats < 0.49 && group(x.d) < 2 && C.read(x.d.hero.cards, x.d.board).draws.some((y) => y.k !== "backdoor"), (x) => /enough worse hands/.test(x.p.text) || !/improve|a draw|with your (?:[a-z-]+ )*(?:draw|gutshot) you win|makes? (?:a|the best) (?:flush|straight)/.test(x.p.text)],
  ["worse pairs are pairs", (x) => /worse pairs/.test(x.low), (x) => x.t.theirs.every(([c]) => !(x.t.ahead(c) > 0) || !/pair|^over/.test(C.read(C.COMBOS[c], x.d.board).cat))],
  ["the note calls a bet wrong only where the bet is, not its size", (x) => wrong(x) && M.isAggro(x.a) && M.grade(x.d, x.i, { simple: true }).score === 100, (x) => /^(Betting|Raising) is (?:probably )?wrong/.test(x.low)],
];
const seen = [];
for (const [name, about, bad] of FAULTS) test(name, () => {
  const l = rows.filter(about);
  seen.push(`${l.length} ${name}`);
  assert.deepEqual(l.filter(bad).slice(0, 5).map((x) => `${show(x.d)}\n${M.actLabel(x.a, { pot: x.d.pot })}: ${x.p.text} | ${x.p.tip} | ${x.low}`), []);
});
test("the stored decisions put most of these to the test", () => {
  assert.ok(rows.length > 500, `${rows.length} answers`);
  if (process.env.COUNT) console.log(seen.join("\n"));
  assert.ok(seen.filter((x) => +x.split(" ")[0] > 0).length >= FAULTS.length - 3, seen.join("\n"));
});
test("a pair that may pay is a pair, in the note", () => {
  const post = { street: 3, group: 5, draw: "", main: 1, facing: false, raised: false, beats: 0.9, mix: [1, 1, 1], ev: [1, 2, 1.5], acts: [{ k: "check", size: 0 }, { k: "raise", size: 0.33 }, { k: "raise", size: 0.75 }], own: "your set" };
  const bet = (i, size, pairs) => ({ i, size, aim: "value", beats: 0.8, wide: 0.8, wideEq: 0.8, pairs });
  const said = (pairs) => ((x) => [x.say, x.but].join(" "))(low.adviceOf({ ...post, bets: [null, bet(1, 0.33, pairs), bet(2, 0.75, pairs)] }));
  assert.match(said(true), /worse pairs/);
  assert.match(said(false), /worse hands/);
});
