// The size of a bet on the answer screen in Practice: its verdict beside that of the play, and why this size, once the hands it meets are known.
//
//   sizeRows(e, o)     -> the two verdicts, or null where there was no question of size (then the screen has one verdict as ever)
//        o: {amount(a) -> words for a bet, value(bb) -> words for a cost}
//   sizeReason(e)      -> why the right size is right, as an element that fills itself, or null. A wrong size has its reason in the usual place (plain.js)
//   sizesOffer(e)      -> said once to who answers without sizes: they can be trained too. It changes nothing about how they answer
import { h, fill } from "./util.js";
import { icon } from "./app.js";
import { fair, isAggro } from "./model.js";
import { playOnly, sizeMark, sizesOf, tooWhat, usualSize, wrongSize } from "./size-mark.js";
import { sizeLine } from "./plain.js";
import { rangeEquity } from "./drills.js";
import { setSetting, settings } from "./settings.js";
import { textOf, unit } from "./setup.js";
import { why } from "./why.js";

const told = {}; // the answer under which it was said that a size cannot be judged: once a visit, for each street and for raises
const UNSURE = { flop: "Which size is best is not certain", river: "Which size is best is not graded", raise: "Which size is best is not graded", turn: "No clear mistake in the size" };

export function sizeRows(e, { amount, value }) {
  const { d, i, g } = e;
  if (!g.size) return null;
  const row = (tone, mark, head, text, more) => h("div.sz-row", h("span.sz-mark", { class: tone }, icon(mark)), h("p", h("b", head), " ", h("b", { class: tone }, text), more));
  const play = row("ok", "check", d.acts[i].t === "b" ? "Bet:" : "Raise:", "right");
  if (g.size.mark === "unsure") {
    const k = d.acts[i].t === "r" ? "raise" : ["", "flop", "turn", "river"][d.street];
    // On a flop another size than the usual one is no mistake that could be proven: what the solution does is said, and no verdict.
    const usual = d.street === 1 && k === "flop" ? usualSize(d, i) : null;
    if (usual !== null && usual !== i) return h("div.sz-rows.sz-line", play, h("p.soft.sz-quiet", `The solution mostly bets ${amount(d.acts[usual])}. Your size is not graded`));
    return h("div.sz-rows.sz-line", play, (told[k] ??= e) === e && h("p.soft.sz-quiet", UNSURE[k]));
  }
  // A fine size on a flop is about as good as any that is offered, which is less than the best one: with a half pot to choose the solver often takes that (bot/eval/SIZE-FLOP.md).
  if (!wrongSize(g)) return h("div.sz-rows.sz-fine", play, d.street === 1 ? row("ok", "check", "Size:", "fine", ". None here is clearly better") : row("ok", "check", "Size:", "right"));
  // Two sizes can be worth the same: the one the solver takes most is named as well, or the screen would mark another one as best.
  const better = sizesOf(d, i).filter((j) => j !== i && (j === g.size.best || (d.street > 1 && sizeMark(d, j).mark === "fine")));
  return h("div.sz-rows", play, row("bad", "cross", "Size:", `too ${tooWhat(d, i, g.size)}`, [g.size.never ? ". The solver never bets this size here" : g.size.loss >= 0.005 && `, costs ${value(g.size.loss)}`, h("span.sz-better", "Better: ", h("b", better.map((j) => amount(d.acts[j])).join(" or ")))]));
}

/** The nearest size that is wrong where the player's own is right, or null where every size is about as good. */
export function besideIt(d, i) {
  const wrong = sizesOf(d, i).filter((j) => j !== i && sizeMark(d, j).mark === "wrong");
  return wrong.length ? wrong.reduce((x, y) => (Math.abs(d.acts[y].to - d.acts[i].to) < Math.abs(d.acts[x].to - d.acts[i].to) ? y : x)) : null;
}
export function sizeReason(e) {
  const { d, i, g } = e;
  // Why a wrong size is wrong stands in the usual place, after the word that betting is right (rightBet in plain.js). Only where there is no text it is said here.
  if (wrongSize(g)) {
    const el = h("p.sz-why", { hidden: true });
    rangeEquity(d).catch(() => null).then(() => {
      if (why(d, i, { simple: playOnly(d, i, g), sized: g.size.mark }).plain?.text) return;
      const x = d.meet && sizeLine(fair(d, g.size.best), g.size.best, i);
      fill(el, h("b", "The size: "), x ? textOf(d)([x.text, x.more].filter(Boolean).join(" ")) : `no single reason stands out. ${g.size.never ? "The solver just never bets it here" : `The solver simply wins more with the ${tooWhat(d, i, g.size) === "big" ? "smaller" : "bigger"} one`}.`);
      el.hidden = false;
    });
    return el;
  }
  const other = g.size?.mark === "fine" ? besideIt(d, i) : null;
  if (other === null) return null;
  const el = h("p.sz-why", { hidden: true });
  rangeEquity(d).catch(() => null).then(() => {
    const x = d.meet && sizeLine(fair(d, i), i, other);
    if (!x) return;
    fill(el, h("b", d.acts[other].to > d.acts[i].to ? "Why not bigger? " : "Why not smaller? "), textOf(d)([x.text, x.more].filter(Boolean).join(" ")));
    el.hidden = false;
  });
  return el;
}

export function sizesOffer(e) {
  const { d, i, a } = e;
  if (!a.sm || settings().sizesTold || !(d.street > 1) || !isAggro(d.acts[i]) || e.g.score < 100 || !sizesOf(d, i).some((j) => sizeMark(d, j).mark === "wrong")) return null;
  setSetting("sizesTold", true);
  return h("p.soft.sz-offer", "How much you bet matters here too. If you want that graded, choose \u201cExact sizes\u201d in the practice settings.");
}
