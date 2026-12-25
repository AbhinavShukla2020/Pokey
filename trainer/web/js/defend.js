// What the big blind's answers to an open are worth. The chart only says how often it does what; for the common opens each
// answer was also played out on its own (trainer/defend.mjs), so close hands can be told from mistakes.
//   attachWorth(d) -> d with d.worth = [bb over folding per action] where it is known
//   judged(d, i)   -> null | {fine, loss, slack}      worthWords(d, i) -> a sentence or two, or ""
import { bb } from "./util.js";
import { className, classOf } from "./cards.js";
import { asSix } from "./trust.js";

const kind = (a) => (a.t === "f" ? 0 : a.t === "c" ? 1 : 2);
let data;
const load = () => (data ??= fetch(new URL("../data/defend.json", import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => ((data = undefined), null)));
const FROM = { UTG: 0, HJ: 1, CO: 2, BTN: 3, SB: 4 };

export async function attachWorth(d) {
  if (d.street || d.worth || !Array.isArray(d.line) || d.hero?.cards?.length !== 2) return d;
  // At seven and eight seats the same hand, once the first ones have folded (trust.js).
  const line = asSix(d.line, d.seats?.length);
  if (line?.length !== 5) return d;
  if (d.seats.some((s) => Math.abs((s.start ?? d.stackSize ?? 100) - 100) > 0.5) || (d.stackSize ?? 100) !== 100) return d;
  const up = line.findIndex((t) => t !== "f");
  const seat = Object.keys(FROM).find((s) => FROM[s] === up);
  if (!seat || line.slice(up + 1).some((t) => t !== "f")) return d;
  const j = await load();
  const v = j?.spots[seat]?.[className(classOf(...d.hero.cards))];
  // Only for the size it was measured with, and only while the chart still answers as it did then.
  if (!v || Math.abs(parseFloat(String(line[up]).slice(1)) - (j.opens?.[seat] ?? j.open)) > 0.1) return d;
  const now = [0, 0, 0];
  d.acts.forEach((a, i) => (now[kind(a)] += d.freq[i]));
  if (now.some((x, i) => Math.abs(x - v[i]) > 0.03)) return d;
  d.worth = d.acts.map((a) => (a.allin && a.t === "r" ? null : [0, v[3], v[4]][kind(a)]));
  // The chart's own main answer clearly loses: no grade can rest on it.
  if (d.unsure === undefined && !judged(d, mainAct(d)).fine) d.unsure = "loses when played out";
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
  // The clearest rival: whichever beats this action by most beyond what can be told.
  let out = { fine: true, loss: 0, slack: 0.3 };
  w.forEach((x, k) => {
    if (x === null || kind(d.acts[k]) === kind(d.acts[i])) return;
    const s = slack(d.acts[k], d.acts[i]);
    if (x - w[i] - s > out.loss - out.slack) out = { fine: x - w[i] <= s, loss: Math.max(0, x - w[i]), slack: s };
  });
  return out;
}
const NAMES = ["folding", "calling", "a 3-bet"];
export function worthWords(d, i) {
  const j = judged(d, i);
  if (!j) return "";
  const v = [0, null, null];
  d.acts.forEach((a, k) => d.worth[k] !== null && (v[kind(a)] = d.worth[k]));
  const say = (x) => (Math.abs(x) < 0.05 ? "about the same as folding" : `about ${bb(Math.abs(Math.round(x * 10) / 10))} bb ${x > 0 ? "more" : "less"} than folding`);
  const parts = [1, 2].filter((k) => v[k] !== null).map((k) => `${NAMES[k]} is worth ${say(v[k])}`);
  const mine = NAMES[kind(d.acts[i])];
  const others = [0, 1, 2].filter((k) => v[k] !== null && k !== kind(d.acts[i]) && Math.abs(v[k] - v[kind(d.acts[i])]) <= (k === 2 || kind(d.acts[i]) === 2 ? 0.5 : 0.3));
  return `We also played this hand out by itself: ${parts.join(", ")}. ${!j.fine ? `So ${mine} gives up too much here.` : others.length ? `${others.length > 1 ? "All three are" : `That is too close to tell ${mine} from ${NAMES[others[0]]}, so both are`} fine.` : `So ${mine} is clearly right.`}`;
}
