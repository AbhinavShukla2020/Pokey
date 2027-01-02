// Which questions on a flop come next (web/js/choose-flop.js), with the switch FLOP_CHOICE on: no habit gets through, no lesson again and again, none without a grade.
//   node --test test/practice/choosing-flops.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.pokeyAllSpots = false;
const F = await import("../../web/js/choose-flop.js");
const D = await import("../../web/js/drills.js");
after(stopWorkers);

test("a type says what each habit gets right", () => {
  const by = (t) => Object.fromEntries(F.HABITS[F.readType(t).facing ? "facing" : "own"].map((h, i) => [h.id, F.rightBy(t)[i]]));
  assert.equal(by("pair:r0x1")["bets any pair"], false);
  assert.equal(by("pair:r0x1")["bets top pair"], true);
  assert.equal(by("air+draw:c?f0r1")["calls with a pair or a draw"], null, "no grade is neither right nor wrong");
});

test("the weights hold every habit near its limit, where there are hands for it", () => {
  const supply = { "air:c0f1r0": 900, "pair:c1f0r0": 900, "pair:c0f1r0": 300, "air+draw:c1f0r0": 400, "air+draw:c0f1r0": 90, "top:c0f0r1": 200, "top:c1f0r0": 500, "air:c0f0r1": 200, "ace:c1f0r0": 200, "ace:c0f1r0": 300 };
  const w = F.weigh(supply, { most: 0.55 });
  assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b) - 1) < 1e-6);
  F.HABITS.facing.forEach((h, i) => { const yes = Object.keys(w).reduce((a, t) => a + (F.rightBy(t)[i] ? w[t] : 0), 0); assert.ok(yes < 0.6, `${h.id}: ${yes}`); });
});

test("in the app: hands with a grade, no lesson twice in a row all the time, and no habit right in more than two of three", async () => {
  await D.listsIn;
  globalThis.pokeyFlopChoice = "on";
  let seed = 5;
  const was = Math.random;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  try {
    for (const id of ["cbet-ip", "vs-cbet"]) {
      const [avoid, types] = [[], []];
      for (let i = 0; i < 120; i++) {
        const d = await D.drill(id).make({ stored: true, wide: false, level: 2, avoid: new Set(avoid), flops: [] });
        const t = F.typeOf(d.look, d.hero.cards, d.board);
        assert.ok(t, `${d.sig} has a grade`);
        assert.ok(!avoid.includes(d.sig));
        avoid.push(d.sig), types.push(t);
      }
      assert.ok(types.filter((t, i) => i && F.lessonOf(t) === F.lessonOf(types[i - 1])).length < 12);
      const n = F.HABITS[id === "cbet-ip" ? "own" : "facing"].map((h, i) => { const l = types.map((t) => F.rightBy(t)[i]).filter((x) => x !== null); return [h.id, l.filter(Boolean).length / l.length]; });
      for (const [h, x] of n) assert.ok(x < 0.67, `${id}, ${h}: ${x}`);
    }
  } finally {
    Math.random = was;
    delete globalThis.pokeyFlopChoice;
  }
});

test("the list of what each flop can ask is that of today's grades (else: node trainer/flop-choice.mjs)", async () => {
  const { choice } = await import("../../flop-choice.mjs");
  const { default: fs } = await import("node:fs");
  const kept = JSON.parse(fs.readFileSync(new URL("../../web/data/flop-choice.json", import.meta.url), "utf8")).drills;
  const now = await choice(["cbet-ip", "3bet-pots"]); // the others come from the same code
  for (const [id, x] of Object.entries(now)) assert.deepEqual(JSON.parse(JSON.stringify(x)), kept[id], id);
});

test("a habit that got through too often lately meets the hands it gets wrong", () => {
  const list = [{ t: "top:r1x0", w: 10 }, { t: "top:r0x1", w: 1 }, { t: "air:r1x0", w: 1 }, { t: "pair:r0x1", w: 10 }];
  const share = (past) => { let n = 0; for (let i = 0; i < 2000; i++) n += ["top:r0x1", "air:r1x0"].includes(F.nextType(list, { past, most: 0.5, rnd: () => (i + 0.5) / 2000 })); return n / 2000; };
  const easy = Array.from({ length: 20 }, (_, i) => (i % 2 ? "top:r1x0" : "pair:r0x1")); // whoever bets top pair and checks the rest had all of these right
  assert.ok(share(easy) > 3 * share([]), `${share(easy)} ${share([])}`);
});

test("Hard: only hard hands and ones the plain play gets right, no small pot, and it ends with a word instead of easy hands; asked for, they come again", { timeout: 200000 }, async () => {
  await D.listsIn;
  globalThis.pokeyFlopChoice = "on";
  let seed = 9;
  const was = Math.random;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  try {
    const avoid = [];
    const pots = new Set();
    let end = null;
    for (let i = 0; i < 700 && !end; i++) {
      const d = await D.drill("4bet-pots").make({ stored: true, wide: false, level: 2, hard: true, avoid: new Set(avoid), flops: [] }).catch((e) => void (end = e));
      if (!d) break;
      assert.ok(d.look.hard || (d.look.twin && d.look.plain), d.sig);
      assert.ok(!avoid.includes(d.sig) && !d.before);
      avoid.push(d.sig);
    }
    assert.ok(avoid.length > 60 && end?.spent && end.again && /one simple habit/.test(end.message), `${avoid.length} ${end?.message}`);
    let old = 0;
    for (let i = 0; i < 60; i++) {
      const d = await D.drill("4bet-pots").make({ stored: true, wide: false, level: 2, hard: true, back: true, avoid: new Set(avoid), flops: [] });
      assert.ok(d.round, "said that they come round");
      assert.equal(!!d.before, avoid.includes(d.sig), "and which one, after the answer");
      assert.ok(!avoid.slice(-60).includes(d.sig));
      old += !!d.before;
      if (avoid.includes(d.sig)) avoid.splice(avoid.indexOf(d.sig), 1);
      avoid.push(d.sig);
    }
    assert.ok(old > 20, `${old} came again`);
    for (let i = 0; i < 150; i++) pots.add((await D.drill("3bet-pots").make({ stored: true, wide: false, level: 2, hard: true, avoid: new Set(), flops: [] })).entry.match);
    assert.deepEqual([...pots].sort(), ["btn-bb3", "btn-sb3", "co-bb3"]);
  } finally {
    Math.random = was;
    delete globalThis.pokeyFlopChoice;
  }
});

test("a lucky run of a habit is no end: only where hands that fool it were looked for and not found", () => {
  const easy = Array.from({ length: 40 }, (_, i) => (i % 2 ? "top:r1x0" : "pair:r0x1"));
  const tries = (gone) => Array.from({ length: 30 }, (_, i) => +(i >= gone));
  assert.ok(F.getsThrough(easy, tries(15), 0.45) && !F.getsThrough(easy, tries(2), 0.45) && !F.getsThrough(easy.slice(0, 20), tries(15), 0.45));
});
