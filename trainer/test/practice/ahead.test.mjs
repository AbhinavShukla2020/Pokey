// The next street is worked out while the player still thinks: it costs no solve twice, lets a turn or river that is under way finish, and is exactly as good.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers, workers } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const D = await import("../../web/js/drills.js");
const E = await import("../../web/js/engine.js");
const { LATE } = await import("../../web/js/tree.js");
after(stopWorkers);

/** Everything the solver was asked to work out, and how often it was told to stop. */
const sent = () => workers.flatMap((w) => w.sent);
const solves = () => sent().filter((m) => m.req?.op === "solveTo").map((m) => m.req);
const stops = () => sent().filter((m) => m.stop).length;
const top = (d) => d.freq.indexOf(Math.max(...d.freq));
/** A flop decision whose usual answer lets the hand go on to a turn that has to be solved. */
async function onFlop() {
  for (let i = 0; i < 60; i++) {
    const d = await D.drill("cbet-ip").make({}).catch(() => null) || await D.drill("4bet-pots").make({});
    if (d.street === 1 && !d.proxy && !d.rough && !["fold", "show"].includes(d.view.next(top(d)))) return d;
  }
  throw new Error("no such decision");
}

test("the likeliest answer finds the next street ready, solved once and to the same goal", async () => {
  const hand = D.playOn(await onFlop());
  const [n, first] = [solves().length, top(hand.state.decision)];
  hand.think();
  hand.think(); // asking twice is no second job
  const s = await hand.act(first);
  const late = solves().slice(n).filter((r) => r.board.length === 8);
  assert.ok(late.length <= 1, `${late.length} solves of the same turn`);
  if (s.decision?.street === 2) assert.equal(late.length, 1);
  for (const r of late) assert.deepEqual([r.target, r.maxMs], [LATE.turn.target, LATE.turn.maxMs]);
  if (s.decision?.street === 2) assert.ok(s.decision.exploit <= LATE.turn.target, `${s.decision.exploit}`);
  hand.stop();
});

test("another card is looked for only while nobody waits, never the same one twice, and going on ends it at once", async () => {
  for (let go = 0; go < 6; go++) {
    const hand = D.playOn(await onFlop());
    const n = solves().length;
    const job = hand.act(top(hand.state.decision), undefined, { reading: true });
    while (solves().slice(n).length < 2 && (await Promise.race([job.then(() => false), new Promise((r) => setTimeout(r, 20, true))])));
    const t = Date.now();
    hand.hurry();
    const s = await job;
    const turns = solves().slice(n).filter((r) => r.board.length === 8).map((r) => r.board);
    assert.ok(turns.length <= 3 && new Set(turns).size === turns.length, turns.join(" "));
    if (turns.length > 1) assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms after going on`);
    assert.ok(s.decision || s.over);
    hand.stop();
    if (turns.length > 1) return;
  }
});

test("another answer is worked out by itself", async () => {
  for (let go = 0; go < 20; go++) {
    const d = await onFlop();
    const other = d.acts.findIndex((a, i) => i !== top(d) && !["fold", "show"].includes(d.view.next(i)));
    if (other < 0) continue;
    const hand = D.playOn(d);
    hand.think();
    const s = await hand.act(other);
    const steps = s.decision ? s.steps : s.trail.map((x) => x.i);
    assert.equal(steps[d.path.length] ?? steps[0], other, "the hand went on from what was answered");
    hand.stop();
    return;
  }
  assert.fail("no decision with two ways on");
});

test("a flop solved for later makes room when it has only just begun", async () => {
  const d = await onFlop();
  const ranges = [0, 1].map((p) => Array.from({ length: 400 }, (_, i) => [i * 3 + p, 1]));
  const flop = E.solveSpot("a flop for later", { board: "Ts6d4c", pot: 10, stack: [95, 95], ranges, target: 0.00001, maxMs: 120000, maxMb: 300 }).then(() => "solved", (e) => e.message);
  assert.equal(E.worthWaiting(), false);
  const hand = D.playOn(d);
  hand.think();
  const s = await hand.act(top(d));
  assert.ok(s.decision || s.over);
  hand.stop();
  E.stopSolve();
  assert.equal(await flop, "stopped");
});

test("a turn under way is left alone while the player thinks", async () => {
  const d = await onFlop();
  const ranges = [0, 1].map((p) => Array.from({ length: 400 }, (_, i) => [i * 3 + p, 1]));
  const busy = E.solveSpot("another spot", { board: "Ts6d4c2h", pot: 10, stack: [95, 95], ranges, target: 0.002, maxMs: 60000, maxMb: 300 });
  assert.equal(E.worthWaiting(), true);
  const hand = D.playOn(d);
  const was = stops();
  hand.think();
  const r = await busy;
  assert.ok(r.exploit <= 0.002, "it reached its goal");
  assert.equal(stops(), was, "nothing was told to stop");
  await hand.act(top(d));
  hand.stop();
});

test("a hand that is dropped solves nothing more", async () => {
  const hand = D.playOn(await onFlop());
  hand.think();
  hand.stop();
  await new Promise((r) => setTimeout(r, 300));
  const n = solves().length;
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(solves().length, n);
  // And nothing it left behind holds up the next one.
  const next = D.playOn(await onFlop());
  const s = await next.act(top(next.state.decision));
  assert.ok(s.decision || s.over);
  next.stop();
});
