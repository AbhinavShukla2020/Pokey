// The tutor's pictures of pots with three and more players: what is on them comes from the stored pot, hands of folded players
// are never drawn, and every one of them says how rough it is.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, drills, load, stop } from "./app.mjs";

const S = await load("tutor-spot.js");
const { crowdRough } = await load("tutor-crowd.js");
const { openPot, DOUBT } = await load("multiway-lib.js");
const { toolsFor } = await load("tutor-facts.js");
const { manyway } = await load("tutor-why.js");
after(stop);

const decision = async (k, c) => drills.replay({ k, c: C.parse(c) });
const three = await decision("mw|co-btn-bb-Kd8c5h|0.0", "AsKh");
const four = await decision("mw|limp4-Kd8c5h|0.0.0.1", "Ac8s");
const ctx = (d) => ({ kind: "decision", decision: d, chosen: 0 });

test("how rough: four or more on a flop are not graded, three only above a fifth of the pot", () => {
  assert.match(crowdRough({ street: 1, many: 3 }), /Three players on the flop: rough\. .*more than a fifth of the pot/);
  for (const many of [4, 5, 8]) assert.match(crowdRough({ street: 1, many }), /players on the flop: too rough to grade/);
  assert.match(crowdRough({ street: 1, many: 3, here: true }), /too rough to grade/);
  assert.match(crowdRough({ street: 2, many: 3 }), /more than 5% of the pot/);
  assert.match(crowdRough({ street: 3, many: 4 }), /more than 4% of the pot/);
  assert.match(crowdRough({ street: 1 }), /much rougher/);
  assert.equal(DOUBT.stored[1][3], 0.2, "the words say a fifth");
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
  }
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
  assert.match(S.crowdSay(t), /on the turn: rough/);
});

test("examples: none where nothing is graded, and none called a bluff", async () => {
  const f = await S.findSpot(ctx(four));
  await assert.rejects(S.provenHands(f, "call", four.hero.cards), /too rough to pick/);
  const s = await S.findSpot(ctx(three));
  await assert.rejects(S.provenHands(s, "bluff", three.hero.cards), /cannot be proven/);
  const l = await S.provenHands(s, "close", three.hero.cards);
  const at = S.dealable(s, l[0].cards, l[0].i);
  const d = await drills.replay(at);
  assert.equal(d.key, three.key);
  assert.equal(S.dealable(f, four.hero.cards, 0), null);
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
