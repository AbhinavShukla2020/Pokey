// The hands of a challenge: ten new ones out of Practice's own drills, and those of a friend opened again. challenge.js has the rules.
import { LENGTH, isFair, markOf } from "./challenge.js";
import { canHard } from "./mix.js";
import { drill, flopsIn, isSure, replay } from "./drills.js";
import { flopOf, inLibrary } from "./flop-pool.js";
import { noLonger } from "./guessed-answers.js";
import { attempt } from "./model.js";
import { preflop } from "./engine.js";
import { lookOf } from "./habits.js";
import { SURE } from "./trust.js";

const pick = (l) => l[Math.floor(Math.random() * l.length)];
const STREET = { pre: ["open", "bb-defend"], flop: ["cbet-ip", "vs-cbet", "vs-raise"], turn: ["turn-barrel", "turn-defence", "turn-probe"], river: ["river-call", "river-bet"] };
/** The streets of the ten, in order. A turn or river is solved while the hand before it is played, so two of them seldom follow each other. */
const MAKE = {
  all: ["pre", "flop", "turn", "pre", "river", "flop", "turn", "pre", "river", "flop"], pre: Array(LENGTH).fill("pre"), flop: Array(LENGTH).fill("flop"),
  late: Array.from({ length: LENGTH }, (_, i) => (i % 2 ? "river" : "turn")), hard: ["pre", "flop", "flop", "turn", "flop", "pre", "flop", "river", "flop", "flop"],
};

/** May a decision be one of the ten? Only what Practice may grade for sure (trust.js), whatever the player has turned on; no hand of an estimate, a rare line or more than two players after the flop. */
export function fits(d) {
  if (!d || d.kind === "question" || d.proxy || d.rough || !SURE.has(d.drill) || (d.street && !(d.entry && inLibrary(d.entry)))) return false;
  const a = attempt(d, 0, { sm: 1 });
  return isSure(a) && !noLonger(a) && !a.hint && isFair(d);
}
/** First in: every seat before has folded. */
const isFirst = (k) => /^pf\|[f ]*(\||$)/.test(k);
export const handOf = (d) => ({ k: d.key, d: d.drill, p: d.seats[d.hero.seat].name, c: d.hero.cards, m: markOf(d), r: (isFirst(d.key) && Math.round(10 * (d.acts.find((a) => a.t === "r" && !a.allin)?.to || 0)) / 10) || 0 });

/** Outside "Hard" no more hard hands than this, if it can be had: the plain ones decide who won, so there have to be enough of them. */
const HARDS = 4;
/** Ten new hands: [{hand, d}]. on(n) hears how many are done. */
export async function dealTen(what, { signal, on } = {}) {
  await preflop([]);
  await flopsIn;
  const out = [];
  const avoid = new Set();
  const flops = [];
  let hards = 0;
  const spent = new Set(); // drills with no other hard hand
  for (const street of MAKE[what]) {
    on?.(out.length);
    let d = null;
    // A street that has nothing just now is replaced by one that needs no solving.
    for (let go = 0; !d && go < 40; go++) {
      const ids = STREET[go < 12 ? street : go % 2 ? "flop" : "pre"].filter((id) => !spent.has(id) && (what !== "hard" || canHard(drill(id))));
      if (!ids.length) continue;
      const id = pick(ids);
      const got = await drill(id).make({ avoid, flops, signal, level: 2, wide: false, stored: true, ...(what === "hard" && { hard: true }) }).catch((e) => {
        if (signal?.aborted || e.newer) throw e;
        if (e.spent) spent.add(id);
        return null;
      });
      if (signal?.aborted) throw new Error("cancelled");
      if (got && !avoid.has(got.sig) && fits(got) && (what === "hard" || hards < HARDS || go >= 6 || !lookOf(got).hard)) d = got;
    }
    if (!d) throw new Error("Not enough hands could be dealt. Check your connection and try again.");
    avoid.add(d.sig);
    hards += lookOf(d).hard;
    if (d.flop) flops.push(d.flop);
    out.push({ hand: handOf(d), d });
  }
  on?.(LENGTH);
  return out;
}

/** What replay() says when the hand itself is no longer to be had, unlike a connection that broke. */
const LOST = /no longer matches|other bet sizes|any more|cannot judge/;
/** A hand of a challenge as a decision, or null where this version would not ask or grade it the same way. Fails where it could not be loaded. */
export async function openHand(x, { signal } = {}) {
  await preflop([]);
  await flopsIn;
  if (!isSure(x)) return null;
  const [id] = x.k.split("|");
  let d;
  try {
    if (id !== "pf" && !inLibrary(await flopOf(id))) return null; // not among the stored ones here: it would have to be solved anew, and might come out otherwise
    d = await replay({ ...x, s: id === "pf" ? 0 : 1, ...(x.r > 0 && { acts: ["f", "r" + x.r] }) }, { signal });
  } catch (e) {
    if (!signal?.aborted && !e.newer && (e.offLine || LOST.test(e.message))) return null;
    throw e;
  }
  return fits(d) && d.seats[d.hero.seat].name === x.p && markOf(d) === x.m ? d : null;
}
export const isHardHand = (d, what) => what === "hard" || lookOf(d).hard;
