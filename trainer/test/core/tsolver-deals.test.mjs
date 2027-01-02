// What Practice deals once TSolver's chart is the standard before the flop. A file of its own: the lists of drills are made when the app loads, so the switch has to be on before that, as it will be in the app.
//   node --test trainer/test/core/tsolver-deals.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyTsolver = "on";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { install, stopWorkers } = await import("./shim.mjs");
install({ library: "bare" });
globalThis.pokeyAllSpots = false;
const [S, M, D, B] = await Promise.all(["seats", "model", "drills", "bb-exact"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);
const f = (n) => Array(n).fill("f");
const MAY = {
  open: [0, 1, 2, 3].map(f),
  "vs-open": [0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i)]),
  "bb-defend": [0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i)]),
  "vs-3bet": [...[0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i), "r8.5", "f", "f"]), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i), "r11"])],
};
for (const [id, lines] of Object.entries(MAY)) for (const seats of [6, 8]) test(`${id} at ${seats} seats: its graded spots and no others, every one of them, and hands with a right and a wrong play`, async () => {
  const may = new Set(lines.map((l) => [...f(seats - 6), ...l].join(" ")));
  const met = new Set();
  S.pickSeats(seats);
  for (let i = 0; i < 80; i++) {
    const d = await D.drill(id).make({ stored: true, wide: false, level: 2 });
    const at = d.line.join(" ");
    assert.ok(may.has(at), at);
    met.add(at);
    assert.ok(B.mayDeal(d) && !M.doubtful(d) && !d.wide && !d.ev && d.view.standard, `${at} ${d.hero.cards}`);
  }
  assert.equal(met.size, may.size);
});

test("the 3-bet on offer has the chart's size", async () => {
  const to = async (line) => (await S.openingChart(line, S.preOpt(100, 6))).acts.find((a) => a.t === "r" && !a.allin).to;
  assert.deepEqual([await to([...f(3), "r2.5", "f"]), await to([...f(2), "r2.5"]), await to(MAY["vs-3bet"][6])], [11, 8.5, 24]);
});
