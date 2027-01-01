// The tables over what choice.mjs wrote down: node trainer/test/practice/choice-table.mjs FILE...
import fs from "node:fs";
const all = process.argv.slice(2).flatMap((f) => fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)));
const pc = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "-").padStart(5);
const n = (l, f) => l.filter(f).length;
const STREET = ["preflop", "flop", "turn", "river"];
const spot = (x) => `${STREET[x.s]}${x.multi ? " 3+ players" : x.three && x.s ? " 3-bet pot" : ""}, ${!x.s ? (x.f ? "raised before" : "first in") : x.f ? "facing a bet" : "no bet yet"}`;
const runs = (l) => [...Map.groupBy(l, (x) => `${x.who}|${x.how}|${x.seed}`).values()];
const flop = (b) => { const c = b.split(/(?=(?:..)+$)/).slice(0, 3); const s = {}; return c.sort().map((x) => x[0]).join("") + new Set(c.map((x) => x[1])).size; };
const idea = (x) => `${x.d}|${x.f}|${x.kind}|${x.best}`;
/** Share of hands whose key was met among the 100 before. */
const again = (l, key) => { let [a, m] = [0, 0]; for (const r of runs(l)) { const k = r.map(key); k.forEach((x, i) => { if (x === null) return; m++; a += k.slice(Math.max(0, i - 100), i).includes(x); }); } return pc(a, m); };
/** The share right with one answer for everything. */
const guess = (l) => (l.length ? [...new Set(l.flatMap((x) => Object.keys(x.marks)))].map((k) => [k, n(l, (x) => x.marks[k] === true) / l.length]).sort((a, b) => b[1] - a[1])[0] : ["-", 0]);

for (const [how, h] of Map.groupBy(all, (x) => x.how)) {
  const hands = h.filter((x) => !x.q);
  const graded = (l) => l.filter((x) => Object.values(x.marks).includes(false));
  console.log(`\n== ${how}: ${h.length} questions, ${pc(n(h, (x) => x.q), h.length)} not hands; ${pc(n(hands, (x) => !Object.values(x.marks).includes(false)), hands.length)} of the hands where nothing is graded wrong`);
  const who = [...new Set(hands.map((x) => x.who))];
  console.log(`${"".padEnd(34)}share ${who.map((w) => w.slice(0, 9).padStart(10)).join("")} | hard trivial | best single answer, share right`);
  const row = (name, l) => { if (!l.length) return; const [k, g] = guess(l); console.log(`${name.padEnd(34)}${pc(l.length, hands.length)} ${who.map((w) => ((m) => pc(n(m, (x) => x.ok === false), m.length).padStart(10))(l.filter((x) => x.who === w))).join("")} | ${pc(n(l, (x) => x.hard), l.length)}${pc(n(l, (x) => x.trivial), l.length)}   | ${k} ${Math.round(100 * g)}%  (n ${l.length})`); };
  row("all (wrong, of all hands)", hands);
  for (const w of [[0, 50], [50, 100], [100, 250]]) row(`  hands ${w.join(" to ")}`, hands.filter((x) => x.i >= w[0] && x.i < w[1]));
  for (const [s, l] of [...Map.groupBy(hands, spot)].sort()) row(s, l);
  for (const [s, l] of [...Map.groupBy(hands, (x) => x.d)].sort((a, b) => b[1].length - a[1].length)) row("  " + s, l);
  const post = hands.filter((x) => x.s);
  console.log(`met in the 100 before: same hand ${again(hands, (x) => x.sig)}, same flop (ranks, number of suits) ${again(post, (x) => flop(x.b))}, same idea (drill, kind of hand, answer) ${again(hands, idea)}; different ideas in 100: ${(runs(hands).reduce((a, r) => a + new Set(r.slice(0, 100).map(idea)).size, 0) / runs(hands).length).toFixed(0)}`);
  const top = [...Map.groupBy(hands, idea)].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  console.log("commonest ideas: " + top.map(([k, l]) => `${k} ${pc(l.length, hands.length).trim()}`).join("; "));
  const back = hands.filter((x) => x.via.startsWith("back"));
  if (back.length) for (const [s, l] of [...Map.groupBy(back, (x) => `${x.d}`)].filter(([, l]) => l.length > 4)) console.log(`missed ${s}: came back ${l.length}, with the other answer ${pc(n(l, (x) => x.via === "back other"), l.length)}`);
}
// How fast the mix turns to a leak: how many of the hands are in the leak's place, for the player who has it and for the same player without it (good).
const PLACE = {
  "folds rivers": (x) => x.s === 3 && x.f && x.kind !== "strong made hands", "never bluffs": (x) => x.s > 0 && !x.f && ["hands that missed", "draws"].includes(x.kind),
  "calls blinds": (x) => x.d === "bb-defend", "chases turns": (x) => x.s === 2 && x.f && x.kind !== "strong made hands",
};
for (const [who, at] of Object.entries(PLACE)) {
  const row = (w) => [0, 100, 200].map((a) => { const l = all.filter((x) => x.who === w && x.how === "adapts" && !x.q && x.i >= a && x.i < a + 100); return pc(n(l, at), l.length); }).join("");
  if (all.some((x) => x.who === who)) console.log(`${who}: share of hands in its place, by hundreds ${row(who)}   without the leak ${row("good")}`);
}
