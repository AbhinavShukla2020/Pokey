// Five simple players in the drills with three or more players, scored by the app's own grade: hands dealt as Practice deals them, each answered by all five.
//   nice node test/multiway/hard-players.mjs [hands] [adapts|hard] [drill,drill] [seed]
import { nested, rng } from "../core/shim.mjs";
const [, , N = "100", how = "adapts", only = "mw-flop,mw-bet,mw-face,mw-limp,mw-late", seed = "1"] = process.argv;
globalThis.pokeyAllSpots = false; // the default: only the spots the solver is sure of
Math.random = rng(+seed);
nested.cores = 1;
const { load, stop } = await import("../tutor/app.mjs");
const [D, M, H, MW] = await Promise.all(["drills", "model", "habits", "multiway"].map((f) => load(`${f}.js`)));
await MW.pots;
const has = (d, t) => d.acts.findIndex((a) => a.t === t);
const first = (...l) => l.find((i) => i >= 0) ?? 0;
const bet = (d) => { const i = d.acts.findIndex((a) => M.isAggro(a) && !a.allin); return i >= 0 ? i : d.acts.findIndex((a) => M.isAggro(a)); };
const mix = (d) => { let u = Math.random(); const i = d.freq.findIndex((x) => (u -= x) < 0); return i < 0 ? M.mainOf(d) : i; };
export const PLAYERS = {
  "checks or folds": (d) => first(has(d, "x"), has(d, "f")),
  "always calls": (d) => first(has(d, "c"), has(d, "x"), bet(d)),
  "always bets": (d) => first(bet(d), has(d, "c")),
  "folds to a bet, else the solver": (d) => (d.toCall > 0 ? has(d, "f") : mix(d)),
  "the solver": mix,
};
const pr = D.profile([]);
const pc = (x) => (Number.isFinite(x) ? `${Math.round(100 * x)}%` : "-").padStart(5);
for (const id of only.split(",")) {
  const drill = D.drill(id);
  const [avoid, l] = [[], []];
  let over = "";
  while (l.length < +N) {
    const d = await drill.make({ ...D.tuned(pr, drill), pos: undefined, avoid: new Set(avoid.slice(how === "hard" ? 0 : -60)), ...(how === "hard" && { hard: true }) }).catch((e) => void (over = e.message));
    if (!d) break;
    avoid.push(d.sig);
    l.push(d);
  }
  const answers = {};
  // On the marked flops no play is called right: what is not marked is the answer.
  for (const d of l) for (const k of new Set(d.marks ? d.acts.filter((_, i) => !d.marks.includes(i)).map(M.kindOf) : [M.kindOf(d.acts[M.mainOf(d)])])) answers[k] = (answers[k] || 0) + 1;
  const say = l.map((d) => H.sayings(d).map((x) => M.grade(d, d.acts.findIndex((a) => M.kindOf(a) === x.kind), { simple: true })));
  // Whoever does the opposite of what the first habit says: folds for a call or raise, bets for a check, checks for a bet.
  const turn = (d) => { const k = H.sayings(d)[0].kind; return k === "raise" || k === "call" ? first(has(d, "f"), has(d, "x")) : k === "check" ? bet(d) : first(has(d, "c"), bet(d)); };
  const wrong = (g) => M.counts(g) && g.score < 100;
  console.log(`\n${id}, ${how}: ${l.length} hands, ${new Set(l.map((d) => d.sig)).size} different, ${new Set(l.map((d) => d.key)).size} places${over && `; ended: ${over}`}`);
  console.log(`  not wrong by kind: ${Object.entries(answers).map(([k, n]) => `${k} ${n}`).join(", ")}; most habits wrong: ${say.filter((g) => 2 * g.filter(wrong).length >= g.length).length}, none wrong: ${say.filter((g) => !g.some(wrong)).length}; after a bet: ${l.filter((d) => d.toCall > 0).length}`);
  for (const [name, play] of [...Object.entries(PLAYERS), ["the opposite of the first habit", turn], ["the first habit itself", (d) => { const k = H.sayings(d)[0].kind; return k === "raise" ? bet(d) : d.acts.findIndex((a) => M.kindOf(a) === k); }]]) {
    const g = l.map((d) => M.grade(d, play(d)));
    const c = g.filter(M.counts);
    console.log(`  ${name.padEnd(32)} score ${String(c.length ? Math.round(c.reduce((t, x) => t + x.score, 0) / c.length) : "-").padStart(3)}   marked wrong ${pc(g.filter(wrong).length / g.length)}   right ${pc(c.filter((x) => x.score === 100).length / g.length)}   no grade ${pc(1 - c.length / g.length)}`);
  }
}
stop();
process.exit();
