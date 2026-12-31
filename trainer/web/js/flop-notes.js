// What to remember from a stored flop, and what is different on another one. Every sentence is made from the numbers of the stored solutions. No page.
//
//   factsOf(x, all)          the figures of one flop: who is ahead, the first bet, the answer to the bet the solver uses most
//   notes(f)                 [{id, head, text, figures, rows, steps}]: at most five things to take along from it, each with its reason
//   contrast(x, all)         the stored flop of the same pot that looks most like this one and is played most differently, or null
//   others(x, all)           the same flop with one thing changed before it: [{x, by: what to call it, what: "raiser" | "caller" | "size"}]
//   alike(x, all)            the flops of the pot, those that look most like it first
//   pairOf(x, y, job, all)   the figures of two flops for one decision: "bet" or "answer"
//   pairSays(p)              [{id, head, text}]: what changes from one to the other, and what goes with it
//   kindsWhy(p)              {kind: sentence}: why the kinds whose play changes most do so, as far as the figures show it; playsOf(p, s) what one side does, with its usual size
//   changes(p), handOn(p, k) the same by kind of hand, and for one hand
//   cardPair(a, b, eqs, names), cardSays(p, k, combo)   the same for one decision on two turn or river cards: what the other card changes, and why (Study's step to the next card)
//
// Both players are called by their seat. "Strong" is a good top pair or better, as in openers.js. Bets of all sizes are one play, because a stored flop
// says reliably that a hand bets and not how much (menu.js). What is a mistake is grade()'s word, and only pots the solver is sure of (trust.js) get such a note.
// test/study/notes.test.mjs works every sentence out anew; one without a rule there fails.
import { sum } from "./util.js";
import { CLASS, COMBOS, RANKS, className, names as cardNames, parse, pretty, prettyAll, rank, read, suit } from "./cards.js";
import { RARE, isAggro, seatsOf } from "./model.js";
import { equity } from "./engine.js";
import { FACETS, equities, readLine } from "./study-kit.js";
import { FEW, sizeOf } from "./facing.js";
import { KINDS, dealt, manyOf } from "./range-score.js";
import { listSay } from "./hands.js";
import { depthOf, lineKey } from "./flop-pool.js";
import { roughness } from "./tutor-facts.js";
import { sureLine } from "./trust.js";
import { times } from "./plain.js";

/** From where on something is said. */
export const LINE = { free: 0.6, ahead: 0.54, strong: 0.04, usual: 0.08, rank: 0.25, kind: 0.01, mostly: 0.65, lead: 0.15, wrong: 0.5, cost: 0.02, small: 0.25, behind: 0.45, much: 0.25, unlike: 0.15, near: 6, sure: 0.1, eq: 0.02, share: 0.08, play: 0.2 };
const STRONG = new Set(["big", "set", "two", "over", "top"]);
/** To the nearest 5%: how often a player bets is known only roughly. */
export const about = (x) => (x < 0.025 ? "<5%" : x > 0.975 ? ">95%" : `${Math.round(x * 20) * 5}%`);
/** The same inside a sentence: "about 35%", "less than 5%". */
export const some = (x) => (x < 0.025 ? "less than 5%" : x > 0.975 ? "more than 95%" : `about ${about(x)}`);
const pc = (x) => `${Math.round(x * 100)}%`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const sizeSay = (s) => (s.key === "all" ? "all-in" : `a bet of ${s.name} of the pot`);

/** Who is expected to bet: the last raiser before the flop, or the player in position in a limped pot. 0 is out of position. */
export const bettor = (x) => (x.seats[0] === readLine(x.line, x.players).last ? 0 : 1);
const nameOf = (x, p) => seatsOf(x)[x.seats[p]];

/* ---------- figures ---------- */

/** One decision by kind of hand: {v, kinds: {id: {w, p, a, pw, aw, both, costP, costA}}}. p: check or fold, a: bet or raise. pw, aw: that share of the kind for which p, or everything else, is
 *  graded as wrong, both: that share for which either is right; costP, costA: what it gives up with those, in bb. */
async function decision(x, steps) {
  const { spotAt } = await import("./range-spots.js");
  const { lineup } = await import("./range-score.js");
  const l = lineup(await spotAt(x, steps));
  const kinds = {};
  for (const y of l.hands) {
    const o = (kinds[y.kind] ??= { w: 0, p: 0, a: 0, pw: 0, aw: 0, both: 0, costP: 0, costA: 0 });
    const rest = y.marks[l.rest];
    const more = y.marks.filter((_, i) => i !== l.rest);
    o.w += y.w;
    o.p += y.w * y.freq[l.rest];
    if (!rest.wrong && !rest.open && more.some((m) => !m.wrong && !m.open)) o.both += y.w;
    o.a += y.w * sum(l.acts.map((a, i) => (isAggro(a) ? y.freq[i] : 0)));
    if (rest.wrong && !rest.open) (o.pw += y.w), (o.costP += y.w * rest.loss);
    if (more.length && more.every((m) => m.wrong && !m.open)) (o.aw += y.w), (o.costA += y.w * Math.min(...more.map((m) => m.loss)));
  }
  for (const o of Object.values(kinds)) {
    if (o.pw) o.costP /= o.pw;
    if (o.aw) o.costA /= o.aw;
    for (const k of ["p", "a", "pw", "aw", "both"]) o[k] /= o.w;
  }
  return { v: l.d.view, kinds };
}
const totalOf = (d, key) => sum(Object.values(d.kinds).map((o) => o.w * o[key]));
const shareOf = (kinds, ok) => sum(Object.entries(kinds).filter(([k]) => ok(k)).map(([, o]) => o.w));

/** The kinds held by one player before anybody acts, or on the way to a decision: {id: share}. */
export function held(reach, player, board, kindOn) {
  const out = {};
  let all = 0;
  dealt({ player, reach }).forEach((w, c) => {
    if (!w || COMBOS[c].some((y) => board.includes(y))) return;
    const k = kindOn(COMBOS[c], board);
    out[k] = (out[k] || 0) + w;
    all += w;
  });
  for (const k in out) out[k] /= all;
  return out;
}
export const strong = (h) => sum(Object.entries(h).map(([k, w]) => (STRONG.has(k) ? w : 0)));
const listed = (r, ok = () => true) => Array.from(r, (w, c) => [c, w]).filter(([c, w]) => w > 0 && ok(c));

const betOf = (n) => 1 - (n?.mix[n.acts.findIndex((a) => a.t === "x")] ?? 1);
const first = (x, b) => (b ? x.reply : x.root);
/** How often this flop is bet next to the other flops of its pot: {mean, below: the share of flops bet less, n}, or null with too few of them. */
export function usual(x, all) {
  const b = bettor(x);
  const l = all.filter((y) => !y.live && y.w > 0 && lineKey(y) === lineKey(x) && first(y, b));
  if (l.length < FEW.all) return null;
  const tot = sum(l.map((y) => y.w));
  const me = betOf(first(x, b));
  return { n: l.length, mean: sum(l.map((y) => y.w * betOf(first(y, b)))) / tot, below: sum(l.map((y) => (betOf(first(y, b)) < me - 0.005 ? y.w : 0))) / tot, above: sum(l.map((y) => (betOf(first(y, b)) > me + 0.005 ? y.w : 0))) / tot };
}
/** The bet the solver makes most: {i, size}, or null where it hardly ever makes one. */
function mainBet(x, b, ok = () => true) {
  const n = first(x, b);
  const l = n.acts.map((a, i) => ({ i, a, f: n.mix[i] })).filter((y) => isAggro(y.a) && y.f >= RARE && ok(y)).sort((p, q) => q.f - p.f);
  return l.length ? { i: l[0].i, often: l[0].f, size: sizeOf(l[0].a, x) } : null;
}

/** Everything notes() speaks about, or null where the solver hardly gets to the first bet. */
export async function factsOf(x, all) {
  const { openFlop } = await import("./tree.js");
  const { kindOn } = await import("./range-score.js");
  const { sureEntry } = await import("./drills.js");
  if (x.live || !x.root || !x.reply) return null;
  const b = bettor(x);
  if (b && !(x.root.mix[0] >= RARE)) return null;
  const tree = await openFlop(x.id);
  const { reach, board } = await tree.node([]);
  const eq = await equity({ a: listed(reach[b]), b: listed(reach[1 - b]), board: cardNames(board) }).then((r) => r.equity);
  const [mine, theirs] = [b, 1 - b].map((p) => held(reach, p, board, kindOn));
  const steps = b ? [0] : [];
  const bet = await decision(x, steps);
  const f = { x, b, names: [b, 1 - b].map((p) => nameOf(x, p)), eq, strong: [strong(mine), strong(theirs)], lead: b ? betOf(x.root) : 0, bet: { ...bet, steps, freq: totalOf(bet, "a"), both: totalOf(bet, "both") }, usual: usual(x, all), sure: !!sureEntry(x), answer: null, pairs: null };
  const most = mainBet(x, b);
  if (most && tree.has([...steps, most.i])) {
    const at = [...steps, most.i];
    const d = await decision(x, at);
    f.answer = { ...d, steps: at, size: most.size, fold: totalOf(d, "p"), raise: totalOf(d, "a"), need: d.v.toCall / (d.v.pot + d.v.toCall) };
    // Small and middle pairs: against everything the other player holds, and against what stays in after the bet.
    const pairs = listed(bet.v.reach[b], (c) => ["mid", "low", "topweak"].includes(kindOn(COMBOS[c], board)));
    const stay = listed(d.v.reach[1 - b]).map(([c, w]) => { const q = d.v.at(c); return [c, q ? w * (1 - q.freq[0]) : 0]; }).filter(([, w]) => w > 0);
    if (pairs.length && stay.length) {
      const against = (l) => equity({ a: pairs, b: l, board: cardNames(board) }).then((r) => r.equity);
      const ids = ["topweak", "mid", "low"].filter((k) => bet.kinds[k]);
      f.pairs = { w: sum(ids.map((k) => bet.kinds[k].w)), check: sum(ids.map((k) => bet.kinds[k].w * bet.kinds[k].p)) / sum(ids.map((k) => bet.kinds[k].w)), all: await against(listed(d.v.reach[1 - b])), stay: await against(stay) };
    }
  }
  return f;
}

/* ---------- what to remember ---------- */

const how = (x) => (x >= 0.85 ? "bets nearly everything" : x >= 0.6 ? "bets most hands" : x >= 0.4 ? "bets about half of its hands" : x >= 0.15 ? "checks most hands and bets some" : "checks nearly everything");
const folds = (x) => (x >= 0.6 ? "folds most hands" : x >= 0.4 ? "folds about half of its hands" : x >= 0.15 ? "keeps most hands and folds some" : "folds hardly anything");
/** Kinds sorted by what is mostly done with them, those that are common enough here: {yes, no, mixed}. */
function sorted(kinds, yes) {
  const out = { yes: [], no: [], mixed: [] };
  for (const [id] of KINDS) {
    const o = kinds[id];
    if (!(o?.w >= LINE.kind)) continue;
    out[yes(o) >= LINE.mostly ? "yes" : 1 - yes(o) >= LINE.mostly ? "no" : "mixed"].push(id);
  }
  return out;
}
/** The kinds in a table of at most three lines. A long line next to short ones reads "Everything else" and comes last. */
function rowsOf(s, a, z, m) {
  const l = [[a, s.yes], [z, s.no], [m, s.mixed]].filter(([, k]) => k.length);
  if (l.length === 1) return [[l[0][0], "Every kind of hand"]];
  const all = sum(l.map(([, k]) => k.length));
  const long = l.find(([, k]) => k.length >= 5 && all - k.length <= 3);
  return [...l.filter((y) => y !== long).map(([t, k]) => [t, cap(listSay(k))]), ...(long ? [[long[0], "Everything else"]] : [])];
}

/**
 * Mistakes that are easy to miss: graded as one with most hands of a kind, and each costs less than a quarter of the pot. What costs more, like the fold of a flush draw to a small bet, hardly
 * anybody does, and nobody folds a set, so neither is a lesson. The first is the one that costs most over time.
 */
const TEMPT = {
  fold: ["topweak", "mid", "low", "flush", "straight", "gut", "high"], stay: ["topweak", "mid", "low", "gut", "high", "air"],
  check: ["big", "set", "two", "over", "top"], bet: ["topweak", "mid", "low", "high", "air"],
};
export function slips(f) {
  if (!f.sure) return [];
  const out = [];
  const add = (d, play, key, cost, pot) => {
    for (const id of TEMPT[play]) {
      const o = d?.kinds[id];
      if (o?.w >= LINE.kind && o[key] >= LINE.wrong && o[cost] >= LINE.cost * pot && o[cost] <= LINE.small * pot) out.push({ play, id, share: o[key], w: o.w, cost: o[cost], total: o.w * o[key] * o[cost], steps: d.steps });
    }
  };
  const pot = f.x.pot;
  add(f.answer, "fold", "pw", "costP", pot);
  add(f.answer, "stay", "aw", "costA", pot);
  add(f.bet, "check", "pw", "costP", pot);
  add(f.bet, "bet", "aw", "costA", pot);
  return out.sort((a, b) => b.total - a.total);
}

export function notes(f) {
  const [A, D] = f.names;
  const out = [];
  const gap = f.strong[0] - f.strong[1];
  const more = gap >= LINE.strong ? 1 : gap <= -LINE.strong ? -1 : 0;
  const ahead = f.eq >= LINE.ahead ? 1 : f.eq <= 1 - LINE.ahead ? -1 : 0;
  const S = "strong hands (a good top pair or better)";
  const has = more > 0 ? `${A} also has more of the ${S}` : more < 0 ? `${D} also has more of the ${S}` : "";
  const but = more > 0 ? `${A} has more of the ${S}` : more < 0 ? `${D} has more of the ${S}` : `both have about as many ${S}`;
  out.push({
    id: "ahead", steps: [], head: ahead > 0 ? `${A} is ahead on this flop` : ahead < 0 ? `${D} is ahead on this flop` : "Neither side is clearly ahead",
    text: ahead ? (more === ahead ? `${has}.` : `But it is not a matter of strong hands: ${but}.`) : more ? `But ${but}.` : `${cap(but)}.`,
    figures: `Equity: ${A} ${pc(f.eq)}, ${D} ${pc(1 - f.eq)}. Strong hands: ${A} ${pc(f.strong[0])}, ${D} ${pc(f.strong[1])}.`,
  });
  const u = f.usual;
  const x = f.bet.freq;
  const odd = u && x - u.mean >= LINE.usual && u.above <= LINE.rank ? 1 : u && u.mean - x >= LINE.usual && u.below <= LINE.rank ? -1 : 0;
  const edge = ahead + more;
  const why = x >= 0.6 && edge > 0 ? "That fits: the stronger range can bet often. " : x < 0.4 && edge < 0 ? "That fits: with the weaker range, checking comes first. " : x < 0.4 && edge > 0 ? "Being stronger is no order to bet. " : x >= 0.6 && edge <= 0 ? "That is not for strength: many of these bets want a fold. " : "";
  const fits = why.startsWith("That is not") && !(f.answer?.fold >= f.answer?.need) ? "" : why;
  out.push({
    id: "bet", steps: f.bet.steps, head: `${f.b ? `After a check ${A}` : A} ${how(x)}`,
    text: `${fits}${odd > 0 ? `This is one of the flops ${A} bets more than usual.` : odd < 0 ? `This is one of the flops ${A} bets less than usual.` : u && Math.abs(x - u.mean) < LINE.usual ? "That is about as often as on other flops." : ""}${f.sure && f.bet.both >= LINE.free ? " With most hands a bet and a check are both right, so do not agonise over it." : ""}`.trim(),
    figures: `Bets ${some(x)} here${u ? `, ${some(u.mean)} on average over ${u.n} flops` : ""}.`,
    rows: rowsOf(sorted(f.bet.kinds, (o) => o.a), "Mostly bet", "Mostly check", "Either way"),
  });
  if (f.lead >= LINE.lead) out.push({ id: "lead", steps: [], head: `${D} ${f.lead >= 0.5 ? "often" : "sometimes"} bets first`, text: `So a check from ${D} is not automatic here. As ${A}, know what you do against a bet, too.`, figures: `${D} bets into ${A} ${some(f.lead)} of the time.` });
  const p = f.pairs;
  if (p && p.w >= 0.08 && p.check >= 0.6 && p.all >= 0.5 && p.stay <= LINE.behind) out.push({
    id: "pairs", steps: f.bet.steps, head: `Why ${A}'s weaker pairs check`, text: `They are ahead of what ${D} holds, but behind what stays in after a bet. A bet mostly folds out what they beat.`,
    figures: `Equity ${pc(p.all)} against all of ${D}'s hands, ${pc(p.stay)} against those that do not fold.`,
  });
  const a = f.answer;
  if (a) out.push({
    id: "answer", steps: a.steps, head: `Against ${sizeSay(a.size)} ${D} ${folds(a.fold)}`,
    text: `A call has to win ${times(a.need)}, before any later bets.${a.kinds.low?.w >= LINE.kind && a.size.key !== "all" ? (a.need <= 0.22 && a.kinds.low.p <= 1 - LINE.mostly ? " That is cheap enough for low pairs to go on." : a.need >= 0.28 && a.kinds.low.p >= LINE.mostly ? " That is too much for low pairs." : "") : ""}${a.raise >= 0.1 ? ` ${D} also raises now and then, ${some(a.raise)} of the time.` : ""}`,
    figures: `Folds ${some(a.fold)}. A call needs ${pc(a.need)}.`, rows: rowsOf(sorted(a.kinds, (o) => 1 - o.p), "Mostly stay in", "Mostly fold", "Some of each"),
  });
  const s = slips(f)[0];
  if (s) {
    const hands = manyOf(s.id);
    const who = s.play === "fold" || s.play === "stay" ? D : A;
    const head = { fold: `As ${who}, do not fold ${hands} to this bet`, stay: `As ${who}, let ${hands} go`, check: `As ${who}, do not slow-play ${hands}`, bet: `As ${who}, do not bet ${hands}` }[s.play];
    const play = { fold: "Folding", stay: "Going on with", check: "Checking", bet: "Betting" }[s.play];
    out.push({ id: "slip", play: s.play, kind: s.id, steps: s.steps, head, text: `${play} them is a mistake with ${s.share >= 0.85 ? "nearly all" : "most"} of them. It is easy to miss, because one of these costs little, but it adds up.`, figures: `Gives up about ${(Math.round(s.cost * 10) / 10).toFixed(1)} bb each time. ${cap(some(s.w))} of ${who}'s hands here are of this kind.` });
  }
  return out;
}

/* ---------- two flops ---------- */

const looks = (cards) => FACETS.map(([, l]) => l.filter(([, , fit]) => fit(cards)).map(([k]) => k).join());
const suitless = (cards) => cards.map(rank).sort((a, b) => b - a);
/** Flops of the same pot that share high card, suits and shape with this one; of those the one bet most differently, and only if the difference is one to speak of. */
export function contrast(x, all) {
  const b = bettor(x);
  const me = looks(parse(x.board));
  const f = betOf(first(x, b));
  const l = all.filter((y) => y.id !== x.id && !y.live && lineKey(y) === lineKey(x) && first(y, b) && (!b || y.root?.mix[0] >= RARE));
  const far = (y) => { const [p, q] = [suitless(parse(x.board)), suitless(parse(y.board))]; return sum(p.map((r, i) => Math.abs(r - q[i]))); };
  for (const need of [3, 2]) {
    const near = l.map((y) => ({ y, same: looks(parse(y.board)).filter((k, i) => k === me[i]).length, d: Math.abs(betOf(first(y, b)) - f) })).filter((y) => y.same >= need && y.d >= LINE.unlike && far(y.y) <= LINE.near);
    // Of those that differ clearly, the one closest to it in rank: that shows best what the difference comes from.
    if (near.length) return near.sort((p, q) => far(p.y) - far(q.y) || q.d - p.d)[0].y;
  }
  return null;
}
export const others = (x, all) => {
  const b = bettor(x);
  const limped = (y) => y.line.findIndex((t) => t === "c") >= 0 && y.line.findIndex((t) => t === "c") < y.line.findIndex((t) => /^[ra]/.test(t));
  // Only one thing may differ, the raiser's seat, the caller's or the first raise: with two at a time nobody could say what a difference comes from. Who acts first stays the same, too.
  return all.filter((y) => y.id !== x.id && !y.live && y.root && y.reply && y.board === x.board && y.pot_type === x.pot_type && bettor(y) === b && (y.players || 6) === (x.players || 6) && limped(y) === limped(x)).map((y) => {
    const [raiser, caller] = [b, 1 - b].map((p) => nameOf(y, p) !== nameOf(x, p));
    const size = openOf(y) !== openOf(x);
    // (The small blind opens to 3 bb where the others open to 2.5: that is its usual size and not another one.)
    const what = raiser + caller + size !== 1 || (!size && (y.note || "") !== (x.note || "")) ? null : raiser ? "raiser" : caller ? "caller" : "size";
    return what && { x: y, by: callIt(y, what), what };
  }).filter(Boolean);
};
const openOf = (x) => +x.line.find((t) => /^r/.test(t))?.slice(1) || 0;
const callIt = (x, what) => (what === "raiser" ? `${nameOf(x, bettor(x))}'s raise` : what === "caller" ? `${nameOf(x, 1 - bettor(x))}'s call` : `a ${openOf(x)} bb open`);
/** What is not the same before these two flops: "raiser", "caller" or "size", "" for two flops of one pot. */
const whatOf = (x, y) => (lineKey(x) === lineKey(y) ? "" : nameOf(x, bettor(x)) !== nameOf(y, bettor(y)) ? "raiser" : nameOf(x, 1 - bettor(x)) !== nameOf(y, 1 - bettor(y)) ? "caller" : "size");
/** Flops of the same pot, those that look most like this one first. */
export function alike(x, all) {
  const [me, r] = [looks(parse(x.board)), suitless(parse(x.board))];
  const off = (y) => { const c = parse(y.board); return 12 * looks(c).filter((k, i) => k !== me[i]).length + sum(suitless(c).map((q, i) => Math.abs(q - r[i]) * (3 - i))); };
  return all.filter((y) => y.id !== x.id && !y.live && y.root && y.reply && lineKey(y) === lineKey(x)).map((y) => [off(y), y]).sort((a, b) => a[0] - b[0]).map(([, y]) => y);
}
/** What to be careful about with a pot, or "". */
export const carefulOf = (x) => roughness({ key: `${x.id}|`, entry: x, title: x.pot_type, street: 1 })
  || (sureLine(x.line, { n: x.players || 6, stack: depthOf(x), flop: true }) ? "" : "Rougher than pots the big blind called: with other good charts before the flop more of these answers would change. Take the main idea, not the exact figure.");

export async function pairOf(x, y, job) {
  const { openFlop } = await import("./tree.js");
  const { kindOn } = await import("./range-score.js");
  const b = bettor(x);
  if (bettor(y) !== b) throw new Error("These two pots have different roles, so there is nothing to compare.");
  const what = whatOf(x, y);
  const same = !what;
  let bets = null;
  if (job === "answer") {
    // The same size on both, where the solver uses one on both; otherwise the usual size of each.
    const l = first(x, b).acts.map((a, i) => ({ key: isAggro(a) && sizeOf(a, x).key, f: first(x, b).mix[i] })).filter((s) => s.key && s.f >= RARE)
      .map((s) => ({ ...s, o: mainBet(y, b, (z) => sizeOf(z.a, y).key === s.key) })).filter((s) => s.o).sort((p, q) => Math.min(q.f, q.o.often) - Math.min(p.f, p.o.often));
    bets = l.length ? [mainBet(x, b, (z) => sizeOf(z.a, x).key === l[0].key), l[0].o] : [mainBet(x, b), mainBet(y, b)];
  }
  const names = [b, 1 - b].map((p) => nameOf(x, p));
  const side = async (z, i) => {
    if (b && !(z.root.mix[0] >= RARE)) return null;
    const tree = await openFlop(z.id);
    const { reach, board } = await tree.node([]);
    const steps = [...(b ? [0] : []), ...(bets ? (bets[i] ? [bets[i].i] : [null]) : [])];
    if (steps.includes(null) || !tree.has(steps)) return null;
    const d = await decision(z, steps);
    const eq = await equity({ a: listed(reach[b]), b: listed(reach[1 - b]), board: cardNames(board) }).then((r) => r.equity);
    const h = [b, 1 - b].map((p) => held(reach, p, board, kindOn));
    const bettors = held(d.v.reach, b, board, kindOn);
    return {
      x: z, cards: parse(z.board), steps, ...d, eq, strong: h.map(strong), size: bets?.[i]?.size, name: same ? prettyAll(parse(z.board)) : callIt(z, what),
      go: job === "bet" ? totalOf(d, "a") : 1 - totalOf(d, "p"), risk: strong(bettors), need: d.v.toCall / (d.v.pot + d.v.toCall),
    };
  };
  const { sureEntry } = await import("./drills.js");
  const sides = [await side(x, 0), await side(y, 1)];
  return { sure: sureEntry(x) && sureEntry(y), job, same, what, b, names, sides, who: job === "bet" ? (what === "raiser" ? "The raiser" : names[0]) : what === "caller" ? "The caller" : names[1] };
}

const tellOf = (p, x) => (p.job === "bet" ? (x >= LINE.mostly ? "mostly bet" : x <= 1 - LINE.mostly ? "mostly check" : "do some of each") : x >= LINE.mostly ? "mostly stay in" : x <= 1 - LINE.mostly ? "mostly fold" : "do some of each");
/** [{id, name, w: [share of the hands on each], go: [bets, or stays in], gap, either: on both flops one play is mostly as right as the other}] those whose play changes most first; gap is -1 where one of the two hardly has such hands. */
export function changes(p) {
  return KINDS.map(([id, name]) => {
    const l = p.sides.map((s) => s.kinds[id]);
    const go = l.map((o) => (o ? (p.job === "bet" ? o.a : 1 - o.p) : null));
    return { id, name, either: !!p.sure && l.every((o) => o?.both >= 0.5), w: l.map((o) => o?.w || 0), go, gap: l.every((o) => o?.w >= 2 * LINE.kind) ? Math.abs(go[0] - go[1]) : -1 };
  }).filter((k) => Math.max(...k.w) >= LINE.kind).sort((a, b) => b.gap - a.gap);
}

export function pairSays(p) {
  const [s, t] = p.sides;
  if (!s || !t) return [];
  const [hi, lo] = s.go >= t.go ? [s, t] : [t, s];
  const d = hi.go - lo.go;
  const on = (z) => (p.same ? `on ${z.name}` : `after ${z.name}`);
  const does = p.job === "bet" ? "bets" : "stays in";
  const out = [];
  // How often a player bets is known to about 5 points on one flop, so to about 10 between two.
  const clear = d >= LINE.sure;
  out.push({ id: "gap", head: clear ? `${p.who} ${does} ${d >= LINE.much ? "far more often" : "more often"} ${on(hi)}` : `No clear difference in how often ${p.who.replace(/^The/, "the")} ${does}`, text: `${cap(some(s.go))} ${on(s)}, ${some(t.go)} ${on(t)}.${clear ? "" : " A gap this small can come from the solving itself."}` });
  if (p.job === "bet") {
    const e = hi.eq - lo.eq;
    const g = hi.strong[0] - hi.strong[1] - (lo.strong[0] - lo.strong[1]);
    const [ue, ug] = [e >= LINE.eq, g >= LINE.strong];
    const A = p.what === "raiser" ? "the raiser" : p.names[0];
    const D = p.what === "caller" ? "the caller" : p.names[1];
    if (clear) out.push(ue || ug ? { id: "why", head: "What goes with it", text: `${cap(on(hi))} ${A} ${[ue && "is further ahead overall", ug && `has a bigger edge over ${D} in strong hands`].filter(Boolean).join(" and ")}.` }
      : e <= -LINE.eq || g <= -LINE.strong ? { id: "why", head: "It is not about being stronger", text: `${cap(on(hi))} ${A} is, if anything, less strong against ${D}. More betting does not have to mean more strength.` }
        : { id: "why", head: "It is not about who is ahead", text: "That is about the same on both. Look at the hands one by one." });
    else if (Math.abs(e) >= LINE.eq) out.push({ id: "why", head: "Being further ahead changes little here", text: `${cap(on(e > 0 ? hi : lo))} ${A} is further ahead overall, and still does not bet clearly more.` });
  } else {
    if (s.size && t.size && s.size.key !== t.size.key) out.push({ id: "price", head: "The bets are not the same size", text: `The solver mostly uses ${s.size.name} of the pot ${on(s)} and ${t.size.name} ${on(t)}, so the price differs as well.` });
    else if (clear) out.push(lo.risk - hi.risk >= LINE.strong ? { id: "why", head: "What goes with it", text: `The bet means less ${on(hi)}: fewer of the hands behind it are strong. The price is the same on both.` }
      : { id: "why", head: "The bet is not weaker there", text: `The price is the same and the hands behind the bet are not clearly weaker ${on(hi)}. So look at what the caller holds.` });
  }
  if (p.what === "size") out.push({ id: "open", head: "What a bigger open changes", text: `Both come to the flop with other hands, and there is ${p.sides[0].x.pot > p.sides[1].x.pot ? `more in the pot ${on(p.sides[0])}` : `more in the pot ${on(p.sides[1])}`} (${[...p.sides].map((z) => z.x.pot).sort((q, r) => q - r).join(" against ")} bb). So this is about the whole hand and not about the flop alone.` });
  const mix = KINDS.map(([id]) => ({ id, d: (s.kinds[id]?.w || 0) - (t.kinds[id]?.w || 0) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (Math.abs(mix.d) >= LINE.share) {
    const [m, l] = mix.d > 0 ? [s, t] : [t, s];
    out.push({ id: "mix", kind: mix.id, head: "The hands themselves are different", text: `${p.who} holds more ${manyOf(mix.id)} ${on(m)}: ${pc(m.kinds[mix.id].w)} of the range, against ${pc(l.kinds[mix.id]?.w || 0)}.` });
  }
  const l = changes(p).filter((y) => y.gap >= LINE.play && tellOf(p, y.go[0]) !== tellOf(p, y.go[1]));
  // A change where only one play is right teaches more, and so does one that comes up often.
  const often = (y) => y.gap * Math.min(...y.w);
  const k = l.sort((u, v) => u.either - v.either || often(v) - often(u))[0];
  if (k) out.push({ id: "kind", kind: k.id, head: `Watch the ${manyOf(k.id)}`, text: `They ${tellOf(p, k.go[0])} ${on(s)} and ${tellOf(p, k.go[1])} ${on(t)}.${k.either ? ` ${p.job === "bet" ? "A bet and a check are" : "Going on and folding are"} mostly both right with them, so this is a habit of the solver and no rule to learn.` : ""}` });
  else out.push({ id: "none", head: "No kind of hand changes sides", text: "The common kinds of hands that both have are mostly played the same way." });
  return out;
}

/** So many kinds of hand get a reason: more than a few nobody takes along. */
export const REASONS = 4;
/** {kind: sentence} for the kinds whose play clearly changes. A cause is named only where a figure of both flops points the same way as the play; else it says that there is none. */
export async function kindsWhy(p) {
  const l = changes(p).filter((k) => k.gap >= LINE.play).slice(0, REASONS);
  if (!l.length) return {};
  const { kindOn } = await import("./range-score.js");
  const eqs = await Promise.all(p.sides.map(async (s) => {
    const by = (await equities(s.v.reach, s.v.board)).by[s.v.player];
    const out = {};
    dealt(s.v).forEach((w, c) => {
      if (!(w > 0) || !by.has(c)) return;
      const o = (out[kindOn(COMBOS[c], s.v.board)] ??= { w: 0, e: 0 });
      (o.w += w), (o.e += w * by.get(c));
    });
    return (id) => (out[id] ? out[id].e / out[id].w : null);
  }));
  const all = p.sides[1].go - p.sides[0].go;
  return Object.fromEntries(l.map((k) => {
    const hi = k.go[1] > k.go[0] ? 1 : 0;
    const there = `${p.same ? "on" : "after"} ${p.sides[hi].name}`;
    const [e, f] = [eqs[hi](k.id), eqs[1 - hi](k.id)];
    const up = e === null || f === null ? 0 : e - f;
    const along = Math.abs(all) >= LINE.sure && (all > 0 ? 1 : 0) === hi;
    const bet = p.job === "bet";
    // Other kinds that mostly stay in: with more of them on one flop, a middling kind has less to do there.
    const [more, less] = [1 - hi, hi].map((i) => sum(Object.entries(p.sides[i].kinds).filter(([id, o]) => id !== k.id && 1 - o.p >= LINE.mostly).map(([, o]) => o.w)));
    return [k.id, k.either ? "Both plays are mostly right with them on both, so this is no rule to learn."
      : up >= STEP.eq ? (!bet ? `They win more often against the bet ${there}.` : e >= 0.5 ? `They win more often ${there}, so more of them can bet for value.` : `They win more often ${there}, and that fits.`)
        : bet && up <= -STEP.eq && e < 0.4 ? `They win less often ${there}. Checking is worth less, so more of them bet as a bluff.`
          : !bet && p.sides[1 - hi].need - p.sides[hi].need >= 0.02 ? `The bet is smaller ${there}, so going on costs less.`
            : !bet && more - less >= LINE.share ? `${cap(`${p.same ? "on" : "after"} ${p.sides[1 - hi].name}`)} there are more other hands that go on, so fewer of these have to.`
            : along ? `The whole range ${bet ? "bets" : "goes on"} more ${there}, and they go along.`
              : "Neither how often they win nor the rest of the range explains it, so there is no reason to learn here."];
  }));
}
/** What a side does in this decision: the shares of a check or a fold, a call, a bet or raise, and the size most of the bets have, as a share of the pot (null where none has half of them). */
export function playsOf(p, s) {
  const [stop, up] = [totalOf(s, "p"), totalOf(s, "a")];
  const w = dealt(s.v);
  const by = s.v.acts.map(() => 0);
  for (const [c, q] of s.v.hands) { const t = sum(q.freq) || 1; q.freq.forEach((f, i) => (by[i] += ((w[c] || 0) * f) / t)); }
  const l = s.v.acts.map((a, i) => ({ a, f: by[i] })).filter((o) => isAggro(o.a));
  const top = l.reduce((x, y) => (y.f > (x?.f ?? -1) ? y : x), null);
  const main = top && top.f >= 0.5 * sum(l.map((o) => o.f)) ? (top.a.allin ? "all-in" : (top.a.to - s.v.bets[s.v.player]) / s.v.pot) : null;
  return { stop, call: Math.max(0, 1 - stop - up), up, main };
}

/** What one starting hand is on each and what is done with it: [{w: combos held, go, freq by action, acts, what: ["Top pair", ...]} or null]. */
export function handOn(p, k, only = null) {
  return p.sides.map((s) => {
    let n = 0;
    const freq = s.v.acts.map(() => 0);
    const what = new Map();
    for (const [c, q] of s.v.hands) {
      const w = CLASS[c] === k && (only === null || c === only) && !COMBOS[c].some((y) => s.v.board.includes(y)) ? s.v.reach[s.v.player][c] : 0;
      if (!(w > 0)) continue;
      const t = sum(q.freq) || 1;
      n += w;
      q.freq.forEach((f, i) => (freq[i] += (w * f) / t));
      const r = read(COMBOS[c], s.v.board).text;
      what.set(r, (what.get(r) || 0) + w);
    }
    if (n < 0.02) return null;
    const mix = freq.map((f) => f / n);
    const go = p.job === "bet" ? sum(mix.filter((_, i) => isAggro(s.v.acts[i]))) : 1 - mix[0];
    return { n, go, freq: mix, acts: s.v.acts, what: [...what].sort((a, b) => b[1] - a[1]).map(([t]) => t) };
  });
}

/* ---------- one card higher or lower ---------- */

/** What is said about two cards: a hand played differently, its equity, how far apart two plays may be to be worth the same (share of the pot), hands a card makes, and one range gaining on the other. */
export const STEP = { play: 0.2, eq: 0.04, close: 0.01, made: 0.02, edge: 0.03 };
const SUIT = ["clubs", "diamonds", "hearts", "spades"];
const VERY = new Set(["big", "set", "two"]);
export const very = (h) => sum(Object.entries(h).map(([k, w]) => (VERY.has(k) ? w : 0)));
const andList = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** The hands that the last card of the board made for each player: {big | two | top: {w: [share of the range of 0, of 1], by: Map name -> weight in both}}. Everything else stood before it came. */
function madeBy(v, kindOn) {
  const card = v.board.at(-1);
  const was = v.board.slice(0, -1);
  const out = {};
  for (const p of [0, 1]) {
    const w = dealt({ player: p, reach: v.reach });
    const all = sum(Array.from(w));
    w.forEach((x, c) => {
      if (!(x > 0) || COMBOS[c].some((y) => v.board.includes(y))) return;
      const [a, b] = [kindOn(COMBOS[c], was), kindOn(COMBOS[c], v.board)];
      const id = b === "big" ? (a !== "big" && "big") : b === "set" || b === "two" ? (!VERY.has(a) && "two") : (b === "top" || b === "topweak") && !["top", "topweak"].includes(a) && COMBOS[c].some((y) => rank(y) === rank(card)) && "top";
      if (!id) return;
      const cat = read(COMBOS[c], v.board).cat;
      const name = id !== "big" ? [...COMBOS[c]].map(rank).sort((q, r) => r - q).map((r) => RANKS[r]).join("") : cat === "straight" ? [...COMBOS[c]].map(rank).sort((q, r) => r - q).map((r) => RANKS[r]).join("") : cat === "full house" || cat === "quads" ? "full houses" : `flushes in ${SUIT[suit(card)]}`;
      const o = (out[id] ??= { w: [0, 0], by: new Map() });
      o.w[p] += x / all;
      o.by.set(name, (o.by.get(name) || 0) + x / all);
    });
  }
  return out;
}
/** Those of them that come often enough to speak of, the most telling first: straights and better, then trips and two pair, then top pairs. */
const mainMade = (m) => ["big", "two", "top"].filter((k) => m[k] && Math.max(...m[k].w) >= STEP.made).map((id) => {
  const l = [...m[id].by].sort((a, b) => b[1] - a[1]);
  const all = sum(l.map(([, w]) => w));
  const main = l.filter(([, w], i) => i < 3 && w >= 0.12 * all).map(([n]) => n);
  // Where many hands are made and none stands out, naming one or two of them would mislead.
  const told = sum(l.filter(([n]) => main.includes(n)).map(([, w]) => w)) >= 0.5 * all;
  const whole = main.length === l.length;
  return { id, w: m[id].w, hands: told ? andList(main) : "", whole };
});

/**
 * One decision on two boards that differ by a card, a the one left and b the one now shown: two NodeViews with the same player to act. eqs: equities() of study-kit.js for each. names: [out of position, in position].
 * The answer goes into changes(), pairSays() and handOn() as that of pairOf() does.
 */
export async function cardPair(a, b, cards, eqs, names) {
  const { kindOn } = await import("./range-score.js");
  const sides = [a, b].map((v, i) => ({ ...sideOf(v, eqs[i], kindOn), card: cards[i], name: pretty(cards[i]), made: mainMade(madeBy(v, kindOn)) }));
  return { ...rolesOf(a, b, names), same: true, what: "", sides };
}
/** Who does what in one decision of two solved streets: who bets comes first in `names` and in the figures, as in pairOf(). */
export function rolesOf(a, b, names) {
  const me = b.player;
  const job = b.toCall > 0 ? "answer" : "bet";
  const roles = job === "bet" ? [me, 1 - me] : [1 - me, me];
  return { sure: !a.unpriced && !b.unpriced, job, b: roles[0], me, names: roles.map((p) => names[p]), who: names[me], foe: names[1 - me] };
}
/** The figures of one of them. eq: equities() of study-kit.js. */
export function sideOf(v, eq, kindOn) {
  const me = v.player;
  const job = v.toCall > 0 ? "answer" : "bet";
  const roles = job === "bet" ? [me, 1 - me] : [1 - me, me];
  const w = dealt(v);
  const kinds = {};
  let all = 0;
  for (const [c, q] of v.hands) {
    if (!(w[c] > 0)) continue;
    const o = (kinds[kindOn(COMBOS[c], v.board)] ??= { w: 0, p: 0, a: 0, both: 0 });
    const t = sum(q.freq) || 1;
    const up = sum(q.freq.filter((_, j) => isAggro(v.acts[j]))) / t;
    all += w[c];
    o.w += w[c];
    o.a += w[c] * up;
    o.p += w[c] * (job === "bet" ? 1 - up : q.freq[0] / t);
    if (closeCall(v, q, job)) o.both += w[c];
  }
  for (const o of Object.values(kinds)) {
    for (const k of ["p", "a", "both"]) o[k] /= o.w;
    o.w /= all;
  }
  const h = roles.map((p) => held(v.reach, p, v.board, kindOn));
  const total = (key) => sum(Object.values(kinds).map((o) => o.w * o[key]));
  return { v, kinds, eq: eq.avg[roles[0]], by: eq.by[me], strong: h.map(strong), very: h.map(very), risk: strong(h[0]), go: job === "bet" ? total("a") : 1 - total("p"), need: v.toCall / (v.pot + v.toCall) };
}
/** Is the best of the one play (bet, or stay in) worth about as much as the best of the other? */
export function closeCall(v, q, job) {
  if (v.unpriced) return false;
  const go = (i) => (job === "bet" ? isAggro(v.acts[i]) : v.acts[i].t !== "f");
  const of = (yes) => Math.max(...q.ev.filter((_, i) => go(i) === yes));
  return Math.abs(of(true) - of(false)) <= STEP.close * v.pot;
}

const MADE = { two: "makes trips or two pair", top: "makes top pair" };
/** Whom such hands favour, seen by the player to act: 1, -1 or 0. */
const favours = (p, m) => (Math.abs(m.w[p.me] - m.w[1 - p.me]) < STEP.made ? 0 : Math.sign(m.w[p.me] - m.w[1 - p.me]));
/** "completes QJ and 98, which BB has more often". m: one of mainMade() */
function madeSay(p, m) {
  const more = ["", p.who, p.foe].at(favours(p, m));
  if (m.id === "big") return `completes ${m.hands || "several straights and flushes"}, which ${more ? `${more} has more often` : "both have about as often"}`;
  return `${MADE[m.id]}${m.hands ? `${m.whole ? "" : ", mostly"} with ${m.hands}` : ""}, and ${more ? `${more} has such hands more often` : "both have such hands about as often"}`;
}

/**
 * [{id, text, figures}] about p of cardPair(): "hand" for the hand looked at (k, and one combination of it or null), "card" for both ranges and why, "kind" for the kind of hand that changes sides,
 * or a single "none" where hardly anything changes. A reason is only given where the figures of both cards point the same way as the play.
 */
export function cardSays(p, k = null, combo = null) {
  const [s, t] = p.sides;
  const on = (z) => `on the ${z.name}`;
  const out = [];
  const RAREST = Math.min(s.v.rare ?? 1, t.v.rare ?? 1);
  if (RAREST < RARE) return [{ id: "rare", text: "Hardly any hand gets here on one of these two cards, so the difference between them says little." }];
  const d = t.go - s.go;
  const clear = Math.abs(d) >= LINE.sure;
  const does = p.job === "bet" ? "bets" : "stays in";

  // Who the new card favours, seen by the player to act: very strong hands, and equity.
  const mine = p.b === p.me ? 0 : 1;
  const edge = (z) => z.very[mine] - z.very[1 - mine];
  const share = (z) => (mine ? 1 - z.eq : z.eq);
  const [e, q] = [edge(t) - edge(s), share(t) - share(s)];
  const signs = [Math.abs(e) >= STEP.edge && Math.sign(e), Math.abs(q) >= LINE.eq && Math.sign(q)].filter(Boolean);
  const helps = signs.length && signs.every((x) => x === signs[0]) ? signs[0] : 0;
  const fits = helps && helps === Math.sign(d);
  const torn = "the card helps one side in strong hands and the other in equity";
  const move = `${p.who} ${does} ${Math.abs(d) >= LINE.much ? "far " : ""}${d > 0 ? "more" : "less"} often`;

  const kind = pairSays(p).find((x) => x.id === "kind");
  const said = k === null ? null : handStep(p, k, combo, { on, does, d: clear ? Math.sign(d) : 0 });
  if (said) out.push(said);
  // The hands a card makes are named only where they point the way the figures of both ranges do: those of the new card, or those that went with the old one.
  const came = helps ? t.made.find((m) => favours(p, m) === helps) : signs.length ? null : t.made.find((m) => !favours(p, m)); // where neither side gains as a whole, hands that one side has more often would say the opposite
  const went = helps && !came ? s.made.find((m) => favours(p, m) === -helps && !t.made.some((n) => n.id === m.id && favours(p, n) === -helps)) : null;
  const named = came ? `The ${t.name} ${madeSay(p, came)}` : went ? `The ${s.name} ${madeSay(p, went)}; with the ${t.name} that is gone` : "";
  const good = helps ? (helps > 0 ? p.who : p.foe) : "";
  const figures = `${p.who} ${does} ${some(t.go)} ${on(t)}, ${some(s.go)} ${on(s)}. Equity of ${p.who}: ${pc(share(t))} and ${pc(share(s))}. Two pair or better: ${p.who} ${pc(t.very[mine])} and ${pc(s.very[mine])}, ${p.foe} ${pc(t.very[1 - mine])} and ${pc(s.very[1 - mine])}.`;
  const still = !clear && !signs.length && !kind && !said?.moved;
  if (still) out.push({ id: "none", text: `Hardly anything changes: ${t.made.length || s.made.length ? `the ${t.name} is about as good for either side as the ${s.name}` : "neither card makes anybody many strong hands"}, and ${p.who} ${does} about as often.`, figures });
  else {
    const hint = named ? `${named}. ` : "";
    const text = clear
      ? fits ? `${hint}Next to the ${s.name} it is the better card for ${good}, so ${move}.`
        : helps ? `${hint}Next to the ${s.name} it is the better card for ${good}, and still ${move}. So this is not about being stronger: look at which hands change.`
          : `${hint}${move[0].toUpperCase()}${move.slice(1)}, though ${signs.length ? torn : `neither side is clearly stronger than ${on(s)}`}. Look at which hands change.`
      : helps ? `${hint}Next to the ${s.name} it is the better card for ${good}, but ${p.who} ${does} about as often.`
        : signs.length ? `${torn[0].toUpperCase()}${torn.slice(1)}, and ${p.who} ${does} about as often.` : `${hint}For both ranges as a whole hardly anything changes, and ${p.who} ${does} about as often.`;
    out.push({ id: "card", helps, move: clear ? Math.sign(d) : 0, text, figures });
  }
  if (kind) out.push({ id: "kind", kind: kind.kind, text: `${kind.head}. ${kind.text.replaceAll(` on ${s.name}`, ` ${on(s)}`).replaceAll(` on ${t.name}`, ` ${on(t)}`)}` });
  return out;
}

/** What one hand does on the first and on the second, and why where the figures fit: {id, moved, text, figures} or null. on(side), does: words; d: 1 or -1 where the whole range clearly moves. */
export function handStep(p, k, combo, { on, does, d }) {
  const [s, t] = p.sides;
  const label = combo === null ? className(k) : prettyAll([...COMBOS[combo]].reverse());
  const [a, b] = handOn(p, k, combo);
  if (!a && !b) return null;
  if (!a || !b) return { id: "hand", moved: true, text: `${p.who} hardly ever has ${label} here ${on(a ? t : s)}, so there is nothing to compare for this hand.` };
  const play = (x) => (p.job === "bet" ? (x >= LINE.mostly ? "mostly bets" : x <= 1 - LINE.mostly ? "mostly checks" : "does some of each") : x >= LINE.mostly ? "mostly stays in" : x <= 1 - LINE.mostly ? "mostly folds" : "does some of each");
  const near = [];
  const eq = [s, t].map((z) => {
    let [w, x, n] = [0, 0, 0];
    for (const [c, q] of z.v.hands) {
      const r = CLASS[c] === k && (combo === null || c === combo) && z.by.has(c) ? z.v.reach[p.me][c] : 0;
      if (!(r > 0)) continue;
      (w += r), (x += r * z.by.get(c));
      if (closeCall(z.v, q, p.job)) n += r;
    }
    near.push(w > 0 && n / w >= 0.5);
    return w ? x / w : null;
  });
  const go = b.go - a.go;
  const moved = Math.abs(go) >= STEP.play;
  const win = eq.includes(null) ? 0 : eq[1] - eq[0];
  const same = a.what[0] === b.what[0];
  const is = p.what === "line" ? `${label} is ${b.what.length > 1 ? "mostly " : ""}${b.what[0]}.` : same ? `${label} is ${b.what[0]} on both.` : `${label} is ${b.what[0]} now, and ${a.what[0]} ${on(s)}.`;
  const how = !moved ? `It ${play((a.go + b.go) / 2)} either way.` : play(a.go) === play(b.go) ? `It ${does} ${go > 0 ? "more" : "less"} often ${on(t)}.` : `It ${play(b.go)} ${on(t)} and ${play(a.go)} ${on(s)}.`;
  const wins = `It wins ${win > 0 ? "more" : "less"} often against ${p.foe}'s hands ${on(t)}`;
  const why = !moved ? (Math.abs(win) >= STEP.eq ? `${wins}, but the play stays the same.` : "")
    : near.every(Boolean) ? "Both plays are worth nearly the same with it, so this is no rule to learn."
      : Math.abs(win) >= STEP.eq && win * go > 0 ? `${wins}, and that fits.`
        : p.job === "bet" && go > 0 && win <= -STEP.eq && eq[1] < 0.4 ? `${wins}, so checking is worth less and it bets as a bluff.`
          : d === Math.sign(go) ? "The whole range moves the same way, and this hand goes along."
            : "Neither its equity nor the rest of the range explains that, so do not learn it as a rule.";
  return { id: "hand", moved, text: [is, how, why].filter(Boolean).join(" "), figures: `${label} ${does} ${some(b.go)} ${on(t)}, ${some(a.go)} ${on(s)}.${eq.includes(null) ? "" : ` Equity ${pc(eq[1])} and ${pc(eq[0])}.`}` };
}
