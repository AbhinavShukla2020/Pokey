// The reason under an answer the way a coach says it at the table: what the hand is here, what the others hold, what a bet or
// a call does, and why that settles it. No percentages; a price only where the price is the reason, as people say it aloud.
// The figures behind it are in why() (because.js, preflop-why.js) and stand under "The numbers".
//
//   plain(d, i) -> {text, tip} or null where nothing can be said (then the page shows the figures as before)
//
// Every sentence is a claim about this very decision, made from the same solution as the figures, and only when it passes the
// limits in SAY. test/tutor/plain-claims.mjs works each one out again; a sentence it does not know fails.
import { SEVERAL_SAY, aloneSay, tsolverPre } from "./trust.js";
import { TURNED_SAY, levelOf, needsPlay, sayUp, threeBetOf } from "./bb-exact.js";
import { closeness, openOf, openSay, tooClose, turnedSay } from "./close-opens.js";
import { under, verdict } from "./honest.js";
import { bb, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, classOf, className, rank, read, suit } from "./cards.js";
import { aloneOf, deepSay, fair, gradedOthers, isHint, HINT_SAY, isShut, shutSay, AGREE_SAY, agreed, voted, byPrice, counts, grade, isAggro, kindOf, lateOpen, mainOf, margin, price, rangesSay, slight, turnDoubt, TURN_SAYS, agreeSay, isLate } from "./model.js";
import { lookOf } from "./habits.js";
import { STAY, WORTH, because, helps, rulesFor } from "./because.js";
import { becausePre, beside, standardMix } from "./preflop-why.js";
import { RULE, standing } from "./tsolver.js";
import { modelLimper } from "./tutor-facts.js";
import { told } from "./told.js";
import { sizeMark, sizeWhy } from "./size-mark.js";
import { strength } from "./dealer.js";
import { moved } from "./why-parts.js";
import { next as beyond } from "./neighbour.js";
import { adviceOf, factsOf, isOff } from "./low-stakes.js";
import { allDraws, bare, blocks, cardName, kindOfAll, passes, seatsSay } from "./telling.js";

/** From which share on a word is used. The words of plain-claims.mjs follow these, with a point or so of room. */
export const SAY = { nearlyAll: 0.85, most: 0.6, half: 0.4, few: 0.15, some: 0.12, eg: 0.04, does: 0.5, better: 0.4, already: 0.25, chance: 0.2, many: 0.35, weak: 0.25, tight: 0.22, wide: 0.35, kicker: 0.6, share: 0.12 };

/** From here on it is "mostly": a word that 51 in 100 do not carry. */
const CLEAR = 0.55;
const most = (x) => (x >= CLEAR ? "most" : "at least half");

const W = (l) => sum(l.map((x) => x[1]));
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const join = (l) => l.filter(Boolean).join(" ");
const ING = { fold: "folding", check: "checking", call: "calling", raise: "raising" };
const ing = (a) => (a.t === "b" ? "betting" : ING[kindOf(a)]);

/** "about one time in five": how often a call has to win, as it is said at the table. */
export const TIMES = [[0.05, "one time in twenty"], [0.1, "one time in ten"], [0.125, "one time in eight"], [1 / 6, "one time in six"], [0.2, "one time in five"], [0.25, "one time in four"], [0.3, "three times in ten"], [1 / 3, "one time in three"], [0.4, "two times in five"], [0.5, "half the time"], [0.6, "three times in five"], [2 / 3, "two times in three"], [0.75, "three times in four"], [0.8, "four times in five"], [0.9, "nine times in ten"]];
export function times(x) {
  const [y, word] = TIMES.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));
  return `${Math.abs(x / y - 1) < 0.06 ? "about" : x > y ? "a little more than" : x < 0.8 * y ? "less than" : "a little less than"} ${word}`;
}
export const priced = (d) => `You put in ${bb(d.toCall)} bb to win ${bb(price(d).win)} bb, so you need to win ${times(price(d).need)}`;

/* ---------- hands by name ---------- */

const A = { flush: "a flush", straight: "a straight", set: "a set", "full house": "a full house", quads: "four of a kind", "straight flush": "a straight flush", "flush draw": "a flush draw", "straight draw": "a straight draw", gutshot: "a gutshot" };
const SIZED = Object.fromEntries(["flush", "straight", "set", "full house"].map((k) => [k, k === "straight" ? ["lower straight", "higher straight"] : [`smaller ${k}`, `bigger ${k}`]]));
export const draw = (r) => r.draws.find((x) => x.k !== "backdoor")?.k;
/** What a hand is called as an example: "K9", "77", or "a set" where the board makes it. A hand that draws has both names, "K9" and "a flush draw". */
function called(c, d, better) {
  const board = d.board;
  const r = read(COMBOS[c], board);
  // "Worse hands like a flush" beside a flush of one's own: which of the two is bigger has to be said.
  if (SIZED[r.cat] && read(d.hero.cards, board).cat === r.cat) return [{ say: `a ${SIZED[r.cat][better ? 1 : 0]}`, cat: r.cat }];
  if (A[r.cat]) return [{ say: A[r.cat], cat: r.cat }];
  const [x, y] = COMBOS[c].map(rank).sort((a, b) => b - a);
  const k = !better && r.group < 2 && draw(r); // "better hands like a gutshot" would puzzle: its high card is what is better
  return [{ say: RANKS[x] + RANKS[y], cat: r.cat, draw: k }, k && { say: A[k], cat: k }].filter(Boolean);
}
/** " like K9 or a flush draw": the commonest hands of `list` that mostly do what the list does (`from`: all of them), or "". */
function like(list, from, d, better, pays = null) {
  const count = (l) => {
    const by = new Map();
    for (const [c, w] of l) for (const n of called(c, d, better)) {
      const e = by.get(n.say) || { ...n, w: 0, drawing: {} };
      e.w += w;
      if (n.draw) e.drawing[n.draw] = (e.drawing[n.draw] || 0) + w;
      by.set(n.say, e);
    }
    return by;
  };
  const all = count(from);
  const total = W(list);
  // `pays`: what each hand brings. Then a name has to bring a fair part of that too, however common the hand is.
  const [brings, sum_] = pays ? [count(pays), W(pays)] : [];
  const l = [...count(list).values()].filter((x) => x.w >= SAY.eg * total && x.w >= SAY.does * all.get(x.say).w && (!pays || (brings.get(x.say)?.w || 0) / sum_ >= SAY.eg)).sort((a, b) => b.w - a.w);
  if (!l.length) return "";
  // "KJ or a gutshot" names one thing twice where KJ is the gutshot.
  const twice = (x, y) => (x.drawing[y.cat] || 0) > 0.5 * x.w;
  const more = l.slice(1).filter((x) => !twice(x, l[0]) && !twice(l[0], x));
  const two = more.find((x) => x.cat !== l[0].cat && x.w > 0.4 * l[0].w) || more[0];
  return ` like ${[l[0], two].filter(Boolean).map((x) => x.say).sort((a, b) => /^a |^four/.test(a) - /^a |^four/.test(b)).join(" or ")}`;
}

/** The player's own hand: [words, whether it is a plural]. */
export function own(d) {
  const r = read(d.hero.cards, d.board);
  const dr = draw(r);
  const word = dr === "flush draw" && r.draws.some((x) => x.k === "straight draw") ? "flush and straight draw" : { "flush draw": "flush draw", "straight draw": "straight draw", gutshot: "gutshot" }[dr];
  const plus = word ? ` with a ${word}` : "";
  if (/on the board|the board's|counterfeited/.test(r.text)) return ["your hand", false];
  if (r.cat === "no pair" || r.cat === "two overcards") return word ? [`your ${word}`, false] : r.cat === "two overcards" ? ["your two overcards", true] : [`your ${r.text}`, false];
  if (r.cat === "ace high") return [`your ace high${plus}`, false];
  if (/^pocket/.test(r.text)) return [`your ${r.text.split(",")[0]}${plus}`, true];
  if (r.cat === "top pair") return [`your top pair${plus || (/weak kicker/.test(r.text) ? " with a weak kicker" : "")}`, false];
  if (r.cat === "low pair") return [`your ${r.text === "bottom pair" ? "bottom pair" : "low pair"}${plus}`, false];
  return [`your ${{ "second pair": "second pair", overpair: "overpair", "two pair": "two pair", trips: "trips", set: "set", straight: "straight", flush: "flush", "full house": "full house", quads: "four of a kind", "straight flush": "straight flush" }[r.cat] || "hand"}${plus}`, r.cat === "trips"];
}
export const verb = ([, many], one, more) => (many ? more : one);

/* ---------- after the flop ---------- */

/** Does no hand at all beat this one on the cards that lie there? */
export function nuts(d) {
  const seen = new Set([...d.hero.cards, ...d.board]);
  const mine = strength([...d.hero.cards, ...d.board]);
  return COMBOS.every((h) => h.some((c) => seen.has(c)) || strength([...h, ...d.board]) <= mine);
}
const best1 = (d, m) => (m.beats > 0.98 && nuts(d) ? `the best hand there is ${m.river ? "here" : "right now"}` : "a hand that is nearly always the best one here");
/** Where the hand stands among all the other player can hold now. */
function stand(d, m, then = "") {
  const o = m.foe;
  const me = own(d);
  const s = cap(me[0]);
  const dr = !m.river && draw(read(d.hero.cards, d.board));
  const hold = d.toCall > 0 ? `the hands ${o} ${raised(d) ? "raises" : "bets"} here` : `${o}'s hands`;
  if (dr && m.beats < SAY.half) return `${s} ${verb(me, "is", "are")} behind for now, but ${hope(d, dr)}${then}.${m.equity >= 0.52 ? " By the end you win more often than not." : ""}`;
  const b = m.beats;
  if (b > 0.98 && nuts(d)) return `No hand beats ${me[0]} ${m.river ? "here" : "right now"}${then}.`;
  if (b >= SAY.nearlyAll) return `${s} ${verb(me, "beats", "beat")} almost all of ${hold}${then}.`;
  if (b >= SAY.most) return `${s} ${verb(me, "is", "are")} ahead of most of ${hold}${then}.`;
  if (b >= SAY.half) return `${s} ${verb(me, "beats", "beat")} about half of ${hold}${then || (dr === "flush draw" && unmade(d, m) ? `, and ${hope(d, dr)}` : "")}.`;
  if (b >= SAY.few) return `${s} ${verb(me, "is", "are")} behind most of ${hold}${then}.`;
  return `${s} ${verb(me, "beats", "beat")} almost none of ${hold}${then}.`;
}
/** What a draw waits for. */
export function hope(d, dr) {
  const all = dr === "flush draw" ? allDraws(d) : null;
  const more = all && (all.straight || all.gutshot) ? `, and ${straightBy(d) || (all.straight ? "other cards make" : "another card makes")} a straight` : "";
  return `${single(d, dr, all?.best)}${more}`;
}
/** "a five or a ten makes": the ranks that give the hand a straight of its own, by name, or "" where they are none or too many to look out for. */
function straightBy(d) {
  const ranks = (l) => new Set(l.flatMap((c) => (rank(c) === 12 ? [12, -1] : [rank(c)])));
  const top = (set) => { for (let t = 12; t >= 3; t--) if ([0, 1, 2, 3, 4].every((k) => set.has(t - k))) return t; return -1; };
  const [all, board] = [ranks([...d.hero.cards, ...d.board]), ranks(d.board)];
  const l = RANK.map((_, x) => x).filter((x) => {
    const plus = x === 12 ? [12, -1] : [x];
    const t = top(new Set([...all, ...plus]));
    return !all.has(x) && t > top(all) && t > top(new Set([...board, ...plus]));
  });
  return l.length === 1 || l.length === 2 ? `${l.map((x) => `${x === 6 || x === 12 ? "an" : "a"} ${RANK[x]}`).join(" or ")} makes` : "";
}
const single = (d, dr, best) => (dr !== "flush draw" && straightBy(d) ? `${straightBy(d)} a straight` : dr === "gutshot" ? "the right card makes a straight" : dr === "flush draw" ? `another ${["club", "diamond", "heart", "spade"][flushSuit(d)]} makes ${best ? "the best" : "a"} flush` : "the next card can make a straight");
const flushSuit = (d) => [0, 1, 2, 3].find((s) => [...d.hero.cards, ...d.board].filter((c) => suit(c) === s).length === 4 && d.hero.cards.some((c) => suit(c) === s));
const raised = (d) => d.seats[d.hero.seat].bet > 0.01;

/** Where nobody can say what is right: what the price and the hand say, as far as the other player's hands are known. */
function leaning(d, m) {
  const [e, n] = [m.equity, m.need];
  const how = e > 2 * n || e > n + 0.25 ? "far more often than that" : e > n + 0.05 ? "more often than that" : e >= n - 0.05 ? "about that often" : e < 0.5 * n ? "far less often than that" : "less often than that";
  const to = e > n + 0.05 ? `That speaks ${m.later ? "against a fold" : "for a call"}, but take it as uncertain.` : e < n - 0.05 ? "That speaks for a fold, but take it as uncertain." : "So take this one as uncertain.";
  return `${priced(d)}. Against the hands the solver expects, you win ${how}${m.later ? " if nobody bets again" : ""}. ${to}`;
}
const FULL = new Set(["full house", "quads", "straight flush"]);
/** Shares of what the other player holds: two pair or better, top pair, lower pairs, and the rest with or without a draw. */
function shares(list, board) {
  const t = { full: 0, big: 0, top: 0, weak: 0 };
  const all = W(list);
  for (const [c, w] of list) {
    const { group: g, cat } = read(COMBOS[c], board);
    if (FULL.has(cat) && g >= 7) t.full += w / all; // the nut flush has the highest group too, and loses to a full house
    if (g >= 5) t.big += w / all;
    else if (g === 4) t.top += w / all;
    else if (g < 2) t.weak += w / all;
  }
  return t;
}
/** What it means that they bet: how often they have done so, and with what. */
function story(d, m) {
  const o = m.foe;
  const s = shares(m.theirs, d.board);
  const foe = 1 - d.view.player;
  const streets = new Set((d.trail || []).filter((x) => x.a && x.p === foe && isAggro(x.a)).map((x) => x.street)).size;
  const did = raised(d) ? `${o} raises` : streets === 3 ? `${o} has bet every street` : streets === 2 ? `${o} has bet twice now` : `${o} bets`;
  // With three of a kind on the board everybody has that much, so "two pair or better" would say nothing.
  const trips = d.board.some((c) => d.board.filter((x) => rank(x) === rank(c)).length > 2);
  if (s.full >= CLEAR && !kindOfAll(m.theirs, d)) return `${did}, and that is mostly a full house or better.`;
  const one = kindOfAll(m.theirs, d);
  if (one) return `${did}, and that is mostly ${one}.`;
  if (!trips && s.big >= CLEAR) return `${did}, and that is mostly two pair or better.`;
  if (!trips && s.big + s.top >= SAY.most) return `${did}, and that is mostly top pair or better.`;
  const none = s.weak >= 0.5 && bare(m.theirs, d, m.over);
  if (none && !m.river && none.draw >= 0.6) return `${did}, and more than half of those hands have no pair yet, but most of those have a draw.`;
  if (none && read(d.hero.cards, d.board).group < 2 && none.over >= 0.75) return `${did} with many hands that have no pair${m.river ? "" : " yet"}, but most of even those beat ${own(d)[0]}.`;
  if (none) return `${did}, but more than half of those hands have no pair${m.river ? "" : " yet"}.`;
  if (s.weak >= SAY.weak) return `${did} with good hands here, but also with plenty that have no pair${m.river ? "" : " yet"}.`;
  if (s.weak >= SAY.some) return `${did}, mostly with a pair or better, but some of those hands have no pair${m.river ? "" : " yet"}.`;
  return `${did}, and nearly always with a pair or better.`;
}

/** What a bet does, from who stays and who folds. Says nothing about whether that is good. */
function effect(d, m, b) {
  if (!b || b.eq === null) return "";
  const what = b.a.allin ? "Going all-in" : b.a.t === "b" ? "A bet" : "A raise";
  const from = m.theirs;
  const worse = (l) => like(m.worse(l), m.worse(from), d);
  const better = (l) => like(m.over(l), m.over(from), d, true);
  const calls = b.beats >= 0.55 ? `${what} still gets called by worse hands${worse(b.stay)}` : b.beats <= 0.45 ? `${what} is mostly called by better hands${better(b.stay)}` : `${what} is called by better and worse hands about equally`;
  if (b.fold < SAY.few) return `${calls}, and ${m.foe} hardly ever folds.`;
  if (b.better >= SAY.better) return `${calls}${b.beats <= 0.45 ? ", but" : ", and"} it also makes better hands${better(b.folds)} fold.`;
  if (!m.river && m.beats >= 0.5 && b.foldEq >= 0.2 && b.better < SAY.already) return `${calls}, and some of the hands that fold would have beaten you by the end.`;
  if (m.river && b.better < SAY.already) return `${calls}, and what folds was mostly beaten already.`; // before the river they had cards to come
  return `${calls}.`;
}

/** Rules for the reasons whose usual rule is a sum. Each is true wherever its reason is given. */
const RULES = {
  price: { f: [["ask bet", "Facing a bet, do not ask how good your hand looks. Ask which worse hands would bet like this."]], c: [["cheap", "The smaller the bet, the less often you have to be right to call it."], ["not sure", "You do not need to be sure you are ahead to call. You need to be right often enough for the price."]] },
  later: { f: [["last bet", "Before you call, think one street ahead. A call you cannot follow up is often money thrown away."]] },
  implied: { c: [["win more", "A hand that can win a big pot later may pay a little too much now."]] },
  value: { r: [["name three", "Before you bet a good hand, name the worse hands that will call. If you can, bet."]] },
  thin: { r: [["name three", "Before you bet a good hand, name the worse hands that will call. If you can, bet."]] },
  raise: { r: [["raise for calls", "Before you raise, name worse hands that will pay. If you cannot, just call."]] },
  bluff: { r: [["who folds", "Before you bluff, name the better hands that will fold. If you cannot name any, do not bet."]] },
  semi: { r: [["two ways", "Bluff with hands that can win in two ways: they fold now, or you improve later."]] },
  neither: { x: [["what does it do", "Ask what a bet does. If mostly better hands call, and few better ones fold, check."]] },
  folds: { x: [["no fold", "You cannot bluff someone who is not folding. Name the hands that give up before you bet."]] },
  wait: { x: [["no danger", "Bet to stop hands that can catch up. When few of them do, there is no hurry."]] },
  grown: { x: [["street ahead", "Before you bet, think one street ahead. Ask whether worse hands still pay when you bet again on the next card."], ["weak kicker", "With a good pair and a weak kicker you often win small pots and lose big ones. Keep the pot small when you can."]] },
  noEdge: { x: [["what does it do", "Before you bet because you are ahead, ask who calls and how many of them can still catch up."]] },
  clear: { c: [["not sure", "You do not need to be sure you are ahead to call. You need to be right often enough for the price."]], r: [["not sure", "You do not need to be sure you are ahead to call. You need to be right often enough for the price."]], f: [["ask bet", "Facing a bet, do not ask how good your hand looks. Ask which worse hands would bet like this."]] },
  rake: { f: [["rake", "When a call only just breaks even, the house's cut makes it a fold."]] },
};
/** More rules that hold wherever one of the common reasons is given, so that a player does not read the same one every few hands. Each asks for something of its own; `told()` picks the one not read for longest. */
function besides(d, x, up = x.top) {
  const m = d.meet;
  const b = m.bets[up];
  const k = kindOf(d.acts[x.top]);
  const made = read(d.hero.cards, d.board);
  const close = ["same", "lean"].includes(x.code) && !x.late;
  if (d.toCall > 0 && k === "fold" && ["price", "later", "clear"].includes(x.code)) return [
    x.code === "later" && ["whole hand", "A good price for one bet is not a good price for the whole hand. Ask how many bets your hand can stand."],
    x.code === "later" && !m.last && ["act first", "When you act first, you decide on every later street before you see what they do. Call with fewer hands there."],
    x.code !== "later" && ["paid already", "What you have put in belongs to the pot now. Ask only what this call costs and how often it wins."],
    x.code !== "later" && ["curious", "Do not pay to see what they had. Once you fold, this hand costs you nothing more."],
    x.code !== "later" && !m.river && ["every street", "A small call on every street adds up. With a hand that seldom wins, stop at the first bet."],
    x.code !== "later" && m.river && ["no card left", "On the river no card can save your hand any more. A call wins only against the bluffs and weaker hands they bet."]];
  if (d.toCall > 0 && k === "call" && !close) {
    const dr = !m.river && draw(made);
    if (["callOnly", "keep"].includes(x.code)) return [
      ["good not raise", "Good enough to call and good enough to raise are two different questions. Ask the second one only about the hands that go on."],
      W(m.behind) >= 0.15 * W(m.theirs) && ["bluffs in", "A call keeps the bluffs in the pot. A raise lets those hands go for free."],
      !m.river && ["reopen", "When you raise, they can raise again, and a hand that was a good call may have to fold."]];
    if (x.code === "price" && dr && m.beats < m.need) return [
      made.draws.some((y) => y.k === "flush draw") && made.group < 2 && ["nine cards", "Nine cards make your flush. The next card brings one of them about one time in five."],
      ["best draw", "Two draws with the same number of cards are not equal. The one that makes the best hand wins more when it gets there."]];
    if (x.code === "price") return [
      ["fold every time", "If you fold every time they bet, they can bet anything. The price tells you which hands have to stay."],
      m.river && m.beats < 0.6 && ["what missed", "Before you call on the river, name the hands that missed. Without any of those, who would you beat?"],
      !m.river && m.beats >= 0.3 && ["one street", "You call one bet, not the whole hand. On the next card you may still let it go."]];
    return [];
  }
  if (b && d.toCall > 0 && k === "raise" && !close) {
    if (x.code === "raise") return [
      b.beats >= 0.65 && ["raise pays twice", "A call lets them stop betting. With a strong hand, raise while worse hands still want to pay."],
      !m.river && b.eq >= 0.6 && ["raise before", "The next card can beat you or scare them off. With a strong hand, raise before it comes."],
      m.river && ["river raise", "On the river fewer worse hands call a raise than call a bet. Raise only when you can name some."],
      d.street === 1 && b.eq >= 0.7 && ["two bets go", "To play for the whole stack with your best hands, start early. One big bet on the river seldom does it."]];
    if (["semi", "bluff"].includes(x.code)) return [
      !m.river && draw(made) && ["fewer folds", "When a card can still save you, a bluff does not need as many folds as its price says."],
      !m.river && ["next card plan", "Before you bluff, know the next card: which ones let you bet again, and which ones end it."]];
    return [];
  }
  if (!b || d.toCall > 0 || d.acts[up].t !== "b") return [];
  if (["value", "thin"].includes(x.code) || (close && b.aim === "value")) return [
    ["calls not folds", "A good hand earns from calls, not from folds. Think first about who pays you, and only then about who might fold."],
    m.beats >= 0.6 && ["how many better", "A better hand is always possible. Ask how many of them they really hold, not whether there is one."],
    !m.river && b.foldEq >= 0.2 && b.fold >= 0.2 && ["free card", "A check gives every hand behind yours a free card. Ask how many of them could catch up."]];
  if (["bluff", "semi"].includes(x.code) || (close && b.aim === "bluff")) return [
    b.fold < 0.95 && ["bluff price", "A bigger bluff has to work more often, but it also makes more hands fold. Ask which hands you need to fold, then pick the size."],
    !m.river && !close && draw(made) && ["fewer folds", "When a card can still save you, a bluff does not need as many folds as its price says."],
    !m.river && !close && ["next card plan", "Before you bluff, know the next card: which ones let you bet again, and which ones end it."],
    !m.river && draw(made) && ["not finished", "Prefer bluffs that can still get there. When they call, you are not finished."]];
  return [];
}
const NOBODY = [["nobody", "When the other player can hardly have anything, bet. You do not need a hand for that."]];
const AHEAD = [["count worse bets", "Before you fold to a bet, count the worse hands that bet the same way. If there are many, stay in."], ["scared", "A bet is not proof of a strong hand. Ask what else plays like this before you let a good one go."]];
const DRAW = [["draw price", "A draw does not have to be ahead to call. Ask what it costs, and how many cards help you."], ["draw not sure", "The bigger the bet, the better a draw has to be to call it. Look at the price first, then at your cards."]];
const MADE = [["two ways made", "A bet with a weak pair or a high card needs both: some better hands that fold, and a fair chance to win when you are called."]];
const FIGURE = /\d%|equity|Pot odds/;
/** What tips a close spot at a real table: the habit of the other player that the choice hangs on. [] where no single habit does. */
function tips(d, x) {
  const m = d.meet;
  const [a, b] = [x.top, x.alt].map((i) => d.acts[i] && kindOf(d.acts[i]));
  if (!a || !b || a === b) return [];
  const up = [x.top, x.alt].find((i) => isAggro(d.acts[i]));
  if (up === undefined) {
    if (![a, b].includes("fold")) return [];
    const dr = !m.river && draw(read(d.hero.cards, d.board));
    if (dr && m.beats < 0.2) return m.later ? [["tips draw", "When calling with a draw is close, what they pay you later tips it. Call someone who pays off big bets, fold to someone who gives up when the draw gets there."]] : [];
    return m.beats >= 0.1 ? [["tips call", "When calling and folding are close, how often they bluff tips it. Call someone who bluffs a lot, fold to someone who rarely does."]] : [];
  }
  const aim = m.bets[up]?.aim;
  const [bet, not] = [d.acts[up].t === "b" ? "bet" : "raise", { check: "check", call: "just call", fold: "fold" }[a === "raise" ? b : a]];
  if (aim === "value") return [["tips value", `When a ${bet} for value is close, how much they call tips it. ${cap(bet)} against someone who calls too much, ${not} against someone who only calls with better hands.`]];
  if (aim === "bluff") return [["tips bluff", `When a bluff is close, how often they fold tips it. Bluff someone who folds too much, ${not} against someone who hardly ever folds.`]];
  return [];
}
/** Does the note on low stakes, a line further down, say already how players with that habit are met? (low-stakes.js) */
const habitSaid = (d) => !isOff() && (d.habit ??= !!adviceOf(factsOf(d)));
/** What to look at in a close spot besides the other player: true of the bet or call named, and no word for one side of it. */
function looksAt(d, x) {
  const m = d.meet;
  const up = [x.top, x.alt].find((i) => d.acts[i] && isAggro(d.acts[i]));
  if (up === undefined) return [x.top, x.alt].some((i) => d.acts[i]?.t === "f") ? [["close cards", "When a call is close, look at your own cards. One that the other player needs for a strong hand makes calling a little better."]] : [];
  const b = m.bets[up];
  const it = d.acts[up].t === "b" ? "bet" : "raise";
  if (b?.aim === "value") return [[it === "bet" ? "name three" : "close value raise", `Before you ${it} a good hand, name the worse hands that will call. The more you find, the better the ${it}.`]];
  if (b?.aim === "bluff") return [[`close bluff ${it}`, `Before you ${it} as a bluff, name the better hands that will fold. The more you find, the better the ${it}.`], !m.river && ["close draw", "A bluff with a draw can win in two ways: they fold now, or you improve later. Without a draw only the folds are left."]].filter(Boolean);
  if (b && !m.river && b.foldEq >= 0.2 && b.fold >= 0.2) return [["close deny", `A hand that folds can no longer outdraw you. Ask how many of those that fold to a ${it} would have got there.`]];
  return [["close both", `Ask two things about a ${it}: which worse hands call it, and which better hands fold to it. With few of both, leave it.`]];
}
/** More for close calls, each for its own kind of spot. */
function closeRules(d, x) {
  const m = d.meet;
  const t = tips(d, x);
  const l = looksAt(d, x);
  if (t.length) return l.length && habitSaid(d) ? l : [...t, ...l];
  if ([x.top, x.alt].some((i) => isAggro(d.acts[i])) && !(d.toCall > 0) && m.last && !m.river) l.push(["close last", "When it is close and you act last, a check costs little and shows you the next card."]);
  return l;
}
/** Rules that only say how little it matters: the last choice, where nothing else fits. */
const EMPTY = /^(?:When two choices are worth the same|Where two choices are this close|When a solution is not sure|Not every choice has)/;
/** One rule without figures that fits the reason: those of because.js that need none, and the ones above. */
function rule(d, x, did, pass, said = "") {
  const near = ["same", "lean"].includes(x.code) && !x.late && tips(d, x).length ? closeRules(d, x) : [];
  let l = near.length ? near : x.deep && speaks(x.deep) ? [...rules(d, x.deep), ...(x.late ? [] : closeRules(d, x))] : rules(d, x);
  // Whoever has just folded a hand that should call is not told how much a big bet asks for: that would be one more reason to fold.
  if (did === "fold") l = l.filter(([id]) => !["draw not sure"].includes(id));
  if (endsBehind(d, x)) l = RULES.noEdge.x;
  if (x.code === "grown" && !anyOther(d, d.meet, d.meet.bets[x.alt])) l = l.filter(([id]) => id !== "weak kicker");
  const says = l.filter(([, t]) => !EMPTY.test(t));
  if (says.length) l = says;
  const three = threeRules(d, x).filter(([id]) => !SAME3[id]?.test(said)); // not what the words above have just said
  l = [...l, ...besides(d, x, ["same", "lean"].includes(x.code) ? [x.top, x.alt].find((j) => d.acts[j] && isAggro(d.acts[j])) ?? x.top : x.top).filter(Boolean)];
  if (three.length) l = [...three, ...l.slice(0, 2)];
  if (pass) l = [["let them bet", "A check gives nothing away. Once they have bet, you can still fold, call or raise, and you know more."], ...l];
  return told(d, `plain ${x.code}`, l.length ? l : [["reason odd", "Not every choice has a simple reason. Keep to the usual rule, and do not make up a story for one hand."]])[1];
}
/** "The smaller the bet" is said of bets up to half the pot, and "The bigger the bet" from three quarters on. */
export const betIs = (d) => ((of) => (of <= 0.51 ? "cheap" : of >= 0.74 ? "dear" : ""))(d.toCall / Math.max(0.01, price(d).win - d.toCall));
const sizedRule = (d, [id]) => id !== "cheap" || betIs(d) === "cheap";
const speaks = (y) => !["none", "raiseCosts"].includes(y.code);
function rules(d, x) {
  const k = { fold: "f", check: "x", call: "c", raise: "r" }[kindOf(d.acts[x.top])];
  const nobody = x.code === "bluff" && d.meet.bets[x.top]?.aim === "folds"; // nobody is left to call, so no hands need naming
  const good = x.code === "price" && k === "c" && d.meet.equity >= 0.55 && d.meet.beats >= 0.45; // no price to think about: the hand is simply ahead
  const drawing = x.code === "price" && k === "c" && !good && d.street < 3 && d.meet.beats < d.meet.need && draw(read(d.hero.cards, d.board));
  const missing = x.code === "price" && k === "f" && d.street < 3 && d.meet.beats < 0.3 && draw(read(d.hero.cards, d.board)); // what worse hands bet is not what a draw asks
  // River bluffs: which hands to pick for them, for that is what the choice is about once somebody will fold.
  const pick = x.code === "bluff" && !nobody && k === "r" && d.street === 3 && d.meet.equity < 0.15 ? [missedDraw(d) && ["missed", "A draw that missed wins nothing when the cards are shown. That makes it a better bluff than a hand that can still win."], ["no showdown", "On the river, bluff with hands that cannot win by checking, and check the ones that can."]].filter(Boolean) : [];
  return [...pick, ...(["same", "lean"].includes(x.code) && !x.late ? closeRules(d, x) : []), ...((drawing || missing ? DRAW : nobody ? NOBODY : good ? AHEAD : x.code === "semi" && k === "r" && !draw(read(d.hero.cards, d.board)) ? MADE : RULES[x.code]?.[k])?.filter((y) => !(d.toCall > 0) || sizedRule(d, y)) || []), ...(good || drawing || missing ? [] : rulesFor(d, x).map(([id, t]) => [id, t.replace(/ Here \S+ at the right size is worth [\d.]+ bb more than \S+\.$/, "")]).filter(([, t]) => !FIGURE.test(t)))];
}

/**
 * What a bet does for this hand, where the solution shows it: {text, tip}, or null. Every one is a count of the hands that go on or fold, never a comparison with a check.
 */
function works(d, b, act) {
  const m = d.meet;
  if (!b) return null;
  const [pay, stay] = [m.worse(b.stay), W(b.stay)];
  if (stay > 0 && W(pay) >= SAY.most * stay) return { text: `Most hands that stay in against the ${act} are worse than yours${eg(like(pay, m.worse(m.theirs), d))}, so they pay you.`, tip: `Before you ${act}, name the worse hands that stay in. If you can, the ${act} has a point.` };
  const [gone, over] = [m.over(b.folds), W(m.over(m.theirs))];
  if (over > 0 && W(gone) >= SAY.many * over) return { text: `Your ${act} makes many better hands fold${eg(like(gone, m.over(m.theirs), d, true))}.`, tip: `When few worse hands stay in, ask the other question: which better hands fold? If you can name some, the ${act} has a point.` };
  if (b.fold >= b.risk / (b.risk + d.pot)) return { text: `${m.foe} folds often enough to pay for the ${act}, whatever you hold.`, tip: `A ${act} needs no good hand when they fold often enough.` };
  return null;
}
const eg = (t) => t.replace(/^ like/, ", such as");
/**
 * Under "Bet: right" (size-view.js) the words are for the bet, whatever the solver does more often: betting is right, what it does for the hand, and only then what is wrong with the size.
 * `said`: the mark of the size there. Null where the usual words do that already. test/practice/right-bet.test.mjs reads some hundred of them.
 */
function rightBet(d, i, { sized: said, simple }, x) {
  const off = said === "wrong";
  const top = mainOf(d);
  const same = kindOf(d.acts[top]) === kindOf(d.acts[i]);
  if (!isAggro(d.acts[i]) || !(off ? simple || x?.code !== "size" || !same : !same)) return null;
  const act = d.acts[i].t === "b" ? "bet" : "raise";
  const mark = off ? sizeMark(d, i) : null;
  const all = d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t);
  const j = off && mark.best !== null ? mark.best : d.meet.bets[i] ? i : all.reduce((a, b) => (d.freq[b] > d.freq[a] ? b : a));
  const other = ing(d.acts[top]);
  const level = d.ev && (d.ev[top] - Math.max(...all.map((k) => d.ev[k]))) / Math.max(1, d.pot) < 0.01;
  const first = same ? `${cap(ing(d.acts[i]))} is right, only the size is wrong.` : `${cap(ing(d.acts[i]))} is right here, and so is ${other}${level ? ": they earn about the same" : `, which earns only a little more`}.${off ? " Only your size is wrong." : ""}`;
  const made = holds(d) || d.meet.beats >= SAY.half;
  const why = ((w) => (off && made && / folds often enough to pay /.test(w?.text) ? null : w))(works(d, d.meet.bets[j], act)); // a hand that has something is not bet for the folds
  const line = off && mark.best !== null ? sizeLine(d, mark.best, i) : null;
  const met = off && !line && mark.best !== null ? hit(d, d.meet, d.meet.bets[i], d.acts[mark.best].to < d.acts[i].to ? "big" : "small", i) : "";
  const size = !off ? "" : line ? join([line.text, line.more]) : mark.best === null ? "" : met ? "" : `No single reason stands out for the size: the solver simply wins more with the ${d.acts[mark.best].to < d.acts[i].to ? "smaller" : "bigger"} one.`;
  return { text: join(off ? [met ? first.replace(/\.$/, `: ${met}.`) : first, size, why?.text.replace(/against the (bet|raise) are/, mark.best === null ? "$&" : `against the ${d.acts[mark.best].to < d.acts[i].to ? "smaller" : "bigger"} $1 are`)] : [first, why?.text]), tip: line?.tip || why?.tip || "When two plays earn about the same, neither is a mistake. Put your effort into spots where one is clearly better.", code: off ? "size" : "same" };
}
function post(d, i, opt) {
  const x = because(d, i);
  const right = opt?.sized && d.street ? rightBet(d, i, opt, x) : null;
  if (right) return right;
  if (!x || x.code === "only") return null;
  const m = d.meet;
  const o = m.foe;
  const best = d.acts[x.top];
  const b = isAggro(best) ? m.bets[x.top] : m.bets[x.alt];
  // The player raised where a call or a fold is better, and the reason for that speaks of the call alone: then it is the raise that needs one.
  const up = d.toCall > 0 && isAggro(d.acts[i]) && !isAggro(best) && ["price", "rake", "later", "implied"].includes(x.code) && wrong(d, i, opt);
  const did = wrong(d, i, opt) ? kindOf(d.acts[i]) : ""; // what the player did, where it was wrong: the reason takes the thought behind it up
  let main = up ? raising(d, m, best, m.bets[i], d.ev[i]) : say(d, m, x, o, best, b, did, i);
  if (!main) return null;
  const known = up ? null : fromParts(d, m, x, best, main);
  if (known) main = known.text;
  // Nobody makes this bet, so the solution holds no answers to it. Its value still says one thing on the river: won half the time when called, a bet
  // brings in half the pot at least, whether they fold or not. One that brings in less is called by better hands more often than not.
  const beaten = !known && x.code === "none" && did === "raise" && best.t === "x" && m.river && !m.bets[i] && d.ev[i] < 0.45 * d.pot;
  if (beaten) main = join([stand(d, m), "When this bet is called, you are beaten more often than not.", m.last ? "So check and show your hand." : "So a bet gains nothing. Check."]);
  const near = ["lean", "same"].includes(x.code);
  const g = grade(d, i, opt);
  if (x.code === "size" && counts(g) && g.score === 100) main = fineSize(main);
  if (x.code === "size" && !counts(g)) main = main.replace(/^The right idea, but (?:too (?:big|small)|another size earns more with this hand)\.\s*/, ""); // not called wrong: sized() says how it stands
  // Folding and raising can be close and this size of raise a mistake all the same.
  // The best play in a size that is graded wrong: usually because() speaks about the size (x.code "size"), and where it does not, the verdict does.
  const whole = grade(d, i, { simple: true });
  const size = counts(g) && g.score < 100 && counts(whole) && whole.score === 100 && kindOf(d.acts[i]) === kindOf(best) && x.code !== "size" ? `This size is a mistake here, but ${d.acts[i].t === "b" ? "betting" : "raising"} itself is not.` : "";
  // A whole stack into a small pot is graded wrong as a play, not only as a size, though the best play is a bet too.
  const stack = !size && counts(g) && g.score < 100 && kindOf(d.acts[i]) === kindOf(best) && isAggro(best) && x.code !== "size" ? tooMuch(d, i, best) : "";
  const far = stack && / earns more\.$/.test(stack) && hit(d, m, m.bets[i], "big", i);
  if (far) {
    const y = m.bets[x.top];
    const pay = y && y.beats >= SAY.half && like(m.worse(y.stay), m.worse(m.theirs), d);
    const [how, line] = [stand(d, m), nextSay(d)];
    const l = [stack.replace(/ It risks .*$/, ""), `${cap(far)}.`, how, `A smaller ${best.t === "b" ? "bet" : "raise"} ${pay ? `gets paid by worse hands${pay}` : "earns more"}.`, line];
    return { text: join(l.join(" ").length > ROOM + 40 ? l.filter((s) => s !== how) : l), tip: told(d, "plain wrong size", sizeRules(d, m, i, "smaller"))[1], code: x.code };
  }
  const ruled = size || stack || (x.code === "noise" || (near && (!counts(g) || g.score === 100)) ? "" : verdict(d, i, opt));
  // Where only the size is wrong, a word against betting or raising itself would take that back, and make it long.
  // Where only the size is wrong, no word against betting itself: at most that this one gets too few folds.
  const near1 = SIZE_ONLY.exec(ruled);
  const met = near1 && hit(d, m, m.bets[i], { smaller: "big", bigger: "small" }[near1[2]] || "", i);
  if (met) {
    const how = stand(d, m);
    const l = [`This size is a mistake here: ${met}.`, how, near1[4] ? `${near1[1]} would be close.` : `${near1[1]} is fine${near1[3]}.`, nextSay(d)];
    return { text: join(l.join(" ").length > ROOM + 25 ? l.filter((s) => s !== how) : l), tip: told(d, "plain wrong size", sizeRules(d, m, i, near1[2]))[1], code: x.code };
  }
  const idea1 = stack || !did || !ruled || /, though/.test(ruled) ? "" : beaten ? "If you bet to get called by worse hands: when this bet is called, you are beaten more often than not." : thought(d, i, x, m, /^This size/.test(ruled));
  const slip = idea1 ? `${ruled} ${idea1}` : stack || /^This size is a mistake here\. /.test(ruled) ? ruled : under(ruled, missed(d, i, x, m, b));
  if (idea1) main = rest(d, m, main, idea1);
  // Another size of raise is fine or too close to call: then it is not every raise that goes wrong.
  if (x.code === "raiseCosts" && /^This size is a mistake/.test(slip)) main = / goes wrong: /.test(main) ? main.replace(/^.*goes wrong: ./, (s) => s.slice(-1).toUpperCase()) : stand(d, m);
  // A smaller one is fine: then it is this size that asks for too many folds, not every bet.
  if (/^This size is a mistake here\. A smaller/.test(slip) && m.bets[i]) main = main.replace(/So a bet needs folds, and (\S+) does not fold often enough/, "So a bet this big needs a lot of folds, and $1 does not fold that often").replace(/A raise would need a lot of folds, and (\S+) does not fold enough\./, "A raise this big needs a lot of folds, and $1 does not fold that often.");
  if (/^This size is a mistake here\. A smaller/.test(slip)) main = main.replace("A bluff gives that up: when it is called", "A bet this big gives that up: when it is called");
  if (/, though/.test(slip)) main = under(slip, main).slice(slip.length + 1);
  if (!ruled) {
    const other = sized(d, i, best, x, g);
    // Two sentences on what is not known leave no room for how the hand stands: the price says as much.
    if (other && x.code === "clear") main = main.replace(stand(d, m), "").trim();
    const how = near && !((g.anySize || g.under) && kindOf(d.acts[i]) !== kindOf(best)) ? level(d, i, x, best, g) : "";
    main = join([how, / too little to call |gets no grade/.test(how) || (known && how && how.length + other.length + main.length > 400) ? "" : other, main]); // one word on that is enough, and the grade says it too
  }
  // Close, and the solver's own play is not worth more: then nothing is drawn from it as if the other one were wrong.
  if (near && best.t === "x") main = main.replace(/ (?:So (?:check|a bet (?:gains nothing|only makes the pot bigger when you are behind|builds the pot against the wrong hands))|Check)\b[^.?!]*\.(?= Check\b[^.]*\.$|$)/, "").replace(/ Check\b[^.?!]*\.$/, "");
  // With a word on how close it is in front, a long reason goes without its last sentence, which only says to do what the solver does.
  if (near && main.split(/[.?!] /).length > 6) main = main.replace(/ (?:So check|Check|So bet|So call|So raise)\b[^.?!]*\.$/, "");
  // On a phone there is no room for everything: what the same hands do after a check goes first.
  if (known && slip.length + main.length > 400) main = main.replace(/ (?:If they stay|When worse hands stay|After a check), they [^.]*\./, "");
  // The answer to the player's idea comes first, and all of it with the note on low stakes has to stand on one phone screen.
  if (/^If you folded because you have nothing yet/.test(idea1) && !/^Your [^.]* behind for now, but/.test(main)) {
    const dr = draw(read(d.hero.cards, d.board)); // the cards that help are what the fold gave up
    const can = dr ? `When you are behind, you can still improve: ${hope(d, dr)}.` : "";
    main = join([can, main.replace(can, "").trim()]);
  }
  if (idea1) main = room(main, ROOM + (/^If you folded because you have nothing yet/.test(idea1) ? 35 : x.code === "later" && !nextSay(d) ? 65 : 0) - slip.length, stand(d, m)); // the cards that help stay in, and who bets again
  const said = join([slip, main]);
  // One idea about the hand as a whole, where it bears on the reason and there is room for it on a phone.
  const pass = !up && best.t === "x" && !/uncertain/.test(said) && !["size", "only", "none", "clear"].includes(x.code) ? passSay(d, m) : "";
  if (pass) main = main.replace(/ (?:Check and see what the next card brings|A check keeps the pot small and keeps you in the hand|So a bet gains nothing\. Check and keep the pot small)\.$/, "");
  const late = pass || up ? null : story2(d, m, x);
  const three = pass || late || up || / uncertain/.test(said) ? null : reraisedPot(d, m, x, b, did);
  const more = pass || late || three?.text || (up ? "" : idea(d, m, x, b, said));
  // Who holds the strong hands comes before the reason that rests on it; what to watch for comes after.
  const first = !!pass || !!late || (three ? three.first && !near : /very strong/.test(more) && !near);
  let body = /Folding throws|It throws/.test(slip) ? main.replace(/, so folding would give up .*?\./, ".") : main;
  if (/throws away the best hand there is/.test(slip)) body = body.replace(/^No hand beats [^.]*\.\s*/, ""); // said a moment ago
  if (three?.text) body = body.replace(/ ?We see no clear reason to prefer the bet\.$/, ""); // what speaks for it stands beside this
  if (reraisedBefore(d)) for (const re of PLAIN3) if (slip.length + body.length + more.length >= (!three ? 380 : idea1 ? ROOM : 320) && body.replace(re, "").trim()) body = body.replace(re, "").trim();
  let full = more && slip.length + body.length + more.length < (idea1 ? ROOM : pass || late ? 340 : three ? (near ? 295 : 320) : 300) ? join(first ? [slip, more, body] : [slip, body, more]) : join([slip, body]);
  // The hand next to this one tells more than most other sentences: where there is no room for it, the last ones give way.
  const line = /uncertain/.test(said) || ["size", "only", "noise"].includes(x.code) ? "" : nextSay(d); // where no single reason is known, where the play ends is the best there is
  if (line && !full.includes(line)) {
    const left = (idea1 ? ROOM + 25 : three && near ? 295 : 320) - slip.length - line.length; // the note on low stakes stays in view below it
    let all = full.slice(slip.length).trim();
    const shorter = all.length > left ? noStory(all) : all;
    if (shorter.length <= left) all = shorter;
    full = join([slip, all.length <= left || first || !more || !full.includes(more) ? room(all, left, stand(d, m)) : room(body, left, stand(d, m)), line]);
  }
  if (!slip && full.length > 330) full = noStory(full); // after a right answer the note on low stakes stands in view below it
  // Too long for a phone: the remark on one card of the hand goes first, then what the grade above says as well, then what holds for most close calls.
  // With what speaks for each side said, where the hand stands is the first to go: that an answer gets no grade is not.
  if (full.length > 420 && / For a (?:bet|raise): /.test(full)) full = full.replace(stand(d, m), "").replace(/ {2,}/g, " ").trim();
  const text = [/ Your [^.:]* works against you here: [^.]*\./, / That is too seldom to call it right, and it loses too little to call it wrong, so it gets no grade\./, / What makes it close: more bets can follow\./].reduce((t, r) => (t.length > 420 ? t.replace(r, "") : t), full);
  return text ? { text, tip: up || (x.code === "raiseCosts" && did === "raise") ? told(d, "plain raise", RAISED[kindOf(best)])[1] : stack && near ? "When a bet is right, the size still has to be. Ask which worse hands pay this much, and what you risk for it." : known?.tip ? known.tip : beaten ? "On the river a good hand bets to be called by worse ones. When most calls come from better hands, check." : (x.code === "size" && sizeLine(d, x.top, i)?.tip) || rule(d, x, did, pass && !near, text), code: x.code } : null;
}
/* ---------- where the gain comes from, hand by hand (why-parts.js) ---------- */

/** Reasons that speak about the play itself, so that the parts can say it more exactly. */
const EXACT = new Set(["value", "thin", "raise", "bluff", "first", "few", "neither", "folds", "raised", "showdown", "trap", "noGain", "evenCalls", "callOnly", "keep", "worth", "bluffRaise", "none", "semi", "twoWays", "take", "deny", "chase", "free", "raisedOften", "wait", "favourite"]);
const SIDE = { 1: "worse hands", 0: "hands as good as yours", "-1": "better hands" };
const ANSWER = { fold: "fold", call: "call", raise: "raise" };
/** What a part is about where the answer alone does not explain the money: what the same hands do after a check. "" where it does. */
function after(t, base, river) {
  const won = t.sum > 0;
  if (base !== "check") return "";
  // Before the river the same hands can also catch up, so less is known of why.
  if (!river) return t.side !== 1 || t.reply !== "fold" ? "" : won ? "If they stay, they still win the pot some of the time." : "When worse hands stay, they pay you more later.";
  if (t.side === 1 && t.reply === "fold") return won ? "After a check, some of them bluff and you fold." : "After a check, they put in more by themselves.";
  if (t.side === 1 && t.reply === "call" && !won) return "After a check, they pay you more.";
  if (t.side === -1 && t.reply === "call" && won) return "After a check, they bet more and you pay it.";
  if (t.side === 1 && t.reply === "raise" && !won && t.worth < 0) return "They push you off the better hand.";
  return "";
}
/** "worse hands that call, like K9 or QT": the hands of a part, by the names of those that bring a good part of it. */
function whose(t, d, from) {
  const much = t.sum / t.met;
  const l = t.hands.filter(([, e, w]) => e / much > 0.5 * w).map(([c, , w]) => [c, w]);
  const n = l.length ? like(l, from.filter(([c]) => t.at(c) === t.side), d, t.side < 0, t.hands) : "";
  return `${SIDE[t.side]} that ${ANSWER[t.reply]}${n && t.side ? `,${n}` : ""}`;
}
/**
 * A turn or river bet or raise against the check or call it is weighed against, with the largest part on each side, or null: where the split is not known, where the
 * largest part is no more than the solution can be off, or where a part would need words that are not here. {text, tip}
 */
function fromParts(d, m, x, best, main) {
  if (!m.parts) return null;
  if (x.code === "price") return bothSides(d, m, x, best, main);
  if (!EXACT.has(x.code)) return null;
  const [bet, rest] = isAggro(best) ? [x.top, x.alt] : [x.alt, x.top];
  const base = d.acts[rest] && kindOf(d.acts[rest]);
  if (!isAggro(d.acts[bet] || {}) || !base || base === "raise" || m.bets[bet]?.aim === "folds") return null;
  const s = moved(m.parts, bet, rest);
  const won = isAggro(best);
  if (!s || s.gap > 0 !== won) return null;
  const [lead, other, all, less] = won ? [s.gain, s.cost, s.gains, s.costs] : [s.cost, s.gain, s.costs, s.gains];
  if (!lead || Math.abs(lead.sum) <= Math.max(margin(d), 0.01) * x.stake) return null;
  if ([lead, other].some((t) => t && !(t.reply in ANSWER))) return null;
  // Money from better hands that stay in, or lost by their folding, comes from cards that are still to fall: a draw. The words for that are the old ones.
  if (!m.river && (won ? lead.side < 0 && lead.reply !== "fold" : lead.side < 0 && lead.reply === "fold")) return null;
  // Against a fold a good hand's raise also wins what a call would win. That worse hands fold is then no reason to raise.
  if (won && base === "fold" && lead.side === 1 && lead.reply === "fold") return null;
  // A plain bet for value: the old words say the same, and livelier.
  if (won && less < 0.1 * all && lead.side === 1 && lead.reply === "call" && ["value", "thin", "raise"].includes(x.code)) return null;
  const side = new Map(m.parts.foe.map(([c], k) => [c, m.parts.side[k]]));
  const who = (t) => whose({ ...t, at: (c) => side.get(c) }, d, m.parts.foe);
  const it = d.acts[bet].t === "b" ? "bet" : "raise";
  const most = Math.abs(lead.sum) >= 0.6 * all ? "mostly" : "above all";
  const first = won ? `A ${it} is ${most} for the ${who(lead)}.` : `The trouble with a ${it} is ${most === "mostly" ? "" : "above all "}the ${who(lead)}.`;
  const far = lesser(less / all, x);
  const those = other && ((w) => `The ${w}${w.includes(",") ? "," : ""}`)(who(other)); // "The better hands that call, like 53 or a full house,"
  const second = !other || less < 0.1 * all ? `Hardly anything speaks ${won ? "against" : "for"} it.`
    : won ? (other.worth < 0 ? `${those} cost you ${{ "far less": "much less than that", less: "less than that" }[far] || "nearly as much, but not quite"}.` : `${those} would do more for you after a ${base}, but that counts for ${far}.`) : far === "only a little less" ? `${those} nearly make up for it, but not quite.` : `${those} do not make up for it.`;
  // What the old words had beside the reason: how the hand stands, a card that helps, and what to do.
  const keep = main.match(/(?:^|(?<=\. ))(?:Your [^.]* (?:helps|works against a bluff): [^.]*\.|Your own cards help: [^.]*\.)/)?.[0];
  const bluff = won && x.code === "bluff" && main.match(/^[^.]* at showdown\./)?.[0];
  const text = join([bluff || stand(d, m), first, after(lead, base, m.river), second, after(lead, base, m.river) || !other || less < 0.1 * all || (!m.river && !won) ? "" : after(other, base, m.river), keep, won ? "" : best.t === "c" ? (m.river && m.beats < 0.5 && m.equity > m.need + 0.02 ? "You still win often enough for this price, so just call." : "Just call.") : m.last && m.river ? "So check and show your hand." : "So check."]);
  return { text, tip: x.code === "none" ? BOTH : "" };
}
const SIZE_ONLY = /^This size is a mistake here\. ((?:A (smaller|bigger)|Another) (?:bet|raise|size)) (?:is fine(, though [^.]*)|(would be close), but not this one)\.$/;
/** Rules on how much, for a play that would do at another size. Each fits what hit() has just said. */
function sizeRules(d, m, i, side) {
  const it = d.acts[i].t === "b" ? "bet" : "raise";
  const good = holds(d) || m.beats >= SAY.half;
  const l = [
    d.acts[i].to - d.view.bets[d.view.player] >= 3 * d.pot && ["size stack", "The more you put at risk, the more often a bet has to work. Do not bet your whole stack to win a small pot."],
    side === "smaller" && good && m.beats >= SAY.few && m.beats < 0.8 && ["size stronger", `The bigger the ${it}, the better the hands that go on against it. With a medium hand, ${it} small or not at all.`],
    side === "smaller" && good && ["size who pays", `Before you pick a size, name the worst hand that still pays it. If that hand beats yours, the ${it} is too big.`],
    side === "smaller" && !good && it === "bet" && ["size works", "A bluff as big as the pot has to work half the time, one of half the pot only one time in three. Ask how often they really fold."],
    side === "bigger" && ["size folds", `A small ${it} gives everybody a good price. When you need folds, it seldom gets them.`],
  ].filter(Boolean);
  return l.length ? l : [["size first", `First decide whether to ${it}, then how much. Ask who goes on against this size and who against the other.`]];
}
/** A call against a fold: beside the reason and its price, what stands on the other side. */
function bothSides(d, m, x, best, main) {
  const [c, f] = [best.t === "c" ? x.top : x.alt, best.t === "c" ? x.alt : x.top].map((i) => (d.acts[i] ? i : -1));
  if (d.acts[c]?.t !== "c" || d.acts[f]?.t !== "f" || main.length > 260) return null;
  const s = moved(m.parts, c, f);
  const won = best.t === "c";
  if (!s?.gain || !s.cost || s.gap > 0 !== won || Math.abs(s.gap) <= margin(d) * x.stake) return null;
  const t = won ? s.cost : s.gain;
  if (s.gain.side !== 1 || s.cost.side !== -1) return null; // a draw is paid by better hands
  const how = won ? s.costs / s.gains : s.gains / s.costs;
  const names = like(t.hands.map(([h, , w]) => [h, w]), m.parts.foe.filter((_, k) => m.parts.side[k] === t.side), d, t.side < 0);
  return names ? { text: join([main, `A call ${won ? "loses to better" : "would win against worse"} hands${names}, but that is ${lesser(how, x)} than it ${won ? "wins" : "loses"}.`]) } : null;
}
const lesser = (how, x) => (how < 0.5 ? "far less" : how < 0.8 || x.gap >= 0.04 * x.stake ? "less" : "only a little less"); // beside a clear verdict "only a little" would take it back
const BOTH = "Look at both sides of a bet: which hands put more money in for you, and which take it. The bigger side decides.";

/** Where nearly every hand checks, that comes before any reason about this one: who bet or raised last goes on, and whoever acts first waits for it. */
function passSay(d, m) {
  const p = passes(d);
  return p ? `${m.foe} ${p.before ? "raised before the flop" : "bet last"} and you act first, so nearly every hand checks here${p.strong ? ", good ones too" : ""}.` : "";
}
/** The best play is a bet or raise, and the player's own puts in far more, or another amount: said before why betting is right at all. */
function tooMuch(d, i, best) {
  const [a, risk] = [d.acts[i], d.acts[i].to - (d.view?.bets?.[d.view.player] ?? 0)];
  const act = best.t === "b" ? "betting" : "raising";
  return `The right idea is ${act}, but ${a.allin ? "going all-in" : "this size"} is a mistake here.${a.to > best.to && risk >= 3 * d.pot ? ` It risks ${bb(risk)} bb to win ${bb(d.pot)} bb, and a smaller ${best.t === "b" ? "bet" : "raise"} earns more.` : ""}`;
}
const wrong = (d, i, opt) => ((g) => counts(g) && g.score < 100)(grade(d, i, opt));
const RAISED = {
  fold: [["raise folds", "Before you raise with a hand that cannot call, name the better hands that will fold. If you cannot, let it go."]],
  call: [["raise why", "When a call is good enough, a raise needs a reason of its own: worse hands that pay it, or better ones that fold."]],
};
/** The words of effect() without what speaks for the bet. */
const only = (t) => t.replace(/, (?:(?:but|and) it also makes better hands.* fold|and some of the hands that fold would have beaten you by the end)\.$/, ".");
/** Why a raise is worse than the call or fold that the price speaks for: who stays in, as far as the solution shows it, and else only what is sure. */
function raising(d, m, best, b, ev) {
  const all = b?.a.allin || d.acts[d.ev.indexOf(ev)]?.allin;
  const it = all ? "Going all-in" : "A raise";
  const even = Math.abs(d.ev[d.acts.findIndex((a) => a.t === "c")]) < Math.max(0.005, slight(d)) * d.pot; // a call worth no more than the solution can tell
  if (best.t === "c") return join([stand(d, m), `${even ? "A call only breaks even here." : "A call makes money here."} ${it} puts in more, and by the solver's sums it earns less than the call.`]);
  const why = b && b.eq !== null && b.eq < 0.5 && (b.beats <= 0.45 || b.fold < b.need) ? only(effect(d, m, b)) : ""; // what speaks for the raise is not the reason against it
  const few = why && b.fold < b.need && !/hardly ever folds/.test(why) ? why.replace(/\.$/, `, and ${m.foe} does not fold often enough to make up for it.`).replace(/, and what folds was mostly beaten already, and/, ", and") : why;
  return join([stand(d, m), few || (ev < 0 ? `${it} costs more than folding, and by the solver's sums the folds it gets do not make up for that.` : ""), m.callEv < 0 && !even ? "A call loses money too." : ""]);
}

/** What the player's own choice gives up or runs into, and the thought behind it where there is one. "" when it was not wrong. */
function missed(d, i, x, m, b) {
  const [k, top] = [kindOf(d.acts[i]), kindOf(d.acts[x.top])];
  if (!counts(grade(d, i))) return ""; // no grade, nothing to answer for
  if (k === top || !(x.gap > 0) || ["noise", "clear", "lean", "same", "size", "only", "none", "raiseCosts"].includes(x.code)) return "";
  // A choice that costs next to nothing is no slip.
  const pot = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
  if (x.gap <= 0.02 + pot * 2.2 * Math.max(0.005, d.exploit || 0)) return "";
  const dr = !m.river && draw(read(d.hero.cards, d.board));
  if (k === "fold") {
    if (top === "raise" && ["bluff", "semi"].includes(x.code)) return m.beats < SAY.half ? "A fold looks natural while you are behind." : "";
    if (m.beats >= SAY.nearlyAll) return `Folding throws away ${best1(d, m)}.`;
    if (m.beats >= 0.55) return "Folding throws away the better hand more often than not.";
    if (dr && (m.beats < SAY.half || unmade(d, m))) return "Folding throws away a draw that is worth playing.";
    if (m.equity >= m.need && m.need <= 0.34) return "A fold feels safe, but at this price you do not have to win often.";
    return m.equity >= m.need ? "A fold feels safe, but this hand wins often enough to go on." : "A fold feels safe, but it gives up what this hand can still win.";
  }
  if (k === "call") {
    if (x.code === "later") return ""; // the price is there, and what follows is the reason itself
    if (top === "fold") return dr && m.beats < 0.5 ? (x.code === "price" && m.beats < 0.3 && read(d.hero.cards, d.board).group < 2 ? "" : "It is tempting to call and hope for your draw, but here it costs too much.") : m.beats < 0.4 ? "A call hopes for a bluff, but most of these hands have you beat." : "A call looks close, but it costs more than it wins back.";
    return ["value", "thin", "raise"].includes(x.code) ? "Just calling is too careful with a hand this good." : ["bluff", "semi", "deny"].includes(x.code) ? "Just calling passes up the chance to win this pot now." : "";
  }
  if (k === "check") return ["value", "thin"].includes(x.code) ? "Checking is too careful with a hand this good." : ["bluff", "semi"].includes(x.code) && m.beats < 0.5 ? (x.code === "semi" && m.beats < SAY.half ? "A check looks natural while you are behind." : "Checking gives up on a pot that a bet can win.") : x.code === "deny" && m.last ? "Checking gives away a free card." : "";
  if (top === "fold") return ""; // raising() says who stays and who folds
  if (top === "call" && x.code === "folds" && m.beats < 0.5 && m.callEv <= 0.02 * pot) return ""; // the call is hardly a good one, and that too few hands fold is the reason itself
  if (top === "call") return x.code === "bluffRaise" || (x.code === "folds" && m.beats < 0.5 && m.callEv > 0) ? "A raise looks strong, but it needs folds, and this hand has a good call." : "";
  if (x.code === "trap") return "Your hand is good enough to bet, but it earns more another way.";
  if (["free", "raised"].includes(x.code) && dr) return "With this draw a bet puts you at risk for too little.";
  if (x.code === "raised") return "A bet looks harmless here, but it is not.";
  return "";
}

/**
 * Before the river a worse hand that folds gives up the pot and the cards it had to come: that is the good side of a bet, not what speaks against it. Counted on
 * 80 bets and raises on the turn that were worse than a check or call: it spoke for the bet in 75 and against it in none. For a hand that wants more than the pot, "chase", "keep" and "trap" say so.
 */
const lively = (m) => !m.river;
/**
 * The first word after "is a mistake here": what may have been behind the player's own choice, as an "if" and never as if it were known, and what breaks
 * that idea in this very spot, counted from the solution. "" where nothing that can be counted answers it; then missed() has the word.
 */
function thought(d, i, x, m, sizeOnly = false) {
  const [k, top] = [kindOf(d.acts[i]), kindOf(d.acts[x.top])];
  if (k === top || !counts(grade(d, i)) || ["noise", "clear", "lean", "same", "size", "only"].includes(x.code)) return "";
  const o = m.foe;
  const me = own(d);
  const it = verb(me, "it", "them");
  const r = read(d.hero.cards, d.board);
  const dr = !m.river && r.group < 2 && draw(r);
  const all = W(m.theirs) || 1;
  const [over, under] = [W(m.over(m.theirs)) / all, W(m.worse(m.theirs)) / all];
  const worse = (l) => like(m.worse(l), m.worse(m.theirs), d);
  const better = (l) => like(m.over(l), m.over(m.theirs), d, true);
  const bets = raised(d) ? "raises" : "bets";
  const drawn = dr && `your ${me[0] === "your hand" ? dr : me[0].replace(/^your /, "").split(" with a ").pop()}`;
  if (k === "raise") {
    const b = m.bets[i];
    if (!b || b.eq === null) return "";
    const raise = d.toCall > 0;
    const did = raise ? "raised" : "bet";
    const stay = raise ? "stay in" : "call";
    // The other player bets this hand's value for it. And: ahead now, but not of those who go on, by the end.
    if (x.code === "trap" && !raise && !sizeOnly && m.check.beats >= CLEAR && m.check.bets >= SAY.most) return `If you bet to get paid: you do not have to. After a check ${o} bets most of the time, and mostly with worse hands.`;
    if (!m.river && !sizeOnly && m.beats >= 0.44 && b.beats >= CLEAR && b.eq <= 0.48) return `If you ${did} because ${me[0]} ${verb(me, "is", "are")} ${ahead(m)} ahead: right now that is true, but by the end the hands that ${stay} win more often than you do.`;
    if (m.beats >= 0.44 && !sizeOnly) {
      const why = b.beats <= 1 - CLEAR ? (top === "fold" ? `it is mostly better hands${better(b.stay)} that ${stay}, and ${o} folds too seldom to make up for that.` : b.worseFold >= CLEAR && !lively(m) ? `most of the worse hands${worse(b.folds)} fold, and mostly better hands${better(b.stay)} ${stay}.` : `it is mostly better hands${better(b.stay)} that ${stay}.`)
        : b.beats < CLEAR ? `about half of the hands that ${stay} beat you.` : b.worseFold >= CLEAR && top !== "fold" && (m.river || (b.foldEq < STAY && ["chase", "keep", "wait", "trap", "worth"].includes(x.code))) ? `most of the hands you beat fold to it${worse(b.folds) && `, hands${worse(b.folds)}`}.` : "";
      return why && `If you ${did} because ${me[0]} ${verb(me, "is", "are")} ${ahead(m)} ahead: ${why}`;
    }
    const good = holds(d) || m.beats >= SAY.half; // nobody bets a pair to make the others fold: that thought is for hands that have nothing
    if (!sizeOnly && top !== "fold" && !lively(m) && r.group >= 2 && b.better < SAY.better && b.beats <= 1 - CLEAR && b.fold >= SAY.few) return good ? `If you ${did} because ${me[0]} looked good enough: mostly better hands${better(b.stay)} ${stay}, and the worse ones${worse(b.folds)} fold.` : `If you ${did} so that ${o} folds: what folds is mostly hands you beat already${worse(b.folds) && `, hands${worse(b.folds)}`}, and mostly better hands${better(b.stay)} ${stay}.`;
    if (!good && b.fold < b.need - 0.01) return times(b.fold) === times(b.need) ? `If you ${did} to make ${o} fold: it does so a little too seldom for a ${raise ? "raise" : "bet"} of this size.` : `If you ${did} to make ${o} fold: that works ${times(b.fold)}, and to pay by itself it has to work ${times(b.need)}.`;
    if (!sizeOnly && r.group >= 2 && b.beats <= 1 - CLEAR) return `If you ${did} because ${me[0]} looked good enough: it is mostly better hands${better(b.stay)} that ${stay}.`;
    const quiet = d.acts[x.top].t; // it pays by itself, and yet the other play is worth more
    return !good && !sizeOnly && b.fold > b.need + 0.01 && m.equity >= SAY.few && ["x", "c"].includes(quiet) && d.ev[x.top] > d.ev[i] ? `If you ${did} to make ${o} fold: it does so often enough, but ${me[0]} can also win without that, and ${quiet === "c" ? "a call" : "a check"} earns more.` : "";
  }
  const win = times(m.equity ?? 0);
  const still = m.later ? " if nobody bets again" : ""; // how often it wins is counted without the bets to come
  const need = m.need === undefined ? "" : times(m.need);
  if (k === "call" && top === "fold") {
    if (m.equity >= m.need) return x.code === "later" ? "If you called because the price is good: for this one bet it is." : "";
    if (dr && m.beats < SAY.half) return win === need ? "" : `If you called for ${drawn}: you win ${win}, and this price needs ${need}.`;
    if (r.group >= 2 && over >= CLEAR) return `If you called because ${me[0]} looked good enough: most of the hands ${o} ${bets} here beat ${it}${better(m.theirs) && `, hands${better(m.theirs)}`}.`;
    if (under < 0.1) return `If you called because ${o} may be bluffing: hardly any of the hands it ${bets} here are worse than yours.`;
    return `If you called because ${o} may be bluffing: there are worse hands${worse(m.theirs)} in there, but too few${win === need ? " for this price" : `. You win ${win}, and this price needs ${need}`}.`;
  }
  const b = m.bets[x.top];
  if (k === "call") {
    if (!b || b.eq === null) return "";
    if (b.beats >= CLEAR && b.worseFold <= SAY.most) return `If you called to keep ${o} in: worse hands${worse(b.stay)} stay in after a raise too, and they pay more.`;
    if (b.eq >= CLEAR && m.beats >= SAY.half && over >= 0.01 && over < 0.3) return `If you called for fear of a better hand: ${over < SAY.few ? "hardly any" : "few"} of the hands ${o} ${bets} here beat you.`;
    return m.beats < SAY.half && b.better >= SAY.already && b.fold >= SAY.chance ? `If you called because you are mostly behind: a raise makes better hands${better(b.folds)} fold, and a call leaves them in.` : "";
  }
  if (k === "fold") {
    if (over <= 1 - CLEAR) return over < 0.01 ? "" : `If you folded for fear of a better hand: ${over < SAY.few ? "hardly any" : over < 0.3 ? "few" : "fewer than half"} of the hands ${o} ${bets} here beat you.`;
    // Where the call alone has its price, that is what the fold missed. That a raise would do it too is no reason to stay in only with a raise.
    const cheap = !(m.equity > m.need) || win === need ? "" : dr ? `If you folded because you have nothing yet: with ${drawn} you win ${win}${still}, and this price needs only ${need}.`
      : over >= CLEAR ? `If you folded because most of these hands beat you: that is true, but you win ${win}${still}, and this price needs only ${need}.` : under < 0.33 ? "" : `If you folded because the ${raised(d) ? "raise" : "bet"} looked strong: ${o} ${bets} worse hands${worse(m.theirs)} here too, and this price needs only ${need}.`;
    if (cheap && m.callEv > 0.02 * d.pot) return cheap;
    if (top === "raise" && b && b.eq !== null && m.beats < SAY.half && b.better >= SAY.already && b.fold >= SAY.chance) return `If you folded because you are behind: you do not have to be ahead here, because a raise makes better hands${better(b.folds)} fold.`;
    return cheap;
  }
  if (!b || b.eq === null) return "";
  if (b.beats >= CLEAR) return !m.last && m.check && m.check.bets <= 1 - CLEAR ? `If you checked so that ${o} would bet: mostly it checks too, and worse hands${worse(b.stay)} would have called a bet.` : `If you checked for fear of a better hand: most of the hands that call a bet are worse than yours${worse(b.stay) && `, hands${worse(b.stay)}`}.`;
  if (!m.river && m.beats >= SAY.half && b.eq >= CLEAR) return "If you checked to keep the pot small: even when a bet is called, you win more often than not by the end.";
  // A strong draw that earns more when it is called than when they fold: the folds are not the point of the bet.
  if (!m.river && m.beats < SAY.half && b.eq >= CLEAR && b.called > d.pot) return "If you checked because you are mostly behind: even when a bet is called, you win more often than not by the end.";
  if (b.better >= SAY.already && b.fold >= SAY.chance) return m.beats < SAY.half ? `If you checked because you are mostly behind: a bet makes better hands${better(b.folds)} fold, and a check gives up on that.` : `If you checked to keep the pot small: a bet makes some better hands${better(b.folds)} fold, and a check gives up on that.`;
  return !m.river && m.last && b.foldEq >= SAY.chance ? `If you checked to keep the pot small: hands${like(b.folds, m.theirs, d)} now see the next card for free, and some of them pass you.` : "";
}
/** Is there a pair or better that is the player's own, and not the board's? */
const holds = (d) => ((r) => r.group >= 2 && !/on the board|the board's|counterfeited/.test(r.text))(read(d.hero.cards, d.board));
/**
 * What a bet or raise of this very size meets with this hand, as the end of "This size is a mistake here: ...": what it risks where that is out of all proportion, who stays in for a hand
 * that has something, and how often it has to work for one that has nothing. "" where none of it speaks against the size. `big`: "big", "small" or "" beside the sizes that would do.
 */
function hit(d, m, b, big, i) {
  if (!b) {
    // Nobody makes this bet, so the solution holds no answers to it: what it puts at risk is known all the same, and on the river its value says who calls (`beaten` in post()).
    const [a, risk] = [d.acts[i], d.acts[i].to - d.view.bets[d.view.player]];
    if (risk >= 3 * d.pot) return `it risks ${bb(risk)} bb to win ${bb(d.pot)} bb, and if only better hands call, it has to win the pot at once ${times(risk / (risk + d.pot))}`;
    return m.river && a.t === "b" && d.ev[i] < 0.45 * d.pot ? `when a bet ${big ? `this ${big}` : "of this size"} is called, you are beaten more often than not` : "";
  }
  const act = b.a.t === "b" ? "bet" : "raise";
  const it = big ? `a ${act} this ${big}` : `a ${act} of this size`;
  const goes = act === "bet" ? `call ${it}` : `stay in after ${it}`;
  const huge = b.risk >= 3 * d.pot ? `it risks ${bb(b.risk)} bb to win ${bb(d.pot)} bb` : "";
  if (b.eq === null) return huge;
  const over = like(m.over(b.stay), m.over(m.theirs), d, true);
  const gone = b.worseFold >= CLEAR && m.river && m.beats >= SAY.few ? `, and the worse ones${like(m.worse(b.folds), m.worse(m.theirs), d)} fold` : "";
  if (huge) return b.beats <= 1 - CLEAR ? `${huge}, and ${b.beats <= 0.02 ? "only" : b.beats <= 0.1 ? "almost only" : "mostly"} better hands${over} stay in` : huge;
  if (holds(d) || m.beats >= SAY.half) return b.beats <= 1 - CLEAR ? `mostly better hands${over} ${goes}${gone}` : b.beats < CLEAR ? `about half of the hands that ${goes} beat you${gone.replace("the worse ones", "most of the worse ones")}`
    : b.worseFold >= CLEAR && big !== "small" && (m.river || b.foldEq < STAY) ? `most of the hands you beat${like(m.worse(b.folds), m.worse(m.theirs), d).replace(/^ like (.*)$/, ", such as $1,")} fold to ${it}` : !m.river && b.eq < 0.48 ? `by the end, the hands that ${goes} win more often than you do` : "";
  if (b.fold >= b.need - 0.01) return "";
  return times(b.fold) === times(b.need) ? `${m.foe} folds a little too seldom for ${it}` : `${m.foe} folds to it ${times(b.fold)}, and ${it} has to work ${times(b.need)} to pay by itself`;
}
/** Letters for the whole answer where it begins with the player's own idea. */
const ROOM = 285;
/** What an answer rests on. It is part of the claim and never left out for want of room: the rest gives way. */
const RESTS = /^For a (?:bet|raise|check|call|fold): |only pays if you play well after the flop\.$|is not worked out, so this is only part|this is very likely, not certain\.$|so neither is wrong\.$|^This hand is on the edge|^We checked a call against a fold here|^The solver often goes all-in here|gets no grade\.$|by too little to call [^.]*\.$/;
/** As much of the older reason as fits: first the sentence on where the hand stands goes, then the last ones. */
function room(main, left, stands = "") {
  let l = main.split(/(?<=\.) (?=[A-Z0-9])/).filter(Boolean);
  const held = l.filter((s) => RESTS.test(s));
  if (held.length && main.length > left) {
    const short = held.map((s) => s.replace(/^It .*, but the call only pays/, "But the call only pays"));
    const rest = room(l.filter((s) => !held.includes(s)).join(" "), left - short.join(" ").length - 15, stands);
    return RESTS.test(l[0]) ? join([short[0], rest, ...short.slice(1)]) : join([rest, ...short]); // the verdict stays in front
  }
  const long = () => l.join(" ").length > left;
  if (long() && stands && l.length > 1 && !/ behind for now, but /.test(stands)) // what a draw can still make is the reason itself
    l = l.filter((s) => s !== stands);
  while (l.length && long() && !(l.length === 1 && l[0].length <= left + 15)) l.pop(); // one sentence may run a little over
  return l.join(" ").replace(/ ?Neither would be enough alone\.$/, "").replace(/(?:^| )But (?:it is|they are) easy to catch\.$/, ""); // half a thought
}
/* ---------- after a right answer ---------- */

const FEELS = { folded: ["Folding", "feels safe"], checked: ["Checking", "feels safe"], called: ["Calling", "is tempting"], raised: ["Raising", "is tempting"], bet: ["Betting", "is tempting"] };
/** "If you folded because the bet looked strong: BB bets worse hands here too." as it is said to a player who did not fold: "Folding feels safe because the bet looks strong, but BB bets worse hands here too." */
export function tempts(said) {
  const [, did, why, fact] = /^If you (folded|checked|called|raised|bet) ([^:]*): (.*)$/.exec(said) || [];
  if (!did) return "";
  const [act, feels] = FEELS[did];
  const idea = why.replace(/\blooked\b/g, "looks").replace("did not look", "does not look").replace(/\bwould\b/, "will").replace(/^(because your (?:pocket \S+|trips)) looks/, "$1 look");
  const so = why.startsWith("because ") ? `${act} ${feels} ${idea}` : `${act} ${idea} ${feels}`;
  const yes = /^that is true, but (.*)$/.exec(fact); // the idea is a fact, and still no reason
  if (yes) return `${so}. That is true, but ${yes[1]}`;
  // A fact with a "but" of its own stands alone.
  return / but |^for this one bet|^right now/.test(` ${fact.split(/(?<=\.) /)[0]}`) || /^for this one bet|^right now/.test(fact) ? `${so}. ${cap(fact)}` : `${so}, but ${fact}`;
}
const GLANCE = 235; // letters of a reason after a right answer: about six lines on a phone
/** A sentence that means nothing without the one before it, one that finishes the one before it, and what can wait. */
const LEANS = /^(?:But|And|So|That|This|It|They|Just call|Against that|In between|Neither|Together|Then|When (?:it is called|it misses)|If you get called|The (?:worse|better) hands that|The hands as good as yours that|Hardly anything speaks)\b|\bagainst that\b|\b(?:most|few|none|half|more|any|some) of them\b|\b(?:even )?those beat\b/;
const FINISHES = /^(?:Then|That is mostly|That is not|Together they|Neither would)\b/;
const CLOSES = /^(?:So )?(?:[Jj]ust call|[Cc]heck)(?: and [^,.]*)?\.$/; // says the play once more, which the player has just made
const LATER = /^(?:Watch the next card: |This hand wants a cheap showdown, |This is your last chance|Do not go much lower|Even \S+ is |Offsuit |Suited )/;
const NEXT = /^(?:Even |Do not go much lower: |\S+ is good enough to )/;
/** Sentences that teach by themselves, the most telling first: what a plain hand keeps in view. */
const TELLS = [/ (?:reraised|4-bet) before the flop, so /, /^(?:You do not have to raise to get all|Most of your hands bet |A (?:reraise|4-bet) before the flop does not|You have more of the big pairs|\S+ called your (?:reraise|4-bet)|A call leaves [^,]* behind, so you go on|You go on with most of your hands that have a pair)/, / on the turn (?:puts|leaves) you /, /^Ask who calls a bet/, /^The trouble with a (?:bet|raise) is (?:above all )?the (?:worse|better|hands as)/, /^If you bet, (?:the worse|most of)/, /^(?:So a bet needs|A raise would need) /, /^Worse hands.* will still pay you/, /^A bet is (?:mostly|above all) for the /, /^A bet can win the pot now/, /^Raise, and worse/, /^When somebody goes on after/,
  /^The price looks fair, but/, /too, the other card is usually better/, /^Pair your /, /^(?:On the price alone|You get a fair price|The price is not the problem)/, /^Two cards of one suit are not enough/, /is ahead of all the hands without a pair/, /makes three of a kind on about/, /^Both cards are/, / still the favourite\./, /so often that the raise makes money right there/,
  /players still have to act behind you, and/, /^When it is called you win less/, /^A raise can win /, /^But (?:more bets are coming|this is not the last bet)/, /^(?:Most of your hands bet |A (?:reraise|4-bet) before the flop does not|You (?:reraised|4-bet) before the flop|You have more of the big pairs|\S+ called your (?:reraise|4-bet)|\S+ (?:reraised|4-bet) before the flop, so|A call leaves [^,]* behind, so you go on)/, / on the turn (?:puts|leaves) you /, /, (?:stay in|let it go): /, /^There is no hurry to bet: /, /^You are ahead of many hands that call a bet/, /^You act last, so a check shows/, /^(?:But e|E)nough worse hands /, /^\S+ (?:bets|raises|has bet)[^,]*, and (?:that is|nearly) /, /holds its own against|wins at least as often/, /^Your blind is already in/, /^You put in /, /^Only \S+ cards in the deck/, /^Hardly any of the hands/, /^Your .* (?:is|are) (?:almost always|seldom) /, /offsuit with a wide gap/];
/**
 * After a right answer. On a hand that the usual habits get wrong (habits.js) the first words are the play they make and what breaks it here, counted by thought() as if
 * it had been chosen; `lure` says so. On any other hand `short` is the reason at a glance: the sentence that tells most, never without the ones it leans on, and what else fits. It is never
 * empty, for a rule alone teaches nobody why. What is left waits one tap away (`more`). Nothing of this where the answer is close, uncertain or without a grade.
 */
export function afterRight(d, i, p, opt, idea, less, stands) {
  const g = grade(d, i, opt);
  if (!counts(g) || g.score < 100 || d.marks || d.rough || opt.sized === "wrong" || ["same", "lean", "noise", "clear", "near", "size", "rough", "unseen", "odd", "none", "grown"].includes(p.code) || /uncertain|too close|gets no grade/.test(p.text)) return p;
  // ("none": what breaks the tempting play is counted for one size, and another size has no such fault: no reason to give in front of the word that there is none. "grown": its first sentence is that thought already.)
  const l = lookOf(d);
  if (!l.clear) return p;
  const [first, ...more] = p.text.split(/(?<=\.) (?=[A-Z0-9])/);
  if (l.hard) {
    const said = l.seems === kindOf(d.acts[i]) ? "" : d.acts.map((a, j) => (kindOf(a) === l.seems && ((x) => counts(x) && x.score < 100)(grade(d, j)) ? idea(j) : "")).find(Boolean);
    const start = said && tempts(said);
    if (!start) return p;
    const fine = / (?:is no mistake|is fine now and then|is fine)\b/.test(first) ? first : ""; // right, but not the solver's usual play: that stays in front
    const main = less(said, (fine ? more : [first, ...more]).join(" "));
    const turned = /(?:^|\. )(A (?:fold|call|raise) (?:is|does) (?:probably a little )?better here\b[^.]*(?:\.\d[^.]*)*, even if a chart [^.]*\.)$/.exec(main)?.[1] || ""; // not the chart's own play: never left out
    const head = join([fine, start]);
    const line = d.street ? nextSay(d) : lineSay(d); // never left out for want of room
    const near = line && main.includes(line) ? line : "";
    const all = main.replace(turned, "").trim();
    const body = room(all, ROOM - head.length - turned.length, stands);
    // In a 3-bet or 4-bet pot what the draw can still win says more than that a raise needs folds, which the rule below says too.
    const win = /(?:^|\. )(If you get there, (?:there is still a lot to win: |one more big bet )[^.]*\.)/.exec(main)?.[1] || "";
    if (win && !turned && head.length + win.length + near.length <= ROOM + 30) return { ...p, text: join([head, win, near]), lure: l.seems };
    return { ...p, text: join([head, !near || body.includes(near) ? body : join([room(all.replace(near, "").replace(/ {2,}/g, " ").trim(), ROOM + 25 - head.length - turned.length - near.length, stands), near]), turned]), lure: l.seems };
  }
  if (g.close) return p;
  const all = [first, ...more];
  const best = TELLS.map((re) => all.find((s) => re.test(s))).find(Boolean) || all.find((s) => !/^\S+ (?:bets|raises|has bet)\b.* but /.test(s)) || first; // what they bet with, "but also" something else, is no reason by itself
  const held = new Set();
  const size = () => all.filter((_, k) => held.has(k)).join(" ").length;
  /** A sentence with what it leans on before it, and what finishes it after it. */
  const whole = (k) => {
    const l = [k];
    while (l[0] > 0 && LEANS.test(all[l[0]])) l.unshift(l[0] - 1);
    while (FINISHES.test(all[l.at(-1) + 1] || "")) l.push(l.at(-1) + 1);
    return l;
  };
  whole(all.indexOf(best)).forEach((k) => held.add(k));
  all.forEach((s, k) => (RESTS.test(s) || TURNED_SAY.test(s) || /^Our chart |is no mistake|is fine now and then/.test(s)) && whole(k).forEach((j) => held.add(j)));
  if (d.street) all.forEach((s, k) => NEXT.test(s) && held.add(k));
  if (d.street && !all.some((s) => NEXT.test(s))) all.forEach((s, k) => / can bet again on the /.test(s) && held.add(k)); // else "more bets are coming" would say nothing of this hand
  // The rest in its own order, as long as it can be read at a glance. What was true of any hand can wait.
  all.forEach((s, k) => {
    const l = whole(k).filter((j) => !held.has(j));
    if (l.length && !l.some((j) => LATER.test(all[j]) && !((d.street || p.code === "both") && NEXT.test(all[j]))) && size() + l.reduce((t, j) => t + all[j].length + 1, 0) <= GLANCE) l.forEach((j) => held.add(j));
  });
  return { ...p, short: all.filter((_, k) => held.has(k)).join(" ").replace(/^(?:But|So|And) (\w)/, (_, c) => c.toUpperCase()), more: all.filter((s, k) => !held.has(k) && !CLOSES.test(s)).join(" ") };
}
/** What the thought has said already does not come again below it. */
function rest(d, m, main, said) {
  const no = [];
  if (/^If you (?:bet|raised) /.test(said)) no.push(/^When this bet is called, you are beaten/, /so a bet looks natural\.$/, /^Against that it/, /^Ask who calls a bet/, /^And who folds/, /^If you bet, (?:the worse|most of)/, /^But (?:if you bet, )?the worse hands/, /hardly ever folds to a bet here/, /^So a bet needs folds/, /^A raise would need a lot of folds/, /^(?:A raise|Going all-in) is (?:mostly )?called by/, /^The trouble with a (?:bet|raise) is (?:above all )?the (?:worse|better|hands as)/, /make up for it(?:, but not quite)?\.$/, /^A raise would make (?:most|at least half) of the hands/, /^A bet would chase away/, /^Raise, and worse hands/);
  if (/^If you (?:bet|raised) (?:because|so that)/.test(said) || /^If you folded for fear|^If you called because your/.test(said)) no.push(stand(d, m), /^Your .* beats? (?:almost none|few|fewer than half|more than half) of them\.$/);
  if (/^If you called because the price is good/.test(said)) no.push(story(d, m), /^For this one bet alone/, /^If this were the last bet/, /^The price of this one bet/);
  if (/this price needs/.test(said)) no.push(/^You put in /, /^You win clearly more often/, /^You would be paying to see/);
  if (/stay in after a raise|would have called|call a bet are worse/.test(said)) no.push(/^Worse hands.* will still pay you/);
  if (/^If you bet to get paid/.test(said)) no.push(stand(d, m), /^Let \S+ do the betting/);
  if (/right now that is true, but by the end/.test(said)) no.push(/^You are ahead of many hands that/);
  if (/ worse hands.* here too, and/.test(said)) no.push(/nough worse hands/);
  if (/by the end\.$/.test(said)) no.push(/^Even when a bet is called/, /(?:^| )By the end you win more/);
  if (/ makes (?:some )?better hands/.test(said)) no.push(/^And some better hands.* fold right away/, / can win the pot now, because better hands/, /^But a (?:bet|raise) makes better hands/);
  if (/ makes (?:some )?better hands/.test(said) && /^If you checked/.test(said)) no.push(/^A bet is (?:mostly|above all) for the better hands that fold/, /^The .* (?:cost you (?:much |nearly |less)|would do more for you after a )/);
  if (/ fold, and a call leaves them in\.$/.test(said)) no.push(/^A raise is (?:mostly|above all) for the better hands that fold/);
  if (/most of the hands you beat fold to it/.test(said)) no.push(/^There is no hurry to bet: /);
  const l = main.split(/(?<=\.) (?=[A-Z])/).filter((s) => !no.some((y) => (typeof y === "string" ? y === s : y.test(s))));
  // A sentence that leaned on one that is gone stands on its own feet, or goes with it.
  if (/^But (?:it is|they are) easy to catch\.$/.test(l[0] || "")) l.shift(); // said of the hand in the sentence that is gone
  return l.map((s, j) => (j ? s : s.replace(/^And if you get called/, "If you get called").replace(/^But /, /for this one bet it is\.$/.test(said) ? "But " : "").replace(/^[a-z]/, (c) => c.toUpperCase()))).join(" ");
}

/** Would a bet with this hand be a bluff? Not with a hand that beats a good part of what they hold, or of what calls. */
const bluffs = (d, m, b) => m.beats < SAY.half && b.beats < 0.3 && (read(d.hero.cards, d.board).group < 2 || b.better >= 0.5);
/** Who has more of the very strong hands: two pair or better, and overpairs. */
const strong = (reach, board, dead = []) => {
  let [all, top] = [0, 0];
  COMBOS.forEach((x, c) => {
    if (!(reach[c] > 1e-4) || x.some((y) => board.includes(y) || dead.includes(y))) return;
    const r = read(x, board);
    all += reach[c];
    if (r.group >= 5 || r.cat === "overpair") top += reach[c];
  });
  return all ? top / all : 0;
};
/** Who raised before the flop, in order, from the story of the hand. */
const raisers = (d) => {
  const h = d.history || [];
  const flop = h.findIndex((x) => x.startsWith("Flop"));
  return h.slice(0, flop < 0 ? 0 : flop).map((x) => /^(\S+) (?:raises|goes all-in)/.exec(x)?.[1]).filter(Boolean);
};
/** The raises before the flop as one half sentence: who put in the last one, and what the other had done before. */
function wayIn(d, m) {
  const l = raisers(d);
  const you = d.seats[d.hero.seat].name;
  const last = l.at(-1);
  const before = l.slice(0, -1);
  if (last === you) return l.length === 1 ? `You raised before the flop and ${m.foe} only called` : before.includes(m.foe) ? `${m.foe} ${l.length > 2 ? "reraised" : "raised"}, you ${l.length > 2 ? "raised again" : "reraised"} and ${m.foe} called` : `You reraised before the flop and ${m.foe} only called`;
  if (last === m.foe) return l.length === 1 ? `${m.foe} raised before the flop and you only called` : before.includes(you) ? `You ${l.length > 2 ? "reraised" : "raised"}, ${m.foe} ${l.length > 2 ? "raised again" : "reraised"} and you called` : `${m.foe} reraised before the flop and you only called`;
  return "";
}
function edge(d, m) {
  if ((d.trail || []).some((x) => x.a && isAggro(x.a)) || d.street !== 1) return ""; // once somebody has bet, the betting says more
  const me = d.view.player;
  const [a, b] = [strong(d.view.reach[me], d.board), strong(d.view.reach[1 - me], d.board)];
  const by = raisers(d).at(-1);
  const you = d.seats[d.hero.seat].name;
  if (!by || Math.abs(a - b) < 0.05 || Math.max(a, b) < 1.5 * Math.min(a, b)) return "";
  if (a > b) return by === you ? `${wayIn(d, m)}, so you have more of the very strong hands.` : "This board suits the hands you called with: you have more of the very strong ones.";
  return by === m.foe ? `${wayIn(d, m)}, so ${m.foe} has more of the very strong hands.` : `This board suits the hands ${m.foe} called with: ${m.foe} has more of the very strong ones.`;
}
/** Next cards that would take the lead away, as a group a player can watch for. */
function danger(d, m) {
  if (m.river || m.beats < 0.5) return "";
  const dead = [...d.hero.cards, ...d.board];
  const after = (cards) => {
    const l = cards.filter((c) => !dead.includes(c));
    if (l.length < 6) return null;
    return sum(l.map((c) => {
      const mine = strength([...d.hero.cards, ...d.board, c]);
      const them = m.theirs.filter(([x]) => !COMBOS[x].includes(c));
      return sum(them.map(([x, w]) => (w * (1 + Math.sign(mine - strength([...COMBOS[x], ...d.board, c])))) / 2)) / (W(them) || 1);
    })) / l.length;
  };
  const deck = Array.from({ length: 52 }, (_, c) => c);
  const s = [0, 1, 2, 3].find((x) => d.board.filter((c) => suit(c) === x).length === 2 && !d.hero.cards.some((c) => suit(c) === x));
  if (s !== undefined && m.beats - (after(deck.filter((c) => suit(c) === s)) ?? 1) >= 0.12) return `Watch the next card: another ${["club", "diamond", "heart", "spade"][s]} would hurt you.`;
  const r = read(d.hero.cards, d.board);
  if (!["top pair", "overpair", "second pair"].includes(r.cat)) return "";
  const pair = r.cat === "overpair" ? rank(d.hero.cards[0]) : Math.max(...d.hero.cards.map(rank).filter((x) => d.board.some((c) => rank(c) === x)), -1);
  if (pair < 0) return "";
  return m.beats - (after(deck.filter((c) => rank(c) > pair && !d.board.some((x) => rank(x) === rank(c)) && !d.hero.cards.some((x) => rank(x) === rank(c)))) ?? 1) >= 0.12 ? `Watch the next card: anything higher than your ${RANK[pair]}${pair === 4 ? "es" : "s"} would hurt you.` : "";
}
/** The one idea about the whole hand that bears on this reason, or "". */
function idea(d, m, x, b, said) {
  const top = kindOf(d.acts[x.top]);
  if (/uncertain/.test(said) || ["size", "only", "none", "clear"].includes(x.code)) return "";
  const l = [];
  const e = edge(d, m);
  const mine = /so you have|: you have/.test(e);
  if (e && (["lean", "same"].includes(x.code) || (mine ? top === "raise" : top !== "raise"))) l.push(["edge", e]);
  if (["value", "thin", "raise", "price", "callOnly", "keep"].includes(x.code) && top !== "fold") { const t = danger(d, m); if (t) l.push(["danger", t]); }
  if (["callOnly", "bluffRaise", "lean"].includes(x.code) && top !== "raise" && top !== "fold" && !(x.code === "lean" && d.freq.some((f, j) => f > 0.15 && isAggro(d.acts[j]))) && !m.river && m.beats >= 0.4 && m.beats < 0.8 && b && b.beats < 0.5 && !draw(read(d.hero.cards, d.board)) && !/keep (?:it|the pot) small|pot small/.test(said)) l.push(["showdown", "This hand wants a cheap showdown, not a big pot."]);
  if (top === "call" && m.last && m.later) l.push(["last", `You act last on the next card too, so you see what ${m.foe} does before you decide.`]);
  return l.length ? told(d, "plain idea", l)[1] : "";
}

/* ---------- flops of 3-bet and 4-bet pots ---------- */

/** A flop after so many raises, with the stacks that go with it: {pots: how many pots lie behind, by: who raised last, mine, and what such a raise and such a pot are called}, or null. */
function raisedPot(d, n, least, most, words) {
  const l = d.street === 1 && d.view?.bets ? raisers(d) : [];
  if (l.length !== n) return null;
  const { bets, stacks } = d.view;
  const pots = Math.min(stacks[0] + bets[0], stacks[1] + bets[1]) / (d.view.pot - bets[0] - bets[1]);
  return pots > least && pots < most ? { pots, by: l.at(-1), mine: l.at(-1) === d.seats[d.hero.seat].name, ...words } : null;
}
/** A pot that was raised and reraised before the flop. */
export const threeBet = (d) => raisedPot(d, 2, 2.5, 6.5, { did: "reraised", it: "reraise", pot: "3-bet pot" });
/** One that was raised three times: only one or two pots are left behind. */
export const fourBet = (d) => raisedPot(d, 3, 1.5, 2.8, { did: "4-bet", it: "4-bet", pot: "4-bet pot", four: true });
const reraisedBefore = (d) => threeBet(d) || fourBet(d);
/** How many pots a call of this bet leaves behind. */
function leftBehind(d) {
  const c = d.acts.findIndex((a) => a.t === "c");
  if (c < 0) return null;
  const { pot, stacks } = d.view.after(c);
  return Math.min(...stacks) / pot;
}
const PARTS = [[0.5, "half"], [2 / 3, "two thirds"], [0.75, "three quarters"]];
/** The same in words, for a 4-bet pot: "a call leaves only about half a pot behind". */
const leftSaid = (d) => { const r = leftBehind(d); return `a call leaves ${r < 0.4 ? "less than half a pot" : r < 0.62 ? "only about half a pot" : r < 0.88 ? "less than one pot" : "only about one pot"} behind`; };
/** Of the player's hands with one pair, how many do not fold here. */
function pairsGoOn(d) {
  const f = d.acts.findIndex((a) => a.t === "f");
  let [all, on] = [0, 0];
  for (const [c, h] of d.view.hands) {
    if (pairOf({ hero: { cards: COMBOS[c] }, board: d.board }) < 0) continue;
    const w = d.view.reach[d.view.player][c];
    all += w;
    on += w * (1 - h.freq[f]);
  }
  return all ? on / all : 0;
}
/** What can still follow a call in such a pot, in bets: two of the same part of the pot, or one that takes everything. "" where neither fits. */
function toCome(d) {
  const p = reraisedBefore(d);
  const r = p && leftBehind(d);
  if (!r || r < 0.05) return "";
  if (r <= 1) return "one more bet can take the whole stack";
  if (p.four) return r <= 1.3 ? "one more big bet can take the whole stack" : "";
  const f = (Math.sqrt(1 + 2 * r) - 1) / 2; // f of the pot, then f of the bigger one: together r
  const x = PARTS.find(([y]) => Math.abs(y - f) <= 0.045);
  return x ? `two more of about ${x[1]} ${x[0] === 0.5 ? "the" : "of the"} pot put all the money in` : "";
}
const plural = (r) => `${RANK[r]}${r === 4 ? "es" : "s"}`;
/** The rank of the player's one pair, or -1. */
const pairOf = (d) => {
  const r = read(d.hero.cards, d.board);
  if (!["underpair", "low pair", "second pair", "top pair", "overpair"].includes(r.cat)) return -1;
  const [x, y] = d.hero.cards.map(rank);
  return x === y ? x : Math.max(...[x, y].filter((z) => d.board.some((c) => rank(c) === z)), -1);
};
/** How much of the list the hand beats once a card of this rank has come, over all that are left. */
function onceCome(d, m, r) {
  const gone = [...d.hero.cards, ...d.board];
  const l = [0, 1, 2, 3].map((s) => r * 4 + s).filter((c) => !gone.includes(c));
  return sum(l.map((c) => {
    const mine = strength([...gone, c]);
    const them = m.theirs.filter(([x]) => !COMBOS[x].includes(c));
    return sum(them.map(([x, w]) => (w * (1 + Math.sign(mine - strength([...COMBOS[x], ...d.board, c])))) / 2)) / (W(them) || 1);
  })) / (l.length || 1);
}
/** What the turn has to bring for two cards without a pair and without a strong draw, or for a small pair: counted against the hands that bet here. [id, text] or null. */
function turnAsks(d, m, top) {
  const r = read(d.hero.cards, d.board);
  const o = m.foe;
  if (!(d.toCall > 0) || raised(d)) return null;
  const [y, x] = d.hero.cards.map(rank).sort((a, b) => a - b);
  if (r.cat === "underpair" && x === y && m.beats < 0.75 && !draw(r) && new Set(d.board.map(rank)).size === 3) return [TWO_CARDS, `On the turn only the other two ${plural(x)} give you a set.`];
  if (r.group >= 2 || draw(r) || x === y || d.board.some((c) => [x, y].includes(rank(c)))) return null;
  const [p, q] = [x, y].map((z) => onceCome(d, m, z));
  const a = (z) => `${z === 6 || z === 12 ? "an" : "a"} ${RANK[z]}`;
  if (p >= 0.7 && q <= 0.5) return ["3bet one card", `${cap(a(x))} on the turn puts you ahead of most of what ${o} bets here, but ${a(y)} does not.`];
  if (top === "fold") return p <= 0.6 && q <= 0.6 ? ["3bet still behind", `Even ${a(x)} or ${a(y)} on the turn leaves you behind many of the hands ${o} bets here.`] : null;
  return p >= 0.7 && q >= 0.7 ? ["3bet both cards", `${cap(a(x))} or ${a(y)} on the turn puts you ahead of most of what ${o} bets here.`] : null;
}
const overpairs = (reach, d) => { const top = Math.max(...d.board.map(rank)); return part(reach, d, (r, [a, b]) => rank(a) === rank(b) && rank(a) > top); };
const part = (reach, d, f) => {
  let [all, hit] = [0, 0];
  COMBOS.forEach((x, c) => {
    if (!(reach[c] > 1e-4) || x.some((y) => d.board.includes(y))) return;
    all += reach[c];
    if (f(read(x, d.board), x)) hit += reach[c];
  });
  return all ? hit / all : 0;
};
/** How the whole range plays when nobody has bet: {bets, small: how much of that is at most two fifths of the pot}. */
function wholeRange(d) {
  const l = d.acts.map((a, i) => [a, d.view.mix?.[i] || 0]).filter(([a]) => isAggro(a));
  const bets = sum(l.map((x) => x[1]));
  return { bets, small: bets ? sum(l.filter(([a]) => a.to / d.pot <= 0.4).map((x) => x[1])) / bets : 0 };
}
/** How much of the player's range without a pair bets here. */
const missedBets = (d) => {
  let [all, bet] = [0, 0];
  for (const [c, h] of d.view.hands) {
    if (read(COMBOS[c], d.board).group >= 2) continue;
    const w = d.view.reach[d.view.player][c];
    all += w;
    bet += w * sum(h.freq.filter((_, i) => isAggro(d.acts[i])));
  }
  return bet / (all || 1);
};
/** Does a small bet with everything rest on folds: the other player folds often enough to pay for it, and mostly hands without a pair? */
const smallWorks = (d, m) => {
  const b = m.bets.find((x) => x && x.a.t === "b" && x.size <= 0.4);
  const none = (l) => W(l.filter(([c]) => read(COMBOS[c], d.board).group < 2));
  // Aces in the player's own hand leave few hands without a pair to the other one: then it is not said that there are many.
  return !!b && b.fold >= b.need + 0.02 && none(b.folds) >= SAY.most * W(b.folds) && none(m.theirs) >= 0.36 * W(m.theirs) && none(b.folds) >= 0.36 * none(m.theirs);
};
/** Of the player's hands without a pair and without a strong draw, how many do not fold here. */
function emptyGoOn(d) {
  const f = d.acts.findIndex((a) => a.t === "f");
  let [all, on] = [0, 0];
  for (const [c, h] of d.view.hands) {
    const r = read(COMBOS[c], d.board);
    if (r.group >= 2 || draw(r)) continue;
    const w = d.view.reach[d.view.player][c];
    all += w;
    on += w * (1 - h.freq[f]);
  }
  return all ? on / all : NaN;
}
/** In a 4-bet pot, where nothing else about it was worth saying: what the short stacks mean for this hand, facing a bet. */
function smallStacks(d, top, did, add) {
  const left = leftBehind(d);
  if (!(d.toCall > 0) || !(left <= 1.3)) return;
  if (left < 0.005 && top !== "raise" && did !== "raise") return add("4bet last bet", "This call is for all that is left, so there are no later bets to win: only the price counts.");
  if (left < 0.05 || !d.meet.later) return;
  const r = read(d.hero.cards, d.board);
  const empty = r.group < 2 && !draw(r);
  const on = emptyGoOn(d);
  if (top === "raise" && d.acts.some((a, i) => a.allin && d.freq[i] >= 0.5)) add("4bet all-in", `All-in is no big raise here: ${leftSaid(d)}.`);
  if (top === "fold" && empty && left <= 0.75) add("4bet pair later", `Even if you make a pair later, there is not much left to win: ${leftSaid(d)}.`);
  else if (top === "fold" && empty && on <= 0.4) add("4bet empty folds", "Without a pair or a strong draw you let most hands go here, although the pot is big.");
  if (top === "call" && r.group < 2 && draw(r) && did !== "fold" && left > 0.85) add("4bet draw pays", "If you get there, one more big bet can still win the whole stack.");
  if (top === "call" && r.group < 2 && did !== "raise" && !raised(d) && d.toCall <= 0.34 * (d.pot - d.toCall) && on >= 0.6) add("4bet small bet", "The bet is small for a pot this big, so you go on with most of your hands that have no pair, too.");
}
/**
 * What is different because the pot was reraised before the flop: who holds the big pairs, how the whole range plays, whether the hand stays in against a raise, what the turn has to
 * bring. {text, first: does it come before the reason}, or null. Each is counted from this very decision; the sentences have their rules under THREE in test/tutor/plain-claims.mjs.
 */
function reraisedPot(d, m, x, b, did) {
  const p = reraisedBefore(d);
  if (!p || ["size", "only", "noise", "clear"].includes(x.code)) return null;
  const top = kindOf(d.acts[x.top]);
  const near = ["lean", "same"].includes(x.code);
  const o = m.foe;
  const [me, foe] = [d.view.player, 1 - d.view.player];
  const l = [];
  const add = (id, text, first = false) => l.push([id, text, first]);
  const pair = pairOf(d);
  if (d.toCall > 0) {
    // Pairs bigger than the player's: the reason why one good pair is not always enough against whoever reraised.
    if (!p.mine && pair >= 0 && top !== "raise") {
      const big = W(m.theirs.filter(([c]) => { const [u, v] = COMBOS[c].map(rank); return u === v && u > pair; })) / W(m.theirs);
      if (big >= 0.25) add("3bet bigger pairs", `${o} ${p.did} before the flop, so pocket pairs bigger than your ${plural(pair)} are a good part of what ${o} ${raised(d) ? "raises" : "bets"} here.`, true);
    }
    // So little is left that most hands with a pair go on: whether this one does too is the question.
    if (p.four && pair >= 0 && m.later && leftBehind(d) <= 1.3 && pairsGoOn(d) >= 0.75) {
      if (top !== "fold") add("4bet one pair", `${cap(leftSaid(d))}, so you go on with most of your hands that have a pair.`, true);
      else add("4bet not this pair", `You go on with most of your hands that have a pair here, since ${leftSaid(d)}. This one is too weak even for that.`);
    }
    if (p.four && top === "fold" && m.later && leftBehind(d) <= 0.75 && read(d.hero.cards, d.board).group < 2 && draw(read(d.hero.cards, d.board))) add("4bet little to win", `If you get there, there is not much left to win: ${leftSaid(d)}.`);
    const t = turnAsks(d, m, top);
    if (t && top !== "raise" && !(x.code === "later" && top === "fold" && t[0] === TWO_CARDS)) add(...t); // fragile() counts them
    // The stacks are short enough that the later streets do what a raise would do now.
    const next = top === "call" && m.later ? toCome(d) : "";
    const made = read(d.hero.cards, d.board).group;
    if (next && made >= 5 && did !== "fold" && m.beats >= SAY.nearlyAll) add("3bet no hurry", `You do not have to raise to get all the money in: after a call, ${next.replace("two more of", "two more bets of").replace(/put all the money in$/, "do that").replace("take the whole stack", "do that")}.`);
    if (next && !p.four && made < 2 && draw(read(d.hero.cards, d.board)) && did !== "fold") add("3bet room to win", `If you get there, there is still a lot to win: after a call, ${next.replace("two more of", "two more bets of")}.`);
    if (next && made < 5 && did !== "fold" && leftBehind(d) <= 1) add("3bet whole stack", "A call leaves less than one pot behind. So before you call, ask whether you would put in the rest too.");
  } else {
    const all = wholeRange(d);
    if (p.mine && top === "raise" && all.bets >= 0.52 && smallWorks(d, m)) add("3bet small bet", `Most of your hands bet ${all.small >= 0.75 ? "small " : ""}here: ${o} often has no pair, and even a small bet makes many of those hands fold.`, true);
    if (p.mine && (top === "raise" || near) && all.bets >= 0.52 && missedBets(d) >= 0.5 && m.range >= 0.52) add("3bet better range", `Most of your hands bet here, many without a pair too: after your ${p.it} you have the better hands on average.`, true);
    if (p.mine && top === "check" && all.bets <= 0.4) add("3bet no duty", `A ${p.it} before the flop does not oblige you to bet the flop: with most of your hands the solver checks this one.`, true);
    const [a, z] = [overpairs(d.view.reach[me], d), overpairs(d.view.reach[foe], d)];
    const good = [me, foe].map((y) => part(d.view.reach[y], d, (r) => r.group >= 4));
    if (Math.max(...d.board.map(rank)) >= 11) { // on an ace or a king nobody has many pairs above the board: the top pairs decide
      if (p.mine && (top === "raise" || near) && good[0] >= good[1] + 0.1 && good[0] >= 1.3 * good[1]) add("3bet top pairs", `You ${p.did} before the flop, so you have top pair or better here more often than ${o}.`, true);
      if (!p.mine && top !== "raise" && good[1] >= good[0] + 0.1 && good[1] >= 1.3 * good[0]) add("3bet top pairs", `${o} ${p.did} before the flop, so ${o} has top pair or better here more often than you.`, true);
    }
    const sets = [me, foe].map((y) => part(d.view.reach[y], d, (r) => r.cat === "set"));
    if (p.mine && a >= 0.12 && a >= 1.5 * z && (top === "raise" || near)) add("3bet overpairs", `You ${p.did} before the flop, so you have a pair above this board more often than ${o}.`, true);
    if (p.mine && (top === "check" || near) && a >= 0.12 && sets[1] >= 0.04 && sets[1] >= 1.5 * sets[0]) add("3bet sets", a >= 1.5 * z ? `You have more of the big pairs, but ${o} called with the smaller ones and has more sets here.` : `${o} called your ${p.it} with pairs that hit this flop, so ${o} has more sets here than you.`, true);
    if (!p.mine && z >= 0.12 && z >= 1.5 * a && top !== "raise") add("3bet overpairs", `${o} ${p.did} before the flop, so ${o} has a pair above this board more often than you.`, true);
  }
  // A bet or raise of this hand that is raised: stay in or not, where every set of ranges says the same.
  if (top === "raise" && !did && b?.back && b.raise >= 0.05 && !b.a.allin) {
    const few = COUNT[Math.round(p.pots)];
    const it = d.toCall > 0 ? "raises again" : "raises";
    if (b.back.fold <= 0.05 && b.back.vote === -1) add("3bet stay in", `If ${o} ${it}, stay in: with stacks only about ${few} pots deep, this hand is too good to let go.`);
    if (b.back.fold >= 0.95 && b.back.vote === 1) add("3bet let go", `If ${o} ${it}, let it go: short stacks are no reason to go on with this hand.`);
  }
  if (!l.length && p.four) smallStacks(d, top, did, add);
  if (!l.length) return null;
  const [id, text] = told(d, "plain 3bet", l);
  return text ? { text, first: l.find((y) => y[0] === id)[2] } : null;
}
/** Rules for such pots, each where this hand is an example of it. */
function threeRules(d, x) {
  const p = reraisedBefore(d);
  if (!p || ["size", "only", "noise", "clear"].includes(x.code)) return [];
  const m = d.meet;
  const top = kindOf(d.acts[x.top]);
  const l = [];
  if (d.toCall > 0) {
    if (!p.mine && top === "fold" && read(d.hero.cards, d.board).group < 5 && W(m.theirs.filter(([c]) => { const [u, v] = COMBOS[c].map(rank); return u === v && u >= 8; })) >= 0.25 * W(m.theirs)) l.push(["3bet rule pairs", `Whoever ${p.did} before the flop has many big pairs. Ask first how your hand does against those.`]);
    if (top === "fold" && m.later && m.equity >= m.need) l.push(["3bet rule price", `In a ${p.pot} a fair price on the flop is not enough. Ask whether your hand can also call on the turn.`]);
  } else if (p.mine) {
    const all = wholeRange(d);
    if (top === "raise" && all.bets >= 0.52 && all.small >= 0.75) l.push(["3bet rule small", `In a ${p.pot} a small bet is often enough: the pot is big already, and it costs little to make hands without a pair fold.`]);
    if (top === "check" && all.bets <= 0.4) l.push(["3bet rule check", `Do not bet a flop only because you ${p.did} before it. Ask whose hands this board helps.`]);
  }
  if (p.pots >= 3.5 && p.pots <= 5 && pairOf(d) >= 0 && m.beats >= 0.5 && top !== "fold") l.push(["3bet rule deep", "In a 3-bet pot the stacks are only about four pots deep. Decide on the flop which hands you would play for all of it."]);
  if (p.four && pairOf(d) >= 0 && m.beats >= 0.5 && top !== "fold") l.push(["4bet rule deep", "In a 4-bet pot the stacks are only about two pots deep. Before you put more in, decide whether this hand goes all the way."]);
  return l;
}
/** The remarks that a rule for such pots would only repeat. */
const SAME3 = { "3bet rule check": / before the flop does not oblige you/, "3bet rule pairs": / before the flop, so pocket pairs bigger/, "3bet rule small": /even a small bet makes many of those hands fold/ };
/** In such a pot these say least, so they make room for what is special about it. */
const PLAIN3 = [/(?:^| )You act last on the next card too, so you see what \S+ does before you decide\./, /(?:^| )\S+ (?:bets|raises) with good hands here, but also with plenty that have no pair yet\./, /(?:^| )\S+ (?:bets|raises), but more than half of those hands have no pair yet\./, /(?:^| )\S+ (?:bets|raises) with many hands that have no pair yet, but most of even those beat your [^.]*\./, /(?:^| )(?:This hand wants a cheap showdown, not a big pot|A check would let \S+ see the next card for free)\./];

/* ---------- turn and river ---------- */

/** A flush or straight draw that the last card did not bring in: what the player still sees in the hand. "" with a pair, or where the board itself says something else. */
function missedDraw(d) {
  if (d.street !== 3 || read(d.hero.cards, d.board).group >= 2) return "";
  const was = draw(read(d.hero.cards, d.board.slice(0, 4)));
  return was ? `Your ${was} missed and` : "";
}
/** Who pays off a pure bluff, as a class of hands a player can picture, or "". */
function callers(d, b) {
  if (d.board.some((c) => d.board.filter((x) => rank(x) === rank(c)).length > 2)) return "";
  const s = shares(b.stay, d.board);
  const kind = kindOfAll(b.stay, d) || (s.big >= SAY.most ? "two pair or better" : s.big + s.top >= SAY.most ? "top pair or better" : "");
  return kind ? `When you are called, it is mostly by ${kind}, so this is a pure bluff.` : "";
}
const lastAct = (d, p, street) => (d.trail || []).filter((x) => x.a && x.p === p && x.street === street).at(-1)?.a;
/** What the betting so far says about the other player's hands on the turn and river, where it bears on the choice: {id, text} or null. */
function story2(d, m, x) {
  if (d.street < 2 || d.toCall > 0 || ["size", "only", "none", "clear", "noise", "lean", "same"].includes(x.code)) return null;
  const [me, foe] = [d.view.player, 1 - d.view.player];
  const up = isAggro(d.acts[x.top]);
  const o = m.foe;
  const s = shares(m.theirs, d.board);
  const trips = d.board.some((c) => d.board.filter((y) => rank(y) === rank(c)).length > 2);
  const l = [];
  // The card that just came.
  const card = d.board.at(-1);
  const t = rank(card);
  const same = d.board.filter((c) => suit(c) === suit(card)).length;
  if (!up && d.board.filter((c) => rank(c) === t).length === 1 && !d.hero.cards.some((c) => rank(c) === t) && W(m.theirs.filter(([c]) => COMBOS[c].some((y) => rank(y) === t))) >= SAY.many * W(m.theirs)) l.push(["card helps", `The ${RANK[t]} on the ${m.river ? "river" : "turn"} paired many of ${o}'s hands.`]);
  if (!up && same === 3 && read(d.hero.cards, d.board).cat !== "flush" && W(m.theirs.filter(([c]) => read(COMBOS[c], d.board).cat === "flush")) >= 0.15 * W(m.theirs)) l.push(["card flush", `The ${["club", "diamond", "heart", "spade"][suit(card)]} on the ${m.river ? "river" : "turn"} gave some of ${o}'s hands a flush.`]);
  // What the call on the flop left.
  const bet = (d.trail || []).some((y) => y.a && y.p === me && y.street === 1 && isAggro(y.a));
  if (d.street === 2 && bet && lastAct(d, foe, 1)?.t === "c") {
    if (up && ["bluff", "semi"].includes(x.code) && s.weak >= 0.5) l.push(["called weak", `${o} called your flop bet, but more than half of the hands it still has are without a pair.`]);
    if (!up && 1 - s.weak >= 0.65) l.push(["called pair", `${o} called your flop bet, and most of the hands it still has are a pair or better.`]);
  }
  // What a check gave away.
  const now = lastAct(d, foe, d.street);
  const street = now?.t === "x" ? d.street : !now && lastAct(d, foe, d.street - 1)?.t === "x" ? d.street - 1 : 0;
  if (up && !trips && street && ["bluff", "semi", "value", "thin"].includes(x.code) && s.big <= 0.12) l.push(["checked", `${o} checked${street < d.street ? ` the ${["", "flop", "turn"][street]}` : ""}, and seldom has two pair or better here.`]);
  return l.length ? told(d, "plain late", l, 30)[1] || null : null; // only an addition: not again and again
}

function say(d, m, x, o, best, b, did = "", i = -1) {
  const board = d.board;
  const from = m.theirs;
  const worse = (l) => like(m.worse(l), m.worse(from), d);
  const better = (l) => like(m.over(l), m.over(from), d, true);
  const me = own(d);
  const S = cap(me[0]);
  const last = m.last;
  const alt = d.acts[x.alt];
  const act = best.t === "b" ? "bet" : "raise";
  const dr = !m.river && draw(read(d.hero.cards, board));
  switch (x.code) {
    case "noise": {
      if (isHint(d)) return join([HINT_SAY, ...(m.need ? [leaning(d, m)] : [`The estimate most often goes for ${ing(best)}.`])]);
      if (isLate(d)) return join([agreeSay(d), `The solver most often goes for ${ing(best)} here.`, d.toCall > 0 ? `${priced(d)}, whatever they hold.` : stand(d, m)]);
      if (isShut(d)) return join([shutSay(d.view), `It most often goes for ${ing(best)}.`, d.toCall > 0 ? `${priced(d)}, whatever they hold.` : stand(d, m)]);
      if (/seldom takes this line/.test(x.lead)) return join(["There is no sure answer here.", ...(m.need ? [`The solver hardly ever plays the hand this way, so what ${o} holds is partly a guess.`, leaning(d, m)] : ["The solver hardly ever plays the hand this way, so it has not worked out well what comes next.", "Take this one as uncertain."])]);
      if (x.lead.startsWith(AGREE_SAY)) return `${AGREE_SAY} The solver most often goes for ${ing(best)} here.`;
      if (turnDoubt(d)) return `${TURN_SAYS} The solver most often goes for ${ing(best)} here.`;
      return `Take this answer as uncertain: the solver most often goes for ${ing(best)}, yet ${ing(alt)} does better in its own sums. There is no lesson in that.`;
    }
    case "clear": {
      const s = byPrice(d);
      const pays = kindOf(d.acts[s.wrong]) === "fold";
      return join([stand(d, m), `${priced(d)}, and you ${pays ? "win far more often than that" : "win far less often than that"}.`, `The solver seldom gets here, so we know ${o}'s hands only roughly. But even if two out of three of the ${pays ? "worse" : "better"} ones were missing, the call would still ${pays ? "pay" : "lose money"}.`]);
    }
    case "lean": return lean(d, m, x, o, best, alt, b);
    case "same": return either(d, m, b, best, alt, x);
    case "size": return size(d, x, o, act, m, i);
    case "value": case "thin": case "raise": {
      const thin = b.beats < 0.62;
      const pays = thin ? `Some better hands call too, but worse ones${worse(b.stay)} call a little more often, so the ${act} still earns.` : `Worse hands${worse(b.stay)} will still pay you, so ${act} and let them.`;
      const else_ = m.river ? (last || d.toCall > 0 ? "This is your last chance to get paid." : m.check && m.check.bets < SAY.half ? `If you check, ${o} mostly checks too and you win nothing more.` : "")
        : b.foldEq >= 0.25 && b.fold >= 0.2 ? "And whoever folds gives up a real chance to catch up." : d.street === 2 && last && !(d.toCall > 0) && b.foldEq < 0.1 ? "If you check, only the river is left to get paid."
        : d.street === 2 && !last && m.check && m.check.bets <= 1 - CLEAR ? `If you check, ${o} mostly checks too, and a chance to get paid is gone.` : last && !(d.toCall > 0) ? `A check would let ${o} see the next card for free.` : "";
      return join([stand(d, m), pays, else_]);
    }
    case "bluff": {
      if (b.aim === "folds") return `${o} has hardly anything left that can call here. A ${act} takes the pot right away${m.equity > 0.5 ? ", while you are ahead" : ", whatever your own cards are"}.`;
      const win = m.equity < 0.15 ? `${missedDraw(d) || S} will almost never win at showdown.` : m.equity < 0.4 ? `${S} will not win often at showdown.` : stand(d, m);
      return join([win, `But a ${act} makes better hands${better(b.folds)} fold, and that is how you win this pot.`, m.river && b.fold - b.fold0 >= WORTH ? helped(d, m, b, o) : b.eq < 0.15 ? callers(d, b) || "When you are called you are nearly always beaten, so this is a pure bluff." : ""]);
    }
    case "semi": return join([stand(d, m), `A ${act} can win the pot now, because better hands${better(b.folds)} fold.`, dr ? "And if you get called, you can still hit your draw." : "And if you get called, you still win some of the time."]);
    case "deny": return join([m.beats > 0.5 ? `${stand(d, m)} But ${verb(me, "it is", "they are")} easy to catch.` : stand(d, m), `Hands${like(b.folds, from, d)} fold to a ${act}, and ${b.foldEq >= SAY.many ? "many" : "some"} of them would have beaten you by the end. So win it now instead of giving them more cards.`]);
    case "wanted": return join([stand(d, m), `If ${o} folds, fine. If ${o} calls, even better: there is more to win later than there is in the middle now.`, b.better >= SAY.better ? `And some better hands${better(b.folds)} fold right away.` : ""]);
    case "trap": return join([stand(d, m), `Let ${o} do the betting: after a check it bets ${m.check.bets >= SAY.most ? "most of the time" : "often enough"}, and ${m.check.beats >= CLEAR ? "mostly with worse hands" : "about half of those hands are worse than yours"}.`, b?.worseFold >= CLEAR && (m.river || b.foldEq < STAY) ? "If you bet first, most of those worse hands fold." : ""]);
    case "chase": return join([stand(d, m), `A bet would chase away ${most(b.worseFold)} of the hands you beat${worse(b.folds) && `, hands${worse(b.folds)}`}.`, "Check, and they stay in the pot with you."]);
    case "worth": return best.t === "x" ? join([stand(d, m), `You do not want a fold: this hand can win more than what is in the middle. Check and give ${o} room to put more money in.`]) : join([stand(d, m), `You do not want a fold: this hand can win more than what is in the middle. A call keeps ${o} in.`]);
    case "neither": {
      const [f, c] = [b.fold >= SAY.few ? worse(b.folds) : "", better(b.stay)];
      const end = m.river ? (last ? "So check and show your hand." : "So a bet gains nothing. Check.") : m.beats >= SAY.half ? told(d, "plain neither end", [["end bigger", "So a bet only makes the pot bigger when you are behind."], ["end wrong hands", "So a bet builds the pot against the wrong hands."], ["end small", "So a bet gains nothing. Check and keep the pot small."]])[1] : "So a bet gains nothing. Check and keep the pot small.";
      if (b.fold >= SAY.few && lively(m)) return join([stand(d, m, did === "raise" && m.beats >= 0.5 ? ", so a bet looks natural" : ""), b.beats > 1 - CLEAR ? `Ask who calls a bet: about half of those hands beat you.` : `Ask who calls a bet: mostly better hands${c}.`, b.beats > 1 - CLEAR ? "So a bet gains nothing. Check and keep the pot small." : end]);
      // Hardly more than half of what calls is better: then a bet is not "behind when called", it only gains nothing.
      if (b.beats > 1 - CLEAR) return join([stand(d, m, did === "raise" && m.beats >= 0.5 ? ", so a bet looks natural" : ""), b.fold < SAY.few ? `${o} hardly ever folds to a bet here, and about half of what calls beats you.` : `${did === "raise" && m.beats >= 0.5 ? "But if" : "If"} you bet, the worse hands${f} fold, and about half of what calls beats you.`, m.river && last ? end : m.river ? "So a bet gains nothing. Check." : "So a bet gains nothing. Check and keep the pot small."]);
      if (b.fold < SAY.few) return join([stand(d, m), `${o} hardly ever folds to a bet here, and it is mostly better hands${c} that call.`, end]);
      // Whoever has bet a hand that is often ahead had a thought worth taking up.
      if (did === "raise" && m.beats >= 0.5) return join([stand(d, m, ", so a bet looks natural"), `But the worse hands${f} fold, and mostly better ones${c} call.`, end]);
      return join([stand(d, m), told(d, "plain neither words", [
        ["who calls", `Ask who calls a bet: mostly better hands${c}. And who folds: mostly hands you beat already${f && `,${f}`}.`],
        ["if you bet", `If you bet, the worse hands${f} fold, and mostly better ones${c} call.`],
      ])[1], end]);
    }
    case "folds":
      if (best.t === "c") return join([story(d, m), m.equity >= m.need && m.equity < 0.5 ? `${priced(d)}, and you do${m.later ? " if nobody bets again" : ""}.` : stand(d, m), `A raise would need a lot of folds, and ${o} does not fold enough.`]);
      return join([stand(d, m), `So a bet needs folds, and ${o} does not fold often enough: ${b.beats < 0.5 && better(b.stay) ? `hands${better(b.stay)} call` : "too many hands call"}.`, hurts(d, m, b), m.river ? (last && m.equity >= SAY.few ? "So check and show your hand." : "Check and give up the pot if you have to.") : "Check and see what the next card brings."]);
    case "free": return join([stand(d, m), `You act last, so a check shows you the next card for free. ${b.raise >= 0.1 ? `If you bet, ${o} can raise and make you pay for it.` : `A bet does not win the pot often enough to be worth more than that.`}`]);
    case "raised": return join([stand(d, m), lively(m) && b.beats <= 0.5 && better(b.stay) ? `When you bet, mostly better hands${better(b.stay)} stay in, and some of them raise.` : `The trouble with a bet is the raise: when ${o} raises, you are usually beaten.`, m.river && last ? "So check and show your hand." : "A check keeps the pot small and keeps you in the hand."]);
    case "showdown": return `${S} can still win if you both check, because ${o} also gets here with worse hands${worse(from)}. A bluff gives that up: when it is called, you ${b.eq < SAY.few ? "nearly always" : "mostly"} lose.`;
    case "giveUp": return join([`${S} still ${verb(me, "wins", "win")} some of the time if you check.`, `A bet risks that for little: ${o} folds only about as often as the bet needs, and when it is called you seldom win.`]);
    case "price": case "rake": case "later":
      if (best.t === "f") return folding(d, m, x, o, did);
    // falls through
    case "implied": return calling(d, m, x, o);
    case "raiseCosts": return join([story(d, m), `Folding and calling come to about the same, so either is fine. Only a raise goes wrong${effect(d, m, b) ? ":" : "."}`, only(effect(d, m, b)).replace(/^A/, "a").replace(/^Going/, "going")]);
    case "callOnly": return lively(m) ? join([stand(d, m), `After a raise, mostly better hands${better(b.stay)} stay in.`, "Just call."]) : join([stand(d, m), `Raise, and worse hands${b.better < 0.5 ? worse(b.folds) : ""} fold while better ones${better(b.stay)} stay.`, m.river ? "Just call, and you still win against the worse ones." : "Just call, and the worse ones stay in too."]);
    case "keep": return join([stand(d, m), `A raise would make ${most(b.worseFold)} of the hands you beat fold${worse(b.folds) && `, hands${worse(b.folds)}`}.`, m.river ? "Call, and they still pay you what they have bet." : "Call, and they stay in and may bet again."]);
    case "bluffRaise": return join([stand(d, m), `A call is good enough by itself, so do not turn this hand into a bluff: after a raise, mostly better hands${better(b.stay)} stay.`]);
    case "favourite": return join([stand(d, m), `Even when a ${act} is called, you win more often than not by the end.`, b.better >= SAY.better && b.fold >= SAY.few ? `And some better hands${better(b.folds)} fold right away.` : ""]);
    case "twoWays": return join([stand(d, m), `A ${act} can win in two ways: better hands${better(b.folds)} fold now, and when you are called you still win a good part of the time.`]);
    case "evenCalls": return join([stand(d, m), EVEN, last ? "So check and show your hand." : "Check and keep the pot small."]);
    case "first": case "few": return join([stand(d, m), helping(d, m, x.code, b)]);
    case "take": return join([stand(d, m), `${o} folds ${b.fold >= SAY.most ? "most of the time" : "often"} to a ${act}, and those hands could still have caught up now and then. So take the pot while you are ahead.`]);
    case "noEdge": return join([stand(d, m), "You are ahead of many hands that call a bet, but by the end they win more often than you do.", "So a bet gains nothing. Check and keep the pot small."]);
    case "grown": {
      const kick = anyOther(d, m, b);
      return join([`Worse hands${worse(b.stay)} do call a bet.`, `But then the pot is bigger, and the betting that follows costs this hand more than it wins.`, kick && `${kick} that calls has you beaten.`]);
    }
    case "raisedOften": return join([stand(d, m), `The trouble with a bet is the raise: ${o} raises often, and then you win less than half the time in a much bigger pot.`, "A check keeps the pot small and keeps you in the hand."]);
    case "wait": return join([stand(d, m), `There is no hurry to bet: many of the hands you beat${worse(b.folds) && `, hands${worse(b.folds)},`} would fold, and they seldom catch up anyway.`, "Check, and they may still pay you later."]);
    case "noGain": return join([stand(d, m), `If you bet, ${most(b.worseFold)} of the hands you beat fold, and ${b.beats < 0.5 ? "more than half" : "nearly half"} of those that call have you beat.`, "So check and show your hand."]);
    case "evenBluff": return join([m.equity < 0.15 ? `${S} will almost never win at showdown.` : m.equity < 0.4 ? `${S} will not win often at showdown.` : stand(d, m), `But ${o} folds only about as often as a bluff needs to break even, so ${d.ev[b.i] >= 0.01 * d.pot ? "checking is better" : `a bet${Math.max(...d.ev.filter((_, j) => isAggro(d.acts[j]))) >= 0.01 * d.pot ? " of this size" : ""} earns nothing either`}.`]);
    case "foldsOnly": return `A bet would be a bluff here, because almost nothing worse calls it. And ${o} folds only about as often as that bluff needs to break even.`;
    case "raiseNoEdge": return join([stand(d, m), "You are ahead of many hands that stay in after a raise, but by the end they win more often than you do.", "A call keeps the pot smaller."]);
    case "waitCall": return join([stand(d, m), `There is no hurry to raise: many of the hands you beat${worse(b.folds) && `, hands${worse(b.folds)},`} would fold, and they seldom catch up anyway.`, "Call, and they may bet again."]);
    case "risk": return join([stand(d, m), `${alt.allin ? "Going all-in" : "This bet"} risks ${bb(alt.to - d.view.bets[d.view.player])} bb to win ${bb(d.pot)} bb. When only better hands call, that has to win the pot at once ${times((alt.to - d.view.bets[d.view.player]) / (alt.to - d.view.bets[d.view.player] + d.pot))}.`]);
    case "none":
      // Ahead now and behind by the end, and the better hands that fold do not make up for it: that is a reason, and no single one of those that because() knows.
      if (endsBehind(d, x)) return join([stand(d, m), "You are ahead of many hands that call a bet, but by the end they win more often than you do.", b.better >= SAY.better ? "Some better hands fold too, but that does not make up for it." : "", "So check."]);
      return join([b ? "" : stand(d, m), `The solver does prefer ${ing(best)} here, but we cannot point to one clear reason.`, b && isAggro(best) && speaksAgainst(b) ? madeUp(m, b) : effect(d, m, b)]);
  }
  return "";
}

/** "Any other ten", where the hand is a pair with a board card and whoever calls with the same pair has the better of it; "" where the kicker is not the trouble. */
function anyOther(d, m, b) {
  const on = d.board.map(rank);
  const r = d.hero.cards.map(rank).filter((x) => on.includes(x));
  if (r.length !== 1 || read(d.hero.cards, d.board).group > 4) return "";
  const same = b.stay.filter(([c]) => COMBOS[c].some((x) => rank(x) === r[0]));
  const lost = W(m.over(same)) / (W(same) || 1);
  return W(same) < 0.05 * W(b.stay) ? "" : lost >= 0.98 ? `Any other ${RANK[r[0]]}` : lost >= 0.85 ? `Nearly any other ${RANK[r[0]]}` : "";
}

/** What the player's own cards take away from the hands that would call. */
function helped(d, m, b, o) {
  const x = blocks(d, m.open, b.all0);
  return x ? `Your ${cardName(x.card)} helps: it takes away some of the ${x.kind || "hands"} ${o} would call with.` : `Your own cards help: you hold cards ${o} would need to call.`;
}
/** The other way round: a card that takes away hands that would have folded, so another hand makes the better bluff. */
function hurts(d, m, b) {
  const x = m.river && b.fold - b.fold0 <= -WORTH && blocks(d, m.open, b.folds0);
  return x ? `Your ${cardName(x.card)} works against a bluff: it takes away some of the ${x.kind || "hands"} that would fold.` : "";
}
/** The same for a call on the river that is near its price: a card that takes away hands that win, or some that lose. */
function held(d, m, call) {
  const far = m.beats - m.wins0;
  if (!m.river || Math.abs(m.equity - m.need) > 0.12 || (call ? far < WORTH : far > -WORTH)) return "";
  const x = blocks(d, m.open, call ? m.overOpen : m.underOpen);
  return !x ? "" : call ? `Your ${cardName(x.card)} helps: it takes away some of the ${x.kind || "hands"} that beat you.` : `Your ${cardName(x.card)} works against you here: it takes away some of the ${x.kind || "hands"} you beat.`;
}

const DOES = { fold: "folds", check: "checks", call: "calls" };
const does = (a) => DOES[kindOf(a)] || (a.t === "b" ? "bets" : "raises");
/**
 * Two kinds of play that are close: the first sentence stands beside a grade, so after a right answer it says how little the other one
 * costs, and after one without a grade which way the solver leans. Never that nobody knows.
 */
function level(d, i, x, best, g) {
  const alt = d.acts[x.alt];
  // A flop where several solutions have to agree (agree.js): the other play has no grade, so it is not called fine either.
  if (agreed(d) && counts(g) && kindOf(d.acts[i]) === kindOf(best) && kindOf(alt) !== kindOf(best) && !voted(d, x.alt)) return `${cap(ing(best))} is the safe answer here. ${cap(ing(alt))} ${x.gap < 0.01 * x.stake ? "may be just as good" : x.gap < 0.02 * x.stake ? "may be nearly as good" : "looks worse"}, but that depends on exactly which hands you both have.`;
  if (x.code === "same") {
    const [p, q] = [ing(best), ing(alt)];
    // The play without a grade: that it has none stands in the same sentence, or it would go first where room is short.
    if (!counts(g) && kindOf(d.acts[i]) !== kindOf(best) && !g.thin && !g.under && !g.anySize && !lateOpen(g)) {
      const share = sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kindOf(d.acts[i])));
      if (share < 0.15) return `${cap(p)} and ${q} are too close to tell apart. The solver ${share < 0.01 ? "hardly ever" : "seldom"} ${does(d.acts[i])} here, so ${ing(d.acts[i])} gets no grade.`;
      if (isAggro(d.acts[i])) return `${cap(p)} and ${q} are too close to tell apart. The solver seldom picks your size, so it gets no grade.`;
    }
    return told(d, "plain same words", [["equal", `${cap(p)} and ${q} are so close that it does not matter which you pick.`], ["either", `Either is fine here: ${p} and ${q} earn about the same.`], ["no mistake", `No mistake to make here, because ${p} and ${q} come to about the same.`]])[1];
  }
  const often = sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kindOf(best)));
  const other = sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kindOf(alt)));
  const even = counts(g) && Math.abs(often - other) < 0.05 && x.gap > 0; // "more often" would make something of nothing
  if (x.gap < 0 && !counts(g) && kindOf(d.acts[i]) === kindOf(best) && kindOf(d.acts[d.ev.indexOf(Math.max(...d.ev))]) !== kindOf(best)) return ""; // this size has no grade: below
  if (g.thin) return ""; // below
  // The play without a grade is itself the one that came out ahead.
  if (x.gap < 0 && !counts(g) && kindOf(d.acts[i]) !== kindOf(best) && d.ev[i] === Math.max(...d.ev)) return `The solver mostly ${does(best)} here. ${cap(ing(d.acts[i]))} comes out a little ahead, but by too little to call it better.`;
  if (x.gap < 0) return `Both are fine here: the solver ${does(best)} ${often >= 0.97 ? "nearly every time" : often >= 0.6 ? "most of the time" : often - other < 0.05 ? "about half the time" : "more often"}, and ${ing(alt)} earns at least as much.`;
  if (x.late && lateOpen(g) && kindOf(d.acts[i]) !== kindOf(best)) return `${cap(ing(best))} is the better play here, but ${rangesSay(g)} that, so ${ing(alt)} gets no grade.`;
  if (g.ranges === "lead" && kindOf(d.acts[i]) !== kindOf(best)) return `${cap(ing(best))} is a little better here, but ${rangesSay(g)} that, so ${ing(alt)} gets no grade.`;
  if (g.ranges === true && kindOf(d.acts[i]) !== kindOf(best)) return `${cap(ing(best))} looks better here, but that depends on exactly which hands you both have, so ${ing(alt)} gets no grade.`;
  if (!counts(g) && kindOf(d.acts[i]) !== kindOf(best)) return often >= 0.9 ? `The solver nearly always ${does(best)} here, but it gains too little to call ${ing(alt)} wrong.` : `The solver leans towards ${ing(best)}, but by too little to call ${ing(alt)} wrong.`;
  if (!counts(g)) return ""; // about the size: below
  const cost = x.gap / x.stake;
  const costs = cost < 0.01 && x.gap < 0.5 ? "costs almost nothing" : cost < 0.02 ? `costs little${x.gap >= 1 ? " next to a pot this big" : ""}` : "is not far behind";
  return `${even ? `The solver ${does(best)} about as often as it ${does(alt)}` : often >= 0.8 ? `${cap(ing(best))} is the solver's play` : `The solver ${does(best)} more often`}, but ${ing(alt)} ${costs}.`;
}
/** An answer without a grade because of a size alone. */
function sized(d, i, best, x, g) {
  if (g.under) return `A ${g.under} is right here, but this size earns less than ${g.under === "bet" ? "a check" : "not raising"}, and we cannot tell well enough which size is right.`;
  if (g.anySize) return `${kindOf(d.acts[i]) === kindOf(best) ? "The play is right." : `${cap(ing(d.acts[i]))} is right too.`} Which size is best cannot be told here.`;
  if (g.thin) return `The solver goes for ${ing(d.acts[i])} only now and then with this hand. That is too seldom to call it right, and it loses too little to call it wrong, so it gets no grade.`;
  if (counts(g) || x.code === "noise") return "";
  if (x.code === "clear") { const s = byPrice(d); return `${cap(ing(d.acts[s.right]))} is better than ${ing(d.acts[s.wrong])} here, that much is sure. Whether a raise does better still, we cannot say.`; }
  const top = d.ev.indexOf(Math.max(...d.ev));
  const mine = kindOf(d.acts[i]);
  if (lateOpen(g) && kindOf(d.acts[top]) === mine) return `${mine === kindOf(best) && x.code !== "same" && !(x.gap < 0) ? `The solver ${does(best)} here as well. ` : ""}Another size does better, but ${rangesSay(g)} that, so yours gets no grade.`;
  // Close to the usual size of a bet, and a little behind another one.
  if (kindOf(d.acts[top]) !== mine) return x.code !== "lean" || x.gap < 0 ? `${cap(ing(d.acts[top]))}${isAggro(d.acts[top]) ? " at another size" : ""} comes out a little ahead, but by too little to call ${ing(d.acts[i])} wrong.` : "";
  if (!isAggro(d.acts[i])) return mine === kindOf(best) ? "" : `The solver ${does(best)} more often, but the two are too close to call ${ing(d.acts[i])} wrong.`;
  return `${mine === kindOf(best) && x.code !== "same" && !(x.gap < 0) ? `The solver ${does(best)} here as well. ` : ""}Another size comes out a little ahead, but by too little to call yours wrong.`;
}
/** What speaks for the solver's play where it is only a little ahead. */
function lean(d, m, x, o, best, alt, b) {
  const y = x.deep;
  const both = !x.late && y?.code !== "grown" ? sides(d, m, b, best, alt) : "";
  if (both) return join([stand(d, m), both]);
  const why = y && speaks(y) && say(d, m, y, o, best, b);
  if (!why) return either(d, m, b, best, alt, x);
  // Beside a fold that costs little, nothing is said against folding.
  return join([why.replace(/, so folding would give up .*?\./, "."), !x.late && best.t === "c" && alt.t === "f" && m.later && m.kept < m.equity - 0.05 ? "What makes it close: more bets can follow." : ""]);
}
/** Do the words of effect() speak against this bet? Better hands stay and nothing better folds. */
const speaksAgainst = (b) => b.beats < 0.55 && b.better < SAY.better;
/** What a bet has going for it although better hands call: the hands that give up could still have won. */
const madeUp = (m, b) => (!m.river && b.foldEq >= 0.2 && b.fold >= 0.2 ? `What speaks for a ${b.a.t === "b" ? "bet" : "raise"}: some of the hands that fold would have won by the end.` : "");
/** The same where the folds had little chance: the hand still wins when called, or the folds alone pay for the bet. */
const speaksFor = (m, b) => (!m.river && b.eq >= SAY.many ? `What speaks for a bet: when ${m.foe} calls, you still win a good part of the time.` : b.fold >= b.need ? `What speaks for a bet: ${m.foe} folds often enough to pay for it.` : "");
const EVEN = "About as many worse hands call a bet as better ones, so it gains little.";
/** The words for helps(): what a river bet has going for it although better hands call at least as often as worse ones. */
function helping(d, m, why, b) {
  if (why === "first") return `${m.beats >= SAY.most ? "But if" : "If"} you check, ${m.foe} often bets, and mostly with hands that beat you. Bet yourself, and worse hands${like(m.worse(b.stay), m.worse(m.theirs), d)} call too.`;
  if (why === "few" && b.beats >= 0.48) return `About as many worse hands call as better ones, and some better hands${like(m.over(b.folds), m.over(m.theirs), d, true)} fold on top of that.`;
  if (why === "few") return `${b.beats < 0.1 ? "Hardly any worse hands call" : b.beats < 0.44 ? "More better hands than worse ones call" : "A few more better hands than worse ones call"}, but some better hands${like(m.over(b.folds), m.over(m.theirs), d, true)} fold, and that makes up for it.`;
  return "";
}
/** The strongest thing that speaks for a bet or raise, as the end of "For a bet: ...", or "". */
function forBet(d, m, b) {
  const it = b.a.t === "b" ? "bet" : "raise";
  const on = it === "bet" ? "call" : "stay in";
  const worse = like(m.worse(b.stay), m.worse(m.theirs), d);
  const better = like(m.over(b.folds), m.over(m.theirs), d, true);
  const pays = b.beats >= CLEAR && (m.river || b.eq >= 0.48);
  const gone = b.better >= SAY.better && b.fold >= SAY.few && better;
  if (pays && worse) return gone && m.beats < 0.75 ? `worse hands${worse} ${on}, and better ones${better} fold` : `worse hands${worse} ${on}`;
  if (gone) return `better hands${better} fold`;
  if (!m.river && b.foldEq >= 0.2 && b.fold >= 0.2) return `some of the hands that fold${eg(like(b.folds, m.theirs, d)) && `${eg(like(b.folds, m.theirs, d))},`} would have beaten you by the end`;
  if (m.river && b.better >= SAY.already && b.fold >= SAY.chance && better) return `some better hands${better} fold`;
  if (!m.river && b.eq >= SAY.many) return `when ${m.foe} ${on === "call" ? "calls" : "stays in"}, you still win a good part of the time`;
  if (b.beats >= 0.3 && worse) return `some worse hands${worse} ${on}`;
  return b.fold >= b.need && !holds(d) && m.beats < SAY.half ? `${m.foe} folds often enough to pay for it` : "";
}
/** The strongest thing that speaks for the check, call or fold beside that bet, as the end of "For a check: ...", or "". */
function forRest(d, m, b, k) {
  const it = b.a.t === "b" ? "bet" : "raise";
  const on = it === "bet" ? "call" : "stay in after";
  const c = k === "check" && !m.last ? m.check : null;
  if (c && c.bets >= 0.3 && c.beats >= CLEAR && m.beats >= SAY.half) return `after it ${m.foe} often bets, and mostly with worse hands`;
  if (b.beats <= 1 - CLEAR && like(m.over(b.stay), m.over(m.theirs), d, true)) return `mostly better hands${like(m.over(b.stay), m.over(m.theirs), d, true)} ${on} a ${it}`;
  if (k === "fold") return "";
  if (!m.river && b.raise >= 0.1 && b.eqRaise !== null && b.eqRaise < SAY.better && it === "bet") return `a bet can be raised, and then you are usually behind`;
  if (b.worseFold >= CLEAR && m.beats >= SAY.half && (m.river || b.foldEq < 0.2)) return `a ${it} makes most of the hands you beat fold${eg(like(m.worse(b.folds), m.worse(m.theirs), d))}`;
  if (b.beats > 1 - CLEAR && b.beats < CLEAR) return `about half of the hands that ${on} a ${it} beat you`;
  if (!m.river && b.eq < 0.52) return `by the end, the hands that ${on} a ${it} win ${b.eq < 0.45 ? "more often than" : "about as often as"} you do`;
  const [few, up] = [like(m.worse(b.folds), m.worse(m.theirs), d), like(m.over(b.stay), m.over(m.theirs), d, true)];
  if (!m.river && m.beats >= SAY.most && b.fold >= SAY.chance && few) return `worse hands${few} that fold to a ${it} stay in, and can still pay you later`;
  if (b.beats <= 0.85 && up) return `some better hands${up} ${on} a ${it} too`;
  if (!m.river && m.last && k === "check" && draw(read(d.hero.cards, d.board))) return "you act last, so it shows you the next card for free";
  return "";
}
/** A choice between a bet or raise and something quieter that is too close to matter: what speaks for each, the solver's own play first. "" where one of the two has nothing that can be counted. */
function sides(d, m, b, best, alt) {
  if (!b || b.eq === null || isAggro(best) === isAggro(alt)) return "";
  if (Math.abs(d.ev[d.acts.indexOf(best)] - d.ev[d.acts.indexOf(alt)]) > 0.05 * d.pot) return ""; // without a grade is not yet close: the choice may lie between two others
  const k = kindOf(isAggro(best) ? alt : best);
  const [x, y] = [forBet(d, m, b), forRest(d, m, b, k)];
  if (!x || !y) return "";
  const l = [`For a ${b.a.t === "b" ? "bet" : "raise"}: ${x}.`, `For a ${k}: ${y}.`];
  return join(isAggro(best) ? l : l.reverse());
}
/** Two choices that come to the same: what speaks for each, without making one of them the better play. */
function either(d, m, b, best, alt, x) {
  // Words against a bet have no place beside a bet that earns as much, or looks a little better.
  const leansAway = x.code === "lean" && (isAggro(best) ? x.gap < -0.005 * d.pot : x.gap > 0) && !(isAggro(best) && isAggro(alt));
  const both = sides(d, m, b, best, alt);
  if (both) return join([stand(d, m), both]);
  if (b && b.eq !== null) {
    const does = speaksAgainst(b) && !leansAway ? madeUp(m, b) : effect(d, m, b);
    const words = !isAggro(best) && b.beats < 0.54 && /would have beaten you by the end\.$/.test(does) ? "" : does; // that speaks for the bet, and here the other play is named first
    const even = b.a.t === "b" && m.river && Math.abs(b.beats - 0.5) <= 0.06 && b.better < SAY.already ? EVEN : "";
    // Nothing yet that speaks for a bet: what does, or why it comes to the same, or that we see no reason.
    if (best.t !== "b" || (words && !(b.beats <= 0.45 && b.better < SAY.better && !/speaks for/.test(words)))) return join([stand(d, m), words || (x.code === "same" && helping(d, m, helps(d, m, b), b)) || even || (b.a.t === "b" && !leansAway && speaksFor(m, b))]);
    const good = helping(d, m, helps(d, m, b), b);
    return join([stand(d, m), good || words || even, good || (even && !words && x.code === "same") ? "" : "We see no clear reason to prefer the bet."]);
  }
  if (m.need === undefined) return stand(d, m);
  const gap = m.equity - m.need;
  const more = !m.later ? "" : gap > 0.05 && m.kept < m.equity ? `You would win often enough for this bet alone, but more bets can follow, and they eat up the difference.` : gap < -0.05 && m.kept > m.equity ? "You are short of the price for now, but you can win more later when you improve." : "";
  return join([story(d, m), more || (Math.abs(gap) <= 0.05 ? `${priced(d)}, and that is about how often you do.` : stand(d, m))]);
}
/** A size that the solver uses often is graded right though it earns less: then the words for the right idea at another size call it fine first. */
const fineSize = (text) => text.replace(/^The right idea, but (?:too (big|small)|another size earns more with this hand)\./, (_, w) => `This size is fine too, but ${w ? `a ${w === "big" ? "smaller" : "bigger"} one` : "another one"} earns a little more.`);
/** How a text on a wrong size begins. The verdict in Practice says this right above, so there it is left out (coach.js, size-view.js). */
export const ON_SCREEN = /^(?:The right idea, but too (?:big|small)|This size is a mistake here, but (?:betting|raising) itself is not)\. /;
/** Why the size `best` is better than `other` with this hand: {code, text, more, tip} from size-mark.js, or null. It names no size as wrong, so it stands after a right answer as well. */
export const sizeLine = (d, best, other) => (d.meet ? sizeWhy(d, best, other, { like: (l, from, better) => like(l, from, d, better), own: own(d) }) : null);
/** The right idea at another size. */
function size(d, x, o, act, m, i) {
  // The hands the size is about, by name: those that stay for the smaller bet and fold to the bigger one, or that pay the bigger one too.
  const mine = m.bets[i];
  const best = m.bets[x.top];
  const y = sizeLine(d, x.top, i);
  if (y) return join([`The right idea, but too ${mine.risk > best.risk ? "big" : "small"}.`, y.text, y.more]);
  const turn = (small, big) => { const stay = new Map(small?.stay || []); return (big?.folds || []).filter(([c, w]) => (stay.get(c) || 0) >= w); };
  if (/worse hands are only/.test(x.lead)) return `The right idea, but too big. The bigger ${act} drives out worse hands${mine && best ? like(m.worse(turn(best, mine)), m.worse(m.theirs), d) : ""} you want to be called by, so better hands make up more of what is left.`;
  if (/worse hands are still/.test(x.lead)) return `The right idea, but too small. Enough worse hands${best ? like(m.worse(best.stay), m.worse(m.theirs), d) : ""} would also pay the bigger ${act}, so ask them for more.`;
  if (/to the bigger one/.test(x.lead)) {
    const gone = mine && best ? like(m.over(turn(mine, best)), m.over(m.theirs), d, true) : "";
    // A pair that is ahead now and then is no bluff, though it wants the folds as well.
    return `The right idea, but too small. ${o} gives up more hands against the bigger ${act}${gone ? `, better hands${gone} among them` : ""}. ${best && bluffs(d, m, best) ? "A bluff lives on folds." : "You want those folds."}`;
  }
  if (x.more) return `The right idea, but too big. The bigger ${act} gets some more folds, but not enough to pay for what it risks.`;
  if (/bb more, and/.test(x.lead)) return `The right idea, but too big. The smaller ${act} gets nearly as much done, and you lose less when it fails.`;
  if (x.usual) return `The right idea, but too ${x.usual === "smaller" ? "big" : "small"}. When the solver ${act}s here, it mostly goes ${x.usual}${sizeSays(d, m, i, x) ? `. ${sizeSays(d, m, i, x)}` : ", with its other hands too."}`;
  return "The right idea, but another size earns more with this hand. We cannot point to one clear reason for it.";
}

/** What a bet of this size meets that the usual one does not, as far as the solution shows both. */
function sizeSays(d, m, i, x) {
  const [mine, best] = [m.bets[i], m.bets[x.top]];
  if (!mine || !best || mine.eq === null || best.eq === null) return "";
  if (x.usual === "smaller" && mine.beats <= 0.45 && best.beats - mine.beats >= 0.08) return "Against the bigger bet, more of the worse hands fold and mostly better ones stay.";
  if (x.usual === "bigger" && best.fold - mine.fold >= 0.1 && best.better >= SAY.better) return `Against the bigger one, ${m.foe} gives up more hands that beat you.`;
  return "";
}

const beatsFew = (d, m) => {
  const me = own(d);
  const b = m.beats;
  return `${cap(me[0])} ${verb(me, "beats", "beat")} ${b < 0.1 ? "almost none" : b < 0.3 ? "few" : b < 0.5 ? "fewer than half" : "more than half"} of them`;
};
const COUNT = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen"];
/** After the flop: where the line runs between the player's hand and the ones next to it (neighbour.js), or "". */
export function nextSay(d) {
  const n = beyond(d);
  if (!n) return "";
  const good = { fold: "stay in", check: "bet" }[n.side];
  // A bluff with a pair is not made because the pair is good enough.
  if (n.side === "bet" && !["value", "thin"].includes(d.meet.bets[mainOf(d)]?.aim)) return "";
  if (!good) return n.other ? `Do not go much lower: ${n.name} is ${n.side === "bet" ? "a check" : "a fold"} here.` : n.close ? `Do not go much lower: ${n.name} is only close here.` : `Even ${n.name} is good enough to ${n.side === "bet" ? "bet" : "stay in"} here.`;
  if (n.close) return n.side === "fold" ? `Even ${n.name} is only close here.` : `Even with ${n.name} a bet is only close here.`;
  if (!n.other) return `Even ${n.name} is a ${n.side} here.`;
  const more = n.side === "fold" && W(n.between) >= 0.03 * W(d.meet.theirs) ? like(n.between, d.meet.theirs, d) : "";
  return `${n.name} is good enough to ${good} here${more ? `: it also beats hands${more}, and yours does not` : ""}.`;
}
/** Which cards still to come make more of a hand that has no draw: "only two cards improve your hand: the other two fives". For a draw: that most cards do not. "" on a board where that is no help in saying. */
function improves(d) {
  const now = read(d.hero.cards, d.board);
  const left = Array.from({ length: 52 }, (_, c) => c).filter((c) => !d.hero.cards.includes(c) && !d.board.includes(c));
  if (draw(now)) return left.filter((c) => read(d.hero.cards, [...d.board, c]).group > now.group).length < 0.4 * left.length ? "most cards that can come do not help you" : "";
  const [y, x] = d.hero.cards.map(rank).sort((a, b) => a - b);
  const of = (r) => left.filter((c) => rank(c) === r).length;
  if (x === y) return of(x) === 2 ? `only two cards improve your hand: the other two ${plural(x)}` : "";
  const n = of(x) + of(y);
  return of(x) && of(y) ? `only ${COUNT[n]} cards improve your hand: the ${plural(x)} and the ${plural(y)}` : "";
}
const TWO_CARDS = "3bet two cards";
/** Why more betting is bad for a hand that has the price for this one bet: which hands bet again, and what has to come for this one to like that. */
function fragile(d, m) {
  const over = m.over(m.theirs);
  const next = toCome(d);
  const more = told(d, "plain to come", [next && ["to come 3bet", `this is not the last bet: ${next}${m.last ? "" : ", and you act first"}`], ["to come", `more bets are coming${m.last ? "" : ", and you act first"}`]].filter(Boolean))[1];
  const line = nextSay(d);
  if (W(over) < 0.25 * W(m.theirs)) { // what is ahead is not the trouble: what can still pass it is
    const under = m.worse(m.theirs);
    const pass = W(under) >= 0.1 * W(m.theirs) && m.wins(under) <= 0.78 ? "The hands you beat now can still pass you." : "";
    return line || pass ? join([`But ${more}.`, line, pass]) : `But ${m.last ? "" : "you act first and "}more bets are coming, and ${own(d)[0]} cannot stand many of those.`;
  }
  const help = d.street === 1 && reraisedBefore(d) && (turnAsks(d, m, "fold")?.[0] ?? TWO_CARDS) !== TWO_CARDS ? "" : improves(d); // what the turn has to bring is said there
  return join([`But ${more}.`, line, `Better hands${like(over, m.theirs, d, true)} can bet again on the ${d.street === 1 ? "turn" : "river"}${help ? `, and ${help}` : ""}.`]);
}
function folding(d, m, x, o, did) {
  const dr = !m.river && draw(read(d.hero.cards, d.board));
  if (x.code === "later") return join([story(d, m), told(d, "plain later price", [["later alone", "For this one bet alone you would win often enough."], ["later last", "If this were the last bet, you could call."], ["later fine", "The price of this one bet is not the problem."]])[1], fragile(d, m)]);
  if (x.code === "rake") return join([story(d, m), `${priced(d)}. You just about do, but the house takes its cut of the pot, and that makes the call a small loss.`]);
  const far = m.equity < 0.6 * m.need;
  const all = dr && m.beats < 0.3 && read(d.hero.cards, d.board).group < 2 ? allDraws(d) : null;
  if (all?.cards) return join([story(d, m), `Only ${COUNT[all.cards]} cards in the deck make your ${all.flush && (all.straight || all.gutshot) ? "flush or straight" : all.flush ? "flush" : "straight"}, and that is too few for what the call costs.`]);
  const waits = dr && m.beats < 0.3;
  const told_ = far && did === "call" && m.beats < 0.4; // the word on the player's call has said that most of them are better
  const known = / beat your /.test(story(d, m));
  return join([story(d, m), waits ? `${cap(own(d)[0])} would have to improve, and that does not happen often enough for what the call costs.` : told_ || known ? "" : `${beatsFew(d, m)}.`, far ? "" : held(d, m, false), waits ? "" : far ? "You would be paying to see a better hand." : `${priced(d)}, and ${m.equity > m.need - 0.03 ? `you fall just short${m.later && m.kept < m.equity - 0.02 ? ", with more bets still to come" : ""}` : "you do not get there"}.`]);
}
/** "Often ahead" of a full house would be an understatement. */
const ahead = (m) => (m.beats >= 0.9 ? "nearly always" : "often");
/** From so far above the price on, nobody needs the sum. */
const PLENTY = 0.12;
function calling(d, m, x, o) {
  if (x.code === "implied") {
    const dr = !m.river && draw(read(d.hero.cards, d.board)); // what the hand waits for is what pays: name it
    const next = toCome(d); // in a pot reraised before the flop the stacks are short enough to say how the rest goes in
    return join([story(d, m), `The price alone is a little short for ${own(d)[0]}. But ${dr ? `${hope(d, dr)}. Then` : "when you improve"} ${next && dr ? `there is still a lot to win: ${next.replace("two more of", "two more bets of")}. That makes up for it.` : "you can win more on later streets, and that makes up for it."}`]);
  }
  // A river where nothing beats the five cards on the board with the player's own: no hand is worse, and what does not beat the board shares the pot.
  if (shared(d)) return `The five cards on the board are your best hand here, so nobody can have less. Unless ${o} beats the board, you share the pot. ${priced(d)}, and with the pots you share you get there.`;
  if (m.equity >= 0.55 && m.beats >= 0.55) return join([stand(d, m), `Worse hands${like(m.behind, m.theirs, d)} ${raised(d) ? "raise" : "bet"} like this too, so folding would give up ${m.beats >= SAY.nearlyAll ? best1(d, m) : "the better hand more often than not"}.`]);
  const plenty = m.equity >= m.need + PLENTY;
  // A hand that lives on its draw: the draw comes first, then what it costs.
  if (drawTo(d, m)) return join([stand(d, m), m.beats < SAY.half || /makes (?:a|the best) flush/.test(stand(d, m)) ? "" : drawTo(d, m), plenty ? "You win clearly more often than this price asks for." : `${priced(d)}, and with the cards still to come you do.`]);
  // Pairs with a draw, and draws that are ahead as they are: worse hands bet, and the draw is the way out against the others.
  const more = !m.river && draw(read(d.hero.cards, d.board));
  const out = more ? `When you are behind, you can still improve: ${hope(d, more)}.` : "";
  return join([story(d, m), out ? "" : held(d, m, true), m.beats >= m.need ? plenty ? `${/, but /.test(story(d, m)) ? "E" : "But e"}nough worse hands${like(m.behind, m.theirs, d)} ${raised(d) ? "raise" : "bet"} like this, and you win clearly more often than this price asks for.` : `${priced(d)}, and enough worse hands${like(m.behind, m.theirs, d)} ${raised(d) ? "raise" : "bet"} like this.` : `${priced(d)}, and with the cards still to come you do.`, out]);
}
const shared = (d) => d.street === 3 && strength([...d.hero.cards, ...d.board]) === strength(d.board);
/** No pair, a draw, and behind more often than not: what makes the call good is the draw, also where a few hands without a pair are worse. */
const unmade = (d, m) => { const r = !m.river && m.beats < 0.5 && read(d.hero.cards, d.board); return !!r && r.group < 2 && !!draw(r); };
/** A call with a draw that is not ahead of most hands: the price is not the whole reason, so the draw is named. */
const drawTo = (d, m) => {
  const dr = !m.river && (m.beats < SAY.half || unmade(d, m)) && draw(read(d.hero.cards, d.board));
  return dr ? `When you are behind, you can still improve: ${hope(d, dr)}.` : "";
};

/* ---------- before the flop ---------- */

export const RANK = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
const shape = (d) => {
  const [y, x] = d.hero.cards.map(rank).sort((a, b) => a - b);
  return { x, y, pair: x === y, suited: suit(d.hero.cards[0]) === suit(d.hero.cards[1]), gap: x === 12 && y < 4 ? y + 1 : x - y };
};
/** What the cards can turn into, or "". */
function trait(d) {
  const { x, y, pair, suited, gap } = shape(d);
  if (pair) return x >= 8 ? "is a big pair" : "can turn into a set";
  if (suited && gap <= 3) return "can make straights and flushes";
  if (suited) return x === 12 ? "can make the best flush" : "can make a flush";
  if (y >= 8) return "makes strong top pairs";
  return gap <= 2 ? "can make a straight" : "";
}
/** One ace with a smaller card, where that by itself brings some more folds (preflop-why.js counts them with and without the player's cards). */
const acesGone = (d, r) => { const s = shape(d); return s.x === 12 && s.y < 10 && r.fold - r.fold0 > 0.005; };
/** Two small cards, and nearly everything the raiser holds has a bigger one: the other weakness of a hand beside a bad kicker and a wide gap. */
const small = (d, l) => { const s = shape(d); return !s.pair && s.x <= 6 && W(l.filter(([c]) => Math.max(...COMBOS[c].map(rank)) > s.x)) >= 0.8 * W(l); };
const clumsy = (d) => { const s = shape(d); return !s.pair && !s.suited && s.gap >= 4 && s.y < 8 && !(s.x === 12 && s.y < 4); };
/** Is there something about the hand that could make a player want to open it? Nobody is tempted by 32o or J4o. */
export const tempting = (d) => { const s = shape(d); return s.pair || s.x >= 10 || (s.suited && (s.x >= 8 || s.gap <= 3)) || (s.x >= 8 && s.y >= 6); };
/** Combos of a range by class weights, or [[combo, weight]], without the player's cards. */
const free = (d, w) => (Array.isArray(w) && Array.isArray(w[0]) ? w : COMBOS.map((_, c) => [c, w[CLASS[c]] || 0])).filter(([c, q]) => q > 1e-4 && !COMBOS[c].some((z) => d.hero.cards.includes(z)));
/** When they hold one of the player's ranks too, is their other card usually the higher one? Gives that rank, or -1. */
function outkicked(d, list) {
  const { x, y, pair } = shape(d);
  if (pair) return null;
  let [up, down] = [0, 0];
  for (const [c, w] of list) {
    const [p, q] = COMBOS[c].map(rank).sort((a, b) => b - a);
    if (p === q) continue;
    const other = p === x ? [q, y] : q === x ? [p, y] : p === y ? [q, x] : q === y ? [p, x] : null;
    if (!other || other[0] === other[1]) continue;
    other[0] > other[1] ? (up += w) : (down += w);
  }
  const all = W(list);
  return (up + down) / all >= SAY.share && up / (up + down) >= SAY.kicker ? [x, y] : null;
}
const kicker = (d, who, list) => {
  const k = outkicked(d, list);
  const a = (r) => `${r === 6 || r === 12 ? "an" : "a"} ${RANK[r]}`;
  return k ? told(d, "plain kicker words", [
    ["better card", `When ${who} ${a(k[0])} or ${a(k[1])} too, the other card is usually better than yours.`],
    ["second best", `Pair your ${RANK[k[0]]} or your ${RANK[k[1]]}, and if ${who} one as well, you are usually second best.`],
  ])[1] : "";
};
function foeRange(d, m) {
  const reach = d.view.seats[m.seat].reach;
  const wide = sum(COMBOS.map((_, c) => reach[CLASS[c]])) / 1326;
  const l = free(d, reach);
  const part = (f) => W(l.filter(([c]) => f(...COMBOS[c].map(rank).sort((a, b) => b - a)))) / W(l);
  const top = part((x, y) => (x === y && x >= 8) || (x === 12 && y >= 10));
  const big = part((x, y) => x === y || y >= 8);
  const did = !m.raised ? "limps" : m.raises > 1 ? "reraises" : "raises";
  const o = m.foe;
  if (modelLimper(d, o)) return told(d, "plain limper words", [
    part((x) => x > shape(d).x) >= 0.5 && ["limp higher", `${o} only limped, so we expect many weak hands, but often a higher card than yours.`],
    duel(m, l).ahead >= SAY.most && ["limp behind", `${o} only limped, so we expect a loose player who mostly has less than you.`],
    ["limp loose", `${o} only limped, which we take for a loose player with many weak hands.`],
    ["limp weak", `We take ${o} for a loose player here, one who limps many weak hands.`],
  ].filter(Boolean).slice(0, 3))[1];
  // What sets this seat apart: a reraise, how many were still to act, how many hands it plays.
  const weak = part((x, y) => x !== y && y < 8);
  const aces = "big pairs, ace-king and ace-queen";
  if (m.raises > 1) {
    if (top >= SAY.most) return told(d, "plain foe words", [["foe strong", `A reraise from ${o} is mostly ${aces}.`], ["foe few", `${o} reraised, and that is a small group of hands: mostly ${aces}.`]])[1];
    if (weak >= SAY.weak) {
      // Which ones says more than that there are some: the commonest two that are neither a pair nor two big cards.
      const by = new Map();
      for (const [c, w] of l) { const [p, q] = COMBOS[c].map(rank).sort((a, b) => b - a); if (p !== q && q < 8) ((k) => by.set(k, (by.get(k) || 0) + w))(className(CLASS[c])); }
      const two = [...by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k).join(" and ");
      return told(d, "plain foe words", [["foe mixed", `${o} reraises good hands, but some weaker ones too.`], ["foe names", `${o} does not only reraise big pairs: ${two} are in there too.`], ["foe bluffs", `Some of ${o}'s reraises are bluffs, with hands like ${two.replace(" and ", " or ")}.`]], 30)[1];
    }
    return told(d, "plain foe words", [["foe good", `${o} reraised, so expect good pairs and big cards.`]], 30)[1];
  }
  if (m.raised) {
    // How many still had to act when that raise came: the more, the better the hand has to be.
    const log = d.view.log;
    const at = log.findIndex((l) => l.seat === m.seat && isAggro(l.a));
    const behind = d.seats.length - new Set(log.slice(0, at + 1).map((l) => l.seat)).size;
    if (behind >= 3 && wide <= SAY.tight) return told(d, "plain foe words", [
      ["foe early", `${o} raised with ${["", "", "", "three", "four", "five", "six", "seven"][behind]} players still to act, so ${o} needs a good hand.`],
      ["foe tight", `${o} plays few hands from this seat, so take the raise seriously.`],
    ])[1];
  }
  if (wide <= SAY.tight) return `${o} ${did} only its better hands here.`;
  if (wide >= SAY.wide) return told(d, "plain foe words", [["foe wide", `${o} ${did} a lot of hands here, weak ones too.`], ["foe weak", `There are many weak hands among those ${o} ${did} here.`]])[1];
  return `${o} ${did} good hands and some weaker ones here.`;
}
/** Hand by hand: how much of a list the player's hand is the favourite against, how much is about even, how much is ahead. */
function duel(m, list) {
  const t = { ahead: 0, even: 0, behind: 0 };
  const all = W(list);
  for (const [c, w] of list) { const e = m.duel.get(c) ?? 0.5; t[e > 0.56 ? "ahead" : e < 0.44 ? "behind" : "even"] += w / all; }
  return t;
}
/** What a hand runs into when the others go on. A small pair meets two bigger cards (about even) or a bigger pair, and is not simply "behind". */
function against(d, m, list, when, then) {
  const { x, pair } = shape(d);
  const hand = className(classOf(...d.hero.cards));
  const t = duel(m, list);
  const so = then ? "Then" : `${when},`;
  if (pair) {
    const part = (f) => W(list.filter(([c]) => f(...COMBOS[c].map(rank).sort((p, q) => q - p)))) / W(list);
    const [two, big] = [part((p, q) => p !== q && q > x), part((p, q) => p === q && p > x)];
    if (two >= 0.3 && big >= 0.08 && two + big >= 0.7) return `${so} ${hand} is up against two bigger cards, about a coin flip, or a bigger pair, and then you are far behind.`;
  }
  if (t.behind >= SAY.most) return then ? `That is mostly with hands that are ahead of ${hand}.` : `${when}, it is mostly with hands that are ahead of ${hand}.`;
  return t.behind > t.ahead + 0.08 ? `${so} ${hand} is behind more often than ahead.` : "";
}
/** A 3-bet that the chart seldom makes and that nobody calls wrong? */
const openEnd = (d, i) => threeBetOf(d, i)?.wrong === false;
/** What the player's own choice gives up or runs into before the flop. */
function missedPre(d, i, x, m, opt) {
  const wrong = verdict(d, i, opt);
  const near = closeness(d, i);
  const up = threeBetOf(d, i);
  if (up?.good) return sayUp(up);
  if (near) return near.say; // no word against a choice that nobody can call wrong
  return under(wrong, (wrong && thoughtPre(d, i, x, m)) || slipPre(d, i, x, m, !!wrong));
}
/**
 * thought() before the flop: what may have been behind a choice that is surely wrong, as an "if", and what the charts or a full count show against it.
 * How often a raise wins the pot is counted for the raise the chart prefers, so another size gets no word on that.
 */
function thoughtPre(d, i, x, m) {
  const [k, top] = [kindOf(d.acts[i]), kindOf(d.acts[x.top])];
  if (k === top || !m?.pre) return "";
  const hand = className(classOf(...d.hero.cards));
  const { x: hi, y: lo, pair, suited } = shape(d);
  const r = m.raise;
  const on = r?.on.length ? duel(m, free(d, r.on)) : null;
  const l = m.foe && m.seat !== undefined ? free(d, d.view.seats[m.seat].reach) : null;
  const range = l && duel(m, l);
  const raises = !m.raised ? "limps" : m.raises > 1 ? "reraises" : "raises";
  const big = (pair && hi >= 8) || (hi === 12 && lo >= 9);
  const crowd = m.first || m.behind.length || m.inn.length;
  const all = crowd ? "them all" : m.foe;
  const goes = m.behind.length > 1 || m.inn.length ? "one of them" : m.first ? d.seats[m.behind[0]]?.name : m.foe;
  const pot = m.first ? "the blinds" : "the pot";
  const [win, need] = [times(m.equity ?? 0), times(m.need ?? 0)];
  const looks = `${hand} ${big ? "looks strong" : "looks good enough"}`;
  if (k === "call" && top === "fold") {
    if (m.equity === null || !m.need) return "";
    if (l && !pair && tempting(d) && outkicked(d, l)) return `If you called because ${looks}: when ${m.foe} has ${a_(hi)} or ${a_(lo)} too, the other card is usually better than yours.`;
    if (m.equity < m.need - 0.005) return win === need ? "" : `If you called because the price is good: you win ${win}, and this price needs ${need}.`;
    if (suited && !(d.stackSize < 100)) return "If you called because your cards are suited: a flush draw comes on only about one flop in nine.";
    const o = openOf(d);
    if (o?.bb && o.side === "fold" && o.how === "clear" && o.value < 0 && !m.behind.length && !m.inn.length && firstAfter(d, m) && m.equity > m.need + 0.005) return "If you called because the price is good: played to the end, first to act on every street, this call loses money.";
    return range?.behind >= SAY.most ? `If you called because the price is good: most of what ${m.foe} ${raises} here is ahead of ${hand}.` : "";
  }
  if ((k === "call" || k === "check") && top === "raise") {
    if (r && r.eq !== null && r.eq >= 0.5) return k === "call" ? `If you called to keep them in: even against the hands that go on after a raise, ${hand} is still the favourite.` : `If you checked for the free flop: even against the hands that go on after a raise, ${hand} is still the favourite.`;
    if (r && r.fold >= SAY.few) return `If you ${k === "call" ? "called to see a cheap flop" : "checked for the free flop"}: a raise wins ${pot} right there ${times(r.fold)}.`;
    return !r && m.foe && m.equity >= 0.5 && range?.ahead > range?.behind ? `If you ${k === "call" ? "called" : "checked"} for fear of a better hand: ${hand} is ahead of what ${m.foe} ${raises} here more often than not.` : "";
  }
  if (k === "fold") {
    if (range?.ahead >= SAY.most) return `If you folded for fear of a better hand: ${hand} is ahead of most of what ${m.foe} ${raises} here.`;
    if (top === "raise") {
      if (r && r.eq !== null && r.eq >= 0.5) return `If you folded for fear of a better hand: even when ${goes} goes on, ${hand} is still the favourite.`;
      if (r && r.fold >= SAY.chance) return `If you folded because ${big ? "their raise looked strong" : `${hand} looks weak`}: a raise wins ${pot} right there ${times(r.fold)}.`.replace("their raise looked strong", m.raised ? `${m.foe}'s raise looked strong` : `${hand} did not look strong enough`);
      return !r && m.foe && m.equity >= 0.5 && range?.ahead > range?.behind ? `If you folded for fear of a better hand: ${hand} is ahead of what ${m.foe} ${raises} here more often than not.` : "";
    }
    if (m.equity === null || !m.need) return "";
    if (m.equity >= 0.5 && m.foe) return `If you folded for fear of a better hand: ${hand} wins at least as often as it loses against the hands ${m.foe} ${raises} here.`;
    return m.equity > m.need && win !== need ? `If you folded because ${big ? `${m.foe}'s raise looked strong` : `${hand} looks weak`}: you win ${win}, and this price needs only ${need}.` : "";
  }
  if (k !== "raise" || !r) return "";
  // Nobody raises 42s because it looks good. Then it was for the folds.
  const few = r.i === i && r.fold < r.need - 0.025 && times(r.fold) !== times(r.need) ? `If you raised to make ${all} fold: that works ${times(r.fold)}, and to pay by itself it has to work ${times(r.need)}.` : "";
  if (big && on && on.behind > on.ahead + 0.08) return `If you raised because ${looks}: ${on.behind >= SAY.most ? "it is mostly better hands that go on" : "when somebody goes on, it is behind more often than ahead"}.`; // nobody raises queens for the folds
  if (few && !tempting(d)) return few;
  if (on?.behind >= SAY.most) return tempting(d) ? `If you raised because ${looks}: it is mostly better hands that go on.` : `If you raised to make ${all} fold: when somebody goes on, it is mostly with a better hand.`;
  if (few) return few;
  return on && on.behind > on.ahead + 0.08 ? `If you raised because ${looks}: when somebody goes on, it is behind more often than ahead.` : "";
}
const a_ = (r) => `${r === 6 || r === 12 ? "an" : "a"} ${RANK[r]}`;
const thoughtPost = (d, j) => ((x) => (x ? thought(d, j, x, d.meet) : ""))(because(d, j));
/** thoughtPre(), and for a call the word on a price that is fair and still not enough. */
function thoughtOn(d, j) {
  const x = openOf(d)?.three ? { top: mainOf(d) } : becausePre(d);
  const said = x && thoughtPre(d, j, x, d.meet);
  if (said || !x || kindOf(d.acts[j]) !== "call") return said || "";
  const fair = FAIR.exec(preWords(d, mainOf(d), {})?.text || "");
  return fair ? `If you called because the price is good: on the price alone you could, but ${fair[1]}` : "";
}
/** What thoughtPre() has said does not come again below it. */
function restPre(main, said) {
  const no = [/^A fold feels safe/, /^It is tempting/];
  if (/too, the other card/.test(said)) no.push(/^When \S+ (?:has|hold) an? \S+ or an? \S+ too/, /^Pair your/);
  if (/still the favourite/.test(said)) no.push(/is still the favourite\.$/);
  if (/this price needs/.test(said)) no.push(/^Your blind is already in, so the call is cheap/, /^You put in /, /^So it does not win often enough/, /does not win often enough against that/);
  if (/only about one flop in nine/.test(said)) no.push(/^Two cards of one suit/);
  if (/this call loses money/.test(said)) no.push(/^The price looks fair, but/);
  if (/right there/.test(said)) no.push(/^A raise can win /, /so often that the raise makes money right there/);
  if (/ahead of most|ahead of what|wins at least as often/.test(said)) no.push(/ is ahead of that more often than not/, /holds its own against that/, /wins at least as often as it loses/);
  if (/mostly better hands that go on|behind more often than ahead/.test(said)) no.push(/^That is mostly with hands that are ahead/, /^If you raise and get called/, /^When a raise is called/);
  return main.split(/(?<=\.) (?=[A-Z0-9])/).filter((s) => !no.some((y) => y.test(s))).join(" ");
}
function slipPre(d, i, x, m, wrong) {
  const [k, top] = [kindOf(d.acts[i]), kindOf(d.acts[x.top])];
  const share = (q) => sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === q));
  const out = d.acts.findIndex((a) => a.t === "f");
  // Between two ways to play, and not between playing and folding: "on the edge" would take back that the fold is graded wrong.
  const never = k !== "fold" && out >= 0 && ((g) => counts(g) && g.score < 100)(grade(d, out));
  if (share(top) <= 0.5 && !wrong) return never ? `${standing(d) ? "The" : "Our"} chart plays this hand in more than one way, but a fold is a mistake.` : `This hand is on the edge, and ${standing(d) ? "the" : "our"} chart plays it more than one way.`;
  if (k === top) return "";
  const o = openOf(d); // the chart plays the hand the other way: no word on how often, and the sentence on the check says the rest
  if (o?.bb && o.turned) return k === "raise" && !wrong ? "We checked a call against a fold here, not a 3-bet." : "";
  const ING_ = cap(ing(d.acts[i]));
  if (!wrong && (share(k) >= 0.3 || (share(k) >= 0.1 && share(top) < 0.6))) return `${ING_} is no mistake, though the chart ${top === "check" ? "checks" : `${top}s`} this hand more often.`;
  if (wrong && share(k) >= 0.1) return ""; // it is wrong mostly, not always, and the verdict has said so
  if (share(k) >= 0.1) return `${ING_} is fine now and then, but mostly this hand ${top}s.`;
  // The chart hardly ever does it and it is right all the same, where playing the hand out put it level (judged() in model.js), or it has no grade: no word against it, for none of it was wrong.
  const g = !wrong && grade(d, i);
  if (g && !counts(g)) return "";
  if (g && g.score === 100) return `${ING_} is no mistake, though the chart ${share(top) >= 0.9 ? "nearly always " : ""}${top === "check" ? "checks" : `${top}s`} this hand${share(top) >= 0.9 ? "" : " more often"}.`;
  const r = m.raise;
  const range = m.foe && m.seat !== undefined ? duel(m, free(d, d.view.seats[m.seat].reach)) : null;
  if (k === "fold") {
    if (range?.ahead >= SAY.most) return `Folding throws away a hand that is ahead of most of what ${m.foe} ${!m.raised ? "limps" : m.raises > 1 ? "reraises" : "raises"}.`;
    if (top === "raise") return r && r.eq >= 0.5 ? "Folding throws away a hand that is still good when somebody goes on." : r?.fold >= 0.3 ? "A fold feels safe, but it gives up a pot you can often win without a fight." : "A fold feels safe, but this hand is good enough to play.";
    return m.equity >= 0.5 ? "Folding throws away a hand that wins at least as often as it loses here." : m.equity >= m.need ? "A fold feels safe, but it passes up a good price." : "A fold feels safe, but this hand is good enough to play.";
  }
  if (k === "call") {
    if (top === "raise") return r && r.eq >= 0.5 ? "Just calling is too careful: this hand wants more money in the pot now." : r?.fold >= 0.15 ? "Just calling passes up the chance that everybody folds.".replace("everybody folds", m.behind.length || m.inn.length ? "everybody folds" : `${m.foe} folds`) : "";
    return m.equity !== null && m.equity >= m.need ? "" : "It is tempting to call and see a flop, but this hand does not win often enough.";
  }
  if (k === "raise") {
    if (top === "fold") return r && r.fold < r.need ? (m.first ? "" : "A raise looks strong, but it does not get enough folds here.") : "A raise puts even more money in with a hand that is better let go.";
    return r?.on.length && duel(m, free(d, r.on)).behind >= SAY.most ? "A raise feels strong, but mostly better hands go on against it." : `A raise feels strong, but this hand does better with a ${top}.`;
  }
  return top === "raise" ? "A free flop is tempting, but this hand is good enough to raise." : "";
}
const firstAfter = (d, m) => m.seat !== undefined && d.hero.seat < m.seat;

const ONE_LEFT = [["one player", "With one player left, think about that player: how often do they fold, and what do they go on with?"]];
const LIMPER = [["who limped", "Before you look at your own cards, ask what a player who only limps is likely to hold."]];
/** The rules for a reason that fit this very spot: one player left is no crowd, and a limper is no raiser. */
const fitting = (m, l, d) => [...l, ...(d && l === PRE_RULES.call ? moreCalls(d, m) : d && l === PRE_RULES.fold ? moreFolds(d, m) : [])].flatMap((x) => (x[0] === "count" && m.behind.length < 2 ? ONE_LEFT : x[0] === "who raised" && !m.raised ? (m.foe ? LIMPER : m.behind.length > 1 ? PRE_RULES.open.slice(0, 1) : ONE_LEFT) : [x]));
const laterFirst = (d, m) => !m.first && !m.behind.length && !m.inn.length && firstAfter(d, m);
/** Rules for a call before the flop by the kind of hand: what it hopes for, how often that comes, and what acting first or last changes. */
function moreCalls(d, m) {
  const { x, y, pair, suited } = shape(d);
  return [
    pair && x <= 5 && ["small pair", "A small pair makes three of a kind on about one flop in eight. When it does not, let it go to the first big bet."],
    pair && x > 5 && x < 11 && ["middle pair", "With a middling pair, look at the flop for higher cards first. With none of them out there, your pair is mostly good."],
    suited && !pair && ["suited odds", "Two suited cards flop a flush draw about one time in nine. Most of the time a pair has to do."],
    !pair && ["two of three", "Two cards without a pair miss two flops out of three. Know before you call when you will let go."],
    !pair && y >= 8 && ["big cards pair", "Two big cards win with a good pair. When it comes, ask whose second card is better."],
    m.raises > 1 && ["their pair", "Whoever reraises often has a big pair. One pair of your own is a good hand then, but not for every bet."],
    laterFirst(d, m) && ["first after", "When you act first after the flop, you decide before you see what they do. Call with fewer hands there."],
    !m.first && !m.behind.length && !m.inn.length && !firstAfter(d, m) && ["last after", "Calling is easier when you act last after the flop: you see what they do first."],
  ].filter(Boolean);
}
/** The same for a fold that somebody's raise asks for. */
function moreFolds(d, m) {
  const { x, y, pair, suited } = shape(d);
  return !m.raised ? [] : [
    m.raises > 1 && d.view.log.some((l) => l.seat === d.hero.seat && isAggro(l.a)) && ["raised first", "That you raised first is no reason to call a reraise. Look at the hand again as if it were new."],
    !pair && x === 12 && y < 8 && ["small ace", "An ace with a small card looks better than it is. When an ace comes and they pay you, they often have the better one."],
    suited && !pair && ["suited is little", "Being suited makes a good hand a little better. It does not make a bad hand good."],
    laterFirst(d, m) && ["first after", "When you act first after the flop, you decide before you see what they do. Call with fewer hands there."],
  ].filter(Boolean);
}
const PRE_RULES = {
  open: [["count", "First in, look at who is left to act before you look at your cards. The more players, the better your hand must be."], ["be the one", "Being the one who raises gives you two ways to win: they all fold, or you make the best hand."]],
  noopen: [["count", "First in, look at who is left to act before you look at your cards. The more players, the better your hand must be."], ["looks", "A hand that only looks good is a fold when the hands that play back are better."], ["free fold", "Folding a weak hand costs you nothing. Playing it does."]],
  value: [["glad", "Raise the hands that are happy to be called."], ["ask", "Before you raise, ask which hands go on, and whether yours beats most of them."]],
  fold: [["who raised", "Before you look at your own cards, ask what the raiser is likely to hold."], ["hit and lose", "The hands that cost the most are those that hit and are still second best. Fold them before the flop."], ["cheap is not good", "A cheap call is not a good call by itself. Ask what happens on the flop when you miss."]],
  call: [["plan", "Call with hands that can flop something strong, and know what you hope to hit."], ["middle", "Too good to fold and not good enough to raise: that is what a call is for."]],
  odd: [["pattern2", "One odd entry is no reason to change your play. Do with it what the hands around it do."]],
};

/** The same decision with a hand next to it: what separates this one from those that go the other way, or "" (beside() in preflop-why.js). */
export function lineSay(d) {
  const b = beside(d);
  if (!b) return "";
  const [does, doing] = d.meet.first ? ["raise", "raising"] : ["play", "playing"];
  const name = className;
  if (b.twin !== undefined) return b.plays ? `Being suited makes the difference: ${name(b.twin)} is a fold here.` : `Being offsuit makes the difference: ${name(b.twin)} is good enough to ${does} here.`;
  if (b.down !== undefined) return `Even ${name(b.down)} is good enough to ${does} here.`;
  if (b.below !== undefined) return `Do not go much lower: ${name(b.below)} is ${b.close ? "only close" : "a fold"} here.`;
  if (b.even !== undefined) return `Even ${name(b.even)} is ${b.close ? "only close" : "a fold"} here.`;
  const kind = b.kind === "pair" ? "Pairs" : b.kind === "row" ? "Suited cards in a row" : b.kind === "gap" ? "Suited cards with one gap" : `${b.kind === "suited" ? "Suited" : "Offsuit"} ${RANK[b.high]}${b.high === 4 ? "es" : "s"}`;
  return `${kind} are clearly worth ${doing} here ${b.only ? "only with" : "from"} ${name(b.from)}${b.only ? "" : " up"}.`;
}

/** The chart has an answer, and what follows a raise was never worked out: say what can be seen and no more. */
function unknown(d, i, m, opt) {
  const kind = kindOf(d.acts[mainOf(d)]);
  const hand = className(classOf(...d.hero.cards));
  const known = m.foe && m.equity !== null;
  const main = sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kind)) > 0.5 ? "mostly" : "most often";
  const text = join([missedPre(d, i, { top: mainOf(d) }, m, opt), m.foe ? foeRange(d, m) : "", known && kind === "raise" ? (m.equity >= 0.5 ? `${hand} is ahead of that more often than not, and the chart ${main} raises it.` : `${hand} is a little behind that on average, and still the chart ${main} raises it.`) : d.freq.words ? openSay(openOf(d)) : `The chart ${main} ${kind}s ${hand} here.`,
    "How the others answer a raise is not worked out, so this is only part of the reason."]);
  return { text, tip: told(d, "plain unknown", fitting(m, m.first ? PRE_RULES.open.slice(0, 1) : PRE_RULES.fold.slice(0, 1)))[1], code: "unknown" };
}

/** Against a 3-bet: where the line between calling and folding runs for hands of this kind, from the hands that were measured one by one and came out clear. "" where none next to it did. */
function threeLine(d, o) {
  const { x, y, pair, suited, gap } = shape(d);
  const at = (a, b) => {
    const k = classOf(4 * a, 4 * b + (suited && a !== b ? 0 : 1));
    const r = d.view.measured?.[k];
    return r?.three && r.how === "clear" ? { side: r.side, name: className(k) } : null;
  };
  const fold = o.side === "fold";
  const to = (f) => { // from the next hand on, in the direction where the play has to change some time
    let even = null;
    for (let j = 1; j < 13; j++) {
      const c = f(fold ? j : -j);
      if (!c || c[1] < 0 || c[0] > 12 || (!pair && c[1] >= c[0])) break;
      const r = at(...c);
      if (!r) continue;
      if (r.side !== o.side) return j > 3 && even ? even : j > 3 ? "" : fold ? `${r.name} is good enough to call here.` : `Do not go much lower: ${r.name} is a fold here.`;
      even = `Even ${r.name} is ${fold ? "a fold" : "good enough to call"} here.`;
    }
    return even || "";
  };
  return pair ? to((j) => [x + j, x + j]) : to((j) => [x, y + j]) || (suited && gap <= 2 && x < 12 ? to((j) => [x + j, y + j]) : "");
}

/** The opener against a 3-bet, where a call was measured against a fold on solved flops: what the hand can make, and who acts last. */
function threeWords(d, i, m, o, opt) {
  const hand = className(classOf(...d.hero.cards));
  const { x, y, pair, suited } = shape(d);
  const last = !firstAfter(d, m);
  const slip = missedPre(d, i, { top: mainOf(d) }, m, opt);
  const line = o.how === "clear" ? threeLine(d, o) : "";
  // What they reraise with is said of every hand here, where this one's line runs only of this one.
  const out = (l, rules) => ({ text: ((t) => (line && t.length > 330 ? join([slip, ...l]) : t))(join([slip, foeRange(d, m), ...l])), tip: told(d, `plain three ${o.side}`, fitting(m, rules, d))[1], code: `three ${o.side}` });
  if (o.how !== "clear") return out([slip.includes(openSay(o)) ? "" : openSay(o)], PRE_RULES.call.slice(0, 1));
  if (o.side === "fold") return out([suited ? "Two cards of one suit are not enough: a flush draw comes on only about one flop in nine." : "", ((y >= 8 || x === 12) && m.foe && kicker(d, `${m.foe} has`, free(d, d.view.seats[m.seat].reach))) || `When ${hand} makes a pair it is mostly a weak one, and the pot is already big by then.`, line, line && last ? "" : last ? "You act last, but that does not make up for it." : "And you have to act first after the flop."], PRE_RULES.fold.slice(0, 2));
  const why = pair ? (x >= 5 ? `${hand} is ahead of all the hands without a pair, and now and then it makes three of a kind.` : `${hand} makes three of a kind on about one flop in eight and can then win a very big pot. When it misses and they bet on, you can let it go.`)
    : y >= 8 ? `Both cards are high, so the pairs it makes are good ones${suited ? ", and it can make a flush" : ""}.` : x === 12 ? `A pair of aces is a good one${suited ? ", and it can make the best flush" : ""}.` : `${x - y <= 4 ? `It can make a straight${suited ? " or a flush" : ""}` : suited ? "It can make a flush" : "It seldom makes more than a pair"}, and when it misses, you can let it go.`;
  return out([why, line, last ? "You also act last on every street, and part of the price is already paid with your raise." : "Part of the price is already paid with your raise."], PRE_RULES.call);
}

/** Why, and, where the recommended play is not the chart's own, that it is not. */
function pre(d, i, opt) {
  const out = preWords(d, i, opt);
  // The hand where the line runs is what tells this one from its neighbours: what gives way for want of room is the rest.
  const line = out ? lineSay(d) : "";
  const kept = (main, left) => (line && main.includes(line) ? join([room(main.replace(line, "").replace(/ {2,}/g, " ").trim(), Math.max(0, left + 25 - line.length)), line]) : room(main, left));
  // The answer to "but the price is good" stands in the reason already: it goes to the front.
  const fair = out && kindOf(d.acts[i]) === "call" && counts(grade(d, i, opt)) && grade(d, i, opt).score < 100 && !out.text.includes(" If you called") && FAIR.exec(out.text);
  const ruled = fair ? verdict(d, i, opt) : "";
  if (ruled && out.text.startsWith(ruled)) out.text = join([ruled, `If you called because the price is good: on the price alone you could, but ${fair[1]}`, room(out.text.slice(ruled.length).replace(fair[0], "").replace(/  +/g, " ").trim(), ROOM - ruled.length - fair[1].length - 75)]);
  const said = out && THOUGHT.exec(missedPre(d, i, { top: mainOf(d) }, d.meet, opt) || "")?.[1];
  if (said && out.text.includes(said)) {
    const at = out.text.indexOf(said) + said.length;
    out.text = join([out.text.slice(0, at), kept(restPre(out.text.slice(at).trim(), said), ROOM - at)]);
  }
  const more = out && !openEnd(d, i) && (turnedSay(openOf(d)) || (kindOf(d.acts[i]) !== "fold" && levelOf(d))); // there it stands under "The numbers", and there is enough to say
  if (!more) return out;
  if (said && out.text.length + more.length > ROOM) {
    const at = out.text.indexOf(said) + said.length;
    out.text = join([out.text.slice(0, at), kept(out.text.slice(at).trim(), ROOM - at - more.length)]);
  }
  // With a condition to name as well, the word on the chart is what can be missed: the bars show what it does.
  const text = join([out.text, said && out.text.length + more.length > 325 && RESTS.test(out.text) ? "" : more]);
  // Too much for a phone: what is known of the raiser's range before the hand itself comes in goes first.
  const range = text.length > 390 && d.meet?.foe ? `${foeRange(d, d.meet)} ` : "";
  return { ...out, text: range.length > 1 ? text.replace(range, "") : text };
}
const FAIR = /(?:On the price alone you could call, but|You get a fair price, but|The price is not the problem:) ([^.]*\.)/;
const THOUGHT = /(?:^|\. )(If you (?:called|folded|raised|checked) [^:]*: .*\.)$/;
/** Why the chart of tsolver.js gives this play no verdict (`gap` of grade()). */
export const gapWhy = (gap) => ({ between: "Too seldom to call this right, and too often to call it wrong", apart: "Another good chart answers this hand differently, so this is neither right nor wrong", ours: "By our own count this play is no worse, so it is neither right nor wrong", jam: "It raises to a smaller size and does not say what an all-in gives up, so going all-in is neither right nor wrong", jams: "It goes all-in too seldom to call that right, and too often to call it wrong" })[gap] ?? "For this play it has no answer, so it is neither right nor wrong";
/** By the chart of tsolver.js: what it does, where there is no more to say than that: no verdict on this play, or more than one is right. Else null. */
function standardSay(d, i, opt) {
  if (!tsolverPre() || !standing(d)?.at.graded) return null;
  const g = grade(d, i, opt);
  if (g.gap) return { text: `Not sure. ${standardMix(d, opt?.simple)}. ${gapWhy(g.gap)}.`, tip: "", code: "noise" };
  // The play is right, and another that the chart makes often has no verdict: then nothing may argue against that one.
  const { at, k } = standing(d);
  const often = at.kinds.filter((y) => y !== kindOf(d.acts[i]) && at.mix(k, y) >= RULE.right);
  if (counts(g) && g.score === 100 && !g.also && often.length) return { text: `${cap(ing(d.acts[i]))} is right here. ${standardMix(d, opt?.simple)}. Whether ${often.map((y) => ING[y]).join(" or ")} is as good is not sure: another good chart answers this hand differently.`, tip: "", code: "standard" };
  return g.also ? { text: `More than one play is right here, so either is fine. ${standardMix(d, opt?.simple)}.`, tip: "", code: "standard" } : null;
}
function preWords(d, i, opt) {
  const std = standardSay(d, i, opt);
  if (std) return std;
  const x = becausePre(d);
  const m = d.meet;
  const o3 = openOf(d);
  if (o3?.three && m && !d.ev) return threeWords(d, i, m, o3, opt);
  // The chart makes this play and our own count has another one ahead: no reasons for it, as if it were settled.
  const ahead = m?.pre && !opt?.settled && grade(d, i, opt).behind;
  if (ahead) return { text: `Not sure: our chart ${{ fold: "folds", call: "calls", raise: "raises" }[kindOf(d.acts[i])]} this hand here, but our own count puts a ${ahead} ahead, so it is neither right nor wrong.`, tip: preWords(d, i, { ...opt, settled: true })?.tip || "", code: "noise" };
  // A play that our chart does not make and that nothing shows to be wrong: first that it has no grade, then what speaks for the chart's play, where there is room.
  if (m?.pre && !opt?.settled && grade(d, i, opt).unplayed) {
    const why = preWords(d, i, { ...opt, settled: true });
    const first = `Not sure: our chart hardly ever ${{ fold: "folds", call: "calls", raise: "raises" }[kindOf(d.acts[i])]} this hand here, but nothing shows that it is wrong, so it does not count.`;
    return { text: first.length + (why?.text.length ?? 999) < 400 ? join([first, why.text]) : first, tip: why?.tip || "", code: why?.code || "noise" };
  }
  if (!x) return m?.pre ? unknown(d, i, m, opt) : null;
  const hand = className(classOf(...d.hero.cards));
  const r = m.raise;
  const kind = kindOf(d.acts[x.top]);
  const seats = m.behind.map((s) => d.seats[s].name);
  const left = seats.length > 2 ? `${["", "", "", "Three", "Four", "Five", "Six", "Seven"][seats.length]} players still have to act behind you` : seats.length ? `Only ${seats.join(" and ")} ${seats.length > 1 ? "are" : "is"} left to act` : "";
  const seatRule = seatsSay(d); // which seats play the very hand: the one thing to know when it comes up again
  const t = trait(d);
  const goOn = r && free(d, r.on);
  const kick = (list, who) => kicker(d, who, list);
  const line = ["no open", "price allows", "loses", "price", "both", "pays", "open question"].includes(x.code) ? lineSay(d) : "";
  // "Good hands and some weaker ones" is true of nearly every raise and tells a player nothing: it only makes the answer longer.
  const theirs = () => ((t) => (/ good hands and some weaker ones here\.$/.test(t) ? "" : t))(foeRange(d, m));
  // Who folded a hand to raise was too careful already: a rule that asks for better hands points the wrong way.
  const tooTight = kind === "raise" && d.acts[i]?.t === "f" && grade(d, i).score < 100;
  const say = (text, rules) => ({ text, tip: seatRule && ["no open", "price allows", "price", "short", "earns", "value", "pays", "both", "open question"].includes(x.code) ? seatRule : told(d, `plain ${x.code}`, fitting(m, tooTight ? rules.filter((y) => y[0] !== "count") : rules, d))[1], code: x.code });
  const slip = x.code === "same" ? "" : missedPre(d, i, x, m, opt);
  // The verdict and the reason come before the remark on what the player did, when there is no room for all three on a phone.
  const wrong = slip ? verdict(d, i, opt) : "";
  // Where a fold counts as right too, whatever the player did, it does not "give up too much".
  const fold = d.acts.findIndex((a) => a.t === "f");
  const foldsToo = fold >= 0 && grade(d, fold).score >= 100;
  const out = (text0, rules, text = foldsToo ? text0.replace(", so a fold would give up too much", "") : text0) => say(join([wrong && !THOUGHT.test(slip) && slip.length + text.length > (d.wide ? 250 : 340) ? wrong || slip.replace(/^This hand is on the edge.*/, "") : slip, text]), rules);
  const doubt = (why, rules = PRE_RULES.odd) => say(`Take this answer as uncertain. ${why}`, rules);
  const open = (why) => ({ text: `Take this answer as uncertain. ${why}`, tip: "", code: x.code }); // no rule to take along
  // Without a grade: what our chart does, and the one thing that is so with any starting hands.
  const holds = (why) => join([why, `${standing(d) ? "The" : "Our"} chart most often ${{ fold: "folds", check: "checks", call: "calls", raise: "raises" }[kind]} ${hand} here.`, d.toCall > 0 && !m.first ? `${priced(d)}, whatever they hold.` : ""]);
  const all = m.first || m.behind.length || m.inn.length ? "the others" : m.foe;
  switch (x.code) {
    case "odd": {
      const mine = /mostly plays/.test(x.lead);
      return doubt(`Our chart ${mine ? "plays" : "folds"} ${hand} but ${mine ? "folds" : "plays"} ${className(m.odd)}, and that makes no sense side by side. It is a gap in the training, not a lesson.`);
    }
    case "standard": return say(join([wrong || slip, x.lead]), []);
    case "several in": return open(holds(SEVERAL_SAY));
    case "alone": return open(holds(aloneSay(aloneOf(d))));
    case "3-bet in doubt": return doubt(`A chart mostly 3-bets ${hand} here, but that probably earns less, and what is best instead is not known.`, PRE_RULES.fold.slice(0, 1));
    case "other size": return doubt("We checked the big blind's answers for raises to 2, 2.5 and 3 bb, not for this size, so take the chart as a rough guide.", PRE_RULES.fold.slice(0, 1));
    case "odd raiser": return doubt("Our small blind raises an odd mix of hands, so take the chart as a rough guide.", PRE_RULES.fold.slice(0, 1));
    case "rough": return doubt("Our solver seldom got to this spot in training, and its answers here do not fit together.");
    case "sizes disagree": return doubt(`For a slightly different raise size our charts give the opposite answer for ${hand}. So it is close, or one of them is wrong.`);
    case "folds pay": return doubt(`The others fold so often here that a raise should make money, yet the chart folds ${hand}.`.replace("The others", cap(all)).replace("fold so", all === "the others" ? "fold so" : "folds so"));
    case "against the price": return doubt(`A call ends the betting, so only the price matters, and the chart goes against it with ${hand}.`);
    case "short all-in": return doubt(`Going all-in with ${hand} does not get enough folds, and it wins less than half the time when called. We do not see how it pays.`);
    case "noise": return doubt("The chart says one thing, and playing the hand out many times says another.");
    case "same": return out(`${x.lead.split(" are worth")[0]} are equally good here with ${hand}, as far as we can tell.`, x.tips);
    case "all-in": return out(join([foeRange(d, m), `No more betting can follow, so only the price counts. ${priced(d)}, and with ${hand} you ${kind === "fold" ? "do not" : "do"}.`]), x.tips.map(([id, w]) => [id, w.replace("compare your equity with the price and do what it says", "ask how often you win and hold that against the price")]));
    case "free": return out(join(["Checking costs nothing, so you see the flop for free.", r && r.eq !== null ? (r.eq < 0.5 ? against(d, m, goOn, "If you raise and get called") : `${hand} would do fine after a raise too, but the solver takes the free flop.`) : ""]), x.tips);
  }
  if (kind === "raise") {
    // With a hand that is well ahead anyway, what they raise with does not carry the decision.
    const start = m.first ? (left ? `${left}.` : "") : x.code === "value" && r.eq >= 0.6 ? "" : theirs();
    const flop = t ? `${hand} ${t}` : "";
    if (x.code === "value") return out(join([start, m.first ? `Even when ${m.behind.length > 1 ? "one of them" : seats[0]} goes on, ${hand} is still the favourite.` : `Even against the hands that go on after a raise, ${hand} is still the favourite.`, "So raise and let them pay."]), PRE_RULES.value);
    const pays = m.first ? "win the blinds" : "win the pot";
    if (x.code === "pays") return out(join([start, `${cap(all)} ${all === "the others" ? "fold" : "folds"} so often that the raise makes money right there.`, r.eq >= 0.35 && flop ? `And when you are called, ${flop}.` : "", line]), PRE_RULES.open.slice(m.first ? 0 : 1));
    if (x.code === "both" && r.fold < SAY.few) return out(join([start, `Hardly anybody folds to this raise and you win less than half the time when called, but ${hand} still wins its share of what is already in the middle, and that is enough.`]), PRE_RULES.value.slice(1));
    if (x.code === "both") return out(join([start, line, `A raise can ${pays} right away. When it is called you win less than half the time, but ${!d.acts[r.i].allin && flop ? flop : `${hand} still wins its share`}.`, line ? "" : (acesGone(d, r) ? "Together that is enough, and your ace makes AA and better aces a little less likely." : "Neither would be enough alone. Together they are.")]), PRE_RULES.open.slice(m.first ? 0 : 1));
    return out(join([start, `This raise is a close one: the folds alone do not pay for it, and you win less than half the time when called.`, flop ? `It needs to win something after the flop, and ${flop}.` : "It needs to win something after the flop.", line]), PRE_RULES.open.slice(m.first ? 0 : 1));
  }
  if (kind === "fold") {
    if (x.code === "no open") return out(join([left && (r.fold < 0.9 ? `${left}, and ${seats.length > 1 ? "somebody" : "that player"} goes on ${times(1 - r.fold)}.` : `${left}.`), against(d, m, goOn, "Then", true) || (r.fold < r.need ? `Not enough of them fold to make a raise with ${hand} pay.` : ""), kick(goOn, "they hold") || (clumsy(d) ? "It is offsuit with a wide gap, so it seldom makes a straight or a flush." : firstBlind(d, m) ? "And you would play the rest of the hand first to act." : ""), line]), tooClose(d, i) ? PRE_RULES.noopen.slice(0, 1) : PRE_RULES.noopen.filter(([id]) => id !== (tempting(d) ? "free fold" : "looks")));
    const l = free(d, d.view.seats[m.seat].reach);
    const k = kick(l, `${m.foe} has`);
    const bad = k || (clumsy(d) ? `${hand} is offsuit with a wide gap, so it seldom makes a straight or a flush.` : small(d, l) ? `Both cards are small, so ${shape(d).suited ? "without a flush" : "even"} a pair is easily beaten by a bigger one.` : "");
    const o = openOf(d);
    // The big blind's call against one raise was played out on many flops: where it loses there, that is the reason, and not a guess about the rest of the hand.
    if (x.code !== "price" && m.equity > m.need + 0.01 && o?.bb && o.side === "fold" && o.how === "clear" && o.value < 0 && !m.behind.length && !m.inn.length && firstAfter(d, m)) return out(join([theirs(), bad, `The price looks fair, but you act first on every street, and played to the end the call loses money.`, line]), PRE_RULES.fold);
    // Short of the price by less than the count can tell: what follows the call decides, not the price.
    const even = x.code === "price" && m.equity > m.need - 0.01 && (m.behind.length || m.inn.length || firstAfter(d, m));
    if (x.code === "price" && !even) return out(join([theirs(), bad || (theirs() ? `${hand} does not win often enough against that.` : ""), bad ? "So it does not win often enough for the price." : `${priced(d)}, and you do not get there.`, line]), PRE_RULES.fold);
    const but = [m.behind.length && `${seats.length > 2 ? `${seats.length} players` : seats.join(" and ")} can still raise`, m.inn.length && "somebody else is in as well", firstAfter(d, m) && "you have to act first after the flop"].filter(Boolean);
    return out(join([theirs(), bad, `${even ? "On the price alone a call is about even, but" : told(d, "plain price words", [["price alone", "On the price alone you could call, but"], ["not the problem", "The price is not the problem:"], ["fair", "You get a fair price, but"]])[1]} ${but.length ? `${but.length > 1 ? `${but.slice(0, -1).join(", ")} and ${but.at(-1)}` : but[0]}` : "the betting goes on after it"}, so ${told(d, "plain price end", [
      firstAfter(d, m) && ["end first", `${m.foe} always sees what you do first`],
      m.inn.length && ["end more", "there is more than one hand to beat"],
      k && ["end pair", "even a pair may not win"],
      ["end showdown", "you will not always get to see who wins"],
    ].filter(Boolean))[1]}.`, line]), PRE_RULES.fold);
  }
  // A call.
  const who = m.foe ? theirs() : left && (m.behind.length === 1 ? `${left}, and can have anything.` : `${left}.`);
  const short = x.code === "short" || x.code === "earns";
  const makes = t && t !== "is a big pair" ? t : "";
  if (short) return out(join([who, `The price alone is a little short for ${hand}, so it has to win extra after the flop${makes ? `, and it ${makes}` : ""}.`]), PRE_RULES.call);
  const good = m.equity >= 0.5;
  const o = openOf(d);
  // After a raise that should have been a call, what a call is worth is not the question: who stays in against the raise is.
  if (kindOf(d.acts[i]) === "raise" && r && r.eq !== null && wrong && !m.behind.length && !m.inn.length) {
    const [on, gone] = [duel(m, goOn), duel(m, dropped(d, m, goOn))];
    const why = on.behind >= CLEAR && gone.ahead >= CLEAR ? `Raise, and ${m.foe} folds mostly hands you are ahead of and goes on mostly with hands that are ahead of you.` : on.behind > on.ahead + 0.08 ? `When a raise is called, ${hand} is behind more often than ahead.` : r.eq < 0.5 ? "When a raise is called, you win less than half the time." : "";
    if (why) return out(join([who, why, "A call keeps the weaker hands in.", needsPlay(o) ? "But the call only pays if you play well after the flop." : ""]), PRE_RULES.call.slice(1));
  }
  // Not after a fold: that a raise runs into better hands would only feed the fear behind it.
  const raised2 = kindOf(d.acts[i]) !== "fold" && / A raise would leave/.test(x.lead) ? against(d, m, goOn, "If you raise and get called") : "";
  const blind = d.seats[d.hero.seat].name === "BB" && m.raises === 1;
  return out(join([who,
    good ? `${hand} ${who || !m.foe ? "holds its own against that" : `wins at least as often as it loses against ${m.foe}'s ${m.raises > 1 ? "reraise" : "raise"}`}, so a fold would give up too much.` : blind && o?.bb && (o.turned || needsPlay(o) || openEnd(d, i)) ? `Your blind is already in, so the call is cheap, and ${hand} wins often enough for it.` /* more is to be said below */ : blind ? `Your blind is already in, so the call is cheap: ${lower(priced(d))}, and ${hand} does.` : `${priced(d)}, and ${hand} does.`,
    needsPlay(o) ? `${makes ? `It ${makes}, but the` : "The"} call only pays if you play well after the flop.` : (o?.bb && (makes || line) && kindOf(d.acts[i]) === "fold") || !raised2 ? line || (makes && `And ${hand} ${makes}.`) : raised2]), o?.bb && o.how !== "clear" ? PRE_RULES.call.slice(0, 1) : PRE_RULES.call);
}
/** What the raiser throws away against a raise: all it holds, without what goes on. `on` is weighted by its own total, so it is brought back to the same scale first. */
function dropped(d, m, on) {
  const all = free(d, d.view.seats[m.seat].reach);
  const stays = new Map(on);
  const full = W(all);
  return all.map(([c, w]) => [c, w - (stays.get(c) || 0) * full]).filter((x) => x[1] > 1e-4);
}
const lower = (t) => t[0].toLowerCase() + t.slice(1);
const firstBlind = (d, m) => m.first && d.seats.length > 2 && m.behind.length === 1;

/** No single reason, but a bet that is ahead of those that call it and wins less than half by the end, where the solver checks. */
const endsBehind = (d, x) => { const b = d.meet.bets[x.alt]; return x.code === "none" && d.acts[x.top].t === "x" && !d.meet.river && !!b && b.beats >= 0.5 && b.eq !== null && b.eq < 0.495; };
const DEEP_OUT = "The solver often goes all-in here, but nobody knows whether so big an all-in is right, so it is left out.";
export function plain(d, i, opt = {}) {
  const p = answer(d, i, opt);
  // A rule that says only that there is none teaches nothing: then none is given, and the words above have said how it stands.
  if (p && d.street && EMPTY.test(p.tip)) p.tip = "";
  // By the chart of tsolver.js, where another play may be as good: nothing is said against one of them.
  const last = p && !d.street && p.code === "standard" ? p : p && afterRight(d, i, { ...p, text: fits(shown(d, p.text)) }, opt, (j) => ideaOf(d, j), (said, main) => (d.street ? rest(d, d.meet, main, said) : restPre(main, said)), d.street ? stand(d, d.meet) : "");
  return last && { ...last, text: shown(d, last.text) };
}
/** What goes from an answer too long for a phone, one sentence at a time and in this order: the other side of the sum, what holds for every hand, then remarks. Never the play, nor what an answer rests on. */
/**
 * Without what the table shows anyway: that a straight or a set beats almost everything, that a low high card beats little, how many players sit behind, and which card a draw waits for once its
 * chances are named. Only where a reason is left, and no sentence leans on it. The best flush there is stays said: that is not seen at a glance.
 */
const SEEN = /^(?:(?:Three|Four|Five|Six|Seven) players still have to act behind you|Only \S+(?: and \S+)? (?:is|are) left to act)\.$/;
function shown(d, text) {
  let gone = SEEN;
  if (d.street) {
    const me = read(d.hero.cards, d.board);
    const s = stand(d, d.meet).split(/(?<=\.) (?=[A-Z])/)[0];
    const strong = ["set", "trips", "straight", "flush", "full house", "quads", "straight flush"].includes(me.cat) && / beats? almost all of /.test(s);
    const air = me.group < 2 && !draw(me) && Math.max(...d.hero.cards.map(rank)) < 12 && / (?:behind most|almost none) of /.test(s);
    const waits = / behind for now, but /.test(s) && /\bwith your [^.:]*(?:draw|gutshot)[^.:]* you win /.test(text) && !/ best flush/.test(s);
    if (!strong && !air && !waits) return text;
    gone = { test: (t) => t === s };
  }
  const l = text.split(/(?<=\.) (?=[A-Z0-9])/);
  const k = l.findIndex((t) => gone.test(t));
  const left = l.filter((t, j) => j !== k && !(d.street && j === k + 1 && t === "By the end you win more often than not.")); // its chances are named
  return k < 0 || ((d.street ? LEANS : /^(?:That|They|Then)\b/).test(l[k + 1] || "") && !LATER.test(l[k + 1])) || !left.some((t) => !/ mistake here\.$|^(?:No mistake to make|Either is fine|Both are fine)\b/.test(t)) ? text : left.join(" ");
}
const SPARE = [/^The .* (?:make up for it|cost you (?:much |nearly |less)|would do more for you after a )/, /^(?:After a check|If they stay|When worse hands stay), they /, /^When it misses and they bet on, you can let it go\.$/, /^(?:You also act last on every street, and part|Part) of the price is already paid/, /^\S+ raised with \S+ players still to act/, /^\S+ (?:bets|raises) with good hands here, but also/, /^Your hand (?:is|beats) /, /^\S+ (?:bets|raises|has bet)\b/];
/** Without the sentence on what they bet with: it is true of every hand here, so it goes before what is true of this one. It stays where the next sentence leans on it. */
function noStory(text) {
  const l = text.split(/(?<=\.) (?=[A-Z0-9])/);
  const k = l.findIndex((s, j) => /^\S+ (?:bets|raises|has bet)\b/.test(s) && l[j + 1] && !LEANS.test(l[j + 1]));
  return k < 0 ? text : l.filter((_, j) => j !== k).join(" ");
}
function fits(text) {
  let l = text.split(/(?<=\.) (?=[A-Z0-9])/);
  for (const re of SPARE) if (l.join(" ").length > 400) { const k = l.findIndex((s, j) => re.test(s) && !LEANS.test(l[j + 1] || "")); if (k >= 0) l = l.filter((_, j) => j !== k); }
  return l.join(" ").length > 420 ? room(l.join(" "), 400) : l.join(" ");
}
const ideaOf = (d, j) => (d.street ? thoughtPost(d, j) : thoughtOn(d, j));
/**
 * For each kind of play that is graded wrong, the thought that leads there and what breaks it, for the tutor: [{j, text: "If you called because the price is good: ..."}]. It is counted for one
 * size, and another can differ: of the player's own kind of play (`i`) only their size is asked, and `j` says which one it is.
 */
export const breaks = (d, i, idea = (j) => ideaOf(d, j)) => [...new Set(d.acts.map(kindOf))].map((k) => d.acts.map((a, j) => ({ j, text: kindOf(a) === k && wrong(d, j) && (j === i || !d.acts[i] || kindOf(d.acts[i]) !== k) ? idea(j) : "" })).find((x) => x.text)).filter(Boolean);
function answer(d, i, opt) {
  if (d.multi || d.proxy || !d.meet) return null;
  const big = d.street ? deepSay(d, i) : "";
  // The deep all-in the solver likes counts for nothing, but the player's own play is graded against the others: then that is what there is to explain.
  const rest = big && gradedOthers(d, i);
  const said = rest && post(rest, i, opt);
  // Both together have to fit a phone: what goes is the last remark, a detail such as which of the cards helps.
  if (said) return { ...said, text: `${said.text.length + DEEP_OUT.length < 418 ? said.text : said.text.split(/(?<=\.) (?=[A-Z])/).slice(0, -1).join(" ")} ${DEEP_OUT}` };
  if (big) return { text: big, tip: "", code: "noise" };
  return d.street ? post(fair(d, i), i, opt) : pre(d, i, opt);
}
