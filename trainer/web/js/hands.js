// What each kind of hand does on the flop, over all stored flops of a pot: the raiser's bet after a check, the big blind's answer to each size, and the raiser's answer to a raise. No page.
//
//   countOf(line, passive)       what trainer/hands.mjs writes for one flop and one decision into data/flop-hands.json, from lineup() in range-score.js
//   jobsOf(flops, data)          [{key, name, size, flops: [{x, cards, steps, by: {kind: figures}}]}]: the decisions there are figures for
//   table(rows)                  one line for each kind of hand, each flop as often as it is dealt; `n` is 0 where too few flops have such hands
//   load()                       data/flop-hands.json, fetched once
//   handDrill(jobs, o), seatDrill(rows, o)   what "Practise this" deals: a drill description for Practice, or why there is none; dealFrom() gives the cards out
//   sentences(table, o)          what the lines clearly show, in words; every one has its rule in lessons()
//
// Where the flop has no grades for now (shutPot() in menu.js) only what the solution plays is told: no mark, no lesson about a mistake, no drill.
//
// Only the four pots of one raise and the big blind's call are in it: there the solver is sure enough of single hands (trust.js). How a hand is
// marked is grade()'s business, so bets of all sizes are one play, a seldom play in the pots of menu.js needs its larger loss, and what the
// solution cannot tell stays open. A bet the raiser hardly ever makes has no answers (RARE), so such a flop is left out for that size, and so is one where the big blind hardly ever raises it.
import { parse } from "./cards.js";
import { FACETS, fitsFacets } from "./study-kit.js";
import { canon } from "./flop-pool.js";
import { sharedBy } from "./openers.js";
import { KINDS } from "./range-score.js";
import { RARE, SHUT_SAY, isAggro } from "./model.js";
import { shutPot } from "./menu.js";
import { FEW, sizeOf } from "./facing.js";
import { sum } from "./util.js";
import { json } from "./files.js";

export const POTS = ["btn-bb", "co-bb", "hj-bb", "utg-bb"];
/** A kind of hand that is dealt less often than this on a flop, out of all hands there, is no guide to that flop. */
const THIN = 0.002;
const FIELDS = 6;

let data;
/** {id: figures by decision}. */
export const load = () => (data ??= json(new URL("../data/flop-hands.json", import.meta.url), "This page").catch((e) => Promise.reject(e.away ? e : new Error("The figures for this did not arrive. Try again in a moment."))).then((j) => j.flops).catch((e) => ((data = undefined), Promise.reject(e))));

/**
 * [share of all hands in thousandths, then in percent: passive, aggressive, passive play wrong, every other play wrong, both right] for each of KINDS, one behind the other.
 * Passive is the check or the fold, aggressive the bet or the raise.
 */
export function countOf(line) {
  const out = KINDS.map(() => [0, 0, 0, 0, 0, 0]);
  const rest = line.rest;
  for (const x of line.hands) {
    const o = out[KINDS.findIndex(([k]) => k === x.kind)];
    const others = x.marks.filter((_, i) => i !== rest);
    const right = (m) => !m.wrong && !m.open;
    o[0] += x.w;
    o[1] += x.w * x.freq[rest];
    o[2] += x.w * sum(line.acts.map((a, i) => (isAggro(a) ? x.freq[i] : 0)));
    if (x.marks[rest].wrong && !x.marks[rest].open) o[3] += x.w;
    if (others.every((m) => m.wrong && !m.open)) o[4] += x.w;
    if (right(x.marks[rest]) && others.some(right)) o[5] += x.w;
  }
  return out.flatMap(([w, ...l]) => [Math.round(w * 1000), ...l.map((y) => (w ? Math.round((y / w) * 100) : 0))]);
}
/** `shut`: a pot without grades, so the marks in the file are not told. */
const read = (l, shut) => Object.fromEntries(KINDS.map(([k], i) => [k, l.slice(i * FIELDS, (i + 1) * FIELDS)]).filter(([, l]) => l[0] >= THIN * 1000)
  .map(([k, [w, p, a, pw, aw, both]]) => [k, { w: w / 1000, p: p / 100, a: a / 100, pw: shut ? 0 : pw / 100, aw: shut ? 0 : aw / 100, both: shut ? 0 : both / 100 }]));

/** The decisions of one stored flop that belong in here: [steps]. The first is the raiser's after a check, then the big blind's against each size, each
 *  with the raiser's against a raise behind it. There is one raise at most, the third action of the big blind (test/study/hands.test.mjs). */
export const stepsOf = (x) => (x.root.mix[0] < RARE ? [] : [[0], ...x.reply.acts.flatMap((a, i) => (isAggro(a) && x.reply.mix[i] >= RARE ? [[0, i], ...(x.face[`0.${i}`]?.[2] >= RARE ? [[0, i, 2]] : [])] : []))]);

/** `data`: {id: {"0": figures, "0.1": figures}} */
export function jobsOf(flops, data, least = FEW.all) {
  const by = new Map();
  for (const x of flops) {
    if (x.live || !(x.w > 0) || !data[x.id]) continue;
    for (const steps of stepsOf(x)) {
      const l = data[x.id][steps.join(".")];
      if (!l) continue;
      const s = steps.length > 1 ? sizeOf(x.reply.acts[steps[1]], x) : { key: "bet", name: "", share: 0 };
      const key = steps.length > 2 ? `r${s.key}` : s.key;
      if (!by.has(key)) by.set(key, { key, name: s.name, size: s.share, raised: steps.length > 2, flops: [] });
      by.get(key).flops.push({ x, cards: parse(x.board), steps, w: x.w, by: read(l, shutPot(x.match)) });
    }
  }
  return [...by.values()].filter((j) => j.flops.length >= least).sort((a, b) => a.raised - b.raised || a.size - b.size);
}

const KEYS = ["p", "a", "pw", "aw", "both"];
/** After a raise: may the bettor raise once more? After the biggest bet all-in is left, after the others only a call (test/study/hands.test.mjs). */
export const raisedAgain = (job) => !!job.raised && job.flops.some((r) => Object.values(r.by).some((o) => o.a > 0));
function over(rows, kinds) {
  const l = rows.flatMap((r) => kinds.filter((k) => r.by[k]).map((k) => ({ r, w: r.w * r.by[k].w, o: r.by[k] })));
  const all = sum(l.map((y) => y.w));
  return all ? { share: all / sum(rows.map((r) => r.w)), ...Object.fromEntries(KEYS.map((k) => [k, sum(l.map((y) => y.w * y.o[k])) / all])), n: new Set(l.map((y) => y.r)).size } : null;
}
/** [{id, name, share, p, a, pw, aw, both, n}], strongest first. `least`: so many flops have to have such hands. */
export const table = (rows, least = rows.length >= FEW.all ? FEW.all : FEW.kind) => KINDS.map(([id, name]) => ({ id, name, n: 0, ...over(rows, [id]) })).filter((k) => k.n).map((k) => (k.n >= least ? k : { id: k.id, name: k.name, n: 0, few: k.n }));

/** What the marks say about a kind of hand: "pw" the passive play is often a mistake, "aw" every other one is, "both" mostly both are right, "" none of these. */
export const verdict = (k) => (k.pw >= 0.3 && k.pw > 2 * k.aw ? "pw" : k.aw >= 0.3 && k.aw > 2 * k.pw ? "aw" : k.both >= 0.5 ? "both" : "");

const STRONG = ["big", "set", "two"];
const DRAWS = ["flush", "straight", "gut"];
const EMPTY = ["high", "air"];
/** Hands that bet to be paid by worse ones. The others bet as bluffs, or for both reasons. */
const PAID = [...STRONG, "over", "top"];
/** Are these kinds folded on some flops and kept on others, clearly and on more than one each? An average between the two is not enough. */
const torn = (rows, id) => [(p) => p >= 0.6, (p) => p <= 0.4].every((side) => rows.filter((r) => r.by[id] && side(r.by[id].p)).length >= 2);
/** Is a over b on nearly every flop that has both, and by so much on average? */
function ahead(rows, a, b, key, gap) {
  const [x, y] = [over(rows, a), over(rows, b)];
  if (!x || !y || x[key] - y[key] < gap) return false;
  const both = rows.map((r) => [over([r], a), over([r], b)]).filter(([p, q]) => p && q);
  return both.length >= FEW.all && both.filter(([p, q]) => p[key] > q[key]).length >= 0.75 * both.length;
}

/**
 * What is clearly so: [{kind, ids}].
 * The raiser:  value   strong made hands that bet at least four times in five; `marked`: with these a check is often a mistake too      free   mostly both are right     middle  middling pairs bet less than better AND than worse hands
 *              draws   hands with a draw bet more than hands without a pair or a draw
 * The answer:  keep    folding is often a mistake                   drop   going on is often one     edge    folded sometimes: here the flop decides
 *              ends    strong hands and draws raise more often than the pairs in between           turn    kept against the smallest bet and mostly folded against this one
 */
export function lessons(job, rows, jobs = []) {
  const t = table(rows).filter((k) => k.n);
  if (rows.length < FEW.all || !t.length) return [];
  const ids = (f) => t.filter(f).map((k) => k.id);
  const out = [];
  const add = (kind, l, more = {}) => l.length && out.push({ kind, ids: l, ...more });
  if (job.key === "bet") {
    const value = ids((k) => PAID.includes(k.id) && k.a >= 0.8);
    add("value", value, { marked: value.filter((id) => verdict(t.find((k) => k.id === id)) === "pw") });
    if (ahead(rows, ["over", "top"], ["mid", "low"], "a", 0.1) && ahead(rows, ["air", ...DRAWS], ["mid", "low"], "a", 0.1)) add("middle", ["mid", "low"]);
    if (ahead(rows, DRAWS, EMPTY, "a", 0.08)) add("draws", DRAWS);
    const free = ids((k) => verdict(k) === "both" && !value.includes(k.id));
    // "From .. down to .." only where no kind in between is left out.
    add("free", free, { whole: t.findIndex((k) => k.id === free.at(-1)) - t.findIndex((k) => k.id === free[0]) === free.length - 1 });
    return out;
  }
  add("keep", ids((k) => k.pw >= 0.5 && k.p < 0.05));
  add("drop", ids((k) => k.p >= 0.75));
  add("edge", ids((k) => k.p >= 0.2 && k.p < 0.75 && torn(rows, k.id)));
  if (ahead(rows, STRONG, ["topweak", "mid"], "a", 0.15) && ahead(rows, DRAWS, ["topweak", "mid"], "a", 0.15)) add("ends", [...STRONG, ...DRAWS]);
  const small = jobs.find((j) => j.key !== "bet" && j.raised === job.raised);
  if (small && small.key !== job.key) {
    const here = new Set(rows.map((r) => r.x.id));
    const twin = small.flops.filter((r) => here.has(r.x.id));
    const mine = new Set(twin.map((r) => r.x.id));
    const [was, now] = [table(twin), table(rows.filter((r) => mine.has(r.x.id)))];
    if (twin.length >= FEW.all) add("turn", now.filter((k) => k.n && was.some((o) => o.id === k.id && o.n && o.p < 0.5 && k.p >= 0.5 && k.p - o.p >= 0.2)).map((k) => k.id), { than: small.name });
  }
  return out;
}

const SAY = { big: "straights and better", set: "sets", two: "two pair and trips", over: "overpairs", top: "good top pairs", topweak: "weak top pairs", mid: "middle pairs", low: "low pairs", flush: "flush draws", straight: "open-ended draws", gut: "gutshots", high: "bare high cards", air: "hands with nothing" };
const PLUS = ["big", "set", "two", "over", "top", "topweak"];
/** "top pair or better, middle pairs and flush draws": the strong kinds under one name where all of them are in the list. */
const named = (ids) => {
  const n = PLUS.every((k) => ids.includes(k)) ? 6 : PLUS.slice(0, 3).every((k) => ids.includes(k)) ? 3 : 0;
  return [...(n ? [n === 6 ? "top pair or better" : "two pair or better"] : []), ...ids.filter((k) => !PLUS.slice(0, n).includes(k)).map((k) => SAY[k])];
};
export const listSay = (ids) => ((l) => (l.length < 3 ? l.join(" and ") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`))(named(ids));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** [{head, text}]: the lessons in words. `who` acts, `foe` is the other player. `shut`: a pot without grades. */
export function sentences(l, { who, foe, raised, shut }) {
  const w = (x) => listSay(x.ids);
  const of = {
    value: (x) => ["Do not check your strong hands by habit", `${cap(w(x))} bet most of the time.${x.marked.length ? ` Checking ${listSay(x.marked)} is often marked as a mistake.` : ""} ${foe} can still pay with worse hands now, and a check gives a street away.`],
    middle: () => ["Middling pairs often check", `Taken together, middle and low pairs bet less than overpairs and good top pairs, and less than draws and hands with nothing. A bet makes worse hands fold and better ones stay, so ${who} often just wants to see the next card cheaply.`],
    draws: () => ["Prefer a draw when you bluff", `Without a pair, hands with a draw bet more than hands without one. When ${foe} calls they can still get there.`],
    free: (x) => ["Do not worry about the rest", `${x.ids.length > 4 && x.whole ? `With most other hands, from ${listSay(x.ids.slice(0, 1))} down to ${listSay(x.ids.slice(-1))},` : `With ${w(x)}`} a bet and a check are mostly both right. Pick one, and save your thinking for the turn.`],
    keep: (x) => ["Hardly ever fold these", `${cap(w(x))} hardly ever fold here.${shut ? "" : " For most of these hands a fold is marked as a mistake."}`],
    drop: (x) => ["Let these go", `${cap(w(x))} mostly fold. That is not weak: there is too little to win with them at this price.`],
    edge: (x) => ["Here you have to think", `${cap(w(x))} are folded on some flops and kept on others. Open two flops from the list below and compare what changes.`],
    ends: () => [raised ? "Raise again with the top and with draws" : "Raise with the top and with draws", `Very strong hands and draws raise more often than the pairs in between. A raise with such a pair mostly folds out what it beats.`],
    turn: (x) => ["What the bigger bet changes", `${cap(w(x))} mostly stay ${raised ? `when a bet of ${x.than} is raised` : `against ${x.than}`} and mostly fold against ${raised ? "a raise of this bet. The price is the same both times, so that is not the reason: after a bigger bet both players hold other hands." : "this size. The price is worse, so a hand has to win more often to go on."}`],
  };
  return l.map((x) => { const [head, text] = of[x.kind](x); return { kind: x.kind, ids: x.ids, head, text }; });
}

/** For one kind of hand, the kinds of flop where it differs most from the rest, or null: {key, name, more, gap, n}. The same strict line as in facing.js, by flop and not by hand. */
export function where(rows, id, key) {
  const l = rows.filter((r) => r.by[id]);
  const spread = (m) => {
    const all = sum(m.map((r) => r.w));
    const avg = sum(m.map((r) => r.w * r.by[id][key])) / all;
    return { avg, err: (sum(m.map((r) => r.w * (r.by[id][key] - avg) ** 2)) / all) * sum(m.map((r) => (r.w / all) ** 2)) * (m.length / Math.max(1, m.length - 1)) };
  };
  return FACETS.flatMap(([, f]) => f).flatMap(([k, name, fits]) => {
    const [a, b] = [l.filter((r) => fits(r.cards)), l.filter((r) => !fits(r.cards))];
    if (a.length < FEW.all || b.length < FEW.all) return [];
    const [x, y] = [spread(a), spread(b)];
    const gap = Math.abs(x.avg - y.avg);
    return gap >= 0.15 && gap / Math.sqrt(x.err + y.err || 1e-12) >= 5 ? [{ key: k, name, more: x.avg > y.avg, gap, n: a.length }] : [];
  }).sort((a, b) => b.gap - a.gap)[0] || null;
}

/* ---------- "Practise this": the spots of a report, dealt in Practice (customDrill() in drills.js) ---------- */

/** So much of a kind of hand on a flop has to have a wrong answer, or the flop has nothing to ask. */
const ASKS = 0.25;
/** A drill needs so many different flops for its own hands, or the same ones come round within a sitting, and so many for those that are mixed in. */
const [OWN, LEAST] = [12, FEW.all];
/** How often the usual answer may be the right one before other hands are mixed in, and how many at least and at most. */
const USUAL = 0.6;
const MIXED = [0.25, 0.45];
const flopsOf = (cells) => new Set(cells.map((c) => c.x.id)).size;
const at = (id) => KINDS.findIndex(([k]) => k === id);
const cellsOf = (rows) => rows.flatMap((r) => Object.entries(r.by).map(([kind, o]) => ({ x: r.x, steps: r.steps, w: r.w, kind, o })));

/**
 * {own, on, off, share, n} or {few} or {oneway}. `own`: the places [{x, steps, w, kind, o}] with the hands asked for. `on` and `off`: other places, where giving up or where going on is often a mistake,
 * from the nearest kinds of hand, on the flops of the filter as long as there are enough. `share`: how many of those are dealt. Without them a drill would only teach the usual answer, so it takes some for the other one.
 */
export function handParts(job, { kind, tex = [] }) {
  const all = cellsOf(job.flops);
  const here = (c) => fitsFacets(parse(c.x.board), tex);
  const own = all.filter((c) => c.kind === kind && here(c) && c.o.pw + c.o.aw >= ASKS);
  const n = flopsOf(own);
  if (n < OWN) return { few: n };
  // As they are dealt: first a flop, then a hand on it.
  const [keep, drop] = ["pw", "aw"].map((k) => sum(own.map((c) => c.w * c.o[k])));
  const far = (c) => Math.abs(at(c.kind) - at(kind)) + (here(c) ? 0 : 1.5);
  const [on, off] = ["pw", "aw"].map((k) => {
    const those = all.filter((c) => c.o[k] >= ASKS && !(c.kind === kind && here(c)));
    let out = [];
    for (const d of [...new Set(those.map(far))].sort((a, b) => a - b)) {
      if (flopsOf(out) >= LEAST && new Set(out.map((c) => c.kind)).size > 1) break;
      out = [...out, ...those.filter((c) => far(c) === d)];
    }
    return flopsOf(out) >= LEAST ? out : [];
  });
  if (!(keep >= drop ? off : on).length) return { oneway: true };
  return { own, on, off, n, share: Math.min(MIXED[1], Math.max(MIXED[0], 1 - (USUAL * (keep + drop)) / Math.max(keep, drop))) };
}
/**
 * The same for the big blind's answer when the raise came from different seats. `rows`: sharedBy() in openers.js. `own`: the flops, sizes and kinds of hand where one seat makes a
 * fold or a call a mistake much more often than another; every seat that bets this size is in, so the same hand comes against each of them. `on` and `off`: hands with one clear answer.
 */
export function seatParts(rows, data, { tex = [] } = {}) {
  const flops = rows.filter((r) => fitsFacets(r.cards, tex)).flatMap((r) => r.seats.map((s) => s.x));
  const seats = [...new Set(flops.map((x) => x.match))];
  const by = new Map();
  for (const m of seats) for (const job of jobsOf(flops.filter((x) => x.match === m), data, 1)) {
    if (job.key === "bet" || job.raised) continue;
    for (const c of cellsOf(job.flops)) {
      const k = [canon(c.x.board), job.key, c.kind].join();
      by.set(k, [...(by.get(k) || []), c]);
    }
  }
  const groups = [...by.values()].filter((l) => l.length > 1);
  const apart = (l, k) => Math.max(...l.map((c) => c.o[k])) - Math.min(...l.map((c) => c.o[k]));
  const own = groups.filter((l) => Math.max(apart(l, "pw"), apart(l, "aw")) >= ASKS).flat();
  const n = new Set(own.map((c) => canon(c.x.board))).size;
  const [on, off] = ["pw", "aw"].map((k) => groups.flat().filter((c) => c.o[k] >= ASKS));
  return n < OWN || flopsOf(on) < LEAST || flopsOf(off) < LEAST ? { few: n } : { own, on, off, n };
}

const SEAT = (match) => match.split("-")[0].toUpperCase();
const flopsSay = (tex) => (tex.length ? `, on flops that are ${FACETS.flatMap(([, l]) => l).filter(([k]) => tex.includes(k)).map(([, name]) => name.toLowerCase()).join(", ")}` : "");
const MIX_SAY = "Other hands are mixed in, often with another answer.";
const NO_DRILL = `No drill for this. ${SHUT_SAY}`;
/** {spec, n} for the button, or {say}: why there is none. */
export function handDrill(job, { match, kind, tex = [] }) {
  if (shutPot(match)) return { say: NO_DRILL };
  if (job.key === "bet") return { say: "There is no hand-by-hand drill for this one. A bet is hardly ever marked as a mistake here, so it would only teach you to bet. Practise the whole range instead: there it counts how often you bet." };
  const p = handParts(job, { kind, tex });
  if (p.oneway) return { say: "There is no drill for this: hardly any hand here has a different answer, so it would only teach you one reply." };
  if (!p.own) return { say: `Too few flops to practise: ${p.few === 1 ? "only one asks" : p.few ? `only ${p.few} ask` : "none asks"} a real question with such hands, and the same hands would come back. ${tex.length ? "Take a filter away." : "Choose another kind of hand."}` };
  const [hero, foe] = job.raised ? [SEAT(match), "BB"] : ["BB", SEAT(match)];
  const size = job.name === "All-in" ? "all-in" : job.name;
  const what = SAY[kind].replace(/^./, (c) => c.toUpperCase());
  const keys = [...tex].sort();
  return { n: p.n, spec: { name: `${what}, ${job.raised ? `${size} raised` : `facing ${size}`}, ${hero} vs ${foe}`, blurb: `${job.raised ? `You bet ${size} and BB raises` : `${foe} bets ${size}`}${flopsSay(keys)}. ${MIX_SAY}`,
    street: "flop", pot: ["raised"], hero: [hero], villain: [foe], facing: job.raised ? "raise" : "bet", study: { match, job: job.key, kind, ...(keys.length && { tex: keys }) } } };
}
export function seatDrill(rows, data, { tex = [] } = {}) {
  if (rows[0]?.seats.some((s) => shutPot(s.x.match))) return { say: NO_DRILL };
  const p = seatParts(rows, data, { tex });
  if (!p.own) return { say: `Too few flops to practise: ${p.few ? `on only ${p.few} of them the seat matters for the big blind` : "on none of them the seat matters for the big blind"}.${tex.length ? " Take a filter away." : ""}` };
  const pots = rows[0].seats.map((s) => s.x.match);
  const keys = [...tex].sort();
  return { n: p.n, spec: { name: `Who raised? BB vs ${pots.map(SEAT).join(", ")}`, blurb: `The same flops, but the raise comes from different seats${flopsSay(keys)}. Sometimes that changes how your hand plays, sometimes not.`,
    street: "flop", pot: ["raised"], hero: ["BB"], villain: pots.map(SEAT), facing: "bet", study: { seats: pots, ...(keys.length && { tex: keys }) } } };
}

/**
 * The few flops and kinds of hand where the raiser's bet (`off`) or check (`on`) is graded wrong at all: {on: cells, off: cells}. Left to chance they come up so seldom that who always bets is
 * hardly ever corrected (test/practice/habits.mjs), so Practice looks for some of them.
 */
export async function sharpBets(flops) {
  const figures = await load();
  const cells = POTS.flatMap((m) => cellsOf(jobsOf(flops.filter((x) => x.match === m), figures).find((j) => j.key === "bet")?.flops || []));
  return { on: cells.filter((c) => c.o.pw >= ASKS), off: cells.filter((c) => c.o.aw > 0) };
}

const one = (l, w, random) => { let t = random() * sum(l.map(w)); return l.find((x) => (t -= w(x)) < 0) || l.at(-1); };
/**
 * What to deal for `study` of such a description, or an error in words. next() is {cells, kind, other}: `cells` are flops with the way to the decision there; `other`: "on" or "off" when only
 * hands count for which giving up, or going on, is graded wrong. saw(side) tells which of the two the hand dealt was, "" for neither: the hands mixed in make up for the side that is rare so far,
 * or a player who always gives the same answer would do well. `flops`: the stored ones that may be dealt.
 */
export async function dealFrom(study, flops, random = Math.random) {
  if ((study.seats || [study.match]).some(shutPot)) throw new Error(NO_DRILL);
  const figures = await load();
  const none = () => { throw new Error("There are too few different flops for this drill now."); };
  /** One kind of hand out of these, the common ones more often, and all its places. */
  const some = (cells, more = () => 1) => {
    const kinds = [...new Set(cells.map((c) => c.kind))].map((k) => ({ k, l: cells.filter((c) => c.kind === k) }));
    const pick = one(kinds, ({ l }) => Math.sqrt(sum(l.map((c) => c.w * c.o.w))) * more(l[0]), random);
    return { kind: pick.k, cells: pick.l };
  };
  let lean = 0; // more hands to go on with so far, or more to give up
  const saw = (side) => void (lean += { on: 1, off: -1 }[side] || 0);
  const rare = (p) => { const l = lean > 0 || (!lean && random() < 0.5) ? "off" : "on"; return p[l].length ? l : l === "on" ? "off" : "on"; };
  if (study.seats) {
    const p = seatParts(sharedBy(flops, figures, study.seats), figures, study);
    if (!p.own) none();
    return { saw, next: () => {
      const other = random() < 0.5 ? "" : rare(p);
      const l = other ? p[other] : p.own;
      // The seat first, each as often, so that it is never the rare one.
      const seat = one([...new Set(l.map((c) => c.x.match))], () => 1, random);
      return { ...some(l.filter((c) => c.x.match === seat)), ...(other && { other }) };
    } };
  }
  const job = jobsOf(flops.filter((x) => x.match === study.match), figures).find((j) => j.key === study.job);
  const p = job && job.key !== "bet" ? handParts(job, study) : {};
  if (!p.own) none();
  return { saw, next: () => {
    if (random() >= p.share) return { kind: study.kind, cells: p.own };
    const other = rare(p);
    return { ...some(p[other], (c) => 1 / Math.max(1, Math.abs(at(c.kind) - at(study.kind)))), other };
  } };
}
