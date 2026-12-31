// "Do your cards matter?" on turns and rivers in Study: the figures are those of meet(), every number in a sentence can be counted again from the ranges, and small effects are called small.
// node --test trainer/test/study/blockers.test.mjs   (SHOW=1 prints sentences). Turns and rivers are solved here.
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, B, S, T, W, C] = await Promise.all(["drills", "study-blockers", "study-say", "tree", "because", "cards"].map((f) => load(`${f}.js`)));
after(stop);
await D.flopsIn;
const names = ["BB", "BTN"];
const SPOTS = [["btn-bb-Jh7s4s", [0, 2, 1, "2c", 0]], ["btn-bb-Jh7s4s", [0, 2, 1, "2s", 0]], ["btn-bb-Jh7s4s", [0, 2, 1, "2s", 0, "bet"]], ["btn-bb-Jh7s4s", [0, 2, 1, "2s", 0, 0, "9d", 0]], ["btn-bb-Jh7s4s", [0, 2, 1, "2s", 0, 0, "9d", 0, "bet"]], ["btn-bb-Jh7s4s", [0, 2, 1, "2c", 0, "bet", "c", "Ks", 0]], ["btn-bb-Jh7s4s", [0, 2, 1, "2c", 0, "bet", "c", "Ks", 0, "bet"]]];
const open = [];
for (const [id, l] of SPOTS) {
  const tree = await T.openFlop(id), steps = [];
  let v = await tree.node(steps);
  for (const x of l) {
    steps.push(x === "bet" ? v.acts.map((a, i) => [v.mix[i] * (a.t === "b" && !a.allin), i]).sort((a, b) => b[0] - a[0])[0][1] : x === "c" ? v.acts.findIndex((a) => a.t === "c") : x);
    if (typeof l[l.indexOf(x) + 1] === "string" && /^[2-9TJQKA][cdhs]$/.test(l[steps.length])) continue; // the card comes first
    v = await tree.node(steps);
  }
  const g = await B.groundOf({ v, tree, steps, names }), pairs = [];
  // At once: a street is solved further when a rare branch of it is opened later, and then the two would come from two solutions.
  if (!g.shut) for (const c of [...v.hands.keys()].filter((c) => v.reach[v.player][c] > 0.05).filter((_, i) => i % 23 === 0)) pairs.push([B.effectOf(g, c), await W.meet(S.postDecision({ v, names, tree, steps }, c))]);
  open.push({ v, tree, steps, names, g, pairs });
}

test("the change is that of meet(), hand by hand", () => {
  let n = 0;
  for (const { g, pairs } of open) {
    for (const [e, m] of pairs) {
      assert.ok(m, "nothing met");
      if (g.call) assert.ok(Math.abs(e.change - (m.beats - m.wins0)) < 1e-9 && Math.abs(g.need - m.raked) < 1e-9);
      else { const b = m.bets[g.i]; assert.ok(Math.abs(e.change - (b.fold - b.fold0)) < 1e-9, `${e.change} ${b.fold - b.fold0}`); assert.ok(Math.abs(e.beats - b.beats) < 1e-9); }
      n++;
    }
  }
  assert.ok(n > 30, `${n} hands`);
});

test("every figure can be counted again, at most one stands in a sentence, and what is small is called small", () => {
  const n = { good: 0, bad: 0, none: 0 }; let counted = 0;
  const WORD = { flushes: ["flush"], straights: ["straight"], sets: ["set"], "full houses": ["full house"], "top pairs": ["top pair"], overpairs: ["overpair"], "hands with three of a kind": ["trips"], "hands with two pair": ["two pair"] };
  for (const { v, steps, g } of open) {
    const own = { good: 0, bad: 0, none: 0 }, shown = [];
    for (const c of v.hands.keys()) {
      if (!(v.reach[v.player][c] > 0.05)) continue;
      const x = B.cardsSay(g, c), e = g.shut ? null : B.effectOf(g, c);
      n[x.code]++, own[x.code]++;
      assert.ok(x.text.length > 20 && !/undefined|NaN|  /.test(x.text), x.text);
      assert.doesNotMatch(x.text, /\d+%/);
      if (x.code === "none") continue;
      assert.ok(Math.abs(e.change) >= W.WORTH);
      assert.equal(x.code, e.change > 0 ? "good" : "bad");
      if (shown.length < 4 && !shown.includes(x.text)) shown.push(`${C.prettyAll(C.COMBOS[c])}: ${x.text}`);
      const f = /takes away (?:(\d+) of the (\d+)|all (\d+) of the) (.+?) (?:that beat|that are ahead|you beat|you are ahead|that would call|that would fold)/.exec(x.text);
      if (!f) { assert.match(x.text, /takes away some of the/); continue; }
      const card = C.COMBOS[c].find((y) => x.text.includes(["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"][C.rank(y)] + " of " + ["clubs", "diamonds", "hearts", "spades"][C.suit(y)]));
      let [took, all] = [0, 0];
      for (const [y, w] of g.open) {
        const part = g.call ? (g.power.get(y) > e.power ? "good" : g.power.get(y) < e.power ? "bad" : "") : null, fold = g.answers?.get(y);
        const q = g.call ? (part === x.code ? w : 0) : fold === undefined ? 0 : w * (x.code === "good" ? 1 - fold : fold);
        if (!q || (WORD[f[4]] && !WORD[f[4]].includes(C.read(C.COMBOS[y], v.board).cat))) continue;
        const real = q * Math.max(...v.reach[1 - v.player]); // in hands, not next to the commonest one
        all += real;
        if (C.COMBOS[y].includes(card)) took += real;
      }
      assert.equal(+(f[1] ?? f[3]), Math.round(f[1] ? took : all), x.text);
      assert.equal(+(f[2] ?? f[3]), Math.round(all), x.text);
      counted++;
    }
    if (process.env.SHOW) console.log(steps.join("."), g.call ? "call" : "bet", g.shut || "", JSON.stringify(own), "\n   " + shown.join("\n   "));
  }
  console.log("good, bad, hardly:", n.good, n.bad, n.none, "counted again:", counted);
  assert.ok(n.good && n.bad && n.none && counted > 20);
});

test("on a river pays, loses and tips it are what the solver's own value of the call says", () => {
  let n = 0;
  for (const { v, g } of open) {
    if (g.shut || !g.call || !g.last) continue;
    const call = v.acts.findIndex((a) => a.t === "c");
    for (const c of v.hands.keys()) {
      const x = B.cardsSay(g, c), ev = v.at(c).ev[call];
      if (!(v.reach[v.player][c] > 0.05) || !/a call (pays|loses)|tips it/.test(x.text)) continue;
      const up = /a call pays/.test(x.text) || (/tips it/.test(x.text) && x.code === "good");
      assert.ok(up ? ev > -0.05 : ev < 0.05, `${C.prettyAll(C.COMBOS[c])} ${ev} ${x.text}`);
      n++;
    }
  }
  console.log("river calls held against the solver's value:", n);
  assert.ok(n > 30);
});

test("a square is painted by the same answers, and nothing is counted where the ranges are not sure", async () => {
  const { v, tree, steps, g } = open.find((x) => !x.g.shut);
  for (const c of [...v.hands.keys()].slice(0, 60)) assert.match(B.cardsCell(g, [[1, c]]).fill, new RegExp(`--cards-${B.cardsSay(g, c).code}`));
  const like = (x) => Object.assign(Object.create(v), x);
  for (const x of [{ hint: true }, { rare: 0.01 }, { street: 1 }, { unpriced: true }, { street: 3, led: true }]) assert.ok((await B.groundOf({ v: like(x), tree, steps, names })).shut);
});
