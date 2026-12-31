// What a player reads after a whole hand, next to the decisions it is about:
//   nice -n 15 node trainer/test/tutor/hands-look.mjs [how many] [seed]
// Hands are played on from stored flops as in Practice, by somebody who takes the solver's play in two decisions of three and else a wrong one. The same hands
// are told a second time with their flop left without a verdict, as an own hand on a flop this device has solved: nothing may be said about it then.
// Every sentence is held against the solutions (hand-claims.mjs).
import { cards as C, drills as D, load, model as M, stop } from "./app.mjs";
import { nested } from "../core/shim.mjs";
nested.cores = 2;
const L = await load("hand-line.js");
const { meetLow } = await load("low-stakes.js");
const { seeded } = await import("./reasons.mjs");
const { storyFaults } = await import("./hand-claims.mjs");
const [n = "20", seed = "1"] = process.argv.slice(2);
await D.flopsIn;
let wrong = 0;
let told = 0;
for (let k = 0; told < +n && k < 4 * n; k++) {
  seeded(+seed * 1000003 + k * 7919);
  const list = [];
  let s;
  try {
    const hand = await D.fullHand();
    s = hand.state;
    while (!s.over) {
      const { decision: d } = s;
      await D.rangeEquity(d);
      const bad = d.acts.map((_, i) => i).filter((i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)) && d.view.next(i) !== "fold");
      const i = bad.length && Math.random() < 0.33 ? bad[Math.floor(Math.random() * bad.length)] : M.mainOf(d);
      list.push({ d, i, g: M.grade(d, i) });
      const on = L.goesOn(d, i);
      if (!on) break;
      s = await hand.act(on.i);
    }
    hand.stop();
  } catch (e) { console.log(`#${k} ${e.message}`); continue; }
  if (list.length < 2) continue;
  told++;
  const own = list.map((e) => (e.d.street === 1 ? { ...e, g: null } : e));
  for (const [name, l] of [["practice", list], ["own", own]].slice(0, told % 2 ? 1 : 2)) {
    for (const e of l) await meetLow(e.d);
    const story = await L.storyOf(l, undefined, { low: true });
    const x = L.lessonOf(story, { won: s.net });
    console.log(`\n#${k} ${name} ${C.prettyAll(list[0].d.hero.cards)} on ${C.prettyAll(s.board || list.at(-1).d.board)} net ${s.net?.toFixed(1)}`);
    for (const e of l) console.log(`   ${M.STREETS[e.d.street]} pot ${e.d.pot.toFixed(1)} call ${e.d.toCall.toFixed(1)}: ${M.actLabel(e.d.acts[e.i], { pot: e.d.pot })} [${e.g?.grade || "no verdict"}${e.g?.loss ? " " + e.g.loss.toFixed(2) : ""}] solver ${M.actLabel(e.d.acts[M.mainOf(e.d)], { pot: e.d.pot })}`);
    console.log(` ${x.id.toUpperCase()} ${x.head}\n ${x.text}\n RULE ${x.rule}${x.low ? `\n LOW ${x.low.where}: ${x.low.text}` : ""}${x.cost ? `\n COST ${x.cost.worst.toFixed(2)} of ${x.cost.all.toFixed(2)}` : ""}  (${x.text.length})`);
    for (const f of await storyFaults(x, l, story, { won: s.net })) wrong++, console.log(` FALSE ${f}`);
  }
}
console.log(`\n${told} hands, ${wrong} false or unknown`);
stop?.();
process.exit(0);
