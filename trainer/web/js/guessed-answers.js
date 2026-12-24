// Stored answers from the bot table that were graded by no answer at all. Until the end of 2026 the app took the even split the
// engine sends for lines nobody trained (somebody limped, somebody raised) for the solver's play, so that every choice counted as
// right; and turns and rivers after it were graded on ranges built from it. They stay stored, but count for nothing.
// The same goes for answers from Practice on streets that were graded once and are not any more (DOUBT in multiway-lib.js).
import { GRADES, SEATS, readPreKey, tooFine } from "./model.js";
import { faced, notYet, potOf } from "./multiway-lib.js";

/**
 * An answer or a card on a flop with three players that is not graded any more (in a limped pot, or facing a bet; turns and rivers are),
 * or one after the flop that was called wrong for less than its solution can have been off.
 */
export function noLonger(a) {
  if (tooFine(a)) return true;
  if (a?.s !== 1) return false;
  const { kind, saw } = potOf(a.k);
  return !!(kind || saw) && !!notYet(1, saw || 3, false, kind, faced(a.acts));
}
/** The grade such an answer has now, in the form grade() gives. */
export const UNGRADED = Object.freeze({ grade: "unsure", loss: null, share: null, score: GRADES.unsure.score });

const list = (s) => (s?.hands || []).filter((a) => a?.d === "play");
/** The seats that limped before the first raise of a stored line, and whether there was one. The small blind's limp was trained. */
function limpers(a) {
  const { line = [], players = 6 } = readPreKey(a.k) || {};
  const up = line.findIndex((t) => /^[ra]/i.test(t));
  const first = line.slice(0, up < 0 ? line.length : up).slice(0, players);
  return { up: up >= 0, names: players < 3 ? [] : first.map((t, i) => /^c/i.test(t) && (i + 2) % players !== 0 && SEATS[players]?.[(i + 2) % players]).filter(Boolean) };
}
/**
 * An answer before the flop whose shares are the even split. With three choices or more no trained hand comes out exactly even (none
 * in half a million looked at); with two a real coin toss does, so there somebody must also have limped before the raise.
 */
function own(a) {
  if (a.s || !Array.isArray(a.f) || a.f.length < 2 || a.f.some((x) => x !== a.f[0])) return false;
  const l = limpers(a);
  return a.f.length > 2 || (l.up && l.names.length > 0);
}

/** Which of the answers in these sessions were graded that way, or on a street that is not graded any more: a test for one answer. */
export function guessedIn(sessions) {
  const out = new Set(); // hands with such an answer before the flop
  const limped = new Map(); // hand to who limped in it
  for (const s of sessions || []) for (const a of list(s)) {
    const id = a.x?.hand;
    if (!id || a.s) continue;
    if (own(a)) out.add(id);
    const { names } = limpers(a);
    if (names.length) limped.set(id, new Set([...(limped.get(id) || []), ...names]));
  }
  // Somebody who limped and is still in after a raise called it, and nobody trained that call either.
  const caller = (a) => {
    const m = /^\S+ vs (\S+), (?!limped)/.exec(a.n || "");
    return !!m && !!limped.get(a.x.hand)?.has(m[1]);
  };
  return (a) => noLonger(a) || a?.d === "play" && (a.s ? a.s > 1 && !!a.x?.hand && (out.has(a.x.hand) || caller(a)) : own(a));
}
