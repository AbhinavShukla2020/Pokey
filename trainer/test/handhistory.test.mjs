// node --test trainer/test/handhistory.test.mjs   Reads made-up hand histories and checks them against the real engine.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readHands, states, uncalled, judgePreflop, lineTo, headsUp, spotName, unsuited, shape, spread, flopDistance, nearest } from "../web/js/hhparse.js";
import { parse, names } from "../web/js/cards.js";
import { install } from "./core/shim.mjs";

install(); // the chart is read as a page reads it
const { loadTsolver, standardised } = await import("../web/js/tsolver.js");
await loadTsolver();

const dir = new URL("../web/data/", import.meta.url);
const x = (await WebAssembly.instantiate(fs.readFileSync(new URL("engine.wasm", dir)), { env: { now_ms: () => performance.now() } })).instance.exports;
const put = (b) => {
  const p = x.alloc(b.length);
  new Uint8Array(x.memory.buffer, p, b.length).set(b);
  return p;
};
const pre = fs.readFileSync(new URL("preflop.bin", dir));
assert.ok(x.load(put(pre), pre.length));
const call = (req) => {
  const b = new TextEncoder().encode(JSON.stringify(req));
  const r = BigInt.asUintN(64, x.call(put(b), b.length));
  return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, Number(r >> 32n), Number(r & 0xffffffffn))));
};
const preflop = async (line, opt) => call({ op: "preflop", line, ...opt });

const one = (t) => {
  const r = readHands(t);
  assert.deepEqual(r.skipped, []);
  assert.equal(r.hands.length, 1);
  return r.hands[0];
};

// 6-max PokerStars, button is seat 4, hero in the big blind, single raised pot to the river.
const SRP = `PokerStars Zoom Hand #240000000001:  Hold'em No Limit ($0.05/$0.10) - 2026/11/02 19:03:11 ET
Table 'Aludra' 6-max Seat #4 is the button
Seat 1: river (rat): 1 ($10 in chips)
Seat 2: Villain_Two ($12.35 in chips)
Seat 3: x3 ($10.05 in chips)
Seat 4: button boy ($23.10 in chips)
Seat 5: sm all ($4 in chips)
Seat 6: MyName ($10 in chips)
sm all: posts small blind $0.05
MyName: posts big blind $0.10
*** HOLE CARDS ***
Dealt to MyName [Kh 9h]
river (rat): 1: folds
Villain_Two: folds
x3: folds
button boy: raises $0.15 to $0.25
sm all: folds
MyName: calls $0.15
*** FLOP *** [Kd 8c 5h]
MyName: checks
button boy: bets $0.18
MyName: calls $0.18
*** TURN *** [Kd 8c 5h] [2s]
MyName: checks
button boy: bets $0.70
MyName: calls $0.70
*** RIVER *** [Kd 8c 5h 2s] [Jd]
MyName: checks
button boy: checks
*** SHOW DOWN ***
MyName: shows [Kh 9h] (a pair of Kings)
button boy: mucks hand
MyName collected $2.20 from pot
*** SUMMARY ***
Total pot $2.31 | Rake $0.11
Board [Kd 8c 5h 2s Jd]
Seat 4: button boy (button) mucked [As 8s]
Seat 6: MyName (big blind) showed [Kh 9h] and won ($2.20) with a pair of Kings
`;

// GGPoker: hero on the button squeezes nobody, 3-bets the cutoff, uncalled bet comes back.
const THREEBET = `Poker Hand #RC1234567890: Hold'em No Limit ($0.02/$0.05) - 2026/12/01 08:14:59
Table 'RushAndCash777' 6-max Seat #1 is the button
Seat 1: Hero ($5.13 in chips)
Seat 2: 9f8e7d6c ($5 in chips)
Seat 3: ab12cd34 ($7.41 in chips)
Seat 4: 11aa22bb ($5 in chips)
Seat 5: 33cc44dd ($1,000.55 in chips)
Seat 6: 55ee66ff ($5.05 in chips)
9f8e7d6c: posts small blind $0.02
ab12cd34: posts big blind $0.05
*** HOLE CARDS ***
Dealt to Hero [Ac As]
Dealt to 9f8e7d6c 
Dealt to ab12cd34 
Dealt to 11aa22bb 
Dealt to 33cc44dd 
Dealt to 55ee66ff 
11aa22bb: folds
33cc44dd: folds
55ee66ff: raises $0.08 to $0.13
Hero: raises $0.27 to $0.4
9f8e7d6c: folds
ab12cd34: folds
55ee66ff: folds
Uncalled bet ($0.27) returned to Hero
*** SHOWDOWN ***
Hero collected $0.33 from pot
*** SUMMARY ***
Total pot $0.33 | Rake $0 | Jackpot $0 | Bingo $0 | Fortune $0 | Tax $0
Seat 1: Hero (button) collected ($0.33)
`;

// Limped pot from the small blind, blind against blind.
const LIMP = `PokerStars Hand #240000000003:  Hold'em No Limit (\u20AC0.05/\u20AC0.10 EUR) - 2026/11/02 19:10:11 CET [2026/11/02 13:10:11 ET]
Table 'Ob II' 6-max Seat #2 is the button
Seat 1: a ($10 in chips)
Seat 2: b ($10 in chips)
Seat 3: me ($10 in chips)
Seat 5: d ($10 in chips)
Seat 6: idle ($10 in chips) is sitting out
me: posts small blind \u20AC0.05
d: posts big blind \u20AC0.10
*** HOLE CARDS ***
Dealt to me [7h 6h]
a: folds
b: folds
me: calls \u20AC0.05
d: checks
*** FLOP *** [Kd 7s 3c]
me: checks
d: checks
*** TURN *** [Kd 7s 3c] [Ah]
me: checks
d: bets \u20AC0.10
me: folds
Uncalled bet (\u20AC0.10) returned to d
d collected \u20AC0.20 from pot
*** SUMMARY ***
Total pot \u20AC0.20 | Rake \u20AC0
Seat 3: me (small blind) folded on the Turn
`;

// Heads-up, all-in preflop with a short call.
const HUJAM = `PokerStars Hand #240000000004:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/11/03 01:10:11 ET
Table 'Zeta' 2-max Seat #2 is the button
Seat 1: Foe ($3.50 in chips)
Seat 2: me ($10 in chips)
me: posts small blind $0.05
Foe: posts big blind $0.10
*** HOLE CARDS ***
Dealt to me [Qs Qd]
me: raises $0.15 to $0.25
Foe: raises $3.25 to $3.50 and is all-in
me: calls $3.25
*** FLOP *** [2c 7d 9h]
*** TURN *** [2c 7d 9h] [Ts]
*** RIVER *** [2c 7d 9h Ts] [3s]
*** SHOW DOWN ***
Foe: shows [Ah Kc] (high card Ace)
me: shows [Qs Qd] (a pair of Queens)
me collected $6.65 from pot
*** SUMMARY ***
Total pot $7 | Rake $0.35
Board [2c 7d 9h Ts 3s]
`;

// Open limp, isolation raise, three players see a flop.
const MULTI = `Poker Hand #HD99: Hold'em No Limit ($0.10/$0.25) - 2026/12/03 18:14:59
Table 'NLHWhite12' 6-max Seat #3 is the button
Seat 1: p1 ($25 in chips)
Seat 2: Hero ($25 in chips)
Seat 3: p3 ($25 in chips)
Seat 4: p4 ($25 in chips)
Seat 5: p5 ($25 in chips)
Seat 6: p6 ($25 in chips)
p4: posts small blind $0.1
p5: posts big blind $0.25
*** HOLE CARDS ***
Dealt to Hero [Ad Qc]
p6: calls $0.25
p1: folds
Hero: raises $1 to $1.25
p3: folds
p4: folds
p5: calls $1
p6: calls $1
*** FLOP *** [Qh 8d 3s]
p5: checks
p6: checks
Hero: bets $2
p5: folds
p6: raises $21.75 to $23.75 and is all-in
Hero: calls $21.75 and is all-in
*** FIRST TURN *** [Qh 8d 3s] [4c]
*** FIRST RIVER *** [Qh 8d 3s 4c] [5c]
*** SECOND TURN *** [Qh 8d 3s] [8c]
*** SECOND RIVER *** [Qh 8d 3s 8c] [8s]
*** SHOWDOWN ***
p6: shows [Kc Qd]
Hero: shows [Ad Qc]
Hero collected $25 from pot
Hero collected $25 from pot
*** SUMMARY ***
Total pot $51.35 | Rake $1.35
`;

test("PokerStars single raised pot, odd screen names", async () => {
  const h = one(SRP);
  assert.equal(h.site, "PokerStars");
  assert.equal(h.n, 6);
  assert.equal(h.hero, 1);
  assert.deepEqual(h.stacks, [40, 100, 100, 123.5, 100.5, 231]);
  assert.equal(names(h.board), "Kd8c5h2sJd");
  assert.deepEqual(lineTo(h), ["f", "f", "f", "r2.5", "f", "c"]);
  assert.equal(h.net, 22 - 2.5 - 1.8 - 7);
  assert.deepEqual(h.shown, { 5: parse("As8s") });
  assert.equal(JSON.stringify(h).match(/rat|Villain|MyName|button boy|sm all|x3/), null);
  const st = states(h);
  assert.equal(st.at(-1).pot, 23.1); // 2.31 in the summary
  assert.equal(st[6].street, 1);
  assert.equal(st[6].pot, 5.5);
  assert.equal(st[7].seats[5].name, "BTN");
  const i = h.acts.findIndex((a) => a.p === h.hero);
  assert.equal(spotName(h, i), "BB facing a raise from BTN");
  const j = await judgePreflop(h, i, preflop);
  assert.equal(j.decision.pot, 4);
  assert.equal(j.decision.toCall, 1.5);
  assert.equal(j.decision.acts[j.chosen].t, "c");
  // TSolver's chart has 100 bb in front of everybody, and here they have 40 to 231: no grade, and the reason is the stacks and not the raise.
  assert.deepEqual([j.grade.grade, j.grade.alone], ["unsure", "uneven"]);
  const even = await judgePreflop({ ...h, stacks: h.stacks.map(() => 100) }, i, async (line, opt) => standardised(await preflop(line, opt), line));
  assert.ok(["best", "good"].includes(even.grade.grade));
  const hu = headsUp(h);
  assert.deepEqual([hu.oop, hu.ip, hu.me], [1, 5, 0]);
  assert.deepEqual(hu.start(2), { pot: 9.1, stacks: [95.7, 226.7] });
  assert.deepEqual(hu.start(3), { pot: 23.1, stacks: [88.7, 219.7] });
});

test("GGPoker 3-bet, uncalled bet, thousands separator, 0.02/0.05 blinds", async () => {
  const h = one(THREEBET);
  assert.equal(h.site, "GGPoker");
  assert.equal(h.hero, 5);
  assert.equal(h.stacks[3], 20011);
  assert.deepEqual(h.posts, [{ p: 0, x: 0.4 }, { p: 1, x: 1 }]);
  assert.deepEqual(lineTo(h, 3), ["f", "f", "r2.6"]);
  assert.equal(h.net, 4);
  const j = await judgePreflop(h, 3, preflop);
  assert.equal(j.decision.acts[j.chosen].t, "r");
  assert.ok(j.decision.freq[j.chosen] > 0.8);
  assert.equal(headsUp(h).why, "The hand ended before the flop.");
});

test("limped pot at a 4-handed table with a player sitting out", async () => {
  const h = one(LIMP);
  assert.equal(h.cur, "\u20AC");
  assert.equal(h.n, 4);
  assert.equal(h.hero, 0);
  assert.deepEqual(lineTo(h), ["f", "f", "c", "x"]);
  assert.equal(h.net, -1);
  const j = await judgePreflop(h, 2, preflop);
  assert.equal(j.decision.acts[j.chosen].t, "c");
  assert.equal(j.decision.seats.length, 4);
  const over = await preflop(lineTo(h), { stacks: h.stacks });
  assert.ok(over.over);
  assert.equal(over.pot, 2);
  assert.equal(shape(lineTo(h), 4), "ffffcx");
});

test("heads-up all-in, blinds the right way round", async () => {
  const h = one(HUJAM);
  assert.equal(h.n, 2);
  assert.equal(h.hero, 1); // the button posts the small blind
  assert.deepEqual(lineTo(h), ["r2.5", "a", "c"]);
  assert.equal(h.net, 31.5);
  const st = states(h);
  assert.equal(st.at(-1).board.length, 5);
  assert.equal(st.at(-1).pot, 70);
  // 35 bb over a 2.5 bb open is outside the training, and that is said; the price is still given.
  const j = await judgePreflop(h, 2, preflop);
  assert.match(j.why, /not trained/);
  assert.ok(Math.abs(j.need - 32.5 / 70) < 1e-9);
  const short = one(HUJAM.replace("($3.50 in", "($2.50 in").replace("$3.25 to $3.50", "$2.25 to $2.50").replace("calls $3.25", "calls $2.25"));
  const k = await judgePreflop(short, 2, preflop);
  assert.equal(k.decision.acts[k.chosen].t, "c");
  assert.ok(k.decision.freq[k.chosen] > 0.9);
});

test("limper, isolation raise, multiway all-in run twice", async () => {
  const h = one(MULTI);
  assert.equal(h.hero, 4);
  assert.ok(h.notes.includes("run twice"));
  assert.equal(names(h.board), "Qh8d3s4c5c");
  assert.equal(h.net, 100);
  assert.deepEqual(lineTo(h, 2), ["c", "f"]);
  const j = await judgePreflop(h, 2, preflop);
  assert.equal(spotName(h, 2), "CO after a limp");
  assert.equal(j.decision.acts[j.chosen].t, "r");
  assert.match(headsUp(h).why, /3 players/);
});

test("open-limping is named, not lost, and has no verdict by a chart that has no limp", async () => {
  const h = one(MULTI.replace("Dealt to Hero [Ad Qc]", "Dealt to p6 [Ad Qc]").replace(/Hero: shows.*\n/, ""));
  assert.equal(h.hero, 2);
  const j = await judgePreflop(h, 0, preflop);
  assert.ok(j.decision.openLimp);
  assert.equal(j.decision.acts[j.chosen].t, "c");
  assert.equal(j.decision.freq.length, j.decision.acts.length);
  assert.equal(j.grade.grade, "unsure");
  globalThis.pokeyTsolver = "off"; // by our own charts it is wrong
  try { assert.ok(["mistake", "blunder"].includes((await judgePreflop(h, 0, preflop)).grade.grade)); } finally { delete globalThis.pokeyTsolver; }
});

test("an open to 5 bb is judged by the chart for big opens", async () => {
  const h = one(made(6, "As Ah", ["player4: folds", "player5: folds", "player6: raises $0.40 to $0.50", "player1: folds", "player2: folds", "player3: folds"]));
  const j = await judgePreflop(h, mineAt(h), preflop);
  assert.ok(j.decision.acts[j.chosen].to > 3.5, JSON.stringify(j.decision.acts));
  assert.equal(j.size, null);
});

test("at eight seats a line is compared with the library once the first two have folded", () => {
  assert.equal(shape(["f", "f", "f", "f", "f", "r2.5", "f", "c"], 8), shape(["f", "f", "f", "r2.5", "f", "c"]));
  assert.equal(shape(["f", "c", "f", "f", "f", "r2.5", "f", "c"], 8), "7:cfffrfc", "a line of seven seats, like none of six");
});

test("odd sizes are matched and pointed out", async () => {
  const h = one(THREEBET.replace("Hero: raises $0.27 to $0.4", "Hero: raises $0.87 to $1").replace("($0.27) returned", "($0.87) returned"));
  const j = await judgePreflop(h, 3, preflop);
  assert.deepEqual(j.size.yours, 20);
  assert.equal(nearest([{ t: "f" }, { t: "c" }, { t: "r", to: 8 }, { t: "r", to: 100, allin: true }], { t: "r", to: 20 }), 2);
});

test("many hands at once, duplicates and unsupported hands reported", () => {
  const nine = SRP.replace("240000000001", "777").replace("Seat 6: MyName", "Seat 7: g7 ($10 in chips)\nSeat 6: MyName").replace("river (rat): 1: folds", "g7: folds\nriver (rat): 1: folds");
  const plo = SRP.replace("240000000001", "778").replace("Hold'em No Limit", "Omaha Pot Limit");
  const ante = SRP.replace("240000000001", "779").replace("sm all: posts small", "x3: posts the ante $0.02\nsm all: posts small");
  const r = readHands([SRP, "\n\n", THREEBET, LIMP.replace(/\n/g, "\r\n"), SRP, nine, plo, ante].join("\n\n"));
  assert.equal(r.hands.length, 4);
  assert.deepEqual(r.skipped.map((s) => s.id), ["777", "778"]);
  assert.match(r.skipped[0].why, /7 or more/);
  assert.match(r.skipped[1].why, /no-limit/);
  assert.match(unsuited(r.hands[3]), /ante/);
});

test("malformed text never throws and never invents a hand", () => {
  for (const t of ["", "hello", "PokerStars Hand #1: Hold'em No Limit", SRP.slice(0, 300), "Poker Hand #X: Hold'em No Limit ($0/$0) - 2026/01/01", null, undefined, "\u0000\uFFFF"]) {
    const r = readHands(t);
    assert.equal(r.hands.length, 0, String(t).slice(0, 40));
  }
  const bad = [
    [/Seat #4 is the button/, "", /button/],
    [/Dealt to MyName .*/, "", /Your cards/],
    [/\[Kh 9h\]/, "[Kh ??]", /cards/],
    [/raises \$0\.15 to \$0\.25/, "raises", /amount/],
    [/raises \$0\.15 to \$0\.25/, "raises $90 to $90.10", /add up/],
    [/\[Kd 8c 5h\]\nMy/, "[Kd 8c]\nMy", /board/],
    [/MyName: posts big blind \$0\.10\n/, "", /big blind/],
  ];
  for (const [re, to, why] of bad) {
    const r = readHands(SRP.replace(re, to));
    assert.equal(r.hands.length, 0, String(re));
    assert.match(r.skipped[0].why, why);
  }
  // Every truncation is either a hand or a reason, never an exception.
  for (let i = 0; i < SRP.length; i += 7) assert.ok(readHands(SRP.slice(0, i)));
});

test("extra blinds are kept in the pot and keep the solver out", async () => {
  const h = one(SRP.replace("*** HOLE CARDS ***", "x3: posts small & big blinds $0.15\n*** HOLE CARDS ***").replace("x3: folds", "x3: checks"));
  assert.equal(states(h)[0].pot, 3);
  assert.match((await judgePreflop(h, h.acts.findIndex((a) => a.p === 1), preflop)).why, /extra blind/);
});

/** A made-up 6-max hand: seat 1 is the button, seats 2 and 3 the blinds, so 4 UTG, 5 HJ, 6 CO. */
const made = (hero, hole, body, stacks = {}) => [
  `PokerStars Hand #2500000000${hero}${body.length}:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/11/05 20:00:00 ET`,
  "Table 'Test' 6-max Seat #1 is the button",
  ...[1, 2, 3, 4, 5, 6].map((i) => `Seat ${i}: player${i} ($${stacks[i] || 10} in chips)`),
  "player2: posts small blind $0.05", "player3: posts big blind $0.10", "*** HOLE CARDS ***", `Dealt to player${hero} [${hole}]`,
  ...body, "*** SUMMARY ***", "Total pot $1 | Rake $0",
].join("\n");
const mineAt = (h, k = 0) => h.acts.map((a, i) => (a.p === h.hero && a.s === 0 ? i : -1)).filter((i) => i >= 0)[k];
/** Money never appears or vanishes: stacks and pot always add up to what was brought. */
const adds = (h) => {
  const all = h.stacks.reduce((a, b) => a + b, 0);
  for (const s of states(h)) assert.ok(Math.abs(s.seats.reduce((t, v) => t + v.stack, 0) + s.pot - all) < 0.05);
};

test("over-limping, and the big blind's free look", async () => {
  const h = one(made(1, "5s 5h", ["player4: calls $0.10", "player5: calls $0.10", "player6: folds", "player1: calls $0.10", "player2: calls $0.05", "player3: checks", "*** FLOP *** [Ks 9d 2c]", "player2: checks"]));
  adds(h);
  assert.deepEqual(lineTo(h), ["c", "c", "f", "c", "c", "x"]);
  const j = await judgePreflop(h, mineAt(h), preflop);
  assert.equal(j.decision.acts[j.chosen].t, "c");
  assert.equal(j.decision.pot, 3.5);
  assert.match(headsUp(h).why, /5 players/);
  const b = one(made(3, "7s 2h", ["player4: folds", "player5: folds", "player6: folds", "player1: folds", "player2: calls $0.05", "player3: checks", "*** FLOP *** [Ks 9d 2c]", "player2: checks", "player3: checks"]));
  const k = await judgePreflop(b, mineAt(b), preflop);
  assert.equal(k.decision.toCall, 0);
  assert.equal(k.decision.acts[k.chosen].t, "x");
  assert.deepEqual(headsUp(b).start(1), { pot: 2, stacks: [99, 99] });
});

test("open, 3-bet, 4-bet: each of the player's decisions is judged on its own", async () => {
  const h = one(made(1, "Ah 5h", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $0.15 to $0.25", "player2: folds", "player3: raises $0.85 to $1.10", "player1: raises $1.30 to $2.40", "player3: calls $1.30",
    "*** FLOP *** [Kd 8c 5s]", "player3: checks", "player1: bets $1.20", "player3: folds", "Uncalled bet ($1.20) returned to player1", "player1 collected $4.60 from pot"]));
  adds(h);
  assert.equal(h.net, 22);
  const a = await judgePreflop(h, mineAt(h, 0), preflop);
  const b = await judgePreflop(h, mineAt(h, 1), preflop);
  assert.equal(a.decision.acts[a.chosen].t, "r");
  assert.deepEqual(b.decision.line, ["f", "f", "f", "r2.5", "f", "r11"]);
  assert.equal(b.decision.toCall, 8.5);
  assert.equal(b.decision.acts[b.chosen].t, "r");
  assert.ok(!b.decision.acts[b.chosen].allin);
  assert.equal(spotName(h, mineAt(h, 1)), "BTN facing a 3-bet from BB");
  assert.equal(shape(lineTo(h)), "fffrfrrc");
  assert.deepEqual(headsUp(h).start(1), { pot: 48.5, stacks: [76, 76] });
});

test("a short all-in, isolated by a shove that comes back in part", async () => {
  const h = one(made(3, "Ad Kd", ["player4: folds", "player5: folds", "player6: raises $0.15 to $0.25", "player1: folds", "player2: raises $0.55 to $0.80 and is all-in", "player3: raises $9.20 to $10 and is all-in", "player6: folds", "Uncalled bet ($9.20) returned to player3",
    "*** FLOP *** [2c 7d 9h]", "*** TURN *** [2c 7d 9h] [Ts]", "*** RIVER *** [2c 7d 9h Ts] [3s]", "*** SHOW DOWN ***", "player2: shows [8h 8c] (a pair of Eights)", "player3: shows [Ad Kd] (high card Ace)", "player2 collected $1.85 from pot"], { 2: 0.8 }));
  adds(h);
  assert.equal(h.stacks[0], 8);
  assert.equal(h.acts[4].allin, true);
  assert.equal(h.net, -8);
  assert.deepEqual(h.shown, { 0: parse("8h8c") });
  const j = await judgePreflop(h, mineAt(h), preflop);
  assert.ok(j.grade || j.why);
  assert.equal(states(h).at(-1).board.length, 5);
});

test("an uncalled river bet counts as neither won nor lost", () => {
  const h = one(made(3, "Kh 9h", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $0.15 to $0.25", "player2: folds", "player3: calls $0.15", "*** FLOP *** [Kd 8c 5h]", "player3: checks", "player1: checks", "*** TURN *** [Kd 8c 5h] [2s]", "player3: checks", "player1: checks",
    "*** RIVER *** [Kd 8c 5h 2s] [Jd]", "player3: bets $0.40", "player1: folds", "Uncalled bet ($0.40) returned to player3", "player3 collected $0.52 from pot"]));
  adds(h);
  assert.equal(h.net, 2.7);
});

test("nonsense inside a hand gives a reason, or a hand that adds up", () => {
  const lines = THREEBET.split("\n");
  const junk = ["", "Hero: raises $-3 to $abc", "*** TURN *** [", "Seat 9: ghost ($NaN in chips)", "Hero: bets $999999999", "ab12cd34: folds", "*** FLOP *** [Ah Ah Ah]"];
  for (let i = 0; i < lines.length; i++) for (const j of junk) for (const cut of [0, 1]) {
    const r = readHands([...lines.slice(0, i), j, ...lines.slice(i + cut)].join("\n"));
    assert.ok(r.hands.length <= 1);
    r.hands.forEach((h) => {
      adds(h);
      assert.doesNotMatch(JSON.stringify(h), /9f8e7d6c|ab12cd34|ghost/);
    });
    r.skipped.forEach((s) => assert.ok(s.why.length > 5));
  }
});

test("ranges and board distance", async () => {
  const over = await preflop(["f", "f", "f", "r2.5", "f", "c"], {});
  const board = parse("Kd8c5h");
  const w = spread(over.seats[5].reach, board);
  assert.equal(w.length, 1326);
  assert.ok(w.some((v) => v > 0.9));
  assert.equal(flopDistance(board, parse("Kh8s5c")), 0);
  assert.ok(flopDistance(board, parse("Kh7s5c")) < flopDistance(board, parse("9s8s6d")));
});

test("the price of calling a shove: only what can be won, and only when nobody is left to act", async () => {
  // Player 1 has the button and shoves 100 bb. The big blind has 30.
  const last = one(made(3, "Ah Qh", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $9.90 to $10 and is all-in", "player2: folds", "player3: calls $2.90 and is all-in"], { 3: 3 }));
  const j = await judgePreflop(last, mineAt(last), preflop);
  assert.ok(Math.abs(j.need - 29 / 60.5) < 1e-6, String(j.need));
  // The small blind still has the big blind behind, who may call as well.
  const open = one(made(2, "Ah Qh", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $9.90 to $10 and is all-in", "player2: calls $9.95 and is all-in", "player3: folds"]));
  assert.equal((await judgePreflop(open, mineAt(open), preflop)).need, null);
});

test("the last picture leaves out the bet nobody called", () => {
  const h = one(made(1, "Ah Qh", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $0.15 to $0.25", "player2: folds", "player3: folds"]));
  const last = states(h).at(-1);
  const end = uncalled(h, last);
  assert.equal(last.pot, 4);
  assert.equal(end.pot, 2.5); // 1 of the raise, both blinds
  assert.equal(end.seats[5].stack, h.stacks[5] - 1);
  const called = one(made(1, "Ah Qh", ["player4: folds", "player5: folds", "player6: folds", "player1: raises $0.15 to $0.25", "player2: folds", "player3: calls $0.15"]));
  const s = states(called)[5];
  assert.ok(uncalled(called, s).pot <= s.pot);
});
