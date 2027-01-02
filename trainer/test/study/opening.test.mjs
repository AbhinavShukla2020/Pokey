// "Opening hands on one page": every hand of every seat against the chart and the measurements it is sorted by, at six, seven and eight players.
//   node --test trainer/test/study/opening.test.mjs
import "../core/own-chart.mjs";
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
const [O, E, M, C, P, D] = await Promise.all(["opening.js", "engine.js", "model.js", "cards.js", "rangepicker.js", "drills.js"].map(load));
after(stop);
const close = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const list = (s) => [...s].sort((a, b) => a - b);
/** The hands a printed list stands for, read back as the player would. */
const read = (text) => {
  const { range, error } = P.parseRange(text);
  assert.ok(!error, error);
  return new Set(C.COMBOS.flatMap((_, c) => (range[c] ? [C.CLASS[c]] : [])));
};

test("each of the 169 hands of a seat is in the right group, and the printed lists say so", async () => {
  let first;
  for (const n of [6, 7, 8]) {
    const sheet = await O.openingSheet(n, M.SEATS[n]);
    assert.deepEqual(sheet.map((x) => x.name), [n === 6 ? "UTG" : "LJ", "HJ", "CO", "BTN"]);
    for (const x of sheet) {
      const pf = await E.preflop(x.line, { players: n, stack: 100 });
      assert.deepEqual(pf.acts.map((a) => a.t), ["f", "r"], "raise or fold, as the page says");
      assert.equal(x.to, 2.5);
      assert.equal(M.SEATS[n][pf.seat], x.name);
      const marks = close.marks[x.behind];
      const own = (await E.chartPreflop(x.line, { players: n, stack: 100 })).grid;
      const [raise, either, unsure] = [read(x.text.raise), read(x.text.either), read(x.text.unsure)];
      for (let k = 0; k < 169; k++) {
        const name = `${x.name} of ${n}, ${C.className(k)}`;
        const r = own[k][1];
        const [mark, v, e] = marks[C.className(k)];
        // Worked out here once more, from the chart and the file alone.
        const both = r > 0.005 && r < 0.995;
        const chart = r > 0.5 ? "raise" : "fold";
        const tie = Math.abs(v) < 0.02 || (Math.abs(v) <= e && v > 0 !== r > 0.5);
        const want = mark === "open" ? "raise" : mark === "fold" ? "fold" : e > 0.05 ? (r > 0.2 && r < 0.8 ? "unsure" : chart) : !tie ? (v > 0 ? "raise" : "fold") : both ? "either" : chart;
        for (const g of ["raise", "either", "unsure", "fold"]) assert.equal(x[g].has(k), g === want, `${name}: ${g}, chart raises ${r}, ${mark} ${v} ${e}`);
        assert.equal(x.close.has(k), mark === "close" && (want === "raise" || want === "fold"), `${name}: the mark for close ones`);
        assert.equal(either.has(k), want === "either", `${name} in the printed grey list`);
        assert.equal(unsure.has(k), want === "unsure", `${name} in the printed list of unsure ones`);
        if (want !== "either") assert.equal(raise.has(k), want === "raise", `${name} in the printed raise list`);
      }
      const at = (h) => C.CLASS.findIndex((c) => C.className(c) === h);
      for (const h of ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo", "AJs"]) { const k = C.CLASS[at(h)]; assert.ok(x.raise.has(k) && !x.close.has(k), `${h} is a plain raise from ${x.name}`); }
      if (x.name === "CO") assert.ok(x.raise.has(C.CLASS[at("A2s")]) && raise.has(C.CLASS[at("A2s")]), "A2s in the cutoff");
      assert.ok(x.measured && raise.size > 20);
    }
    const text = sheet.map((x) => x.text);
    assert.deepEqual(text, (first ??= text), "the same at every table");
  }
});

test("runs go through grey hands and never through a fold", () => {
  const k = (t) => C.CLASS.findIndex((x) => C.className(x) === t);
  const id = (...l) => new Set(l.map((t) => C.CLASS[k(t)]));
  const names = (s) => list(s).map(C.className).sort();
  assert.deepEqual(names(O.runsOf(id("AKs", "AJs"), id("AQs", "ATs"))), ["AJs", "AKs", "AQs"], "between two raises, not after the last");
  assert.deepEqual(names(O.runsOf(id("AKs", "AJs"), id("ATs"))), ["AJs", "AKs"], "a fold in between stays out");
  assert.deepEqual(names(O.runsOf(id("AJs"), id("AKs", "AQs"))), ["AJs", "AKs", "AQs"], "from the top of the row");
  assert.deepEqual(names(O.runsOf(id("AJs"), id("AQs"))), ["AJs"], "not from below it");
  assert.equal(O.runsOf(new Set(), id("AKs", "22")).size, 0);
  assert.equal(new Set(O.ROWS.flat()).size, 169);
});

test("the quiz deals those seats, first in, at every table", async () => {
  // As in opening-page.js, which needs a page.
  const text = fs.readFileSync(new URL("../../web/js/opening-page.js", import.meta.url), "utf8");
  const quizSpec = new Function(`return ${/quizSpec = (.*);\n/.exec(text)[1]}`)();
  globalThis.pokeyAllSpots = false;
  for (const n of [6, 7, 8]) for (const seats of [[M.SEATS[n][n - 4]], M.SEATS[n].slice(-4)]) {
    const drill = D.customDrill(quizSpec(seats, n));
    assert.equal(drill.sure, "all", "all of it reliable");
    for (let i = 0; i < 4; i++) {
      const d = await drill.make({});
      assert.ok(seats.includes(d.seats[d.hero.seat].name) && d.line.every((t) => t === "f") && d.seats.length === n, d.title);
    }
    // With "Every kind of spot" on nothing changes: all of it is reliable, so no chart for the extra seats is needed.
    globalThis.pokeyAllSpots = true;
    assert.equal((await D.customDrill(quizSpec(seats, n)).make({})).seats.length, n);
    globalThis.pokeyAllSpots = false;
  }
});
