// What is said about a reliable spot at seven and eight seats: word for word what is said about the same hand at six, with the names the seats
// have at that table and with the extra folds. The six-handed words have tests of their own (test/tutor), so this is enough for them all.
//   node --test trainer/test/eight/words.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { solved } from "../flops/solved.mjs";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, C, M, Y, H, R, N, F, A, L, O, T, X] = await Promise.all(["drills.js", "cards.js", "model.js", "plain.js", "hints.js", "reasons.js", "seat-names.js", "tutor-facts.js", "tutor-why.js", "told.js", "playout.js", "preflop-why.js", "why.js"].map(load));
after(stop);
const f = (k) => Array(k).fill("f");

/** A seat of six by its name at a bigger table. A rule for every seat begins there with the first one whose chart was measured (seatsSay() in telling.js). */
const told = (t) => t.replace(/\bUTG\b/g, "LJ").replace(/from every seat before the small blind/g, "from LJ and every later seat before the small blind").replace(/from any seat but the small blind/g, "from LJ or any later seat but the small blind").replace(/(against every raise to [\d.]+)(?=, except)/g, "$1 from LJ or later");
/** Everything the app can say about a decision before and after an answer, each with nothing said before. */
async function words(d) {
  await T.meetPre(d);
  const out = { title: d.title };
  const say = (k, fn) => (L.forget(), (out[k] = JSON.stringify(fn() ?? null)));
  say("hint", () => H.hint(d));
  say("tip", () => X.tip(d));
  d.acts.forEach((_, i) => {
    say(`plain ${i}`, () => Y.plain(d, i));
    say(`why ${i}`, () => X.why(d, i));
    say(`explain ${i}`, () => D.explain(d, i));
    // Sorted: their order is drawn from the name of the spot, as the question before an answer (quiz) is, which is left out here.
    say(`reasons ${i}`, () => R.offered(d, i).map((r) => [r.text, R.judge(d, i, r.id)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    say(`grade ${i}`, () => [M.grade(d, i), M.doubtful(d, i)]);
  });
  say("range", () => D.rangeSummary(d));
  say("near", () => D.neighbours(d));
  say("odds", () => D.odds(d));
  L.forget();
  out.tutor = JSON.stringify(await A.reasons(d, 0));
  return out;
}
const same = (a, b, what) => {
  for (const k of Object.keys(a)) assert.equal(b[k], told(a[k]), `${what}, ${k}`);
};

test("before the flop: hints, reasons, explanations and tutor facts", { timeout: 600000 }, async () => {
  let n0 = 0;
  for (const line of [f(0), f(1), f(2), f(3), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i)])]) for (const hand of ["AhKs", "As5s", "Ks9d", "7c2d", "5d5c"]) {
    const c = C.parse(hand);
    const [six, seven, eight] = await Promise.all([6, 7, 8].map(async (n) => D.replay({ k: M.preKey([...f(n - 6), ...line], 100, n), c, d: line.length > 3 ? "bb-defend" : "open" })));
    const said = await words(six);
    same(said, await words(seven), `7 seats, ${line.join(" ")} ${hand}`);
    same(said, await words(eight), `8 seats, ${line.join(" ")} ${hand}`);
    // The figure "Still to act", and who is told to a beginner.
    for (const d of [seven, eight]) assert.equal(d.seats.filter((s) => !s.folded && !s.hero).length, six.seats.filter((s) => !s.folded && !s.hero).length);
    n0++;
  }
  assert.equal(n0, 40);
});

test("a beginner is told what each seat is at that table", async () => {
  const d = await D.replay({ k: "pf|f f r2.5 f f f f|100|8", c: C.parse("AhKs"), d: "bb-defend" });
  assert.equal(N.seatsSay(d), "You are in BB, the big blind. LJ is three seats before the button.");
  assert.equal(d.title, "BB vs LJ open");
  assert.deepEqual(d.history.slice(0, 3), ["UTG folds", "UTG1 folds", "LJ raises to 2.5"]);
});

test("after the flop: the same words, and the hand is led up to from the first fold", { timeout: 300000 }, async () => {
  for (const m of ["utg-bb", "btn-bb"]) await solved(m); // the library does the same for the app
  for (const [line, who, hand] of [["r2.5-f-f-f-f-c", "BB", "KhJh"], ["f-f-f-r2.5-f-c", "BTN", "KsQs"]]) {
    const at = (n, path) => D.replay({ k: `f:${"f-".repeat(n - 6)}${line}:100${n > 6 ? "x" + n : ""}:Kd8c5h|${path}`, c: C.parse(hand), p: who === "BB" ? "BB" : "BTN", d: who === "BB" ? "vs-cbet" : "cbet-ip" });
    const path = who === "BB" ? "0.1" : "0";
    const six = await at(6, path);
    const said = await words(six);
    for (const n of [7, 8]) {
      const d = await at(n, path);
      same(said, await words(d), `${n} seats, ${line}`);
      const steps = O.playout(d);
      assert.ok(steps?.length, "it can be played out");
      const flat = JSON.stringify(steps.map((s) => s.did || {}));
      assert.ok(flat.includes("Fold"), flat.slice(0, 300));
      assert.equal(steps[0].seats.length, n);
      assert.equal(D.villainOf(d)?.name ?? null, told(D.villainOf(six)?.name ?? "") || null);
      const facts = F.decisionFacts(d, 0).join("\n");
      assert.ok(!line.startsWith("r") || !/\bUTG (raises|opens|vs|bets)/.test(facts), facts);
    }
  }
});
