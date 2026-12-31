// "Every seat on one chart": every play against the app's own judge, every sentence counted again from the charts, at six and eight seats.
//   node --test trainer/test/study/pre-seats.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [S, E, M, C, P] = await Promise.all(["pre-seats.js", "engine.js", "model.js", "cards.js", "rangepicker.js"].map(load));
after(stop);
const all = Array.from({ length: 169 }, (_, k) => k);
const combosOf = (k) => C.COMBOS.flatMap((_, c) => (C.CLASS[c] === k ? [c] : []));
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} against ${b}`);
const PART = { ten: 0.1, eight: 1 / 8, six: 1 / 6, five: 0.2, four: 0.25, three: 1 / 3 };
const share = (t) => (t === "three hands in ten" ? 0.3 : t === "two hands in five" ? 0.4 : t === "half of all hands" ? 0.5 : PART[t.match(/^one hand in (\w+)$/)[1]]);
const NUM = { two: 2, three: 3, four: 4, five: 5 };
const goes = (x) => x === "raise" || x === "call";
const setups = [[6, "open", 2.5], [8, "open", 2.5], [6, "bb", 2], [6, "bb", 2.5], [6, "bb", 3], [8, "bb", 2.5]];
const charts = await Promise.all(setups.map(async ([n, what, to]) => ({ n, what, to, l: await S.fourSeats(what, n, M.SEATS[n], to) })));

test("no play shown is one the app calls wrong", async () => {
  let seen = 0;
  for (const { n, l } of charts) for (const s of l) {
    const pf = await E.preflop(s.line, { players: n, stack: 100 });
    for (const k of all) {
      const d = M.preflopDecision(pf, s.line, C.COMBOS[combosOf(k)[0]]);
      const i = d.acts.findIndex((a) => (s.does[k] === "fold" ? a.t === "f" : s.does[k] === "call" ? a.t === "c" : s.does[k] === "raise" ? M.isAggro(a) && !a.allin : false));
      if (i < 0) { assert.ok(["either", "unsure"].includes(s.does[k])); continue; }
      const g = M.grade(d, i);
      assert.ok(!["inaccuracy", "mistake", "blunder"].includes(g.grade), `${n} ${s.name} ${C.className(k)} ${s.does[k]}: ${g.grade}`);
      seen++;
    }
  }
  console.log(seen, "plays judged");
});

test("the seat a hand begins at, and the hands that are not settled", () => {
  for (const { l } of charts) for (const k of all) {
    const d = l.map((s) => s.does[k]);
    const b = S.bandOf(l, k);
    if (b.odd) assert.ok(d.some((x, i) => goes(x) && d.slice(i).includes("fold")));
    else if (b.from >= 0) assert.ok(goes(d[b.from]) && !d.slice(0, b.from).some(goes) && !d.slice(b.from).includes("fold"));
    else assert.ok(!d.some(goes));
  }
});

test("the lists by kind hold every hand to play and none to fold", () => {
  for (const { l } of charts) for (const f of S.families(l)) f.cells.forEach((t, i) => {
    const { range, error } = P.parseRange(t || "");
    assert.ok(!t || !error, error);
    for (const k of f.row) {
      if (S.bandOf(l, k).odd) continue;
      const on = !!t && range[combosOf(k)[0]] > 0;
      if (goes(l[i].does[k])) assert.ok(on, `${f.name}, ${l[i].name}: ${C.className(k)} is missing in ${t}`);
      if (["fold", "unsure"].includes(l[i].does[k])) assert.ok(!on, `${f.name}, ${l[i].name}: ${C.className(k)} is a fold in ${t}`);
    }
  });
});

const offsuit = (s) => all.reduce((t, k) => t + (C.className(k)[2] === "o" && goes(s.does[k]) ? 12 : 0), 0);
test("the sentences over the chart", async () => {
  for (const { n, what, to, l } of charts) for (const s of S.seatSays(l, what)) {
    if (s.id === "why") {
      const m = what === "open" ? s.text.match(/^\w+ still has (\w+) players to come and raises about (.+?)\. The button has only (\w+) and raises about (.+?)\. /) : s.text.match(/: \w+ about (.+?), the button about (.+?)\./);
      if (what === "open") assert.deepEqual([NUM[m[1]], NUM[m[3]]], [n - 1 - l[0].line.length, n - 1 - l[3].line.length]);
      for (const [i, t] of what === "open" ? [[0, m[2]], [3, m[4]]] : [[0, m[1]], [3, m[2]]]) {
        const line = l[i].line.slice(0, n - 6 + i);
        const pf = await E.chartPreflop(line, { players: n, stack: 100 });
        const f = pf.acts.findIndex((a) => a.t === "f");
        near(all.reduce((t, k) => t + (1 - pf.grid[k][f]) * combosOf(k).length, 0) / 1326, share(t), 0.03);
      }
    } else if (s.id === "price") {
      const [, less, , v] = s.text.match(/has to win (a little (more|less) than )?one time in (\w+)/);
      const need = (to - 1) / (2 * to + 0.5);
      near(need, PART[v], 0.045);
      assert.equal(!!less, Math.abs(need - PART[v]) >= 0.008);
      if (less) assert.equal(/more/.test(less), need > PART[v]);
    } else if (s.id === "offsuit") {
      const x = offsuit(l[0]) / offsuit(l[3]);
      assert.ok(/quarter or less/.test(s.text) ? x < 0.29 : /a third/.test(s.text) ? x >= 0.29 && x < 0.42 : x >= 0.42 && x <= 0.6, `${x}: ${s.text}`);
    } else if (s.id === "odd") assert.equal(s.text.split(":")[0], all.filter((k) => S.bandOf(l, k).odd).map(C.className).join(", "));
    else assert.fail("no rule for " + s.id);
  }
});

test("the sentences about one hand", async () => {
  const count = {};
  for (const { what, l } of charts) for (const k of all) {
    const d = l.map((s) => s.does[k]);
    const from = d.findIndex(goes);
    const no = d.slice(0, Math.max(0, from)).includes("fold") ? d.lastIndexOf("fold", from - 1) : from - 1;
    const wins = what === "bb" && from > 0 && no >= 0 ? await Promise.all(l.map((s, i) => (i === no || i === from ? E.equity({ a: all.map((x) => +(x === k)), b: s.reach, board: "" }).then((x) => x.equity) : null))) : undefined;
    for (const s of S.handSays(l, k, what, wins)) {
      count[s.id] = (count[s.id] || 0) + 1;
      if (["always", "turn"].includes(s.id)) {
        // "From there on" holds for every later seat but those it names.
        const open = l.filter((_, i) => i > from && !goes(d[i])).map((x) => (x.name === "BTN" ? "the button" : x.name));
        assert.equal(s.text.match(/, though not clearly (?:from|against) (.+)\.$/)?.[1] ?? "", open.join(" and "), `${C.className(k)}: ${s.text}`);
        if (open.length) count.but = (count.but || 0) + 1;
      }
      if (s.id === "always") assert.equal(from, 0);
      else if (s.id === "never") assert.equal(from, -1);
      else if (s.id === "odd") assert.ok(d.slice(from).includes("fold"));
      else if (s.id === "turn") assert.ok(from > 0 && s.text.includes(from === 3 ? "the button" : l[from].name));
      else if (s.id === "soft") assert.equal(/about the same/.test(s.text), d[from - 1] === "either");
      else if (s.id === "behind") assert.deepEqual([...s.text.matchAll(/\b(two|three|four|five)\b/g)].map((x) => NUM[x[1]]), [l[no].behind, l[from].behind]);
      else if (s.id === "better") {
        // By names: the same card in both, and the other one of the raiser's higher.
        const part = (reach) => {
          const mine = C.COMBOS[combosOf(k)[0]];
          const rank = (c) => "23456789TJQKA".indexOf(C.className(k)[c]);
          let [t, g] = [0, 0];
          for (const q of all) {
            const live = combosOf(q).filter((c) => !C.COMBOS[c].some((x) => mine.includes(x))).length * reach[q];
            const r = [0, 1].map((c) => "23456789TJQKA".indexOf(C.className(q)[c]));
            t += live;
            if ([[0, 1], [1, 0]].some(([x, y]) => [[0, 1], [1, 0]].some(([v, w]) => r[x] === rank(v) && r[y] > rank(w)))) g += live;
          }
          return g / t;
        };
        const [x, y] = [part(l[no].reach), part(l[from].reach)];
        const [p, q] = [...s.figures.matchAll(/(\d+)/g)].filter((m) => m[1] !== "100").map((m) => m[1] / 100);
        near(x, p, 0.0051), near(y, q, 0.0051), assert.ok(x > y);
      } else if (s.id === "wins") assert.ok(wins[from] - wins[no] >= 0.03);
      else assert.fail("no rule for " + s.id);
    }
  }
  console.log(count);
});
