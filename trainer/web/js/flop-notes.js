// What to remember from a stored flop, and what is different on another one. Every sentence is made from the numbers of the stored solutions. No page.
//
//   factsOf(x, all)          the figures of one flop: who is ahead, the first bet, the answer to the bet the solver uses most
//   notes(f)                 [{id, head, text, figures, rows, steps}]: at most five things to take along from it, each with its reason
//   contrast(x, all)         the stored flop of the same pot that looks most like this one and is played most differently, or null
//   others(x, all)           the same flop with one thing changed before it: [{x, by: what to call it, what: "raiser" | "caller" | "size"}]
//   alike(x, all)            the flops of the pot, those that look most like it first
//   pairOf(x, y, job, all)   the figures of two flops for one decision: "bet" or "answer"
//   pairSays(p)              [{id, head, text}]: what changes from one to the other, and what goes with it
//   changes(p), handOn(p, k) the same by kind of hand, and for one hand
//
// Both players are called by their seat. "Strong" is a good top pair or better, as in openers.js. Bets of all sizes are one play, because a stored flop
// says reliably that a hand bets and not how much (menu.js). What is a mistake is grade()'s word, and only pots the solver is sure of (trust.js) get such a note.
// test/study/notes.test.mjs works every sentence out anew; one without a rule there fails.
import { sum } from "./util.js";
import { CLASS, COMBOS, names as cardNames, parse, prettyAll, rank, read } from "./cards.js";
import { RARE, isAggro, seatsOf } from "./model.js";
import { equity } from "./engine.js";
import { FACETS, readLine } from "./study-kit.js";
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
function held(reach, player, board, kindOn) {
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
const strong = (h) => sum(Object.entries(h).map(([k, w]) => (STRONG.has(k) ? w : 0)));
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

/** What one starting hand is on each and what is done with it: [{w: combos held, go, freq by action, acts, what: ["Top pair", ...]} or null]. */
export function handOn(p, k) {
  return p.sides.map((s) => {
    let n = 0;
    const freq = s.v.acts.map(() => 0);
    const what = new Map();
    for (const [c, q] of s.v.hands) {
      const w = CLASS[c] === k && !COMBOS[c].some((y) => s.v.board.includes(y)) ? s.v.reach[s.v.player][c] : 0;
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
