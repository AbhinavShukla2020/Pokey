// Three spots of the last live sessions that are worth a look in Study. Only what has a verdict and what Study can show: first what cost the most,
// then the biggest pots that were played right. Nothing is solved to make the list, only what is known already is looked at.
//
//   worthStudy(hands)       [{hand, key, at, street, cards, wrong, loss, text}], at most MOST
//   openSpot(row, open)     works out that one decision again and opens it: resolves to true, or false where Study has no picture of it
import { SEATS, STREETS, counts, kindOf, mainOf } from "./model.js";
import { fromHistory } from "./hand.js";
import { HandSolve, unsure } from "./hand-solve.js";
import { adopt } from "./hand-results.js";
import { judge, keyOf, later } from "./own-hands.js";
import { spotName } from "./hhparse.js";
import { classOf } from "./cards.js";
import { studyOpts } from "./study-hand.js";
import { held } from "./notes.js";

export const MOST = 3;
const DID = { fold: "folded", check: "checked", call: "called", raise: "raised" };
const DOES = { fold: "folds", check: "checks", call: "calls", raise: "raises" };
const word = (a, l) => (a.t === "b" ? (l === DID ? "bet" : "bets") : l[kindOf(a)]);

/** "You called, the solver mostly folds." */
export function said(d, i, wrong) {
  if (!wrong) return `You ${word(d.acts[i], DID)}, and so does the solver.`;
  const m = mainOf(d);
  return kindOf(d.acts[m]) === kindOf(d.acts[i]) ? `You ${word(d.acts[i], DID)}, but a size the solver rarely uses.` : `You ${word(d.acts[i], DID)}, the solver mostly ${word(d.acts[m], DOES)}.`;
}
export async function worthStudy(hands) {
  const list = [];
  for (const hand of hands) {
    if (held(hand) || !fromHistory(hand).hand) continue;
    const add = (street, at, d, i, g, name) => {
      if (!g || !counts(g) || i === null || i === undefined || i < 0) return;
      const wrong = g.score < 100;
      list.push({ hand, key: keyOf(hand), at, street, cards: hand.cards, wrong, score: g.score, loss: g.loss || 0, pot: d.pot, name, text: said(d, i, wrong) });
    };
    for (const v of await judge(hand).catch(() => [])) if (v.grade && !(v.decision.view?.seats?.[v.decision.view.seat]?.reach[classOf(...hand.cards)] < 0.02)) add(0, v.i, v.decision, v.chosen, v.grade, spotName(hand, v.i));
    for (const y of later(hand) || []) if (!unsure(y)) add(y.street, y.at, y.d, y.chosen, y.g, `${SEATS[hand.n][hand.hero]}, ${STREETS[y.street].toLowerCase()}`);
  }
  // Folding rags before the flop is right and teaches nothing: of what was right only pots worth the look come in.
  const right = list.filter((x) => !x.wrong && (x.street > 0 || x.pot >= 8));
  const order = [...list.filter((x) => x.wrong).sort((a, b) => b.loss - a.loss || a.score - b.score), ...right.sort((a, b) => b.pot - a.pot)];
  const seen = new Set(); // one spot a hand
  return order.filter((x) => !seen.has(x.key) && seen.add(x.key)).slice(0, MOST);
}
export function openSpot(row, open) {
  const { hand } = fromHistory(row.hand);
  return new Promise((done) => {
    let over = false;
    const end = (to) => {
      if (over) return;
      over = true;
      solve.stop();
      to && open(to);
      done(!!to);
    };
    const look = () => {
      const x = solve.spots.find((s) => s.at === row.at);
      if (x && x.state !== "wait") end(studyOpts(x, hand));
    };
    const solve = adopt(new HandSolve(hand, look));
    look();
    solve.run().then(() => end(null));
  });
}
