// What the turn and river drills (web/js/late-drills.js) deal: how many hands there are to deal, how simple players do, and the words after the answer.
//   slot.sh nice node test/practice/late-drills-count.mjs [DEALS, default 40] [SEED] [LEVEL 1-3] [one drill id]
import { install, nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const [, , n = "40", seed = "1", level = "2", one] = process.argv;
Math.random = rng(+seed);
const D = await import("../../web/js/drills.js");
const M = await import("../../web/js/model.js");
const { names } = await import("../../web/js/cards.js");
const { meet } = await import("../../web/js/because.js");
const { why } = await import("../../web/js/why.js");
const { hardSay } = await import("../../web/js/habits.js");
const { lowStakes } = await import("../../web/js/low-stakes.js");
await D.flopsIn;
const pct = (x) => `${Math.round(100 * x)}%`;
for (const d of D.lateDrills().filter((x) => !one || x.id === one)) {
  const pool = { places: 0, held: 0, clear: 0, fit: 0, live: 0, hard: 0, empty: 0 };
  const picks = d.picks;
  d.picks = (v, l, looks) => {
    const ok = picks(v, l, looks);
    pool.places++, (pool.held += l.length), (pool.clear += looks.filter((x) => x.clear).length), (pool.fit += ok.filter(Boolean).length);
    pool.live += ok.filter((x, i) => x && !looks[i].trivial).length, (pool.hard += ok.filter((x, i) => x && looks[i].hard).length);
    if (!ok.some((x, i) => x && !looks[i].trivial)) pool.empty++;
    return ok;
  };
  const tally = {};
  const note = (who, kind, m) => { const t = (tally[who] ??= [0, 0, 0]); t[0]++; if (m[kind] === true) t[1]++; if (m[kind] === null || m[kind] === undefined) t[2]++; };
  const [avoid, flops, turns, show] = [[], [], new Set(), []];
  let [failed, done, twice] = [0, 0, 0];
  const best = {};
  const t0 = Date.now();
  let slow = 0;
  for (let i = 0; i < +n; i++) {
    const t = Date.now();
    const x = await d.make({ level: +level, avoid: new Set(avoid), flops, turns }).catch((e) => (failed++, console.log(d.id, e.message), null));
    slow = Math.max(slow, Date.now() - t);
    if (!x) continue;
    done++;
    if (avoid.includes(x.sig)) twice++;
    avoid.push(x.sig), flops.push(names(x.board.slice(0, 3))), turns.add(D.turnName ? D.turnName(names(x.board)) : "");
    const l = x.look;
    if (!l.clear || x.view.hint || x.street !== d.street) throw new Error("dealt a hand it may not: " + x.key);
    best[l.best] = (best[l.best] || 0) + 1;
    for (const k of Object.keys(l.marks)) note(`always ${k}`, k, l.marks);
    for (const s of l.say) note(`habit ${s.id}`, s.kind, l.marks);
    note("against its looks", Object.keys(l.marks).find((k) => k !== l.say[0].kind && k !== (x.toCall > 0 ? "raise" : "")), l.marks);
    if (show.length < 3) {
      await meet(x);
      const top = M.mainOf(x);
      const bad = x.acts.findIndex((_, j) => M.counts(M.grade(x, j, { simple: true })) && M.grade(x, j, { simple: true }).score < 100);
      show.push(`   ${x.title}, ${names(x.board)}, holds ${names(x.hero.cards)}, ${x.toCall ? `faces ${x.toCall} into ${x.pot}` : `pot ${x.pot}`}; best ${M.actLabel(x.acts[top], x)}\n      after ${M.actLabel(x.acts[bad], x)} (${M.labelOf(M.grade(x, bad, { simple: true }))}): ${why(x, bad).plain?.text ?? JSON.stringify(why(x, bad).plain)}\n      low stakes: ${lowStakes(x, bad)?.text || "-"}`);
    }
  }
  console.log(`\n${d.name} (${d.id}): ${done} dealt, ${failed} not, ${twice} twice, ${((Date.now() - t0) / 1000 / +n).toFixed(1)} s each, slowest ${(slow / 1000).toFixed(0)} s. Answers ${JSON.stringify(best)}`);
  console.log(`  ${pool.places} places looked at: ${(pool.held / pool.places).toFixed(0)} hands held at each, ${pct(pool.clear / pool.held)} with a sure answer, ${(pool.fit / pool.places).toFixed(1)} fit the drill, ${(pool.live / pool.places).toFixed(1)} that some simple player gets wrong, ${(pool.hard / pool.places).toFixed(1)} hard; none at ${pool.empty}`);
  for (const [k, [a, b, c]] of Object.entries(tally)) console.log(`  ${k.padEnd(20)} right ${pct(b / a)}${c ? `, no grade or not on offer ${pct(c / a)}` : ""}`);
  show.forEach((x) => console.log(x));
  d.picks = picks;
}
await stopWorkers();
process.exit(0);
