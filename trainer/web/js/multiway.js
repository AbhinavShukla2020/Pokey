// Practice with three or more players: drills dealt from the stored multiway pots, and what is said about an answer.
// drills.js adds MULTI_DRILLS to its list and hands keys that begin with "mw|" to replayMulti and similarMulti.
//
// Key: "mw|btn-sb-bb-Kd8c5h|0.1.2", the pot and the place in it (multiway-lib.js). "0.0.0.0~2s.1" goes on after a street solved on
// this device (multiway-solve.js); such streets are dealt and graded only once they are `settled`.
// A decision carries `multi`, with
// everything the shared screens would otherwise read from a heads-up `view`; and `limits`, the loss in bb under which
// an action cannot be told from the best one with this solution. model.js never marks such an action wrong.
import { h, fill, bb, clamp, draw, pct, pick } from "./util.js";
import { CLASS, COMBOS, className, classOf, combo, deckWithout, name, read } from "./cards.js";
import { actColor, actLabel, isAggro } from "./model.js";
import { and, betShare, exactness, foldShare, history, judge, kindNames, kindOf, makeup, multiIndex, openPot, seatsAt } from "./multiway-lib.js";
import { placeAt, solveStreet } from "./multiway-solve.js";
import { mixFill, rangeGrid } from "./grid.js";

let POTS = [];
try {
  // Comparison pots with two players belong to the lessons and to Study, not here.
  POTS = (await Promise.race([multiIndex(), new Promise((r) => setTimeout(() => r([]), 6000))])).filter((x) => x.live > 2);
} catch { /* the other drills work without them */ }

const KIND = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : "raise");
const mainOf = (q) => q.indexOf(Math.max(...q));
const cardsText = (cs) => [...cs].sort((a, b) => b - a).map(name).join("");
const two = (x) => (Math.abs(x) < 0.005 ? "0" : x.toFixed(2).replace("-", "\u2212"));
const lower = (t) => t[0].toLowerCase() + t.slice(1);
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const ING = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" };

/* ---------- dealing ---------- */

/** What was bet on this street before a decision. */
function scene(v) {
  const done = v.path.map((i, j) => v.from.node(v.k, v.path.slice(0, j)).acts[i]);
  const ups = done.filter(isAggro).length;
  const last = done.findLastIndex(isAggro);
  return { ups, called: last < 0 ? 0 : done.slice(last + 1).filter((a) => a.t === "c").length };
}
/** Values too shaky, or at odds with how often the solver takes the action, are not fit to grade by. */
export function sound(v, x) {
  const limits = x.ev.map((_, i) => v.margin(x, i));
  const top = Math.max(...x.ev);
  if (limits.some((l, i) => !Number.isFinite(l) && x.freq[i] > 0.02)) return false;
  return x.freq.every((f, i) => f < 0.15 || top - x.ev[i] <= limits[i]) && limits.every((l) => l < 0.25 * v.pot || !Number.isFinite(l));
}
/** How clear a decision is: 0 obvious, 1 clear, 2 near the line. */
function hardness(v, x) {
  const best = {};
  v.acts.forEach((a, i) => (best[KIND(a)] = Math.max(best[KIND(a)] ?? -1e9, x.ev[i])));
  const [a, b] = Object.values(best).sort((p, q) => q - p);
  const gap = b === undefined ? 1 : (a - b) / v.pot;
  return gap > 0.35 ? 0 : gap > 0.12 ? 1 : 2;
}
const LEVELS = { 1: [0.5, 1, 0.5], 2: [0.2, 1, 0.8], 3: [0.07, 0.8, 1] };
const NEAR = 0.35; // share of deals that may be too close to call; the rest have an answer

/** Every decision of a pot that a plan can use, with how often it comes up. `only` looks at one street. */
function places(pot, plan, only) {
  const out = [];
  for (const s of pot.streets) if (only === undefined ? !s.live : s.k === only) for (const x of s.nodes) {
    const st = s.cards.length - 2;
    if (plan.street && !plan.street.includes(st)) continue;
    if (x.in.reduce((t, q) => t + q, 0) < 3 || x.acts.length < 2 || x.odds < 0.01) continue;
    const v = pot.node(s.k, x.s);
    if (!v) continue;
    const { ups, called } = scene(v);
    if (plan.facing === "check" && ups) continue;
    if (plan.facing === "bet" && ups !== 1) continue;
    if (plan.facing === "crowd" && !(ups === 1 && called)) continue;
    // A place after an action the solver hardly ever takes teaches little, and its answers are rough.
    if (v.path.some((i, j) => pot.node(s.k, v.path.slice(0, j)).mix[i] < 0.04)) continue;
    out.push({ v, w: Math.sqrt(x.odds) * (st === 1 ? 1 : 0.7) });
  }
  return out;
}

/* Turns and rivers solved here while the player thinks about something else: [{pot, k, left: deals still to be made from it}]. */
const fresh = [];
const AHEAD = 4; // streets kept ready
let rough = 0; // turns in a row that did not settle in time; after two this device solves rivers only
/** What follows the flop most often with three or more players left, as [street, path, weight], from streets already solved. */
function onward(pot, want) {
  const out = [];
  for (const s of pot.streets) {
    if (s.cards.length > 4 || s.settled === false || !want.includes(s.cards.length - 1)) continue;
    for (const x of s.nodes) x.acts.forEach((a, i) => {
      const w = x.odds * x.mix[i];
      if (w < 0.03 || a.t === "b" || a.t === "r") return;
      const e = pot.ending(s.k, [...x.s, i]);
      if (e && e.who.length > 2 && e.who.filter((q) => e.stacks[q] > 0.005).length > 2) out.push([s.k, [...x.s, i], w]);
    });
  }
  return out;
}
/** Solve one more turn or river for practice. False when there are enough, or nothing can be solved here. */
export async function stockMulti(d, { signal } = {}) {
  const streets = d.plan.street?.filter((x) => x > 1);
  if (!streets?.length || typeof Worker !== "function" || fresh.length >= AHEAD) return false;
  const pots = POTS.filter((x) => !d.plan.kind || x.kind === d.plan.kind);
  if (!pots.length) return false;
  for (let go = 0; go < 6; go++) {
    // A street just solved is gone on from half the time: its river takes seconds.
    const pot = Math.random() < 0.5 && fresh.length ? pick(fresh).pot : await openPot(pick(pots).id, { fresh: true });
    const list = onward(pot, rough > 1 ? [3] : streets);
    if (!list.length) continue;
    // Rivers come first while nothing is ready, since a turn takes much longer.
    const quick = fresh.length ? list : list.filter(([k]) => pot.streets[k].cards.length > 3);
    const from = quick.length ? quick : list;
    const [k, path] = from[draw(from.map((x) => x[2]))];
    const card = pick(deckWithout(pot.streets[k].cards));
    if (pot.live(k, path, card) !== undefined) continue;
    const turn = pot.streets[k].cards.length === 3;
    const n = await solveStreet(pot, k, path, card, { signal, lane: "back", ms: turn ? 120000 : 30000 });
    if (turn) rough = pot.streets[n].settled ? 0 : rough + 1;
    if (pot.streets[n].settled) fresh.push({ pot, k: n, left: 3 });
    return true;
  }
  return false;
}

async function deal(d, opt = {}) {
  const pots = POTS.filter((x) => !d.plan.kind || x.kind === d.plan.kind);
  const lv = LEVELS[clamp(Math.round(opt.level || 2), 1, 3)];
  const near = Math.random() < NEAR;
  for (let go = 0; go < 24; go++) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    const own = fresh.filter((x) => pots.some((y) => y.id === x.pot.id) && places(x.pot, d.plan, x.k).length);
    const live = own.length && Math.random() < 0.7 ? pick(own) : null;
    const pot = live?.pot || (await openPot(pick(pots).id));
    const list = places(pot, d.plan, live?.k);
    if (!list.length) continue;
    const { v } = list[draw(list.map((x) => x.w * (opt.pos?.[x.v.name] ?? 1)))];
    const key = `mw|${pot.id}|${v.key}`;
    const reach = v.reach[v.p];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const hands = [...v.hands].filter(([c, x]) => reach[c] > top * 0.1 && sound(v, x) && (!d.hands || d.hands(c, v)) && !opt.avoid?.has(`${key}:${cardsText(COMBOS[c])}`));
    const clear = hands.filter(([, x]) => x.ev.some((_, i) => judge(x.ev, x.ev.map((_, j) => v.margin(x, j)), i).sure));
    if (!near && go < 12 && clear.length < 6) continue; // nothing to get wrong here; look for another place first
    const from = !near && clear.length > 5 ? clear : hands;
    if (!from.length) continue;
    const hard = from.map(([, x]) => hardness(v, x));
    const j = draw(from.map(([c], i) => reach[c] * lv[hard[i]]));
    if (live && --live.left <= 0) fresh.splice(fresh.indexOf(live), 1);
    return decision(v, [...COMBOS[from[j][0]]].reverse(), { drill: d.id, hard: hard[j] });
  }
  throw new Error("No spot came up. Try again.");
}

/** A decision (model.js) from a place in a stored pot. */
export function decision(v, cards, extra = {}) {
  const x = v.at(combo(...cards));
  if (!x) throw new Error("This hand no longer comes this way in the stored solution.");
  const key = `mw|${v.from.id}|${v.key}`;
  const d = {
    kind: "postflop", key, street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[v.p]),
    title: v.from.title, seats: seatsAt(v), hero: { seat: v.from.seats[v.p], cards }, history: history(v.from, v.k, v.path),
    acts: v.acts, freq: x.freq, ev: x.ev, limits: x.ev.map((_, i) => v.margin(x, i)), eq: null, sig: `${key}:${cardsText(cards)}`, ...extra,
  };
  d.multi = voice(d, v, x);
  return d;
}
/** What the shared screens ask a decision with several players for. */
export const voice = (d, v, x) => ({ node: v, hand: x, why: (i) => why(d, i), hint: () => hint(d), facts: () => facts(d), panel: () => panel(d), exact: () => exactness(v), flips: () => null });

export async function replayMulti(a, how = {}) {
  const [, id, place] = String(a.k).split("|");
  if (!(await multiIndex()).some((x) => x.id === id)) throw new Error("The pot of this hand is no longer in the library.");
  const pot = await openPot(id);
  const v = pot.place(place) || (String(place).includes("~") ? await placeAt(pot, place, { signal: how.signal, onProgress: how.onProgress, lane: how.background ? "back" : "front" }) : null);
  if (!v || !v.at(combo(...a.c))) throw new Error("This pot has been solved again since, and this hand no longer comes this way.");
  const was = a.acts?.map((t) => t.replace("!", ""));
  if (was && was.join() !== v.acts.map((x) => x.t + (x.to ?? "")).join()) throw new Error("This pot has been solved again since, with other bet sizes.");
  return decision(v, a.c, { drill: a.d });
}
/** The same kind of hand in the same kind of place, on another board when there is one. */
export async function similarMulti(a, opt = {}) {
  const was = await replayMulti(a, { background: true, signal: opt.signal });
  const v = was.multi.node;
  const kind = kindOf(combo(...a.c), v.board);
  const s = scene(v);
  const plan = { street: [v.street], facing: !s.ups ? "check" : s.called ? "crowd" : "bet", kind: v.from.kind };
  const d = MULTI_DRILLS.find((x) => x.id === a.d);
  return deal({ id: a.d, plan: s.ups > 1 ? d?.plan || plan : plan, hands: (c, n) => kindOf(c, n.board) === kind }, opt).catch((e) => {
    if (opt.signal?.aborted) throw e;
    return was;
  });
}

const rounds = new WeakMap(); // the questions asked in a round: its pots
/**
 * A question for the proof of a lesson (nextQuestion in lesson-spots.js): a hand whose best kind of action beats every other
 * kind by more than the solution can be off. `want` lists the kinds of answer, least asked first. The size of a bet is not asked.
 */
export async function askMulti(plan, { used, want, rnd }) {
  const up = (a) => (isAggro(a) ? "up" : a.t);
  const found = [];
  // A round keeps to a few pots, so that a phone does not fetch the whole library for eight questions.
  if (!rounds.has(used)) rounds.set(used, POTS.map((e) => [rnd(), e]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]));
  for (const e of rounds.get(used)) {
    const pot = await openPot(e.id);
    for (const { v } of places(pot, plan)) for (const [c, x] of v.hands) {
      if (v.reach[v.p][c] < 0.1 || !sound(v, x) || (plan.kinds && !plan.kinds.includes(kindOf(c, v.board)))) continue;
      const top = x.ev.indexOf(Math.max(...x.ev));
      const kind = up(v.acts[top]);
      const clear = v.acts.every((a, i) => up(a) === kind || x.ev[top] - x.ev[i] > v.margin(x, i));
      const often = v.acts.reduce((t, a, i) => t + (up(a) === kind ? x.freq[i] : 0), 0);
      const id = `${pot.id}|${v.key}|${CLASS[c]}`;
      if (clear && often > 0.85 && !used.has(id)) found.push({ v, c, kind, id, often });
    }
  }
  const kind = want.find((k) => found.some((x) => x.kind === k));
  if (!kind) return null;
  const any = (l) => l[Math.floor(rnd() * l.length)];
  const mine = found.filter((x) => x.kind === kind);
  const at = any([...new Set(mine.map((x) => x.v))]); // a place first, then a hand, so that big ranges do not crowd out the rest
  const q = any(mine.filter((x) => x.v === at));
  const d = decision(q.v, [...COMBOS[q.c]].reverse());
  const line = d.history.slice(d.history.findLastIndex((t) => /^(Flop|Turn|River) /.test(t)) + 1);
  const verb = { up: d.toCall ? "raises" : "bets", f: "folds", x: "checks", c: "calls" }[kind];
  return {
    d, id: q.id, kind, acts: d.acts, freq: d.freq,
    say: `${d.title}. ${line.length ? line.join(", ") : `${q.v.name} acts first`}. ${q.v.name} to act${q.v.behind.length ? `, with ${names(d, q.v.behind)} still behind` : ""}.`,
    answer(i) {
      const j = judge(d.ev, d.limits, i);
      const right = up(d.acts[i]) === kind;
      return { right, why: `With ${read(d.hero.cards, d.board).label} the solver ${verb} ${pct(q.often)} of the time.${right ? "" : ` ${cap(ING[d.acts[i].t])} gives up ${two(j.loss)} bb in a pot of ${bb(d.pot)}, clearly more than this solution can be off.`}` };
    },
  };
}

/* ---------- the drills ---------- */

const make = (id, nm, weight, street, blurb, plan) => ({ id, name: nm, group: "Multiway pots", street, blurb, weight, plan, quick: true, multi: true, make: (opt) => deal({ id, plan }, opt) });
export const MULTI_DRILLS = [
  make("mw-bet", "Betting into a crowd", 0.9, 1, "Two or more opponents, no bet yet. Bet or check.", { facing: "check" }),
  make("mw-face", "Facing a bet, others still in", 0.9, 1, "Somebody bets and you are not the only one left. Fold, call or raise.", { facing: "bet" }),
  make("mw-limp", "Limped pots", 0.7, 1, "Several players see the flop cheaply. Every kind of decision.", { kind: "limped pot" }),
  make("mw-late", "Multiway turns and rivers", 0.8, 2, "Still three or more players after the flop. While you play, your device solves new ones.", { street: [2, 3] }),
].map((d) => ({ ...d, available: POTS.some((x) => (!d.plan.kind || x.kind === d.plan.kind) && (!d.plan.street || x.streets.some(([b]) => d.plan.street.includes(b.length / 2 - 2)))) }));

/* ---------- what is said about an answer ---------- */

const others = (d) => d.multi.node.live.filter((q) => q !== d.multi.node.p);
const names = (d, qs) => and(qs.map((q) => d.multi.node.from.names[q]));
/** Equity everybody has on average, as one line. */
const equities = (v) => `If the rest were dealt out now, ${and(v.live.map((q) => `${v.from.names[q]} would win ${pct(v.eq[q])}`))} of the time.`;

export function why(d, i) {
  const { node: v, hand: x } = d.multi;
  const top = mainOf(d.freq);
  const best = d.ev.indexOf(Math.max(...d.ev));
  const say = (k) => lower(actLabel(d.acts[k], { pot: d.pot }));
  const out = [];
  const j = judge(d.ev, d.limits, i);
  const next = d.ev.map((e, k) => [e, k]).filter(([, k]) => KIND(d.acts[k]) !== KIND(d.acts[best])).sort((a, b) => b[0] - a[0])[0];
  if (j.sure) out.push(`${cap(say(best))} is worth ${two(d.ev[best])} bb, ${say(i)} ${two(d.ev[i])}. This solution can tell actions apart from about ${two(j.limit)} bb, so the gap is real.`);
  else if (next && d.ev[best] - next[0] <= d.limits[next[1]]) out.push(`Too close to call: ${ING[d.acts[best].t]} is worth ${two(d.ev[best])} bb and ${ING[d.acts[next[1]].t]} ${two(next[0])}. This solution cannot tell differences under ${two(d.limits[next[1]])} bb.`);
  else if (next) out.push(`${cap(ING[d.acts[best].t])} is worth ${two(d.ev[best])} bb, ${ING[d.acts[next[1]].t]} ${two(next[0])}.`);
  const made = read(d.hero.cards, d.board);
  const need = d.toCall > 0 ? d.toCall / (d.pot + d.toCall) : null;
  const n = others(d).length;
  if (x.eq !== null) out.push(`You have ${made.label}. Dealt out against ${names(d, others(d))} together it wins ${pct(x.eq)} of the time${need !== null ? `, and a call needs ${pct(need)}` : `; an equal share would be ${pct(1 / (n + 1))}`}.`);
  const back = v.behind;
  if (need !== null && back.length) out.push(`${names(d, back)} can still raise or call behind you, so a call does not close the betting.`);
  else if (need !== null) out.push("Your call closes the betting, so you get exactly the price you see.");
  else if (isAggro(d.acts[top]) || isAggro(d.acts[i])) out.push(`A bet has to get past ${n} opponents here. Your whole range bets ${pct(betShare(v))} of the time.`);
  else out.push(`Your whole range bets ${pct(betShare(v))} of the time here.`);
  const tip = need !== null
    ? made.group >= 5 ? "With several players in, strong hands gain from raising while worse hands are still there to pay."
      : d.board.length > 4 ? "On the river no more cards come. Compare how often you beat everyone still in with the price of the call."
      : back.length ? "Against a bet into several players, count who is left behind you before you count your outs."
      : "When your call ends the betting, the price is exact. Call if you win often enough against everyone still in, counting the cards to come."
    : made.group >= 4 ? "The more players, the stronger the hands that call. Ask which worse hands would pay you, from each of them." : made.draws.some((z) => z.k !== "backdoor") ? "Good multiway bluffs can become the best hand when called. A draw to the best straight or flush can, a draw to a small one may only cost more." : "A bluff needs everybody to fold. With more opponents that happens less often, so weak hands mostly check.";
  return { lines: out, tip };
}

function hint(d) {
  const v = d.multi.node;
  const made = read(d.hero.cards, d.board);
  const back = v.behind.length;
  if (d.toCall > 0) return `You have ${made.label}. A call needs ${pct(d.toCall / (d.pot + d.toCall))} of the final pot, and ${back ? `${names(d, v.behind)} may still act behind you` : "nobody acts behind you"}. How often is somebody ahead when one player bets into this many?`;
  return `You have ${made.label} against ${others(d).length} opponents. If you bet, which worse hands call, and from how many of them do you need a fold?`;
}

export function facts(d) {
  const v = d.multi.node;
  const out = [`${v.name}'s whole range here: ${and(v.acts.map((a, i) => `${lower(actLabel(a, { pot: v.pot }))} ${pct(v.mix[i], v.mix[i] > 0 && v.mix[i] < 0.1 ? 1 : 0)}`))}.`, equities(v)];
  for (const q of v.live) {
    const m = makeup(v.reach[q], v.board);
    out.push(`${v.from.names[q]}'s range: ${and(kindNames(v.street).map(([k, t]) => `${pct(m[k])} ${lower(t)}`))}.`);
  }
  if (d.toCall > 0) out.push(`Calling ${bb(d.toCall)} to win ${bb(d.pot)} needs ${pct(d.toCall / (d.pot + d.toCall))}. The range folds ${pct(foldShare(v))}.`);
  const less = d.limits.filter((_, i) => d.ev[i] < Math.max(...d.ev));
  out.push(exactness(v), less.length ? `For this hand, a difference under ${two(Math.min(...less))} bb cannot be told from none.` : "For this hand, every choice is worth the same.");
  return out;
}

/* ---------- ranges ---------- */

/** Chart cells for one player at a decision: what each hand does when it is their turn, or only how much is left. */
export function cellsFor(v, q) {
  const size = new Map();
  const by = new Map();
  const dead = new Set(v.board);
  COMBOS.forEach(([a, b], c) => !dead.has(a) && !dead.has(b) && size.set(CLASS[c], (size.get(CLASS[c]) || 0) + 1));
  v.reach[q].forEach((w, c) => {
    if (w <= 0 || COMBOS[c].some((x) => dead.has(x))) return;
    const e = by.get(CLASS[c]) || { w: 0, k: 0, f: v.acts.map(() => 0) };
    e.w += w;
    const x = q === v.p && v.at(c);
    if (x) (e.k += w), x.freq.forEach((f, i) => (e.f[i] += w * f));
    by.set(CLASS[c], e);
  });
  const top = Math.max(1e-9, ...[...by].map(([k, e]) => e.w / size.get(k)));
  return (k) => {
    const e = by.get(k);
    if (!e || e.w < 0.002) return null;
    const share = e.w / size.get(k) / top;
    const f = e.k ? e.f.map((x) => x / e.k) : null;
    return {
      weight: Math.min(1, share), fill: f ? mixFill(f, v.acts) : "var(--range)",
      title: f ? v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(f[i])}`).join(", ") : `${bb(Math.round(e.w * 10) / 10)} combos here`,
    };
  };
}
/** One player's chart with a line under it that names the hand looked at. */
export function rangeOf(v, q, { mark } = {}) {
  const cells = cellsFor(v, q);
  const say = h("p.mw-cell.num", { "aria-live": "polite" });
  const tell = (k) => fill(say, k === null || k === undefined ? "\u00a0" : `${className(k)}: ${cells(k)?.title || "not in this range"}`);
  tell(mark);
  return h("div.mw-chart", rangeGrid({ cells, picked: mark, onPick: tell, onHover: (k) => tell(k ?? mark), label: `${v.from.names[q]}'s range` }), say);
}
export const legend = (v) => h("div.mw-key", v.acts.map((a) => h("span", h("i", { style: { background: actColor(a, v.acts) } }), actLabel(a, { pot: v.pot }))));

/** Under "Range" in practice: everybody's range, one at a time. */
function panel(d) {
  const v = d.multi.node;
  const mine = classOf(...d.hero.cards);
  const body = h("div");
  const bar = h("div.seg", { role: "group", "aria-label": "Whose range" }, v.live.map((q) => h("button", { type: "button", "aria-pressed": String(q === v.p), onclick: (e) => {
    [...bar.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    show(q);
  } }, q === v.p ? `You, ${v.name}` : v.from.names[q])));
  const show = (q) => fill(body, rangeOf(v, q, { mark: q === v.p ? mine : undefined }), q === v.p ? legend(v) : h("p.soft", `What ${v.from.names[q]} still holds. The fuller a square, the more of that hand is left.`));
  show(v.p);
  return h("div.stackv", bar, body, h("p.soft", equities(v)), h("p.soft", exactness(v)));
}
