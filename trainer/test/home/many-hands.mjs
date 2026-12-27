// Many made-up hands at a live table, for measuring and for the filters: `many(n)` in the form My hands keeps. Everything follows from the seed.
import { rng } from "../core/shim.mjs";
const { blank, follow, toHistory } = await import("../../web/js/hand.js");

/** One hand played at random by the rules, the way live hands go: many folds, some limps, one raise in most, a few 3-bets. */
function play(r, n) {
  const dealt = r.deal(7);
  const hand = { ...blank({ n, sb: 1, bb: 2, live: true }), hero: r.int(n), cards: dealt.slice(0, 2), acts: [], board: [] };
  const five = dealt.slice(2);
  for (;;) {
    let f = follow(hand);
    if (f.need) {
      hand.board = five.slice(0, f.need + 2);
      f = follow(hand);
    }
    const l = f.legal;
    if (!l) return hand;
    const pre = !hand.board.length;
    const me = l.seat === hand.hero;
    const x = r();
    const raises = hand.acts.filter((t) => t[0] === "r").length;
    const size = (k) => String(Math.round(Math.max(l.minTo, Math.min(l.maxTo, k)) * 2) / 2);
    if (pre) hand.acts.push(raises ? (x < 0.05 && raises < 3 && l.canRaise ? "r" + size(l.minTo * 1.7) : x < (me ? 0.45 : 0.22) || !l.canFold ? (l.toCall ? "c" : "x") : "f") : x < (me ? 0.3 : 0.16) && l.canRaise ? "r" + size(4 + r.int(4) / 2) : l.toCall ? (x > (me ? 0.95 : 0.9) ? "c" : "f") : "x");
    else hand.acts.push(l.toCall ? (x < 0.45 ? "f" : x > 0.95 && l.canRaise ? "r" + size(l.minTo * 1.3) : "c") : x < 0.35 && l.canRaise ? "b" + size(l.pot * 0.6) : "x");
  }
}
/** Where every third hand comes from a site, under a site's name. `day`: hands a day. */
export function many(n, { seed = 7, seats = 8, day = 30, now = Date.now() } = {}) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const x = toHistory(play(r, seats), { id: "m" + i, when: now - Math.floor((i / day) * 864e5) });
    if (i % 3) return x;
    const { live, ...rest } = x;
    return { ...rest, site: "PokerStars" };
  });
}
