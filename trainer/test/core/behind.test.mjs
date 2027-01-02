// Before the flop the chart alone makes no play right that our own measured value has behind another one (outrun() in close-opens.js, bot/eval/CALL-SOURCES.md): the big blind against one raise, and first in.
//   node --test trainer/test/core/behind.test.mjs
import "./own-chart.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyApart = "in"; // the count is of every hand on the lists. Of the 184 plays 14 have no grade already because their whole hand is left out (apart.js)
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [S, M, C, D, B, O] = await Promise.all(["seats", "model", "cards", "drills", "bb-exact", "close-opens"].map((f) => import(`../../web/js/${f}.js`)));
await O.closeOpens();
after(stopWorkers);

const SEATS = ["UTG", "HJ", "CO", "BTN"];
const SPOTS = [...["2", "2.5", "3"].flatMap((to) => SEATS.map((seat, i) => [to, seat, [...Array(i).fill("f"), `r${to}`, ...Array(4 - i).fill("f")]])), ...SEATS.map((seat, i) => ["first in", seat, Array(i).fill("f")])];
const found = []; // {to, name, clear}
let right = 0;
for (const [to, seat, line] of SPOTS) {
  const pf = await S.openingChart(line, S.preOpt(100, 6));
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, C.COMBOS[C.classCombos(k)[0]], "test"));
    const o = d && (B.recordOf(d) || O.openOf(d));
    if (!o) continue;
    for (const x of M.byKind(d)) for (const simple of [false, true]) {
      const g = M.grade(d, x.i, { simple });
      const lead = x.kind === (o.bb ? "call" : "raise") ? o.value : x.kind === "fold" ? -o.value : 0;
      if (simple && g.behind) found.push({ to, name: `${seat} ${C.className(k)} ${x.kind}`, clear: -lead > o.error, lead, d, i: x.i });
      if (!M.counts(g) || g.score < 100) continue;
      right++;
      assert.ok(lead >= -0.05, `${to} ${seat} ${C.className(k)}: ${x.kind} is called right and is ${-lead} bb behind`);
    }
  }
}
const of = (clear) => Object.fromEntries(["2", "2.5", "3", "first in"].map((to) => [to, found.filter((x) => x.to === to && x.clear === clear).length]));

test("42 plays behind by more than the error, and 142 within it, have no grade", () => {
  assert.deepEqual(of(true), { 2: 12, 2.5: 11, 3: 14, "first in": 5 });
  const likely = of(false);
  assert.equal(likely["first in"], 5);
  assert.equal(likely[2] + likely[2.5] + likely[3], 137);
  assert.deepEqual(found.filter((x) => x.to === "2.5" && x.clear).map((x) => x.name).sort(), ["BTN 95s call", "BTN T2s call", "CO 96s fold", "CO J3s call", "CO KTo fold", "HJ KJo fold", "HJ Q3s call", "HJ QTs fold", "UTG 85s fold", "UTG 96s fold", "UTG J7s call"]);
  assert.ok(right > 3000, `${right} plays are still right`);
});
test("it says which play is ahead, and never that either way is fine", () => {
  for (const x of found) {
    const g = M.grade(x.d, x.i, { simple: true });
    assert.equal(M.labelOf(g), "Not sure");
    assert.ok(g.behind !== M.kindOf(x.d.acts[x.i]) && M.unsureSay(g).includes(`a ${g.behind} ahead`));
    for (const y of M.byKind(x.d)) assert.doesNotMatch(O.closeness(x.d, y.i)?.say || "", /Either way is fine|about the same/, x.name);
  }
});
test("an old answer that called such a play right counts for nothing, and says why; one that called it wrong is as before", async () => {
  const G = await import("../../web/js/guessed-answers.js");
  assert.ok(found.length > 180);
  for (const x of found) {
    const a = M.attempt(x.d, x.i, { sm: 1 });
    for (const g of ["best", "good"]) assert.ok(G.noLonger({ ...a, g }), x.name);
    assert.equal(G.goneGrade({ ...a, g: "best" }).behind, M.grade(x.d, x.i, { simple: true }).behind);
    assert.ok(!G.noLonger({ ...a, g: "mistake" }), x.name);
    const other = M.byKind(x.d).find((y) => y.kind === M.grade(x.d, x.i, { simple: true }).behind);
    if (other) assert.ok(!G.noLonger({ ...M.attempt(x.d, other.i, { sm: 1 }), g: "best" }), `${x.name}: the play that is ahead`);
  }
});
test("no hand is dealt whose own chart play is behind", async () => {
  delete globalThis.pokeyApart;
  for (const s of await D.bookOfPre(6)) s.hands.forEach((l, k) => { if (l) assert.notEqual(l.marks[l.best], null, `${s.line.join(" ")} ${C.className(k)}`); });
});
