// What the big blind's answers to an open are worth. The chart only says how often it does what; for the common opens each
// answer was also played out on its own (trainer/defend.mjs, for raises to 2.5 bb; for 2 and 3 bb the lists of bb-exact.js have such values), so close hands can be told from mistakes. Where a call was measured against a
// fold more exactly (bb-exact.js), that decides between the two: these values speak only for 3-bets there, and for hands without a record.
//   attachWorth(d) -> d with d.worth = [bb over folding per action] where it is known
//   judged(d, i)   -> null | {fine, loss, slack}      worthWords(d, i) -> a sentence or two, or ""
import { className, classOf } from "./cards.js";
import { asSix, severalIn, tsolverPre } from "./trust.js";
import { unplayed } from "./close-opens.js";
import { aloneOf } from "./model.js";
import { againstSmallBlind, needsPlay, isCounted, loadBB, noPlay, recordOf, roughWorth, sizeless, solvedOf, threeBetOf, upWords } from "./bb-exact.js";
import { standing } from "./tsolver.js";
import { ask } from "./files.js";

const kind = (a) => (a.t === "f" ? 0 : a.t === "c" ? 1 : 2);
const SIDE = ["fold", "call", "raise"];
let data;
const load = () => (data ??= ask(new URL("../data/defend.json", import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => ((data = undefined), null)));
const FROM = { UTG: 0, HJ: 1, CO: 2, BTN: 3 }; // not the small blind: its range is partly chance, and no value against it means anything

export async function attachWorth(d) {
  if (d.street || d.worth || tsolverPre() || !Array.isArray(d.line) || d.hero?.cards?.length !== 2) return d;
  // At seven and eight seats the same hand, once the first ones have folded (trust.js).
  const line = asSix(d.line, d.seats?.length);
  if (line?.length !== 5) return d;
  if (d.seats.some((s) => Math.abs((s.start ?? d.stackSize ?? 100) - 100) > 0.5) || (d.stackSize ?? 100) !== 100) return d;
  const up = line.findIndex((t) => t !== "f");
  const seat = Object.keys(FROM).find((s) => FROM[s] === up);
  if (!seat || line.slice(up + 1).some((t) => t !== "f")) return d;
  await loadBB();
  const x = roughWorth(d); // 2 and 3 bb have such values in their own lists
  if (x) d.worth = d.acts.map((a) => (a.allin && a.t === "r" ? null : [0, ...x][kind(a)]));
  if (x) return dear(d);
  const j = await load();
  const v = j?.spots[seat]?.[className(classOf(...d.hero.cards))];
  // Only for the size it was measured with, and only while the chart still answers as it did then.
  if (!v || Math.abs(parseFloat(String(line[up]).slice(1)) - (j.opens?.[seat] ?? j.open)) > 0.1) return d;
  const now = [0, 0, 0];
  const own = d.view?.chart?.[classOf(...d.hero.cards)] || d.freq; // the chart's own row, where the recommended play stands in its place
  d.acts.forEach((a, i) => (now[kind(a)] += own[i] ?? 0));
  if (now.some((x, i) => Math.abs(x - v[i]) > 0.03)) return d;
  d.worth = d.acts.map((a) => (a.allin && a.t === "r" ? null : [0, v[3], v[4]][kind(a)]));
  return dear(d);
}
/** The chart's own main answer clearly loses: no grade can rest on it. */
function dear(d) {
  if (d.unsure === undefined && !judged(d, mainAct(d)).fine) d.unsure = "loses when played out";
  return d;
}
/** The big blind where no grade can rest on the chart: sets d.unsure. Against the small blind's own raise: the chart is a rough guide there. */
export function doubtSmallBlind(d) {
  if (tsolverPre() && standing(d)?.at.graded) return d; // the chart it is graded by has no doubts of this kind
  if (!d.street && d.unsure === undefined && severalIn(d.line, d.seats?.length)) d.unsure = "several in";
  if (!d.street && d.unsure === undefined && aloneOf(d)) d.unsure = "alone";
  if (!d.street && d.unsure === undefined && againstSmallBlind(d.line, d.seats?.length, d.stackSize ?? Math.max(...d.seats.map((s) => s.stack + (s.bet || 0))))) d.unsure = "odd raiser";
  if (!d.street && d.unsure === undefined && sizeless(d.line, d.seats?.length, d.stackSize ?? Math.max(...d.seats.map((s) => s.stack + (s.bet || 0))))) d.unsure = "other size";
  // The chart's own play is a 3-bet that our count speaks against, and nobody measured what else is best (CONTRACT.md).
  if (!d.street && d.unsure === undefined && noPlay(d, d.freq.indexOf(Math.max(...d.freq)))) d.unsure = "3-bet in doubt";
  return d;
}
const mainAct = (d) => {
  const by = [0, 0, 0];
  d.acts.forEach((a, i) => d.worth[i] !== null && (by[kind(a)] += d.freq[i]));
  const k = by.indexOf(Math.max(...by));
  return d.acts.findIndex((a, i) => d.worth[i] !== null && kind(a) === k);
};

/** Fold and call are known to about 0.3 bb for a single hand, a 3-bet to about 0.5. */
const slack = (a, b) => (kind(a) === 2 || kind(b) === 2 ? 0.5 : 0.3);
export function judged(d, i) {
  const w = d.worth;
  if (!w || w[i] === null || w[i] === undefined) return null;
  const o = recordOf(d);
  const me = kind(d.acts[i]);
  const up = threeBetOf(d, i);
  if (up) return { fine: !up.wrong, loss: up.wrong ? up.trail : 0, slack: up.error };
  if (isCounted(d, i)) return { fine: true, loss: 0, slack: 0.5 }; // the chart makes it: no rough count calls it wrong
  // Fold against call, measured: the recommended one is right, and the other one wrong only where the two are clearly apart.
  if (o && o.side !== "raise" && me < 2) return o.side === SIDE[me] || o.how !== "clear" ? { fine: true, loss: 0, slack: o.error } : { fine: false, loss: Math.abs(o.value), slack: o.error };
  // The clearest rival: whichever beats this action by most beyond what can be told.
  let out = { fine: true, loss: 0, slack: 0.3 };
  w.forEach((x, k) => {
    if (x === null || kind(d.acts[k]) === me) return;
    if (o && me < 2 && kind(d.acts[k]) < 2) { // a hand the chart 3-bets
      if (o.mark === SIDE[1 - me] && out.fine) out = { fine: false, loss: Math.abs(o.value), slack: o.error };
      return;
    }
    if (me === 1 && kind(d.acts[k]) === 2 && solvedOf(d)?.ahead === false) return; // no call is wrong for a 3-bet that is not ahead of it in solved pots
    const s = slack(d.acts[k], d.acts[i]);
    if (x - w[i] - s > out.loss - out.slack) out = { fine: x - w[i] <= s, loss: Math.max(0, x - w[i]), slack: s };
  });
  return out;
}
const two = (x) => `${Math.abs(x).toFixed(2)} bb`;
/** To the nearest tenth, which is as well as it is known. With two places all the same: amounts of a tenth are written as whole dollars (setup.js). */
const rough = (x) => two(Math.round(x * 10) / 10);
const NAMES = ["folding", "calling", "a 3-bet"];
export function worthWords(d, i) {
  const j = judged(d, i);
  if (!j) return "";
  const o = recordOf(d);
  const j3 = d.acts.findIndex((_, k) => threeBetOf(d, k));
  const up = j3 < 0 ? null : threeBetOf(d, j3);
  if (o) return exactWords(d, i, o, up ?? solvedOf(d));
  if (up && i === j3) return upWords(up);
  const v = [0, null, null];
  d.acts.forEach((a, k) => d.worth[k] !== null && (v[kind(a)] = d.worth[k]));
  const say = (x) => (Math.abs(x) < 0.05 ? "about the same as folding" : `about ${rough(x)} ${x > 0 ? "more" : "less"} than folding`);
  if (up) v[2] = null; // it was counted by itself
  const parts = [1, 2].filter((k) => v[k] !== null).map((k) => `${NAMES[k]} is worth ${say(v[k])}`);
  const mine = NAMES[kind(d.acts[i])];
  const others = [0, 1, 2].filter((k) => v[k] !== null && k !== kind(d.acts[i]) && Math.abs(v[k] - v[kind(d.acts[i])]) <= (k === 2 || kind(d.acts[i]) === 2 ? 0.5 : 0.3));
  // That a rough count cannot tell a play from the right one does not make it fine where our own chart never makes it.
  const never = [kind(d.acts[i]), ...others].some((k) => { const at = d.acts.findIndex((a, x) => kind(a) === k && d.worth[x] !== null); return at >= 0 && unplayed(d, at); });
  return `We also played this hand out by itself: ${parts.join(", ")}. ${!j.fine ? `So ${mine} gives up too much here.` : others.length ? `${never ? `That is too close to tell ${mine} from ${others.map((k) => NAMES[k]).join(" or ")} by this count alone.` : `${others.length > 1 ? "All three are" : `That is too close to tell ${mine} from ${NAMES[others[0]]}, so both are`} fine.`}` : `So ${mine} is clearly ${up ? "the better of the two" : "right"}.`}${up ? ` ${upWords(up)}` : ""}`;
}
/** The same where the call was measured against the fold: that value with its error, what it takes for granted, and the 3-bet as roughly as it is known. */
function exactWords(d, i, o, seldom) {
  const up = d.acts.findIndex((a, k) => kind(a) === 2 && d.worth[k] !== null);
  const near = Math.abs(o.value) < 0.005;
  const out = [`Worked out on 24 flops, calling is worth ${near ? "as much as" : `about ${two(o.value)} ${o.value > 0 ? "more" : "less"} than`} folding, give or take ${two(o.error)}. That takes good play after the flop for granted.`];
  if (needsPlay(o)) out.push(`With the weaker play of our charts after the flop the call would ${o.own > 0.005 ? `earn only about ${two(o.own)}` : o.own < -0.005 ? `lose about ${two(o.own)}` : "earn nothing"}.`);
  if (seldom) out.push(upWords(seldom, true));
  else if (up >= 0) out.push(`3-bets were not checked like that. By a rougher count a 3-bet is worth ${Math.abs(d.worth[up]) < 0.05 ? "about the same as folding" : `about ${rough(d.worth[up])} ${d.worth[up] > 0 ? "more" : "less"} than folding`}${o.side !== "raise" && kind(d.acts[i]) === 2 ? `, which can be off by half a big blind${judged(d, i).fine ? ", so it is not called wrong" : ""}` : ""}.`);
  return out.join(" ");
}
