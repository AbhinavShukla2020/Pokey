// What Hard has in 3-bet pots and in the bank of turns and rivers: bot/eval/HARD-LATE.md. Prints tables, writes nothing.
//   node trainer/late-hard-count.mjs three EVERY     every EVERYth stored flop of each 3-bet pot
//   node trainer/late-hard-count.mjs bank WORK       the decisions in WORK/hands.jsonl of late-pack.mjs
import fs from "node:fs";
import path from "node:path";
import { install, stopWorkers } from "./test/core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [D, T, H, C, M, R] = await Promise.all(["drills", "tree", "habits", "cards", "model", "late-ready"].map((x) => import(`./web/js/${x}.js`)));
await D.flopsIn;
const [, , what, a] = process.argv;
const table = {};
const add = (k, place, d) => {
  const l = H.lookOf(d);
  const t = (table[k] ??= { on: new Set(), hardOn: new Set(), n: 0, clear: 0, hard: 0, all: 0, best: {} });
  t.on.add(place);
  t.n++;
  if (!l.clear) return;
  t.clear++;
  t.all += l.trivial;
  t.best[l.best] = (t.best[l.best] || 0) + 1;
  if (l.hard) t.hard++, t.hardOn.add(place), (t.best[`${l.best} hard`] = (t.best[`${l.best} hard`] || 0) + 1);
};
/** Every hand of the player in a decision. */
export const every = (d) => {
  const reach = d.view.reach[d.view.player];
  const top = Math.max(...reach);
  return [...d.view.hands].filter(([c]) => reach[c] > top * 0.06).map(([c, x]) => { const t = x.freq.reduce((p, q) => p + q, 0) || 1; return { ...d, hero: { ...d.hero, cards: C.COMBOS[c] }, freq: x.freq.map((y) => y / t), ev: x.ev, sig: undefined, meet: undefined, look: undefined }; });
};
const errors = {};
const note = (e) => ((errors[e.message] = (errors[e.message] || 0) + 1), null);
if (what === "three") {
  const pots = {};
  for (const e of D.flops()) if (e.pot_type === "3-bet pot") (pots[e.id.replace(/-[^-]+$/, "")] ??= []).push(e);
  for (const [pot, l] of Object.entries(pots)) for (const e of l.filter((_, i) => i % (+a || 5) === 0)) {
    const tree = await T.openFlop(e.id).catch(note);
    if (!tree) continue;
    const go = async (steps, kind) => {
      const v = await tree.node(steps).catch(note);
      if (!v) return null;
      const c = [...v.hands.keys()][0];
      const d = c === undefined ? null : await D.replay({ k: `${e.id}|${steps.join(".")}`, c: C.COMBOS[c] }).catch(note);
      if (d && kind) for (const x of every(d)) add(`${pot} ${kind}`, e.id, x);
      return v;
    };
    // Who 3-bet: the last raise of the line.
    const agg = H.raiserOf(e) === e.seats[0] ? 0 : 1;
    const root = await go([], agg ? null : "3-bettor's bet");
    if (!root) continue;
    const x = root.acts.findIndex((y) => y.t === "x");
    const at = agg ? [x] : [];
    const bet = agg ? await go(at, "3-bettor's bet") : root;
    for (const [i, y] of bet ? bet.acts.entries() : []) if (M.isAggro(y) && bet.mix[i] >= 0.05 && bet.next(i) === "node") {
      const f = await go([...at, i], "facing the bet");
      for (const [j, z] of f ? f.acts.entries() : []) if (M.isAggro(z) && f.mix[j] >= 0.03 && f.next(j) === "node") await go([...at, i, j], "facing a raise");
    }
    tree.cache.clear();
  }
} else {
  const lines = fs.readFileSync(path.join(a, "hands.jsonl"), "utf8").split("\n").filter((x) => x.endsWith("}")).map((x) => JSON.parse(x)).filter((x) => x.hands);
  const by = new Map(D.flops().map((e) => [e.id, e]));
  for (const x of lines) for (const h of new Map(x.hands.map((y) => [y.steps.join("."), y])).values()) {
    const tree = await T.openFlop(x.f).catch(note);
    if (!tree) continue;
    tree.cache.clear();
    tree.given = new Map();
    R.give(tree, h.at.map((id) => R.readStreet(x.streets[id])), [0, 1, 2, 3]);
    const d = await D.lateDeal(by.get(x.f), h.steps, h.c, h.ids[0], { why: false }).catch(note);
    if (!d) continue;
    const kind = `${d.street === 2 ? "turn" : "river"}: ${kindOfSpot(d)}`;
    for (const y of every(d)) add(kind, `${x.f} ${h.steps.join(".")}`, y);
  }
}
/** The kind of spot, as the drills tell them apart. */
function kindOfSpot(d) {
  const ups = (s) => d.trail.filter((t) => t.a && t.street === s && M.isAggro(t.a));
  const me = d.view.player;
  const now = ups(d.street);
  const before = ups(d.street - 1).pop()?.p;
  if (now.length > 1) return "facing a raise";
  if (now.length) return "facing a bet";
  return before === undefined ? "nobody bet the street before" : before === me ? "bet the street before, got called" : "called the street before, first to act";
}
console.log("| Spot | decisions | hands each | clear | everybody right | hard | decisions with a hard one | answers |\n|---|---|---|---|---|---|---|---|");
for (const [k, t] of Object.entries(table).sort(([p], [q]) => (p < q ? -1 : 1))) {
  const n = t.on.size;
  console.log(`| ${k} | ${n} | ${Math.round(t.n / n)} | ${(t.clear / n).toFixed(1)} | ${Math.round((100 * t.all) / (t.clear || 1))}% | ${(t.hard / n).toFixed(1)} (${Math.round((100 * t.hard) / (t.clear || 1))}%) | ${t.hardOn.size} | ${Object.entries(t.best).map(([x, y]) => `${x} ${y}`).join(", ")} |`);
}
console.log(errors);
await stopWorkers();
process.exit(0);
