// The search on Study's front page: what a player types ("K72 rainbow button big blind", "A5s facing a 3-bet", "turn cards") read as cards, seats, a kind of
// pot and names of pages, and what fits it. No page in here. It only finds what is stored, and says so where a flop is not.
import { RANKS, classOf, parse, prettyAll, rank, suit } from "./cards.js";
import { SEATS, order, seatsOf } from "./model.js";
import { FACETS, fitsFacets } from "./study-kit.js";
import { flopDistance } from "./hhparse.js";

/* What people call things, longest first: each is taken out of the text as it is understood. */
const SEAT = [["BB", /\b(?:big blind|bb|villain in the big)\b/g], ["SB", /\b(?:small blind|sb)\b/g], ["BTN", /\b(?:button|btn|bu|dealer)\b/g], ["CO", /\b(?:cut ?-?off|co)\b/g], ["HJ", /\b(?:hi ?-?jack|hj|mp|middle position)\b/g],
  ["UTG", /\b(?:lo ?-?jack|lj|under the gun|utg|early position|ep)\b/g]];
const POT = [["4-bet pot", /\b(?:4|four)[ -]?bet(?:s|ting)?(?: pots?)?\b/g], ["3-bet pot", /\b(?:3|three)[ -]?bet(?:s|ting)?(?: pots?)?\b/g], ["limped pot", /\blimp(?:s|ed|er|ers|ing)?(?: pots?)?\b/g], ["raised pot", /\b(?:single[ -]raised(?: pots?)?|raised pots?|srp)\b/g]];
const LOOK = [["ace", /\b(?:ace|a)[ -]?high\b/g], ["king", /\b(?:king|k)[ -]?high\b/g], ["mid", /\b(?:queen|q|jack|j)[ -]?high\b/g], ["low", /\b(?:(?:ten|t|10|nine|9|eight|8|seven|7|six|6)[ -]?high|low(?: boards?| flops?)?)\b/g],
  ["rainbow", /\b(?:rainbow|three suits)\b/g], ["two-tone", /\b(?:two|2)[ -]?(?:tone|suits?|suited)\b/g], ["monotone", /\b(?:mono(?:tone)?|one suit|all one suit)\b/g], ["paired", /\b(?:paired|trips board)\b/g], ["connected", /\b(?:connected|straighty)\b/g], ["dry", /\bdry\b/g]];
const FILL = new Set("a an the vs v versus against on in with and or of for from to at is are flop flops board boards pot pots spot raise raises raised open opens opening call calls called bet bets facing face hand hands bb i my me when what does do how who".split(" "));

/**
 * {ranks: [12, 5, 0] high first or null, board: exact cards or null, looks: [keys of FACETS], seats: ["BTN", "BB"] in the order typed, pot, hand: class of a
 *  starting hand or null, stack, players, rest: words left over, any: whether anything but words was understood}
 */
export function read(text) {
  const o = { ranks: null, board: null, looks: [], seats: [], pot: null, hand: null, handSay: "", loose: false, stack: null, players: null, rest: [], any: false };
  let t = ` ${String(text).toLowerCase().replace(/[♣♦♥♠]/g, (x) => "cdhs"["♣♦♥♠".indexOf(x)]).replace(/[,;.()/]+/g, " ").replace(/\s+/g, " ")} `;
  // Stacks before seats: "40 bb" is no big blind.
  t = t.replace(/\b(\d{2,3}) ?(?:bb|big blinds|blinds)\b(?! ?(?:vs|v)\b)/, (_, n) => ((o.stack = Math.max(10, Math.min(200, +n))), " "));
  t = t.replace(/\b([678]) ?-?(?:max|seats?|players?|handed)\b/, (_, n) => ((o.players = +n), " ")).replace(/\bheads[ -]?up\b/, () => ((o.players = 2), " "));
  // Cards written with a space between them, and as they stand on their face.
  t = t.replace(/\b(?:(?:10|[2-9tjqka])[cdhs][ -]?){3}(?=\s)/g, (x) => { const b = parse(x.replace(/-/g, "").trim()); if (b?.length !== 3) return x; o.board = b; return " "; });
  for (const [k, re] of LOOK) t = t.replace(re, () => (o.looks.includes(k) || o.looks.push(k), " "));
  for (const [k, re] of POT) t = t.replace(re, () => ((o.pot ??= k), " "));
  const found = [];
  for (const [k, re] of SEAT) t = t.replace(re, (x, at) => (found.push([at, k]), " ".repeat(x.length)));
  o.seats = [...new Set(found.sort((a, b) => a[0] - b[0]).map((x) => x[1]))];
  const at = (s) => [...s].map((c) => RANKS.indexOf(c.toUpperCase()));
  for (const w of t.trim().split(/\s+/).filter(Boolean)) {
    const x = w.replace(/10/g, "t");
    const three = /^([2-9tjqka])-?([2-9tjqka])-?([2-9tjqka])(r|tt|m)?$/.exec(x);
    const two = /^([2-9tjqka])([2-9tjqka])(s|o)?$/.exec(x);
    if (three && !o.ranks) {
      o.ranks = at(three.slice(1, 4).join("")).sort((a, b) => b - a);
      const k = { r: "rainbow", tt: "two-tone", m: "monotone" }[three[4]];
      if (k && !o.looks.includes(k)) o.looks.push(k);
    } else if (two && o.hand === null && !(two[1] === two[2] && two[3])) {
      const [a, b] = at(two[1] + two[2]);
      o.hand = classOf(a * 4, b * 4 + (two[3] === "s" ? 0 : 1));
      o.loose = a !== b && !two[3]; // "AK": suited or not was not said
      o.handSay = two[1].toUpperCase() + two[2].toUpperCase() + (two[3] || "");
    } else if (!FILL.has(w)) o.rest.push(w);
  }
  if (o.board) o.ranks = o.board.map(rank).sort((a, b) => b - a);
  o.any = !!(o.ranks || o.looks.length || o.seats.length || o.pot || o.hand !== null || o.stack || o.players);
  return o;
}

/** What was understood, for the line over the results: "K72, rainbow, BTN, BB". */
export const heard = (o) => [o.board ? prettyAll(o.board) : o.ranks && o.ranks.map((r) => (RANKS[r] === "T" ? "10" : RANKS[r])).join(" "), ...o.looks.map((k) => FACETS.flatMap(([, l]) => l).find((x) => x[0] === k)[1].toLowerCase()), ...o.seats, o.pot, o.handSay, o.players && (o.players === 2 ? "heads-up" : `${o.players} seats`), o.stack && `${o.stack} bb`].filter(Boolean).join(", ");

const cards = (x) => (x.cards ||= parse(x.board));
const sameRanks = (x, r) => cards(x).map(rank).sort((a, b) => b - a).join() === r.join();
/** Suits of two flops alike for one that was typed with its suits: the same card pairs up in the same way. */
const alike = (a, b) => {
  const sort = (l) => [...l].sort((p, q) => rank(q) - rank(p) || p - q);
  const pat = (l) => { const s = sort(l).map(suit); return s.map((x) => s.indexOf(x)).join(); };
  return pat(a) === pat(b);
};
/** The pots, those a player meets most first: [{match, who, pot_type, note, depth, seats: names, list}]. */
export function potsOf(ix) {
  const by = new Map();
  for (const x of ix) if (!x.live) by.has(x.match) ? by.get(x.match).list.push(x) : by.set(x.match, { match: x.match, who: x.who, pot_type: x.pot_type, note: x.note || "", depth: x.depth || 100, players: x.players || 6, line: x.line, seats: x.who.split(" vs "), names: x.seats.map((s) => seatsOf(x)[s]), list: [x] });
  const kind = (p) => ["raised pot", "3-bet pot", "limped pot", "4-bet pot"].indexOf(p.pot_type) + 1 || 9;
  return [...by.values()].sort((a, b) => !!a.note - !!b.note || (a.depth !== 100) - (b.depth !== 100) || kind(a) - kind(b) || b.list.length - a.list.length);
}
export const potName = (p) => `${p.who}, ${p.pot_type}${p.depth === 100 ? "" : `, ${p.depth} bb`}${p.note ? `, ${p.note}` : ""}`;

/** The typed flop as three cards, to measure how far others are from it. */
function sample(o) {
  if (o.board) return o.board;
  const suits = o.looks.includes("monotone") ? [0, 0, 0] : o.looks.includes("two-tone") ? [0, 1, 0] : [0, 1, 2];
  return o.ranks.map((r, i) => r * 4 + suits[i]);
}
/**
 * Stored flops: {flops: [{x, p}], more: [{p, tex, n}] a pot's list with these filters, miss: "" or the pot in which the typed flop is not stored, near: [{x, p}]}
 */
export function findFlops(o, ix, most = 6) {
  const none = { flops: [], more: [], miss: null, near: [] };
  if (!o.ranks && !o.looks.length && !(o.seats.length > 1 || o.pot)) return none;
  const pots = potsOf(ix).filter((p) => o.seats.slice(0, 2).every((s) => p.names.includes(s)) && (!o.pot || p.pot_type === o.pot) && (!o.stack || p.depth === o.stack));
  if (o.seats.length > 2 || !pots.length) return none;
  if (!o.ranks) return { ...none, more: pots.map((p) => ({ p, tex: o.looks, n: p.list.filter((x) => fitsFacets(cards(x), o.looks)).length })).filter((x) => x.n).slice(0, 4) };
  const fits = (x) => sameRanks(x, o.ranks) && fitsFacets(cards(x), o.looks) && (!o.board || alike(cards(x), o.board));
  const flops = pots.flatMap((p) => p.list.filter(fits).map((x) => ({ x, p })));
  if (flops.length) return { ...none, flops: flops.slice(0, most) };
  const p = pots[0];
  const want = sample(o);
  return { ...none, miss: p, near: p.list.map((x) => [flopDistance(want, cards(x)), x]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, x]) => ({ x, p })) };
}

/** Lines before the flop, with "R" for the chart's own size: [{name, line, players}]. */
export function findSpots(o, seats = 6) {
  if (!o.seats.length && o.hand === null) return [];
  if (o.seats.length > 2 || o.ranks || o.looks.length) return [];
  const n = o.players || seats;
  const names = SEATS[n].map((s) => (n > 6 && s === "LJ" ? "UTG" : n > 6 && s === "UTG" ? "" : s)); // what was typed as UTG or LJ is the lojack, which has the chart
  const turn = order(n);
  const at = (s) => turn.findIndex((i) => names[i] === s);
  const say = (i) => SEATS[n][turn[i]];
  const f = (k) => Array(Math.max(0, k)).fill("f");
  const open = (a) => ({ name: `${say(a)} open`, line: f(a) });
  const face = (a, b) => ({ name: `${say(b)} vs ${say(a)} open`, line: [...f(a), "R", ...f(b - a - 1)] });
  const three = (a, b) => ({ name: `${say(a)} vs ${say(b)} 3-bet`, line: [...f(a), "R", ...f(b - a - 1), "R", ...f(n - 1 - b)] });
  const four = (a, b) => ({ name: `${say(b)} vs ${say(a)} 4-bet`, line: [...three(a, b).line, "R"] });
  const limp = (a, b) => ({ name: `${say(b)} vs ${say(a)} limp`, line: [...f(a), "c", ...f(b - a - 1)] });
  const last = n - 1;
  const all = o.seats.length ? o.seats.map(at).filter((i) => i >= 0) : [at("BTN")];
  if (all.length < (o.seats.length || 1)) return [];
  const [a, b] = all.length > 1 ? [...all].sort((x, y) => x - y) : all[0] === last ? [at("BTN"), last] : [all[0], null];
  let out;
  if (b === null) out = o.pot === "3-bet pot" || o.pot === "4-bet pot" ? (a < last ? [o.pot[0] === "3" ? three(a, last) : four(a, last)] : []) : [open(a), three(a, last)];
  else out = o.pot === "3-bet pot" ? [three(a, b)] : o.pot === "4-bet pot" ? [four(a, b)] : o.pot === "limped pot" ? [limp(a, b)] : all.length > 1 ? [face(a, b), three(a, b), open(a)] : [face(a, b), three(a, b)];
  return out.map((x) => ({ ...x, players: n, stack: o.stack || 100 }));
}

/** Pages and spots by the words in them. l: [{name, find}] */
export const byWords = (text, l) => {
  const words = String(text).toLowerCase().split(/[\s,]+/).filter(Boolean);
  return words.length ? l.filter((x) => { const all = `${x.name} ${x.sub || ""} ${x.find || ""}`.toLowerCase(); return words.every((w) => all.includes(w)); }) : [];
};
