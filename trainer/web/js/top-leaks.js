// The biggest leaks on Progress and Home: which habits are named, the player's own hands that show them, and the drill on just that.
// What is proven is decided in patterns.js, crowd.js and lean.js, what it costs in table-cost.js. Nothing is found or judged here.
import { h, sum } from "./util.js";
import { prettyAll } from "./cards.js";
import { cardRow } from "./table.js";
import { STREETS, kindOf, mainOf } from "./model.js";
import { examples, plainly } from "./finding-words.js";
import { freeOnes, leanSay } from "./lean.js";
import { suggestDrills } from "./leaks.js";
import { SURE, onlySure } from "./trust.js";

export const MOST = 3;

/* ---------- what is named ---------- */

const DID = { fold: ["folded", "folds"], check: ["checked", "checks"], call: ["called", "calls"], raise: ["raised", "raises"], bet: ["bet", "bets"] };
const verb = (x) => ({ f: "fold", x: "check", c: "call", b: "bet" })[x.t] || "raise";
/** A flattened answer in words: {did: "folded", right: "calls", often: "" | "mostly " | "most often ", size: "bigger" | "smaller" | null (the same play in another size), fine: it was right}. */
export function playSays(m) {
  const best = mainOf({ acts: m.x, freq: m.f }); // two sizes of a bet are one kind of play
  const [did, right] = [DID[verb(m.x[m.a])][0], DID[verb(m.x[best])][1]];
  const size = did === DID[verb(m.x[best])][0] && m.x[best].to && m.x[m.a].to && m.x[best].to !== m.x[m.a].to ? (m.x[best].to > m.x[m.a].to ? "bigger" : "smaller") : null;
  const share = size ? m.f[best] : sum(m.f.filter((_, i) => kindOf(m.x[i]) === kindOf(m.x[best])));
  return { did, right, often: share >= 85 ? "" : share > 50 ? "mostly " : "most often ", size, fine: m.g === "best" || m.g === "good" };
}

/** Hands of the bot table after the flop are kept without what it takes to open them again. */
const opens = (m) => m.c?.length === 2 && !/^play/.test(m.k);
/** Two different hands out of a list, the best first, from two spots where there are such. `sure(m)`: those from the most reliable spots come before the others. */
export function twoOf(list, sure = () => true) {
  const l = [...list.filter(sure), ...list.filter((m) => !sure(m))].filter(opens);
  const others = l.filter((m) => String(m.c) !== String(l[0].c));
  return [l[0], others.find((m) => m.k !== l[0].k) || others[0]].filter(Boolean);
}
/** Where a lean shows most: the player did it and the solver mostly does not. */
function leanHands(l, every) {
  const bet = l.act === "bet";
  const share = (m) => sum(m.f.filter((_, i) => (kindOf(m.x[i]) === "raise") === bet));
  return freeOnes(every).filter((m) => (!l.street || m.s === l.street) && (m.kind === "raise") === bet && share(m) < 50).slice(-30).sort((a, b) => share(a) - share(b));
}
/** Does a leak already say what the lean says? */
const says = (leak, lean) => leak.focus?.act === (lean.act === "bet" ? "raise" : "check") && leak.focus.place === "first";

/**
 * Up to three: [{id, title, what, why, fix, figure, detail, hands: [answer], leak, lean}], dearest first. a: analyse(); all: flatten(sessions); every: flatten(sessions, {all: true}).
 * Proven ones only. A lean has no price of its own, since single hands of it are hardly ever marked, so it comes last.
 */
export function topLeaks(a, all, every = all, sure) {
  const out = a.leaks.slice(0, MOST).map((l) => {
    const p = plainly(l.id, examples(l.id, all, 900));
    return { id: l.id, title: l.title, what: p?.what || l.detail, why: p?.why || "", fix: l.fix, figure: p ? l.figure : null, detail: l.detail, hands: twoOf(examples(l.id, all), sure), leak: l, ...(l.idle && { idle: true }) };
  });
  if (a.lean && out.length < MOST && !a.leaks.some((l) => says(l, a.lean))) {
    const s = leanSay(a.lean);
    out.push({ id: "lean", title: s.head, what: a.lean.wrong <= 0.15 * a.lean.n ? "Your score does not show this, because one hand played either way costs little." : "The solver plays many of the same hands the other way.", why: s.reason, fix: s.fix, figure: s.count, detail: null, hands: twoOf(leanHands(a.lean, every), sure), lean: a.lean });
  }
  return out;
}

/** The drills of the app that train a leak and nothing wider, best first. The mix trains everything. */
export const drillsOf = (x) => [...new Set(x.lean ? [x.lean.drill] : [x.leak.drill, ...(x.leak.drills || [])])].filter((d) => d && d !== "mixed" && d !== "other" && d !== "play");
/** A drill description from suggestDrills() kept to the habit: any seat after the flop, and only the kind of pot the leak is about. Null when that leaves a whole street. */
export function onlyThis(spec, x) {
  if (!spec) return null;
  if (spec.street === "preflop") return spec.spots ? spec : null;
  const { hero, ...rest } = spec;
  const pot = x.leak?.focus.pot;
  const kind = ["raised", "3bet", "4bet", "limped"].includes(pot);
  return kind || rest.facing ? { ...rest, ...(kind && { pot: [pot] }) } : null;
}
/** Is the kind of hand part of the habit? Then a drill made for it comes first. A river has no draws left. */
export const byHands = (x) => !!x.leak?.focus.hands && x.leak.focus.pot !== "multi" && x.leak.focus.street < 3;

/** Where a drill on one leak and nothing wider starts, as options for the practice screen, or null when there is none that practice may deal now (trust.js). m: drills.js. */
export async function leakDrill(x, m) {
  if (!m) return null;
  const fits = (id) => {
    try {
      const d = m.drill(id);
      return !!d && d.available !== false && (!onlySure() || SURE.has(id));
    } catch {
      return false;
    }
  };
  const made = async () => {
    const spec = x.leak && x.leak.focus.pot !== "multi" && onlyThis(suggestDrills({ leaks: [x.leak], byStreet: [], byPosition: [] })[0], x);
    const v = spec && (await Promise.resolve(m.validateSpec(spec)).catch(() => null));
    return v?.ok && !(onlySure() && m.sureOf(v.spec) === "none") ? { spec: v.spec } : null;
  };
  const id = drillsOf(x).find(fits);
  return (byHands(x) && (await made())) || (id ? { drill: id } : made());
}

/** The one a page leads with: none that practice has no drill for. */
export const leadOf = (list) => list.find((x) => !x.idle) || null;
/** What stands above the one that is shown. `first`: it is the first of n. `x`: itself, and `list` all of them: without a drill it is no first thing to work on, and where such a one is left out, the other is not called the biggest. Only proven ones get here. */
export const headOf = (n, first = true, x = null, list = []) => (x?.idle ? "Proven, but with no drill for now" : first && list.some((y) => y.idle) ? "A proven leak you can train now" : n < 2 ? "Your one proven leak" : first ? "Your biggest proven leak" : "Another proven leak");

/* ---------- how it looks ---------- */

/** What was done and what was right, in two short pieces. */
export function handSays(m) {
  const s = playSays(m);
  return s.size ? [`You ${s.did} ${s.size === "bigger" ? "small" : "big"}`, `Solver ${s.often}goes ${s.size}`] : [`You ${s.did}`, `Solver ${s.often}${s.right}`];
}
/** One of the player's own hands with its board. A tap opens it as it was answered. */
export function handView(m, open) {
  const [you, solver] = handSays(m);
  return h("button.tl-hand", { type: "button", onclick: () => open(m), "aria-label": `Open your hand ${prettyAll(m.c)}${m.b?.length ? ` on ${prettyAll(m.b)}` : ""}. ${you}. ${solver}.` },
    h("span.tl-cards", cardRow(m.c, { small: true }), m.b?.length > 0 && cardRow(m.b, { small: true })), h("span", h("b", `${you}. ${solver}.`), h("small", m.s ? `${STREETS[m.s]}${m.p ? `, ${m.p}` : ""}` : m.n || STREETS[0])));
}
