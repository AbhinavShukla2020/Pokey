// TSolver's chart as the standard before the flop, switch TSOLVER_PRE in trust.js (bot/eval/TSOLVER-STANDARD.md). On in the app; the first test and a few sentences look at it off. That the chart is right is tested nowhere: trusting it is the player's decision.
//   node --test trainer/test/core/tsolver.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "./shim.mjs";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [S, M, C, D, B, O, T, R, G, H, W, Y, K, X, P, L] = await Promise.all(["seats", "model", "cards", "drills", "bb-exact", "close-opens", "trust", "tsolver", "guessed-answers", "habits", "preflop-why", "why", "review-cards", "which-hand", "leaks", "honest"].map((f) => import(`../../web/js/${f}.js`)));
await O.closeOpens();
await B.loadBB();
await R.loadTsolver();
after(stopWorkers);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/tsolver/6max-100bb-a0-nl500.json", import.meta.url), "utf8"));
const on = () => (globalThis.pokeyTsolver = "on");
const off = () => (globalThis.pokeyTsolver = "off");
off();
const f = (n) => Array(n).fill("f");
const SPOTS = [...[0, 1, 2, 3].map(f), ...[0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i)]), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i)])];
const THREES = [...[0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i), "r8.5", "f", "f"]), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i), "r11"])];
const k = (h) => [...Array(169).keys()].find((x) => C.className(x) === h);
const at = async (line, h, n = 6, stack = 100) => { const pf = await S.openingChart(line, S.preOpt(stack, n)); return pf.grid[k(h)] && D.preflopSpot(pf, line, stack, C.COMBOS[C.classCombos(k(h))[0]], "test"); };
const act = (d, kind) => d.acts.findIndex((a) => M.kindOf(a) === kind);

test("the switch is on; off, nothing of the chart is read", async () => {
  assert.equal(T.TSOLVER_PRE, "on");
  assert.equal(R.tsolverAt([]), null);
  const pf = await S.openingChart(["f", "f", "f"], S.preOpt(100, 6));
  assert.ok(!pf.standard && pf.measured);
  const d = await at(["f", "f", "f", "r2.5", "f"], "A5s");
  assert.equal(R.standing(d), null);
  assert.ok(!R.byChart(d));
});

test("the file: every share is there, a hand's shares add up to one, and GTOpen is in it with names of hands alone", () => {
  for (const [line, s] of Object.entries(file.spots)) {
    for (const m of s.mix) assert.equal(m.length, 169, line);
    for (let x = 0; x < 169; x++) {
      const l = s.mix.map((m) => m[x]);
      assert.ok(l.every((v) => v === -1) || Math.abs(l.reduce((t, v) => t + v, 0) - 1000) <= 2, `${line} ${C.className(x)}`);
    }
  }
  for (const t of Object.values(file.out)) for (const w of t.split(" ").filter(Boolean)) assert.match(w, /^(?:[2-9TJQKA]{2}[so]?)(?::[fcr]{1,3})?$/);
});

test("an all-in is right only where the chart goes all-in itself: under 3% of the time and up to 15% it has no verdict, and is never as good as the small raise", async () => {
  on();
  try {
    const n = { jam: 0, jams: 0, wrong: 0 };
    for (const line of THREES.filter((l) => l.includes("r11"))) {
      const spot = file.spots[line.join(" ")];
      const jam = spot.acts.indexOf("a");
      for (let x = 0; x < 169; x++) {
        const d = await at(line, C.className(x));
        if (!d) continue;
        const [i, small] = [d.acts.findIndex((a) => a.allin), d.acts.findIndex((a) => a.t === "r" && !a.allin)];
        const [g, r, own] = [M.grade(d, i), M.grade(d, small), spot.mix[jam][x] / 1000];
        const name = `${line.join(" ")} ${C.className(x)}`;
        assert.ok(Math.abs(d.freq[i] - own) < 0.002, `${name}: its own share`);
        assert.ok(own < 0.15 && !(M.counts(g) && g.score === 100), `${name}: ${g.grade}`);
        assert.deepEqual(M.grade(d, i, { simple: true }), g, name);
        if (!(M.counts(r) && r.score === 100)) { assert.deepEqual(g, r, `${name}: where raising is wrong or open, so is this`); n.wrong += g.grade === "mistake"; continue; }
        assert.equal(g.gap, own < 0.03 ? "jam" : "jams", name);
        n[g.gap]++;
        assert.ok(M.doubtful(d, i) && M.labelOf(g) === "Not sure", name);
        await D.rangeEquity(d);
        assert.match(Y.why(d, i).plain.text, own < 0.03 ? /^Not sure\. The chart .* It raises to a smaller size and does not say what an all-in gives up, so going all-in is neither right nor wrong\.$/ : /^Not sure\. The chart .* It goes all-in too seldom to call that right, and too often to call it wrong\.$/, name);
        assert.ok(G.noLonger({ g: "best", s: 0, k: d.key, c: d.hero.cards, a: i, acts: d.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), f: d.freq.map((v) => 100 * v) }), `${name}: an old "Best" counts no more`);
      }
    }
    assert.ok(n.jam > 20 && n.jams > 3 && n.wrong > 100, JSON.stringify(n));
    // Where it does go all-in, 32% with jacks and 42% with AK: right as before.
    const often = R.tsolverAt(["f", "f", "r2.5", "r8.5", "f", "f"]);
    for (const h of ["JJ", "AKo"]) assert.equal(often.mark(k(h), "raise", null, true).v, 1, h);
  } finally { off(); }
});

test("graded are four spots first in, three on the button, four in the big blind and seven for the opener against a 3-bet, each play by the written rule", async () => {
  on();
  try {
    const n = {};
    for (const line of [...SPOTS, ...THREES]) {
      const pf = await S.openingChart(line, S.preOpt(100, 6));
      const key = line.join(" ");
      const spot = file.spots[key];
      const out = new Map((file.out[key] || "").split(" ").filter(Boolean).map((w) => w.split(":")));
      const c = (n[key] = { right: 0, wrong: 0, slip: 0, open: 0, asks: 0 });
      assert.ok(T.sureLine(line) && !T.aloneIn(line), key);
      for (let x = 0; x < 169; x++) {
        const h = C.className(x);
        const d = await at(line, h);
        if (!d && THREES.includes(line)) continue; // never opened
        assert.ok(d, `${key} ${h}`);
        const share = { fold: 0, call: 0, raise: 0 };
        spot.acts.forEach((t, j) => (share[{ f: "fold", c: "call" }[t[0]] || "raise"] += spot.mix[j][x] / 1000));
        for (const y of M.byKind(d)) {
          const g = M.grade(d, y.i, { simple: true });
          const name = `${key} ${h} ${y.kind} ${share[y.kind]}`;
          assert.deepEqual(M.grade(d, y.i), g, `${name}: no size has a grade of its own`);
          assert.ok(Math.abs(y.all.reduce((t, j) => t + d.freq[j], 0) - share[y.kind]) < 0.002, `${name}: what is shown is the chart`);
          if (out.has(h) && (out.get(h) === undefined || out.get(h).includes(y.kind[0]))) assert.equal(g.gap, "apart", name);
          else if (share[y.kind] >= 0.15) assert.ok(g.score === 100 && M.counts(g), name);
          else if (share[y.kind] > 0.03) assert.equal(g.gap, "between", name);
          else assert.ok(g.gap === "ours" || g.grade === "slip" || g.grade === "mistake", name);
          assert.ok(g.loss === null || (g.slip && g.loss >= 0 && g.loss < 0.05), `${name}: a price only for a small slip`);
          c[!M.counts(g) ? "open" : g.slip ? "slip" : g.score === 100 ? "right" : "wrong"]++;
        }
        c.asks += B.mayDeal(d);
      }
    }
    assert.deepEqual(Object.values(n).map((c) => c.asks), [145, 138, 143, 146, 143, 141, 145, 151, 149, 148, 141, 40, 48, 58, 45, 51, 61, 78]);
    assert.deepEqual(Object.values(n).map((c) => c.slip), [35, 23, 32, 24, 0, 0, 0, 3, 2, 3, 7, ...Array(7).fill(0)]);
  } finally { off(); }
});

test("seven and eight seats answer the same once the first ones have folded", async () => {
  on();
  try {
    for (const n of [7, 8]) for (const line of [f(3), [...f(2), "r2.5"], [...f(3), "r2.5", "f"]]) for (const h of ["A5s", "K9o", "88", "72o", "53s"]) {
      const [a, b] = [await at(line, h), await at([...f(n - 6), ...line], h, n)];
      assert.deepEqual(a.acts.map((_, i) => M.grade(a, i)), b.acts.map((_, i) => M.grade(b, i)), `${n} ${line.join(" ")} ${h}`);
    }
  } finally { off(); }
});

test("nothing else before the flop has a grade or is dealt: other sizes, seats without a call, blind against blind, 3-bets, limpers, other stacks and tables", async () => {
  on();
  try {
    let n = 0;
    const lines = [["r2"], ["r3"]].flatMap(([t]) => [0, 1, 2, 3].map((i) => [...f(i), t, ...f(4 - i)]));
    for (const [line, seats, stack] of [...[...lines, ["r2.5"], ["f", "r2.5"], ["f", "f", "r2.5", "f"], f(4), ["f", "f", "f", "f", "r3"], ["f", "f", "f", "r2.5", "f", "r10"], ["f", "f", "f", "r2.5", "r11", "f"], ["f", "r2.5", "r8.5", "f", "f", "f"], ["f", "f", "f", "r2.5", "f", "r11", "r24"], ["r2.5", "c"], ["c"]].map((l) => [l, 6, 100]), [f(3), 6, 40], [f(1), 4, 100], [[], 8, 100], [[], 2, 100]]) for (const h of ["AA", "A5s", "K9o", "72o"]) {
      const d = await at(line, h, seats, stack);
      if (!d) continue;
      n++;
      const name = `${line.join(" ")} ${seats} ${stack} ${h}`;
      for (const i of d.acts.keys()) { const g = M.grade(d, i); assert.ok(!M.counts(g), name); assert.doesNotMatch(M.unsureSay(g), /undefined/); assert.ok((await import("../../web/js/trust.js")).aloneShort(g.alone || "size") && !/undefined/.test(M.unsureSay(g)), name); }
      assert.ok(M.doubtful(d) && !B.mayDeal(d) && !T.sureLine(line, { n: seats, stack }), name);
    }
    assert.ok(n > 60);
    for (const s of await D.bookOfPre(6)) { assert.ok([...SPOTS, ...THREES].some((l) => l.join(" ") === s.line.join(" ")), s.line.join(" ")); s.hands.forEach((l, x) => l && assert.ok(l.clear || Object.values(l.marks).includes(false), C.className(x))); }
    assert.match(M.unsureSay(M.grade(await at(["f", "r2.5"], "AJs"), 0)), /no call for this seat/);
    assert.ok(!X.whichNow("pre", () => 0) && X.partFor("open") === null && X.endlessPart(() => 0) === undefined);
  } finally { off(); }
});

test("a small slip has half the score, names its cost, and is no mistake to come back to", async () => {
  on();
  try {
    const d = await at(f(3), "53s");
    assert.equal(M.grade(d, act(d, "fold")).gap, "ours", "our own count says folding is no worse");
    const e = await at([], "A2o");
    const g = M.grade(e, act(e, "raise"));
    assert.deepEqual([g.grade, g.score, M.labelOf(g), M.toneOf(g.grade)], ["slip", 50, "Small slip", "bad"].with(3, M.toneOf("slip")));
    assert.match(L.verdict(e, act(e, "raise")), /only a small slip here: by our own count it costs about 0\.\d\d bb each time\./);
    const a = M.attempt(e, act(e, "raise"), { sm: 1 });
    assert.equal(a.g, "slip");
    assert.equal(K.nextCard(undefined, a, 50).say, null);
    assert.ok(!G.noLonger(a));
    assert.equal(P.flatten([{ hands: [a] }])[0].score, 50);
  } finally { off(); }
  assert.ok(G.noLonger({ g: "slip", s: 0, a: 0, acts: ["f"] }), "with the switch off again such an answer is in no count");
});

test("an old answer counts on where the chart says the same, and drops out where its mark turns round or the spot has none", async () => {
  const old = async (line, h, kind, g) => { const d = await at(line, h); return { ...M.attempt(d, act(d, kind), { sm: 1 }), g }; };
  const bb = [...f(3), "r2.5", "f"];
  const [same, turned, size] = [await old(bb, "72o", "fold", "best"), await old(bb, "75o", "call", "good"), await old([...f(3), "r2", "f"], "72o", "fold", "best")];
  const wrong = await old(f(3), "AA", "fold", "mistake");
  on();
  try {
    assert.ok(!G.noLonger(same) && !G.noLonger(wrong));
    assert.ok(G.noLonger(turned) && G.noLonger(size));
    assert.match(M.unsureSay(G.goneGrade(turned)), /another chart/);
  } finally { off(); }
});

test("the note to the player counts what changed before the flop, once the chart is here, and the older note leaves that out", async () => {
  const N = await import("../../web/js/recount.js");
  const make = async (line, h, kind, g) => { const d = await at(line, h); const a = M.attempt(d, act(d, kind), { sm: 1 }); return g ? { ...a, g } : a; };
  const bb = [...f(3), "r2.5", "f"];
  const hands = [await make(bb, "72o", "fold"), await make(bb, "75o", "call", "good"), await make(f(3), "AA", "raise"), await make([...f(3), "r2", "f"], "72o", "fold"), await make([...f(3), "r2.5", "f", "r10"], "72o", "fold", "best")];
  assert.ok(hands.every((a) => M.counts(a.g)), hands.map((a) => a.g).join());
  on();
  try {
    assert.deepEqual(N.switched([{ hands }]), { n: 2, of: 4 });
    assert.equal(N.recounted([{ hands }]).of, 0);
    assert.doesNotMatch(N.takenBack(), /before the flop/i);
  } finally { off(); }
});

test("a hand is dealt again by its own grades, not by those of the play that was made; where nothing has a grade it is not", async () => {
  const again = async (line, h, kind) => { const d = await at(line, h); const a = M.attempt(d, act(d, kind), { sm: 1 }); return [G.dealsAgain(a), M.counts(a.g)]; };
  let close = 0;
  for (const line of SPOTS.filter((l) => T.sureLine(l))) for (let x = 0; x < 169; x++) {
    const d = await at(line, C.className(x));
    if (!d) continue;
    for (const y of M.byKind(d)) {
      const a = M.attempt(d, y.i, { sm: 1 });
      const ok = G.dealsAgain(a);
      const some = M.byKind(d).some((z) => M.counts(M.grade(d, z.i, { simple: true })));
      if (ok) assert.ok(some && B.mayDeal(d), `${line.join(" ")} ${C.className(x)}`);
      if (ok && !M.counts(a.g)) close++;
    }
  }
  assert.ok(close > 20, `${close} close plays whose hand comes again`);
  assert.deepEqual(await again([...f(3), "r2.5", "f", "r10"], "AA", "fold").then((l) => l[0]), false);
  on();
  try {
    assert.deepEqual(await again([...f(3), "r2.5", "f"], "72o", "fold"), [true, true]);
    assert.equal((await again([...f(3), "r2", "f"], "72o", "fold"))[0], false);
    const d = await at(f(3), "53s");
    assert.equal(G.dealsAgain(M.attempt(d, act(d, "fold"), { sm: 1 })), B.mayDeal(d));
  } finally { off(); }
});

test("Study names the chart, says where nothing is graded, and where the chart shown is ours", async () => {
  const pfOf = (line, n = 6, stack = 100) => S.openingChart(line, S.preOpt(stack, n));
  assert.equal(R.chartSay(await pfOf(f(3))), "", "nothing with the switch off");
  const { sayHand, say } = await import("../../web/js/study-say.js");
  const { openingSheet } = await import("../../web/js/opening.js");
  on();
  try {
    assert.equal(R.chartSay(await pfOf(f(3))), R.CHART_SAY);
    for (const [line, w] of [[["f", "r2.5"], /no call here.*Nothing is graded here\.$/], [[...f(3), "r2.5", "f", "r11"], /^Chart: TSolver.*a raise\.$/], [[...f(3), "r2.5", "r11", "f"], /^Chart: TSolver.*a raise\. Nothing is graded here\.$/], [[...f(3), "r3", "f"], /^This is our own chart/], [["c"], /^This is our own chart/]]) assert.match(R.chartSay(await pfOf(line)), w, line.join(" "));
    for (const line of [SPOTS[0], SPOTS[3], SPOTS[6], SPOTS[10], THREES[2]]) {
      const pf = await pfOf(line);
      assert.ok(!pf.worth && !pf.measured && !pf.ups, "no value and no check of ours beside it");
      const where = { pf, line, stack: 100, players: 6, title: "t", doubt: "" };
      assert.doesNotMatch((await say(where)).text, /solver|our chart|undefined|NaN/i);
      for (const h of ["88", "A5s", "K8o", "72o"]) {
        const x = await sayHand(where, k(h));
        if (!x) continue;
        assert.doesNotMatch([x.text, x.change, x.note, x.mark].join(" "), /solver|our chart|checked|undefined|NaN/i, `${line.join(" ")} ${h}`);
        assert.ok(!/either is fine/.test(x.text) || /is a mix$/.test(x.title), `${h} ${x.title}`);
        assert.equal(/^Not sure/.test(x.text), x.uncertain, h);
      }
    }
    for (const s of await openingSheet(6, M.SEATS[6])) {
      assert.ok(s.standard && !s.unsure.size && !s.close.size);
      const spot = R.tsolverAt(s.line);
      for (let x = 0; x < 169; x++) assert.equal(s.either.has(x), spot.mix(x, "fold") >= 0.15 && spot.mix(x, "raise") >= 0.15 - 1e-9, C.className(x));
    }
  } finally { off(); }
});

test("the words speak of the chart, never of a solver, a check or a cost; either is fine only where two plays are right", async () => {
  on();
  try {
    for (const [line, h] of [[[], "A2o"], [f(3), "K8o"], [f(3), "53s"], [[...f(3), "r2.5", "f"], "88"], [[...f(3), "r2.5", "f"], "76s"], [[...f(3), "r2.5", "f"], "A5s"], [[...f(2), "r2.5"], "JTo"], [THREES[6], "AQo"], [THREES[6], "QQ"], [THREES[6], "A5s"], [THREES[0], "AQo"], [THREES[1], "55"]]) {
      const d = await at(line, h);
      await D.rangeEquity(d);
      await W.meetPre(d);
      for (const y of M.byKind(d)) {
        const g = M.grade(d, y.i, { simple: true });
        const w = Y.why(d, y.i, { simple: true });
        const all = [w.plain.text, w.plain.tip, ...w.lines, w.tip].join(" ");
        const name = `${line.join(" ")} ${h} ${y.kind}: ${all}`;
        assert.doesNotMatch(all, /solver|our chart|checked|proven|undefined|NaN|raises? to (?:7\.5|10)\b/i, name);
        assert.equal(/either is fine/i.test(all), !!g.also, name);
        if (!M.counts(g)) assert.match(w.plain.text, /^Not sure\. /, name);
        if (!g.slip) assert.doesNotMatch(all, /\bcosts? about [\d.]+ bb/, name);
      }
    }
  } finally { off(); }
});
