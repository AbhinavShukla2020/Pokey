// A hand the player saved, walked through: it stops at their own decisions only, the solver's answer stands beside what they did,
// amounts are in the money of the hand, estimates are never called mistakes, and the card says how rough an answer is.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, load, stop } from "./app.mjs";

const { PLAYED, STOP_IT, endData, playedAsk, playedChips, stepData, stepSay } = await load("tutor-played.js");
const { HandSolve } = await load("hand-solve.js");
const H = await load("hand.js");
const { actions, blank, fromHistory } = H;
const { readHands } = await load("hhparse.js");
const { readMark } = await load("tutor-marks.js");
after(stop);

const chatOf = (hand, solve) => ({ versions: hand ? [{ hand, solve }] : undefined, turns: [] });
const say = (chat, text) => {
  chat.turns.push({ role: "user", text });
  const r = playedAsk(text, chat);
  if (r) chat.turns.push({ role: "assistant", text: r.text });
  return r?.text ?? null;
};
// SB opens, folds to a 3-bet: two decisions before the flop.
const HAND = () => blank({ n: 6, hero: 0, cards: C.parse("Ah6h"), board: [], stacks: Array(6).fill(100), acts: ["f", "f", "f", "f", "r3", "r9", "f"], sb: 1, bb: 2, cur: "$" });

test("the walk stops at the player's own decisions and ends with the whole hand", async () => {
  const hand = HAND();
  const s = new HandSolve(hand);
  const chat = chatOf(hand, s);
  assert.equal(s.spots.length, actions(hand).filter((a) => a.mine).length);
  assert.equal(playedChips(chat), null);
  assert.match(say(chat, PLAYED), /^You had two decisions.*\[\[played n="1"\]\]$/s);
  assert.equal(playedChips(chat)[0], "Go on");
  assert.match(say(chat, "Go on"), /^\[\[played n="2"\]\]$/);
  assert.equal(playedChips(chat)[0], "Show the whole hand");
  assert.equal(say(chat, "Why is this right?"), null, "a question goes to the tutor");
  assert.match(say(chat, "Show the whole hand"), /n="end"/);
  assert.equal(playedChips(chat)[0], "What should I take from this hand?");
  assert.equal(playedChips(chat, true), null, "nothing to ask without Claude");
  assert.equal(say(chat, "go on"), null);
  say(chat, "Walk me through this hand again");
  assert.match(say(chat, STOP_IT), /n="end"/);
});

test("what it understands, with and without a hand on the table", () => {
  const plain = chatOf(null);
  for (const t of [PLAYED, "walk me through my last hand", "Can you go through the hand I just played?", "review my saved hand"]) assert.match(say(plain, t), /\[\[played\]\]/, t);
  for (const t of ["Walk me through a whole hand", "go on", "How should I play this hand?", "walk me through this hand"]) assert.equal(say(chatOf(null), t), null, t);
  assert.equal(say(chatOf(HAND(), new HandSolve(HAND())), "Go through the whole hand with me"), null, "that one is for Claude to put in words");
  assert.equal(readMark('played n="2"').kind, "played");
});

test("the solver's answer beside what the player did, with the reason and how rough it is", async () => {
  const hand = HAND();
  const s = new HandSolve(hand);
  await s.run();
  const [open, fold] = await Promise.all(s.spots.map((x, i) => stepData(x, hand, i + 1, 2)));
  assert.equal(open.did, "Raise to $6");
  assert.equal(fold.did, "Fold");
  assert.equal(fold.call, "$12");
  assert.ok(fold.h.includes("SB raises to $6") && fold.h.includes("BB raises to $18"), fold.h.join());
  assert.ok(fold.l.includes("Call") && fold.l.some((t) => /^Raise to \$/.test(t)), fold.l.join());
  assert.equal(fold.fr[fold.a], fold.fr[fold.l.indexOf("Fold")]);
  assert.match(open.rough, /^For the small blind when everybody folds to it, .* nothing is graded here\.$/);
  assert.match(fold.rough, /^Blind against blind before the flop, .* nothing is graded here\.$/);
  assert.doesNotMatch([...fold.lines, fold.tip].join(" "), /%/, "reasons in words, figures one tap away");
  assert.match(fold.lines.join(" "), /^Take this answer as uncertain\..*nothing is graded here/, "not called right or wrong");
  assert.doesNotMatch([...fold.lines, fold.tip].join(" "), /no mistake|is a (big )?mistake/);
  assert.match(fold.nums.join(" "), /equity is not all won/i, "more equity than the price, yet folding is normal");
  assert.doesNotMatch(fold.tip, /^Compare your equity/);
  assert.match(stepSay(fold), /The player: fold\. Solver: .* How exact: .*only a rough guide/);
  const e = endData(chatOf(hand, s));
  assert.deepEqual(e.rows.map((r) => r.did), ["Raise to $6", "Fold"]);
});

test("three players on a flop: an estimate, not graded, never a mistake", async () => {
  const hand = blank({ n: 6, hero: 1, cards: C.parse("Th9h"), board: C.parse("Kh8c5h"), stacks: Array(6).fill(100), acts: ["f", "f", "f", "r2.5", "c", "c", "x", "x", "b4", "f", "f"], sb: 1, bb: 2, cur: "$" });
  const s = new HandSolve(hand);
  const x = s.spots.at(-1);
  // The engine's answer is stood in for: only what is said about it is looked at.
  Object.assign(x, { state: "done", from: "sampled", players: 3, spread: 0.05, equity: 0.42, need: 0.26, doubt: true, holds: [], chosen: 0, g: { grade: "blunder", loss: 1, share: 0.1, score: 0 },
    d: { acts: [{ t: "f" }, { t: "c" }], freq: [0.7, 0.3], ev: null, estimate: true, view: null, street: 1 } });
  const q = await stepData(x, hand, 2, 2);
  assert.equal(q.est, 1);
  assert.equal(q.loss, null);
  assert.equal(q.ev, null);
  assert.equal(q.v.text, "No clear answer");
  assert.match(q.rough, /^Three players on the flop: a rough estimate\. It is not graded/);
  // In words first, the same figures under "The numbers".
  assert.equal(q.lines.join(" "), "Against everyone still in, your hand wins about two times in five by a rough count. The price asks for about one time in four, so the price alone would allow a call, but more bets can follow and you often have to give up before the end.");
  assert.doesNotMatch([...q.lines, q.tip].join(" "), /%|equity/);
  assert.match(q.nums[0], /42% equity against everyone still in at once, and a call needs 26%\. An equal share would be 33%/);
  assert.match(q.nums[1], /equity is not all won/);
  const e = endData(chatOf(hand, s)).rows.at(-1);
  assert.ok(e.est && e.loss === null && !/mistake|blunder/i.test(e.result));
});

test("a hand in money is told in its money throughout, one in big blinds in big blinds", async () => {
  const at = async (cur, bb, acts = ["f", "f", "f", "f", "r3", "r9", "f"]) => {
    const hand = { ...HAND(), acts, bb, sb: bb / 2, cur };
    const s = new HandSolve(hand);
    await s.run();
    return { hand, s, q: await stepData(s.spots[1], hand, 2, 2) };
  };
  const { hand, s, q } = await at("$", 400);
  assert.deepEqual(q.unit, { cur: "$", bb: 400 });
  assert.doesNotMatch([...q.lines, ...q.nums, q.tip, q.note, ...q.l].join(" "), /\d bb\b|(?:raise|bet)s?(?: to)? \d/i);
  s.spots[1].g = { grade: "mistake", loss: 0.4, share: 0.1, score: 30 };
  assert.match(endData(chatOf(hand, s)).worst, /, about \$160\.$/);
  const plain = await at("", 1);
  assert.equal(plain.q.unit, undefined);
  assert.equal(H.worth(plain.hand, -0.4), "\u22120.40 bb");
  assert.equal(H.worth({ cur: "\u20ac", bb: 0.02 }, 0.1), "under \u20ac0.01");
  assert.equal(H.worth(hand, -1.5), "\u2212$600");
});

test("a pasted history becomes such a hand", async () => {
  const text = await (await import("node:fs/promises")).readFile(new URL("../hh/sample.txt", import.meta.url), "utf8").catch(() => null);
  if (!text) return;
  const hands = readHands(text).hands.map(fromHistory).filter((r) => r.hand);
  assert.ok(hands.length > 0);
  for (const { hand } of hands) assert.equal(new HandSolve(hand).spots.length, actions(hand).filter((a) => a.mine).length);
});
