// node --test trainer/test/playbook/playbook.test.mjs   The player's own plans: what is stored, which plan fits a spot, what it says about a hand,
// and how a check is counted and told. The flops themselves: stored.test.mjs (which count) and library.test.mjs (real ones).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards, drills, load, model, stop } from "../tutor/app.mjs";

const B = await load("playbook.js");
const C = await load("playbook-check.js");
const T = await load("tutor-tools.js");
const store = await load("store.js");
after(stop);

const every = (a) => Object.fromEntries(B.HANDS.map(([k]) => [k, a]));
const plan = (x) => ({ ...B.blank(6), does: every("small"), ...x });
const c = cards.parse;

test("a plan in words", () => {
  assert.equal(B.planSay(plan()), "Bet small with every hand.");
  assert.equal(B.planSay(plan({ does: { ...every("check"), strong: "big", draw: "small" } })), "Bet big with strong hands, bet small with draws, check with everything else.");
  assert.equal(B.planSay(plan({ does: { strong: "big", top: "big" } })), "Bet big with strong hands and top pairs.");
  assert.equal(B.planSay(plan({ does: {} })), "Nothing said yet.");
  assert.equal(B.planSay(plan({ street: "river", does: { strong: "big", top: "check", weak: "check", miss: "check" } })), "Bet big with strong hands, check with everything else.");
  assert.match(B.whereSay(plan({ hero: "BTN", foe: "BB", role: "raiser", side: "ip", flop: { high: "ace", suits: "rainbow" } })).join("; "), /^BTN against BB; you raised; you act last; ace-high flop, three suits; no bet yet$/);
});

test("flops and turn cards", () => {
  assert.deepEqual(B.flopKind(c("AsKd4c")), { high: "ace", suits: "rainbow", shape: "spread" });
  assert.deepEqual(B.flopKind(c("Jh9h8h")), { high: "low", suits: "mono", shape: "connected" });
  assert.deepEqual(B.flopKind(c("QhQc5h")), { high: "face", suits: "two", shape: "paired" });
  assert.deepEqual(B.turnKinds(c("Js8s3h"), c("As")[0]), ["flush", "over"]);
  assert.deepEqual(B.turnKinds(c("Js8s3h"), c("8d")[0]), ["pair"]);
  assert.deepEqual(B.turnKinds(c("Js8s3h"), c("2d")[0]), ["blank"]);
  assert.ok(!B.turnKinds(c("JsTd3h"), c("As")[0]).includes("flush"), "one card of a suit is no flush draw");
  assert.deepEqual(B.turnKinds(c("Ah7h2h"), c("9h")[0]), ["flush"], "a fourth heart does not change little");
  for (const [flop, card] of [["8h7c6d", "5s"], ["9h8c2d", "7s"], ["Jh9c3d", "Ts"], ["Ah5c4d", "3s"], ["8h8c7d", "6s"]]) assert.ok(B.turnKinds(c(flop), c(card)[0]).includes("straight"), `${card} on ${flop} brings straights`);
  for (const [flop, card] of [["8h7c6d", "2s"], ["Kh9c2d", "Ts"], ["Jh8c3d", "2d"]]) assert.deepEqual(B.turnKinds(c(flop), c(card)[0]), ["blank"], `${card} on ${flop} brings none, or one gutshot`);
});

test("seats are the same seat at tables of other sizes", () => {
  assert.equal(B.seatNo("UTG", 6), B.seatNo("LJ", 8));
  assert.equal(B.seatNo("CO", 6), B.seatNo("CO", 8));
  assert.notEqual(B.seatNo("UTG", 8), B.seatNo("UTG", 6));
  assert.equal(B.seatNo("BB", 6), B.seatNo("BB", 8));
  assert.equal(B.seatNo("LJ", 6), null);
});

const spot = { seats: 6, hero: "BTN", foe: "BB", role: "raiser", side: "ip", pot: "raised", players: 2, street: "flop", facing: "check", board: c("AsKd4c") };
test("which plan fits a spot", () => {
  const dry = plan({ hero: "BTN", flop: { high: "ace", suits: "rainbow", shape: "spread" }, id: "a" });
  const any = plan({ id: "b" });
  const other = plan({ hero: "CO", id: "c" });
  const many = plan({ players: 3, id: "d" });
  const flush = plan({ street: "turn", turn: "flush", id: "e" });
  assert.deepEqual(B.plansFor(spot, [any, other, dry, many, flush]).map((p) => p.id), ["a", "b"], "the more exact plan comes first");
  assert.deepEqual(B.plansFor({ ...spot, players: 3 }, [any, dry, many]).map((p) => p.id), ["d"]);
  assert.deepEqual(B.plansFor({ ...spot, facing: "bet" }, [any, dry]), []);
  const turn = { ...spot, street: "turn", board: c("Js8s3h4s") };
  assert.deepEqual(B.plansFor(turn, [flush]).length, 1);
  assert.deepEqual(B.plansFor({ ...turn, board: c("Js8s3h4d") }, [flush]).length, 0);
  assert.deepEqual(B.lookUp({ seat: "CO", n: 8, flop: { high: "low" } }, [dry, any, other]).map((p) => p.id), ["c", "b"], "another seat's plan does not come up");
  const from = B.planFrom(turn);
  assert.equal(from.turn, "flush");
  assert.ok(!from.board && !B.planSay(from).includes("Bet"), "a plan filled in from a hand says nothing yet");
  assert.ok(B.fits({ ...B.blank(6), ...from }, turn));
});

test("what is kept, and old or odd documents", () => {
  const u = B.savePlan(plan({ hero: "BTN", note: "  Fish call too much.  ", check: { sign: "of another plan" } }));
  const p = B.planOf(u);
  assert.equal(p.note, "Fish call too much.");
  assert.equal(p.check, undefined, "a result for another plan is not kept");
  assert.equal(store.get("meta", "playbook-" + u).kind, "playbook");
  assert.ok(B.keepCheck(u, { sign: B.signOf(p), how: "holds", flops: [], by: [], show: [] }));
  assert.equal(B.checkOf(B.planOf(u)).how, "holds");
  B.savePlan({ ...B.planOf(u), note: "Another word" });
  assert.equal(B.checkOf(B.planOf(u))?.how, "holds", "a note changes nothing about the check");
  B.savePlan({ ...B.planOf(u), does: every("big") });
  assert.equal(B.checkOf(B.planOf(u)), null, "a changed plan is untested again");
  assert.equal(B.keepCheck(u, { sign: B.signOf(p) }), false, "a check that comes late for a changed plan is dropped");
  const q = B.savePlan(plan({ hero: "CO" }));
  B.keepCheck(q, { sign: B.signOf(B.planOf(q)), how: "holds", flops: [], by: [], show: [] });
  for (const k of ["pokeyOpeners", "pokeyLate"]) {
    globalThis[k] = "on";
    try { assert.equal(B.checkOf(B.planOf(q)), null, "checked while other flops, turns and rivers had grades"); } finally { delete globalThis[k]; }
  }
  B.dropPlan(q);
  store.put("meta", "playbook-odd", { kind: "playbook", street: "moon", hero: "XX", does: { strong: "shove", top: "small", constructor: "small" }, flop: { high: 7 } });
  const odd = B.planOf("odd");
  assert.deepEqual([odd.street, odd.hero, odd.does, odd.flop], ["flop", undefined, { top: "small" }, undefined]);
  store.put("meta", "playbook-other", { kind: "note", when: 1 });
  store.put("meta", "plan", { kind: "plan" });
  assert.deepEqual(B.plans().map(B.uidOf).sort(), [u, "odd"].sort(), "the tutor's plan and notes are not in the playbook");
  B.dropPlan(u), B.dropPlan("odd"), store.remove("meta", "playbook-other");
  assert.equal(B.plans().length, 0);
});

test("nothing is checked where nothing is graded", async () => {
  for (const [x, re] of [[{ players: 3 }, /three or more/], [{ pot: "limped" }, /Limped/], [{ pot: "3bet" }, /re-raised/], [{ does: {} }, /Say what you do/], [{ hero: "BB", foe: "BTN", role: "raiser" }, /no reliable/]]) {
    const no = C.cannot(plan(x));
    assert.match(no, re);
    await assert.rejects(C.checkPlan(plan(x)), new RegExp(no.slice(0, 20)));
  }
  assert.equal(C.cannot(plan({ hero: "BTN", foe: "BB" })), "");
  assert.equal(drills.planReach(plan({ players: 3 })), "none");
  assert.equal(drills.planReach(plan({ pot: "3bet" })), "rough");
  assert.equal(C.verdict(plan(), null).head, "Not checked yet");
  assert.match(C.planFacts(plan({ note: "Fish never fold" })), /Not tested yet.*opinion the solver has not checked: "Fish never fold"/);
  assert.match(C.planFacts(plan({ players: 3 })), /Not tested. Can't check/);
});

/** A made-up flop: every hand twice, one play right by a wide margin. */
const deal = (hole, best, loss = 1) => ({ w: 0.5, d: { kind: "postflop", key: "f:x|0", street: 1, board: c("AsKd4c"), pot: 5.5, toCall: 0, seats: [{ stack: 97.5, bet: 0 }, { stack: 97.5, bet: 0 }], hero: { seat: 1, cards: c(hole) },
  acts: [{ t: "x" }, { t: "b", to: 1.8 }, { t: "b", to: 4.1 }], freq: [0, 1, 2].map((i) => +(i === best)), ev: [0, 1, 2].map((i) => (i === best ? 5 : 5 - loss)), view: { exploit: 0.001, rare: 1 }, exploit: 0.001 } });
test("the count and its words", () => {
  const p = plan();
  const run = (l, n = 6) => { const t = C.begin(); for (let i = 0; i < n; i++) C.count(t, p, { board: "AsKd4c", all: l }); return C.sumUp(t, p); };
  const good = run([deal("AhQh", 1), deal("7h6h", 1)]);
  assert.deepEqual([good.how, good.right, good.cost, good.unsure, good.silent], ["holds", 1, 0, 0, 0]);
  const bad = run([deal("AhQh", 0), deal("7h6h", 1)]);
  assert.equal(bad.how, "loses");
  assert.equal(bad.right, 0.5);
  assert.ok(Math.abs(bad.bb - 0.5) < 1e-6, "half the hands lose 1 bb");
  assert.equal(bad.by.find((x) => x.h === "top").better, "check");
  assert.equal(bad.by.find((x) => x.h === "miss").better, undefined);
  const v = C.verdict(p, bad);
  assert.equal(v.head, "This plan loses money");
  assert.match(v.lines.join(" "), /Right in 5 of 10 hands on 6 flops\. It goes wrong with top pairs\..*0\.50 bb.*With top pairs, checking is better than betting small/);
  assert.equal(run([deal("AhQh", 1), deal("7h6h", 1)], 5).how, "few", "five flops prove nothing, however well they went");
  assert.doesNotMatch(C.verdict(p, run([deal("AhQh", 1)], 1)).head, /holds|right/i);
  // A right play that costs too little to tell counts for nothing either way.
  const tie = run([deal("AhQh", 0, 0.02), deal("7h6h", 1)]);
  assert.equal(tie.how !== "loses", true);
  // Flops that say different things: where another draw of them could turn the verdict there is none.
  const mixed = (n, of) => { const t = C.begin(); for (let i = 0; i < n; i++) C.count(t, p, { board: "AsKd4c", all: [deal("AhQh", i % of ? 1 : 0, 0.7), deal("7h6h", 1)] }); return C.sumUp(t, p); };
  const open = mixed(24, 6);
  assert.equal(open.how, "unsure", `${open.sure}`);
  const w = C.verdict(p, open);
  assert.match(w.head + w.lines.join(" "), /^Not enough flops to be sure.*on 24 flops.*could be a different one/);
  assert.doesNotMatch(w.lines.join(" "), /goes wrong|is better than/);
  assert.equal(run([deal("AhQh", 1), deal("7h6h", 1)], 24).sure, 1);
  assert.match(C.verdict(p, { ...good, only: 6 }).lines.join(" "), /Only 6 of our solved flops fit this plan, and all of them were looked at/);
  // Silent about a kind of hand: said, and not counted as right.
  const half = { ...p, does: { miss: "small" } };
  const t = C.begin();
  for (let i = 0; i < 6; i++) C.count(t, half, { board: "x", all: [deal("AhQh", 0), deal("7h6h", 1)] });
  const s = C.sumUp(t, half);
  assert.equal(s.silent, 0.5);
  assert.match(C.verdict(half, s).lines.join(" "), /says nothing about some kinds of hands/);
});
/** The same on a stored flop, whose sizes are not reliable (roughSizes in model.js). */
const oneRiver = (x) => ({ ...x, d: { ...x.d, view: { ...x.d.view, close: 0.01 } } });
test("stored flops: sizes are not judged, and that is said", () => {
  const p = plan();
  const run = (l, q = p) => { const t = C.begin(true); for (let i = 0; i < 6; i++) C.count(t, q, { board: "AsKd4c", all: l.map(oneRiver) }); return C.sumUp(t, q); };
  // The solver bets big, the plan bets small: both are a bet.
  const s = run([deal("AhQh", 2), deal("7h6h", 2)]);
  assert.deepEqual([s.right, s.coarse, s.by.map((x) => x.act), s.by.some((x) => x.better)], [1, true, ["bet", "bet"], false]);
  const v = C.verdict(p, s);
  assert.notEqual(v.head, "Your plan holds", "the sizes in it were not tested");
  assert.match(v.lines.join(" "), /not yet which size is best.*both counted as/);
  // Checking what should be bet is still wrong, and "bet" is the better play, of no size.
  const q = plan({ does: every("check") });
  const bad = run([deal("AhQh", 2), deal("7h6h", 1)], q);
  assert.deepEqual([bad.how, bad.by[0].better], ["loses", "bet"]);
  const w = C.verdict(q, bad).lines.join(" ");
  assert.match(w, /betting is better than checking/);
  assert.doesNotMatch(w, /small|big|size/, "nothing about sizes to a plan without one");
  // A seldom play that loses little has no grade there: neither right nor wrong.
  const near = run([deal("AhQh", 2, 0.03), deal("7h6h", 1)], plan({ does: { ...every("check"), miss: "bet" } }));
  assert.equal(near.unsure, 0.5);
  // Under an answer: following and being right, without a word about the size being right.
  const d = oneRiver(deal("AhQh", 2)).d;
  const say = (i) => B.besideThePlan({ d, i, g: model.grade(d, i), a: {} }, p);
  assert.deepEqual([say(1).did, say(1).text], [true, "To bet was right here. How much is not judged on this flop."]);
  assert.deepEqual([say(2).did, say(2).text], [false, "It says bet small. To bet was right here. How much is not judged on this flop."]);
  assert.doesNotMatch(say(0).text, /33%|75%|small/);
});

test("a line the solver seldom takes is not graded, so it does not speak for a plan", () => {
  const p = plan();
  const t = C.begin();
  const odd = deal("AhQh", 1);
  odd.d.view.rare = 0.01;
  for (let i = 0; i < 6; i++) C.count(t, p, { board: "x", all: [odd] });
  const s = C.sumUp(t, p);
  assert.deepEqual([s.how, s.unsure], ["few", 1]);
  assert.doesNotMatch(C.verdict(p, s).head, /holds|right/i);
});

test("following the plan and being right are two things", () => {
  const p = plan({ does: { ...every("check"), top: "small" } });
  const say = (d, i, sm) => B.besideThePlan({ d, i, g: model.grade(d, i, { simple: sm }), a: { ...(sm && { sm: 1 }) } }, p);
  const [a, b] = [deal("AhQh", 1).d, deal("AhQh", 0).d];
  assert.deepEqual([say(a, 1).did, say(a, 1).text], [true, "And the play was right."]);
  assert.deepEqual([say(b, 1).did, say(b, 1).text], [true, "But the plan is wrong for this hand."]);
  assert.match(say(a, 0).text, /and that was right/);
  assert.match(say(b, 0).text, /did well to leave it/);
  assert.equal(say(a, 2, true).did, true, "without sizes any bet follows a plan to bet");
  assert.equal(say(a, 2).did, false);
  assert.equal(B.besideThePlan({ d: a, i: 1, g: model.grade(a, 1), a: {} }, { ...p, does: { miss: "check" } }), null, "silent about this hand");
  assert.match(B.besideThePlan({ d: a, i: 1, g: model.grade(a, 1), a: {} }, { ...p, pot: "3bet" }).text, /too rough in this kind of pot/);
  assert.equal(B.runSay([{ a: { pf: 1 }, g: { grade: "best", score: 100 } }, { a: { pf: 0 }, g: { grade: "blunder", score: 0 } }, { a: {}, g: { grade: "best", score: 100 } }]), "You followed your plan in 1 of 2 hands: 1 of 1 right. When you left it: 0 of 1 right.");
});

test("the tutor sees the plans", async () => {
  assert.equal(T.playbookTool(), null, "nothing to look up without plans");
  const u = B.savePlan(plan({ hero: "BTN", note: "They call too much" }));
  const r = await T.playbookTool().execute();
  assert.match(r.plans[0], /^BTN, .*Bet small with every hand\. Not tested yet: do not call it right.*They call too much/);
  const d = { ...deal("AhQh", 1).d, seats: ["SB", "BB", "UTG", "HJ", "CO", "BTN"].map((name, i) => ({ name, folded: ![1, 5].includes(i) })), hero: { seat: 5, cards: c("AhQh") }, history: ["UTG folds", "BTN raises to 2.5", "BB calls", "Flop A\u2660 K\u2666 4\u2663", "BB checks"] };
  assert.match((await T.planLines(d))[0], /plan of their own for this spot/);
  assert.deepEqual(await T.planLines({ ...d, history: [...d.history.slice(0, 1), "CO raises to 2.5", "BTN raises to 8", ...d.history.slice(2)] }), [], "not in a re-raised pot");
  B.dropPlan(u);
});

test("a verdict never says more than ten of ten, and says apart what the plan leaves out and what could not be tried", () => {
  const none = { sign: "", t: 0, flops: Array(6).fill("AsKd4c"), how: "few", unsure: 1, silent: 0, right: 0, cost: 0, bb: 0, by: [], show: [] };
  assert.match(C.verdict(plan(), none).lines.join(" "), /(^| )10 of 10 hands could not be graded/);
  // Facing a raise with nothing left but fold and call: "raise" cannot be done, which is not the same as saying nothing.
  const p = plan({ facing: "raise", does: { ...every("fold"), strong: "raise" } });
  const d = { street: 1, board: c("Ks8d3h"), key: "x|1.2", pot: 20, toCall: 6, acts: [{ t: "f" }, { t: "c" }], freq: [0, 1], ev: [0, 5], seats: [{ name: "BTN", stack: 80 }], hero: { seat: 0, cards: c("8s8h") }, view: {} };
  const t = C.count(C.begin(), p, { board: "Ks8d3h", all: [{ d, w: 1 }] });
  const r = C.sumUp(t, p);
  assert.deepEqual([r.silent, r.none], [0, 1]);
  const said = C.verdict(p, r).lines.join(" ");
  assert.ok(/would raise once more were not tested/.test(said) && !/says nothing/.test(said), said);
});
