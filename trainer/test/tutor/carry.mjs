// Do the rules of because.js carry over to the next hand? For many hands of the range at each decision of a sample, how often
// does the solver bet or raise when a bet would be for value, a bluff or neither? A rule that does not separate those is no rule.
//   FLOPS=<sample folder> node trainer/test/tutor/carry.mjs [every nth decision] [hands at each]
import fs from "node:fs";
import { cards as C, drills, load, model, stop } from "./app.mjs";

const { meet } = await load("because.js");
const [step = "12", most = "30"] = process.argv.slice(2);
const by = new Map();
const add = (k, w, f, ev) => {
  const g = by.get(k) || by.set(k, { n: 0, w: 0, f: 0, ev: 0 }).get(k);
  g.n++, (g.w += w), (g.f += w * f), (g.ev += w * ev);
};
const seen = new Set();
let n = 0;
for (const f of fs.readdirSync(process.env.FLOPS).filter((x) => x.endsWith(".hands.json")).sort()) for (const a of JSON.parse(fs.readFileSync(`${process.env.FLOPS}/${f}`))) {
  if (seen.has(a.k)) continue;
  seen.add(a.k);
  if (n++ % +step) continue;
  const d = await drills.replay(a).catch(() => null);
  if (!d || d.proxy || !d.acts.some(model.isAggro)) continue;
  const v = d.view;
  const up = d.acts.map((_, i) => i).filter((i) => model.isAggro(d.acts[i]));
  const size = up.reduce((x, y) => (v.mix[y] > v.mix[x] ? y : x)); // the size the whole range uses most
  const hands = [...v.hands].filter(([c]) => v.reach[v.player][c] > 0.1 * Math.max(...v.reach[v.player]));
  for (let j = 0; j < hands.length; j += Math.max(1, Math.floor(hands.length / +most))) {
    const [c, h] = hands[j];
    const x = { ...d, hero: { ...d.hero, cards: [...C.COMBOS[c]].reverse() }, freq: h.freq, ev: h.ev, meet: undefined };
    const m = await meet(x);
    const b = m?.bets[size];
    if (!b) continue;
    const passive = Math.max(...h.ev.filter((_, i) => !model.isAggro(d.acts[i])));
    const place = d.toCall > 0 ? "facing a bet" : v.player ? "last to act" : "first to act";
    // The rules for betting good hands before the river (first() in because.js), each with its opposite.
    if (d.street < 3 && b.aim === "value") {
      const range = up.reduce((s, i) => s + v.mix[i], 0);
      const rule = d.toCall > 0 || v.player ? (b.eq >= 0.65 ? "well ahead when called" : "a little ahead when called") : range >= 0.5 ? "most of the range bets" : "most of the range checks";
      add(`rule: value before the river, ${place}, ${rule}`, v.reach[v.player][c], up.reduce((s, i) => s + h.freq[i], 0), (h.ev[size] - passive) / d.pot);
    }
    add(`${place}, ${d.street === 3 ? "river" : "earlier"}: ${b.aim === "value" ? "a value bet" : b.aim === "none" && b.beats < 0.5 && b.better < 0.25 ? "worse hands fold, better ones call" : b.aim === "bluff" ? "a bluff that wins by folds" : "in between"}`, v.reach[v.player][c], up.reduce((s, i) => s + h.freq[i], 0), (h.ev[size] - passive) / d.pot);
  }
}
for (const [k, g] of [...by].sort()) console.log(`${k.padEnd(84)} ${String(g.n).padStart(5)} hands  bets ${Math.round((100 * g.f) / g.w)}%  the bet gains ${((100 * g.ev) / g.w).toFixed(1)}% of the pot`);
await stop();
