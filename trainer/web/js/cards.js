// Cards, combos, hand classes, and reading what a hand has made on a board.
// A card is rank * 4 + suit: rank 0 = deuce .. 12 = ace, suits c d h s. Same as the engine.

export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";
const SYMBOL = { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" };
const RANK_WORD = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];

export const rank = (c) => c >> 2;
export const suit = (c) => c & 3;
export const name = (c) => RANKS[rank(c)] + SUITS[suit(c)];
export const names = (cs) => cs.map(name).join("");
/** A single card reads 10, as on its face; names of hands (ATs, T9s) and typed cards (Th) keep the T. */
export const face = (c) => (RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)]);
export const pretty = (c) => face(c) + SYMBOL[SUITS[suit(c)]];
export const prettyAll = (cs) => cs.map(pretty).join(" ");
export const symbol = (c) => SYMBOL[SUITS[suit(c)]];

export function parse(s) {
  const out = [];
  const t = s.replace(/10/g, "T").replace(/[\s,]+/g, "").replace(/\u2663/g, "c").replace(/\u2666/g, "d").replace(/\u2665/g, "h").replace(/\u2660/g, "s");
  if (t.length % 2) return null;
  for (let i = 0; i < t.length; i += 2) {
    const r = RANKS.indexOf((t[i] || "").toUpperCase());
    const u = SUITS.indexOf((t[i + 1] || "").toLowerCase());
    if (r < 0 || u < 0) return null;
    out.push(r * 4 + u);
  }
  return new Set(out).size === out.length ? out : null;
}

/** Index of a pair of cards in 0..1326, and back. */
export const combo = (a, b) => (a < b ? (b * (b - 1)) / 2 + a : (a * (a - 1)) / 2 + b);
export const COMBOS = [];
for (let hi = 1; hi < 52; hi++) for (let lo = 0; lo < hi; lo++) COMBOS.push([lo, hi]);

/** Class index: row * 13 + column of the usual chart, by rank. Suited when row > column. */
export const classOf = (a, b) => {
  const lo = Math.min(rank(a), rank(b));
  const hi = Math.max(rank(a), rank(b));
  return suit(a) === suit(b) ? hi * 13 + lo : lo * 13 + hi;
};
export const CLASS = COMBOS.map(([a, b]) => classOf(a, b));
/**
 * A range as [[combo, weight]] for the equity engine, its commonest hand at 1. What counts as "never" is measured
 * against that hand: late in a rare line every weight is tiny, and a fixed limit would leave nobody in.
 */
export function listed(reach, ok = () => true) {
  const top = reach.reduce((a, b) => Math.max(a, b), 0);
  const out = [];
  if (top > 0) reach.forEach((w, c) => w > top * 0.002 && ok(c) && out.push([c, Math.max(1e-4, Math.round((w / top) * 1e4) / 1e4)]));
  return out;
}
export const className = (k) => {
  const r = Math.floor(k / 13);
  const c = k % 13;
  return r === c ? RANKS[r] + RANKS[r] : r > c ? RANKS[r] + RANKS[c] + "s" : RANKS[c] + RANKS[r] + "o";
};
export const classSize = (k) => {
  const r = Math.floor(k / 13);
  const c = k % 13;
  return r === c ? 6 : r > c ? 4 : 12;
};
export const classCombos = (k) => COMBOS.map((_, i) => i).filter((i) => CLASS[i] === k);
/** Parse "AKs", "77", "T9o". */
export const classFrom = (s) => {
  if (s.length < 2) return -1;
  const a = RANKS.indexOf((s[0] || "").toUpperCase());
  const b = RANKS.indexOf((s[1] || "").toUpperCase());
  if (a < 0 || b < 0) return -1;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return hi === lo ? hi * 13 + hi : /s/i.test(s[2] || "") ? hi * 13 + lo : lo * 13 + hi;
};

const straightTop = (mask) => {
  const m = (mask << 1) | (mask >> 12); // ace also plays low
  for (let t = 13; t >= 4; t--) if (((m >> (t - 4)) & 31) === 31) return t - 1;
  return -1;
};

/**
 * What a hand has on a board: a strength group, words for it, and any draws.
 * group: 0 nothing .. 8 nuts-like; used to sort and colour hand categories.
 * What lies on the board belongs to everybody, so a hand that adds only a kicker to it, or nothing, is named as that.
 * On the river nothing can come any more: no draws and no overcards.
 */
export function read(hole, board) {
  const all = [...hole, ...board];
  const cnt = Array(13).fill(0);
  const bc = Array(13).fill(0);
  all.forEach((c) => cnt[rank(c)]++);
  board.forEach((c) => bc[rank(c)]++);
  const [x, y] = [...hole].map(rank).sort((p, q) => q - p);
  const suits = [0, 1, 2, 3].map((s) => all.filter((c) => suit(c) === s));
  const fs = suits.findIndex((l) => l.length >= 5);
  const mask = cnt.reduce((m, n, r) => (n ? m | (1 << r) : m), 0);
  const bmask = bc.reduce((m, n, r) => (n ? m | (1 << r) : m), 0);
  const st = straightTop(mask);
  const top = Math.max(...board.map(rank), -1);
  const ranks = [...new Set(board.map(rank))].sort((p, q) => q - p);
  const quads = cnt.findIndex((n) => n === 4);
  const trips = cnt.map((n, r) => (n === 3 ? r : -1)).filter((r) => r >= 0);
  const pairs = cnt.map((n, r) => (n === 2 ? r : -1)).filter((r) => r >= 0).reverse();
  const usesHole = (r) => x === r || y === r;
  const draws = [];
  if (board.length && board.length < 5) {
    for (let s = 0; s < 4; s++) {
      const mine = hole.filter((c) => suit(c) === s);
      if (suits[s].length === 4 && mine.length) {
        const higher = [];
        for (let r = 12; r > Math.max(...mine.map(rank)); r--) if (!suits[s].some((c) => rank(c) === r)) higher.push(r);
        draws.push({ k: "flush draw", text: higher.length === 0 ? "nut flush draw" : "flush draw", outs: 9 });
      } else if (suits[s].length === 3 && mine.length === 2 && board.length === 3) draws.push({ k: "backdoor", text: "backdoor flush draw", outs: 0 });
    }
    if (st < 0) {
      const outs = [];
      for (let r = 0; r < 13; r++) if (!(mask >> r & 1) && straightTop(mask | (1 << r)) >= 0 && straightTop(bmask | (1 << r)) < 0) outs.push(r);
      // Outs at both ends of a run are five ranks apart (the ace below a deuce counts as one lower).
      const low = outs.length === 2 && outs[1] === 12 && outs[0] === 4 ? 5 : outs[1] - outs[0];
      if (outs.length >= 2) draws.push({ k: "straight draw", text: low === 5 ? "open-ended straight draw" : "double gutshot", outs: 8 });
      else if (outs.length === 1) draws.push({ k: "gutshot", text: "gutshot", outs: 4 });
    }
  }
  const W = (r) => RANK_WORD[r];
  const pl = (r) => (r === 4 ? "sixes" : W(r) + "s");
  const river = board.length === 5;
  /** "two pair on the board and a ten kicker": `on` the board, of which `used` cards count; a hole card may fill up the five. */
  const shared = (on, used) => {
    const rest = board.map(rank).filter((r) => !used.includes(r)).sort((p, q) => q - p);
    const room = 5 - used.reduce((n, r) => n + Math.min(bc[r], 4), 0); // cards beside the pair, trips or whatever it is
    const plays = !used.includes(x) && (rest.length < room || x > rest[room - 1]);
    return plays ? `${on} on the board and ${x === 12 || x === 6 ? "an" : "a"} ${W(x)} kicker` : `${on}, all on the board`;
  };
  const twice = ranks.filter((r) => bc[r] === 2);
  const done = (group, cat, text) => {
    const strong = group >= 5;
    const dr = strong ? draws.filter((d) => d.k !== "backdoor" && d.k !== "gutshot" && group < 6) : draws;
    const main = dr.filter((d) => d.k !== "backdoor");
    return { group, cat, text, draws: dr, label: text + (main.length ? " + " + main.map((d) => d.text).join(" + ") : "") };
  };
  if (fs >= 0) {
    const f = suits[fs].reduce((m, c) => m | (1 << rank(c)), 0);
    const own = straightTop(f);
    const shared = straightTop(board.filter((c) => suit(c) === fs).reduce((m, c) => m | (1 << rank(c)), 0));
    if (own >= 0) return own === shared ? done(own === 12 ? 8 : 2, "straight flush", "the board's straight flush") : done(8, "straight flush", "a straight flush");
  }
  if (quads >= 0) return usesHole(quads) ? done(8, "quads", `four ${pl(quads)}`) : done(4, "quads", shared(`four ${pl(quads)}`, [quads]));
  if (trips.length && (pairs.length || trips.length > 1)) {
    const t = Math.max(...trips);
    const p = Math.max(...pairs, ...trips.filter((r) => r !== t));
    if (bc[t] === 3 && bc[p] === 2) return done(2, "full house", "the board's full house");
    return done(7, "full house", `a full house, ${pl(t)} over ${pl(p)}`);
  }
  if (fs >= 0) {
    const mine = hole.filter((c) => suit(c) === fs).map(rank);
    const five = board.filter((c) => suit(c) === fs).map(rank);
    if (!mine.length || (five.length === 5 && Math.max(...mine) < Math.min(...five))) return done(2, "board flush", "the board's flush");
    let better = 0;
    for (let r = 12; r > Math.max(...mine); r--) if (!suits[fs].some((c) => rank(c) === r)) better++;
    return done(better === 0 ? 8 : 6, "flush", better === 0 ? "the nut flush" : `a flush with the ${W(Math.max(...mine))}`);
  }
  if (st >= 0) return straightTop(bmask) === st ? done(2, "straight", "the board's straight") : done(6, "straight", `${st === 12 || st === 6 ? "an" : "a"} ${W(st)}-high straight`);
  if (trips.length) {
    const t = Math.max(...trips);
    if (x === y && x === t) return done(6, "set", `a set of ${pl(t)}`);
    if (usesHole(t)) return done(5, "trips", `trip ${pl(t)}`);
    return done(1, "board trips", shared(`three ${pl(t)}`, [t]));
  }
  // Only the two best pairs count: a third one is counterfeited by the board.
  const own = pairs.slice(0, 2).filter((r) => usesHole(r));
  if (x !== y && own.length === 2) return done(5, "two pair", `two pair, ${pl(own[0])} and ${pl(own[1])}`);
  if (x === y) {
    if (!board.length) return done(4, "pocket pair", `pocket ${pl(x)}`);
    if (!own.length) return done(0, "underpair", `pocket ${pl(x)}, counterfeited by the board`);
    if (x > top) return done(4, "overpair", `an overpair, ${pl(x)}`);
    const below = ranks.filter((r) => r > x).length;
    return below === 1 ? done(3, "second pair", `pocket ${pl(x)}, under the top card`) : done(2, "underpair", `pocket ${pl(x)}, below ${["", "", "two", "three", "four", "five"][below]} of the board cards`);
  }
  if (own.length === 1) {
    const r = own[0];
    const k = x === r ? y : x;
    const pos = ranks.indexOf(r);
    // Kicker quality: how many ranks beat it that are not on the board.
    let over = 0;
    for (let q = 12; q > k; q--) if (q !== r && !(bmask >> q & 1)) over++;
    // On the river the five are known: beside one pair three cards count, beside two pair one. A kicker under those of the board changes nothing.
    const others = board.map(rank).filter((q) => !pairs.slice(0, 2).includes(q)).sort((p, q) => q - p);
    const idle = river && k <= others[pairs.length > 1 ? 0 : 2];
    const kick = idle ? "the kicker does not play" : over === 0 ? "top kicker" : over <= 2 ? "good kicker" : over <= 5 ? "middling kicker" : "weak kicker";
    if (pos === 0) return done(over <= 2 ? 4 : 3, "top pair", `top pair, ${kick}`);
    if (pos === 1) return done(3, "second pair", `second pair, ${kick}`);
    return done(2, "low pair", pos === ranks.length - 1 ? "bottom pair" : "a low pair");
  }
  const overs = board.length ? [x, y].filter((r) => r > top).length : 0;
  if (!board.length) return done(0, "unpaired", `${W(x)}-high`);
  const [group, cat, own1] = x === 12 ? [1, "ace high", "ace high"] : overs === 2 ? (river ? [1, "no pair", `${W(x)} high`] : [1, "two overcards", "two overcards"]) : [0, "no pair", `${W(x)} high`];
  if (twice.length === 2) return done(group, cat, shared("two pair", twice));
  if (!river || (x > top && !twice.length)) return done(group, cat, own1);
  return done(group, cat, twice.length ? shared(`a pair of ${pl(twice[0])}`, twice) : shared(`${W(top)} high`, [top]));
}

/** Ordered groups for the breakdown tables. */
export const GROUPS = ["No pair", "Ace high or overs", "Weak pair", "Middle pair", "Top pair or overpair", "Two pair or trips", "Set, straight or flush", "Full house", "The nuts or close"];

/** The name of a group on this very board: what lies there for everybody is no pair of the player's, and the river leaves no overcards. */
export function groupName(g, board) {
  const n = Array(13).fill(0);
  board.forEach((c) => n[rank(c)]++);
  if (Math.max(...n) === 4 && g === 4) return "Only a kicker";
  if (n.includes(3) && !n.includes(2) && g === 1) return "Only a kicker";
  if (g === 2 && board.length === 5) {
    const m = n.reduce((a, x, r) => (x ? a | (1 << r) : a), 0);
    if (straightTop(m) >= 0 || (n.includes(3) && n.includes(2)) || board.every((c) => suit(c) === suit(board[0]))) return "Plays the board";
  }
  return g === 1 && board.length === 5 ? "Ace high or high cards" : GROUPS[g];
}

/** Words for how a flop, turn or river looks. */
export function texture(board) {
  if (board.length < 3) return [];
  const r = [...new Set(board.map(rank))].sort((a, b) => b - a);
  const s = [0, 1, 2, 3].map((x) => board.filter((c) => suit(c) === x).length);
  const out = [];
  const m = Math.max(...s);
  if (m === 5) out.push("flush on the board");
  else if (m === 4) out.push("four to a flush");
  else if (board.length === 3) out.push(m === 3 ? "monotone" : m === 2 ? "two-tone" : "rainbow");
  else out.push(m === 3 ? "flush possible" : m === 2 && board.length === 4 ? "flush draw out there" : "no flush");
  const same = r.map((x) => board.filter((c) => rank(c) === x).length).sort((a, b) => b - a);
  if (same[0] > 1) out.push(same[0] === 4 ? "four of a kind on the board" : same[0] === 3 ? (same[1] > 1 ? "full house on the board" : "three of a kind on the board") : same[1] > 1 ? "two pair on the board" : "paired");
  out.push(`${RANK_WORD[r[0]]}-high`);
  let close = 0;
  for (let t = 0; t < 10; t++) close = Math.max(close, r.filter((x) => x >= t && x < t + 5).length);
  close = Math.max(close, r.filter((x) => x === 12 || x < 4).length); // the ace also plays low
  out.push(close === 5 ? "straight on the board" : close >= 4 ? "one card to a straight" : close >= 3 ? "connected" : "not connected");
  return out;
}

const plural = (r) => (r === 4 ? "sixes" : `${RANK_WORD[r]}s`);
const SUIT_WORD = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };
const an = (t) => `${/^(?:ace|eight)/.test(t) ? "an" : "a"} ${t}`;
/**
 * The same as somebody would say it, without what is nothing to look at: [what comes before "flop" or "board", what is added to it].
 * A flop: ["paired queen-high two-tone", "a straight possible"]. Later: ["queen-high and paired", "a flush possible and four cards to a straight"].
 */
function sayBoard(board) {
  const t = texture(board);
  const has = (x) => t.includes(x);
  const of = [...new Set(board.map(rank))].map((r) => [board.filter((c) => rank(c) === r).length, r]).sort((a, b) => b[0] - a[0]);
  const many = (n) => `${n} ${plural(of[0][1])}`;
  const high = t.find((x) => x.endsWith("-high"));
  const straight = has("connected") ? "a straight possible" : has("one card to a straight") ? "four cards to a straight" : "";
  if (board.length === 3) {
    if (of[0][0] === 3) return [many("three"), ""];
    return [`${has("paired") ? "paired " : ""}${high}${has("monotone") ? "" : has("rainbow") ? " rainbow" : " two-tone"}`, straight, has("monotone")];
  }
  if (has("flush on the board")) return [`a ${has("straight on the board") ? "straight " : ""}flush by itself`, ""];
  if (has("straight on the board")) return ["a straight by itself", ""];
  if (has("full house on the board")) return ["a full house by itself", ""];
  const others = of.slice(1).map((x) => an(RANK_WORD[x[1]]));
  if (of[0][0] === 4) return [[many("four"), ...others].join(" and "), ""];
  const lies = has("two pair on the board") ? "two pair on it" : "";
  const flush = has("four to a flush") ? `four ${SUIT_WORD[SUITS[[0, 1, 2, 3].find((x) => board.filter((c) => suit(c) === x).length === 4)]]} on it` : has("flush possible") ? "a flush possible" : has("flush draw out there") ? "a flush draw out there" : "";
  const both = flush === "a flush possible" && straight === "a straight possible" ? ["a flush and a straight possible"] : [flush, straight];
  const l = [lies, ...both].filter(Boolean);
  const what = of[0][0] < 3 ? `${high}${has("paired") ? " and paired" : ""}` : `${[many("three"), ...others.slice(0, -1)].join(", ")} and ${others.at(-1)}`;
  return [what, l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`];
}
/** After "The board is": "a paired queen-high rainbow flop", "king-high, with a flush possible". */
export function boardSay(board) {
  const [what, plus, one] = sayBoard(board);
  if (board.length > 3) return `${what}${plus && `, with ${plus}`}`;
  return /^three/.test(what) ? what : `${an(what)} flop${one ? " of one suit" : ""}${plus && ` with ${plus}`}`;
}
/** A flop in a list: "ace-high rainbow", "ten-high, one suit, straight possible". */
export function flopLabel(board) {
  const [what, plus, one] = sayBoard(board);
  return [what, one && "one suit", plus.replace(/^a /, "")].filter(Boolean).join(", ");
}

export function deckWithout(dead) {
  const d = new Set(dead);
  return Array.from({ length: 52 }, (_, i) => i).filter((c) => !d.has(c));
}
