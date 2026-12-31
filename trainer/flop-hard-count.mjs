// What Hard has on stored flops, by seat pair and decision: bot/eval/HARD-FLOP.md. Prints tables, writes nothing.
//   node trainer/flop-hard-count.mjs EVERY      every EVERYth flop of each pot
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("./test/tutor/app.mjs");
const [D, H, C, M] = await Promise.all(["drills.js", "habits.js", "cards.js", "model.js"].map(load));
await D.flopsIn;
const every = +process.argv[2] || 20;
const pots = {};
for (const e of D.flops().filter(D.sureEntry)) (pots[e.id.replace(/-[^-]+$/, "")] ??= []).push(e);
const has = (s) => s.pair || s.draw;
const high = (b, c) => Math.max(...b.map(C.rank)) >= 11 && !c.some((x) => b.some((y) => C.rank(y) >= 11 && C.rank(y) === C.rank(x)));
const PEOPLE = {
  "bets pairs": { first: (s) => s.pair, face: (s) => (s.pair || s.draw || s.thin ? "call" : "fold") },
  "fit or fold": { first: has, face: (s) => (has(s) ? "call" : "fold") },
  "any draw": { first: (s) => has(s) || s.thin, face: (s) => (has(s) || s.thin ? "call" : "fold") },
  "always bets": { first: () => true, face: (s, up) => (s.two ? "raise" : up ? (s.top || s.draw ? "call" : "fold") : has(s) ? "call" : "fold") },
  "fears high cards": { first: (s, h) => (h ? s.two || s.draw : has(s)), face: (s, up, h) => ((h ? s.two || s.draw : has(s)) ? "call" : "fold") },
};
const T = {};
const put = (pot, what, flop, d, up) => {
  const l = H.lookOf(d);
  const s = H.sight(d.hero.cards, d.board);
  const h = high(d.board, d.hero.cards);
  const t = (T[`${pot} ${what === "face" && l.best === "raise" ? "check-raise" : what}`] ??= { seen: new Set(), hardOn: new Set(), n: 0, clear: 0, hard: 0, people: 0, wrong: {}, best: {} });
  t.n++;
  t.seen.add(flop);
  if (!l.clear) return;
  t.clear++;
  if (l.hard) t.hard++, t.hardOn.add(flop), (t.best[l.best] = (t.best[l.best] || 0) + 1);
  let bad = 0;
  for (const [id, p] of Object.entries(PEOPLE)) {
    const k = what === "bet" ? (p.first(s, h) ? "raise" : "check") : p.face(s, up, h);
    if (l.marks[k] === false || (l.marks[k] === undefined && l.best !== k)) t.wrong[id] = (t.wrong[id] || 0) + 1, bad++;
  }
  if (bad >= 3) t.people++;
};
const t0 = Date.now();
/** The decision after these steps with every hand of the player in it. */
async function all(e, steps, p) {
  const k = `${e.id}|${steps.join(".")}`;
  let d = null;
  for (let c = 0; c < 1326 && !d; c += 13) if (!C.COMBOS[c].some((x) => e.board.includes(x))) d = await D.replay({ k, c: C.COMBOS[c], p }).catch((x) => ((all.err = x.message), null));
  if (!d) return null;
  const v = d.view;
  const top = Math.max(...v.reach[v.player]);
  return { v, d, hands: [...v.hands].filter(([c]) => v.reach[v.player][c] > top * 0.05).map(([c, x]) => { const t = x.freq.reduce((a, b) => a + b, 0) || 1; return { ...d, hero: { ...d.hero, cards: C.COMBOS[c] }, freq: x.freq.map((y) => y / t), ev: x.ev, sig: undefined, meet: undefined }; }) };
}
for (const [pot, l] of Object.entries(pots)) {
  const some = l.filter((_, i) => i % every === 0);
  for (const e of some) {
    const go = async (steps, what, up) => {
      const x = await all(e, steps);
      if (x) for (const d of x.hands) put(pot, what, e.id, d, up);
      return x;
    };
    const root = await all(e, []);
    if (!root) continue;
    const c = root.v.acts.findIndex((a) => a.t === "x");
    const bet = await go([c], "bet");
    if (!bet) continue;
    for (const [i, a] of bet.v.acts.entries()) if (M.isAggro(a) && bet.v.mix[i] >= 0.05) {
      const f = await go([c, i], "face");
      for (const [j, b] of f ? f.v.acts.entries() : []) if (M.isAggro(b) && f.v.mix[j] >= 0.02) await go([c, i, j], "raised", true);
    }
  }
  console.log(pot, l.length, "flops, looked at", some.length, Math.round((Date.now() - t0) / 1000), "s", all.err || "");
}
console.log("| Pot and decision | hands per flop | clear | hard now | flops with a hard one | most of the people wrong | who is wrong |");
for (const [k, t] of Object.entries(T)) { const n = t.seen.size; console.log(`| ${k} | ${Math.round(t.n / n)} | ${(t.clear / n).toFixed(1)} | ${(t.hard / n).toFixed(1)} (${Math.round((100 * t.hard) / (t.clear || 1))}%) | ${t.hardOn.size} of ${n} | ${Math.round((100 * t.people) / (t.clear || 1))}% | ${Object.entries(t.wrong).map(([a, b]) => `${a} ${Math.round((100 * b) / t.clear)}%`).join(", ")} | ${JSON.stringify(t.best)} |`); }
await stop();
process.exit(0);
