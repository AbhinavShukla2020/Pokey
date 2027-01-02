// What the app may say of a decision before the flop that TSolver's chart grades (web/js/tsolver.js, bot/eval/TSOLVER-STANDARD.md), each held against the file of the chart itself and not against the app's own reading of it.
import fs from "node:fs";
import { cards as C } from "./app.mjs";
import { tsolverPre } from "../../web/js/trust.js";

const chart = JSON.parse(fs.readFileSync(new URL("../../web/data/tsolver/6max-100bb-a0-nl500.json", import.meta.url), "utf8"));
const GRADED = new Set([...["", "f", "f f", "f f f"], ...["r2.5 f f", "f r2.5 f", "f f r2.5"], ...["r2.5 f f f f", "f r2.5 f f f", "f f r2.5 f f", "f f f r2.5 f"],
  ...["r2.5 f f r8.5 f f", "f r2.5 f r8.5 f f", "f f r2.5 r8.5 f f"], ...["r2.5 f f f f r11", "f r2.5 f f f r11", "f f r2.5 f f r11", "f f f r2.5 f r11"]]);
const DOES = { f: "fold", c: "call", r: "raise", a: "raise" };
/** {fold, call, raise, out}: the shares of this very hand, and the plays that have no verdict ("" for all of them); null where the chart does not grade. */
export function ofStandard(d) {
  if (!tsolverPre() || d.street || d.multi || !d.line) return null;
  const extra = d.seats.length - 6;
  const key = d.line.slice(Math.max(0, extra)).join(" ");
  if (extra < 0 || d.line.slice(0, extra).some((t) => t !== "f") || !GRADED.has(key)) return null;
  const k = C.classOf(...d.hero.cards);
  const s = chart.spots[key];
  const x = { fold: 0 };
  s.acts.forEach((t, j) => (x[DOES[t[0]]] = (x[DOES[t[0]]] || 0) + parseInt(s.mix[j].slice(2 * k, 2 * k + 2), 36) / 1000));
  const out = (chart.out[key] || "").split(" ").map((y) => y.split(":")).find((y) => y[0] === C.className(k));
  return { x, out: out ? out[1] ?? "fcr" : "" };
}
const kind = (a) => DOES[a.t] ?? "raise";
const right = (s, k) => s.x[k] >= 0.15 && !s.out.includes(k[0]);
const ING = { Folding: "fold", Calling: "call", Raising: "raise" };
/** "Calling is a mistake here." */
export const wrongBy = (s, word, a) => ING[word] === kind(a) && s.x[ING[word]] <= 0.03 && !s.out.includes(ING[word][0]);
/** The shares in words, all of them, the largest first. */
function shares(s, text) {
  const l = Object.entries(s.x).filter((y) => y[1] >= 0.005).sort((a, b) => b[1] - a[1]);
  const always = /^The chart always (\w+)s \S+ here\.$/.exec(text);
  if (always) return l[0][0] === always[1] && l[0][1] >= 0.995;
  const said = [...text.matchAll(/(fold|call|raise)s (?:it|\S+ here) (\d+)%/g)].map((m) => [m[1], +m[2] / 100]);
  return said.length === l.length && said.every(([k, x], i) => k === l[i][0] && Math.abs(x - s.x[k]) < 0.0101);
}
/** true or false for a sentence that only this chart brings with it, null for every other one. `i`: the play it was said of. */
export function saidByStandard(text, d, i) {
  const s = ofStandard(d);
  if (!s) return null;
  const k = kind(d.acts[i]);
  const named = text.includes(` ${C.className(C.classOf(...d.hero.cards))} `);
  if (/^The chart (?:always \w+s \S+ here|\w+s \S+ here \d+% of the time and .*)\.$/.test(text)) return named && shares(s, text);
  if (text === "Not sure.") return s.out.includes(k[0]) || (s.x[k] > 0.03 && s.x[k] < 0.15) || (s.x[k] ?? 0) <= 0.03;
  if (text.startsWith("Too seldom to call this right, and too often")) return !s.out.includes(k[0]) && s.x[k] > 0.03 && s.x[k] < 0.15;
  if (text.startsWith("Another good chart answers this hand differently")) return s.out.includes(k[0]);
  if (text.startsWith("By our own count this play is no worse")) return !s.out.includes(k[0]) && s.x[k] <= 0.03;
  if (text === "More than one play is right here, so either is fine.") return right(s, k) && Object.keys(s.x).some((y) => y !== k && right(s, y));
  if (/is only a small slip here: by our own count it costs about 0\.0\d bb\.$/.test(text)) return wrongBy(s, text.split(" ")[0], d.acts[i]);
  if (/^This hand is on the edge, and the chart plays it more than one way\.$|^The chart plays this hand in more than one way/.test(text)) return Object.values(s.x).every((y) => y <= 0.5);
  return null;
}
/** Nothing more is said where the play has no verdict or another one is right too: then there is no rule to take along either. */
export const noRule = (p, d) => !!ofStandard(d) && !p.tip && /^Not sure\. The chart |^More than one play is right here/.test(p.text);
