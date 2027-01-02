// Every question before the flop that Practice may ask (trust.js), looked through as a whole: which hands are hard in which spot, how many of them the player has
// not had yet, and where the right play for a hand turns with the seat or with the size of the raise. No page, and it grades nothing by itself.
//
//   sheetOf(n, lines, ask)   -> [{line, key, seat, to, hero, hands: 169 x look or null, turns: 169 x turn or null}]: `lines` as in seats.js, `ask(line, k)` gives the decision for a hand, or null where no grade counts
//                               a turn: the nearest other spot in which the clear answer for this hand is the other way round, {seat, to, best: kinds that are right}
//   lately(sigs)             -> a Set of them, by when each came up last
//   turnSay(turn)            -> the same in words, with the reason
import { SEATS } from "./model.js";
import { CHECKED_RAISES, checkedThree, tsolverPre } from "./trust.js";
import { lookOf } from "./habits.js";

/** The names of hands dealt, oldest first, each where it came up last: a Set by itself would keep the first time, and a hand that came again would still count as long ago. */
export const lately = (list) => new Set([...new Set([...list].reverse())].reverse());

const sheets = new Map();
const breath = () => new Promise((r) => setTimeout(r, 0));
/** `about`: whatever else the answers hang on, so that they are looked up again when it changes. */
export function sheetOf(n, lines, ask, about = "") {
  const id = `${n}|${about}|${tsolverPre()}`;
  if (!sheets.has(id)) sheets.set(id, build(n, lines, ask).catch((e) => {
    sheets.delete(id); // charts that did not load: asked again next time
    throw e;
  }));
  return sheets.get(id);
}
async function build(n, lines, ask) {
  const out = [];
  for (const l of lines) for (const to of checkedThree(l.line, n) ? [2.5] : l.line.includes("R") ? tsolverPre() ? [2.5] : CHECKED_RAISES : [0]) {
    const three = checkedThree(l.line, n); // the opener against a 3-bet: only at the sizes that were measured
    const line = three || l.line.map((t) => (t === "R" ? "r" + to : t));
    const hands = [];
    let key = null;
    for (let k = 0; k < 169; k++) {
      const d = await ask(line, k);
      key ??= d?.key;
      hands.push(d ? lookOf(d) : null);
    }
    const up = l.line.indexOf("R");
    out.push({ line, key, to, hero: l.hero, three: !!three, seat: SEATS[n][((up < 0 ? l.hero : up) + 2) % n], order: up < 0 ? l.hero : up, hands });
    await breath(); // a slow phone goes on drawing
  }
  for (const s of out) s.turns = s.hands.map((_, k) => turnOf(out, s, k));
  return out;
}
const goesOn = (l) => l.best !== "fold";
/** Is the answer clear in both, and the other way round? */
const apart = (a, b) => a.clear && b?.clear && goesOn(a) !== goesOn(b) && (goesOn(a) ? b.marks[a.best] === false && a.marks.fold === false : a.marks[b.best] === false && b.marks.fold === false);
/** The other spots of the same kind where it turns, those first that differ in one thing only. */
function turnOf(sheet, at, k) {
  const me = at.hands[k];
  if (!me || at.three) return null;
  const l = sheet.filter((s) => s !== at && !s.three && !s.to === !at.to && (!s.to || s.hero === at.hero) && apart(me, s.hands[k])).map((s) => ({ s, far: (s.seat !== at.seat && s.to !== at.to ? 100 : 0) + Math.abs(s.order - at.order) + 2 * Math.abs(s.to - at.to) }));
  if (!l.length) return null;
  const { s } = l.sort((a, b) => a.far - b.far)[0];
  const x = s.hands[k];
  return { seat: s.seat, to: s.to, line: s.line, later: s.order - at.order, dearer: s.to - at.to, best: goesOn(x) ? [x.best, ...["call", "raise"].filter((y) => y !== x.best && x.marks[y] === true)] : ["fold"] };
}
/** One sentence on where the answer would be the other one. It says why only where every difference between the two spots points the same way. */
export function turnSay(t) {
  if (!t) return "";
  const on = t.best[0] !== "fold";
  const what = t.best.map((k) => ({ fold: "a fold", call: "a call", raise: t.to ? "a 3-bet" : "a raise" })[k]).join(" or ");
  if (!t.to) return on !== (t.later > 0) ? "" : `From ${t.seat} the same hand is ${what}: ${t.later > 0 ? "fewer" : "more"} players are left to act.`;
  // Weaker hands raise from a later seat, and a smaller raise costs less to call: both speak for going on.
  if ((t.later && (t.later > 0) !== on) || (t.dearer && (t.dearer < 0) !== on)) return "";
  const why = [t.later && (t.later > 0 ? "more weak hands raise from there" : "fewer weak hands raise from there"), t.dearer && (t.dearer > 0 ? "going on costs more" : "going on costs less")].filter(Boolean);
  return `Against ${t.later ? `a raise from ${t.seat}` : "a raise"}${t.dearer ? ` to ${t.to} bb` : ""} the same hand is ${what}: ${why.join(", and ")}.`;
}
