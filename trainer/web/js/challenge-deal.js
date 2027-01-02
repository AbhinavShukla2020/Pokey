// The hands of a challenge: ten new ones out of Practice's own drills, and those of a friend opened again. challenge.js has the rules.
import { LENGTH, isFair, markOf, pack, unpack } from "./challenge.js";
import { canHard } from "./mix.js";
import { drill, flopsIn, isSure, replay } from "./drills.js";
import { flopOf, inLibrary, openBook } from "./flop-pool.js";
import { give, readStreet } from "./late-ready.js";
import { noLonger } from "./guessed-answers.js";
import { attempt } from "./model.js";
import { preflop } from "./engine.js";
import { lookOf } from "./habits.js";
import { SURE, drillPart, drillShut, lateCharts } from "./trust.js";
import { ownTree } from "./late-tree.js";
import { json } from "./files.js";
import { NEWER, openerOf } from "./menu.js";

const pick = (l) => l[Math.floor(Math.random() * l.length)];
/** A street of the ten: the drills of it that may be dealt; while none of a turn may (LATE_PARTS in trust.js) a flop takes its place, and a hand before the flop that of a river: the graded flops are nearly all button against big blind. */
const STREET = { pre: ["open", "bb-defend"], flop: ["cbet-ip", "vs-cbet", "vs-raise"], big: ["3bet-pots", "4bet-pots"], turn: ["turn-barrel", "turn-defence", "turn-probe"], river: ["river-call", "river-bet"] };
const open = (street) => STREET[street].some((id) => !drillShut(id));
const dealt = (l) => l.map((street) => (open(street) ? street : street === "turn" ? "flop" : "pre"));
/** Can turns or rivers be had at all? */
export const hasLate = () => open("turn") || open("river");
/** The streets of the ten, in order. A turn or river is solved while the hand before it is played, so two of them seldom follow each other. */
export const MAKE = {
  all: hasLate() ? dealt(["pre", "flop", "turn", "pre", "river", "flop", "turn", "pre", "river", "flop"]) : ["pre", "flop", "pre", "flop", "pre", "flop", "big", "pre", "flop", "pre"], pre: Array(LENGTH).fill("pre"), flop: Array(LENGTH).fill("flop"),
  late: dealt(Array.from({ length: LENGTH }, (_, i) => (i % 2 ? "river" : "turn"))), hard: dealt(["pre", "flop", "flop", "turn", "flop", "pre", "flop", "river", "flop", "flop"]),
};

/** Whose charts the turns and rivers of a drill are solved from in this pot, where only those have grades (LATE_OPENERS in trust.js). Both players find the same street by it, so the code of a hand need not say it. */
export const chartsOf = (id, key) => (lateCharts(drillPart(id), openerOf(key)) ? "tsolver" : undefined);
/** May a decision be one of the ten? Only what Practice may grade for sure (trust.js), whatever the player has turned on; no hand of an estimate, a rare line or more than two players after the flop. */
export function fits(d) {
  if (!d || d.kind === "question" || d.proxy || d.rough || !SURE.has(d.drill) || (d.entry?.lateCharts && d.entry.lateCharts !== chartsOf(d.drill, d.key)) || (d.street && !(d.entry && inLibrary(d.entry)))) return false;
  const a = attempt(d, 0, { sm: 1 });
  return isSure(a) && !noLonger(a) && !a.hint && isFair(d);
}
/** First in: every seat before has folded. */
const isFirst = (k) => /^pf\|[f ]*(\||$)/.test(k);
export const handOf = (d) => ({ k: d.key, d: d.drill, p: d.seats[d.hero.seat].name, c: d.hero.cards, m: markOf(d), r: (isFirst(d.key) && Math.round(10 * (d.acts.find((a) => a.t === "r" && !a.allin)?.to || 0)) / 10) || 0 });

/** Outside "Hard" no more hard hands than this, if it can be had: the plain ones decide who won, so there have to be enough of them. */
const HARDS = 4;
/** What has been dealt so far: hands and flops that must not come again, how many hard ones there are, and drills with no other hard hand. */
export const dealing = () => ({ avoid: new Set(), flops: [], hards: 0, spent: new Set() });
/** One new hand of a street, or null; `so` (dealing()) is brought up to date. `last(d)`: a word of the caller's own. */
export async function dealOne(what, street, so, { signal, last } = {}) {
  // A street that has nothing just now is replaced by one that needs no solving.
  for (let go = 0; go < 40; go++) {
    const ids = STREET[go < 12 ? street : go % 2 ? "flop" : "pre"].filter((id) => !drillShut(id) && !so.spent.has(id) && (what !== "hard" || canHard(drill(id))));
    if (!ids.length) continue;
    const id = pick(ids);
    const d = await drill(id).make({ avoid: so.avoid, flops: so.flops, signal, level: 2, wide: false, stored: true, ...(what === "hard" && { hard: true }) }).catch((e) => {
      if (signal?.aborted || e.newer) throw e;
      if (e.spent) so.spent.add(id);
      return null;
    });
    if (signal?.aborted) throw new Error("cancelled");
    if (!d || so.avoid.has(d.sig) || !fits(d) || (what !== "hard" && so.hards >= HARDS && go < 6 && lookOf(d).hard) || (last && !(await last(d)))) continue;
    so.avoid.add(d.sig);
    if (d.flop) so.flops.push(d.flop);
    so.hards += lookOf(d).hard;
    return d;
  }
  return null;
}
/** Ten new hands: [{hand, d}]. on(n) hears how many are done. */
export async function dealTen(what, { signal, on } = {}) {
  await preflop([]);
  await flopsIn;
  const out = [];
  const so = dealing();
  for (const street of MAKE[what]) {
    on?.(out.length);
    const d = await dealOne(what, street, so, { signal });
    if (!d) throw new Error("Not enough hands could be dealt. Check your connection and try again.");
    out.push({ hand: handOf(d), d });
  }
  on?.(LENGTH);
  return out;
}

/** A hand of a list is a name without its street, and what may be graded goes by the street. Whether a stored turn or river has its verdict is seen once it is open (fits). */
const sureHand = (x) => isSure({ ...x, ...((sa) => sa && { av: 1, sa })(chartsOf(x.d, x.k)), s: x.k.startsWith("pf") ? 0 : 1 + (x.k.split("|")[1]?.match(/[2-9TJQKA][shdc]/g) || []).length });
/** What replay() says when the hand itself is no longer to be had, unlike a connection that broke. */
const LOST = /no longer matches|other bet sizes|any more|cannot judge/;
/** A hand of a challenge as a decision, or null where this version would not ask or grade it the same way. Fails where it could not be loaded. `streets`: the turn and river it needs, if they were solved ahead (late-ready.js). */
export async function openHand(x, { signal, streets } = {}) {
  await preflop([]);
  await flopsIn;
  if (!sureHand(x)) return null;
  const [id] = x.k.split("|");
  let d;
  try {
    const entry = id !== "pf" && (await flopOf(id));
    if (entry && !inLibrary(entry)) return null; // not among the stored ones here: it would have to be solved anew, and might come out otherwise
    const sa = chartsOf(x.d, x.k);
    if (entry && streets) give(ownTree(await openBook(entry), sa), streets, [0, 1, 2, 3]);
    d = await replay({ ...x, s: id === "pf" ? 0 : 1, ...(sa && { sa }), ...(x.r > 0 && { acts: ["f", "r" + x.r] }) }, { signal });
  } catch (e) {
    if (!signal?.aborted && !e.newer && (e.offLine || LOST.test(e.message))) return null;
    throw e;
  }
  return fits(d) && d.seats[d.hero.seat].name === x.p && markOf(d) === x.m ? d : null;
}
/** Which of these hands are of a kind that has no grade (any more), by number: known before any is opened, so that nobody is told of ten and gets five. */
export async function goneOf(hands) {
  await preflop([]);
  await flopsIn;
  return hands.flatMap((x, q) => (sureHand(x) ? [] : [q]));
}
export const isHardHand = (d, what) => what === "hard" || lookOf(d).hard;

/* ---------- the daily challenge: ten hands written ahead (daily-ten.mjs) ---------- */

const get = (f) => json(new URL(`../${f}`, import.meta.url), "This list of hands").catch((e) => (e.status === 404 ? null : Promise.reject(e.away ? e : new Error("The hands could not be loaded. Check your connection and try again."))));
/** A file asked for once; again after it failed. */
const asked = new Map();
const once = (f) => {
  if (!asked.has(f)) {
    asked.set(f, get(f));
    asked.get(f).catch(() => asked.delete(f));
  }
  return asked.get(f);
};
/** The file of a day. The hosted copy has many days in one, and its page says which: [[first day, last day, file]] (pack.mjs). */
async function fileOf(d) {
  const kit = globalThis.window?.pokeyData;
  if (!kit) return (await once("data/day/index.json"))?.days.includes(d) ? once(`data/day/${d}.json`) : null;
  const at = kit.day?.find(([from, to]) => from <= d && d <= to);
  if (!at) return null;
  // The page names this file, so if it is gone a newer version has taken its place.
  const x = (await once(at[2]))?.[d];
  if (!x) throw Object.assign(new Error(NEWER), { newer: true });
  return codeOf(x);
}
/** In the hosted copy the ten hands are written out (pack.mjs), and their code is made here. */
export const codeOf = ({ what, hands, ...x }) => (hands ? { ...x, code: pack({ what, hands }) } : x);
const had = new Map();
/** The ten of a day: {day, code, hands, streets(q)}, or null where there is no list for it. `streets(q)`: what openHand() needs for a turn or river. */
export async function tenOf(d) {
  if (had.has(d)) return had.get(d);
  const x = await fileOf(d);
  if (!x) return null;
  const { code, hands } = unpack(x.code);
  const out = { day: d, code, hands, streets: (q) => x.streets[q]?.map(readStreet) };
  had.set(d, out);
  return out;
}
/** The ten a run was begun with, also where the list of its day is gone or was written again since: then without the streets solved ahead. */
export async function tenFor(doc) {
  const ten = await tenOf(doc.day);
  return ten?.code === doc.code ? ten : { day: doc.day, code: doc.code, hands: unpack(doc.code).hands, streets: () => undefined };
}
