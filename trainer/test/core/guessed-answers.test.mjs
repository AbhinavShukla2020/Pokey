// Past answers from the bot table that were graded by an even split nobody trained count for nothing, with the turns and rivers of
// the same hand. They stay stored. A real coin toss and everything else counts as before.
import "./late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { activity, analyse, flatten } from "../../web/js/leaks.js";
import { preKey } from "../../web/js/model.js";
import { day } from "../../web/js/util.js";

let t = Date.now() - 1e6;
const at = (hand, line, f, more = {}) => ({ t: (t += 1000), d: "play", k: preKey(line.split(" ").filter(Boolean)), s: 0, c: [51, 46], b: [], p: "UTG", a: 0, acts: ["f", "c", "r12", "r100!"].slice(0, f.length), f, g: "best", l: null, pot: 6, n: "UTG vs BB, raised pot", x: { hand, line: line.split(" "), did: "f" }, ...more });
const later = (hand, s, n = "UTG vs BB, raised pot", more = {}) => ({ t: (t += 1000), d: "play", k: "play|Kd8c5h2s", s, c: [51, 46], b: [45, 24, 13, 0], p: "UTG", a: 0, acts: ["x", "b4"], f: [20, 80], e: [1, 2], g: "blunder", l: 1, pot: 9, n, x: { hand, rg: 1 }, ...more }); // `rg`: the ranges came from a stored flop
const kept = (hands, o) => flatten([{ start: 1, mode: "play", hands }], o);

test("the even split after a limp and a raise is out, with that hand's turn and river; nothing is deleted", () => {
  const hands = [at("h1", "c f f f r4 f", [33, 33, 33]), later("h1", 1), later("h1", 2), later("h1", 3), later("h2", 2)];
  const was = JSON.stringify(hands);
  assert.deepEqual(kept(hands).map((a) => [a.x && a.k, a.s, a.t]), [hands[1], hands[4]].map((a) => [a.k, a.s, a.t]), "a stored flop was solved from trained ranges and stays");
  assert.equal(JSON.stringify(hands), was);
  assert.deepEqual(kept(hands, { all: true }).map((a) => !!a.guess), [true, false, true, true, false]);
  assert.equal(Object.values(activity([{ hands }], day).days)[0], 5, "a day played stays a day played");
  assert.equal(analyse([{ start: 1, hands: hands.slice(0, 1) }]).hands, 0);
});
test("the hand's answers may lie in two sessions", () => {
  const l = flatten([{ start: 1, hands: [at("h3", "f f c r4 f f", [25, 25, 25, 25])] }, { start: 2, hands: [later("h3", 2)] }]);
  assert.equal(l.length, 0);
});
test("two even shares count unless somebody limped before the raise, and nothing counts with a limper in the pot or blind against blind (several-in and alone.test.mjs)", () => {
  for (const [line, f, n] of [["f f f", [50, 50], 1], ["", [50, 50], 1], ["f f f f c", [50, 50], 0], ["f f f f c r4 r14", [50, 50], 0], ["c f f f r40 f", [50, 50], 0], ["c f f f r4 f", [33, 34, 33], 0], ["f f f r2.5 f", [33, 33, 33], 0]])
    assert.equal(kept([at("h4", line, f)]).length, n, `${line} ${f}`);
});
test("a limper who called the player's raise: their range was a guess as well", () => {
  const raise = at("h5", "c f f f", [0, 0, 100], { p: "SB" });
  assert.deepEqual(kept([raise, later("h5", 2, "SB vs UTG, raised pot")]).map((a) => a.s), []);
  assert.equal(kept([raise, later("h5", 2, "SB vs BB, raised pot")]).length, 1);
  assert.equal(kept([at("h6", "c f f f c", [0, 100]), later("h6", 2, "BB vs UTG, limped pot")]).length, 1, "a limped pot was trained");
});
test("only the bot table is meant", () => {
  assert.equal(kept([at("h7", "f f f r2.5 f", [33, 33, 33], { d: "bb-defend" })]).length, 1);
});
test("the table's running totals leave the same answers out, once", async () => {
  const { cleaned, lifetime } = await import("../../web/js/playbot.js");
  const play = (o) => ({ n: 6, kind: "mix", hands: 10, won: 5, sq: 800, evLost: 0, ungraded: 0, ...o });
  // Another table before this one, then two sessions of this table; the second holds a guess, its turn (4 bb) and an own mistake (1.5 bb).
  const other = { start: 1, play: play({ evLost: 9 }), hands: [later("a1", 1, "UTG vs BB, raised pot", { l: 9 })] };
  const one = { start: 2, play: play({ evLost: 2 }), hands: [later("b1", 1, "UTG vs BB, raised pot", { l: 2, g: "mistake" })] };
  const two = { start: 3, play: play({ evLost: 5.5 }), hands: [at("c1", "c f f f r4 f", [33, 33, 33], { l: 0, g: "best" }), later("c1", 2, "UTG vs BB, raised pot", { l: 4, g: "blunder" }), later("c2", 2, "UTG vs BB, raised pot", { l: 1.5, g: "mistake" }), later("c1", 3, "UTG vs BB, raised pot", { l: 3, g: "unsure" })] };
  const sessions = [two, other, one];
  const was = JSON.stringify(sessions);
  const stats = { hands: 20, won: 10, evLost: 7.5, graded: 4, mistakes: 3, ungraded: 1, by: { best: 1, mistake: 2, blunder: 1 } };
  const now = cleaned(stats, sessions, { n: 6, kind: "mix" });
  assert.deepEqual(now, { ...stats, evLost: 3.5, graded: 2, mistakes: 2, ungraded: 3, by: { best: 0, mistake: 2, blunder: 0 }, clean: 7, rough: 1 });
  assert.equal(cleaned(now, sessions, { n: 6, kind: "mix" }), now, "not taken off twice");
  assert.equal(lifetime(sessions).evLost, 12.5, "an answer the app was not sure of never went into the total");
  assert.equal(JSON.stringify(sessions), was);
  // Totals cleaned before the big blind's answers to other raises than 2.5 bb were left out lose those, and nothing a second time.
  const bb = (r, g) => at("d1", `f f f ${r} f`, [84, 0, 16], { l: 0, g });
  const three = { start: 4, play: play({}), hands: [bb("r3", "mistake"), bb("r2.5", "mistake"), bb("r2", "best")] };
  const old = { ...now, hands: 30, graded: 5, mistakes: 4, by: { best: 1, mistake: 4, blunder: 0 }, clean: 2 };
  assert.deepEqual(cleaned(old, [...sessions, three], { n: 6, kind: "mix" }), { ...old, graded: 3, mistakes: 3, ungraded: 5, by: { best: 0, mistake: 3, blunder: 0 }, clean: 7, rough: 3 });
  // Those from before the first player's first bet had a line of its own (LEAD), and hj-bb3 lost its grades (SHUT), lose both kinds, once.
  const flop = (k, o) => ({ t: 1, d: "play", k, s: 1, c: [0, 5], off: 0.001, ac: 0.015, a: 1, acts: ["x", "b1.81"], f: [99, 1], e: [1, 0.9], g: "inaccuracy", l: 0.1, pot: 5.5, x: { hand: "e1" }, ...o });
  const four = { start: 5, play: play({}), hands: [flop("f:f-f-f-r2.5-f-c:100:Kd8c5h|"), flop("f:f-r2.5-f-f-f-r10-c:100:Kd8c5h|0", { l: 4, pot: 20.5, g: "blunder" }), flop("f:f-f-f-r2.5-f-c:100:Kd8c5h|0", { l: 0.3 })] };
  const done = cleaned({ hands: 10, won: 0, evLost: 4.4, graded: 3, mistakes: 1, ungraded: 0, by: { inaccuracy: 2, blunder: 1 }, clean: 4 }, [four], { n: 6, kind: "mix" });
  assert.deepEqual([done.graded, done.ungraded, done.evLost, done.mistakes, done.by, done.clean], [1, 2, 0.3, 0, { inaccuracy: 1, blunder: 0 }, 7]);
  // A guess at another table is not taken off this one.
  assert.equal(cleaned({ ...stats, hands: 10, graded: 1, evLost: 2 }, [{ ...one, start: 9 }, two], { n: 6, kind: "mix" }).evLost, 2);
  assert.equal(cleaned(stats, sessions, { n: 4, kind: "mix" }).evLost, 7.5);
});

test("answers on streets that are not graded any more count no more and are shown as uncertain; the others stay", async () => {
  const { UNGRADED, noLonger } = await import("../../web/js/guessed-answers.js");
  const { DOUBT } = await import("../../web/js/multiway-lib.js");
  const { RIVERS } = await import("../../web/js/model.js"); // of today: older ones are looked up in the file first (test/multiway/steady.test.mjs)
  const shut = (s, n) => s === 1 || DOUBT.stored[s][n] === null; // flops with several players always are
  const mw = (id, s, more) => later(undefined, s, "BTN limps, SB calls, BB checks", { d: "mw-limp", k: `mw|${id}|${s - 1}.0`, x: undefined, rv: RIVERS, ...more });
  const hands = [mw("limp3-Kd8c5h", 1), mw("limp3-Kd8c5h", 2), mw("limp3-Kd8c5h", 3), mw("btn-sb-bb-Kd8c5h", 1), mw("limp3-9s8s6d", 1, { g: "best", l: 0 })];
  const was = JSON.stringify(hands);
  const gone = hands.map((a) => shut(a.s, 3));
  assert.ok(gone.includes(false), "one of them still counts");
  assert.deepEqual(hands.map(noLonger), gone);
  assert.deepEqual(kept(hands).map((a) => a.t), hands.filter((_, i) => !gone[i]).map((a) => a.t));
  assert.equal(JSON.stringify(hands), was, "nothing stored is touched");
  assert.equal(kept(hands, { all: true }).filter((a) => a.guess).length, gone.filter(Boolean).length, "the history still has them");
  assert.equal(analyse([{ start: 1, hands }]).hands, gone.filter((x) => !x).length);
  assert.equal(UNGRADED.grade, "unsure");
  // The same facing a bet, and with four players.
  for (const s of [1, 2, 3]) assert.equal(noLonger(mw("co-btn-sb-bb-Kd8c5h", s)), shut(s, 4), `four players, street ${s}`);
  assert.ok(!noLonger(mw("btn-bb-Kd8c5h", 1)));
  const bet = { acts: ["f", "c", "r9"] };
  assert.deepEqual([mw("btn-sb-bb-Kd8c5h", 1, bet), mw("co-btn-bb-4x-Kd8c5h", 1, bet), mw("bb-squeeze-9s8s6d", 1, bet), mw("btn-sb-bb-Kd8c5h", 2, bet), mw("btn-bb-Kd8c5h", 1, bet)].map(noLonger), [true, true, true, shut(2, 3), false]);
  assert.ok(!noLonger({ s: 1, k: "btn-bb-Kd8c5h|0.1", ...bet }), "two players");
  assert.ok(!noLonger(undefined) && !noLonger({ s: 0, k: "pf|f" }) && noLonger({ s: 0, k: "pf|c" }));
});
