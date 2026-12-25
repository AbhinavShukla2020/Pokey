// Which spots the solver is sure of today. Practice deals only these unless the player asks for all.
//
// Left out, with what was measured:
//   3-bet and 4-bet pots, and facing a 3-bet   callers go on with too many hands (trainer/threebets.mjs)
//   the small blind first in, and limped pots  it limps far more than other solvers do
//   a raise faced outside the big blind        what most calls are worth cannot be told yet, and some lose (bot/eval)
//   limpers, squeezes, big opens               rare in training, single hands out of order
//   three or more players after the flop       2 to 8% of the pot off
//   stacks other than 100 bb                   not measured
// What stays: opens before the small blind, the big blind's answer to one raise, and two-player pots after such a raise.
import * as store from "./store.js";

/** Drills with such spots in them. They leave out the rest themselves (drills.js). */
export const SURE = new Set(["open", "bb-defend", "cbet-ip", "vs-cbet", "cbet-oop", "turn-barrel", "turn-defence", "river-call", "river-bet", "turn-probe", "draws", "vs-raise"]);
/** Is practice kept to them? Browser and node tests of the other drills set `pokeyAllSpots`. */
export const onlySure = () => !globalThis.pokeyAllSpots && store.get("meta", "settings")?.allSpots !== true;

/**
 * Is a line one the solver is sure of: tokens as in drills.js ("f", "c", "x", "R" or "r2.5", "a")? Before the flop it ends where the player
 * is to act; with `flop` it is a whole round of betting that led to one.
 */
export function sureLine(line, { n = 6, stack = 100, flop = false } = {}) {
  if (n !== 6 || stack !== 100) return false;
  const l = line.map(String);
  const up = l.findIndex((t) => t !== "f");
  if (up < 0) return !flop && l.length < 4; // folded to a seat before the small blind
  if (up > 3 || !/^(R|r[\d.]+)$/.test(l[up]) || +l[up].slice(1) > 3.5) return false; // one raise of the usual size, not from a blind
  const after = l.slice(up + 1);
  if (!flop) return after.every((t) => t === "f") && l.length === 5; // only the big blind's answer
  const calls = after.flatMap((t, i) => (t === "c" ? [up + 1 + i] : t === "f" ? [] : [-1]));
  return l.length === 6 && calls.length === 1 && calls[0] > 0 && calls[0] !== 4;
}
