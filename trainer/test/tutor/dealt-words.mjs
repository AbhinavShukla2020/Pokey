// Hands as Practice deals them, and every sentence of theirs held against the stored solution (claims.mjs, plain-claims.mjs). Used by late-words and flop-words.
import { rng } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
export const { TIPS, judge, seldom, settledPrice, show, truth, verdicts } = await import("./claims.mjs");
export const { cards: C, drills, load, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const { meetLow } = await load("low-stakes.js");
const { strength } = await load("dealer.js");

/** [{id, d, t}]: up to `n` hands of each drill, no two alike. */
export async function dealt(ids, n, seed) {
  Math.random = rng(seed);
  await drills.flopsIn;
  const all = [];
  for (const id of ids) {
    const [avoid, flops] = [new Set(), []];
    let late = 0;
    for (let k = 0; k < n; k++) {
      const d = await drills.drill(id).make({ level: 2, avoid, flops });
      if (d.street > 1 && !d.ready) { if (drills.drill(id).street > 1 || ++late > 2) break; continue; } // the ones solved ahead are used up; a flop drill that goes on to a later street solves it here, which takes too long
      avoid.add(d.sig), flops.push(C.names(d.board.slice(0, 3)));
      await drills.rangeEquity(d);
      await meetLow(d);
      const t = await truth(d);
      if (t) all.push({ id, d, t });
    }
  }
  return all;
}
/** The same hands, but not chosen by what habits get wrong (choose-flop.js): those come as often as the solver has them, which is what the counts of how often something is said were taken on. */
export async function asTheyCome(ids, n, seed) {
  const was = globalThis.pokeyFlopChoice;
  globalThis.pokeyFlopChoice = "off";
  try { return await dealt(ids, n, seed); } finally { globalThis.pokeyFlopChoice = was; }
}
/** The words after every answer: [{id, d, t, i, w}] */
export const texts = (all) => all.flatMap((x) => x.d.acts.map((_, i) => ({ ...x, i, w: why(x.d, i, {}) })));
/** {n, bad}: how many sentences there are, and the false or unknown ones. */
export async function faults(all) {
  const bad = [];
  let n = 0;
  for (const { d, t } of all) for (const x of (await verdicts(d, t)).r) n++, x.ok === false && bad.push(`${x.kind}: ${x.text}\n${show(d)}`);
  const by = {};
  for (const x of all) by[x.id] = (by[x.id] || 0) + 1;
  console.log(Object.entries(by).map((x) => x.join(" ")).join(", "));
  console.log(`${all.length} hands, ${n} sentences, ${bad.length} false or unknown`);
  return { n, bad: [...new Set(bad)] };
}
/** Can the other player be dealt anything that beats the hand now? */
export const beatable = (d) => { const gone = [...d.hero.cards, ...d.board]; return C.COMBOS.some((h) => !h.some((c) => gone.includes(c)) && strength([...h, ...d.board]) > strength(gone)); };
