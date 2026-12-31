// The ideas the tutor teaches, in one table: what players call them, the lesson and the drills that go with each.
// Plan, quiz and memory all speak about these, so an idea has the same name everywhere. `name` is plain words, `term` what poker
// players call it, shown beside the name where there is room to learn it. Pure data.

import { isCrowd } from "./crowd.js";

/**
 * Most specific first: the first one whose words fit wins. `drills` are ids from drills.js, the best one first. `then`: lessons that
 * go on with the same idea, in order; a plan gives the first one not read yet (lessonsOf).
 */
export const TOPICS = [
  { id: "four-bet", name: "pots raised three times", term: "4-bet pots", lesson: "threebetpots", drills: ["vs-4bet", "4bet-pots"], words: /\b4-?\s?bet|raised three times/ },
  { id: "facing-threebet", name: "facing a re-raise", term: "3-bet", lesson: "threebetpots", drills: ["vs-3bet"], words: /\b(facing|against|vs\.?|defend\w*|calling|versus)\s+(a |an |the )?(3-?\s?bets?|re-?raises?)(?!\s*pots?)|got (3-?\s?bet|reraised)/ },
  { id: "threebet-pots", name: "re-raised pots", term: "3-bet pots", lesson: "threebetpots", drills: ["3bet-pots"], words: /\b(3-?\s?bet(ted)?|re-?raised)\s*pots?/ },
  { id: "threebet", name: "re-raising before the flop", term: "3-bet", lesson: "threebet", drills: ["vs-open", "squeeze"], words: /\b3-?\s?bet|squeez|re-?raising|facing an? (open|raise)|cold.?call/ },
  { id: "limpers", name: "limpers and limped pots", lesson: "limped", drills: ["limpers", "live-pots", "mw-limp"], words: /\blimp/ },
  { id: "multiway", name: "three or more players", term: "multiway", lesson: "multi-bluff", drills: ["mw-bet", "mw-face", "mw-late", "mw-limp"], words: /multi-?\s?way|(three|four|several|many|more) (players|opponents)/ },
  { id: "blind-battle", name: "blind against blind", lesson: "blinds", drills: ["blinds"], words: /blind (vs\.?|against|versus|on) blind|\b(sb|bb) (vs\.?|against|versus) (sb|bb)\b|\bbvb\b/ },
  { id: "bb-defence", name: "big blind defence", lesson: "blinds", drills: ["bb-defend"], words: /big blind|\bbb\b|defend\w* (the |my )?blinds?/ },
  { id: "checkraise", name: "check-raises", lesson: "checkraise", drills: ["vs-raise"], words: /check-?\s?rais/ },
  { id: "turn-cards", name: "which turn cards to bet again", lesson: "turncard", drills: ["turn-barrel"], words: /\b(which|what|good|bad|high|low|scare)\b.{0,12}\b(turn cards?|turns?\b.{0,12}\bbarrel)|\bscare cards?\b|\bgive up\b.{0,16}\bturn/ },
  { id: "second-bet", name: "which hands call a second bet", lesson: "secondbet", drills: ["turn-defence"], words: /\bcall\w*\b.{0,16}\b(second bet|second barrel)|\b(second|top|low|bottom|middle) pair\b.{0,24}\bturn/ },
  { id: "thin-river", name: "betting medium hands on the river", term: "thin value", lesson: "thinriver", drills: ["river-bet"], words: /\bthin(ly)?\b|medium hands on the river/ },
  { id: "river-bluffs", name: "choosing river bluffs", lesson: "betterbluff", drills: ["river-bet"], words: /\bbluff(s|ing)?\b(?!-?\s?catch).{0,24}\briver|\briver\b.{0,8}\bbluff(s|ing)?\b(?!-?\s?catch)|\bmissed (flush |straight )?draws?/ },
  { id: "late-sizes", name: "bet sizes on the turn and river", lesson: "howbig", drills: ["how-much", "turn-barrel"], words: /\b(how (big|much)|(what|which) size)\b.{0,30}\bbet\w*\b.{0,20}\b(turn|river)|\bbet siz\w+\b.{0,20}\b(turn|river)|\b(turn|river) bet siz/ },
  { id: "river-price", name: "calling the river by the price", lesson: "rivercall", drills: ["river-call"], words: /\briver\b.{0,24}\b(price|size)|\b(price|size)\b.{0,24}\briver (call|bet)/ },
  { id: "turn-probe", name: "the turn after a checked flop", lesson: "quiet", then: ["checkedflop"], drills: ["turn-probe"], words: /\bprob(e|es|ing)\b|delayed|checked flop|flop (goes|went|was|is) check|checks? through/ },
  { id: "turn-defence", name: "facing a turn bet", lesson: "turndefence", then: ["secondbet"], drills: ["turn-defence"], words: /\b(facing|against|vs\.?|call\w*|fold\w* to|defend\w*)\b.{0,16}\b(turn|barrels?|second bet)/ },
  { id: "turn-barrel", name: "betting again on the turn", term: "second barrel", lesson: "turn", then: ["turncard"], drills: ["turn-barrel"], words: /barrel|second bet|\bturns?\b(?! out)/ },
  { id: "river-call", name: "calling river bets", term: "bluff-catching", lesson: "river", then: ["rivercall"], drills: ["river-call"], words: /bluff-?\s?catch|hero call|blockers?\b|\b(facing|call\w*|fold\w*|defend\w*)\b.{0,16}\briver/ },
  { id: "river-bet", name: "river value and bluffs", lesson: "bluffs", then: ["betterbluff", "thinvalue", "thinriver"], drills: ["river-bet"], words: /\brivers?\b|thin value|value bet/ },
  { id: "sizing", name: "bet sizes", lesson: "sizing", then: ["howbig"], drills: ["how-much", "turn-barrel"], words: /\bsiz(e|es|ing)\b|how (big|much) (to|should i) bet/ },
  { id: "facing-cbet", name: "facing a flop bet", term: "c-bet", lesson: "facing", drills: ["vs-cbet"], words: /\b(facing|against|vs\.?|call\w*|fold\w* to|defend\w*)\b.{0,16}\b(c-?\s?bets?|flop|continuation)/ },
  { id: "cbet", name: "betting the flop after you raised", term: "c-bet", lesson: "cbet", drills: ["cbet-ip", "cbet-oop"], words: /\bc-?\s?bet|continuation bet|\bflops?\b(?! helps)/ },
  { id: "advantage", name: "whose hands the flop helps", term: "range advantage", lesson: "advantage", drills: ["cbet-ip", "cbet-oop"], words: /(range|nut) advantage|hands the flop helps/ },
  { id: "odds", name: "pot odds", lesson: "odds", drills: ["vs-cbet", "river-call"], words: /\bodds\b|\bmdf\b|\bprice\b|minimum defen/ },
  { id: "draws", name: "playing draws", lesson: "draws", drills: ["draws"], words: /\bdraws?\b|semi-?\s?bluff|gutshot|open-?\s?ended/ },
  { id: "equity", name: "equity and outs", lesson: "equity", drills: ["vs-cbet"], words: /\bequity\b|\bouts\b/ },
  { id: "short", name: "short stacks", lesson: null, drills: ["short"], words: /short.?stack|\bshov|\bjam|push.?fold|\b(20|40) ?bb\b/ },
  { id: "opening", name: "opening the pot", lesson: "position", drills: ["open"], words: /\bopen(s|ing|ed)?\b|first in|\brfi\b|\bsteal|position/ },
  { id: "ranges", name: "thinking in ranges", lesson: "ranges", drills: ["open", "bb-defend"], words: /\branges?\b|preflop|before the flop/ },
];
export const topic = (id) => TOPICS.find((t) => t.id === id) || null;
/** The idea a sentence is about, or null. */
export const topicOf = (text) => {
  const t = String(text || "").toLowerCase()
    .replace(/\b(20|40)\s?bb\b/g, " short stack ").replace(/\d\s?bb\b/g, " ") // amounts, not the big blind
    .replace(/(\bsb |blind )?\b(vs\.?|against|versus) (the )?(bb|big blind)\b/g, (m, own) => (own ? m : " ")); // the opponent, not the player
  return TOPICS.find((x) => x.words.test(t)) || null;
};
/** The lessons on an idea, the first one first. */
export const lessonsOf = (t) => [t?.lesson, ...(t?.then || [])].filter(Boolean);
const HOME = { "turn-barrel": "turn-barrel", "how-much": "turn-barrel", "turn-defence": "turn-defence", "mw-limp": "multiway", "vs-open": "threebet", squeeze: "threebet", "river-bet": "river-bet", "cbet-ip": "cbet", "cbet-oop": "cbet", "vs-cbet": "facing-cbet", "river-call": "river-call", "river-catch": "river-call", "river-bluff": "river-bet", "river-thin": "river-bet", "turn-again": "turn-barrel", open: "opening", "bb-defend": "bb-defence" };
export const topicOfDrill = (id) => topic(HOME[id]) || TOPICS.find((t) => t.drills[0] === id) || TOPICS.find((t) => t.drills.includes(id)) || null;

/** The idea behind a situation of the map in Progress (skills.js), for a goal chosen there. */
export function topicOfSituation(s) {
  if (!s) return null;
  if (!s.street) return topic({ open: "opening", bb: "bb-defence", vsopen: "threebet", squeeze: "threebet", limpers: "limpers", vs3bet: "facing-threebet", vs4bet: "four-bet" }[s.spot]);
  if (s.pot === "multi") return topic("multiway");
  if (s.pot === "3bet") return topic("threebet-pots");
  if (s.pot === "4bet") return topic("four-bet");
  return topic([["cbet", "facing-cbet"], ["turn-barrel", "turn-defence"], ["river-bet", "river-call"]][Math.min(s.street, 3) - 1][+(s.act === "face")]);
}

/** The idea behind a stored answer or a decision: from its drill, or else from the street and whether a bet is faced. */
export function topicOfSpot(x) {
  const known = topicOfDrill(x?.drill || x?.d);
  if (known || !x) return known;
  const street = x.street ?? x.s ?? 0;
  const facing = x.toCall !== undefined ? x.toCall > 0.001 : (x.acts || []).some((a) => (a.t || a[0]) === "f");
  if (street && isCrowd({ s: street, k: x.key || x.k, n: x.title || x.n })) return topic("multiway");
  if (!street) {
    const ups = String(x.key || x.k || "").split("|")[1]?.split(" ").filter((t) => /^[ra]/.test(t)).length || 0;
    return topic(["opening", x.hero?.seat === 1 || x.p === "BB" ? "bb-defence" : "threebet", "facing-threebet", "four-bet"][Math.min(ups, 3)]);
  }
  return topic([["cbet", "facing-cbet"], ["turn-barrel", "turn-defence"], ["river-bet", "river-call"]][Math.min(street, 3) - 1][+facing]);
}
