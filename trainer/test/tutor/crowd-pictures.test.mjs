// The tutor's pictures of pots with three and more players: what is on them comes from the stored pot, hands of folded players
// are never drawn, and every one of them says how rough it is.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, drills, load, stop } from "./app.mjs";

const S = await load("tutor-spot.js");
const { crowdRough } = await load("tutor-crowd.js");
const { openPot, DOUBT, TURNS } = await load("multiway-lib.js");
TURNS.shown = true; // turns are not shown for now (hidden-turns.test.mjs); what is tested here has to hold once they are again
const { RIVERS } = await load("model.js");
const { toolsFor } = await load("tutor-facts.js");
const { manyway } = await load("tutor-why.js");
after(stop);

const decision = async (k, c) => drills.replay({ k, c: C.parse(c) });
const three = await decision("mw|co-btn-bb-Kd8c5h|0.0", "AsKh");
const four = await decision("mw|limp4-Kd8c5h|0.0.0.1", "Ac8s");
const ctx = (d) => ({ kind: "decision", decision: d, chosen: 0 });

// What crowdRough() has to say about a street, by the table.
const sure = (street, many) => { const x = DOUBT.stored[street][Math.min(many, 4)]; return x === null ? /too rough to grade/ : new RegExp(`more than ${Math.round(100 * x)}% of the pot`); };

test("how rough: three or more on a flop are not graded, two only above a fifth of the pot", () => {
  assert.match(crowdRough({ street: 1, many: 2 }), /Two players on the flop: rough\. .*more than a fifth of the pot/);
  for (const many of [3, 4, 5, 8]) assert.match(crowdRough({ street: 1, many }), /players on the flop: too rough to grade/);
  assert.match(crowdRough({ street: 1, many: 3, here: true }), /too rough to grade/);
  for (const street of [2, 3]) for (const many of [3, 4, 6]) assert.match(crowdRough({ street, many }), sure(street, many));
  assert.match(crowdRough({ street: 3, many: 3 }), /more than 4% of the pot/);
  assert.match(crowdRough({ street: 3, many: 3, here: true, gain: 0.03 }), /more than 6% of the pot/, "twice what the solution is off by, where that is more");
  assert.match(crowdRough({ street: 3, many: 3, own: 0.06 }), /river: nearly exact\. .*more than 6% of the pot/, "a pot with a wider line of its own");
  assert.match(crowdRough({ street: 1 }), /much rougher/);
  // The same facing a bet; later streets are left alone.
  for (const many of [3, 4]) assert.match(crowdRough({ street: 1, many, facing: true }), /too rough to grade/);
  for (const street of [2, 3]) assert.equal(crowdRough({ street, many: 3, facing: true }), crowdRough({ street, many: 3 }));
  // Limped pots likewise.
  const kind = "limped pot";
  for (const many of [3, 4]) assert.match(crowdRough({ street: 1, many, kind }), /too rough to grade/);
  for (const street of [2, 3]) assert.equal(crowdRough({ street, many: 3, kind }), crowdRough({ street, many: 3 }));
  assert.deepEqual([DOUBT.stored[1][2], DOUBT.stored[1][3], DOUBT.stored[1][4]], [0.2, null, null]);
});

test("a spot in such a pot: ranges of everybody still in, and only of those", async () => {
  for (const d of [three, four]) {
    const s = await S.findSpot(ctx(d));
    const v = d.multi.node;
    assert.ok(s.crowd && S.actorOf(s) === v.p && s.names[S.seatIn(s, ctx(d), "me")] === d.seats[d.hero.seat].name);
    assert.notEqual(S.seatIn(s, ctx(d), "them"), S.seatIn(s, ctx(d), "me"));
    assert.ok(v.in[S.seatIn(s, ctx(d), "them")]);
    for (const i of s.live) assert.ok(Math.abs(S.kindShares(S.rangeOf(s, i), s.board).reduce((n, x) => n + x.share, 0) - 1) < 1e-6);
    const h = S.handAt(s, d.hero.cards.map(C.name).join(""));
    h.freq.forEach((f, i) => assert.ok(Math.abs(f - d.freq[i]) < 0.01));
    assert.match(S.crowdSay(s), /players on the flop/);
    assert.equal((await S.studyLink(s)).mode, "multi");
    assert.equal((await S.studyLink(s)).at, v.key);
    assert.equal((await S.studyLink(s, C.combo(...d.hero.cards))).hand, C.classOf(...d.hero.cards), "Study marks a square of the grid, not one of the 1326 hands");
  }
});

test("a card of a river with four players keeps the betting from the start", async () => {
  const { pack } = await load("tutor-spotcard.js");
  const v = (await openPot("co-btn-sb-bb-Kd8c5h")).place("2.0.0");
  const c = [...v.hands.keys()].find((x) => v.reach[v.p][x] > 0.5);
  const d = await drills.replay({ k: `mw|co-btn-sb-bb-Kd8c5h|${v.key}`, c: [...C.COMBOS[c]].reverse() });
  assert.deepEqual(pack(d).h, d.history.filter((x) => !/ folds$/.test(x)));
  assert.match(pack(d).h[0], /^CO raises/);
});

test("walking on in such a pot, and a player who has folded", async () => {
  const pot = await openPot("co-btn-bb-Kd8c5h");
  const c = ctx(three);
  let s = await S.findSpot(c, { then: "bet" });
  assert.notEqual(s.node.p, three.multi.node.p);
  s = await S.findSpot(c, { then: "bet; fold" });
  const out = s.names.findIndex((_, i) => !s.live.includes(i));
  assert.throws(() => S.rangeOf(s, out), /has folded there/);
  // A stored turn, if the pot has one that starts after checks all round.
  const k = pot.streets.findIndex((x) => x.from && x.cards.length === 4);
  assert.ok(k > 0);
  const [, path] = pot.streets[k].from;
  let q = await S.findSpot({ decision: { ...three, multi: { ...three.multi, node: pot.node(0) } } }, {});
  for (const i of path) q = await S.findSpot({ decision: { ...three, multi: { ...three.multi, node: q.node } } }, { then: q.view.acts[i].t === "x" ? "check" : q.view.acts[i].t === "c" ? "call" : q.view.acts[i].t === "f" ? "fold" : `bet ${q.view.acts[i].to}` });
  assert.equal(q.view, null);
  const t = await S.dealCard(q, pot.streets[k].cards[3]);
  assert.equal(t.board.length, 4);
  assert.match(S.crowdSay(t), /on the turn: /);
  assert.match(S.crowdSay(t), sure(2, 3));
});

test("examples: none where nothing is graded, and none called a bluff", async () => {
  const f = await S.findSpot(ctx(four));
  await assert.rejects(S.provenHands(f, "call", four.hero.cards), /too rough to pick/);
  await assert.rejects(S.provenHands(await S.findSpot(ctx(three)), "close", three.hero.cards), /too rough to pick/, "three on a flop neither");
  const late = await decision("mw|co-btn-bb-Kd8c5h|2.0.0", "9c9d");
  const s = await S.findSpot(ctx(late));
  await assert.rejects(S.provenHands(s, "bluff", late.hero.cards), /cannot be proven/);
  const l = await S.provenHands(s, "close", late.hero.cards);
  const at = S.dealable(s, l[0].cards, l[0].i);
  const d = await drills.replay(at);
  assert.equal(d.key, late.key);
  assert.equal(S.dealable(f, four.hero.cards, 0), null);
});

test("a limped flop: every word for the tutor says that it is not graded, also on a card kept from before", async () => {
  const card = await load("tutor-spotcard.js");
  const facts = await load("tutor-facts.js");
  const { trustWords } = await load("tutor-choices.js");
  const v = (await openPot("limp3-Kd8c5h")).node(0);
  const c = [...v.hands.keys()].find((x) => v.reach[v.p][x] > 0.5);
  const d = await decision("mw|limp3-Kd8c5h|0", C.COMBOS[c].map(C.name).join(""));
  const NOT = /Three players on the flop: too rough to grade/;
  const s = await S.findSpot(ctx(d));
  assert.match(S.crowdSay(s), NOT);
  assert.match(trustWords(d), NOT);
  assert.match((await toolsFor(ctx(d)).find((t) => t.name === "opponent_range").execute({})).how_rough, NOT);
  await assert.rejects(S.provenHands(s, "call", d.hero.cards), /too rough to pick/);
  assert.equal(S.dealable(s, d.hero.cards, 0), null);
  const said = facts.decisionFacts(d, 0, d.multi.facts()).join("\n");
  assert.match(said, /Spots like this one are not graded/);
  assert.match(said, /This is not graded/);
  const q = card.pack(d);
  const old = { ...q, np: undefined, here: undefined, un: undefined };
  for (const x of [q, old, { ...old, was: { a: 0, g: "blunder", l: 2 } }]) {
    x.acts.forEach((_, i) => assert.equal(card.gradeOf(x, i).grade, "unsure"));
    assert.match(card.exactWords(x), NOT);
    assert.match(card.costWords(x, 0), /does not count/);
  }
  for (const s of [2, 3]) {
    const later = { ...old, s, np: 3, b: [...old.b, 0, 1].slice(0, s + 2), was: { a: 0, g: "blunder", l: 2 }, rv: RIVERS }; // kept since the rivers were solved again
    assert.equal(card.gradeOf(later, 0).grade, DOUBT.stored[s][3] === null ? "unsure" : "blunder", "later streets keep theirs where they are graded");
    assert.match(card.exactWords(later), sure(s, 3));
  }
});

test("facing a bet on a flop with three: not graded in the facts, the pictures and on a card, old or new", async () => {
  const card = await load("tutor-spotcard.js");
  const facts = await load("tutor-facts.js");
  const NOT = /Three players on the flop: too rough to grade/;
  const d = await decision("mw|co-btn-bb-Kd8c5h|0.0.1", "5c5s");
  const s = await S.findSpot(ctx(d));
  assert.match(S.crowdSay(s), NOT);
  assert.equal(S.dealable(s, d.hero.cards, 0), null);
  await assert.rejects(S.provenHands(s, "call", d.hero.cards), /too rough to pick/);
  const said = facts.decisionFacts(d, 0, d.multi.facts()).join("\n");
  assert.match(said, /Spots like this one are not graded/);
  assert.match(said, /This is not graded/);
  const q = card.pack(d);
  const old = { ...q, np: undefined, here: undefined, un: undefined, was: { a: 0, g: "blunder", l: 2 } };
  for (const x of [q, old]) {
    x.acts.forEach((_, i) => assert.equal(card.gradeOf(x, i).grade, "unsure"));
    assert.match(card.exactWords(x), NOT);
  }
  const free = { ...card.pack(three), was: { a: 0, g: "blunder", l: 2 } };
  assert.equal(card.gradeOf(free, 0).grade, "unsure", "with no bet yet the same");
  assert.match(card.exactWords(free), NOT);
  for (const s of [2, 3]) {
    const later = await decision(`mw|co-btn-bb-Kd8c5h|${s - 1}.0.0.1`, "5c5s");
    assert.equal(/not graded/.test(facts.decisionFacts(later, 0, later.multi.facts()).join("\n")), DOUBT.stored[s][3] === null, `street ${s}`);
  }
});

test("the stored share against everybody is what dealing them out gives", async () => {
  const v = three.multi.node;
  const got = manyway(three.hero.cards, v.live.filter((q) => q !== v.p).map((q) => [...v.reach[q]].map((w, c) => [c, w]).filter(([, w]) => w > 0)), v.board, 20000);
  assert.ok(Math.abs(got - v.at(C.combo(...three.hero.cards)).eq) < 0.03, `${got}`);
});

test("every lookup for Claude says how rough it is", async () => {
  for (const d of [three, four]) {
    const l = toolsFor(ctx(d));
    const by = (n) => l.find((t) => t.name === n);
    assert.match((await by("opponent_range").execute({})).how_rough, /players on the flop/);
    assert.match((await by("range_at_this_spot").execute({})).how_rough, /players on the flop/);
    assert.match((await by("other_line").execute({ line: [] })).how_rough, /players on the flop/);
  }
});
