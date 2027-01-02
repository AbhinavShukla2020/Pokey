// 4-bet pots graded only where several solutions agree: of those only the cutoff against the button passed its test (bot/eval/FOURBET-AGREE.md). Here: what ships, the gate of the drill beside that on
// 3-bet pots, and how seldom such a pot comes. What both drills have in common is in threebet-agree.test.mjs. Each state of the file needs a page of its own, so the file runs itself again with CASE set.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { install, rng, stopWorkers } from "../core/shim.mjs";

const SHIPS = fileURLToPath(new URL("../../web/data/agree.json", import.meta.url));
const FLOPS = new URL("../../web/data/flops/", import.meta.url);
const { CASE } = process.env;

if (CASE) {
  const [what, file] = CASE.split("|");
  globalThis.pokeyAllSpots = what === "all";
  if (process.env.CHOICE) globalThis.pokeyFlopChoice = process.env.CHOICE;
  Math.random = rng(11);
  install({ library: "bare", data: { "agree.json": file } });
  const load = (f) => import(`../../web/js/${f}.js`);
  const [D, T, M, G, Day] = [await load("drills"), await load("trust"), await load("model"), await load("agree"), await load("daily")];
  const { goesOn } = await load("hand-line");
  await D.flopsIn;
  await G.agreeIn();
  await new Promise((r) => setTimeout(r, 20));
  const [three, four] = [D.drill("3bet-pots"), D.drill("4bet-pots")];
  const out = { on: [T.SURE.has(three.id), T.SURE.has(four.id)], listed: D.DRILLS.includes(four), street: four.plan.street, weight: [three.weight, four.weight], hands: [] };
  out.sure = Object.fromEntries(["co-btn4-Jh7s4s", "btn-bb4-Jh7s4s", "btn-bb3-AcQd3d"].map((id) => [id, [1, 2].map((s) => D.isSure({ k: `${id}|0`, s }))]));
  if (what === "deal") for (let k = 0; k < 80; k++) {
    const x = await four.make({ level: 1 + (k % 3), ...(k % 2 && { wide: false }) });
    const main = M.grade(x, M.mainOf(x));
    out.hands.push({ flop: x.flop, street: x.street, agree: x.view.agree === true, right: main.score === 100 && M.counts(main), ends: x.acts.every((_, i) => goesOn(x, i) === null), sure: D.isSure({ k: x.key, s: 1 }), sized: x.acts.some((_, i) => M.grade(x, i).wrongSize || M.grade(x, i).size), seat: x.seats[x.hero.seat].name, side: x.toCall > 0 });
  }
  if (what === "share") {
    // A new player, one who gets these pots wrong, and one whose results point to them.
    const fresh = D.profile([], []);
    const poor = { ...fresh, drills: { ...fresh.drills, [four.id]: { n: 6, need: 0.6 } } };
    const found = [{ drills: [four.id], drill: four.id, focus: { street: 1 }, sure: "yes" }];
    const sign = D.profile([], found);
    out.wanted = sign.wanted;
    for (const [name, pr] of Object.entries({ fresh, poor, sign })) {
      const post = D.DRILLS.filter((d) => d.street > 0);
      const past = [];
      let n = 0;
      let n3 = 0;
      for (let k = 0; k < 12000; k++) { const d = D.choose(pr, past.slice(-6).map((y) => y.id), D.owed(pr, past, post)); past.push(d); n += d === four; n3 += d === three; if (past.length > 60) past.shift(); }
      let day = 0;
      let all = 0;
      for (let k = 0; k < 40; k++) for (const x of Day.plan(pr, [], D.DRILLS, D.ALIKE).todo) all++, day += x.id === four.id;
      out[name] = { endless: n / 12000, three: n3 / 12000, day: day / all };
    }
  }
  console.log("FOUND" + JSON.stringify(out));
  await stopWorkers();
  process.exit(0);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agree4-"));
after(() => fs.rmSync(dir, { recursive: true }));
const ships = JSON.parse(fs.readFileSync(SHIPS, "utf8"));
const ids = Object.keys(ships.flops);
const fours = ids.filter((x) => x.startsWith("co-btn4-"));
const fileOf = (l) => { const f = path.join(dir, `${l.length}-${l[0]}.json`); fs.writeFileSync(f, JSON.stringify({ ...ships, flops: Object.fromEntries(l.map((x) => [x, ships.flops[x]])) })); return f; };
const page = (what, file = SHIPS, CHOICE = "") => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, NODE_TEST_CONTEXT: "", CHOICE, CASE: `${what}|${file}` }, encoding: "utf8", maxBuffer: 1e8 }).split("FOUND")[1]);

// The first 27 graded flops of 3-bet pots, which the work on 4-bet pots must not change. More are added beside them (agree.mjs).
const FIRST = "btn-bb3-AcQd3d btn-bb3-Ad8c5c btn-bb3-Ah4d3c btn-bb3-As2s2h btn-bb3-Jc7d6d btn-bb3-Jh8s3s btn-bb3-Kc3s2h btn-bb3-Kc4d2d btn-bb3-Kd7h6s btn-bb3-Qh7s3s btn-bb3-QsTh4h btn-sb3-7s7c3h btn-sb3-AdAc6c btn-sb3-Jh9d4c btn-sb3-QsQc8h btn-sb3-Th9d3c btn-sb3-TsTc6h co-bb3-6s3c2c co-bb3-AhJs5s co-bb3-KhJs9s co-bb3-Qd9d8d co-bb3-Qs7s2s co-bb3-Th8h2h co-sb3-8c5s3h co-sb3-KsJh4c utg-bb3-9d8h6h utg-sb3-7h6h3h".split(" ");
test("what ships: the first 3-bet pots letter by letter as they were, of the 4-bet pots only the one that passed", () => {
  assert.ok(ids.length - fours.length >= 27);
  assert.ok(ids.every((x) => /^(btn|co|utg)-[bs]b3-|^co-btn4-/.test(x)), ids.join(" "));
  assert.equal(createHash("sha256").update(JSON.stringify(FIRST.map((x) => ships.flops[x]))).digest("hex"), "f78453161d9ae1d97af2eb9379cd4f61c061f390978508eb837c9f1c7c72ba82");
  assert.ok(fours.length >= 12);
});
test("every stored flop of that pot has its tree, its charts and its accuracy", () => {
  const head = (f) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(f, FLOPS))); return JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))); };
  const all = fs.readdirSync(FLOPS).filter((f) => f.startsWith("co-btn4-")).map((f) => [f, head(f)]);
  const of = (h) => JSON.stringify(["line", "seats", "pot", "stack", "betting", "values", "charts", "menu", "match", "target", "bits"].map((k) => h[k]));
  for (const [f, h] of all) { assert.equal(`${h.id}.bin`, f); assert.equal(of(h), of(all[0][1]), f); assert.ok(h.exploit <= 0.00100001, f); }
  assert.deepEqual(fours.filter((x) => !all.some(([f]) => f === `${x}.bin`)), []);
});
test("the two drills open each by its own flops", () => {
  const only3 = page("gate", fileOf(ids.filter((x) => !fours.includes(x))));
  assert.deepEqual([only3.on, only3.listed, only3.street, only3.weight[1]], [[true, false], false, [1, 1, 2, 3], 0.35]);
  assert.deepEqual(page("gate", fileOf([...ids.filter((x) => !fours.includes(x)), ...fours.slice(0, 11)])).on, [true, false]);
  assert.deepEqual(page("gate", fileOf(fours.slice(0, 12))).on, [false, true]);
  const both = page("gate");
  assert.deepEqual([both.on, both.listed, both.street], [[true, true], true, [1]]);
  assert.deepEqual(both.sure, { "co-btn4-Jh7s4s": [true, false], "btn-bb4-Jh7s4s": [false, false], "btn-bb3-AcQd3d": [true, false] });
});
test("with every kind of spot asked for, the drill is as it was: all streets, its old weight", () => {
  const x = page("all");
  assert.deepEqual([x.listed, x.street, x.weight[1]], [true, [1, 1, 2, 3], 0.35]);
});
test("it deals only flops of the cutoff against the button, both seats, with and without a bet, and only what has a right answer", () => {
  // Flops by what habits get wrong (choose-flop.js) leave out the decisions without a bet: in all the 48 flops two hands have something to get wrong there, and the two would come again and again.
  for (const [way, sides] of [["off", 2], ["on", 1]]) {
    const { hands } = page("deal", SHIPS, way);
    for (const h of hands) assert.ok(fours.includes(h.flop) && h.street === 1 && h.agree && h.right && h.ends && h.sure && !h.sized, JSON.stringify(h));
    assert.equal(new Set(hands.map((h) => h.seat)).size, 2, `${way}: seats`);
    assert.equal(new Set(hands.map((h) => h.side)).size, sides, `${way}: with and without a bet`);
    assert.ok(new Set(hands.map((h) => h.flop)).size >= 10);
  }
});
test("such a pot comes as seldom as it should: no spots are set aside for it, and it stays far behind the 3-bet pots", () => {
  const x = page("share");
  console.log(JSON.stringify(x));
  assert.ok(x.fresh.endless > 0.001 && x.fresh.endless < 0.015, `${x.fresh.endless}`);
  assert.ok(x.fresh.endless < 0.2 * x.fresh.three);
  for (const k of ["poor", "sign"]) assert.ok(x[k].endless < 0.04, `${k} ${x[k].endless}`);
  for (const k of ["fresh", "poor", "sign"]) assert.ok(x[k].day < 0.05, `${k} ${x[k].day}`);
  assert.ok(!(x.wanted || []).flat().includes("4bet-pots"));
});
