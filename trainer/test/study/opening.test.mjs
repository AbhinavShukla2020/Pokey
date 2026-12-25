// "Opening hands on one page": every hand of every seat against the chart and the measurements it is sorted by, at six, seven and eight players.
//   node --test trainer/test/study/opening.test.mjs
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
      const [raise, either] = [read(x.text.raise), read(x.text.either)];
      for (let k = 0; k < 169; k++) {
        const name = `${x.name} of ${n}, ${C.className(k)}`;
        const [f, r] = pf.grid[k];
        const mark = marks[C.className(k)];
        // Worked out here once more, from the chart and the file alone.
        const fine = mark !== undefined && Math.abs(mark) <= 0.05 && Math.round(f * 100) > 0 && Math.round(r * 100) > 0;
        const want = fine ? "either" : r > 0.5 ? "raise" : "fold";
        for (const g of ["raise", "either", "fold"]) assert.equal(x[g].has(k), g === want, `${name}: ${g}, chart raises ${r}`);
        assert.equal(either.has(k), want === "either", `${name} in the printed grey list`);
        if (want !== "either") assert.equal(raise.has(k), want === "raise", `${name} in the printed raise list`);
      }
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
  }
});
