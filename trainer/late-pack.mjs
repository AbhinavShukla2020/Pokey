// Turns and rivers for Practice, solved ahead: web/data/late/, read by web/js/late-ready.js.
//   node late-pack.mjs build WORK [HOURS] [STREETS]   goes on in WORK/hands.jsonl where it stopped; end it at any time. The same seed gives the same hands
//   node late-pack.mjs check WORK [HANDS]             solves a sample again about 2.5 times as finely and compares every verdict; hands that flip go into WORK/out.json
//   node late-pack.mjs write WORK                     chooses the hands and writes web/data/late/
//   node late-pack.mjs count WORK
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
const OF_FLOP = 6;
/** Drills built for, and the answers they should ask for. Within each answer half of the hands are not what they look like. The other turn and river drills take what fits them, too. */
const DRILLS = {
  "river-catch": { fold: 0.5, call: 0.5 }, "river-bluff": { check: 0.5, raise: 0.5 }, "turn-again": { check: 0.5, raise: 0.5 }, "river-thin": { check: 0.5, raise: 0.5 },
  "turn-barrel": { check: 0.5, raise: 0.5 }, "turn-defence": { fold: 0.45, call: 0.33, raise: 0.22 }, "turn-probe": { check: 0.5, raise: 0.5 }, "river-call": { fold: 0.45, call: 0.33, raise: 0.22 }, "river-bet": { check: 0.5, raise: 0.5 },
};

const [, , job, work, a3, a4] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const D = await import("./web/js/drills.js");
const T = await import("./web/js/tree.js");
const M = await import("./web/js/model.js");
const R = await import("./web/js/late-ready.js");
const P = await import("./web/js/flop-pool.js");
const { COMBOS, read } = await import("./web/js/cards.js");
const { sum } = await import("./web/js/util.js");
const LIVE = structuredClone(T.LATE);
const finer = (by) => { for (const k of ["turn", "river"]) Object.assign(T.LATE[k], { target: LIVE[k].target / by, maxMs: 120000 }); };
await D.flopsIn;
const drills = Object.keys(DRILLS).map(D.drill);
const file = path.join(work, "hands.jsonl");
const lines = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)) : []);
const outs = () => (fs.existsSync(path.join(work, "out.json")) ? JSON.parse(fs.readFileSync(path.join(work, "out.json"), "utf8")) : { looked: [], out: [] });

/** What a drill has of each kind: "answer, as it looks or not". */
const cell = (h) => `${h.best} ${h.best === h.seems ? "as" : "not"}`;
function tally(hands) {
  const t = Object.fromEntries(Object.keys(DRILLS).map((d) => [d, {}]));
  for (const h of hands) for (const d of h.ids) t[d][cell(h)] = (t[d][cell(h)] || 0) + 1;
  return t;
}
const goal = (d, h) => (DRILLS[d][h.best] || 0) * WANT * 0.5;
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
  let n = had.length ? had.at(-1).i + 1 : 0;
  const end = Date.now() + (Number(a3) || 1e3) * 3600e3;
  const most = Number(a4) || Infinity;
  const out = fs.openSync(file, "a");
  // A line that was cut short by a stop is closed off first.
  if (fs.statSync(file).size && !fs.readFileSync(file, "utf8").endsWith("\n")) fs.writeSync(out, "\n");
  let made = 0;
  for (; Date.now() < end && made < most; n++) {
    const random = rng(SEED + n * 7919);
    Math.random = random;
    const t0 = Date.now();
    const t = tally(hands);
    const short = (d) => sum(Object.entries(DRILLS[d]).flatMap(([k, w]) => ["as", "not"].map((x) => Math.max(0, w * WANT * 0.5 - (t[d][`${k} ${x}`] || 0))))) / WANT;
    const need = drills.map((d) => short(d.id));
    if (!(sum(need) > 0.02)) break;
    let r = random() * sum(need);
    const d = drills.find((_, i) => (r -= need[i]) < 0) || drills[0];
    const sides = D.sidesOf(d).filter((s) => (flops.get(s.entry.id) || 0) < OF_FLOP);
    const groups = [...new Set(sides.map((s) => s.entry.match + s.p))];
    const g = groups[Math.floor(random() * groups.length)];
    const { entry, p } = P.byShare(sides.filter((s) => s.entry.match + s.p === g), { of: (s) => s.entry });
    const line = { i: n, f: entry.id, p, d: d.id };
    try {
      const tree = await T.openFlop(entry.id);
      tree.cache.clear(); // the same hands whatever came before
      const x = await D.lateHands(d, drills, entry, p);
      if (x) {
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
  R.give(tree, l.map((s) => ({ steps: s.k.split(".").map((y) => (/^\d+$/.test(y) ? +y : y)), ...R.openStreet(s) })), [0, 1, 2, 3]);
  return D.lateDeal(D.flops().find((e) => e.id === x.f), h.steps, h.c, h.ids[0]);
}
async function check() {
  const all = lines().filter((x) => x.hands).flatMap((x) => x.hands.map((h) => [x, h]));
  const o = outs();
  const been = new Set(o.looked);
  const random = rng(SEED + 1);
  const l = all.filter(([, h]) => !been.has(h.name)).map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).slice(0, Number(a3) || 100).map((x) => x[1]);
  finer(5);
  let [flips, marks, lost, gone] = [0, 0, 0, 0];
  const far = [];
  for (const [x, h] of l) {
    const a = await dealt(x, h);
    const tree = await T.openFlop(x.f);
    tree.cache.clear();
    tree.given = undefined;
    const b = a && (await D.lateDeal(D.flops().find((e) => e.id === x.f), h.steps, h.c, h.ids[0], { why: false }));
    if (b) far.push([a.exploit, b.exploit, Math.max(...a.ev.map((v, i) => Math.abs(v - b.ev[i])))]);
    if (b && !(b.exploit < a.exploit)) throw new Error(`the second solve was not a finer one: ${a.exploit}, ${b.exploit}`);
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
  console.log(`${l.length} hands solved again: ${marks} marks, ${flips} turned round, ${lost} lost their mark, ${gone} hands no longer dealt; ${o.out.length} of ${o.looked.length} hands are out in all`);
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
function count() {
  const all = lines();
  const l = all.filter((x) => x.hands);
  report(l.flatMap((x) => x.hands), l.length);
  const ms = sum(all.map((x) => x.ms));
  const raw = l.flatMap((x) => Object.values(x.streets)).map((s) => JSON.stringify(s));
  console.log(`${all.length} tries, ${all.filter((x) => x.error).length} failed, ${(ms / 60000).toFixed(1)} minutes, ${(ms / 1000 / l.length).toFixed(1)} s a street; ${(sum(raw.map((x) => x.length)) / 1e6).toFixed(2)} MB of text, ${(gzipSync(raw.join("\n")).length / 1e6).toFixed(2)} MB on the way`);
  for (const e of new Set(all.filter((x) => x.error).map((x) => x.error))) console.log("   ", e);
}

/** Files of about this much text, hands of one drill together. */
const TOGETHER = 1500e3;
async function write() {
  const o = new Set(outs().out);
  const l = lines().filter((x) => x.hands).map((x) => ({ ...x, hands: x.hands.filter((h) => !o.has(h.name)) })).filter((x) => x.hands.length);
  const names = new Set();
  const dir = new URL("./web/data/late/", import.meta.url);
  const own = [];
  const files = [];
  const order = Object.keys(DRILLS);
  const first = (x) => Math.min(...x.hands.flatMap((h) => h.ids.map((d) => order.indexOf(d))));
  let now = null;
  for (const x of l.sort((a, b) => first(a) - first(b) || a.i - b.i)) {
    const texts = Object.entries(x.streets).filter(([id]) => x.hands.some((h) => h.at.includes(id)));
    const size = sum(texts.map(([, s]) => JSON.stringify(s).length));
    if (!now || now.size + size > TOGETHER || now.kind !== first(x)) files.push((now = { kind: first(x), size: 0, list: [] }));
    now.size += size;
    const at = Object.fromEntries(texts.map(([id, s]) => [id, now.list.push(s) - 1]));
    for (const h of x.hands) if (!names.has(h.name)) names.add(h.name), own.push({ ...h, f: x.f, n: files.length - 1, at: h.at.map((id) => at[id]) });
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^(index|\d+)\.json$/.test(f)) fs.rmSync(new URL(f, dir));
  files.forEach((f, i) => fs.writeFileSync(new URL(`${i}.json`, dir), `[\n${f.list.map((s) => JSON.stringify(s)).join(",\n")}\n]\n`));
  fs.writeFileSync(new URL("index.json", dir), R.listText(own));
  report(own, l.length);
  const sizes = [...files.map((_, i) => `${i}.json`), "index.json"].map((f) => fs.readFileSync(new URL(f, dir)));
  console.log(`${files.length} files, ${(sum(sizes.map((b) => b.length)) / 1e6).toFixed(1)} MB, ${(sum(sizes.map((b) => gzipSync(b).length)) / 1e6).toFixed(1)} MB on the way; the list ${(gzipSync(sizes.at(-1)).length / 1e3).toFixed(0)} kB. ${createHash("sha256").update(Buffer.concat(sizes)).digest("hex").slice(0, 12)}`);
}

await { build, check, count, write }[job]();
await stopWorkers();
process.exit(0);
