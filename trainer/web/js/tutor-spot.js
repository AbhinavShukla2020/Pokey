// Finding what a marker talks about: the spot, a range, a hand, an example. Every number the tutor's pictures show
// comes from here, and here only from the solver, the charts, the stored trees or plain arithmetic.
// No page elements. Whatever cannot be found is thrown as an Error whose words fit on screen.
import { aimAt } from "./because.js";
import { bb, draw, sum } from "./util.js";
import { CLASS, COMBOS, classCombos, className, classOf, classSize, combo, name, parse, pretty, prettyAll, read, texture } from "./cards.js";
import { SEATS, STREETS, actLabel, actSay, attempt, isAggro, preKey, seatsOf } from "./model.js";
import { equity, preflop } from "./engine.js";
import { Tree, libraryIndex, openFlop } from "./tree.js";
import { classes, spread } from "./study-kit.js";
import { flatten, handKind } from "./leaks.js";
import * as store from "./store.js";
import { turnSay } from "./multiway-lib.js";
import { roughAt } from "./tutor-crowd.js";
import { NO_CHART, inPlace, nineSay } from "./nine.js";
import { chartSay } from "./tsolver.js";
import { askTable, handTest, holeCards, isNode, isPre, lineAct, opponent, pairs, readLine, readRange, rangeText, tableOf } from "./tutor-facts.js";

/** Words for the player. Anything else that goes wrong is a fault and is logged. */
export class Gone extends Error {}
/** The turn or river asked for is not stored: `spot` is the place it can be solved from. */
export class NotSolved extends Gone {
  constructor(spot, card) {
    super("That card has not been solved yet.");
    Object.assign(this, { spot, card });
  }
}
const no = (t) => { throw new Gone(t); };
/** Errors of the readers in tutor-facts.js are written for Claude; the player gets the short form. */
const readable = (f, t) => { try { return f(); } catch { return no(t); } };

const KIND = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : "raise");
export const top = (q) => q.indexOf(Math.max(...q));
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/* ---------- where ---------- */

/**
 * A spot:
 *   pre: true, pf, line, stack, players, stacks (by seat, only where they differ), names (by seat)
 *   post: true, view (NodeView, or null while a card is to come), board, pot, reach [oop, ip], names [oop, ip],
 *         tree() -> Promise<Tree>, steps, link {id, steps} | null, path [words], wait {view, i} | undefined
 */
const preSpot = (pf, line, table) => ({ pre: true, pf, line, ...table, names: SEATS[table.players], path: [] });
/**
 * A place in a pot with three or more players, in the shape the pictures read. `reach` and `names` go by seat, folded ones included;
 * `live` says who is still in, `node` is the place itself (multiway-lib.js), `id` the stored pot.
 */
const crowdSpot = (node, o) => ({
  post: true, crowd: true, path: [], ...o, node, live: node.live, names: node.from.names, board: node.board, pot: node.pot, reach: node.reach, wait: undefined,
  view: { acts: node.acts, hands: node.hands, reach: node.reach, player: node.p, board: node.board, pot: node.pot, mix: node.mix, toCall: node.toCall, bets: node.bets, stacks: node.stacks },
});
/** How rough a picture of such a spot is, or whose chart it shows where that is not ours; else "". */
export const crowdSay = (s) => (s?.crowd ? roughAt(s.node) : s?.pf?.nine ? nineSay(s.pf.nine) : chartSay(s?.pf));
/** The chart at a line, as Study shows it (nine.js). */
async function chartAt(line, table) {
  const pf = await inPlace(await preflop(line, askTable(table)), line, table);
  return pf.noChart ? no(NO_CHART) : pf;
}
const postSpot = (o) => ({ post: true, path: [], ...o, board: o.view.board, pot: o.view.pot, reach: o.view.reach });

const POTS = { limped: "limped pot", raised: "raised pot", "3bet": "3-bet pot", "3-bet": "3-bet pot", "4bet": "4-bet pot", "4-bet": "4-bet pot" };
/** A stored flop by id, cards, seats, pot or looks: "BTN vs BB, Kd8c5h", "3-bet paired". */
export async function findFlop(text) {
  const ix = await libraryIndex().catch(() => no("The solved flops could not be loaded."));
  const t = String(text).trim();
  const exact = ix.find((x) => x.id === t);
  if (exact) return exact;
  let list = ix;
  const same = (a, b) => [...a].sort().join() === [...b].sort().join();
  const seats = /\b(utg1?|lj|hj|mp|co|btn|bu|sb|bb)\s*(?:vs?\.?|against)\s*(utg1?|lj|hj|mp|co|btn|bu|sb|bb)\b/i.exec(t);
  if (seats) {
    const two = seats.slice(1).map((x) => x.toUpperCase().replace("BU", "BTN").replace(/^BTNTN$/, "BTN").replace("MP", "HJ"));
    list = list.filter((x) => same(x.seats.map((s) => seatsOf(x)[s]), two));
  }
  const cards = t.split(/[\s,;]+/).map((x) => (x.length >= 6 ? parse(x) : null)).find((x) => x?.length === 3) || parse((t.match(/(?:\b[2-9tjqka][cdhs]\b[\s,]*){3}/i) || [""])[0]) || [];
  if (cards.length) list = list.filter((x) => same(parse(x.board), cards));
  const pot = /\b(limped|raised|[34]-?bet)\b/i.exec(t);
  if (pot) list = list.filter((x) => x.pot_type === POTS[pot[1].toLowerCase()]);
  const looks = ["monotone", "two-tone", "rainbow", "paired", "connected", "ace-high", "king-high", "queen-high", "jack-high", "ten-high", "low"].filter((w) => t.toLowerCase().replace(/ /g, "-").includes(w));
  list = list.filter((x) => looks.every((w) => (w === "low" ? Math.max(...parse(x.board)) < 32 : texture(parse(x.board)).includes(w))));
  if (!list.length || (!seats && !cards.length && !pot && !looks.length)) no("That flop is not among the solved ones.");
  return list[0];
}

async function base(ctx, a) {
  const own = tableOf(ctx);
  const at = async (line, table) => preSpot(await chartAt(line, table).catch((e) => { if (e instanceof Gone) throw e; return no("That line does not exist before the flop."); }), line, table);
  /** The chat's own table, except for what the marker says itself. */
  const said = () => {
    const [n, s] = [+a.players, parseFloat(a.stack)];
    const players = n >= 2 && n <= 8 ? n : own.players;
    if (s >= 5 && s <= 300) return { players, stack: s };
    return players === own.players ? own : { players, stack: own.stacks ? 100 : own.stack };
  };
  const library = async (id, steps) => {
    const x = (await libraryIndex()).find((y) => y.id === id);
    if (!x) no("This flop is no longer stored.");
    const tree = await openFlop(id);
    if (steps.length && !tree.has(steps)) no("This spot has to be solved again before it can be shown.");
    return postSpot({ view: await tree.node(steps), tree: async () => tree, steps, names: x.seats.map((s) => seatsOf(x)[s]), link: { id, steps }, title: `${x.who}, ${x.pot_type}` });
  };
  if (a.line !== undefined) return at(readable(() => readLine(a.line === "none" ? "" : a.line), "That preflop line could not be read."), said());
  if (a.flop) return library((await findFlop(a.flop)).id, []);
  const d = ctx.decision;
  if (d?.multi) return crowdSpot(d.multi.node, { id: String(d.key || "").split("|")[1] || null, title: d.title });
  if (isPre(d?.view)) {
    if (!Array.isArray(d.line)) no("The line of this hand is not known.");
    return preSpot(d.view, d.line, own);
  }
  if (isNode(d?.view)) {
    const me = d.seats[d.hero.seat].name;
    const names = d.view.player ? [opponent(d).name, me] : [me, opponent(d).name];
    const [id, path] = String(d.key || "").split("|");
    const stored = d.flop === id || (await libraryIndex().catch(() => [])).some((x) => x.id === id);
    // Practice deals the library's flops in new suits, under a name of their own. Study opens those as well.
    const dealt = stored && d.flop !== id ? null : await import("./flop-pool.js").then((m) => m.asDealt(id)).catch(() => null);
    const link = stored || dealt ? { id, ...(dealt && { base: dealt.base }), ...(d.view.charts && { charts: d.view.charts }), steps: (path || "").split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s)) } : null;
    const tree = async () => d.tree || (dealt ? (await import("./flop-pool.js")).openBook(dealt) : link ? openFlop(id) : no("What follows here is not known to the solver."));
    return postSpot({ view: d.view, tree, steps: d.steps || link?.steps || [], names, link, title: d.title });
  }
  const p = ctx.place;
  if (p?.line) return at(p.line, own);
  if (p?.tree) return postSpot({ view: await p.tree.node(p.steps), tree: async () => p.tree, steps: p.steps, names: p.names, link: p.flop ? { id: p.flop, steps: p.steps, ...(p.tree.lateCharts && { charts: p.tree.lateCharts }) } : null, title: p.title });
  if (p?.flop) return library(p.flop, p.steps || []);
  return no(ctx.lost ? "The hand this was about is no longer stored." : "There is no hand here to draw.");
}

const words = (t) => String(t || "").split(/[,;>]+|\bthen\b/i).map((x) => x.trim()).filter(Boolean);
const cardIn = (t) => {
  const m = /^(?:(?:turn|river|the|card|a)\s+)*(10|[2-9tjqka])\s?([cdhs\u2663\u2666\u2665\u2660])$/i.exec(t);
  return m ? parse(m[1] + m[2])[0] : null;
};

/** "bet 33%", "call", "raise to 11", "BB checks" to one of the actions here. */
export function matchAct(text, acts, mix, pot) {
  const t = text.toLowerCase();
  const has = (f) => {
    const l = acts.map((a, i) => i).filter((i) => f(acts[i]));
    return l.length ? l : no(`"${text.slice(0, 30)}" is not an option there.`);
  };
  const most = (l) => l.reduce((x, y) => (mix[y] > mix[x] ? y : x));
  if (/fold/.test(t)) return most(has((a) => a.t === "f"));
  if (/check(?!-?rais)/.test(t)) return most(has((a) => a.t === "x"));
  if (/call|limp/.test(t)) return most(has((a) => a.t === "c"));
  if (/all-?\s?in|shove|jam/.test(t)) return most(has((a) => a.allin));
  if (!/bet|rais|open|^r?\d|donk|barrel/.test(t)) return no(`"${text.slice(0, 30)}" is not an option there.`);
  const l = has(isAggro);
  const m = /(\d+(?:\.\d+)?)\s*(%)?/.exec(t.replace(/\b[3-5]-?bet/, ""));
  const want = m ? (m[2] ? (+m[1] / 100) * pot : +m[1]) : /half/.test(t) ? pot / 2 : /pot/.test(t) ? pot : null;
  if (want === null) return most(l);
  const near = l.reduce((x, y) => (Math.abs(acts[y].to - want) < Math.abs(acts[x].to - want) ? y : x));
  return Math.abs(acts[near].to - want) <= Math.max(0.35 * want, 0.3) ? near : no(`"${text.slice(0, 30)}" is not a size the solver uses there.`);
}

function crowdTake(s, i) {
  const { node: v } = s;
  const path = [...s.path, actSay(v.name, v.acts[i])];
  const next = v.next(i);
  if (next?.node) return crowdSpot(v.from.node(v.k, next.node), { id: s.id, title: s.title, path });
  const end = v.from.ending(v.k, [...v.path, i]);
  if (!end) no(v.board.length > 4 || v.live.length - (v.acts[i].t === "f") < 2 ? "The hand is over after that." : "What follows there is not stored for this pot.");
  return { ...s, view: null, live: end.who, wait: { i, cards: next?.cards || [] }, path, reach: v.reachAfter(i), pot: end.pot };
}
async function take(s, i) {
  if (s.crowd) return crowdTake(s, i);
  const v = s.view;
  const kind = v.next(i);
  const path = [...s.path, actSay(s.names[v.player], v.acts[i])];
  if (kind === "fold" || kind === "show") no("The hand is over after that.");
  if (kind === "card") return { ...s, view: null, wait: { view: v, i }, path, reach: v.reachAfter(i), pot: v.after(i).pot };
  const tree = await s.tree();
  const steps = [...s.steps, i];
  if (!tree.has(steps)) no("That line is too rare for the solver to have kept it.");
  return postSpot({ ...s, view: await tree.node(steps), steps, link: s.link && { ...s.link, steps: [...s.link.steps, i] }, path });
}
/** Close the street the quiet way: call what has been bet, otherwise check. */
export async function toCard(s) {
  for (let n = 0; s.view && n < (s.crowd ? 12 : 4); n++) {
    const i = s.view.acts.findIndex((a) => a.t === (s.view.toCall > 0 ? "c" : "x"));
    if (i < 0) no("No card can come here.");
    s = await take(s, i);
  }
  return s;
}
export async function dealCard(s, card) {
  s = await toCard(s);
  if (s.board.includes(card)) no(`${pretty(card)} is already on the board.`);
  if (s.board.length > 4) no("There is no card to come.");
  if (s.crowd) {
    const { from } = s.node;
    const k = s.wait.cards.find((x) => from.streets[x].cards.at(-1) === card);
    if (k === undefined) no(s.id ? "That card is not stored for this pot. Study can solve it." : "That card is not stored for this pot.");
    if (from.node(k).veiled) no(turnSay(from.node(k)));
    return crowdSpot(from.node(k), { id: s.id, title: s.title, path: [...s.path, `${STREETS[s.board.length - 1]} ${pretty(card)}`] });
  }
  const tree = await s.tree();
  const steps = [...s.steps, s.wait.i, name(card)];
  const next = { ...s, wait: undefined, steps, link: s.link && { ...s.link, steps: [...s.link.steps, s.wait.i, name(card)] }, path: [...s.path, `${STREETS[s.board.length - 1]} ${pretty(card)}`] };
  if (!tree.has(steps)) throw Object.assign(new NotSolved({ ...next, view: null, board: [...s.board, card] }, card), { from: s });
  return postSpot({ ...next, view: await tree.node(steps) });
}

/** The spot named by a marker's arguments, starting from the chat's own. */
export async function findSpot(ctx, a = {}) {
  let s = await base(ctx, a);
  const l = words(a.then);
  if (l.length > 16) no("That line is too long.");
  if (s.pre) {
    for (const t of l) {
      if (s.pf.over || !s.pf.acts) no("Betting before the flop is over there.");
      const i = matchAct(t, s.pf.acts, mixOf(s) || s.pf.acts.map(() => 0), s.pf.pot);
      const line = [...s.line, lineAct(s.pf.acts[i])];
      const table = { players: s.players, stack: s.stack, ...(s.stacks && { stacks: s.stacks }) };
      s = { ...preSpot(await chartAt(line, table), line, table), path: s.path };
    }
    return s;
  }
  for (const t of l) {
    const c = cardIn(t);
    if (c !== null) s = await dealCard(s, c);
    else {
      if (!s.view) no("A card has to come first there.");
      s = await take(s, matchAct(t, s.view.acts, s.view.mix, s.view.pot));
    }
  }
  return s;
}

/* ---------- what a spot is called ---------- */

/** The table of a chart: "100 bb", with the seats where they are not six. */
export const depthSay = (s) => `${s.stacks ? "Stacks as in the hand" : `${s.stack} bb`}${s.players === 6 ? "" : `, ${s.players} seats`}`;
const RAISES = ["", "open", "3-bet", "4-bet", "5-bet"];
export function spotTitle(s) {
  if (s.post) return s.view ? `${s.names[s.view.player]} to act on the ${STREETS[s.board.length - 2].toLowerCase()}` : `Waiting for the ${STREETS[s.board.length - 1].toLowerCase()}`;
  const { pf } = s;
  if (pf.over) return "End of the preflop betting";
  const me = s.names[pf.seat];
  const up = pf.log.filter((l) => l.a.t === "r");
  if (up.length) return `${me} against a ${s.names[up.at(-1).seat]} ${RAISES[up.length] || "raise"}`;
  return pf.log.some((l) => l.a.t === "c") ? `${me} against a limp` : `${me} first in`;
}
export function spotSub(s) {
  if (s.post) return s.path.length ? s.path.slice(-3).join(", ") : s.title || "";
  const said = s.pf.log.filter((l) => l.a.t !== "f").map((l) => actSay(s.names[l.seat], l.a)).slice(-3).join(", ");
  return `${depthSay(s)}${said ? ", " + said : ""}`;
}
export const actsOf = (s) => (s.pre ? (s.pf.over ? null : s.pf.acts) : s.view?.acts) || null;
export const actorOf = (s) => (s.pre ? (s.pf.over ? null : s.pf.seat) : s.view ? s.view.player : null);
/** Labels short enough for a column: "33%", "To 11", "All-in". */
export const shortAct = (a, pot) => (a.allin && isAggro(a) ? "All-in" : a.t === "b" && pot ? `Bet ${Math.round((a.to / pot) * 100)}%` : a.t === "b" ? `Bet ${bb(a.to)}` : a.t === "r" ? `To ${bb(a.to)}` : actLabel(a));

/** How the whole acting range plays. */
export function mixOf(s) {
  if (s.post) return s.view?.mix || null;
  if (s.pf.over || !s.pf.grid) return null;
  return averagePre(s, () => true)?.freq || null;
}
function averagePre(s, test) {
  const { pf } = s;
  const reach = pf.seats[pf.seat].reach;
  const freq = pf.acts.map(() => 0);
  const ev = pf.worth ? pf.acts.map(() => 0) : null;
  let n = 0;
  // One hand has its own row, in words where that is no share; several are counted by the untouched chart (close-opens.js).
  const on = (pf.grid || []).map((_, k) => k).filter((k) => pf.grid[k] && test(k));
  if (on.length === 1 && pf.grid[on[0]].words && reach[on[0]] > 0) return { n: reach[on[0]] * classSize(on[0]), freq: pf.grid[on[0]], ev: null };
  (pf.chart || pf.grid)?.forEach((q, k) => {
    const w = q && test(k) ? reach[k] * classSize(k) : 0;
    if (!w) return;
    n += w;
    q.forEach((x, i) => ((freq[i] += w * x), ev && (ev[i] += (w * pf.worth[i][k]) / 100)));
  });
  return n ? { n, freq: freq.map((x) => x / n), ev: ev && ev.map((x) => x / n) } : null;
}

/* ---------- who ---------- */

const seatWord = (t) => ({ BU: "BTN", BUTTON: "BTN", MP: "HJ", LJ: "HJ" })[t.toUpperCase()] || t.toUpperCase();
const ME = /^(me|my|mine|my range|you|your|hero|player|player_range)$/i;
const THEM = /^(them|they|their|their range|villain|opp|opponent|opponent_range)$/i;
/** Of several opponents, the one to look at first: who bet or raised last, otherwise the first one still in. */
function leadOf(s, mine) {
  const did = s.node.from.trail(s.node.k, s.node.path).filter((x) => x.node && isAggro(x.node.acts[x.i])).map((x) => x.node.p);
  return did.reverse().find((p) => p !== mine && s.live.includes(p)) ?? s.live.find((p) => p !== mine);
}
/** Index into s.names, or null when the word is no player. */
export function seatIn(s, ctx, text) {
  const t = String(text || "").trim();
  const actor = actorOf(s);
  const hero = ctx.decision ? s.names.indexOf(ctx.decision.seats[ctx.decision.hero.seat].name) : -1;
  const mine = hero >= 0 && (s.post || !s.pf.seats[hero].folded) ? hero : actor;
  if (ME.test(t)) return mine ?? 0;
  if (THEM.test(t)) {
    if (s.crowd) return leadOf(s, mine);
    if (s.post) return 1 - (mine ?? 0);
    const log = s.pf.log.filter((l) => l.seat !== mine);
    const l = log.filter((x) => isAggro(x.a)).at(-1) || log.filter((x) => x.a.t === "c").at(-1);
    return l ? l.seat : no("Nobody else has put money in yet.");
  }
  const own = s.names.indexOf(t.toUpperCase().replace("+", "")); // a lojack, at the tables that have one
  const i = own >= 0 ? own : s.names.indexOf(seatWord(t));
  return i < 0 ? null : i;
}
const labelOf = (t) => {
  const x = String(t || "").trim().slice(0, 40);
  return x && !/[\d%]/.test(x) ? cap(x) : ""; // no figures of Claude's own on a picture
};

/** A player's range at a spot: {name, i, w (169 weights), reach (1326) | null, acting, combos, act} */
export function rangeOf(s, i) {
  const name = s.names[i];
  if (s.crowd && !s.live.includes(i)) no(`${name} has folded there.`);
  if (s.post) {
    const cls = classes({ reach: s.reach[i], board: s.board });
    return { name, i, w: cls.map((x) => x?.weight || 0), reach: s.reach[i], acting: actorOf(s) === i, combos: sum(cls.map((x) => x?.n || 0)) };
  }
  const x = s.pf.seats[i];
  if (x.folded) no(`${name} has folded there.`);
  const acting = actorOf(s) === i;
  const did = s.pf.log.filter((l) => l.seat === i).at(-1);
  if (!acting && !did) no(`${name} has not acted yet.`);
  return { name, i, w: Array.from(x.reach), reach: null, acting, combos: sum(Array.from(x.reach, (w, k) => w * classSize(k))), act: did?.a };
}
/** A range Claude wrote out. It is never the solver's, and says so. */
export function guessed(text, label) {
  const set = readable(() => readRange(text), "That range could not be read.");
  if (!set.size) no("That range is empty.");
  const w = Array.from({ length: 169 }, (_, k) => (set.has(k) ? 1 : 0));
  return { estimate: true, name: labelOf(label) || "Estimate", w, reach: null, acting: false, combos: sum(w.map((x, k) => x * classSize(k))), text: rangeText(w) };
}
export const sideOf = (s, ctx, text, label) => {
  const i = seatIn(s, ctx, text);
  return i === null ? guessed(text, label) : rangeOf(s, i);
};

/** A hand or group in a chart: {label, has(k)}, one: the class when it is a single hand. */
export function groupOf(text, board) {
  const t = String(text || "").trim();
  if (!t) return null;
  const g = readable(() => handTest(t, board), "Those hands could not be read.");
  const on = new Set();
  COMBOS.forEach((c, i) => !c.some((x) => board.includes(x)) && !on.has(CLASS[i]) && g.test(i, board.length ? read(c, board) : { draws: [], cat: "" }) && on.add(CLASS[i]));
  if (!on.size) no("None of those hands exist on this board.");
  return { label: g.label, on, one: on.size === 1 ? [...on][0] : null };
}

/** One hand at the decision: {label, cards, made, n, freq, ev} with freq null when it is not in range. */
export function handAt(s, text) {
  const t = String(text).trim();
  const acts = actsOf(s) || no("Nobody has a decision there.");
  const cs = t.length === 4 ? parse(t) : null;
  if (s.pre) {
    const set = cs ? new Set([classOf(...cs)]) : readable(() => readRange(t), `"${t.slice(0, 20)}" is not a hand.`);
    const r = averagePre(s, (k) => set.has(k));
    return { label: cs ? prettyAll(cs) : t, cards: cs, n: r?.n || 0, freq: r && r.n > 0.02 * sum([...set].map(classSize)) ? r.freq : null, ev: r?.ev || null, acts };
  }
  const g = readable(() => handTest(t, s.board), `"${t.slice(0, 20)}" is not a hand on this board.`);
  const v = s.view;
  const freq = acts.map(() => 0);
  const ev = acts.map(() => 0);
  let n = 0;
  for (const [c, x] of v.hands) {
    const w = v.reach[v.player][c];
    if (!(w > 0) || !g.test(c, read(COMBOS[c], s.board))) continue;
    n += w;
    x.freq.forEach((f, i) => ((freq[i] += w * f), (ev[i] += w * x.ev[i])));
  }
  return { label: g.label, cards: cs, made: cs ? read(cs, s.board).label : "", n, freq: n > 1e-6 ? freq.map((x) => x / n) : null, ev: n > 1e-6 && !ev.some(Number.isNaN) ? ev.map((x) => x / n) : null, acts };
}

/* ---------- kinds of hands ---------- */

export const MADE = [["strong", "Two pair or better"], ["top", "Good top pair or overpair"], ["pair", "Smaller pair or weaker top pair"], ["draw", "Draws"], ["air", "No pair, no draw"]];
export const START = [["big", "Big pairs"], ["pairs", "Other pairs"], ["sa", "Suited aces"], ["oa", "Offsuit aces"], ["broad", "Other broadways"], ["conn", "Suited connectors"], ["rest", "Everything else"]];
const START_OF = { "big pairs": "big", "middle pairs": "pairs", "small pairs": "pairs", "suited aces": "sa", "offsuit aces": "oa", "suited broadways": "broad", "offsuit broadways": "broad", "suited connectors": "conn" };
export const bucketOf = (c, board) => {
  if (!board.length) return START_OF[handKind({ s: 0, c: COMBOS[c] })] || "rest";
  const r = read(COMBOS[c], board);
  return r.group >= 5 ? "strong" : r.group === 4 ? "top" : r.draws.some((x) => x.k !== "backdoor") ? "draw" : r.group >= 2 ? "pair" : "air";
};
const kindsFor = (board) => (!board.length ? START : board.length === 5 ? MADE.filter(([k]) => k !== "draw") : MADE);
/** Shares of a range by kind of hand: [{id, label, share, eg}] */
export function kindShares(r, board) {
  const reach = r.reach || spread(r.w);
  const by = Object.fromEntries(kindsFor(board).map(([id, label]) => [id, { id, label, share: 0, hands: new Map() }]));
  let tot = 0;
  const most = Math.max(...reach);
  reach.forEach((w, c) => {
    if (!(w > most * 0.002) || COMBOS[c].some((x) => board.includes(x))) return;
    const b = by[bucketOf(c, board)];
    tot += w;
    b.share += w;
    b.hands.set(CLASS[c], (b.hands.get(CLASS[c]) || 0) + w);
  });
  if (!tot) no("This range is empty here.");
  return Object.values(by).map((b) => ({ id: b.id, label: b.label, share: b.share / tot, eg: [...b.hands].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k]) => className(k)).join(", ") }));
}
/** How each kind of hand in the acting range plays: [{id, label, share, freq, ev}] */
export function kindPlays(s) {
  const acts = actsOf(s) || no("Nobody has a decision there.");
  const by = Object.fromEntries(kindsFor(s.board || []).map(([id, label]) => [id, { id, label, n: 0, freq: acts.map(() => 0) }]));
  let tot = 0;
  const put = (id, w, freq) => {
    tot += w;
    by[id].n += w;
    freq.forEach((f, i) => (by[id].freq[i] += w * f));
  };
  if (s.pre) {
    const reach = s.pf.seats[s.pf.seat].reach;
    (s.pf.chart || s.pf.grid).forEach((q, k) => q && reach[k] > 0.002 && put(bucketOf(classCombos(k)[0], []), reach[k] * classSize(k), q));
  } else for (const [c, x] of s.view.hands) {
    const w = s.view.reach[s.view.player][c];
    if (w > 1e-6) put(bucketOf(c, s.board), w, x.freq);
  }
  if (!tot) no("This range is empty here.");
  return Object.values(by).map((b) => ({ ...b, share: b.n / tot, freq: b.n ? b.freq.map((x) => x / b.n) : null }));
}

/* ---------- equity ---------- */

const free = (l, dead) => l.filter(([c]) => !COMBOS[c].some((x) => dead.includes(x)));
/** One side of an equity question: {name, combos: [[combo, weight]], estimate, cards} */
export function equitySide(s, ctx, text, label, board) {
  const t = String(text || "").trim();
  const d = ctx.decision;
  const mine = d && holeCards(d);
  if (mine && /^(me|you|hero|player|my hand|your hand)$/i.test(t)) return { name: "You", cards: mine, combos: free([[combo(...mine), 1]], board) };
  const cs = t.length === 4 ? parse(t) : null;
  if (cs) return { name: prettyAll(cs), cards: cs, combos: free([[combo(...cs), 1]], board) };
  const i = s ? seatIn(s, ctx, t) : ME.test(t) || THEM.test(t) ? no("There is no hand here to take a range from.") : null;
  const r = i === null ? guessed(t, label) : rangeOf(s, i);
  const one = r.estimate && r.w.filter((x) => x).length === 1;
  return { name: one ? className(r.w.indexOf(1)) : r.name, estimate: r.estimate && !one, combos: free(pairs(r.reach || spread(r.w)), board) };
}
export async function equityOf(a, b, board) {
  if (!a.combos.length || !b.combos.length) no("One side has no hands left on this board.");
  return (await equity({ a: a.combos, b: b.combos, board: board.map(name).join("") })).equity;
}
/** Equity after every card that can come: on(card, equity) as they arrive. */
export async function nextEquities(a, b, board, on, alive) {
  const dead = [...board, ...(a.cards || []), ...(b.cards || [])];
  const list = Array.from({ length: 52 }, (_, c) => c).filter((c) => !dead.includes(c));
  await Promise.all(list.map(async (c) => {
    const [x, y] = [free(a.combos, [c]), free(b.combos, [c])];
    if (x.length && y.length && alive()) on(c, (await equity({ a: x, b: y, board: [...board, c].map(name).join("") })).equity);
  }));
}

/* ---------- examples ---------- */

const hand = (s, c) => {
  const cards = [...COMBOS[c]].sort((x, y) => y - x);
  return { cards, made: s.post ? read(cards, s.board).label : "" };
};
/** Every hand at a decision that comes up often enough: [{c, w, q, main, kind}] */
function handsHere(s) {
  const out = [];
  if (s.pre) {
    const reach = s.pf.seats[s.pf.seat].reach;
    s.pf.grid.forEach((q, k) => {
      if (!q || q.words || reach[k] < 0.1) return; // nor one that the chart plays the other way: it is no example
      const cs = classCombos(k);
      out.push({ c: cs[Math.floor(Math.random() * cs.length)], w: reach[k] * classSize(k), q, k });
    });
  } else {
    const r = s.view.reach[s.view.player];
    const most = Math.max(...r);
    for (const [c, x] of s.view.hands) if (r[c] > most * 0.1) out.push({ c, w: r[c], q: x.freq, k: CLASS[c] });
  }
  return out.map((x) => ({ ...x, main: top(x.q), sure: Math.max(...x.q), kind: KIND(actsOf(s)[top(x.q)]), r: s.post ? read(COMBOS[x.c], s.board) : null }));
}
const fine = (s, x) => (s.pre ? handKind({ s: 0, c: COMBOS[x.c] }) : x.r.cat + (x.r.draws.some((q) => q.k !== "backdoor") ? "+" : ""));
const pickBy = (l, f) => l[draw(l.map(f))];

export const EXAMPLES = ["opposite", "similar", "bluff", "value", "call", "fold", "close"];
/** Hands of the kind asked for at this decision: [{cards, made, act, freq, mine}], or an Error saying there are none. */
export function findHands(s, kind, mine) {
  const acts = actsOf(s) || no("Nobody has a decision there.");
  const all = handsHere(s);
  const row = (x, extra) => ({ ...hand(s, x.c), i: x.main, freq: x.sure, ...extra });
  if (kind === "opposite") {
    const c = mine && combo(...mine);
    const me = mine && (all.find((x) => x.c === c) || all.find((x) => x.k === CLASS[c]));
    if (me) {
      const l = all.filter((x) => x.k !== me.k && x.kind !== me.kind && x.sure > 0.7 && fine(s, x) === fine(s, me));
      if (l.length) return [{ ...row(me), cards: mine, made: s.post ? read(mine, s.board).label : "", mine: true }, row(pickBy(l, (x) => x.w * x.sure ** 4))];
    }
    const by = new Map();
    all.filter((x) => x.sure > 0.7).forEach((x) => by.set(fine(s, x), [...(by.get(fine(s, x)) || []), x]));
    // The kind of hand whose two ways of playing are both common.
    const weightOf = (l, k) => sum(l.filter((x) => x.kind === k).map((x) => x.w));
    const mixed = [...by.values()].map((l) => ({ l, n: [...new Set(l.map((x) => x.kind))].map((k) => weightOf(l, k)).sort((x, y) => y - x)[1] || 0 })).filter((x) => x.n > 0);
    if (!mixed.length) no("No two hands of the same kind are played in opposite ways here.");
    const { l } = mixed.reduce((x, y) => (y.n > x.n ? y : x));
    const a = pickBy(l, (x) => x.w * x.sure ** 4);
    return [row(a), row(pickBy(l.filter((x) => x.kind !== a.kind), (x) => x.w * x.sure ** 4))];
  }
  if (kind === "bluff" && s.pre) no("Bluffs can only be told apart after the flop.");
  const test = {
    bluff: (x) => x.kind === "raise" && ["air", "draw"].includes(bucketOf(x.c, s.board)) && x.sure > 0.5,
    value: (x) => x.kind === "raise" && x.sure > 0.6 && (s.pre || ["strong", "top"].includes(bucketOf(x.c, s.board))),
    call: (x) => x.kind === "call" && x.sure > 0.6, fold: (x) => x.kind === "fold" && x.sure > 0.7, close: (x) => x.sure < 0.65,
    similar: (x) => mine && x.c !== combo(...mine) && handKind({ s: s.post ? 1 : 0, c: COMBOS[x.c], b: s.board }) === handKind({ s: s.post ? 1 : 0, c: mine, b: s.board }),
  }[kind] || no("There is no such kind of example.");
  const l = all.filter(test);
  if (!l.length) no({ bluff: "The solver has no clear bluff here.", value: "The solver bets no hand for value here.", call: "No hand is a clear call here.", fold: "No hand is a clear fold here.", close: "No hand is close here." }[kind] || "No similar hand comes up here.");
  const a = pickBy(l, (x) => x.w);
  if (kind === "similar") return [row(a)];
  const rest = l.filter((x) => x.k !== a.k);
  return rest.length ? [row(a), row(pickBy(rest, (x) => x.w))] : [row(a)];
}
/** The same, but a hand is only called a bluff or a value bet when the solution says that is what its bet does. */
export async function provenHands(s, kind, mine) {
  if (s.crowd && s.node.doubt === null) no(s.node.notYet ? `${s.node.notYet} So no example hands are picked from it.` : s.node.many < 3 ? "This solution is too rough to pick example hands from." : "With this many players the solution is too rough to pick example hands from.");
  if (s.crowd && ["bluff", "value"].includes(kind)) no("With three or more players it cannot be proven which bets are bluffs and which are for value.");
  if (!s.post || !["bluff", "value"].includes(kind)) return findHands(s, kind, mine);
  const tree = await s.tree();
  const [out, seen] = [[], new Set()];
  let known = false;
  for (let go = 0; go < 12 && out.length < 2; go++) for (const x of findHands(s, kind, mine)) {
    const k = className(classOf(...x.cards));
    if (seen.has(k) || out.length > 1) continue;
    seen.add(k);
    const aim = await aimAt(tree, s.view, s.steps, x.cards, x.i);
    known ||= aim !== null;
    if (aim === kind) out.push(x);
  }
  if (!out.length && known) no(kind === "bluff" ? "The solver has no clear bluff here." : "The solver bets no hand clearly for value here.");
  if (!out.length) no("What these bets run into is not solved here, so it cannot be said what they are for.");
  return out;
}
/** What practice needs to deal this very hand (see replay in drills.js); null when it could not. */
export function dealable(s, cards, i, from = "") {
  const acts = actsOf(s);
  const common = { d: from, c: cards, a: i, acts: acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")) };
  if (s.pre) return s.players >= 6 ? { ...common, k: preKey(s.line, s.stacks || s.stack, s.players), s: 0, b: [], p: s.names[s.pf.seat], n: spotTitle(s) } : null;
  if (s.crowd) return s.id && s.node.doubt !== null ? { ...common, k: `mw|${s.id}|${s.node.key}`, s: s.board.length - 2, b: s.board, p: s.names[s.node.p], n: s.title } : null;
  return s.link ? { ...common, ...(s.link.charts && { sa: s.link.charts }), k: `${s.link.id}|${s.link.steps.join(".")}`, s: s.board.length - 2, b: s.board, p: s.names[s.view.player], n: s.title } : null;
}
export const fromDecision = (d) => {
  const a = attempt(d, top(d.freq));
  return { k: a.k, d: a.d, s: a.s, c: a.c, b: a.b, p: a.p, a: a.a, acts: a.acts, n: a.n };
};

/** An earlier hand of the player's with the same kind of mistake as `now` (an attempt), newest and closest first. */
export async function pastMistake(now, want) {
  const ix = await libraryIndex().catch(() => []);
  const all = flatten(store.all("sessions")).filter((a) => a.score < 60 && a.g !== "slip" && !(now && a.k === now.k && a.t === now.t) && !(now && a.k === now.k && String(a.c) === String(now.c)));
  const best = (a) => KIND({ t: a.acts[top(a.f)][0] });
  const did = (a) => KIND({ t: a.acts[a.a][0] });
  const wrong = now && top(now.f || [1]) !== now.a && now.g !== "best" && now.g !== "good";
  const same = (a) => (now ? 2 * (a.d === now.d) + 2 * (a.s === now.s) + (handKind(a) === handKind(now)) + (wrong ? 3 * (did(a) === did(now)) + (best(a) === best(now)) : 0) : 0) + (want ? 4 * (did(a) === want) : 0);
  const fits = (a) => (!want || did(a) === want) && (!now || ((a.s > 0) === (now.s > 0) && (!wrong || did(a) === did(now)))) && (String(a.k).startsWith("pf|") || ix.some((x) => x.id === a.k.split("|")[0]));
  const l = all.filter(fits).sort((a, b) => same(b) - same(a) || b.t - a.t);
  if (!l.length) no(all.length ? "None of your earlier hands shows the same mistake." : "There are no earlier mistakes of yours to show yet.");
  return l[0];
}

/* ---------- links ---------- */

/** Options for go("study", ...) that open this very spot, or null. */
export async function studyLink(s, c) {
  if (s.pre && s.stacks) return null; // Study knows only equal stacks
  if (s.pre) return { mode: "preflop", line: s.line, players: s.players, stack: s.stack, ...(c !== undefined && c !== null && { k: CLASS[c] }) };
  if (s.crowd) return s.id ? { mode: "multi", id: s.id, at: s.node.key, ...(c !== undefined && c !== null && { hand: CLASS[c] }) } : null;
  const steps = (x) => (s.wait ? [...x, s.wait.i] : x);
  if (s.link) return { mode: "flops", id: s.link.id, steps: steps(s.link.steps), ...(s.link.charts && { charts: s.link.charts }), ...(c !== undefined && c !== null && { combo: c }) };
  const t = await s.tree().catch(() => null);
  if (!t || t.stored.size || t.board.length < 4) return null;
  return { mode: "solver", board: t.board, pot: t.start.pot, stacks: t.start.stacks, ranges: t.start.reach.map((r) => Array.from(r)), names: s.names, title: s.title, rake: t.rake, sizes: t.sizes, hint: t.hint, rare: t.began, solve: true, steps: steps(s.steps), ...(c !== undefined && c !== null && { combo: c }) };
}

/** A turn or river set up from ranges Claude described. */
export function customSpot(a) {
  const board = parse(a.board || "") || [];
  if (board.length !== 4 && board.length !== 5) no("A solve needs a board of four or five cards.");
  const pot = parseFloat(a.pot);
  const stack = parseFloat(a.stack);
  if (!(pot > 0 && pot <= 500 && stack > 0 && stack <= 500)) no("A solve needs a pot and a stack.");
  const r = [a.oop, a.ip].map((x) => guessed(x || "", ""));
  const reach = r.map((x) => spread(x.w).map((w, c) => (COMBOS[c].some((q) => board.includes(q)) ? 0 : w)));
  if (reach.some((x) => sum(Array.from(x)) < 1)) no("One of the ranges has no hands left on this board.");
  const tree = new Tree({ ranges: reach, board, pot, stacks: [stack, stack] });
  return { post: true, view: null, estimate: true, board, pot, reach, names: ["First to act", "In position"], tree: async () => tree, steps: [], link: null, path: [], title: "Ranges the tutor described" };
}
