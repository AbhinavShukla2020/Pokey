// The reasons and the idea "to reuse" that the app writes without Claude (why.js), over many dealt decisions.
//   node trainer/test/tutor/reasons.mjs [N per drill] [seed]     prints them to be read, marked where a check fails
//   FLOPS=<folder> adds solved flops; turns and rivers are solved on the spot, so a big run takes minutes.
import { pathToFileURL } from "node:url";
import { cards as C, drills, load, model, stop } from "./app.mjs";
import { reasonFaults } from "./reason-faults.mjs";

const { why, hint, quiz } = await load("why.js");

/** Dealing goes through Math.random: seeded, the same hands come back before and after a change. */
export function seeded(seed) {
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export async function* deal(per, seed = 1, ids = drills.DRILLS.map((d) => d.id)) {
  for (const id of ids) for (let i = 0; i < per; i++) {
    seeded(seed * 1000003 + i * 7919 + [...id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7));
    let d;
    try { d = await drills.drill(id).make({}); } catch (e) { console.error(id, e.message); continue; }
    await drills.rangeEquity(d);
    yield { id, d };
  }
}
export const say = (d) => {
  const l = (a) => model.actLabel(a, { pot: d.street ? d.pot : undefined });
  const made = d.board.length ? C.read(d.proxy || d.hero.cards, d.board).label : "";
  return `${d.title} | ${C.prettyAll(d.hero.cards)}${d.board.length ? ` on ${C.prettyAll(d.board)} (${made})` : ""} | pot ${d.pot.toFixed(1)}, to call ${d.toCall.toFixed(1)}\n   ${d.history.filter((x) => !/ folds$/.test(x)).join("; ")}\n   ${d.acts.map((a, i) => `${l(a)} ${Math.round(d.freq[i] * 100)}%${d.ev ? ` (${d.ev[i].toFixed(2)})` : ""}`).join(", ")}${d.proxy ? " PROXY " + C.prettyAll(d.proxy) : ""}`;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [per = "8", seed = "1", ids] = process.argv.slice(2);
  let n = 0;
  let bad = 0;
  for await (const { id, d } of deal(+per, +seed, ids?.split(","))) {
    const top = d.freq.indexOf(Math.max(...d.freq));
    const w = why(d, top);
    console.log(`\n#${++n} ${id} | ${say(d)}`);
    w.lines.forEach((t, i) => console.log(`   ${i === w.lead ? "*" : "-"} ${t}`));
    const l = reasonFaults(d, w);
    bad += l.length > 0;
    l.forEach((t) => console.log(`   FAULT ${t}`));
    console.log(`   REUSE ${w.tip}\n   HINT ${hint(d)}`);
    const q = quiz(d);
    if (q) console.log(`   QUIZ ${q.q} [${q.options.join(" | ")}] -> ${q.options[q.right]}. ${q.after}`);
  }
  console.log(`\n${n} decisions, ${bad} with a fault`);
  await stop();
  process.exit(bad ? 1 : 0);
}
