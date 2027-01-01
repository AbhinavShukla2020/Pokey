// How often the answer an ordinary player gives has no grade, and how hard the hands are: nice node trainer/test/practice/no-grade.mjs 3bet-pots|mix|ID [how many] [seed]   OUT=FILE keeps every hand, one JSON a line
// The players are those of choice.mjs: one who never folds a pair, one who folds too much, one who plays by plain rules. Each finds the right play so often, slips so often, and else does what the habit
// says (habits.js). Their chances are added up, not drawn, so few hands say a lot. Pots with three and more players are left out: there only big mistakes have a mark.
import fs from "node:fs";
globalThis.pokeyAllSpots = false; // what an ordinary player gets
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { load, stop } = await import("../tutor/app.mjs");
const { nested } = await import("../core/shim.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
nested.cores = 2;
const [D, X, C, M, H, A, L] = await Promise.all(["drills.js", "mix.js", "cards.js", "model.js", "habits.js", "agree.js", "leaks.js"].map(load));
const [what = "3bet-pots", n = "300", seed = "1"] = process.argv.slice(2);
await D.listsIn;
await A.agreeIn();
await (await load("bb-exact.js")).loadBB?.();
await new Promise((r) => setTimeout(r, 50));

const say = (v, id) => v.find((x) => x.id === id)?.kind;
const habit = (pre, three, post) => (d, v) => (d.street ? say(v, post(d)) : say(v, three) ?? say(v, pre)) ?? (d.toCall > 0 ? "fold" : "check");
const PLAYERS = {
  beginner: { play: habit("loose", "attached", () => "sticky"), sees: 0.1, slips: 0.08 },
  regular: { play: habit("careful", "scared", (d) => (d.toCall > 0 ? "tight" : "gives-up")), sees: 0.25, slips: 0.03 },
  good: { play: habit("looks", "looks", () => "rules"), sees: 0.75, slips: 0.02 },
};
/** How likely each kind of play is, over the three of them: {fold: 0.4, ...}. */
export function chances(d, v = H.sayings(d)) {
  const kinds = M.byKind(d).map((g) => g.kind);
  const best = M.kindOf(d.acts[M.mainOf(d)]);
  const fit = (k) => (kinds.includes(k) ? k : k === "raise" && kinds.includes("call") ? "call" : kinds.includes("check") ? "check" : k === "call" && kinds.includes("raise") ? "raise" : "fold");
  return Object.fromEntries(Object.entries(PLAYERS).map(([id, p]) => {
    const own = fit(p.play(d, v));
    return [id, Object.fromEntries(kinds.map((k) => [k, (1 - p.slips) * (p.sees * (k === best) + (1 - p.sees) * (k === own)) + p.slips / kinds.length]))];
  }));
}
export { load, stop, seeded };
if (!process.env.PLAYERS_ONLY) {
const rows = [];
const mix = what === "mix" && X.endlessMix();
const [avoid, flops, turns] = [[], [], new Set()];
for (let k = 0; rows.length < +n && k < 3 * +n; k++) {
  seeded(+seed * 1000003 + k * 7919);
  const opt = { avoid: new Set(avoid.slice(-200)), flops: flops.slice(-60), turns, signal: new AbortController().signal, fast: false, wide: false, ...(process.env.HARD && { hard: true }) };
  let d = null;
  try { d = mix ? await mix.source(opt) : await D.drill(what).make(opt); } catch { continue; }
  if (mix) for (let g = 0; g < 2; g++) await mix.ahead().catch(() => {});
  if (!d || d.kind === "question") continue;
  avoid.push(d.sig);
  if (d.board?.length > 2) flops.push(C.names(d.board.slice(0, 3)).replace(/ /g, ""));
  if (d.board?.length > 3) turns.add(D.turnName(d.board.map(C.name).join("")));
  if (d.multi) continue;
  const marks = Object.fromEntries(M.byKind(d).map((g) => [g.kind, ((x) => (M.counts(x) ? x.score === 100 : null))(M.grade(d, g.i, { simple: true }))]));
  const c = chances(d);
  const l = H.lookOf(d);
  const no = Object.fromEntries(Object.entries(c).map(([id, p]) => [id, Object.keys(p).reduce((t, a) => t + (marks[a] === null ? p[a] : 0), 0)]));
  rows.push({ d: d.drill, s: d.street, f: +(d.toCall > 0), three: +(d.entry?.pot_type === "3-bet pot"), k: d.key, c: C.names(d.hero.cards), kind: L.handKind({ s: d.street, c: d.hero.cards, b: d.board }), marks, best: l.best, no, all: (no.beginner + no.regular + no.good) / 3,
    wrong: Object.values(c).reduce((t, p) => t + Object.keys(p).reduce((u, a) => u + (marks[a] === false ? p[a] : 0), 0), 0) / 3, hard: +l.hard, trivial: +l.trivial, clear: +l.clear, none: +!Object.values(marks).includes(false) });
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
const mean = (l, f) => (100 * l.reduce((t, x) => t + f(x), 0)) / (l.length || 1);
const pc = (x) => `${x.toFixed(0)}%`.padStart(6);
const row = (name, l) => l.length && console.log(`${name.padEnd(32)}${String(l.length).padStart(4)}${pc(mean(l, (x) => x.all))} ${Object.keys(PLAYERS).map((p) => pc(mean(l, (x) => x.no[p]))).join("")} |${pc(mean(l, (x) => x.wrong))}${pc(mean(l, (x) => x.hard))}${pc(mean(l, (x) => x.trivial))}${pc(mean(l, (x) => x.none))}`);
console.log(`${"".padEnd(32)}hands  no grade: all, ${Object.keys(PLAYERS).join(", ")} | answered wrong, hard, trivial, nothing wrong here`);
row("all", rows);
for (const [s, l] of [...Map.groupBy(rows, (x) => `${["preflop", "flop", "turn", "river"][x.s]}${x.three && x.s ? " 3-bet pot" : ""}, ${x.f ? "facing" : "first"}`)].sort()) row(`  ${s}`, l);
if (mix) for (const [s, l] of [...Map.groupBy(rows, (x) => x.d)].sort((a, b) => b[1].length - a[1].length)) row(`  ${s}`, l);
for (const [s, l] of [...Map.groupBy(rows, (x) => `right: ${x.best}, ${x.f ? "facing" : "first"}`)].sort()) row(`  ${s}`, l);
await stop();
process.exit(0);
}
