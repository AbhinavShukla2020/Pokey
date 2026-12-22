// How often does the player read the same rule again? Runs of thirty spots, dealt the way mixed practice deals them, each
// explained once, in the same browser session. The spots are kept in a file, so that an older version can be asked about the
// same ones (WEB=<its js folder>).
//   node trainer/test/tutor/repeat.mjs <file.json> [runs]
import fs from "node:fs";
import { drills, load, stop } from "./app.mjs";

const { why } = await load("why.js");
const { mainOf } = await load("because.js");
const [file, runs = "4"] = process.argv.slice(2);
if (!fs.existsSync(file)) {
  const pr = drills.profile([], { leaks: [] });
  const all = [];
  for (let r = 0; r < +runs; r++) {
    const recent = [];
    const run = [];
    while (run.length < 30) {
      const x = drills.choose(pr, recent, drills.DRILLS.filter((q) => q.quick || !q.street));
      recent.push(x.id);
      const d = await x.make({ ...drills.tuned(pr, x), wide: false }).catch(() => null);
      if (d?.hero?.cards && d.acts && d.key) run.push({ k: d.key, c: d.hero.cards });
    }
    all.push(run);
  }
  fs.writeFileSync(file, JSON.stringify(all));
}
/** The rule without this hand's numbers, and without the sentence about the line on the chart, which is about the hand. */
const rule = (t) => t.split(/(?<=\.) (?=[A-Z])/).filter((s) => !/^(From|First in from) \S+|on the edge and can go|goes on with \d+%|^The others mostly/.test(s)).join(" ").replace(/\d[\d.]*/g, "#");
const told = await load("told.js").catch(() => null);
for (const run of JSON.parse(fs.readFileSync(file, "utf8"))) {
  told?.forget();
  const list = [];
  for (const a of run) {
    const d = await drills.replay(a).catch(() => null);
    if (!d) continue;
    await drills.rangeEquity(d);
    list.push({ st: d.street, r: rule(why(d, mainOf(d)).tip) });
  }
  const said = list.filter((x) => x.r).map((x) => x.r);
  const again = (l) => l.length - new Set(l).size;
  const close = said.filter((x, i) => said.slice(Math.max(0, i - 5), i).includes(x)).length;
  const most = [...new Set(said)].map((x) => [said.filter((y) => y === x).length, x]).sort((a, b) => b[0] - a[0]);
  console.log(`${list.length} spots (${list.filter((x) => !x.st).length} before the flop), ${said.length} with a general rule: ${new Set(said).size} different, ${again(said)} read again, ${close} of them within five rules. Most often ${most.slice(0, 3).map(([n, x]) => `${n}x "${x.slice(0, 70)}"`).join(", ")}`);
}
await stop();
