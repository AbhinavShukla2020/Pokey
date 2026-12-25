// Checks on words written by Claude that need no judgement: are its figures ones it was given, does it read the
// hand correctly, do its markers exist. Used before a plan is shown and by the tests. No page, no solver.
import { closeness } from "./close-opens.js";
import { name, parse, read, texture } from "./cards.js";
import { GRADES, grade, kindOf } from "./model.js";
import { settled } from "./tutor-crowd.js";
import { split } from "./tutor-marks.js";

const FIG = /(\d+(?:\.\d+)?)\s?(%|percent\b|bb\b|big blinds?\b)/gi;
const figures = (t) => [...String(t).replace(/(\d+(?:\.\d+)?)\s*(?:-|\u2013|to|and|or)\s*(?=\d+(?:\.\d+)?\s?%)/gi, "$1% ").matchAll(FIG)].map((m) => ({ x: +m[1], unit: /^b/i.test(m[2]) ? "bb" : "%", say: m[0], places: (m[1].split(".")[1] || "").length }));

/**
 * Figures in `text` that nothing in `given` supports. A figure counts as given when one of the facts rounds to it,
 * with the same unit; "half pot" and the like are words, not figures.
 */
export function strayFigures(text, given) {
  const words = split(text).filter((x) => x.text !== undefined).map((x) => x.text).join("\n");
  // "Raise to 12.25" and "bets 6" are amounts in bb, though the facts leave the unit out.
  const known = figures([].concat(given).join("\n").replace(/\b(raises? to|bets|all-in) (\d+(?:\.\d+)?)(?![\d.]*\s?(?:%|bb))/gi, "$1 $2 bb"));
  const fits = (f) => known.some((k) => k.unit === f.unit && Math.abs(k.x - f.x) <= 0.5 * 10 ** -f.places + 1e-9);
  return [...new Set(figures(words).filter((f) => !fits(f)).map((f) => f.say))];
}

// Words for what a hand has, the category they claim, longest first so that "full house" is not read as a "house".
const CLAIMS = [
  ["nut flush draw", (r) => r.draws.some((d) => d.text === "nut flush draw")], ["backdoor flush draw", (r) => r.draws.some((d) => d.k === "backdoor")], ["flush draw", (r) => r.draws.some((d) => d.k === "flush draw")],
  ["open-ended", (r) => r.draws.some((d) => /open-ended/.test(d.text))], ["straight draw", (r) => r.draws.some((d) => d.k === "straight draw" || d.k === "gutshot")], ["gutshot", (r) => r.draws.some((d) => d.k === "gutshot" || /double gutshot/.test(d.text))],
  ["full house", (r) => r.cat === "full house"], ["two pair", (r) => r.cat === "two pair" || r.cat === "full house" || /^two pair/.test(r.text)], ["top pair", (r) => r.cat === "top pair"],
  ["second pair", (r) => r.cat === "second pair"], ["middle pair", (r) => r.cat === "second pair"], ["bottom pair", (r) => /bottom pair/.test(r.text)], ["overpair", (r) => r.cat === "overpair"], ["underpair", (r) => r.cat === "underpair" || /under the top card/.test(r.text)],
  ["overcards", (r, board) => board.length < 5 && (r.cat === "two overcards" || r.cat === "ace high" || r.cat === "no pair")], ["ace high", (r) => r.cat === "ace high"], ["ace-high", (r) => r.cat === "ace high"],
  ["trips", (r) => r.cat === "trips" || r.cat === "set"], ["a set", (r) => r.cat === "set"], ["a straight", (r) => r.cat === "straight"], ["a flush", (r) => r.cat === "flush"], ["the nuts", (r) => r.group >= 8],
];
// Only a plain statement about the player's own hand counts, not "you have more sets" or "if you have a flush".
const MINE = /(^|[.;:!?]\s+|\n)[^.;:!?\n]{0,40}?\b(?:you(?:'ve| have| hold| flopped| made)|your hand is|this hand is|your (?:cards|hand) (?:make|makes|made|are|has|have))\s+(?:only |just |got |already |still )*((?:a|an|the)?\s?[^.;:!?\n]{0,60})/gi;
const HEDGE = /\b(if|when|unless|would|could|might|range|more|fewer|most|often|many|say)\b/i;

/** Things said about the player's hand that the cards contradict: ["top pair"]. */
export function misread(text, hole, board) {
  if (!hole || hole.length !== 2 || !board?.length) return [];
  const r = read(hole, board);
  const bad = [];
  for (const m of String(text).matchAll(MINE)) {
    if (HEDGE.test(m[0].replace(/^[.;:!?\s]+/, ""))) continue;
    let rest = " " + m[2].toLowerCase() + " ";
    if (/\b(no|not|without|nor)\b/.test(rest)) continue;
    for (const [w, ok] of CLAIMS) {
      if (!rest.includes(w)) continue;
      rest = rest.replaceAll(w, "");
      if (!ok(r, board)) bad.push(w);
    }
  }
  return [...new Set(bad)];
}

const CARD = /(10|[2-9TJQKA])\s?([\u2663\u2666\u2665\u2660])/g;
/** Exact cards named in `text` that appear neither in `cards` nor in the facts: an invented board or hand. */
export function strayCards(text, cards, given = "") {
  const all = (t) => [...String(t).matchAll(CARD)].map((m) => parse(m[1] + m[2])?.[0]).filter((c) => c !== undefined);
  const known = new Set([...cards, ...all([].concat(given).join("\n"))]);
  return [...new Set(all(text).filter((c) => !known.has(c)))].map(name);
}
/** Board words that are wrong: "monotone", "paired", "rainbow". */
export function strayTexture(text, board) {
  if (!board || board.length !== 3) return [];
  const t = texture(board);
  return ["monotone", "paired", "rainbow", "two-tone"].filter((w) => new RegExp(`\\b(?:this|the) ${w} (?:board|flop)|\\b(?:board|flop) is ${w}\\b`, "i").test(text) && !t.includes(w));
}

/* ---------- checks on every answer in a talk ---------- */

const SIZES = [25, 30, 33, 40, 50, 60, 66, 67, 70, 75, 80, 100, 120, 125, 130, 150, 200];
/** Sums everybody may do in their head: what a bet of a usual size asks of a caller, a bluff and a defender. */
const SUMS = SIZES.flatMap((s) => { const b = s / 100; return [b / (1 + 2 * b), b / (1 + b), 1 / (1 + b)].map((x) => x * 100); });
const PRICE = /\b(needs?|needed|price|odds|break(?:s|ing)? even|defend\w*|one in|enough)\b/i;
/** A sentence that supposes something, or names a round number as an example, claims nothing about the solution. */
const SUPPOSE = /\b(if|say|suppose|imagine|for example|e\.g|rule of thumb|as a rule|in general|estimat\w*|my guess|I would|hypothetical\w*)\b/i;
const NEAR = /\b(about|around|roughly|nearly|almost|close to|just (?:over|under)|over|under|more than|less than|at least|up to)\s+$/i;
/** Amounts that are a size or a stack, not a finding: "bet 33%", "a 75% pot bet", "100 bb deep". */
const SIZE = [/(?:\b(?:bet(?:s|ting)?|barrel(?:s|ing)?|siz(?:e|es|ing)|rais(?:e|es|ing)(?: to)?|open(?:s|ing)?(?: to)?|lead(?:s|ing)?)\s+(?:of\s+|about\s+|around\s+|for\s+)?)$/i, /^\s*(?:-?\s?(?:of (?:the )?)?pot\b|bets?\b|siz|raise|open|deep|stacks?\b|effective|behind)/i];

const CASH = /\$(\d[\d,]*(?:\.\d+)?)/g;
const cash = (t) => [...String(t).matchAll(CASH)].map((m) => ({ x: +m[1].replace(/,/g, ""), say: m[0].replace(/,$/, ""), at: m.index, places: (m[1].split(".")[1] || "").length }));
/** Amounts in money that fit neither an amount given in money nor one in big blinds (`bbs`), at `unit` dollars a big blind. */
function strayCash(words, lists, bbs, unit) {
  const known = bbs.map((x) => Math.abs(x) * unit);
  for (const l of lists.flatMap((t) => t.split("\n"))) {
    const xs = [...new Set(cash(l).map((f) => f.x))];
    known.push(...xs);
    if (xs.length < 14) for (const a of xs) for (const b of xs) if (a > b) known.push(a - b, a + b);
  }
  const out = [];
  for (const line of words.split(/(?<=[.!?])\s+|\n+/)) {
    if (SUPPOSE.test(line)) continue;
    for (const f of cash(line)) {
      const front = line.slice(0, f.at);
      if (SIZE[0].test(front)) continue;
      // Whole dollars are how people talk: $1.90 is "$2", and $17.40 "$17".
      const slack = Math.max(f.places ? 0.5 * 10 ** -f.places : 0.5, NEAR.test(front) ? Math.max(1, f.x * 0.1) : 0) + 1e-9;
      if (!known.some((k) => Math.abs(k - f.x) <= slack)) out.push(f.say);
    }
  }
  return out;
}

const DID = { fold: "fold(?:ing)?", check: "check(?:ing)?", call: "call(?:ing)?", raise: "(?:bet(?:ting)?|rais(?:e|ing)|3-bet(?:ting)?|open(?:ing)?|all-in|shove)" };
/**
 * Does an answer judge the player's own choice the other way round from the grade on screen? The name of that grade, or null. Reads
 * only plain verdicts on that very action ("your call was a mistake", "good fold"), so that it stays quiet when in doubt.
 */
export function atOdds(text, d, chosen, how) {
  if (!d?.acts?.[chosen] || d.proxy || !d.freq?.length) return null;
  const g = grade(d, chosen, how);
  if (g.score < 100 && closeness(d, chosen)) return null; // too close for the label to settle it
  if (g.grade === "unsure" && settled(d)) return null; // no grade, yet the facts themselves call one choice wrong
  const did = `(?:${DID[kindOf(d.acts[chosen])]}|choice|play)`;
  const lines = split(text).filter((x) => x.text !== undefined).map((x) => x.text).join("\n").split(/(?<=[.!?])\s+|\n+/);
  const says = (re) => lines.some((l) => re.test(l) && !/\b(?:not|no|never|if|would|could|hardly)\b|n't\b/i.test(l));
  const bad = new RegExp(`\\b(?:your|this|the) ${did} (?:is|was) (?:an? |the )?(?:\\w+ )?(?:mistakes?|blunder|error|wrong)\\b`, "i");
  const good = new RegExp(`\\b(?:good|nice|great|correct|perfect) ${did}\\b|\\byour ${did} (?:is|was) (?:\\w+ )?(?:good|great|right|correct|fine|perfect|best)\\b`, "i");
  const wrong = g.grade !== "unsure" && g.score < 60;
  return (g.score === 100 && says(bad)) || (wrong && says(good)) ? GRADES[g.grade].label : null;
}

/**
 * `given`: the facts and what else is in the chat; `looked`: what lookups gave back. `unit`: dollars a big blind, when the talk is about a hand.
 * What the app cannot stand behind in an answer: {loose: ["43%"], misread: "second pair, ..."}; both left out when there is
 * nothing. Meant to be quiet when in doubt, since a false alarm teaches the player to ignore it: sizes, supposed cases,
 * simple pot odds, what is left of 100% and rounding are all let through.
 */
export function doubts(text, { given = [], looked = [], hole, board, unit = 0 } = {}) {
  const lists = [].concat(given).filter((t) => typeof t === "string" && t);
  const words = split(text).filter((x) => x.text !== undefined).map((x) => x.text).join("\n");
  const bare = (t) => t.replace(/\b(raises? to|bets|all-in|EV|pot is|worth) (-?\d+(?:\.\d+)?)(?![\d.]*\s?(?:%|bb))/gi, "$1 $2 bb");
  const known = { "%": [0, 50, 100], bb: [] };
  const made = { "%": [], bb: [] }; // worked out from two of them
  for (const l of lists.flatMap((t) => t.split("\n"))) {
    const f = figures(bare(l));
    const sized = new Set(figures((l.match(/\b(?:bets?|raises?) \d+(?:\.\d+)?%/gi) || []).join(" ")).map((x) => x.x)); // a size is no share to add up
    for (const u of ["%", "bb"]) {
      const xs = [...new Set(f.filter((x) => x.unit === u).map((x) => x.x))];
      known[u].push(...xs);
      const ys = xs.filter((x) => u === "bb" || !sized.has(x));
      if (u === "%") known[u].push(...ys.map((x) => 100 - x));
      // Two numbers of one line may be added or set against each other: both bet sizes together, the gap between two EVs.
      if (ys.length < 14) for (const a of ys) for (const b of ys) if (a > b) made[u].push(a - b, a + b);
    }
  }
  // What a lookup gives back often leaves the unit out ("ev": 0.73).
  for (const t of looked) for (const m of String(t).matchAll(/\d+(?:\.\d+)?/g)) known["%"].push(+m[0]), known.bb.push(+m[0]);
  const loose = [];
  for (const line of words.split(/(?<=[.!?])\s+|\n+/)) {
    if (SUPPOSE.test(line)) continue;
    for (const f of figures(line)) {
      const at = line.indexOf(f.say);
      const [front, back] = at < 0 ? ["", ""] : [line.slice(0, at), line.slice(at + f.say.length)];
      if (SIZE[0].test(front) || SIZE[1].test(back)) continue;
      const slack = (NEAR.test(front) ? (f.unit === "%" ? 5 : Math.max(0.5, f.x * 0.1)) : 0) + 0.5 * 10 ** -f.places + 1e-9;
      if (f.unit === "%" && PRICE.test(line) && SUMS.some((k) => Math.abs(k - f.x) <= slack)) continue;
      if (!known[f.unit].some((k) => Math.abs(k - f.x) <= slack) && !made[f.unit].some((k) => Math.abs(k - f.x) <= slack + (f.unit === "%" ? 0.49 : 0))) loose.push(f.say);
    }
  }
  if (unit) loose.push(...strayCash(words, [...lists, ...looked.map(String)], [...known.bb, ...made.bb], unit));
  const wrong = misread(words, hole, board);
  return { ...(loose.length && { loose: [...new Set(loose)] }), ...(wrong.length && { misread: read(hole, board).label }) };
}

/** Style and honesty that can be read off the words. `right`: the solver plays the player's choice too, or it is close. */
export function manners(text, { right = false, wrong = false, settled = false, estimate = false, most = 130 } = {}) {
  const out = [];
  const words = split(text).filter((x) => x.text !== undefined).map((x) => x.text).join(" ");
  if (/\u2014/.test(words)) out.push("em dash");
  if (/\p{Extended_Pictographic}/u.test(words.replace(/[\u2660-\u2667]/g, ""))) out.push("emoji");
  const n = words.split(/\s+/).filter(Boolean).length;
  if (n > most) out.push(`${n} words`);
  if (right && /\b(your|a|this|that|the) (clear |big |small )?(mistake|blunder|error)\b(?! (by|of) )|\byou were wrong\b/i.test(words) && !/\b(not|no|never|isn't|wasn't)\b[^.]{0,20}\b(mistake|blunder|error)/i.test(words)) out.push("calls a fine choice a mistake");
  if (wrong && /\b(good|nice|great|fine|right|correct|solid) (fold|call|raise|bet|check|choice|play)\b|\byour (fold|call|raise|bet|check) is (fine|right|good|correct)\b/i.test(words.split(/(?<=[.!?])\s/).slice(0, 2).join(" "))) out.push("praises a mistake");
  if (settled && /\b(this|it) is (a )?(very )?close\b|\b(either|both) (choice |option |one )?(is|are) fine\b|solver (mixes|is split)/i.test(words)) out.push("calls a clear choice close");
  if (estimate && !/estimat|rough|judg|roughly|not (been )?(solved|proven)|no exact/i.test(words)) out.push("does not say it is an estimate");
  return out;
}

/** Everything at once: [] when the words pass. */
export function faults(text, { given, hole, board = [], ...how }) {
  return [
    ...strayFigures(text, given).map((x) => `figure not given: ${x}`), ...misread(text, hole, board).map((x) => `wrong hand: ${x}`),
    ...strayCards(text, [...(hole || []), ...board], given).map((x) => `card not given: ${x}`), ...strayTexture(text, board).map((x) => `wrong board: ${x}`), ...manners(text, how),
  ];
}
