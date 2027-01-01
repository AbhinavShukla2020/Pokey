// Turns and rivers for Practice, solved ahead: web/data/late/, read by web/js/late-ready.js.
//   node late-pack.mjs build WORK [HOURS] [STREETS] [DRILL]   goes on in WORK/hands.jsonl where it stopped; end it at any time. The same seed gives the same hands. STREETS "old": only look through WORK/old.jsonl again
//   node late-pack.mjs check WORK [HANDS]             solves a sample again about 2.5 times as finely and compares every verdict; hands that flip go into WORK/out.json
//   node late-pack.mjs why WORK [HANDS]               solves the turns again and keeps where each play's gain comes from (WORK/why.jsonl); goes on where it stopped. A turn that comes out otherwise is left without
//   node late-pack.mjs write WORK [FILES]             chooses the hands and writes web/data/late/: all of them, or with at most so many files the drills of FIRST
//   node late-pack.mjs players                        how players with one habit do on the pack, and one who counts
//   node late-pack.mjs count WORK
//   node late-pack.mjs hard WORK NEW                  chooses the hands that face a bet again, on the same streets, so that no habit of HABITS is right too often; into NEW/hands.jsonl, WORK stays as it is
//   node late-pack.mjs sizes                          adds the hands of the drill "How much?" to the list that is there, from the streets in the files: nothing is solved (write does it as well)
//   node late-pack.mjs first                          adds hands with the other answer where nobody has bet yet, until a kind of hand no longer gives the answer away; from the streets in the files (bot/eval/FIRST-TO-ACT.md)
//   node late-pack.mjs rare                           after that: marks the hands that go against their own kind at their decision, and adds some, from the streets in the files (bot/eval/HARDER.md)
//   node late-pack.mjs prune                          takes the hands of late-out.json out of the list that is there: another solution says otherwise (bot/eval/HARDER.md)
//   node late-pack.mjs odd                            writes web/js/odd-list.js: the exceptions in the pack that is there, with those of earlier packs (write does it as well)
//   node late-pack.mjs habits                         how always the smallest, the middle and the biggest size do in that drill
// Turns and rivers are solved as the app does it (LATE in tree.js), but to half the distance. Which hands fit a drill, what is sure and whether there is a clear reason is asked of the app's own code (drills.js), nothing of it is told here.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { install, nested, rng, stopWorkers } from "./test/core/shim.mjs";

const SEED = 20261230;
/** Hands a drill should have, how many of one turn or river, and of one flop. */
export const WANT = 300;
/** Each action on the way there has to be this usual: with one at just over 5% (RARE in model.js) a finer solve put 2 of 60 hands under that line. */
const WAY = 0.07;
const OF_STREET = 2;
/** Hands that a drill without a search of its own must have. */
const LEAST = 40;
/** Drills that cannot have as many: a thin bet on the river seldom wins or loses the 12% of what is at stake that a grade needs there (RIVER_WRONG in model.js). 15 hands came of 605 streets. */
const FEWER = { "river-thin": 60 };
/** Where the tries go first: bluffs and bets after a check that was not used have the fewest hands left once every answer is about as frequent as the others. */
const AIM = { "river-bluff": 5, "turn-probe": 4, "turn-again": 2, "river-catch": 1.5 };
const wants = (d) => FEWER[d] ?? WANT;
const OF_FLOP = 6;
/**
 * Drills built for, and the share of each kind of hand: the answer, and whether it is what the hand looks like by the plain rules of habits.js ("as") or not. Both come to about half, so that neither
 * one answer nor the opposite of the look wins. A river bluff or a second bet hardly ever looks like one ("raise as" came up once in 62 and never in 59), so there the checks are mostly what they look like.
 */
const even = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, w]) => [[`${k} as`, w / 2], [`${k} not`, w / 2]]));
const DRILLS = {
  "river-catch": even({ fold: 0.5, call: 0.5 }), "river-bluff": { "check as": 0.48, "raise not": 0.44, "check not": 0.06, "raise as": 0.02 }, "turn-again": { "check as": 0.5, "raise not": 0.5 }, "river-thin": even({ check: 0.5, raise: 0.5 }),
  "turn-barrel": even({ check: 0.5, raise: 0.5 }), "turn-defence": even({ fold: 0.45, call: 0.33, raise: 0.22 }), "turn-probe": { "check as": 0.45, "raise not": 0.4, "check not": 0.08, "raise as": 0.07 },
  "river-call": even({ fold: 0.45, call: 0.33, raise: 0.22 }), "river-bet": even({ check: 0.5, raise: 0.5 }),
};

const [, , job, work, a3, a4, a5] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate ??= "on"; // hands are chosen by what the solution itself says, also while LATE_PARTS in trust.js gives no grades
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const D = await import("./web/js/drills.js");
const T = await import("./web/js/tree.js");
const M = await import("./web/js/model.js");
const R = await import("./web/js/late-ready.js");
const P = await import("./web/js/flop-pool.js");
const { COMBOS, parse, read } = await import("./web/js/cards.js");
const { lookOf, sight } = await import("./web/js/habits.js");
const { sum } = await import("./web/js/util.js");
const LIVE = structuredClone(T.LATE);
/**
 * What may not be dealt (bot/eval/HARDER.md), by name: `out` hands with a mark that another solution calls false, `wait` those that are held back until they have passed, each as it stood in the list.
 * Everything that writes the list goes through here, so none comes back by another job.
 */
const held = (() => { const j = JSON.parse(fs.readFileSync(new URL("./late-out.json", import.meta.url), "utf8")); return new Set([...j.out, ...R.openList(j.wait).map((x) => x.name)]); })();
const listed = (l) => R.listText(l.filter((x) => !held.has(x.name)));
const finer = (by) => { for (const k of ["turn", "river"]) Object.assign(T.LATE[k], { target: LIVE[k].target / by, maxMs: 120000 }); };
await D.flopsIn;
const drills = Object.keys(DRILLS).map(D.drill);
const file = path.join(work || ".", "hands.jsonl");
const lines = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)) : []);
const outs = () => (fs.existsSync(path.join(work, "out.json")) ? JSON.parse(fs.readFileSync(path.join(work, "out.json"), "utf8")) : { looked: [], out: [] });

/** What a drill has of each kind: "answer, as it looks or not". */
const cell = (h) => `${h.best} ${h.best === h.seems ? "as" : "not"}`;
function tally(hands) {
  const t = Object.fromEntries(Object.keys(DRILLS).map((d) => [d, {}]));
  for (const h of hands) for (const d of h.ids) t[d][cell(h)] = (t[d][cell(h)] || 0) + 1;
  return t;
}
const goal = (d, h) => (DRILLS[d][cell(h)] || 0) * wants(d);
/** How much a hand is wanted: how far the drills it fits are from what they should have of its kind. */
const wanted = (t, h) => Math.max(0, ...h.ids.map((d) => 1 - (t[d][cell(h)] || 0) / (goal(d, h) || 1e-9))) * (h.hard ? 1.5 : 1);

/** The parts of a street that a decision needs: the way to it, and with `all` everything after it. */
function part(tree, root, at, all) {
  const key = root.join(".");
  const rel = at.slice(root.length);
  const nodes = [];
  for (const [k, v] of tree.cache) {
    if (k !== key && !k.startsWith(`${key}.`)) continue;
    const s = k === key ? [] : k.slice(key.length + 1).split(".");
    if (s.some((x) => /[cdhs]/.test(x))) continue;
    const l = s.map(Number);
    const before = l.length <= rel.length && l.every((x, i) => x === rel[i]);
    const after = all && l.length > rel.length && rel.every((x, i) => x === l[i]);
    if (before || after) nodes.push({ s: l, player: v.player, acts: v.acts.map(({ t, to }) => (to === undefined ? { t } : { t, to })), hands: v.hands });
  }
  nodes.sort((a, b) => a.s.length - b.s.length);
  const v = tree.cache.get(key);
  return { k: key, ...R.packStreet({ exploit: v.exploit, value: v.value, sum: v.reach.map((r) => sum(Array.from(r))), nodes }) };
}
const roots = (steps) => steps.flatMap((s, i) => (typeof s === "string" ? [steps.slice(0, i + 1)] : []));

async function build() {
  fs.mkdirSync(work, { recursive: true });
  finer(2);
  const had = lines();
  const hands = had.flatMap((x) => x.hands || []);
  const flops = new Map();
  for (const x of had) if (x.hands) flops.set(x.f, (flops.get(x.f) || 0) + x.hands.length);
  // Streets of an earlier run, whose hands were chosen by other rules of a grade: each is looked through again before anything new is solved.
  const before = fs.existsSync(path.join(work, "old.jsonl")) ? fs.readFileSync(path.join(work, "old.jsonl"), "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)) : [];
  let n = had.length ? had.at(-1).i + 1 : 0;
  const end = Date.now() + (Number(a3) || 1e3) * 3600e3;
  const most = Number(a4) || Infinity;
  const last = a4 === "old" ? before.length : Infinity;
  const out = fs.openSync(file, "a");
  // A line that was cut short by a stop is closed off first.
  if (fs.statSync(file).size && !fs.readFileSync(file, "utf8").endsWith("\n")) fs.writeSync(out, "\n");
  let made = 0;
  for (; Date.now() < end && made < most && n < last; n++) {
    const random = rng(SEED + n * 7919);
    Math.random = random;
    const t0 = Date.now();
    const t = tally(hands);
    const short = (d) => sum(Object.entries(DRILLS[d]).map(([k, w]) => Math.max(0, w * wants(d) - (t[d][k] || 0)))) / WANT * (AIM[d] ?? 1);
    // Thin bets come last: no time goes to them before the other new drills are nearly full. The ones met on the way are kept all the same.
    const later = FIRST.some((d) => !FEWER[d] && short(d) > 0.2);
    const need = drills.map((d) => ((a5 && d.id !== a5) || (!a5 && later && FEWER[d.id]) ? 0 : short(d.id)));
    if (!(sum(need) > 0.02)) break;
    const old = before[n];
    if (old && !old.hands) continue;
    let r = random() * sum(need);
    const d = drills.find((_, i) => (r -= need[i]) < 0) || drills[0];
    const sides = D.sidesOf(d).filter((s) => (flops.get(s.entry.id) || 0) < OF_FLOP);
    const groups = [...new Set(sides.map((s) => s.entry.match + s.p))];
    const g = groups[Math.floor(random() * groups.length)];
    const { entry, p } = old ? { entry: D.flops().find((e) => e.id === old.f), p: old.p } : P.byShare(sides.filter((s) => s.entry.match + s.p === g), { of: (s) => s.entry });
    const line = { i: n, f: entry.id, p, d: d.id, ...(old && { old: true }) };
    try {
      const tree = await T.openFlop(entry.id);
      tree.cache.clear(); // the same hands whatever came before
      tree.given = undefined;
      if (old) R.give(tree, Object.values(old.streets).map(R.readStreet), [0, 1, 2, 3]);
      const x = old ? { places: await D.latePlaces(drills, entry, p, [...new Map(old.hands.map((h) => [h.steps.join("."), h.steps])).values()]) } : await D.lateHands(d, drills, entry, p);
      if (x?.places.length) {
        const l = x.places.flatMap((q) => q.hands.map((h) => ({ q, c: h.c, ids: h.ids, hard: h.look.hard, plain: h.look.plain, best: h.look.best, seems: h.look.say[0].kind, look: h.look.look, kind: read(COMBOS[h.c], q.n.board).cat })));
        const got = [];
        for (let go = 0; go < 8 && got.length < OF_STREET && l.length; go++) {
          const w = l.map((h) => wanted(t, h) ** 2 * (got.some((y) => y.kind === h.kind || cell(y) === cell(h)) ? 0.05 : 1));
          if (!(sum(w) > 1e-4)) break;
          let r = random() * sum(w);
          const k = Math.max(0, w.findIndex((v) => (r -= v) < 0));
          const [h] = l.splice(k, 1);
          const q = await D.lateDeal(entry, h.q.steps, h.c, d.id);
          if (!q || q.trail.some((x) => x.a && x.mix < WAY)) continue;
          got.push(h);
          for (const id of h.ids) t[id][cell(h)] = (t[id][cell(h)] || 0) + 1;
        }
        if (got.length) {
          const streets = new Map();
          line.hands = got.map((h) => {
            const at = roots(h.q.steps).map((root, i, all) => {
              const s = part(tree, root, h.q.steps.slice(0, all[i + 1] ? all[i + 1].length - 1 : undefined), i === all.length - 1);
              const id = `${s.k}/${h.q.key}`;
              streets.set(id, s);
              return id;
            });
            const board = h.q.n.board;
            return { p, steps: h.q.steps, c: h.c, ids: h.ids, hard: h.hard, plain: h.plain, best: h.best, seems: h.seems, look: h.look, kind: h.kind, at, name: R.nameOf(P.lineKey(entry), board, h.q.steps.filter((s) => typeof s === "number"), COMBOS[h.c]) };
          });
          line.streets = Object.fromEntries(streets);
          line.exploit = x.places[0].n.exploit;
          hands.push(...line.hands);
          flops.set(entry.id, (flops.get(entry.id) || 0) + got.length);
          made++;
        }
      }
    } catch (e) {
      line.error = String(e.message || e);
    }
    line.ms = Date.now() - t0;
    fs.writeSync(out, `${JSON.stringify(line)}\n`);
  }
  fs.closeSync(out);
}

/** Every verdict of a decision: for each action graded right, wrong or not at all, with sizes and without. */
const verdicts = (d) => d.acts.flatMap((_, i) => [false, true].map((simple) => ((g) => (!M.counts(g) ? "-" : g.score === 100 ? "right" : "wrong"))(M.grade(d, i, { simple }))));
/** The stored hand as the app deals it, from the stored street alone. */
async function dealt(x, h) {
  const tree = await T.openFlop(x.f);
  tree.cache.clear();
  tree.given = new Map();
  const l = h.at.map((id) => x.streets[id]);
  R.give(tree, l.map(R.readStreet), [0, 1, 2, 3]);
  return D.lateDeal(D.flops().find((e) => e.id === x.f), h.steps, h.c, h.ids[0]);
}
/** What turn hands are to be explained by (why-parts.js) rests on every river, which the pack leaves out: the turn is solved once more, exactly as by build. */
async function why() {
  const { turnParts } = await import("./web/js/why-parts.js");
  const to = path.join(work, "why.jsonl");
  const had = new Set(whys().map((x) => x.id));
  const out = fs.openSync(to, "a");
  if (fs.statSync(to).size && !fs.readFileSync(to, "utf8").endsWith("\n")) fs.writeSync(out, "\n");
  finer(2);
  let [n, none, other, bytes] = [0, 0, 0, 0];
  const cpu = process.cpuUsage();
  for (const x of lines().filter((l) => l.hands)) for (const h of x.hands) {
    const [root, more] = roots(h.steps);
    if (more || had.has(idOf(x, h)) || n >= (Number(a3) || Infinity)) continue;
    n++;
    const line = { id: idOf(x, h), at: h.at[0], e: x.streets[h.at[0]].e, key: `${h.steps.slice(root.length).join(".")}:${h.c}` };
    try {
      const tree = await T.openFlop(x.f);
      if (![...tree.cache.keys()].some((k) => k === root.join(".") && tree.cache.get(k).solvedAs)) tree.cache.clear();
      tree.given = undefined;
      const d = await D.lateDeal(D.flops().find((e) => e.id === x.f), h.steps, h.c, h.ids[0], { why: false });
      const { y, ...was } = x.streets[h.at[0]];
      if (!d || !alike(part(tree, root, h.steps, true), was)) line.not = d ? "comes out otherwise" : "not dealt";
      else {
        const parts = await turnParts(d);
        const s = R.openStreet(was);
        line.y = parts && R.packWhy(parts, h.c, handsOf(was)[1 - s.nodes.find((q) => q.s.join() === h.steps.slice(root.length).join()).player], d.view.mix);
      }
    } catch (e) {
      line.not = String(e.message || e);
    }
    if (line.not) other++;
    else if (!line.y) none++;
    else bytes += line.y.length;
    fs.writeSync(out, JSON.stringify(line) + "\n");
  }
  const t = process.cpuUsage(cpu);
  console.log(`${n} hands: ${n - none - other} kept, ${Math.round(bytes / Math.max(1, n - none - other))} letters each; ${none} with nothing to say, ${other} left out as not the same; ${((t.user + t.system) / 1e6 / Math.max(1, n)).toFixed(1)} s of processor time a hand`);
}
/** The same solution: to the letter in how exact it is, in the values and the ranges. Of each hand's numbers the last digit may differ: streets taken over from an earlier run were rounded twice. */
function alike(a, b) {
  if (["k", "e", "v", "w", "h"].some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])) || a.n.length !== b.n.length) return false;
  const at = new Map(R.openStreet(b).nodes.map((n) => [n.s.join("."), n]));
  return R.openStreet(a).nodes.every((n) => {
    const o = at.get(n.s.join("."));
    return o && JSON.stringify(o.acts) === JSON.stringify(n.acts) && o.hands.size === n.hands.size && [...n.hands].every(([c, x]) => ((y) => y && x.freq.every((v, i) => Math.abs(v - y.freq[i]) < 0.0085) && x.ev.every((v, i) => Math.abs(v - y.ev[i]) < 0.011))(o.hands.get(c)));
  });
}
/** Not its name: that is the same for a hand in other suits. */
const idOf = (x, h) => `${x.f}|${h.steps.join(".")}|${h.c}`;
const whys = () => (fs.existsSync(path.join(work, "why.jsonl")) ? fs.readFileSync(path.join(work, "why.jsonl"), "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)) : []);
const handsOf = (s) => s.h.map((l) => ((t) => l.map((d) => (t += d)))(0));

async function check() {
  const all = lines().filter((x) => x.hands).flatMap((x) => x.hands.map((h) => [x, h]));
  const o = outs();
  const been = new Set(o.looked);
  const random = rng(SEED + 1);
  const l = all.filter(([, h]) => !been.has(h.name)).map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).slice(0, Number(a3) || 100).map((x) => x[1]);
  finer(5);
  let [flips, marks, lost, gone, idle] = [0, 0, 0, 0, 0];
  const far = [];
  for (const [x, h] of l) {
    const a = await dealt(x, h);
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = undefined;
    const b = a && (await D.lateDeal(D.flops().find((e) => e.id === x.f), h.steps, h.c, h.ids[0], { why: false }));
    if (b) far.push([a.exploit, b.exploit, Math.max(...a.ev.map((v, i) => Math.abs(v - b.ev[i])))]);
    // Now and then the stored one had come out finer than the second had to be. That checks nothing, so it is not counted; if it is more than a few, something is wrong.
    if (b && !(b.exploit < a.exploit)) {
      if (++idle > 0.05 * l.length || b.exploit === a.exploit) throw new Error(`the second solve was not a finer one: ${a.exploit}, ${b.exploit}`);
      continue;
    }
    const [va, vb] = [a && verdicts(a), b && verdicts(b)];
    const flip = !a || !b ? null : va.map((v, i) => v !== vb[i] && v !== "-" && vb[i] !== "-");
    marks += va?.filter((v) => v !== "-").length || 0;
    const n = flip?.filter(Boolean).length || 0;
    flips += n;
    lost += va && vb ? va.filter((v, i) => v !== "-" && vb[i] === "-").length : 0;
    if (!a || !b) gone++;
    if (!a || !b || n) o.out.push(h.name), console.log(`out: ${x.f} ${h.steps.join(".")} ${h.ids.join(",")} ${h.best}: ${!a ? "not dealt from the stored street" : !b ? "not dealt after the finer solve" : `${va.join(" ")} -> ${vb.join(" ")}`}`);
    o.looked.push(h.name);
    fs.writeFileSync(path.join(work, "out.json"), JSON.stringify(o));
  }
  const mid = (k) => far.map((x) => x[k]).sort((x, y) => x - y)[far.length >> 1];
  console.log(`within ${(100 * mid(0)).toFixed(4)}% of the pot as stored, ${(100 * mid(1)).toFixed(4)}% the second time (the middle ones); a value moved by ${mid(2).toFixed(3)} bb in the middle, ${Math.max(...far.map((x) => x[2])).toFixed(2)} at most`);
  console.log(`${l.length - idle} hands solved again${idle ? ` (${idle} more were as fine before, and are not counted)` : ""}: ${marks} marks, ${flips} turned round, ${lost} lost their mark, ${gone} hands no longer dealt; ${o.out.length} of ${o.looked.length} hands are out in all`);
}

function report(hands, streets) {
  const t = tally(hands);
  for (const d of Object.keys(DRILLS)) {
    const mine = hands.filter((h) => h.ids.includes(d));
    const by = (f) => ((m) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, n]) => `${k} ${n}`).join(", "))(mine.reduce((m, h) => ((m[f(h)] = (m[f(h)] || 0) + 1), m), {}));
    console.log(`${d}: ${mine.length} hands, ${mine.filter((h) => h.hard).length} hard, ${mine.filter((h) => h.best !== h.seems).length} not what they look like. ${JSON.stringify(t[d])}\n   ${by((h) => h.kind)}`);
  }
  console.log(`${hands.length} hands on ${streets} turns and rivers`);
}
/**
 * How players with one habit do on what is in web/data/late/, and one who counts in tenths: how often the other player folds with these cards out of the deck, how often the hand wins when called and
 * when checked, what a call has to win. That one knows what the other player holds and does, which nobody does at a table: it shows that the answers follow from thinking, not what a person would score.
 */
async function players() {
  const l = await R.readyList();
  const tenth = (x) => Math.round(10 * x) / 10;
  for (const d of Object.keys(DRILLS)) {
    const mine = l.filter((x) => x.ids.includes(d));
    const t = {};
    const note = (who, kind, m) => { const y = (t[who] ??= [0, 0]); y[0]++; if (m[kind] === true) y[1]++; };
    for (const x of mine) {
      const tree = await T.openFlop(x.f);
      tree.cache.clear();
      tree.given = new Map();
      R.give(tree, await R.readyStreets(x), [0, 1, 2, 3]);
      const q = await D.lateDeal(D.flops().find((e) => e.id === x.f), x.steps, x.c, d);
      if (!q) { note("not dealt", "", {}); continue; }
      const k = lookOf(q);
      const m = q.meet;
      const bets = m.bets.filter(Boolean);
      const own = !(q.toCall > 0);
      for (const a of Object.keys(k.marks)) note(`always ${a}`, a, k.marks);
      for (const s of k.say) note(s.id, s.kind, k.marks);
      const seems = k.say[0].kind;
      if (!own) for (const id of Object.keys(HABITS)) note(id, "is", { is: fooled(q, k).includes(id) });
      note("opposite of the look", own ? (seems === "check" ? "raise" : "check") : seems === "fold" ? "call" : "fold", k.marks);
      const worth = (b) => { const put = b.a.to - q.view.bets[q.view.player]; return tenth(b.fold) * q.pot + (1 - tenth(b.fold)) * (tenth(b.eq ?? 0) * (q.pot + 2 * put) - put); };
      const bet = bets.length ? Math.max(...bets.map(worth)) : -1e9;
      // The same for somebody who knows that a check is not the end for the first to act: then the other side bets some of it, and a bet that gets raised is mostly lost.
      if (own && x.steps.length && q.street === 3) {
        const good = (b) => { const put = b.a.to - q.view.bets[q.view.player]; const r = tenth(b.raise); const c = Math.max(0, 1 - tenth(b.fold) - r); const eq = tenth((b.eq * (1 - b.fold) - (b.eqRaise ?? 0) * b.raise) / Math.max(1e-6, 1 - b.fold - b.raise)); return tenth(b.fold) * q.pot + c * (eq * (q.pot + 2 * put) - put) - r * put; };
        note("one who counts raises too", (bets.length ? Math.max(...bets.map(good)) : -1e9) > tenth(m.equity) * q.pot ? "raise" : "check", k.marks);
      }
      // The rule of thin value: of the hands that stay in against the smallest bet, does this one beat more than half?
      if (own && bets.length) note("who would call", (bets[0].eq ?? 0) > 0.5 ? "raise" : "check", k.marks);
      note("one who counts", own ? (bet > tenth(m.equity) * q.pot ? "raise" : "check") : m.equity >= m.need ? "call" : "fold", k.marks);
      // Only the cards in the own hand: do they leave fewer calls than an average hand does, or fewer hands that win?
      if (own && bets.length) note("blockers alone", bets[0].fold > bets[0].fold0 ? "raise" : "check", k.marks);
    }
    if (mine.length) console.log(`${d}, ${mine.length} hands: ${Object.entries(t).map(([w, [n, y]]) => `${w} ${Math.round((100 * y) / n)}%${w === "not dealt" ? ` (${n})` : ""}`).join(", ")}`);
  }
}
function count() {
  const all = lines();
  const l = all.filter((x) => x.hands);
  report(l.flatMap((x) => x.hands), l.length);
  const ms = sum(all.map((x) => x.ms));
  const raw = l.flatMap((x) => Object.values(x.streets)).map((s) => JSON.stringify(s));
  console.log(`${all.length} tries, ${all.filter((x) => x.error).length} failed, ${(ms / 60000).toFixed(1)} minutes, ${(ms / 1000 / l.length).toFixed(1)} s a street; ${(sum(raw.map((x) => x.length)) / 1e6).toFixed(2)} MB of text, ${(gzipSync(raw.join("\n")).length / 1e6).toFixed(2)} MB on the way`);
  for (const e of new Set(all.filter((x) => x.error).map((x) => x.error))) console.log("   ", e);
}

/* ---------- hands that face a bet, so that habits fail ---------- */

const FACING = ["river-catch", "river-call", "turn-defence"];
/** Players who go by their own cards or by the size alone. None of these drills teaches one of them. */
const HABITS = {
  "any pair": (s) => (s.pair ? "call" : "fold"),
  "top pair or better": (s) => (s.top ? "call" : "fold"),
  "calls up to half the pot": (s, size) => (size <= 0.55 ? "call" : "fold"),
  "calls up to the pot": (s, size) => (size <= 1.05 ? "call" : "fold"),
};
/** The habits that are right with this decision, those of habits.js too. */
function fooled(q, k = lookOf(q)) {
  const s = sight(q.hero.cards, q.board);
  const size = q.toCall / (q.pot - q.toCall);
  const does = { ...Object.fromEntries(k.say.map((x) => [x.id, x.kind])), "opposite of the look": k.say[0].kind === "fold" ? "call" : "fold", ...Object.fromEntries(Object.entries(HABITS).map(([id, f]) => [id, f(s, size)])) };
  return Object.keys(does).filter((id) => k.marks[does[id]] === true);
}
/** Where the choice aims, a little under HABIT, since a few hands may still go. */
const SURELY = 0.58;
/** And the plain rules stay right this often: a drill where good habits always fail teaches the wrong ones. */
const SOUND = 0.4;
/**
 * Kinds of hand that would have one right answer in these drills: every simple player finds their usual play, and such hands were not dealt. A player would learn "top pair: fold" from that. So
 * some of them are taken all the same (`easy`), until each of these kinds plays its usual way at least as often as any other.
 */
const TURNS = { "top pair": "call", overpair: "call", "second pair": "call", "missed draw": "fold" };
/** And no kind of hand of which there are some has one answer nearly always. */
const ONE = 0.85;
async function hard() {
  const to = a3;
  if (!to || path.resolve(to) === path.resolve(work)) throw new Error("name another folder");
  fs.mkdirSync(to, { recursive: true });
  const { CLASS } = await import("./web/js/cards.js");
  const facing = (h) => h.ids.some((d) => FACING.includes(d));
  const all = lines();
  const kept = path.join(to, "cand.jsonl");
  const been = new Map(fs.existsSync(kept) ? fs.readFileSync(kept, "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)).map((x) => [x.i, x.l]) : []);
  const three = drills.filter((d) => FACING.includes(d.id));
  for (const x of all) {
    const mine = (x.hands || []).filter(facing);
    if (!mine.length || been.has(x.i)) continue;
    const entry = D.flops().find((e) => e.id === x.f);
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = undefined;
    R.give(tree, Object.values(x.streets).map(R.readStreet), [0, 1, 2, 3]);
    const random = rng(SEED + 31 * x.i);
    const l = [];
    for (const like of new Map(mine.map((h) => [h.steps.join("."), h])).values()) for (const q of await D.latePlaces(three, entry, x.p, [like.steps], { easy: true })) {
      // Of every answer and first sight some, one of a kind (KJ of any suits is one).
      const by = new Map();
      const now = new Set(mine.filter((h) => h.steps.join(".") === q.steps.join(".")).map((h) => h.c));
      for (const h of q.hands.map((h) => [now.has(h.c) ? -1 : random(), h]).sort((a, b) => a[0] - b[0]).map((y) => y[1])) {
        const r = read(COMBOS[h.c], q.n.board);
        // A draw of the turn that did not come in is a kind of its own.
        const kind = r.group < 2 && q.n.board.length === 5 && read(COMBOS[h.c], q.n.board.slice(0, 4)).draws.some((y) => y.k !== "backdoor") ? "missed draw" : r.cat;
        if (h.look.trivial && h.look.best !== TURNS[kind]) continue;
        const g = `${h.look.best} ${h.look.look} ${kind}`;
        const got = by.get(g) || by.set(g, []).get(g);
        if (got.length >= 3 || got.some((c) => CLASS[c] === CLASS[h.c])) continue;
        const d = await D.lateDeal(entry, q.steps, h.c, h.ids[0]);
        if (!d || d.trail.some((y) => y.a && y.mix < WAY)) continue;
        got.push(h.c);
        l.push({ p: x.p, steps: q.steps, c: h.c, ids: h.ids, hard: h.look.hard, plain: h.look.plain, ...(h.look.trivial && { easy: true }), best: h.look.best, seems: h.look.say[0].kind, look: h.look.look, kind, at: like.at, name: R.nameOf(P.lineKey(entry), q.n.board, q.steps.filter((s) => typeof s === "number"), COMBOS[h.c]), right: fooled(d), ...(now.has(h.c) && { now: true }) });
      }
    }
    been.set(x.i, l);
    fs.appendFileSync(kept, `${JSON.stringify({ i: x.i, l })}\n`);
  }
  // Two hands a street at most, as before. Changed one at a time, for the better or now and then for the worse, until every habit is under the line.
  const out = new Set(outs().out);
  const rows = all.filter((x) => been.has(x.i)).map((x) => ({ x, l: been.get(x.i).filter((h) => !out.has(h.name)), room: OF_STREET - x.hands.filter((h) => !facing(h)).length, on: [] })).filter((r) => r.l.length && r.room > 0);
  const names = [...new Set(rows.flatMap((r) => r.l.flatMap((h) => h.right)))];
  const now = Object.fromEntries(FACING.map((d) => [d, { n: 0, hard: 0, easy: 0, best: {}, right: {}, kind: {} }]));
  const add = (h, by) => { for (const d of h.ids) { const t = now[d]; t.n += by; t.hard += h.hard ? by : 0; t.easy += h.easy ? by : 0; ((k) => (k[h.best] = (k[h.best] || 0) + by))((t.kind[h.kind] ??= {})); t.best[h.best] = (t.best[h.best] || 0) + by; for (const r of h.right) t.right[r] = (t.right[r] || 0) + by; } };
  const most = (d, k) => 1.08 * sum(Object.entries(DRILLS[d]).filter(([c]) => c.split(" ")[0] === k).map(([, w]) => w));
  const cost = () => sum(FACING.map((d) => {
    const t = now[d];
    const over = sum(names.map((r) => Math.max(0, (t.right[r] || 0) - SURELY * t.n))) + sum(["fold", "call", "raise"].map((k) => Math.max(0, (t.best[k] || 0) - most(d, k) * t.n))) + Math.max(0, SOUND * t.n - (t.right.rules || 0));
    const one = sum(Object.entries(t.kind).map(([k, by]) => {
      const n = sum(Object.values(by));
      const most = Math.max(0, ...Object.values(by));
      return (TURNS[k] ? 2 * Math.max(0, Math.max(0, ...Object.entries(by).filter(([a]) => a !== TURNS[k]).map(([, m]) => m)) - (by[TURNS[k]] || 0)) : 0) + (n >= 6 ? 2 * Math.max(0, most - ONE * n) : 0);
    }));
    return 6 * over + one - Math.min(t.n - t.easy, 360) - 0.3 * t.hard;
  }));
  const flop = new Map();
  for (const r of rows) for (const h of r.l.filter((y) => y.now).slice(0, r.room)) r.on.push(h), add(h, 1), flop.set(r.x.f, (flop.get(r.x.f) || 0) + 1);
  const tell = (say) => { for (const d of FACING) { const t = now[d]; console.log(`${d}, ${say}: ${t.n} hands, ${t.hard} hard, ${JSON.stringify(t.best)}; ${names.map((r) => `${r} ${Math.round((100 * (t.right[r] || 0)) / t.n)}%`).join(", ")}; ${t.easy} easy; by kind ${Object.entries(t.kind).filter(([, by]) => sum(Object.values(by)) > 0).map(([k, by]) => `${k} ${["fold", "call", "raise"].map((a) => by[a] || 0).join("/")}`).join(", ")}`); } };
  tell("before");
  const random = rng(SEED + 5);
  let c = cost();
  const STEPS = 400000;
  for (let i = 0; i < STEPS; i++) {
    const heat = 3 * (1 - i / STEPS) ** 2 + 0.01;
    const r = rows[Math.floor(random() * rows.length)];
    const h = r.l[Math.floor(random() * r.l.length)];
    const has = r.on.includes(h);
    const off = has ? h : r.on.length >= r.room || (r.on.length && random() < 0.5) ? r.on[Math.floor(random() * r.on.length)] : null;
    const rest = r.on.filter((y) => y !== off);
    if (!has && (rest.some((y) => CLASS[y.c] === CLASS[h.c] || (y.best === h.best && y.kind === h.kind)) || (!off && (flop.get(r.x.f) || 0) >= OF_FLOP))) continue;
    if (off) add(off, -1);
    if (!has) add(h, 1);
    const then = cost();
    if (then <= c || random() < Math.exp((c - then) / heat)) {
      flop.set(r.x.f, (flop.get(r.x.f) || 0) + (has ? -1 : off ? 0 : 1));
      r.on = has ? rest : [...rest, h];
      c = then;
    } else {
      if (off) add(off, 1);
      if (!has) add(h, -1);
    }
  }
  tell("chosen");
  const pool = Object.fromEntries(FACING.map((d) => [d, rows.reduce((n, r) => n + r.l.filter((h) => h.ids.includes(d)).length, 0)]));
  console.log(`from ${JSON.stringify(pool)} hands on ${rows.length} streets; ${sum(rows.map((r) => r.on.filter((h) => !h.now).length))} of ${sum(rows.map((r) => r.on.length))} are new`);
  const chosen = new Map(rows.map((r) => [r.x.i, r.on]));
  fs.writeFileSync(path.join(to, "hands.jsonl"), all.map((x) => {
    if (!x.hands) return x;
    const hands = [...x.hands.filter((h) => !facing(h)), ...(chosen.get(x.i) || []).map(({ now: _, ...h }) => h)];
    return hands.length ? { ...x, hands } : { ...x, hands: undefined, streets: undefined };
  }).map((x) => `${JSON.stringify(x)}\n`).join(""));
  const hers = new Set(all.flatMap((x) => (x.hands || []).map((h) => h.name)));
  const o = outs();
  if (!fs.existsSync(path.join(to, "out.json"))) fs.writeFileSync(path.join(to, "out.json"), JSON.stringify({ looked: o.looked.filter((n) => hers.has(n)), out: o.out }));
}

/** A file has about this much text, a third of it on the way, with hands of one drill together. */
const TOGETHER = 1500e3;
/** With room for only so many files: the drills that get it, and how many hands each should have. */
const FIRST = ["river-catch", "river-bluff", "turn-again", "river-thin"];
const FEW = 150;
/** Streets for `most` files: again and again the one that brings most of what those drills lack for its size. Kinds that are rare in WORK count more, so that they are not crowded out. */
function chosen(l, most) {
  const all = tally(l.flatMap((x) => x.hands));
  const t = tally([]);
  const size = (x) => (x.size ??= sum(Object.values(x.streets).map((s) => JSON.stringify(s).length)));
  const out = [];
  let [left, room] = [[...l], most * TOGETHER * 0.97];
  while (left.length) {
    const lack = (d, h) => Math.max(0, 1 - (t[d][cell(h)] || 0) / ((DRILLS[d][cell(h)] || 0) * FEW || 1e-9)) * (1 + 20 / (20 + all[d][cell(h)]));
    const score = (x) => sum(x.hands.map((h) => Math.max(0, ...h.ids.filter((d) => FIRST.includes(d)).map((d) => lack(d, h))) * (h.hard ? 1.2 : 1))) / size(x) ** 0.5;
    const [best, x] = left.map((y) => [score(y), y]).reduce((a, b) => (b[0] > a[0] ? b : a));
    if (!(best > 0)) break;
    left = left.filter((y) => y !== x);
    if (size(x) > room) continue;
    room -= size(x);
    out.push(x);
    for (const h of x.hands) for (const d of h.ids) t[d][cell(h)] = (t[d][cell(h)] || 0) + 1;
  }
  return out;
}
/** The most that the plain rules of habits.js, or always the opposite of them, may be right in a drill. */
const HABIT = 0.6;
/** No answer of a drill much more often than its share in DRILLS, and neither the look of a hand nor its opposite right more often than HABIT: a drill leaves out what it has too much of. */
function evened(l) {
  const random = rng(SEED + 2);
  // What is in the list already goes last, so that a new pack keeps the places of the old one: questions of other files point to them.
  const list = new URL("./web/data/late/index.json", import.meta.url);
  const old = new Map(fs.existsSync(list) ? R.openList(JSON.parse(fs.readFileSync(list, "utf8"))).map((x) => [x.name, x.ids]) : []);
  const hands = l.flatMap((x) => x.hands).map((h) => [random(), h]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const as = (h) => h.best === h.seems;
  for (const [d, cells] of Object.entries(DRILLS)) {
    const share = {};
    for (const [k, w] of Object.entries(cells)) share[k.split(" ")[0]] = (share[k.split(" ")[0]] || 0) + w;
    let mine = hands.filter((h) => h.ids.includes(d)).sort((a, b) => !!a.easy - !!b.easy || !!old.get(a.name)?.includes(d) - !!old.get(b.name)?.includes(d)); // easy ones go last: they are few and there on purpose
    while (mine.length) {
      const over = Object.entries(share).map(([k, w]) => [mine.filter((h) => h.best === k).length / mine.length / w, k]).sort((a, b) => b[0] - a[0]);
      const looks = mine.filter(as).length / mine.length;
      const side = looks > HABIT ? true : 1 - looks > HABIT ? false : null;
      if (over[0][0] <= 1.1 && side === null) break;
      // Of the answer that is most over its share; where the look decides, of the side that is.
      const from = over.map(([, k]) => mine.filter((h) => h.best === k && as(h) === (side ?? looks > 0.5))).find((x) => x.length);
      const off = over[0][0] > 1.1 ? mine.filter((h) => h.best === over[0][1]).sort((a, b) => (as(b) === (looks > 0.5)) - (as(a) === (looks > 0.5)))[0] : from[0];
      off.ids = off.ids.filter((id) => id !== d);
      mine = mine.filter((h) => h !== off);
    }
  }
  return l.map((x) => ({ ...x, hands: x.hands.filter((h) => h.ids.length) }));
}
async function write() {
  const o = new Set(outs().out);
  const most = Number(a3) || Infinity;
  const every = lines().filter((x) => x.hands).map((x) => ({ ...x, hands: x.hands.filter((h) => !o.has(h.name)) })).filter((x) => x.hands.length);
  const l = evened(most < Infinity ? chosen(every, most) : every).filter((x) => x.hands.length);
  const kept = new Map(whys().filter((w) => w.y).map((w) => [w.id, w]));
  for (const x of l) for (const h of x.hands) {
    const w = kept.get(idOf(x, h));
    if (w && x.streets[w.at]?.e === w.e) x.streets[w.at] = { ...x.streets[w.at], y: { ...x.streets[w.at].y, [w.key]: w.y } };
  }
  const names = new Set();
  const dir = new URL("./web/data/late/", import.meta.url);
  const own = [];
  const files = [];
  const order = Object.keys(DRILLS);
  const first = (x) => Math.min(...x.hands.flatMap((h) => h.ids.map((d) => order.indexOf(d))));
  let now = null;
  const whole = sum(l.map((x) => sum(Object.values(x.streets).map((s) => JSON.stringify(s).length + 2))));
  const each = most < Infinity ? Math.min(TOGETHER, whole / most) : TOGETHER;
  for (const x of l.sort((a, b) => first(a) - first(b) || a.i - b.i)) {
    const texts = Object.entries(x.streets).filter(([id]) => x.hands.some((h) => h.at.includes(id)));
    const size = sum(texts.map(([, s]) => JSON.stringify(s).length));
    if (!now || (most < Infinity ? now.size >= each && files.length < most : now.size + size > TOGETHER || now.kind !== first(x))) files.push((now = { kind: first(x), size: 0, list: [] }));
    now.size += size;
    const at = Object.fromEntries(texts.map(([id, s]) => [id, now.list.push(s) - 1]));
    for (const h of x.hands) if (!names.has(h.name)) names.add(h.name), own.push({ ...h, f: x.f, n: files.length - 1, at: h.at.map((id) => at[id]) });
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^(index|\d+)\.json$/.test(f)) fs.rmSync(new URL(f, dir));
  files.forEach((f, i) => fs.writeFileSync(new URL(`${i}.json`, dir), `[\n${f.list.map((s) => JSON.stringify(s)).join(",\n")}\n]\n`));
  // Drills without a search of their own (`packed` in late-drills.js) are there only with hands enough.
  for (const d of drills.filter((x) => x.packed)) {
    const n = own.filter((h) => h.ids.includes(d.id)).length;
    if (n >= LEAST) continue;
    console.log(`${d.id}: ${n} hands are not enough, so the drill stays hidden`);
    for (const h of own) h.ids = h.ids.filter((id) => id !== d.id);
  }
  fs.writeFileSync(new URL("index.json", dir), listed(own.filter((h) => h.ids.length)));
  report(own, l.length);
  await addSizes();
  await odd();
  const sizes = [...files.map((_, i) => `${i}.json`), "index.json"].map((f) => fs.readFileSync(new URL(f, dir)));
  console.log(`${files.length} files, ${(sum(sizes.map((b) => b.length)) / 1e6).toFixed(1)} MB, ${(sum(sizes.map((b) => gzipSync(b).length)) / 1e6).toFixed(1)} MB on the way; the list ${(gzipSync(sizes.at(-1)).length / 1e3).toFixed(0)} kB. ${createHash("sha256").update(Buffer.concat(sizes)).digest("hex").slice(0, 12)}`);
}

/* ---------- exceptions, for the answers already stored ---------- */

async function odd() {
  const { isException } = await import("./web/js/habits.js");
  const { placeName } = await import("./web/js/odd-hands.js");
  const at = new URL("./web/js/odd-list.js", import.meta.url);
  const all = new Set(Object.entries((await import(at)).ODD).flatMap(([k, l]) => l.split(" ").map((x) => `${k}|${x}`)));
  const count = {};
  for (const x of R.openList(JSON.parse(fs.readFileSync(new URL("./web/data/late/index.json", import.meta.url), "utf8")))) {
    const entry = D.flops().find((e) => e.id === x.f);
    if (!entry) continue;
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = new Map();
    R.give(tree, await R.readyStreets(x), [0, 1, 2, 3]);
    const q = await D.lateDeal(entry, x.steps, x.c, x.ids[0], { why: false });
    const is = !!q && isException(q);
    for (const d of x.ids) (count[d] ??= [0, 0])[0]++, (count[d][1] += +is);
    if (is) all.add(placeName(x.name));
  }
  const by = {};
  for (const k of [...all].sort()) (by[k.split("|")[0]] ??= []).push(k.split("|")[1]);
  fs.writeFileSync(at, `// Written by late-pack.mjs, read by odd-hands.js: the way to the decision, then cards of the board and hand as nameOf() in late-ready.js writes them. What was in it stays: answers are kept for good.\nexport const ODD = {\n${Object.entries(by).map(([k, l]) => `  "${k}": "${l.join(" ")}",`).join("\n")}\n};\n`);
  console.log(`exceptions: ${all.size}; ${Object.entries(count).map(([d, [n, m]]) => `${d} ${m} of ${n}`).join(", ")}`);
}

/* ---------- the drill "How much?" ---------- */

const HOW = "how-much";
/** At most so many hands of one place for each size, and one of a kind (AK suited or not is one kind). */
const OF_SIZE = 3;
async function addSizes() {
  const Z = await import("./web/js/size-mark.js");
  const { CLASS } = await import("./web/js/cards.js");
  const at = new URL("./web/data/late/index.json", import.meta.url);
  const l = R.openList(JSON.parse(fs.readFileSync(at, "utf8"))).filter((x) => !x.ids.includes(HOW)); // as often as one likes
  const places = new Map();
  for (const x of l) if (["check", "raise"].includes(x.best)) places.set([x.f, x.p, x.steps.join(".")].join("|"), x);
  Math.random = rng(SEED);
  const own = [];
  for (const x of places.values()) {
    const entry = D.flops().find((e) => e.id === x.f);
    if (!entry) continue;
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = new Map();
    R.give(tree, await R.readyStreets(x), [0, 1, 2, 3]);
    const v = await tree.node(x.steps);
    if (v.toCall > 0 || v.acts.filter((a) => a.t === "b").length < 3) continue;
    const top = Math.max(...v.reach[v.player]);
    const got = [new Set(), new Set(), new Set()];
    const line = P.lineKey(entry);
    for (const c of [...v.hands.keys()].filter((c) => v.reach[v.player][c] > top * 0.06).map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((y) => y[1])) {
      const h = v.hands.get(c);
      if (!v.acts.some((a, i) => a.t === "b" && h.freq[i] >= 0.3)) continue;
      let q = await D.lateDeal(entry, x.steps, c, HOW, { why: false });
      const s = q && Z.oneSize(q);
      if (!s || got[s.slot].size >= OF_SIZE || got[s.slot].has(CLASS[c]) || !(q = await D.lateDeal(entry, x.steps, c, HOW))) continue;
      got[s.slot].add(CLASS[c]);
      const name = R.nameOf(line, q.board, x.steps.filter((y) => typeof y === "number"), COMBOS[c]);
      own.push({ ids: [HOW], f: x.f, p: x.p, steps: x.steps, c, hard: false, plain: true, best: "raise", n: x.n, at: x.at, name, slot: s.slot, street: q.street, size: q.acts[s.best].to / q.pot });
    }
  }
  // Too few, or one size right too often: then there is no such drill (it is offered only where the list has hands for it).
  const share = [0, 1, 2].map((k) => own.filter((y) => y.slot === k).length);
  const enough = own.length >= LEAST && Math.min(...share) >= 8;
  if (!enough) console.log(`${HOW}: ${share.join(" + ")} hands are not enough, so the drill stays hidden`);
  fs.writeFileSync(at, listed([...l, ...(enough ? own : [])]));
  for (const st of [2, 3]) console.log(`${HOW}, ${["", "", "turn", "river"][st]}: ${[0, 1, 2].map((k) => `${own.filter((y) => y.slot === k && y.street === st).length} ${["smallest", "middle", "biggest"][k]}`).join(", ")}, of ${new Set(own.filter((y) => y.street === st).map((y) => y.f + y.steps)).size} places`);
}
/** Deals the drill as Practice does, and answers by habit. */
async function habits() {
  await R.readyList();
  if (!R.readyIds().has(HOW)) return console.log(`${HOW}: hidden`);
  const Z = await import("./web/js/size-mark.js");
  Math.random = rng(7);
  const t = {};
  const note = (who, right) => { const y = (t[who] ??= [0, 0]); y[0]++; if (right) y[1]++; };
  for (let i = 0; i < 150; i++) {
    const d = await D.drill(HOW).make({});
    const s = Z.oneSize(d);
    const r = read(d.hero.cards, d.board);
    note("always the smallest", s.slot === 0), note("always the middle", s.slot === 1), note("always the biggest", s.slot === 2);
    note("big with two pair or better, else small", s.slot === (r.group >= 5 ? 2 : 0));
    note("big with two pair or better and with nothing, else small", s.slot === (r.group >= 5 || r.group < 2 ? 2 : 0));
    note("turn: small, river: middle", s.slot === (d.street === 2 ? 0 : 1));
  }
  for (const [k, [n, r]] of Object.entries(t)) console.log(`${k.padEnd(60)} ${r} of ${n}`);
}

/* ---------- nobody has bet yet: both answers for every kind of hand ---------- */

const OWN = ["river-bet", "turn-barrel", "turn-probe"];
/** At most so many new hands of one kind and answer in a decision. */
const OF_KIND = 2;
async function first() {
  const { CLASS } = await import("./web/js/cards.js");
  const { handKind } = await import("./web/js/leaks.js");
  const at = new URL("./web/data/late/index.json", import.meta.url);
  const l = R.openList(JSON.parse(fs.readFileSync(at, "utf8")));
  const boardOf = (x) => parse(x.f.slice(-6) + x.steps.filter((s) => typeof s === "string").join(""));
  const kindAt = (c, board) => handKind({ s: board.length - 2, c: COMBOS[c], b: board });
  const count = {};
  const note = (d, kind, best) => ((count[d] ??= {})[kind] ??= { check: 0, raise: 0 })[best]++;
  for (const x of l) for (const d of x.ids) if (OWN.includes(d)) note(d, kindAt(x.c, boardOf(x)), x.best);
  const tell = (say) => { for (const d of OWN) console.log(`${d}, ${say}: ${Object.entries(count[d]).map(([k, c]) => `${k} ${c.raise} bet ${c.check} check`).join(", ")}`); };
  tell("before");
  const places = new Map();
  for (const x of l) if (x.ids.some((d) => OWN.includes(d))) places.set([x.f, x.p, x.steps.join(".")].join("|"), x);
  const names = new Set(l.map((x) => x.name));
  const random = rng(SEED + 9);
  const own = [];
  // A first round with one hand for a kind in each decision, then a second: so they spread over as many boards as there are.
  const mixed = [...places.values()].map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((y) => y[1]);
  for (let round = 1; round <= OF_KIND; round++) for (const x of mixed) {
    const entry = D.flops().find((e) => e.id === x.f);
    if (!entry) continue;
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = new Map();
    R.give(tree, await R.readyStreets(x), [0, 1, 2, 3]);
    for (const q of await D.latePlaces(OWN.map(D.drill), entry, x.p, [x.steps], { easy: true })) {
      const here = [...l, ...own].filter((y) => y.f === x.f && y.p === x.p && y.steps.join(".") === x.steps.join("."));
      const got = {};
      for (const h of q.hands.map((y) => [random(), y]).sort((a, b) => a[0] - b[0]).map((y) => y[1])) {
        const kind = kindAt(h.c, q.n.board);
        const other = h.look.best === "check" ? "raise" : "check";
        const ids = h.ids.filter((d) => OWN.includes(d) && ((c) => c && c[h.look.best] < c[other])(count[d]?.[kind]));
        const key = `${kind} ${h.look.best}`;
        const name = R.nameOf(P.lineKey(entry), q.n.board, x.steps.filter((y) => typeof y === "number"), COMBOS[h.c]);
        if (!ids.length || (got[key] || 0) >= 1 || names.has(name) || here.some((y) => CLASS[y.c] === CLASS[h.c]) || own.filter((y) => y.place === `${x.f}|${x.steps.join(".")}|${key}`).length >= round) continue;
        const d = await D.lateDeal(entry, x.steps, h.c, ids[0]);
        if (!d || d.trail.some((y) => y.a && y.mix < WAY)) continue;
        got[key] = 1;
        names.add(name);
        for (const id of ids) note(id, kind, h.look.best);
        own.push({ ids, f: x.f, p: x.p, steps: x.steps, c: h.c, hard: h.look.hard, plain: h.look.plain, ...(h.look.trivial && { easy: true }), best: h.look.best, n: x.n, at: x.at, name, place: `${x.f}|${x.steps.join(".")}|${key}` });
      }
    }
  }
  // Those of "How much?" stay last, as addSizes() leaves them.
  const size = (x) => x.ids.includes(HOW);
  fs.writeFileSync(at, listed([...l.filter((x) => !size(x)), ...own, ...l.filter(size)]));
  tell("after");
  console.log(`${own.length} new hands on ${new Set(own.map((x) => x.f)).size} flops, ${own.filter((x) => x.easy).length} that every simple player gets right, ${own.filter((x) => x.hard).length} hard; the list ${(fs.statSync(at).size / 1e3).toFixed(0)} kB`);
}

/* ---------- hands that go against their own kind: hard for who knows what a kind of hand mostly does ---------- */

const RARE = [...OWN, "river-call", "turn-defence"];
/** At most so many new ones for each drill, answer and side. */
const OF_RARE = 14;
async function rare() {
  throw new Error("No hand of this kind is dealt before it has been held against other solutions: bot/eval/HARDER.md, rare-check.mjs");
  const { CLASS } = await import("./web/js/cards.js");
  const { isRare, usualHere } = await import("./web/js/habits.js");
  const { handKind } = await import("./web/js/leaks.js");
  const at = new URL("./web/data/late/index.json", import.meta.url);
  const l = R.openList(JSON.parse(fs.readFileSync(at, "utf8")));
  const placeOf = (x) => [x.f, x.p, x.steps.join(".")].join("|");
  const places = new Map();
  for (const x of l) if (x.ids.some((d) => RARE.includes(d))) places.set(placeOf(x), x);
  const names = new Set(l.map((x) => x.name));
  const random = rng(SEED + 10);
  const count = {};
  // Where nobody has bet, no more of an answer that its kind of hand has far more of already: first() is there to even that out (first-to-act.test.mjs).
  const sides = {};
  const sideOf = (d, c, board) => ((sides[d] ??= {})[handKind({ s: board.length - 2, c: COMBOS[c], b: board })] ??= { check: 0, raise: 0 });
  for (const x of l) for (const d of x.ids) if (OWN.includes(d)) sideOf(d, x.c, parse(x.f.slice(-6) + x.steps.filter((s) => typeof s === "string").join("")))[x.best]++;
  const even = (d, c, board, best) => !OWN.includes(d) || ((n) => n[best] < 3 * n[best === "check" ? "raise" : "check"])(sideOf(d, c, board));
  const own = [];
  let marked = 0;
  const mixed = [...places.entries()].map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((y) => y[1]);
  for (const [place, x] of mixed) {
    const entry = D.flops().find((e) => e.id === x.f);
    if (!entry) continue;
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = new Map();
    R.give(tree, await R.readyStreets(x), [0, 1, 2, 3]);
    const here = l.filter((y) => placeOf(y) === place);
    for (const q of await D.latePlaces(RARE.map(D.drill), entry, x.p, [x.steps], { easy: true })) {
      const usual = usualHere(q.n);
      const hands = q.hands.filter((h) => isRare(usual, h.look, COMBOS[h.c], q.n.board));
      for (const y of here) if (hands.some((h) => h.c === y.c)) marked += !y.rare, (y.rare = true);
      const got = new Set();
      for (const h of hands.map((y) => [random(), y]).sort((a, b) => a[0] - b[0]).map((y) => y[1])) {
        if (h.look.trivial || !(h.look.hard || h.look.plain)) continue;
        const key = (d) => `${d} ${h.look.hard ? "hard" : "plain"} ${h.look.best}`;
        const ids = h.ids.filter((d) => RARE.includes(d) && !got.has(d) && (count[key(d)] || 0) < OF_RARE && even(d, h.c, q.n.board, h.look.best));
        const name = R.nameOf(P.lineKey(entry), q.n.board, x.steps.filter((y) => typeof y === "number"), COMBOS[h.c]);
        if (!ids.length || names.has(name) || here.some((y) => CLASS[y.c] === CLASS[h.c])) continue;
        const d = await D.lateDeal(entry, x.steps, h.c, ids[0]);
        if (!d || d.trail.some((y) => y.a && y.mix < WAY)) continue;
        names.add(name);
        for (const id of ids) got.add(id), (count[key(id)] = (count[key(id)] || 0) + 1), OWN.includes(id) && sideOf(id, h.c, q.n.board)[h.look.best]++;
        own.push({ ids, f: x.f, p: x.p, steps: x.steps, c: h.c, hard: h.look.hard, plain: h.look.plain, rare: true, best: h.look.best, n: x.n, at: x.at, name });
      }
    }
  }
  const size = (x) => x.ids.includes(HOW);
  fs.writeFileSync(at, listed([...l.filter((x) => !size(x)), ...own, ...l.filter(size)]));
  console.log(Object.entries(count).sort().map(([k, n]) => `${k} ${n}`).join(", "));
  console.log(`${marked} marked, ${own.length} new on ${new Set(own.map((x) => x.f)).size} flops; the list ${(fs.statSync(at).size / 1e3).toFixed(0)} kB`);
}

/** Takes the hands of late-out.json out of the list that is there. Nothing is solved. */
async function prune() {
  const at = new URL("./web/data/late/index.json", import.meta.url);
  const was = R.openList(JSON.parse(fs.readFileSync(at, "utf8")));
  fs.writeFileSync(at, listed(was));
  const l = R.openList(JSON.parse(fs.readFileSync(at, "utf8")));
  console.log(`${was.length - l.length} out, ${l.length} left; the list ${(fs.statSync(at).size / 1e3).toFixed(0)} kB`);
}

await { build, check, why, count, first, habits, hard, odd, players, prune, rare, sizes: addSizes, write }[job]();
await stopWorkers();
process.exit(0);
