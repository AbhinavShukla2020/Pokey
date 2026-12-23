// Checks on words written by Claude that need no judgement: are its figures ones it was given, does it read the
// hand correctly, do its markers exist. Used before a plan is shown and by the tests. No page, no solver.
import { name, parse, read, texture } from "./cards.js";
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
