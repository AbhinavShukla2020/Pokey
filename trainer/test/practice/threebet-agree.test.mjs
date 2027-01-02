// 3-bet pots graded only where several solutions agree: the maker of the file (agree.mjs), the grade that comes from it, and the gate of the drill. The rule: bot/eval/THREEBET-AGREE.md.
// The data here is made up: the other "solutions" are the stored flop itself, changed for some hands. Each state of the file needs a page of its own, so the file runs itself again with CASE set.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { install, stopWorkers } from "../core/shim.mjs";

const A = await import("../../agree.mjs");
const FLOPS = new URL("../../web/data/flops/", import.meta.url);
const binOf = (id) => zlib.gunzipSync(fs.readFileSync(new URL(`${id}.bin`, FLOPS)));
const ids = fs.readdirSync(FLOPS).filter((f) => /^(btn-bb3|co-btn3)-/.test(f)).map((f) => f.slice(0, -4));
const some = [...ids.filter((x) => x.startsWith("btn-bb3")).slice(0, 8), ...ids.filter((x) => x.startsWith("co-btn3")).slice(0, 8)];
const { CASE } = process.env;

if (CASE) {
  // A page with one state of the file. It prints what it finds.
  const [n, sure, file] = CASE.split("|");
  globalThis.pokeyAllSpots = sure !== "sure";
  install({ library: "bare", data: { "agree.json": file } });
  const load = (f) => import(`../../web/js/${f}.js`);
  const [D, T, M, G, R] = [await load("drills"), await load("trust"), await load("model"), await load("agree"), await load("because")];
  const { goesOn } = await load("hand-line");
  const { openBook } = await load("flop-pool");
  const { plain } = await load("plain");
  const { parse } = await load("cards");
  await D.flopsIn;
  await G.agreeIn();
  await new Promise((r) => setTimeout(r, 20));
  const d = D.drill("3bet-pots");
  const out = { on: T.SURE.has("3bet-pots"), listed: D.DRILLS.includes(d), drills: D.DRILLS.map((x) => x.id), sure: [...T.SURE], street: d.plan.street, marks: 0, hands: [], later: null, hj: D.isSure({ k: "hj-btn3-Kd8c5h|0", s: 1 }) };
  if (+n) {
    const own = Object.keys(JSON.parse(fs.readFileSync(file)).flops);
    out.card = [D.isSure({ k: `${own[0]}|0`, s: 1 }), D.isSure({ k: `${own[0]}|0.0.2c`, s: 2 }), D.isSure({ k: `${ids.find((x) => !own.includes(x))}|0`, s: 1 })];
    for (let k = 0; k < 60; k++) {
      const x = await d.make({ level: 1 + (k % 3), ...(k % 5 === 4 && { hard: true }), ...(k % 2 && { wide: false }) }).catch((e) => { if (k % 5 === 4) return null; throw e; });
      if (!x) continue;
      const g = M.byKind(x).map((y) => M.grade(x, y.i));
      const main = M.mainOf(x);
      await R.meet(x);
      const say = x.acts.map((_, i) => [M.grade(x, i), M.unsureSay(M.grade(x, i)), R.because(x, i)?.lead, plain(x, i)?.text]);
      out.hands.push({
        known: own.includes(x.flop), seats: x.seats.length, street: x.street, same: x.view.agree === true, right: g.filter((y) => M.counts(y) && y.score === 100).length, main: M.grade(x, main).score === 100 && M.counts(M.grade(x, main)), ends: x.acts.every((_, i) => goesOn(x, i) === null), sure: D.isSure({ k: x.key, s: 1 }) && !D.isWide({ k: x.key, s: 1 }) && !x.wide, // no word that the ranges are too wide, and a missed one comes back
        
        // A play without a grade is never spoken of as a mistake, and where the other solutions are the reason the words say so.
        bad: say.filter(([y, , , t]) => !M.counts(y) && /\b(mistake here|is a mistake|is wrong)\b/.test(t || "")).map((y) => y[3]),
        split: say.filter(([y]) => y.split).map(([, u, l, t]) => [u, l, t]),
        sized: x.acts.some((_, i) => M.grade(x, i).wrongSize || M.grade(x, i).size), again: k < 6 ? await D.replay({ k: x.key, c: x.hero.cards, p: x.seats[x.hero.seat].name, d: d.id, pot: x.pot }).then((y) => JSON.stringify(y.acts.map((_, i) => M.grade(y, i))) === JSON.stringify(x.acts.map((_, i) => M.grade(x, i)))) : true,
      });
    }
    const mix = (await load("mix")).endlessMix();
    out.endless = 0;
    for (let k = 0; k < 150; k++) out.endless += (await mix.source({ avoid: new Set(), flops: [], signal: new AbortController().signal, fast: true }).catch(() => null))?.view?.agree === true;
    const near = await D.similar({ k: `${own[0]}|0`, c: parse("QsQh"), p: "BTN", d: d.id, s: 1, b: parse(own[0].slice(-6)), acts: ["x", "b5"], f: [50, 50] }, { now: true }).catch((e) => ({ flop: e.message }));
    out.near = near.flop;
    // A turn after such a flop: no grade, and the reason is said.
    const e = D.flops().find((x) => x.id === own[0]);
    const tree = await openBook(e);
    const v = await tree.node([0, 0, name0(e.board)]);
    const [c, h] = [...v.hands].find(([x]) => v.reach[v.player][x] > 0.3);
    const { COMBOS } = await load("cards");
    const t = { kind: "postflop", street: 2, board: v.board, pot: v.pot, toCall: 0, seats: v.stacks.map((stack, i) => ({ stack, bet: 0, hero: i === v.player, name: ["BB", "BTN"][i] })), hero: { seat: v.player, cards: COMBOS[c] }, acts: v.acts, freq: h.freq, ev: h.ev, view: v, tree, steps: [0, 0, name0(e.board)], trail: [] };
    await R.meet(t);
    out.later = { grades: t.acts.map((_, i) => M.grade(t, i).grade), lead: R.because(t, 0).lead };
  } else for (const id of some.slice(0, 4)) {
    const t = await openBook(D.flops().find((x) => x.id === id));
    for (const x of t.stored.values()) { const v = await t.node(x.s); out.marks += !!(v.agree || v.ungraded || t.agreed || [...v.hands.values()].some((h) => "agree" in h)); }
  }
  console.log("FOUND" + JSON.stringify(out));
  await stopWorkers();
  process.exit(0);
}
function name0(board) { return ["2c", "2d", "2h", "2s", "3c"].find((c) => !board.includes(c)); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agree-"));
after(() => fs.rmSync(dir, { recursive: true }));
/** The flop with some hands of one decision changed, or of all without `at`: change(hand number, {freq, ev} by action) gives new values, or null to take the hand out. */
function bend(id, at, change) {
  const b = Buffer.from(binOf(id));
  const n = b.readUInt32LE(0);
  const head = JSON.parse(b.subarray(4, 4 + n));
  for (const x of head.nodes.filter((y) => at === undefined || y.s.join(".") === at)) {
    const [hs, na, from] = [head.hands[x.p].length, x.acts.length, 4 + n + x.off];
    for (let i = 0; i < hs; i++) {
      const e = x.acts.map((_, a) => from + na * hs + 2 * (a * hs + i));
      if (b.readInt16LE(e[0]) === -32768) continue;
      const y = change(i, { freq: x.acts.map((_, a) => b[from + a * hs + i]), ev: e.map((o) => b.readInt16LE(o)) });
      if (y === null) e.forEach((o) => b.writeInt16LE(-32768, o));
      else if (y) y.freq.forEach((f, a) => (b[from + a * hs + i] = f)), y.ev.forEach((v, a) => b.writeInt16LE(Math.round(v), e[a]));
    }
  }
  return b;
}
const fileOf = async (n) => {
  const flops = {};
  for (const id of some.slice(0, n)) {
    // The other solution never mixes: it makes our favourite action always, and every other one is far behind. So where ours does two things, only one of them keeps its grade. Every seventh hand it plays another way.
    const other = bend(id, undefined, (i, h) => ((top) => ({ freq: h.freq.map((_, a) => (a === top ? 200 : 0)), ev: h.ev.map((_, a) => (a === top ? 1000 : 100)) }))(i % 7 ? h.freq.indexOf(Math.max(...h.freq)) : i % h.freq.length));
    flops[id] = (({ sum, at }) => ({ sum, at }))(await A.agree(binOf(id), [binOf(id), other]));
  }
  const f = path.join(dir, `agree-${n}.json`);
  fs.writeFileSync(f, A.textOf(flops, ["a", "b"]));
  return f;
};
const page = (n, sure, file) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, NODE_TEST_CONTEXT: "", CASE: [n, sure, file].join("|") }, encoding: "utf8", maxBuffer: 1e8 }).split("FOUND")[1]);

test("the rule for one play", () => {
  const p = (played, loss) => ({ played, loss });
  assert.equal(A.verdict(1, 0, [p(true, 0), p(true, 0.02)]), 1);
  assert.equal(A.verdict(1, 0, [p(true, 0), p(false, 0.0049)]), 1); // not made there, but level
  assert.equal(A.verdict(1, 0, [p(true, 0), p(false, 0.005)]), 0);
  assert.equal(A.verdict(0, 0.03, [p(false, 0.03), p(false, 0.2)]), 2);
  assert.equal(A.verdict(0, 0.0299, [p(false, 0.2), p(false, 0.2)]), 0);
  assert.equal(A.verdict(0, 0.2, [p(false, 0.2), p(false, 0.0299)]), 0);
  assert.equal(A.verdict(0, 0.2, [p(false, 0.2), p(true, 0.2)]), 0);
  assert.equal(A.verdict(-1, 0.2, [p(false, 0.2)]), 0); // the app has no grade itself
  assert.equal(A.verdict(1, 0, [p(true, 0), undefined]), 0); // a voter without the hand
});
test("the maker: agreement with itself is our own grade from 3% on; one voter who differs, or lacks the hand, takes the grade away", async () => {
  const id = some[0];
  const own = binOf(id);
  const all = await A.agree(own, [own, own]);
  assert.ok(all.right > 0 && all.wrong > 0);
  await A.check(own, id, { flops: { [id]: all } });
  const row = all.at["0"];
  const firm = [...row.check].findIndex((x, i) => x === "1" && row.raise[i] === "2");
  const other = [...row.check].findIndex((x, i) => i !== firm && x === "1");
  const out = await A.agree(own, [own, bend(id, "0", (i, h) => (i === firm ? { freq: h.freq.map((_, a) => (a ? 200 / (h.freq.length - 1) : 0)), ev: h.ev.map((_, a) => (a ? 1000 : 500)) } : i === other ? null : undefined))]);
  for (const k of ["check", "raise"]) {
    for (const i of [firm, other]) assert.equal(out.at["0"][k][i], "0");
    assert.equal([...out.at["0"][k]].filter((x, i) => x !== row[k][i] && i !== firm && i !== other).length, 0);
  }
  await A.check(own, id, { flops: { [id]: out } });
  await assert.rejects(A.agree(own, [binOf(some[1])]), /not the same flop/);
  // A solution that is not the one the verdicts were made from: then nothing has a grade.
  await assert.rejects(A.check(own, id, { flops: { [id]: { ...out, sum: 1 } } }), /the app says 0/);
});
test("the file is plain: nothing in it looks encoded", async () => {
  const { fault } = await import("../../encoded.mjs");
  assert.equal(fault("data/agree.json", fs.readFileSync(await fileOf(2))), null);
  assert.equal(A.textOf({}, []), "{}\n");
});
test("without verdicts nothing changes: no file, an empty one, the one that ships while it is empty", () => {
  fs.writeFileSync(path.join(dir, "empty.json"), "{}");
  const usual = ["open", "bb-defend", "vs-open", "vs-3bet", "cbet-ip", "vs-cbet", "turn-barrel", "turn-defence", "river-call", "river-bet", "turn-probe", "draws", "vs-raise", "river-catch", "river-bluff", "turn-again", "river-thin", "how-much"];
  for (const mode of ["sure", "all"]) {
    const l = ["missing.json", "empty.json"].map((f) => page(0, mode, path.join(dir, f)));
    assert.deepEqual(l[0], l[1]);
    assert.deepEqual(l[0].sure, usual);
    assert.deepEqual([l[0].on, l[0].listed, l[0].street, l[0].marks, l[0].hj], [false, mode === "all", [1, 1, 2], 0, false]);
  }
});
test("fewer than twelve flops: the drill stays shut", async () => {
  const x = page(0, "sure", await fileOf(11));
  assert.deepEqual([x.on, x.listed, x.street], [false, false, [1, 1, 2]]);
});
test("from twelve on it is on the list, and deals only those flops, only what has a right answer, and nothing after the flop", async () => {
  const x = page(12, "sure", await fileOf(12));
  assert.deepEqual([x.on, x.listed, x.street], [true, true, [1]]);
  assert.deepEqual(x.card, [true, false, false]);
  assert.equal(x.hj, false);
  assert.ok(x.hands.length >= 48, String(x.hands.length));
  for (const h of x.hands) {
    assert.ok(h.known && h.same && h.street === 1 && h.right > 0 && h.main && h.ends && h.sure && h.again && !h.sized, JSON.stringify(h));
    assert.deepEqual(h.bad, []);
    for (const [u, l, t] of h.split) assert.ok(/^Other good preflop ranges could change this answer/.test(u) && /^Other good preflop ranges/.test(l) && /^Other good preflop ranges/.test(t), JSON.stringify([u, l, t]));
  }
  assert.ok(x.hands.some((h) => h.split.length), "no play without agreement came up");
  assert.ok(some.slice(0, 12).includes(x.near), x.near);
  assert.ok(x.later.grades.every((g) => g === "unsure"));
  assert.match(x.later.lead, /^Other good preflop ranges could change this answer/);
});
test("Endless deals them too", async () => {
  const x = page(12, "sure", await fileOf(12));
  assert.ok(x.endless > 0, `${x.endless} of 150`);
});
test("the file that ships is empty or made by the rule as planned, from the flops that ship", async () => {
  const x = JSON.parse(fs.readFileSync(new URL("../../web/data/agree.json", import.meta.url)));
  if (!x.flops) return assert.deepEqual(x, {});
  assert.deepEqual(x.voters, A.VOTERS);
  const { sumOf } = await import("../../web/js/agree.js");
  for (const [id, y] of Object.entries(x.flops)) { const t = A.open(binOf(id)); assert.equal(sumOf(t.buf, t.base), y.sum, id); }
});
