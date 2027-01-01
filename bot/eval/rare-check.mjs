// Are the hands that go against their own kind (`rare` in the list of late-ready.js) graded as truly as the others of the list? Rule and limits: HARDER.md, "Are they true?"
//   node bot/eval/rare-check.mjs draw OUT                        which hands: every rare one, and others with the same mix of pot, street and facing a bet or not. OUT/spots.json
//   node bot/eval/rare-check.mjs rest OUT LIST DONE             every hand of LIST (an index.json) that is not in DONE/spots.json
//   node bot/eval/rare-check.mjs solve OUT SHARE OF REFS [MAX]   REFS: fine (A, and B on rivers), A alone, or the name of a chart in OUT/ranges.json. One line for each place, to OUT/REFS.SHARE.jsonl; goes on where it stopped
//   node bot/eval/rare-check.mjs out LIST FOLDER ..              writes trainer/late-out.json: the hands of LIST that A or B of these folders contradicts, and the rare ones that have not passed
//   node bot/eval/rare-check.mjs count OUT
// A: our ranges, about twice the bet sizes, a closer goal (FINE of size-late.mjs). B: rivers out of a turn solved that way. A chart: its ranges before the flop, each hand plays the flop as in our solution; our sizes, half our distance.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
const web = new URL("../../trainer/", import.meta.url);
const { install, nested, rng, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate ??= "on"; // hands are chosen by what the solution itself says, also while LATE_PARTS in trust.js gives no grades
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = +(process.env.CORES || 2);
const at = (f) => import(new URL(`web/js/${f}.js`, web));
const [D, { LATE, Tree, openFlop }, M, R, H, { CLASS, COMBOS }] = await Promise.all(["drills", "tree", "model", "late-ready", "habits", "cards"].map(at));
const FINE = {
  turn: { sizes: { turnBet: [0.33, 0.5, 0.75, 1, 1.5, 2], turnRaise: [0.75, 1.25], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] }, how: { target: 0.0005, maxMs: 1200000, maxMb: 3000, allinSpr: 3 } },
  river: { sizes: { riverBet: [0.2, 0.33, 0.5, 0.75, 1, 1.3, 1.75, 2.5], riverRaise: [0.5, 0.75, 1.25] }, how: { target: 0.00003, maxMs: 1200000, maxMb: 3000, allinSpr: 1000 } },
};
const SEED = 20270102;
const DRILLS = ["river-bet", "turn-barrel", "turn-probe", "river-call", "turn-defence"];
const sum = (l) => l.reduce((a, b) => a + b, 0);
const cut = (x) => Math.round(x * 1e5) / 1e5;
const [, , job, out, a3, a4, a5, a6] = process.argv;
const file = (f) => path.join(out, f);
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const placeOf = (x) => [x.f, x.p, x.steps.join(".")].join("|");
const streetOf = (x) => 1 + x.steps.filter((s) => typeof s === "string").length;
const fit = () => !/"AppleClamshellState" = Yes/.test(execFileSync("ioreg", ["-r", "-k", "AppleClamshellState", "-d", "1"], { encoding: "utf8" })) && execFileSync("notifyutil", ["-g", "com.apple.system.thermalpressurelevel"], { encoding: "utf8" }).trim().endsWith(" 0");

/* ---------- which hands ---------- */

const CONTROL = 1; // as many others as rare ones
function draw() {
  const l = R.openList(JSON.parse(fs.readFileSync(new URL("web/data/late/index.json", web), "utf8"))).filter((x) => x.ids.some((d) => DRILLS.includes(d)) && x.slot === undefined);
  const random = rng(SEED);
  const group = (x) => `${x.f.slice(0, -7)} ${streetOf(x)} ${x.ids.some((d) => d === "river-call" || d === "turn-defence") ? "facing" : "first"}`;
  const mixed = l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((y) => y[1]);
  const rare = mixed.filter((x) => x.rare);
  const want = {};
  for (const x of rare) want[group(x)] = (want[group(x)] || 0) + CONTROL;
  const rest = mixed.filter((x) => !x.rare && want[group(x)]-- > 0);
  const n = {};
  const places = new Map();
  for (const x of [...rare, ...rest]) {
    const k = placeOf(x);
    const g = x.rare ? "rare" : "control";
    if (!places.has(k)) places.set(k, { place: k, x: { f: x.f, p: x.p, steps: x.steps, n: x.n, at: x.at }, hands: [] });
    places.get(k).hands.push({ c: x.c, g, name: x.name, id: x.ids.find((d) => DRILLS.includes(d)), group: group(x) });
    ((n[group(x)] ??= { rare: 0, control: 0 })[g])++;
  }
  // Places in an order drawn by chance: what is there when time runs out is a sample by itself.
  const order = [...places.values()].map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((y) => y[1]);
  fs.mkdirSync(out, { recursive: true });
  if (fs.existsSync(file("spots.json"))) throw new Error("drawn already");
  fs.writeFileSync(file("spots.json"), JSON.stringify(order));
  console.table(n);
  console.log(`${rare.length} rare, ${rest.length} others, ${order.length} places`);
}

/** All the other hands of the list. */
function rest() {
  const been = new Set(JSON.parse(fs.readFileSync(path.join(a4, "spots.json"), "utf8")).flatMap((s) => s.hands.map((h) => h.name)));
  const l = R.openList(JSON.parse(fs.readFileSync(a3, "utf8"))).filter((x) => !been.has(x.name));
  const places = new Map();
  for (const x of l) {
    const k = placeOf(x);
    if (!places.has(k)) places.set(k, { place: k, x: { f: x.f, p: x.p, steps: x.steps, n: x.n, at: x.at }, hands: [] });
    places.get(k).hands.push({ c: x.c, g: "rest", name: x.name, id: x.ids[0], group: x.ids.join("+") });
  }
  const random = rng(SEED + 1);
  const order = [...places.values()].map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((y) => y[1]);
  fs.mkdirSync(out, { recursive: true });
  if (fs.existsSync(file("spots.json"))) throw new Error("drawn already");
  fs.writeFileSync(file("spots.json"), JSON.stringify(order));
  console.log(`${l.length} hands, ${order.length} places, ${order.filter((s) => streetOf(s.x) === 3).length} of them rivers`);
}

/** What is not to be dealt. Hands that are out already stay out. */
async function outs() {
  const { marks } = await import(new URL("rare-count.mjs", import.meta.url));
  const to = new URL("late-out.json", web);
  const was = fs.existsSync(to) ? JSON.parse(fs.readFileSync(to, "utf8")) : { out: [], wait: { flops: [], drills: [], hands: [] } };
  const bad = new Set(was.out);
  for (const f of process.argv.slice(4)) for (const m of marks(f)) if (m.h.name && (m.bad.A || m.bad.B)) bad.add(m.h.name);
  const l = R.openList(JSON.parse(fs.readFileSync(out, "utf8")));
  const wait = [...new Map([...R.openList(was.wait), ...l.filter((x) => x.rare)].map((x) => [x.name, x])).values()].filter((x) => !bad.has(x.name));
  fs.writeFileSync(to, `{"out":${JSON.stringify([...bad].sort())},\n"wait":${R.listText(wait).trim()}}\n`);
  console.log(`${bad.size} out, ${wait.length} wait`);
}

/* ---------- solving ---------- */

const same = (a, b) => a.t === b.t && (!a.to || (!!b.to && Math.abs(b.to / a.to - 1) < 0.02));
async function follow(t, acts) {
  let steps = [];
  for (const a of acts) {
    const i = (await t.node(steps)).acts.findIndex((b) => same(a, b));
    if (i < 0) return null;
    steps = [...steps, i];
  }
  return steps;
}
/** Our hands that another range lacks are kept at a sliver, as in threebet-turns/solve.mjs: what is asked is how they are played against it. */
const FLOOR = 0.0011; // the engine drops what is not more than 0.1% of the commonest hand. With 0.001, as it was until the first charts were solved, those hands were gone again (HARDER.md)
class Wide extends Tree {
  request(from) {
    const list = (r) => ((top) => r.flatMap((x, c) => (x >= top * 0.00105 && x > 0 ? [[c, Math.round((x / top) * 1e5) / 1e5]] : [])))(Math.max(...r));
    return { ...super.request(from), ranges: from.reach.map((r) => list([...r])) };
  }
}
const lift = (reach, ours) => reach.map((r, p) => ((top, mine) => Float32Array.from(r, (x, c) => (ours[p][c] > 0.01 * mine ? Math.max(x, FLOOR * top) : x)))(Math.max(...r), Math.max(...ours[p])));
const start = (v, reach, rake, Kind, sizes, how) => Object.assign(new Kind({ ranges: reach.map((r) => Array.from(r)), board: v.board, pot: v.pot, stacks: v.stacks, rake }), { ...(sizes && { sizes }), fine: how });
/** By kind of play: {kind: [how often, value]}; any size speaks for its kind. */
const kinds = (v, h) => {
  const o = {};
  v.acts.forEach((a, i) => { const k = (o[M.kindOf(a)] ??= [0, -Infinity]); k[0] += h.freq[i], k[1] = Math.max(k[1], h.ev[i]); });
  return Object.fromEntries(Object.entries(o).map(([k, [f, e]]) => [k, [cut(f), cut(e)]]));
};
const took = async (t, acts, hands, goal) => {
  const s = await follow(t, acts);
  const root = await t.node([]);
  if (!(root.exploit <= goal * 1.001)) return { lacks: `only within ${root.exploit}` };
  if (!s) return { lacks: "no such way" };
  const v = await t.node(s);
  return { rare: cut(v.rare ?? 1), exploit: root.exploit, hands: Object.fromEntries(hands.flatMap((c) => ((h) => (h ? [[c, kinds(v, h)]] : []))(v.hands.get(c)))) };
};

/** The place as the app has it: {tree, turn, river, v, hands: every clear hand there}. */
async function ours(s) {
  const entry = D.flops().find((e) => e.id === s.x.f);
  const tree = await openFlop(s.x.f);
  tree.cache.clear();
  tree.given = new Map();
  R.give(tree, await R.readyStreets(s.x), [0, 1, 2, 3]);
  const cards = s.x.steps.flatMap((y, i) => (typeof y === "string" ? [i + 1] : []));
  const begins = [];
  for (const i of cards) begins.push(await tree.node(s.x.steps.slice(0, i)));
  const way = async (from, to) => { const l = []; for (let i = from; i < to; i++) l.push((await tree.node(s.x.steps.slice(0, i))).acts[s.x.steps[i]]); return l; };
  const last = cards.at(-1);
  const v = await tree.node(s.x.steps);
  const q = (await D.latePlaces(DRILLS.map(D.drill), entry, s.x.p, [s.x.steps], { easy: true }))[0];
  const usual = H.usualHere(v);
  const list = new Map();
  const add = async (c, id, more) => {
    const d = await D.lateDeal(entry, s.x.steps, c, id, { why: false });
    if (!d) return void (more.g && list.set(c, { c, ...more, gone: true }));
    const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
    const by = M.byKind(d).map((k) => ({ k: k.kind, i: k.i, f: cut(sum(k.all.map((j) => d.freq[j]))), ev: Math.max(...k.all.map((j) => d.ev[j])) }));
    const best = Math.max(...by.map((b) => b.ev));
    list.set(c, { c, w: cut(v.reach[v.player][c]), base: cut(base), ...more, marks: by.map((b) => { const g = M.grade(d, b.i, { simple: true }); return [b.k, !M.counts(g) ? -1 : g.score === 100 ? 1 : 0, b.f, cut((best - b.ev) / base)]; }) });
  };
  for (const h of q?.hands || []) await add(h.c, h.ids[0], { kin: H.isRare(usual, h.look, COMBOS[h.c], v.board) ? 1 : 0 });
  for (const h of s.hands) await add(h.c, h.id, { kin: list.get(h.c)?.kin, g: h.g, name: h.name, group: h.group });
  return { tree, rake: tree.rake, begins, first: cards.length > 1 ? await way(cards[0], last - 1) : null, acts: await way(last, s.x.steps.length), hands: [...list.values()] };
}
async function solve() {
  const [share, of, ref, max] = [+a3, +a4, a5, +(a6 || 1e9)];
  const to = file(`${ref}.${share}.jsonl`);
  const seen = new Set(fs.readdirSync(out).filter((f) => f.startsWith(ref + ".") && f.endsWith(".jsonl")).flatMap((f) => read(file(f)).map((r) => r.place)));
  const only = process.env.ONLY === "rare"; // places with a rare hand, and of `fine` the rivers alone
  const spots = JSON.parse(fs.readFileSync(file("spots.json"), "utf8")).filter((s) => !only || (s.hands.some((h) => h.g === "rare") && (ref !== "fine" || streetOf(s.x) === 3)));
  const ownRanges = ref === "fine" || ref === "A";
  const charts = ownRanges ? null : JSON.parse(fs.readFileSync(file("ranges.json"), "utf8"));
  await D.flopsIn;
  for (const [n, s] of spots.entries()) {
    if (n >= max || n % of !== share || seen.has(s.place)) continue;
    while (!fit()) await new Promise((r) => setTimeout(r, 20000));
    const t0 = Date.now();
    try {
      const o = await ours(s);
      const cs = o.hands.map((h) => h.c);
      const [turn, river] = o.begins;
      const rec = { place: s.place, refs: {}, ...(ownRanges && { hands: o.hands, acts: o.acts.length }) };
      /** What a river begins with after this turn, or null. */
      const behind = async (t) => {
        const w = await follow(t, o.first);
        if (!w) return null;
        const card = river.board.at(-1);
        return (await t.node(w.slice(0, -1))).reachAfter(w.at(-1)).map((r) => r.map((x, c) => (COMBOS[c].includes(card) ? 0 : x)));
      };
      if (ownRanges) {
        const street = river ? "river" : "turn";
        rec.refs.A = await took(start(river || turn, (river || turn).reach, o.rake, Tree, FINE[street].sizes, FINE[street].how), o.acts, cs, FINE[street].how.target);
        if (river && ref === "fine") {
          const t = start(turn, turn.reach, o.rake, Tree, FINE.turn.sizes, FINE.turn.how);
          const reach = (await t.node([])).exploit <= FINE.turn.how.target * 1.001 && (await behind(t));
          rec.refs.B = reach ? await took(start(river, lift(reach, river.reach), o.rake, Wide, FINE.river.sizes, FINE.river.how), o.acts, cs, FINE.river.how.target) : { lacks: "the turn" };
        }
      } else {
        const chart = charts[s.x.f.slice(0, -7)][ref];
        const other = turn.reach.map((r, p) => Float32Array.from(r, (x, c) => (x > 0 ? (x * chart[p][CLASS[c]]) / o.tree.start.reach[p][c] : 0)));
        const half = (k) => ({ target: LATE[k].target / 2, maxMs: 1200000, ...(k === "river" && { allinSpr: LATE.river.allinSpr }) });
        const t = start(turn, lift(other, turn.reach), o.rake, Wide, null, half("turn"));
        if (!river) rec.refs[ref] = await took(t, o.acts, cs, half("turn").target);
        else {
          const reach = await behind(t);
          rec.refs[ref] = reach ? await took(start(river, lift(reach, river.reach), o.rake, Wide, null, half("river")), o.acts, cs, half("river").target) : { lacks: "the turn" };
        }
      }
      rec.ms = Date.now() - t0;
      fs.appendFileSync(to, JSON.stringify(rec) + "\n");
      console.log(n, s.place, ref, rec.ms, "ms", Object.entries(rec.refs).map(([k, r]) => `${k} ${r.lacks || r.exploit}`).join(", "), Math.round(process.memoryUsage().rss / 1e6) + " MB");
    } catch (e) {
      fs.appendFileSync(file("failed.txt"), `${ref} ${s.place} ${e.message}\n`);
      console.log(n, s.place, "failed:", e.message);
    }
  }
}

await { draw, rest, solve, out: outs, count: async () => (await import(new URL("rare-count.mjs", import.meta.url))).count(out) }[job]();
await stopWorkers();
process.exit(0);
