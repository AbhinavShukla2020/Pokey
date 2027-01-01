// Is solve.mjs put together right? Without solving: node check.mjs SOLVES   Turns and rivers are made up in the place where tree.js would call the solver; flops, ranges, ways and grades are the real ones.
import assert from "node:assert/strict";
import fs from "node:fs";
import { FINE, run } from "./solve.mjs";
const web = new URL("../../../trainer/web/js/", import.meta.url);
const { Tree } = await import(new URL("tree.js", web));
const { stopWorkers } = await import(new URL("../../test/core/shim.mjs", web));

const asked = [];
let tilt = 0; // another "solution"
Tree.prototype.solveNow = async function (key, steps, from) {
  const street = from.board.length === 4 ? "turn" : "river";
  const fine = this.sizes === FINE[street].sizes;
  const req = this.request(from); // the very request the solver would get
  asked.push({ street, fine, req });
  const held = req.ranges.map((r) => ((top) => new Set(r.filter(([, w]) => w > top * 1e-3).map(([c]) => c)))(Math.max(...r.map(([, w]) => w)))); // the engine leaves out all others (deal_hands in solver.rs)
  if (held.some((h) => !h.size)) throw new Error("one of the ranges is empty on this board"); // as the engine says it
  const sizes = fine ? FINE[street].sizes[`${street}Bet`] : street === "turn" ? [0.5, 1, 1.5] : [0.33, 0.75, 1.3];
  const bets = (pot) => sizes.map((x) => ({ t: "b", to: Math.round(x * pot * 100) / 100 }));
  const extra = { source: "live", exploit: req.target, frame: from, frameSteps: steps };
  const put = (st, f, player, acts) => this.keep(st.join("."), f, { player, acts, hands: new Map([...f.reach[player].keys()].filter((c) => held[player].has(c)).map((c) => {
    const w = acts.map((_, i) => 1 + Math.sin(c * 1.7 + i * 2.3 + tilt) + 0.05);
    const all = w.reduce((a, b) => a + b, 0);
    return [c, { freq: w.map((x) => x / all), ev: w.map((x) => x * 2) }];
  })) }, extra);
  const on = (st, v, i) => ({ ...v.after(i), reach: v.reachAfter(i), board: v.board });
  const reply = (st, v) => v.acts.forEach((a, i) => a.t === "b" && put([...st, i], on(st, v, i), 1 - v.player, [{ t: "f" }, { t: "c" }]));
  const root = put(steps, from, 0, [{ t: "x" }, ...bets(from.pot)]);
  reply(steps, root);
  reply([...steps, 0], put([...steps, 0], on(steps, root, 0), 1, [{ t: "x" }, ...bets(from.pot)]));
  return root;
};

const solves = process.argv[2];
const spots = JSON.parse(fs.readFileSync(new URL("test.json", import.meta.url), "utf8"));
let rivers = 0;
let most = 0;
let never = 0;
for (const spec of spots.filter((x) => x.set === "choose").filter((_, i) => process.env.ALL || i % 9 === 0)) {
  asked.length = tilt = 0;
  const app = await run(spec, "app", null, solves);
  const both = (r) => r.at.every((x) => x.acts && typeof x.facing === "boolean" && x.rare >= 0.05);
  assert.ok(both(app.turn) && app.turn.rows.some((r) => r[7] === 1) && app.turn.rows.some((r) => r[7] === 0));
  const all = app.turn.rows.filter((r) => r[0] === 0 && r[2] === "check").reduce((a, r) => a + r[6], 0);
  assert.ok(Math.abs(all - 1) < 1e-3, `the shares of the first decision add up to ${all}`);
  assert.equal(asked[0].req.target, 0.001);
  assert.deepEqual(asked[0].req.sizes.turnBet, [0.5, 1, 1.5]);
  const board = asked[0].req.board;
  assert.equal(board, spec.flop + spec.turn);
  assert.ok(app.line && !app.line.some((x) => x[0] === "r") && app.line[0] === "x");
  assert.equal(asked[1].req.board, board + spec.river);
  assert.equal(asked[1].req.target, 0.00005);
  rivers++;
  if (process.env.SHOW) console.log(spec.id, app.line.join(' '));
  // The same solution again agrees with itself, whatever its ranges.
  for (const s of ["long", "dec23", "s102", "s103", "next", "gtopen", "finer"]) {
    asked.length = 0;
    const x = await run(spec, s, app, solves);
    if (x.turn.lacks) { assert.ok(s !== "finer" && x.river.lacks); never++; continue; }
    const parts = s === "finer" ? [["turn", app.turn], ["riverA", app.river], ["riverB", app.river]] : [["turn", app.turn], ["river", app.river]];
    assert.equal(asked.length, parts.length);
    for (const [k, mine] of parts) {
      assert.equal(x[k].at.length, mine.at.length);
      assert.ok(!x[k].at.includes(null), `${s} ${k}: a decision was not found`);
      const own = new Map(mine.rows.map((r) => [r.slice(0, 3).join(), r]));
      const hit = x[k].rows.filter((r) => own.has(r.slice(0, 3).join()));
      assert.ok(hit.length > 0.98 * mine.rows.length, `${s} ${k}: ${hit.length} of ${mine.rows.length}`);
      if (s !== "finer") for (const r of hit) assert.ok(Math.abs(r[3] - own.get(r.slice(0, 3).join())[3]) < 2e-4);
    }
    if (s === "finer") {
      assert.ok(asked.every((q) => q.fine));
      // River A begins with the ranges the app has: to the last hand.
      const [a, top] = [asked.at(-1).req, app.start.river.ranges.map((r) => Math.max(...r.map((y) => y[1])))];
      assert.deepEqual(a.ranges.map((r) => r.map(([c]) => c)), app.start.river.ranges.map((r, p) => r.filter((y) => y[1] > top[p] * 0.001).map(([c]) => c)));
      assert.ok(Math.abs(a.pot - app.start.river.pot) < 1e-9 && x.riverA.lifted === 0);
    } else {
      assert.ok(asked.every((q) => !q.fine));
      // Every hand that the app's solver had on the turn is in this request too, and the ranges are not ours.
      const held = asked[0].req.ranges.map((r) => new Map(r.filter(([, w]) => w > 1e-3)));
      app.start.turn.ranges.forEach((r, p) => { const top = Math.max(...r.map((y) => y[1])); for (const [c, w] of r) if (w > 0.01 * top) assert.ok(held[p].has(c), `${s}: hand ${c} is left out`); });
      assert.ok(app.start.turn.ranges.some((r, p) => r.some(([c, w]) => Math.abs((held[p].get(c) ?? 0) - w / Math.max(...r.map((y) => y[1]))) > 0.05)));
      if (process.env.SHOW) console.log('  ', s, x.turn.lifted, x.river.lifted);
      most = Math.max(most, x.turn.lifted, x.river.lifted);
    }
  }
}
await assert.rejects(run({ ...spots[0], line: ["b1.11", "c"] }, "app", null, solves), /another tree/);
console.log(`right: ${rivers} turns with their rivers, 8 sources each, nothing solved; the hands added are at most ${(100 * most).toFixed(1)}% of a range; ${never} times a source never goes that way`);
await stopWorkers();
