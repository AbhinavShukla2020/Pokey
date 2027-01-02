// The same for what the app deals today, by its own grades: 300 questions of a drill.
//   nice -n 15 node bot/eval/choosing/today.mjs open|bb-defend 2|hard [on]     "on": with the switch of TSolver's charts (trust.js)
const at = (f) => import(new URL(`../../../trainer/${f}`, import.meta.url));
const [id, level, on] = process.argv.slice(2);
if (on === "on") globalThis.pokeyTsolver = "on";
const { install, stopWorkers } = await at("test/core/shim.mjs");
install();
globalThis.pokeyAllSpots = false;
const D = await at("web/js/drills.js");
const { lookOf } = await at("web/js/habits.js");
const { lately } = await at("web/js/pre-sheet.js");
let seed = 7;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const l = [], seen = [], had = new Map();
let end = "";
for (let i = 0; i < 300; i++) {
  const d = await D.drill(id).make({ stored: true, wide: false, level: level === "hard" ? 2 : +level, hard: level === "hard", avoid: lately(seen.slice(level === "hard" ? 0 : -60)) }).catch((e) => ((end = e.message), null));
  if (!d) break;
  seen.push(d.sig);
  had.set(d.sig, (had.get(d.sig) || 0) + 1);
  l.push({ ...lookOf(d), at: d.key });
}
if (!l.length) console.log("nothing:", end), process.exit(1);
const of = (f) => { const m = l.map(f).filter((x) => typeof x === "boolean"); return `${Math.round((100 * m.filter(Boolean).length) / m.length)}%`; };
console.log(`${id}, ${level}${on ? ", TSolver" : ""}: ${l.length} questions${end && ` (then: ${end})`}, ${had.size} different, one at most ${Math.max(...had.values())} times\n  right: ${[0, 1, 2].map((i) => `${l[0].say[i].id} ${of((x) => x.marks[x.say[i].kind])}`).join(", ")}, ${["fold", "call", "raise"].map((k) => `always ${k} ${of((x) => x.marks[k])}`).join(", ")}; no simple player wrong ${of((x) => x.trivial)}; no grade ${l.filter((x) => !x.clear).length}; only a small slip ${of((x) => !!x.slip)}`);
console.log(" ", Object.entries(l.reduce((m, x) => ((m[x.at] = (m[x.at] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · "));
await stopWorkers();
process.exit(0);
