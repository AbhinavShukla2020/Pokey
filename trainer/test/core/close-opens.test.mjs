// The measured opens belong to the charts they name, and recommendation, grade and words all follow them. Other charts: make the marks again, then node trainer/close-opens.mjs.
//   node --test trainer/test/core/close-opens.test.mjs
import "./own-chart.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyApart = "in"; // every hand of the list, also those that are neither graded nor dealt (apart.js)
install();
await import("./dom.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const own = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const [S, C, M] = await Promise.all(["seats.js", "close-opens.js", "model.js"].map((f) => import(`../../web/js/${f}`)));
const { parse, className, CLASS, COMBOS } = await import("../../web/js/cards.js");
after(stopWorkers);
const q = (hand, line, i, fold, n = 6, to = 2.5) => ({ k: M.preKey(line, 100, n), c: parse(hand), acts: ["f", "r" + to], f: [fold, 100 - fold], e: null });

test("the marks were made for the charts that are here", async () => {
  assert.equal(own.charts, await S.openPrint(), "the charts have changed: measure the opens again and run trainer/close-opens.mjs");
  assert.deepEqual(own.seats, { 6: [5, 4, 3, 2], 7: [5, 4, 3, 2], 8: [5, 4, 3, 2] }, "six and seven players behind failed their check and stay out");
  assert.ok(own.source.length > 100);
});

test("a seat with the same players behind it has the same chart at every table size, all 169 hands", async () => {
  const charts = await S.openCharts();
  const at = (n, behind) => charts.find((c) => c.n === n && n - 1 - c.line.length === behind).usual;
  for (const n of [7, 8]) for (const behind of own.seats[n]) {
    const [a, b] = [at(6, behind), at(n, behind)];
    assert.deepEqual(b.acts, a.acts);
    assert.equal(a.grid.length, 169);
    a.grid.forEach((x, k) => assert.deepEqual([...b.grid[k]], [...x], `${n} players, ${behind} behind, ${className(k)}`));
  }
});

test("the file has every hand of the four seats, and says what its marks mean", () => {
  for (const b of own.seats[8]) assert.equal(Object.keys(own.marks[b]).length, 169);
  assert.match(own.source, /two standard errors already/);
  assert.match(own.source, /a close hand can have a larger value than an open one/);
});

const SEAT = { 5: [], 4: ["f"], 3: ["f", "f"], 2: ["f", "f", "f"] };
test("all 676 hands: recommendation, grade and text agree with the file", async () => {
  const [{ preflop }, { weigh }] = await Promise.all(["engine.js", "preflop-why.js"].map((f) => import(`../../web/js/${f}`)));
  const raw = await S.openCharts();
  const seen = { turned: [], clear: 0, lean: 0, even: 0, rough: 0 };
  for (const [behind, line] of Object.entries(SEAT)) {
    const pf = await preflop(line, { players: 6, stack: 100 });
    const chart = raw.find((c) => c.n === 6 && c.line.length === line.length).usual;
    for (let k = 0; k < 169; k++) {
      const name = `${className(k)}, ${behind} behind`;
      const [mark, value, error, weak] = own.marks[behind][className(k)];
      const was = chart.grid[k][1];
      const d = await weigh(M.preflopDecision(pf, line, COMBOS[CLASS.indexOf(k)]), { players: 6, stack: 100 });
      const o = C.openOf(d);
      const [up, down] = [M.grade(d, 1), M.grade(d, 0)];
      assert.equal(o.turned, o.side !== (was > 0.5 ? "raise" : "fold"), name);
      if (o.turned) seen.turned.push(name);
      assert.equal(d.freq[1] > 0.5 ? "raise" : "fold", o.side, `${name}: the numbers shown are for the recommended play`);
      if (!o.turned) assert.deepEqual([...d.freq], [...chart.grid[k]], `${name}: no other number is touched`);
      const mine = o.side === "raise" ? up : down;
      if (mine.behind) assert.ok(mark === "close" && error > 0.05 && (o.side === "raise" ? -value : value) > 0.05, name); // behind.test.mjs
      else assert.ok(M.counts(mine) && mine.score === 100, `${name}: the recommended play is right`);
      const [other, i] = o.side === "raise" ? [down, 0] : [up, 1];
      const said = C.openSay(o);
      seen[o.how]++;
      if (mark !== "close") {
        assert.equal(o.side, mark === "open" ? "raise" : "fold", name);
        const lost = Math.abs(value) / 5;
        assert.equal(other.grade, weak || lost < 0.025 ? "inaccuracy" : lost < 0.08 ? "mistake" : "blunder", name);
        assert.equal(other.loss, Math.abs(value), name);
        assert.equal(C.closeness(d, i), null, name);
        assert.equal(said, "", name);
        continue;
      }
      // Close: never wrong, whatever the chart does.
      assert.ok(other.score === 100 && (other.tied || (other.behind && Math.abs(o.value) > 0.05) || other.grade === "good" || other.grade === "best"), `${name}: ${other.grade}`);
      if (error > 0.05) {
        assert.equal(o.how, "rough", name);
        assert.ok(!o.turned, `${name}: the chart's play is the one to learn`);
        assert.doesNotMatch(said, /ither way|next to nothing|better here/, `${name}: too rough to call it a tie`);
        if (other.tied) assert.equal(M.labelOf(other), "Not sure", name);
      } else {
        assert.match(said, /ither way is fine|next to nothing/, name);
        if (o.how === "lean") assert.equal(o.side, value > 0 ? "raise" : "fold", name);
        else assert.ok(Math.abs(value) <= Math.max(0.02, error), name);
        if (o.turned) assert.ok(Math.abs(value) > error, `${name}: only a value beyond its error speaks against the chart`);
        if (other.tied) assert.equal(M.labelOf(other), "Close", name);
      }
    }
  }
  assert.deepEqual(seen.turned.map((x) => x.replace(", ", "").replace(" behind", "")).sort(), ("A3s5 KTo5 K7s5 K6s5 K5s5 QJo5 A5o4 A4o4 K8s4 K7s4 K5s4 Q8s4 JTo4 J9s4 A2s3 K7s3 K3s3 Q9s3 K3s2 Q6s2 Q5s2 87s2 J3s2 87o2").split(" ").sort());
  // Nobody would believe these to be a tie or in doubt.
  for (const b of own.seats[6]) for (const h of ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo", "AJs"]) assert.equal(own.marks[b][h][0], "open", `${h}, ${b} behind`);
});

/** Every turned hand as a decision, at six seats. */
async function turnedHands() {
  const { preflop } = await import("../../web/js/engine.js");
  const out = [];
  for (const line of Object.values(SEAT)) {
    const pf = await preflop(line, { players: 6, stack: 100 });
    for (let k = 0; k < 169; k++) if (pf.measured[k].turned) out.push({ pf, line, k, d: M.preflopDecision(pf, line, COMBOS[CLASS.indexOf(k)], { title: "First in" }) });
  }
  assert.equal(out.length, 24);
  return out;
}
const INVENTED = /100(\.0)?%|\balways\b|(?<![\d.])0%|solver (almost )?never|undefined|NaN/i;

test("a recommendation that is not the chart's own is never shown as a share: tiles, bars, charts, words, facts and pictures", async () => {
  const load = (l) => Promise.all(l.map((f) => import(`../../web/js/${f}.js`)));
  const [G, T, K, D, W, F, SC, CH, L, TS, P, WHY, HS, LIVE, LEAD] = await load(["grid", "table", "study-kit", "drills", "preflop-why", "tutor-facts", "tutor-spotcard", "tutor-choices", "leaks", "tutor-spot", "tutor-pictures", "why", "hand-solve", "tutor-why", "tutor-lead"]);
  const text = (e) => (!e || !e.localName ? e?.textContent ?? "" : `${e.attrs["aria-label"] || ""} ${e.title || ""} ${[...e.nodes].map(text).join(" ")}`);
  for (const { pf, line, k, d } of await turnedHands()) {
    const o = C.openOf(d);
    const own = Math.round(100 * Math.max(o.was, 1 - o.was));
    const say = C.turnedSay(o);
    assert.match(say, new RegExp(`^A ${o.side} is (?:better here, and that is well checked|probably a little better here), even if a chart shows a ${o.side === "raise" ? "fold" : "raise"}\\.$`));
    const words = o.how === "lean" ? ["a little better", "close"] : ["better", ""];
    assert.deepEqual(d.freq.words, o.side === "raise" ? [words[1], words[0]] : words);
    assert.deepEqual([...pf.chart[k]].map((x) => Math.round(100 * x)), o.side === "raise" ? [own, 100 - own] : [100 - own, own], "the chart itself is untouched");
    await D.rangeEquity(d);
    await W.meetPre(d);
    const stored = M.attempt(d, 0);
    const packed = SC.pack(d);
    const s = { pre: true, pf, line, names: M.SEATS[6], stack: 100, players: 6 };
    const seen = { title: G.preflopCells(pf)(k).title, tiles: text(T.toldActs(d.acts, d.freq, { chosen: 0 })), bars: text(G.mixBars(d.acts, d.freq)), study: text(K.tiles(d.acts, d.freq, { onPick() {} })),
      stored: text(T.toldActs(d.acts, C.inWords(stored, stored.f.map((x) => x / 100)))), packed: SC.spotSay(packed, 0) + SC.costWords(packed, 0) + SC.costWords(packed, 1), card: text(SC.spotCard(packed, { chosen: 0 })),
      hand: JSON.stringify(TS.handAt(s, className(k)).freq.words), mistake: L.mistakeText({ ...stored, x: d.acts, n: "First in" }), mix: HS.mixWords({ cur: "", bb: 1 }, { d }) };
    for (const i of [0, 1]) {
      const w = WHY.why(d, i);
      seen[`why ${i}`] = [w.plain.text, w.plain.tip, ...w.lines, w.tip].join(" ");
      seen[`facts ${i}`] = F.decisionFacts(d, i, (await LIVE.reasons(d, i)).lines).join(" ");
      seen[`lead ${i}`] = JSON.stringify(LEAD.opening({ decision: d, chosen: i }));
      const c = await CH.sideBySide(d, i, 1 - i);
      seen[`side by side ${i}`] = [c.verdict, c.what, ...c.rows.filter((r) => r.id === "freq").flatMap((r) => [r.label, ...r.cells])].join(" ");
    }
    const tools = Object.fromEntries(F.toolsFor({ kind: "decision", decision: d }).map((t) => [t.name, t]));
    seen.tool = JSON.stringify([await tools.hand_at_this_spot.execute({ hand: className(k) }), await tools.range_at_this_spot.execute({ hands: className(k) })]).replace(/"still_in_range":"[^"]*"/g, ""); // that one is about the range before the hand is played
    for (const [where, t] of Object.entries(seen)) assert.doesNotMatch(String(t), INVENTED, `${className(k)}, ${line.length} folds, ${where}: ${t}`);
  }
});

test("Quickfire asks nothing about such a hand, and gives no share for it", async () => {
  const [{ make }, { preflop }] = await Promise.all(["quickfire-games.js", "engine.js"].map((f) => import(`../../web/js/${f}`)));
  const turned = new Map((await turnedHands()).map(({ k, line }) => [`${line.length} ${k}`, true]));
  const before = { 2: 0, 3: 1, 4: 2, 5: 3 };
  let near = 0;
  let seed = 1;
  const rng = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 1500; i++) {
    const q = await make("ranges", 1 + (i % 5), { rng, preflop: (l) => preflop(l, { players: 6, stack: 100 }) });
    assert.ok(!turned.has(`${before[q.seat]} ${q.cls}`), q.ask);
    for (const [seat, n] of Object.entries(before)) if (turned.has(`${n} ${q.cls}`)) near++, assert.doesNotMatch(q.why, new RegExp(`${M.SEATS[6][seat]} \\d|every seat`), `${q.ask} ${q.why}`);
  }
  assert.ok(near > 10, `${near} questions on a hand that is turned in another seat`);
  const q = await make("paint", 3, { rng: () => 0.45, preflop: (l) => preflop(l, { players: 6, stack: 100 }) });
  for (const key of turned.keys()) if (key.startsWith(`${before[q.seat]} `)) assert.ok(q.skip.has(+key.split(" ")[1]) && q.freq[+key.split(" ")[1]] === 0.5, "neither missed nor too many");
});

test("whole ranges are counted by the untouched chart", async () => {
  const { preflop, chartPreflop } = await import("../../web/js/engine.js");
  for (const line of Object.values(SEAT)) {
    const [a, b] = await Promise.all([preflop(line, { players: 6, stack: 100 }), chartPreflop(line, { players: 6, stack: 100 })]);
    assert.deepEqual(M.preflopMix(a), M.preflopMix(b));
  }
});

test("A2s in the cutoff: the raise is the play, a fold is close, and nothing argues for it", async () => {
  const [{ preflop }, { rangeEquity }, { why }] = await Promise.all(["engine.js", "drills.js", "why.js"].map((f) => import(`../../web/js/${f}`)));
  for (const n of [6, 7, 8]) {
    const line = Array(n - 4).fill("f");
    const d = M.preflopDecision(await preflop(line, { players: n, stack: 100 }), line, parse("Ah2h"));
    await rangeEquity(d);
    assert.deepEqual([M.labelOf(M.grade(d, 1)), M.labelOf(M.grade(d, 0)), M.counts(M.grade(d, 0))], ["Best", "Close", false]);
    const [fold, raise] = [0, 1].map((i) => why(d, i).plain.text);
    assert.match(fold, /^Raising is probably a little better here, and folding costs next to nothing\./);
    for (const t of [fold, raise]) {
      assert.match(t, /A raise is probably a little better here, even if a chart shows a fold\.$/);
      assert.doesNotMatch(t, /still have to act/); // the table shows it
      assert.match(t, /your ace makes AA and better aces a little less likely/);
      assert.doesNotMatch(t, /not get enough folds|mistake/);
    }
  }
  // An answer from before that: its grade stays, the words do not.
  const old = q("Ah2h", ["f", "f"], 1, 93);
  assert.equal(C.closeness({ ...old, acts: ["f", "r2.5"] }, 1).right, true);
  assert.equal(C.closeness(old, 0).right, false);
});

test("nothing is said before the list is there, or where nothing was measured", async () => {
  const btn = ["f", "f", "f"];
  for (const [x, why] of [
    [q("Qc6d", btn, 1, 98, 6, 4.2), "another size"], [{ ...q("Qc6d", btn, 1, 98), k: M.preKey(btn, 40) }, "other stacks"],
    [q("Qc6d", ["f", "f", "c"], 1, 98), "somebody limped"], [q("Qc6d", ["f", "f", "r2.5"], 1, 98), "somebody raised"], [q("Qc6d", [...btn, "f"], 1, 98), "small blind"],
    [q("Ac8d", [], 1, 98, 7), "first of seven"], [q("Ac8d", [], 1, 98, 8), "first of eight"], [q("Ac8d", ["f"], 1, 98, 8), "second of eight"],
    [{ ...q("Qc6d", btn, 1, 98), opened: 4 }, "the player made it bigger"], [q("7c2d", btn, 1, 98), "a clear fold"],
  ]) assert.equal(C.closeness(x, 1), null, why);
  assert.ok(C.closeness(q("Qc6d", ["f", "f", "f", "f", "f"], 1, 98, 8), 1), "the button of eight");
  assert.ok(C.closeness(q("Ac8d", ["f"], 1, 98, 7), 1), "second of seven, as first of six");
});

test("a hand of the player's own that was close is called so in the list too", async () => {
  const [{ grades, worst }, { blank, toHistory }] = await Promise.all(["own-hands.js", "hand.js"].map((f) => import(`../../web/js/${f}`)));
  const at = async (cards) => worst(await grades(toHistory(blank({ n: 6, hero: 5, cards: parse(cards), acts: ["f", "f", "f", "r2.5", "f", "f"] }), { id: cards })));
  const w = await at("Qc6d");
  assert.deepEqual([w.grade, w.tied, M.labelOf(w)], ["unsure", true, "Close"]);
  assert.equal(M.labelOf(await at("7c2d")), "Mistake");
  assert.equal((await at("Ah2h")).grade, "best");
});

test("no rule that calls the hand a fold stands beside a close raise", async () => {
  const [{ judge }, { blank, toHistory }, { reason }] = await Promise.all(["own-hands.js", "hand.js", "hand-results.js"].map((f) => import(`../../web/js/${f}`)));
  const { classOf } = await import("../../web/js/cards.js");
  const seen = [];
  for (let a = 1; a < 52; a++) for (let b = 0; b < a; b++) if (own.marks[2][className(classOf(a, b))][0] === "close") {
    const [v] = await judge(toHistory(blank({ n: 6, hero: 5, cards: [a, b], acts: ["f", "f", "f", "r2.5", "f", "f"] }), { id: `r${a}-${b}` }));
    if (v.grade.tied) seen.push((await reason(v.decision, v.chosen)).tip);
  }
  assert.ok(seen.length > 10, `${seen.length} close raises`);
  assert.deepEqual(seen.filter((t) => /is a fold/.test(t)), []);
});
