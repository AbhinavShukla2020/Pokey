// What stands open under a right answer, read as one screen: no sentence that leans on one that is hidden, and nothing said twice by the reason, the rule and the note on low stakes.
//   nice -n 15 node trainer/test/tutor/screen-words.mjs [how many] [seed]   DRILLS=3bet-pots deals only those; LIST=1 prints each. Exits 1 where a sentence leans on nothing.
globalThis.pokeyAllSpots = false;
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const { opened } = await load("study-fold.js");
const { SURE } = await load("trust.js");
const { lowStakes, meetLow } = await load("low-stakes.js");
const { seeded } = await import("./reasons.mjs");
const [n = "200", seed = "1"] = process.argv.slice(2);
await D.flopsIn;
const ids = process.env.DRILLS?.split(",");
const all = D.DRILLS.filter((d) => (ids ? ids.includes(d.id) : SURE.has(d.id)));
const LEANS = /^(?:But|And|Then|That|This (?!hand|is the river)|It (?!is |takes )|They|Against that|Neither|Together|When it (?:is called|misses))\b|\b(?:most|few|none|half|more|any) of them\b|\b(?:even )?those beat\b/;
const split = (t) => String(t || "").split(/(?<=[.!?]) (?=[A-Z0-9])/).filter(Boolean);
const SMALL = new Set("a an the and or but so to of in on it is are you your that this with for not do does they them their there here one more most if when who how what which be will can have has as at by than then no every only just still even hand hands".split(" "));
const words = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !SMALL.has(w)).map((w) => w.replace(/(?:ing|es|s|ed)$/, "")));
const alike = (a, b) => { const [x, y] = [words(a), words(b)]; if (Math.min(x.size, y.size) < 4) return 0; return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size); };
let [read, leaning, twice] = [0, 0, 0];
for (let k = 0; k < +n; k++) {
  seeded(+seed * 1000003 + k * 7919);
  let d;
  try { d = await all[k % all.length].make({ wide: false }); } catch { continue; }
  await D.rangeEquity(d);
  await meetLow(d);
  const i = M.mainOf(d);
  const g = M.grade(d, i);
  const p = M.counts(g) && g.score === 100 && why(d, i).plain;
  if (!p) continue;
  read++;
  const [lead, later] = opened(p, false);
  const low = lowStakes(d, i)?.text || "";
  const said = [["reason", split(lead)], ["rule", split(p.tip)], ["low", split(low)]];
  const out = [];
  for (const [part, l] of said) if (l[0] && LEANS.test(l[0])) leaning++, out.push(`LEANS (${part}): ${l[0]}`);
  const flat = said.flatMap(([part, l]) => l.map((s) => [part, s]));
  flat.forEach(([p1, a], x) => flat.slice(x + 1).forEach(([p2, b]) => alike(a, b) >= 0.6 && (twice++, out.push(`TWICE (${p1}, ${p2}): ${a} | ${b}`))));
  if (out.length || process.env.LIST) console.log(`\n#${k} ${d.title}: ${C.prettyAll(d.hero.cards)}${d.street ? " on " + C.prettyAll(d.board) : ""} (${p.code})\n  OPEN  ${lead}\n  RULE  ${p.tip}\n  LOW   ${low}\n  LATER ${later}${out.map((t) => `\n  >> ${t}`).join("")}`);
}
console.log(`\n${read} right answers read, ${leaning} sentences lean on something hidden, ${twice} pairs say much the same`);
await stop();
process.exit(leaning ? 1 : 0);
