// The tutor's questions on whole hands, printed to be read: node trainer/test/tutor/ask-look.mjs [hands] [seed]
import { drills, load, model, stop, cards as C } from "./app.mjs";
const A = await load("tutor-ask.js");
const store = await load("store.js");
const { why } = await load("why.js");
const [n, seed] = [+process.argv[2] || 4, +process.argv[3] || 1];
let a = seed;
Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
globalThis.pokeyAllSpots = false;
const only = process.env.TOPIC;
if (only) store.put("meta", "plan", { kind: "plan", plan: { ...(await load("tutor-plan.js")).makePlan({ analysis: (await load("leaks.js")).analyse([]), sessions: [] }), topic: only, leak: "x", early: false } });
const counts = {};
for (let k = 0; k < n; k++) {
  const t0 = Date.now();
  const x = await A.firstHand({ nth: k }).catch((e) => console.log("none:", e.message));
  if (!x) continue;
  console.log(`\n#${k} ${x.why} (${Date.now() - t0} ms)`);
  const steps = [{ d: x.d, kind: "", trunk: true, ask: "" }];
  for (let s = steps[0], t = 0; s; ) {
    const { d } = s;
    const l = A.asked(d);
    const i = l[Math.floor(Math.random() * l.length)];
    await drills.rangeEquity(d);
    Object.assign(s, { i, g: model.grade(d, i), tip: why(d, i).plain?.tip || "" });
    console.log(` ${steps.length} [${s.kind || "start"}${s.trunk ? "" : ", aside"}] ${s.ask || d.title} | ${C.prettyAll(d.hero.cards)} on ${C.prettyAll(d.board || [])} | ${d.history.slice(-3).join(", ")} | ${d.acts.map((y, j) => `${model.actLabel(y, { pot: d.pot })} ${Math.round(100 * d.freq[j])}%`).join(", ")} (${t} ms)\n    ${model.actLabel(d.acts[i], { pot: d.pot })}: ${s.g.grade}. ${why(d, i).plain?.text}`);
    if (!A.sureStep(d, drills.isSure)) console.log("    FAIL not sure");
    const t1 = Date.now();
    s = await A.nextStep(steps);
    t = Date.now() - t1;
    if (s) steps.push(s);
  }
  counts[steps.length] = (counts[steps.length] || 0) + 1;
  console.log(` REMEMBER ${A.sentence(steps)?.text}\n DRILL ${JSON.stringify(await A.drillFor(A.sentence(steps).step))}`);
}
console.log("questions per hand", counts);
stop();
process.exit(0);
