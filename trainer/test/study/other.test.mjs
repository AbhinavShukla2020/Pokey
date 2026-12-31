// "What if they play differently?" on a river (js/study-other.js) with the app's own engine and solver.   SHOW=1 prints what is said.
//   node --test trainer/test/study/other.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [O, T, E, R, C, K] = await Promise.all(["study-other", "tree", "engine", "rangepicker", "cards", "study-kit"].map((f) => load(`${f}.js`)));
after(stop);

const list = await T.libraryIndex();
const flop = await T.openFlop((list.find((x) => x.match === "btn-bb" && x.board === "Ks8c3d") || list.find((x) => x.match === "btn-bb")).id);
/** Down the line by kinds of play and cards. */
async function walk(kinds) {
  const st = [];
  for (const k of kinds) {
    if (k.length === 2) { st.push(k); continue; }
    const v = await flop.node([...st]);
    const i = v.acts.findIndex((a) => a.t === k);
    assert.ok(i >= 0, `no ${k} at ${st}`);
    st.push(i);
  }
  return [await flop.node([...st]), st];
}
const LINES = [["x", "b", "c", "5h", "x", "x", "Jc"], ["x", "b", "c", "5h", "x", "x", "Jc", "x"], ["x", "b", "c", "5h", "x", "x", "Jc", "b"], ["x", "b", "c", "5h", "x", "b", "c", "2s", "x", "b"], ["x", "x", "5h", "b", "c", "Qd", "x"]];
const names = { me: "You", foe: "Them" };

test("the solver's play stays the solver's, the best play is never worse, and the figures are those of the river that Study shows", async () => {
  for (const line of LINES) {
    const [v, st] = await walk(line);
    assert.ok(O.canAsk(flop, v));
    for (const how of Object.keys(O.WAYS)) for (const [part] of [[0], ...O.WAYS[how].steps]) {
      const r = await O.answer(flop, v, st, how, part);
      const at = (r.at = st.slice(v.frameSteps.length));
      assert.ok(r.river[1] >= r.river[0] - 1e-4 && r.river[2] >= r.river[1] - 1e-4, `${line} ${how} ${part}: ${r.river}`);
      assert.ok(r.here.worth[1] >= r.here.worth[0] - 0.002);
      const x = O.changes(r), l = O.theirs(r, at);
      x.mix[0].forEach((q, i) => assert.ok(Math.abs(q - v.mix[i]) < 0.005, `${line}: solver ${x.mix[0]}, Study ${v.mix}`));
      if (!part) {
        // Nothing is changed: the value is the solver's own, nobody moves, and nothing can be won.
        assert.ok(Math.abs(r.river[0] - E.live.info.ev[v.player]) < 0.003, `${r.river} ${E.live.info.ev}`);
        assert.ok(r.river[2] - r.river[0] < 0.0005 * v.frame.pot, `${r.river}`);
        assert.equal(l.length, 0);
        assert.ok(Math.abs(r.here.worth[0] - v.ev) < 0.02 * v.pot, `${r.here.worth} ${v.ev}`);
        continue;
      }
      const why = O.reasons(r, x, l, how, names, v.pot, (i) => K.actLabel(v.acts[i], { pot: v.pot }));
      if (process.env.SHOW) console.log(`${line.join(" ")} | ${how} ${part} | ${v.acts.map((a) => K.actLabel(a, { pot: v.pot }))} | ${x.mix.map((m) => m.map((q) => Math.round(q * 100)))} | ${r.here.worth} pot ${v.pot} | ${l.slice(0, 3).map((y) => `${y.steps}: ${y.mix.map((m) => m.map((q) => Math.round(q * 100)))}`).join(" ; ")}\n    ${why.join(" ")}\n    ${x.groups.slice(0, 3).map((g) => `${K.actLabel(v.acts[g.to], v)} for ${K.actLabel(v.acts[g.from], v)}: ${g.classes.slice(0, 8).map((c) => C.className(c.k)).join(" ")}`).join(" | ")}`);
      // The same play against half of it, and against the solver, where it can win nothing.
      const [full, half, none] = [r.here.worth, r.here.half, r.here.none].map(([a, b]) => b - a);
      const risk = O.depends(r, x, "Them", v.pot);
      if (process.env.SHOW) console.log(`    ${[full, half, none].map((y) => y.toFixed(3))} moved ${x.moved.toFixed(2)} | ${risk}`);
      assert.ok(none < 0.003 * v.pot && Math.abs(r.here.none[0] - v.ev) < 0.02 * v.pot, `${line} ${how} ${part}: ${none}`);
      assert.equal(!!risk, x.moved >= 0.1 && full >= 0.005 * v.pot);
      if (risk) assert.ok(!/NaN|undefined|--|-\d/.test(risk) && risk.split(/\. /).length <= 2, risk);
      if (l.length) assert.ok(why.length && why.every((t) => /^[A-Z].*\.$/.test(t) && !/NaN|undefined/.test(t)));
    }
  }
});

test("Study's own solve is used, and the river on screen can still be asked about afterwards", async () => {
  const [v, st] = await walk(LINES[0]);
  await O.answer(flop, v, st, "folds", 0.5);
  if (v.solvedAs) assert.equal(E.live.key, v.solvedAs);
  assert.equal((await E.solvedNode(st.slice(v.frameSteps.length))).player, v.player);
});

test("where a strategy was set or bent, on a turn, and without prices it is not offered", () => {
  const v = { street: 3, source: "live", frame: {} };
  assert.ok(O.canAsk({}, v));
  for (const [t, y] of [[{ lean: {} }, v], [{ lock: [] }, v], [{}, { ...v, street: 2 }], [{}, { ...v, unpriced: true }], [{}, { ...v, frame: undefined }]]) assert.ok(!O.canAsk(t, y));
});
