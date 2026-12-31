// What a hand and a session against bots teach (js/play-review.js), and the typical low-stakes table (playbot.js).
import "../core/dom.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, load, stop } from "../tutor/app.mjs";
after(stop);
const R = await load("play-review.js");
const B = await load("playbot.js");
const D = await load("dealer.js");
const H = await load("hand.js");

const x = (o) => ({ street: 1, state: "graded", grade: "best", loss: 0, d: { freq: [1, 0] }, ...o });
const none = x({ state: "none", grade: undefined });
/** A hand played by the words given: hole cards by seat, then the board. */
function hand(holes, board, words) {
  const deck = [...holes.flatMap((t) => C.parse(t)), ...C.parse(board)];
  const h = D.deal(Array(holes.length).fill(10000), { deck: [...deck, ...Array.from({ length: 52 }, (_, i) => i).filter((c) => !deck.includes(c))] });
  for (const w of words) D.act(h, D.fromToken(h, w));
  return h;
}

test("only what is judged counts, and the rest is said to be not judged", () => {
  assert.equal(R.verdictOf(R.countOf([none, none])), "None of your 2 decisions could be judged, so this hand says nothing about your play.");
  assert.equal(R.verdictOf(R.countOf([x(), none, x({ grade: "blunder", loss: 1.2 })])), "2 of your 3 decisions could be judged. 1 was right, 1 wrong and gave up about 1.20 bb.");
  assert.equal(R.verdictOf(R.countOf([x()])), "Your one decision was right.");
  assert.equal(R.countOf([x({ hint: true, grade: "blunder" }), x({ grade: "unsure" })]).judged, 0, "an estimate and an unsure answer are no grade");
  assert.equal(R.pickOf([none, x({ hint: true, grade: "blunder", loss: 5 })]), null);
});

test("the result is told apart from the play", () => {
  assert.match(R.luckOf(12, R.countOf([x({ grade: "mistake", loss: 0.5 })])), /does not make it right/);
  assert.match(R.luckOf(-30, R.countOf([x()])), /played it well/);
  assert.doesNotMatch(R.luckOf(-30, R.countOf([x(), none])), /well/, "not with a decision nobody could judge");
  const s = (o) => R.sessionOf({ hands: 60, won: -40, graded: 50, evLost: 0.4, by: { best: 48, mistake: 2 }, ...o }, { rate: -66, swing: 220 });
  assert.match(s().play, /48 of 50 judged decisions were right\. .*You played well and lost/);
  assert.match(s().money, /You lost 40 bb over 60 hands\. .*nearly all luck/);
  assert.match(s({ won: 40, evLost: 20, by: { best: 25, blunder: 25 } }).play, /You won in spite of how you played/);
  assert.match(s({ graded: 4, by: { best: 4 } }).play, /Too few/);
});

test("the dearest mistake is the lesson, and it leads to a drill Practice has", async () => {
  const [a, b] = [x({ grade: "mistake", loss: 0.4 }), x({ grade: "inaccuracy", loss: 0.9 })];
  assert.equal(R.pickOf([x(), a, b]), b);
  const d = await decision("pf|f f f", "AcAh");
  const real = x({ street: 0, d: { ...d, drill: "play" }, i: 0, grade: "mistake", loss: 0.3 });
  const l = await R.lessonOf(real);
  assert.ok(l.text.length > 20 && l.tip.length > 10, JSON.stringify(l));
  assert.equal((await R.drillsFor(real))[0], "open");
  const limp = await decision("pf|c f f", "5h3h");
  assert.equal((await R.drillsFor({ ...real, d: { ...limp, drill: "play" } }))[0], "limpers", "behind a limper is no open");
});

test("at eight seats nothing is judged while one of the first two seats is in", () => {
  const eight = ["2c2d", "3c3d", "4c4d", "5c5d", "6c6d", "7c7d", "8c8d", "9c9d"];
  assert.equal(R.earlySeat(hand(eight, "AhKhQs2h3s", ["f", "r2.5", "f", "f", "f", "f", "f"]), 1, 7), true);
  const later = hand(eight, "AhKhQs2h3s", ["f", "f", "r2.5", "f", "f", "f", "f"]);
  assert.equal(R.earlySeat(later, 1, 7), false);
  assert.equal(R.earlySeat(later, 2, 0), true, "the player in the first seat");
});

test("typical low-stakes players do not raise a river bet without a set or better", () => {
  const at = (hole) => ({ street: 3, cur: 400, holes: [C.parse(hole)], board: C.parse("KhTs5d4c2s") });
  assert.equal(B.meek(at("KcTc"), 0, "r12"), "c", "two pair calls");
  assert.equal(B.meek(at("Ah3h"), 0, "r12"), "r12", "a straight raises");
  assert.equal(B.meek(at("Qh9h"), 0, "r12"), "f", "nothing folds");
  assert.equal(B.meek({ ...at("KcKd"), street: 2 }, 0, "r12"), "r12");
  assert.equal(B.meek({ ...at("KcKd"), cur: 0 }, 0, "b4"), "b4");
});

test("the callers of that table bet and raise some good hands and give up with nothing, always within the rules", () => {
  const flop = (hole, more = []) => hand([hole, "2s3s"], "KhTs5d4c2h", ["r3", "c", ...more]);
  const go = (h, t, u, kind = "station") => { const x = B.typical(h, h.toAct, t, kind, () => u); D.act(h, D.fromToken(h, x)); return x; };
  assert.equal(go(flop("KcKd"), "x", 0.5), "b3");
  assert.equal(go(flop("9c8d"), "x", 0.5), "x");
  assert.equal(go(flop("KcKd"), "x", 0.5, "nit"), "x", "the others play as they did");
  const at = (hole, u) => go(hand(["2s3s", hole], "KhTs5d4c2h", ["r3", "c", "b3"]), "c", u);
  assert.deepEqual([at("KcKd", 0.1), at("KcKd", 0.9), at("9c8d", 0.1), at("9c8d", 0.9), at("KcQd", 0.1)], ["r9", "c", "f", "c", "c"]);
});

test("a hand of the table fits My hands, with the same result", async () => {
  const h = hand(["AcAd", "KcKd"], "KhTs5d4c2s", ["r3", "c", "x", "b3", "c", "x", "x", "x", "b5", "c"]);
  assert.ok(h.done);
  const y = await R.historyOf({ id: "t1", h, hero: 1 });
  assert.equal(y.net, D.inBB(h.result.net[1]));
  assert.equal(y.site, R.BOTS);
  const back = H.fromHistory(y);
  assert.ok(back.hand, back.error);
  assert.equal(H.follow(back.hand).over, true);
  assert.deepEqual(R.toKeep([{ net: 1, g: { notes: [x()] } }, { net: 2, g: { notes: [x({ grade: "mistake", loss: 1 })] } }]).map((r) => r.net), [2]);
});

test("My hands does not judge a borrowed seat at a table of eight, and judges the rest as at six", async () => {
  const { engine } = await import("../tutor/app.mjs");
  const S = await load("seats.js");
  const [{ HandSolve }, P] = await Promise.all([load("hand-solve.js"), load("hhparse.js")]);
  if (!(await S.borrowed(8))) return; // with charts of their own there is nothing to hold back
  const at = async (hero, acts) => {
    const cards = C.parse("9c4h");
    const s = new HandSolve(H.blank({ n: 8, hero, cards, acts }));
    await s.run();
    const mine = H.toHistory(H.blank({ n: 8, hero, cards, acts }), { id: "e" });
    const i = mine.acts.findIndex((a) => a.p === hero);
    return [s.spots[0], await P.judgePreflop(mine, i, engine.preflop)];
  };
  for (const [hero, acts] of [[7, ["c", "f", "f", "f", "f", "c", "f", "f"]], [7, ["f", "r2.5", "f", "f", "f", "c", "f", "f"]], [2, ["r2.5", "f", "f", "f", "f", "f", "f", "f"]], [3, ["f", "f", "f", "f", "f", "r2.5", "f", "f"]]]) {
    const [a, b] = await at(hero, acts);
    assert.deepEqual([a.state, a.g, b.grade], ["none", undefined, undefined], `${hero} ${acts}`);
    assert.match(a.why + b.why, /not judged.*not judged/s);
  }
  const [a, b] = await at(7, ["f", "f", "f", "f", "f", "r2.5", "f", "f"]);
  const six = new HandSolve(H.blank({ n: 6, hero: 5, cards: C.parse("9c4h"), acts: ["f", "f", "f", "r2.5", "f", "f"] }));
  await six.run();
  assert.equal(a.state, "done", a.why);
  assert.deepEqual([a.g.grade, b.grade.grade], [six.spots[0].g.grade, six.spots[0].g.grade]);
});
