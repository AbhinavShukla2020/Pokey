// LIBRARY=<folder with index.json and the flops> node --test trainer/test/playbook/library.test.mjs   Plans checked and dealt on really solved flops.
// Nothing runs without the folder. The flops have one river size, so the switch of menu.js is on here.
import fs from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import assert from "node:assert/strict";

const dir = process.env.LIBRARY;
globalThis.pokeyOneRiver = true;
const { install, stopWorkers } = await import("../core/shim.mjs");
await import("../core/dom.mjs");
install();
const plain = globalThis.fetch;
if (dir) globalThis.fetch = async (u) => {
  if (!/data\/flops\//.test(String(u))) return plain(u);
  const b = fs.readFileSync(path.join(dir, path.basename(String(u))));
  return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};
const load = (f) => import("../../web/js/" + f);
const B = await load("playbook.js");
const C = await load("playbook-check.js");
const cards = await load("cards.js");
const drills = await load("drills.js");
after(stopWorkers);
const every = (a) => Object.fromEntries(B.HANDS.map(([k]) => [k, a]));
const plan = (x) => ({ ...B.blank(8), does: every("small"), ...x });
const it = (name, fn) => test(name, { skip: !dir && "LIBRARY is not set" }, fn);

it("a whole flop, the drill, and the way back from a decision", async () => {
  const p = plan({ hero: "BTN", foe: "BB", flop: { high: "ace" } });
  const u = B.savePlan(p);
  const { all, coarse } = await C.flopsFor(p);
  assert.ok(all.length >= 6 && coarse, `${all.length} flops`);
  const f = await drills.wholeFlop(p, all[0]);
  assert.ok(f.all.length > 200, `${f.all.length} hands`);
  assert.ok(Math.abs(f.all.reduce((s, x) => s + x.w, 0) - 1) < 1e-6);
  assert.ok(f.all.every(({ d }) => d.street === 1 && cards.rank(Math.max(...d.board)) === 12 && d.toCall === 0));
  for (let i = 0; i < 6; i++) {
    const d = await drills.drill("book-" + u).make({ now: true });
    const s = B.spotOf(d);
    assert.deepEqual([s.hero, s.foe, s.role, s.side, s.pot, s.facing, s.players], ["BTN", "BB", "raiser", "ip", "raised", "check", 2], d.history.join(", "));
    assert.ok(B.fits(p, s), "a spot of the drill fits its plan");
    assert.equal(B.planBehind(d).hero, "BTN");
  }
  // The same place told by Study.
  const { d } = f.all[0];
  const past = d.trail.filter((x) => x.a);
  assert.deepEqual(B.studySpot(d.entry, past, d.view), { ...B.spotOf(d), board: [...d.board] });
  // Facing a bet, from the other side.
  const q = plan({ hero: "BB", foe: "BTN", facing: "bet", flop: { high: "ace" }, does: { ...every("call"), miss: "fold" } });
  const g = await drills.wholeFlop(q, (await C.flopsFor(q)).all[0]);
  assert.ok(g.all.every(({ d: x }) => x.toCall > 0));
  assert.ok(B.fits(q, B.spotOf(g.all[0].d)));
  B.dropPlan(u);
  assert.equal(drills.drill("book-" + u), undefined);
});

it("a turn plan is dealt its own turn cards only", async () => {
  const p = plan({ hero: "BTN", foe: "BB", street: "turn", turn: "pair", before: "bet", flop: { high: "ace" }, does: every("check") });
  let f = null;
  for (const it of (await C.flopsFor(p)).all) if ((f = await drills.wholeFlop(p, it))) break;
  assert.ok(f, "a turn came up");
  for (const { d } of f.all) assert.ok(B.turnKinds(d.board.slice(0, 3), d.board[3]).includes("pair") && B.spotOf(d).before === "bet");
});

it("a check: only stored flops, in short time, and sizes left open", async () => {
  const p = plan({ hero: "BTN", foe: "BB", flop: { high: "ace" }, does: { ...every("small"), strong: "check" } });
  const steps = [];
  const c = await C.checkPlan(p, { onStep: (x) => steps.push(x) });
  assert.ok(!steps.some((x) => x.solving), "nothing was solved");
  assert.equal(c.flops.length, C.FLOPS);
  assert.equal(new Set(c.flops).size, C.FLOPS);
  const few = plan({ hero: "BTN", foe: "BB", flop: { high: "ace", suits: "mono" }, does: every("small") });
  const d = await C.checkPlan(few);
  assert.ok(d.only < C.FLOPS && d.flops.length === d.only && C.verdict(few, d).lines.join(" ").includes(`Only ${d.only} of our solved flops fit`), "fewer are all taken, and counted");
  assert.ok(c.coarse && c.by.find((x) => x.h === "top").act === "bet");
  const v = C.verdict(p, c);
  console.log(v.head, "|", v.lines.join(" "));
  assert.match(v.lines.join(" "), /not yet which size/);
  const all = await C.flopsFor(p);
  assert.ok(all.all.every((x) => /^btn-bb-A/.test(x.from.id)), "the files of that pot and flop");
});

it("a hand of the check is followed by others like it, not by itself again", async () => {
  const p = plan({ hero: "BTN", foe: "BB", flop: { high: "ace" }, does: every("check") });
  const u = B.savePlan(p);
  const spot = C.asSpot(B.planOf(u), (await C.checkPlan(p)).show[0]);
  assert.equal((await drills.replay(spot)).hero.cards.join(), spot.c.join());
  const next = [];
  for (let i = 0; i < 6; i++) next.push(await drills.similar(spot, { now: true }));
  assert.ok(new Set(next.map((d) => d.key + d.hero.cards)).size > 2, next.map((d) => d.key).join());
  assert.ok(next.every((d) => B.planBehind(d)), "and they belong to the plan's drill");
  B.dropPlan(u);
});
