// "Challenge a friend": the same ten hands for two people, and who did better. Pure functions; challenge-deal.js finds and opens the hands, challenge-view.js shows them.
//
//   pack({what, hands})            the ten hands as a code: "pokey1.…". With `picks`, the sender's answers, it is "pokey2.…"
//   packResult({id, picks})        a player's answers to hands the other one has already: "pokeyr1.…"
//   unpack(text)                   any of the three out of whatever was pasted: {type: "hands", id, what, hands, picks?, code} or {type: "result", id, picks}. Throws with a
//                                  sentence for the player. A code comes from a stranger: nothing in it is believed or shown, it only names hands, which must be of the
//                                  few shapes below, and the app then looks up the hand and its answer itself
//   markOf(d)                      a fingerprint of a decision: its actions, which of them are right, and whether it is a hard hand. It travels with the hand, so that both players
//                                  know they were asked the same thing. Where an update has changed any of it, the hand is not compared
//   compare(hands, theirs)         both players' answers side by side, see there
//
// A hand here is {k, d, p, c, m, r}: the key of the place and the drill as in every stored answer, the seat, the two cards, the fingerprint, and first in the raise that is
// offered (there are charts for more than one, and each player has a setting for it), else 0. No code holds a name, a time or
// anything else about a person. The bytes of version 1 must never change their meaning; a new layout is a new prefix.
import { byKind, counts, grade, kindOf } from "./model.js";
import { lookOf } from "./habits.js";

export const LENGTH = 10;
/** With fewer hands left to compare there is no winner. */
export const LEAST = 7;
/** What the player can choose: [id, name, a line]. The place in this list is in every code: only add at the end. */
export const WHATS = [
  ["all", "All streets", "Before the flop to the river"], ["pre", "Preflop", "Opening, and the big blind"], ["flop", "Flop", "Bet or check, and facing a bet"],
  ["late", "Turn and river", "Takes a little longer to deal"], ["hard", "Hard", "Hands that common habits get wrong"],
];
export const nameOfWhat = (what) => WHATS.find(([id]) => id === what)?.[1] || "";

// Also in every code by their place.
const DRILLS = ["open", "bb-defend", "cbet-ip", "vs-cbet", "vs-raise", "turn-barrel", "turn-defence", "turn-probe", "river-call", "river-bet", "draws", "3bet-pots", "4bet-pots"];
const SEATS = ["UTG", "UTG1", "LJ", "HJ", "CO", "BTN", "SB", "BB"];
/** What often stands in a key, one byte each from 128 on. Longest first where one holds another. */
const PIECES = ["f:f-f-f-f-r2.5-f-c:100:", "f:f-f-f-r2.5-f-c:100:", "f:f-f-r2.5-f-f-c:100:", "f:f-r2.5-f-f-f-c:100:", "f:r2.5-f-f-f-f-c:100:", "pf|", "|100|6", "|100|7", "|100|8", "f f f f", "f f f", "f f", "r2.5", "f-f-", ":100:", "-f-c", "-c", "f:", "x7:", "x8:"];
const CARD = "[2-9TJQKA][shdc]";
const KEYS = [/^pf\|(f|r[23](\.\d{1,2})?)?( (f|r[23](\.\d{1,2})?)){0,6}(\|100\|[678])?$/, new RegExp(`^f:(f|c|r[23](\\.\\d{1,2})?)(-(f|c|r\\d{1,2}(\\.\\d{1,2})?)){5,7}:100(x[78])?:(${CARD}){3}\\|((\\d|${CARD})(\\.(\\d|${CARD})){0,14})?$`)];
/** Fold, check, call, bet or raise, and a hand that could not be compared: the letters of an answer. */
export const PICKS = "fxcr-";
export const letterOf = (kind) => ({ fold: "f", check: "x", call: "c", raise: "r" })[kind];
const BAD = "This code cannot be read. Copy all of it, from \"pokey\" to its last letter.";
const NEWER = "This code comes from another version of Pokey. Load the page again on both sides, then try once more.";
const bad = (text = BAD) => {
  throw Object.assign(new Error(text), { code: "bad_code" });
};

/* ---------- bytes and letters ---------- */

function fnv(bytes, seed = 0x811c9dc5) {
  let x = seed;
  for (const b of bytes) x = Math.imul(x ^ b, 0x01000193) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d) >>> 0;
  return (x ^ (x >>> 13)) >>> 0;
}
const four = (x) => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));
const hex = (l) => l.map((b) => b.toString(16).padStart(2, "0")).join("");
const letters = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bytesOf = (s) => {
  try {
    return Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  } catch {
    return bad();
  }
};
const shut = (l) => letters([...l, ...four(fnv(l))]);
const open = (s) => {
  const l = bytesOf(s);
  const end = l.splice(-4);
  return end.length === 4 && end.join() === four(fnv(l)).join() ? l : bad();
};
const short = (k) => {
  const out = [];
  for (let i = 0; i < k.length; ) {
    const j = PIECES.findIndex((p) => k.startsWith(p, i));
    out.push(j < 0 ? k.charCodeAt(i) : 128 + j);
    i += j < 0 ? 1 : PIECES[j].length;
  }
  return out;
};
const long = (l) => l.map((b) => (b < 128 ? String.fromCharCode(b) : PIECES[b - 128] ?? bad())).join("");

const packPicks = (picks) => Array.from({ length: LENGTH / 2 }, (_, i) => 16 * PICKS.indexOf(picks[2 * i]) + PICKS.indexOf(picks[2 * i + 1]));
const openPicks = (l) => l.flatMap((b) => [b >> 4, b & 15]).map((x) => PICKS[x] ?? bad()).join("");
export const isPicks = (s) => typeof s === "string" && s.length === LENGTH && [...s].every((c) => PICKS.includes(c));

/** Is it a hand of the shape a code can hold? */
export const isHand = (x) => !!x && typeof x.k === "string" && x.k.length < 90 && KEYS.some((r) => r.test(x.k)) && DRILLS.includes(x.d) && SEATS.includes(x.p) && /^[0-9a-f]{6}$/.test(x.m) && Number.isInteger(10 * x.r) && x.r >= 0 && x.r <= 6
  && Array.isArray(x.c) && x.c.length === 2 && x.c.every((c) => Number.isInteger(c) && c >= 0 && c < 52) && x.c[0] !== x.c[1];

const idOf = (l) => hex([...four(fnv(l)), ...four(fnv(l, 0x1234567)).slice(0, 2)]);
export function pack({ what, hands, picks }) {
  const w = WHATS.findIndex(([id]) => id === what);
  if (w < 0 || hands.length !== LENGTH || !hands.every(isHand)) throw new Error("These hands cannot be sent.");
  const l = [w, ...hands.flatMap((x) => ((k) => [DRILLS.indexOf(x.d), SEATS.indexOf(x.p), ...x.c, ...x.m.match(/../g).map((y) => parseInt(y, 16)), 10 * x.r, k.length, ...k])(short(x.k)))];
  return isPicks(picks) ? `pokey2.${shut([...l, ...packPicks(picks)])}` : `pokey1.${shut(l)}`;
}
export const packResult = ({ id, picks }) => `pokeyr1.${shut([...id.match(/../g).map((y) => parseInt(y, 16)), ...packPicks(picks)])}`;

export function unpack(text) {
  // Whatever stands around the code in a message is not looked at.
  const m = /(?:^|[^A-Za-z0-9])pokey(r?)(\d{1,3})\.([A-Za-z0-9_-]{8,1300})(?![A-Za-z0-9_-])/.exec(String(text ?? "").slice(0, 20000));
  if (!m) return bad(/pokey/i.test(String(text ?? "").slice(0, 20000)) ? BAD : "There is no Pokey code in this.");
  const [, r, v, body] = m;
  if (r ? v !== "1" : v !== "1" && v !== "2") return bad(NEWER);
  const l = open(body);
  if (r) return l.length === 6 + LENGTH / 2 ? { type: "result", id: hex(l.slice(0, 6)), picks: openPicks(l.slice(6)) } : bad();
  const picks = v === "2" ? openPicks(l.splice(-LENGTH / 2)) : undefined;
  const what = WHATS[l[0]]?.[0];
  if (!what) return bad(NEWER);
  let at = 1;
  const hands = [];
  while (hands.length < LENGTH && at + 9 <= l.length) {
    const n = l[at + 8];
    const x = { k: long(l.slice(at + 9, at + 9 + n)), d: DRILLS[l[at]], p: SEATS[l[at + 1]], c: [l[at + 2], l[at + 3]], m: hex(l.slice(at + 4, at + 7)), r: l[at + 7] / 10 };
    at += 9 + n;
    if (at > l.length || !isHand(x)) return bad();
    hands.push(x);
  }
  if (hands.length !== LENGTH || at !== l.length || new Set(hands.map((x) => x.k + x.c)).size !== LENGTH) return bad();
  return { type: "hands", id: idOf(l), what, hands, ...(picks && { picks }), code: `pokey1.${shut(l)}` };
}

/* ---------- what a hand asks ---------- */

/** Every kind of play with what it is worth: [{kind, i, cost}], cost as a share of the pot, 0 where it is right, null without a grade. */
export const worthOf = (d) => byKind(d).map((g) => {
  const x = grade(d, g.i, { simple: true });
  return { kind: g.kind, i: g.i, cost: !counts(x) ? null : x.score === 100 ? 0 : Math.max(0.0001, Math.round(1e4 * (x.share ?? 0)) / 1e4) };
});
/** Is it a hand to compare two people by: every play has a grade, what the solver does most is right, and something else is wrong? */
export const isFair = (d) => lookOf(d).clear && worthOf(d).every((x) => x.cost !== null);
export function markOf(d) {
  const acts = d.acts.map((a) => `${kindOf(a)[0]}${a.to === undefined ? "" : Math.round(10 * a.to)}${a.allin ? "!" : ""}`);
  return hex(four(fnv(ascii([...acts, ...worthOf(d).map((x) => (x.cost === null ? "?" : x.cost ? "no" : "yes")), lookOf(d).hard ? "hard" : "plain"].join()))).slice(0, 3));
}

/* ---------- two players ---------- */

/** The letters of a player's stored answers, "-" where a hand was left out. `hands`: those of the document, see challenge-view.js. */
export const picksOf = (hands) => Array.from({ length: LENGTH }, (_, q) => {
  const x = hands.find((y) => y.q === q);
  return x?.ks?.[x.did] ? letterOf(x.ks[x.did].kind) : "-";
}).join("");

/**
 * hands: this player's ten answers [{q, ks: [{kind, cost}], did, hard, dc?: what this one play costs where its kind is right (challenge-view.js)} or {q, out: true}]; theirs: the friend's letters, or null while they are not in.
 *   rows   [{q, hard, mine, theirs, right: [kinds], out}], mine and theirs {kind, ok, cost} or null
 *   plain, hard   {n, mine, theirs}: how many were compared and how many each got right
 *   winner "me", "them", "level" or null where too few hands are left to compare; by: "plain" or "hard", which of the two decided
 *   key    the hand that decided it: of those only the winner got right, the one where the other gave up most. null where level
 * Hard hands are counted apart, as in every score of the app: most habits get them wrong, so they say little about how somebody usually plays. The plain ones decide, and
 * the hard ones only when those are level, or when the players chose hard hands to begin with.
 */
export function compare(hands, theirs) {
  const rows = Array.from({ length: LENGTH }, (_, q) => {
    const x = hands.find((y) => y.q === q);
    if (!x?.ks) return { q, out: true, hard: false, mine: null, theirs: null, right: [] };
    const say = (k) => (k ? { kind: k.kind, ok: k.cost === 0, cost: k.cost } : null);
    const f = theirs ? say(x.ks.find((k) => letterOf(k.kind) === theirs[q])) : null;
    return { q, hard: !!x.hard, mine: { ...say(x.ks[x.did]), ...(x.dc > 0 && { ok: false, cost: x.dc }) }, theirs: f, right: x.ks.filter((k) => k.cost === 0).map((k) => k.kind), out: !!theirs && !f };
  });
  const count = (l) => ({ n: l.length, mine: l.filter((r) => r.mine.ok).length, theirs: theirs ? l.filter((r) => r.theirs.ok).length : null });
  const left = rows.filter((r) => !r.out);
  const plain = count(left.filter((r) => !r.hard));
  const hard = count(left.filter((r) => r.hard));
  const out = { rows, plain, hard, left: left.length, winner: null, by: null, key: null };
  if (!theirs || left.length < LEAST) return out;
  const by = plain.mine !== plain.theirs ? "plain" : hard.mine !== hard.theirs ? "hard" : null;
  if (!by) return { ...out, winner: "level" };
  const won = out[by].mine > out[by].theirs;
  const [good, poor] = won ? ["mine", "theirs"] : ["theirs", "mine"];
  const key = left.filter((r) => r.hard === (by === "hard") && r[good].ok && !r[poor].ok).reduce((a, b) => (b[poor].cost > a[poor].cost ? b : a));
  return { ...out, winner: won ? "me" : "them", by, key };
}

/* ---------- the daily challenge (daily-view.js) ---------- */

/** "31 December" */
export const dayName = (d, how = { day: "numeric", month: "long" }) => new Date(`${d}T12:00`).toLocaleDateString("en-GB", how);

/** Right or wrong, hard hands as squares: nothing in it says what the hands were or what was answered. */
const marks = (rows) => rows.map((r) => (r.out || !r.mine ? "–" : (r.hard ? "■□" : "●○")[r.mine.ok ? 0 : 1])).join(" ");
/** x: compare() of the player's own answers. */
export function shareText(d, x, address) {
  const part = (s, name) => (s.n ? `${name} ${s.mine} of ${s.n}` : "");
  return [`Pokey, daily challenge of ${dayName(d, { day: "numeric", month: "long", year: "numeric" })}`, `${x.plain.mine + x.hard.mine} of ${x.left} right. ${[part(x.plain, "Plain hands"), part(x.hard, "hard hands")].filter(Boolean).join(", ")}.`, marks(x.rows), "● ■ right, ○ □ wrong, squares are hard hands", address].filter(Boolean).join("\n");
}
