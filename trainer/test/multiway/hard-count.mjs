// What there is to deal with three or more players: every graded hand of every place the drills use, and how many of the habits (web/js/habits.js) go wrong on it.
//   nice node test/multiway/hard-count.mjs
import { nested } from "../core/shim.mjs";
nested.cores = 1;
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [L, M, H, MW, R, C] = await Promise.all(["multiway-lib", "model", "habits", "multiway", "multiway-read", "cards"].map((f) => load(`${f}.js`)));
await MW.pots;
const out = {};
for (const e of (await L.multiIndex()).filter((x) => x.live > 2)) {
  const pot = await L.openPot(e.id);
  for (const s of pot.streets) for (const x of s.nodes) {
    if (x.in.reduce((t, q) => t + q, 0) < 3 || x.acts.length < 2 || x.odds < 0.01) continue;
    const v = pot.node(s.k, x.s)?.priced();
    if (!v || (v.doubt === null && !v.marked)) continue;
    if (v.path.some((i, j) => pot.node(s.k, v.path.slice(0, j)).mix[i] < 0.04)) continue;
    if (v.marked && !(v.toCall > 0)) continue;
    const reach = v.reach[v.p];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const { ups } = R.scene(v);
    const kind = v.marked ? "marked flop, a bet" : `${e.kind}, ${["", "flop", "turn", "river"][v.street]}, ${v.many} players, ${!ups ? "no bet" : ups > 1 ? "a raise" : "a bet"}`;
    // Everybody behind can only call or fold: is there still a word about a raise?
    const cap = v.toCall > 0 && v.behind.length && v.behind.every((q) => v.stacks[q] + v.bets[q] <= Math.max(...v.bets) + 0.005);
    const o = (out[kind] ??= { places: 0, hands: 0, allin: 0, by: {} });
    o.places++, (o.allin += !!cap);
    for (const [c, y] of v.hands) {
      if (!(reach[c] > top * 0.1) || (v.marked ? !y.marks.length : !MW.sound(v, y) || !MW.gradable(v, y))) continue;
      const d = MW.decision(v, [...C.COMBOS[c]].reverse());
      const l = H.lookOf(d);
      const kinds = [...new Set(d.acts.map(M.kindOf))];
      const wrong = l.say.filter((z) => l.marks[z.kind] === false).length;
      if (!kinds.some((k) => l.marks[k] === false)) continue; // no kind of play is wrong
      const best = v.marked ? `not ${kinds.filter((k) => l.marks[k] === false).join("+")}` : l.best;
      o.hands++, (o.by[best] ??= [0, 0, 0, 0, 0, 0])[wrong]++;
    }
  }
}
for (const [k, o] of Object.entries(out)) {
  console.log(`${k}: ${o.places} places, ${o.hands} graded hands${o.allin ? `; ${o.allin} places where nobody behind can raise` : ""}. By the right play, hands that fool 0, 1, 2, 3, 4, 5 of the habits:`);
  for (const [b, l] of Object.entries(o.by)) console.log(`  ${b.padEnd(16)} ${l.map((n) => String(n).padStart(6)).join("")}`);
}
stop();
process.exit();
