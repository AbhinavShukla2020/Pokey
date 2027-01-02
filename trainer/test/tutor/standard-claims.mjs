// What the app may say of a decision before the flop that TSolver's chart grades (web/js/tsolver.js, bot/eval/TSOLVER-STANDARD.md), each held against the file of the chart itself and not against the app's own reading of it.
import fs from "node:fs";
import { cards as C, model } from "./app.mjs";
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
  s.acts.forEach((t, j) => (x[DOES[t[0]]] = (x[DOES[t[0]]] || 0) + s.mix[j][k] / 1000));
  const out = (chart.out[key] || "").split(" ").map((y) => y.split(":")).find((y) => y[0] === C.className(k));
  const jam = s.acts.reduce((n, t, j) => n + (t === "a" ? s.mix[j][k] / 1000 : 0), 0);
  return { x, jam, out: out ? out[1] ?? "fcr" : "" };
}
const kind = (a) => DOES[a.t] ?? "raise";
const right = (s, k, a) => s.x[k] >= 0.15 && !(a?.allin && s.jam < 0.15) && !s.out.includes(k[0]);
const ING = { Folding: "fold", Calling: "call", Raising: "raise" };
/** "Calling is a mistake here." */
export const wrongBy = (s, word, a) => ING[word] === kind(a) && s.x[ING[word]] <= 0.03 && !s.out.includes(ING[word][0]);
/** The shares in words, all of them, the largest first. */
function shares(s, text) {
  const l = Object.entries(s.x).filter((y) => y[1] >= 0.005).sort((a, b) => b[1] - a[1]);
  const always = /^The chart always (\w+)s \S+ here\.$/.exec(text);
  if (always) return l[0][0] === always[1] && l[0][1] >= 0.995;
  const words = [...text.matchAll(/(nearly always|mostly|often|now and then|hardly ever) (fold|call|raise)s /g)];
  if (words.length) return words.length === l.length && words.every((m, i) => m[2] === l[i][0] && ((x) => ({ "nearly always": x >= 0.845, mostly: x >= 0.495 && x < 0.855, often: x >= 0.145 && x < 0.505, "now and then": x >= 0.025 && x < 0.155, "hardly ever": x < 0.035 })[m[1]])(l[i][1]));
  const said = [...text.matchAll(/(fold|call|raise)s (?:it|\S+ here) (\d+)%/g)].map((m) => [m[1], +m[2] / 100]);
  return said.length === l.length && said.every(([k, x], i) => k === l[i][0] && Math.abs(x - s.x[k]) < 0.0101);
}
/** Does this chart have the spot, graded or not? Then the page speaks of the chart. */
export const inStandard = (d) => { const e = (d.seats?.length || 0) - 6; return !!tsolverPre() && !d.street && !d.multi && !!d.line && e >= 0 && d.line.slice(0, e).every((t) => t === "f") && !!chart.spots[d.line.slice(e).join(" ")]; };
/** Where this chart has the spot and does not grade it, or has it not for the size: what is said of that, held against the file. null for every other sentence. */
function unsaid(text0, d) {
  if (!tsolverPre() || d.street || d.multi || !d.line) return null;
  const text = text0.replace(/^Take this answer as uncertain\. /, "");
  const extra = d.seats.length - 6;
  const spot = extra >= 0 && d.line.slice(0, extra).every((t) => t === "f") ? chart.spots[d.line.slice(extra).join(" ")] : null;
  const nobody = () => d.acts.every((_, i) => !model.counts(model.grade(d, i)));
  if (/^The chart we grade by has no call for this seat\.(?: So it does not say .* cannot call\. So nothing is graded here\.)?$|^So it does not say that calling is wrong, and some of its 3-bets may only be there because it cannot call\.$/.test(text)) return !!spot && !spot.acts.includes("c") && d.toCall > 0 && nobody();
  if (/^We do not grade this spot before the flop\.(?: Take the chart as a guide\.)?$|^Take the chart as a guide\.$/.test(text)) return !!spot && nobody();
  const does = /^The chart (?:mostly|most often) (fold|call|raise)s (\S+) here\.$/.exec(text);
  if (does && spot) {
    const k = C.classOf(...d.hero.cards);
    const x = {};
    spot.acts.forEach((t, j) => (x[DOES[t[0]]] = (x[DOES[t[0]]] || 0) + spot.mix[j][k]));
    return does[2] === C.className(k) && x[does[1]] >= Math.max(...Object.values(x)) - 10 && nobody();
  }
  if (/^With stacks other than 100 big blinds each, our charts are only a rough guide\.(?: The chart we grade by has no answer for them\. So nothing is graded here\.)?$|^The chart we grade by has no answer for them\.$/.test(text)) return d.seats.some((s) => Math.abs(s.stack + s.bet - 100) > 0.5) && !!spot && GRADED.has(d.line.slice(extra).join(" ")) && nobody();
  if (/^Against a raise to another size than 2\.5 big blinds, our charts are only a rough guide\.(?: The chart we grade by has no answer for it\. So nothing is graded here\.)?$|^The chart we grade by has no answer for it\.$/.test(text)) return !spot && d.line.filter((t) => /^[ra]/.test(t)).length === 1 && !d.line.includes("r2.5") && nobody();
  return null;
}
/** true or false for a sentence that only this chart brings with it, null for every other one. `i`: the play it was said of. */
export function saidByStandard(text, d, i) {
  const s = ofStandard(d);
  if (!s) return unsaid(text, d);
  const k = d.acts[i] ? kind(d.acts[i]) : "";
  // Under "The numbers": each of the three sentences held by itself, the last for any play it is true of, since that text comes without the play.
  const all = /^Take this answer as uncertain\. (The chart .*?\.) ((?:Too seldom|It goes all-in too seldom|It raises to a smaller size|Another good|By our own|For this play) .*)$/.exec(text);
  if (all) return saidByStandard(all[1], d, i) === true && (d.acts.some((_, j) => saidByStandard(all[2], d, j) === true) || /^For this play/.test(all[2]));
  if (text === "The chart always folds this hand here.") return s.x.fold > 0.999;
  const named = text.includes(` ${C.className(C.classOf(...d.hero.cards))} `);
  if (/^The chart (?:always \w+s \S+ here|\w+s \S+ here \d+% of the time and .*|(?:nearly always|mostly|often|now and then|hardly ever) \w+s \S+ here and .*)\.$/.test(text)) return named && shares(s, text);
  const jammed = d.acts[i]?.allin && k === "raise" && !s.out.includes("r") && s.x.raise >= 0.15;
  if (text === "It raises to a smaller size and does not say what an all-in gives up, so going all-in is neither right nor wrong.") return !!jammed && s.jam < 0.03;
  if (text === "It goes all-in too seldom to call that right, and too often to call it wrong.") return !!jammed && s.jam >= 0.03 && s.jam < 0.15;
  if (text === "Not sure.") return (!!jammed && s.jam < 0.15) || s.out.includes(k[0]) || (s.x[k] > 0.03 && s.x[k] < 0.15) || (s.x[k] ?? 0) <= 0.03;
  if (text.startsWith("Too seldom to call this right, and too often")) return !s.out.includes(k[0]) && s.x[k] > 0.03 && s.x[k] < 0.15;
  if (text.startsWith("Another good chart answers this hand differently")) return s.out.includes(k[0]);
  if (text.startsWith("By our own count this play is no worse")) return !s.out.includes(k[0]) && s.x[k] <= 0.03;
  if (text === "More than one play is right here, so either is fine.") return right(s, k, d.acts[i]) && Object.keys(s.x).some((y) => y !== k && right(s, y));
  const sure = /^(Folding|Calling|Raising) is right here\.$/.exec(text);
  if (sure) return ING[sure[1]] === k && right(s, k, d.acts[i]);
  const rest = /^Whether (folding|calling|raising)(?: or (calling|raising))? is as good is not sure: another good chart answers this hand differently\.$/.exec(text);
  if (rest) { const l = Object.keys(s.x).filter((y) => y !== k && s.x[y] >= 0.15); return l.length > 0 && l.every((y) => s.out.includes(y[0])) && String(l.sort()) === String(rest.slice(1).filter(Boolean).map((y) => ING[y[0].toUpperCase() + y.slice(1)]).sort()); }
  if (/is only a small slip here: by our own count it costs about 0\.0\d bb each time\.$/.test(text)) return wrongBy(s, text.split(" ")[0], d.acts[i]);
  if (/^This hand is on the edge, and the chart plays it more than one way\.$|^The chart plays this hand in more than one way/.test(text)) return Object.values(s.x).every((y) => y <= 0.5);
  return null;
}
/** Nothing more is said where the play has no verdict or another one is right too: then there is no rule to take along either. */
export const noRule = (p, d) => !!ofStandard(d) && !p.tip && /^Not sure\. The chart |^More than one play is right here|^\w+ is right here\. The chart /.test(p.text);
