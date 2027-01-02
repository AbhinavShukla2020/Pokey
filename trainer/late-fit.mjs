// Would Practice deal this hand of a turn or river? For whoever chooses what to solve (bot/eval/late-ranges). Import it after test/core/shim.mjs was installed.
//   lineFits(way, p)               before anything is solved: the drills that ask player `p` (0 first to act, 1 in position) after these plays and cards, by name from the flop on (["x", "b1.81", "c", "2h", "x", "b4.5"]). [] : none
//   handFits(entry, steps, c)      on a solved street that stands in the tree of `entry`: {ids, accuracy: [rules], theme: [rules]}, dealt where both lists are empty (lateRules in drills.js)
import * as D from "./web/js/drills.js";

export const WAY = 0.07; // each play on the way there has to be this usual, by our flop and by the ranges the street was solved from
export const IDS = ["river-catch", "river-bluff", "turn-again", "river-thin", "turn-barrel", "turn-defence", "turn-probe", "river-call", "river-bet"];
await D.flopsIn;
const drills = IDS.map(D.drill);
export function lineFits(way, p) {
  let [street, who] = [1, 0];
  const trail = [];
  for (const w of way) {
    if (/^[2-9TJQKA][cdhs]$/.test(w)) { street++; who = 0; continue; }
    trail.push({ street, p: who, a: { t: w[0] } });
    who = 1 - who;
  }
  return who === p ? D.lineAsks(drills, trail, street, p) : [];
}
export const handFits = (entry, steps, c) => D.lateRules(entry, steps, c, drills, WAY);
