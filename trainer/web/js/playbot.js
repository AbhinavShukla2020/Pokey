// Between the rules (dealer.js) and the solver: what a bot is told, and how the player's own
// decisions are put to the solver and graded. No page in here; `call` is a worker's call function.
import { bb, sum } from "./util.js";
import { weigh } from "./preflop-why.js";
import { COMBOS, combo, classOf, names, parse, pretty, read } from "./cards.js";
import { guessed, sizeDoubt } from "./engine.js";
import { openingChart } from "./seats.js";
import { GRADES, HINT_SAY, isHint, isShut, SHUT_SAY, unagreed, OPEN_LIMP, RARE_SAYS, SEATS, STREETS, actSay, attempt, byKind, counts, grade, ledTurn, offLine, potName, preflopDecision, seatedAt, turnDoubt, TURN_SAYS, agreeSay } from "./model.js";
import { guessedIn } from "./guessed-answers.js";
import { SEVERAL_SAY, aloneSay } from "./trust.js";
import { sizeKept, withFlopSize } from "./size-mark.js";
import { Pot, doubtOf, notYet } from "./multiway-lib.js";
import { SLICE, bytes } from "./multiway-solve.js";
import { act, alive, deal, inBB, legal, pot, publicLog, token } from "./dealer.js";
import { withNever } from "./close-opens.js";

/** The kinds of opponent on offer. `mix` seats a different crowd each time. */
export const KINDS = {
  mix: { name: "Typical low stakes", text: "Call too much, and hardly raise the river without a strong hand." },
  balanced: { name: "Solver-like", text: "Play from the solver. The hardest table." },
  station: { name: "Calling stations", text: "Call too much, rarely bet without a hand." },
  nit: { name: "Nits", text: "Wait for strong hands and fold to pressure." },
  maniac: { name: "Maniacs", text: "Bet and raise far too often." },
};
/** What has to be said about that first table. */
export const MODEL = "How they play is our picture of low-stakes players, not a count of real ones. Your decisions are still judged by the solver. What beats this table is a judgement, and is marked as one.";
const CROWD = ["station", "station", "station", "station", "nit", "nit", "balanced", "balanced"];
/** At the typical table nobody raises a river bet without a set or better: the others call with a pair and fold the rest. `t` is the action as a word. */
export function meek(h, seat, t) {
  if (h.street !== 3 || h.cur <= 0 || t[0] !== "r") return t;
  const { group } = read(h.holes[seat], h.board);
  return group >= 6 ? t : group >= 2 ? "c" : "f";
}
/**
 * The callers of the typical table after the flop. As the engine makes them they hardly ever bet, never raise and fold next to nothing, so that two
 * hands in three were shown down (test/play/habits.mjs). Here they bet and raise some of their good hands, and give up more often with nothing.
 * They still call more, and bet and raise less, than the solver. The shares are our picture, like the whole table.
 */
export function typical(h, seat, t, kind, random = Math.random) {
  const l = kind === "station" && h.street > 0 && legal(h);
  if (l && (t === "x" || t === "c")) {
    const { group, draws } = read(h.holes[seat], h.board);
    const draw = draws.some((d) => d.outs >= 8);
    const u = random();
    const size = (x) => Math.min(l.maxTo, Math.max(l.minTo, Math.round(x)));
    if (!l.toCall) {
      if (l.canRaise && u < (group >= 5 ? 0.7 : group === 4 ? 0.55 : group === 3 ? 0.2 : draw ? 0.2 : 0.04)) t = "b" + inBB(size(pot(h) * 0.5));
    } else if (group < 3 && !draw && u < (group === 2 ? [0, 0.08, 0.2, 0.3] : [0, 0.35, 0.5, 0.7])[h.street]) t = "f";
    else if (group >= 5 && l.canRaise && !h.log.some((e) => e.street === h.street && e.t === "r") && u < 0.35) t = "r" + inBB(size(h.cur * 3));
  }
  return meek(h, seat, t);
}
export const seatKind = (kind, random = Math.random) => (kind === "mix" ? CROWD[Math.floor(random() * CROWD.length)] : kind);

/* ---------- requests ---------- */

/**
 * What the engine is told about the hand. Only public things: stacks, actions, board, and ranges
 * worked out from a stored flop (`g.known`, see libraryRanges).
 */
export function publicView(g) {
  const h = g.h;
  const log = publicLog(h);
  if (g.known) {
    const cards = log.map((t, i) => (/^[2-9TJQKA]/.test(t) ? i : -1)).filter((i) => i >= 0);
    if (cards.length > 1) log.splice(cards[1] + 1, 0, { ranges: g.known });
  }
  return { op: "table", hand: g.id, seed: g.seed, stacks: h.start.map(inBB), log };
}
/**
 * How long a bot may think about the next street, in ms, after one that got `iters` rounds in `ms`. The solver stops by the clock, so a slow
 * device would play worse bots: it gets the time that enough rounds take there, at once and not step by step. Enough is 500 rounds where hands
 * are dealt out (flops, and pots with three or more players), and 60 for a turn or river of two: measured on 8 turns with the processor held
 * back six times, 25 rounds were 2.6% of the pot from perfect play in the middle and 13% at worst, 70 rounds 0.3% and 2%.
 */
export function nextPace(ms, { street, many, iters, exploit }) {
  if (!iters) return ms;
  const need = street === 1 || many ? 500 : 60;
  const short = iters < need && !(typeof exploit === "number" && exploit <= GOOD);
  return Math.min(2600, Math.max(550, short ? ms * Math.min(4, Math.max(1.1, need / iters)) : ms * 0.95));
}
const GOOD = 0.005; // share of the pot from perfect play: near enough, however few rounds it took
/** The time for one solve. On a turn with three or more the engine tries its better solver for three times as long first, and nobody waits ten seconds for a bot. */
export const paceFor = (ms, street, many) => (street === 2 && many ? Math.min(ms, 1300) : ms);
/** Ask for one seat's action. Its own two cards are the only hidden thing in the request. */
export const askSeat = (g, seat, kind, ms) => ({ ...publicView(g), do: "decide", seat, cards: names(g.h.holes[seat]), kind, ms });

/* ---------- the spot as the player saw it ---------- */

/** One line per action so far, with the streets marked. */
export function historyLines(h, upto = h.log.length) {
  const nm = SEATS[h.n];
  const out = [];
  let street = 0;
  const mark = (to) => {
    while (street < to) {
      street++;
      out.push(`${STREETS[street]} ${(street === 1 ? h.board.slice(0, 3) : h.board.slice(street + 1, street + 2)).map(pretty).join(" ")}`);
    }
  };
  for (const e of h.log.slice(0, upto)) {
    mark(e.street);
    out.push(actSay(nm[e.p], { ...e, to: inBB(e.to || 0) }));
  }
  if (upto === h.log.length && !h.done) mark(h.street);
  return out;
}

const share = (x, pot) => Math.round((x / pot) * 100);
/** Every action in words, without the name: "opens to 2.5 bb", "limps", "3-bets to 8 bb", "bets 4.5 bb, 50% of the pot". */
export function told(h) {
  let money = sum(h.total) - sum(h.log.map((e) => e.add || 0)); // the blinds
  let raises = 0;
  let limps = 0;
  return h.log.map((e) => {
    const before = money;
    money += e.add || 0;
    const to = `${bb(inBB(e.to || 0))} bb`;
    const all = e.allin ? ", all-in" : "";
    if (e.t === "f") return "folds";
    if (e.t === "x") return "checks";
    if (e.t === "c") return (e.street === 0 && !raises ? (limps++, "limps") : "calls") + all;
    if (e.t === "b") return `bets ${to}${all || `, ${share(e.add, before)}% of the pot`}`;
    if (e.street) return `raises to ${to}${all}`;
    raises++;
    return `${raises === 1 ? (limps ? "raises" : "opens") : `${raises + 1}-bets`} to ${to}${all}`;
  });
}
/** The same words with "you" in front: "opens to 2.5 bb" becomes "open to 2.5 bb". */
export const asYou = (t) => t.replace(/^(\S+?)s\b/, "$1");
export const names2 = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** What happened since the player last acted, in one sentence. Folds are left out: the table shows them. */
export function since(h, hero) {
  const nm = SEATS[h.n];
  const words = told(h);
  const last = h.log.findLastIndex((e) => e.p === hero);
  const acts = h.log.map((e, i) => ({ ...e, say: words[i] })).slice(last + 1);
  const said = [];
  for (const e of acts.filter((x) => x.t !== "f")) {
    const same = said.at(-1);
    if (same && same.say === e.say && same.street === e.street) same.who.push(nm[e.p]);
    else said.push({ say: e.say, street: e.street, who: [nm[e.p]] });
  }
  const line = (l) => l.map((x) => `${names2(x.who)} ${x.who.length > 1 ? asYou(x.say) : x.say}`).join(", ");
  const now = said.filter((x) => x.street === h.street);
  if (now.length) return line(now) + ".";
  if (h.street === 0) return acts.length ? "Everyone before you folds." : "You are first to act.";
  const first = `You are first to act on the ${STREETS[h.street].toLowerCase()}.`;
  return said.length ? `${line(said)}. ${first}` : first;
}

/** How a finished hand came out, in words. `hand(p)` names the cards a seat shows. */
export function outcome(h, hero, hand) {
  const nm = SEATS[h.n];
  const who = (l) => names2([...(l.includes(hero) ? ["you"] : []), ...l.filter((p) => p !== hero).map((p) => nm[p])]);
  const big = (t) => t[0].toUpperCase() + t.slice(1);
  const res = h.result;
  if (!res.showdown) return res.pots[0].winners[0] === hero ? "Everyone else folds. You take the pot." : `${nm[res.pots[0].winners[0]]} takes the pot, nobody calls.`;
  // Side pots won by the same people are one result.
  const won = [];
  for (const q of res.pots) {
    const same = won.at(-1);
    if (same && same.join() === q.winners.join()) continue;
    won.push(q.winners);
  }
  const lines = won.map((l, i) => {
    const what = won.length === 1 ? "" : i === 0 ? " the main pot" : won.length === 2 ? " the side pot" : ` side pot ${i}`;
    if (l.length > 1) return `${big(who(l))} split${what || " the pot"} with ${hand(l[0])}.`;
    return `${l[0] === hero ? "You win" : `${nm[l[0]]} wins`}${what} with ${hand(l[0])}.`;
  });
  const live = alive(h);
  if (won.length === 1 && !won[0].includes(hero) && live.includes(hero)) lines.push(`You have ${hand(hero)}.`);
  else if (won.length === 1 && won[0].length === 1 && live.length === 2 && live.includes(hero)) lines.push(`${nm[live.find((p) => p !== hero)]} has ${hand(live.find((p) => p !== hero))}.`);
  return lines.join(" ");
}

/** How the player entered this hand: {vp: money put in by choice, pf: raised before the flop}. */
export const entered = (h, hero) => {
  const own = h.log.filter((e) => e.p === hero && e.street === 0);
  return { vp: own.some((e) => e.t === "c" || e.t === "r") ? 1 : 0, pf: own.some((e) => e.t === "r") ? 1 : 0 };
};

/** All tables ever played, from the stored sessions' `play` notes. Null before the first hand. */
export function lifetime(sessions) {
  const all = sessions.map((s) => s.play).filter((p) => p?.hands > 0);
  if (!all.length) return null;
  // Older sessions did not keep their swings; 9 bb a hand is typical for no-limit.
  const guess = guessedIn(sessions);
  const lost = (s) => Math.max(0, (s.play.evLost || 0) - sum(judged(s).filter(guess).map((a) => a.l || 0)));
  const t = { hands: sum(all.map((p) => p.hands)), won: sum(all.map((p) => p.won || 0)), sq: sum(all.map((p) => p.sq ?? p.hands * 81)), evLost: sum(sessions.filter((s) => s.play?.hands > 0).map(lost)) };
  return { ...t, ...luck(t) };
}
/** The answers of a session that went into its totals. */
const judged = (s) => (s.hands || []).filter((a) => a?.d === "play" && GRADES[a.g] && counts(a.g));
/** The rules of guessed-answers.js that the totals of a table go by. */
export const CLEAN = 7;
/**
 * The totals of a table saved before the app knew which answers it had graded by a guess (guessed-answers.js), without those answers.
 * They were added up as they came, so the table's own sessions are looked up again: the newest at such a table, as far back as
 * its hands and graded decisions reach. Done once: `clean` is kept with the totals.
 */
export function cleaned(stats, sessions, cfg) {
  if (stats.clean === CLEAN) return stats;
  const guess = guessedIn(sessions);
  const off = stats.clean ? guessedIn(sessions, stats.clean) : () => false; // taken off before
  const s = { ...stats, by: { ...stats.by }, clean: CLEAN };
  let [hands, answers] = [stats.hands, stats.graded];
  for (const x of sessions.filter((q) => q.play && q.play.n === cfg.n && q.play.kind === cfg.kind).sort((a, b) => (b.start || 0) - (a.start || 0))) {
    const l = judged(x).filter((a) => !off(a));
    if ((hands -= x.play.hands || 0) < 0 || (answers -= l.length) < 0) break;
    for (const a of l.filter(guess)) {
      s.graded--;
      s.ungraded++;
      if (!a.s) s.rough = (s.rough || 0) + 1;
      s.evLost = Math.max(0, Math.round((s.evLost - (a.l || 0)) * 1000) / 1000);
      if (s.by[a.g] > 0) s.by[a.g]--;
      if (GRADES[a.g].score < 50) s.mistakes = Math.max(0, s.mistakes - 1);
    }
  }
  if (s.evLost < 0.005) s.evLost = 0;
  return s;
}

/**
 * The decisions most worth another look: graded, not close (those are never called mistakes), the dearest first.
 * `hands` is [{g: {notes}}]; gives [{r, x}].
 */
export const worthALook = (hands, n = 3) => hands.flatMap((r) => r.g.notes.filter((x) => x.state === "graded" && !x.hint && GRADES[x.grade].score < 100).map((x) => ({ r, x })))
  .sort((a, b) => (b.x.loss || 0) - (a.x.loss || 0) || GRADES[a.x.grade].score - GRADES[b.x.grade].score).slice(0, n);

/**
 * What the solver does at a decision, in one sentence. All sizes of a bet count as one kind of play, and one it makes
 * nearly as often is named too: "fold, 51%" alone sounds as if raising were wrong. `say` writes an action.
 */
export function solverDoes(d, say) {
  const parts = byKind(d).map((g) => ({ i: g.i, n: g.all.length, f: g.all.reduce((s, i) => s + d.freq[i], 0) })).sort((a, b) => b.f - a.f);
  const name = (x) => { const t = say(d.acts[x.i]); return t[0].toLowerCase() + t.slice(1) + (x.n > 1 && x.f - d.freq[x.i] >= 0.05 ? " or another size" : ""); };
  if (d.freq.words) return `The solver's main play: ${name(parts[0])}.`;
  if (parts[1]?.f >= 0.15) return `The solver mixes: ${parts.filter((x) => x.f >= 0.15).map((x) => `${name(x)} ${Math.round(x.f * 100)}%`).join(", ")}.`;
  return `The solver's main play: ${name(parts[0])}, ${Math.round(parts[0].f * 100)}% of the time.`;
}

/** The table as a decision object for table.js and the tutor, without any solver answer. */
export function snapshot(h, hero) {
  const l = legal(h);
  const nm = SEATS[h.n];
  return {
    street: h.street, board: [...h.board], pot: inBB(pot(h)), toCall: l && l.seat === hero ? inBB(l.toCall) : 0,
    seats: h.stack.map((x, i) => ({ name: nm[i], stack: inBB(x), bet: inBB(h.bet[i]), folded: h.folded[i], button: i === h.n - 1, hero: i === hero })),
    hero: { seat: hero, cards: [...h.holes[hero]] }, history: historyLines(h),
  };
}

function titleOf(h, hero, upto) {
  const before = h.log.slice(0, upto);
  const pre = before.filter((e) => e.street === 0);
  const raises = pre.filter((e) => e.t === "r").length;
  const up = pre.findIndex((e) => e.t === "r");
  const kind = potName(raises, up > 0 && pre.slice(0, up).some((e) => e.t === "c"));
  const nm = SEATS[h.n];
  const out = new Set(before.filter((e) => e.t === "f").map((e) => e.p));
  const live = nm.map((_, i) => i).filter((i) => !out.has(i));
  return live.length === 2 ? `${nm[hero]} vs ${nm[live.find((i) => i !== hero)]}, ${kind}` : `${nm[hero]}, ${kind}, ${live.length} players`;
}

/**
 * Note one decision of the player just before it is carried out. `did` is the action as a word
 * ("f", "x", "c", "b4.5", "r12"). The answer comes later: `state` is wait, graded or none.
 */
export function note(g, did) {
  const h = g.h;
  const d = snapshot(h, g.hero);
  const at = h.log.length;
  d.title = h.street === 0 ? `${SEATS[h.n][g.hero]} before the flop` : titleOf(h, g.hero, at);
  return { at, street: h.street, did, d, state: "wait", why: "" };
}
/** The player's decisions of a saved hand, noted again by playing it over. `counted` holds the places already counted. */
export function renote(g, counted = []) {
  const h = deal(g.h.start, { deck: [...g.h.holes.flat(), ...g.h.deck], rake: g.h.rake });
  const out = [];
  for (const e of g.h.log) {
    const word = token(e);
    if (e.p === g.hero) out.push({ ...note({ h, hero: g.hero }, word), again: true, counted: counted.includes(h.log.length) });
    act(h, e.to !== undefined && (e.t === "b" || e.t === "r") ? { to: e.to } : e.t);
  }
  return out;
}
const none = (x, why) => Object.assign(x, { state: "none", why });
const say = (t) => ({ t: t[0], to: t.length > 1 ? parseFloat(t.slice(1)) : undefined });
const off = (a, b) => Math.abs(Math.log(a / b));

/** Index of the answer's action closest to a real one, or -1 when nothing is near enough. */
export function closest(acts, did, tol = 0.45) {
  const a = say(did);
  if (a.to === undefined) return acts.findIndex((x) => x.t === a.t);
  let best = -1;
  acts.forEach((x, i) => {
    if (x.to !== undefined && (x.t === "b" || x.t === "r") && off(x.to, a.to) < tol && (best < 0 || off(x.to, a.to) < off(acts[best].to, a.to))) best = i;
  });
  return best;
}
function graded(x, d, i, log = null, { sizes = false } = {}) {
  if (d.street === 3 && log && ledTurn(log)) d.led = true;
  const real = say(x.did);
  const g = sizes ? withFlopSize(d, i, grade(d, i), real.to) : grade(d, i);
  const rare = offLine(d) ? RARE_SAYS : "";
  if (isHint(d)) return Object.assign(x, { state: "graded", d, i, grade: g.grade, loss: null, hint: true, why: HINT_SAY });
  const near = real.to !== undefined && d.acts[i].to !== undefined && off(real.to, d.acts[i].to) > 0.12;
  return Object.assign(x, { state: "graded", d, i, grade: g.grade, loss: g.loss, tied: g.tied, ...(g.several && { several: true }), ...(g.alone && { alone: g.alone }), ...(g.anySize && { anySize: true }), ...(g.under && { under: g.under }), ...(g.wrongSize && { wrongSize: true, size: g.size }), why: rare || (g.several ? SEVERAL_SAY : g.alone ? aloneSay(g.alone) : "") || (isShut(d) ? SHUT_SAY : "") || (unagreed(d, i) ? agreeSay(d) : "") || (turnDoubt(d) ? TURN_SAYS : "") || (near ? `Your size was graded as ${inWords(d.acts[i])}, the nearest one solved.` : "") });
}
const inWords = (a) => (a.allin ? "all-in" : `${Math.round(a.to * 10) / 10} bb`);

/** What a stored attempt keeps. `rg`: a turn or river whose ranges come from a stored flop, `tq`: a river after a turn that leaves no doubt who holds what (guessed-answers.js). Null when there was nothing to grade against. */
export function toAttempt(x, id) {
  return x.state === "graded" ? attempt({ ...x.d, drill: "play" }, x.i, { x: { hand: id, line: x.line, did: x.did, ...(x.street > 1 && !x.hint && { rg: 1 }), ...(x.street === 3 && !x.d.led && { tq: 1 }) }, ...(x.size && sizeKept(x.d, x.i, x)) }) : null;
}

/* ---------- before the flop ---------- */

/**
 * Preflop raise sizes far outside anything trained make the answer worthless ("odd"), except after one very big open ("big"):
 * a hand that folds to the smaller open the charts know folds to this one too.
 */
function oddSize(h, upto) {
  const r = h.log.slice(0, upto).filter((e) => e.street === 0 && e.t === "r").map((e) => e.to);
  if (!r.length) return "";
  const first = h.log.findIndex((e) => e.t === "r");
  const limps = h.log.slice(0, first).filter((e) => e.t === "c").length;
  if (r.some((x, i) => i > 0 && x / r[i - 1] > 13)) return "odd";
  return r[0] <= 700 + 150 * limps ? "" : r.length === 1 ? "big" : "odd";
}
/** From this share of folds on, the chart's answer to a smaller open also settles a much bigger one. */
const SURE_FOLD = 0.85;
/** The charts have one or two raises at each point. A raise further off than closest() allows still says that the player chose to raise. */
const RAISES = 0.85;

/** `preflop` is engine.js's function or one like it. */
export async function gradePreflop(g, x, preflop) {
  const h = g.h;
  const odd = oddSize(h, x.at);
  if (odd === "odd") return none(x, "An unusual raise size came before this, which the charts do not cover.");
  const line = publicLog(h, x.at);
  // An open to 4 or 5 bb has a chart of its own.
  const pf = await openingChart(line, { stacks: h.start.map(inBB) }, say(x.did).to, preflop);
  const k = classOf(...x.d.hero.cards);
  if (!pf.known || !pf.grid?.[k]) return none(x, "This preflop line is too rare for the charts.");
  const d = preflopDecision(pf, line, x.d.hero.cards, { drill: "play", title: x.d.title });
  if (odd && !(d.freq[d.acts.findIndex((a) => a.t === "f")] >= SURE_FOLD)) return none(x, "That raise is much bigger than the ones the charts know. You need a better hand against it than they show, so this is not graded.");
  let i = closest(d.acts, x.did);
  const far = i < 0;
  if (far) i = closest(d.acts, x.did, RAISES);
  if (i < 0 && x.did === "c" && pf.raises === 0) {
    // Open-limping is not in the charts because the solver never does it.
    d.acts = [...d.acts, { t: "c", to: 1 }];
    d.freq = withNever(d.freq);
    d.ev = null; // its price is unknown, so frequency has to decide
    d.openLimp = true;
    i = d.acts.length - 1;
  }
  if (i < 0) return none(x, "The charts have no raise close to the size you chose.");
  if (x.did[0] === "r" && Math.abs(parseFloat(x.did.slice(1)) - (d.acts[i].to ?? 0)) > 0.1) d.opened = parseFloat(x.did.slice(1)); // the size that was really made
  await weigh(d, { stacks: h.start.map(inBB) });
  x.line = line;
  graded(x, d, i);
  if (x.several || x.alone) return x;
  if (d.openLimp) x.why = OPEN_LIMP;
  if (far && i >= 0 && x.did !== "c") x.why = `Your raise to ${inWords(say(x.did))} was graded as ${inWords(d.acts[i])}, the nearest the charts know. That grades the choice to raise, not the size.`;
  return x;
}

/* ---------- stored flops ---------- */

const PERMS = [];
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) if (new Set([a, b, c]).size === 3) PERMS.push([a, b, c, 6 - a - b - c]);
const swap = (c, m) => (c & ~3) | m[c & 3];

/** From here on the charts answer an open as a big one (4.2 bb, not 2.5). */
const BIG_OPEN = 3.6;
/** The same after a limp, where the two sizes are 3.5 or 4.2 bb and 5.4. */
const BIG_OVER_LIMP = 4.8;
/**
 * Find a stored flop with the same preflop line and the same board up to a change of suits. Most of the library seats six: at a
 * bigger table it fits once the seats before the lojack have folded, and `seats` are those of the real table. Pots that the
 * seat before the lojack opened are stored for a table of eight (`players`), and serve one of seven in the same way.
 *
 * Two pots fit that are not quite the same. The charts have one range for a lone limper, from whatever seat, and one for the big
 * blind behind them. And every open to 3.6 bb or more is read by the chart for big ones, so the ranges stay and only the pot and
 * the stacks differ; `near` then says so in words. Measured on three flops, opens to 4, 6 and 7 bb by a solution for 5, and
 * 200 bb by one for 100: see the report in HANDOFF.md, "Nearly the same pot".
 */
export function matchFlop(h, index) {
  if (h.n < 6 || h.board.length < 3 || alive(h).length > 2 && h.street > 1) return null;
  const all = h.log.filter((e) => e.street === 0).map(token);
  const live = [...Array(h.n).keys()].filter((p) => !h.log.some((e) => e.street === 0 && e.p === p && e.t === "f"));
  if (live.length !== 2) return null;
  const limped = (l) => l.filter((t) => t !== "f").join() === "c,x" && l.at(-1) === "x";
  const lone = live[0] === 1 && limped(all);
  const put = Math.min(...live.map((p) => h.log.filter((e) => e.street === 0 && e.p === p).at(-1)?.to ?? 100));
  const behind = Math.min(...live.map((p) => h.start[p])) - put;
  let second = null; // the very pot goes first
  for (const e of index) {
    let near = "";
    const pre = seatedAt(all, h.n, e.players);
    if (!(lone && e.seats[0] === 1 && limped(e.line))) {
      if (!pre || e.seats.some((s, i) => s !== (live[i] < 2 ? live[i] : live[i] - h.n + (e.players || 6))) || e.line.length !== pre.length) continue;
      const size = (t) => parseFloat(t.slice(1));
      const ups = e.line.filter((t) => t[0] === "r").length;
      const big = e.line.find((t) => t !== "f") === "c" ? BIG_OVER_LIMP : BIG_OPEN;
      const wide = (t, u) => ups === 1 && size(t) >= big && size(u) >= big && off(size(t), size(u)) < 0.36;
      if (!e.line.every((t, i) => t[0] === pre[i][0] && (t.length === 1 || off(size(t), size(pre[i])) < 0.13 || wide(t, pre[i])))) continue;
      const i = e.line.findIndex((t) => t[0] === "r");
      if (i >= 0 && off(size(e.line[i]), size(pre[i])) >= 0.13) near = `a raise to ${bb(size(e.line[i]))} bb`;
    }
    const deep = off(e.stack, inBB(behind)) > 0.16;
    // Deeper is fine up to twice the stack where the pot is small against it; shorter stacks get all in where these do not.
    if (deep && !((lone || e.line.some((t) => t[0] === "r" && parseFloat(t.slice(1)) >= BIG_OPEN)) && e.stack / e.pot > 6 && inBB(behind) > e.stack && inBB(behind) < e.stack * 2.1)) continue;
    if (deep) near = [near, `${bb(Math.round(e.stack))} bb behind`].filter(Boolean).join(" and ");
    const want = parse(e.board);
    const map = PERMS.find((m) => h.board.slice(0, 3).every((c) => want.includes(swap(c, m))));
    if (!map) continue;
    const m = { entry: e, map, back: [0, 1, 2, 3].map((s) => map.indexOf(s)), seats: live, ...(near && { near }) };
    if (!near) return m;
    second ??= m;
  }
  return second;
}

/** Follow the real flop betting through a stored tree. Null once a size is too far from any stored one. */
export async function walkFlop(h, m, tree, upto = h.log.length) {
  const steps = [];
  let v = await tree.node([]);
  const scale = inBB(pot({ total: h.total.map((_, p) => h.log.filter((e) => e.street === 0 && e.p === p).at(-1)?.to ?? (p === 0 ? 50 : p === 1 ? 100 : 0)) })) / v.pot;
  const seen = [];
  for (const [k, e] of h.log.slice(0, upto).entries()) {
    if (e.street !== 1) continue;
    const t = token(e);
    const i = closest(v.acts, t.length > 1 ? t[0] + inBB(e.to) / scale : t, 0.3);
    if (i < 0) return null;
    seen.push({ k, v, i, steps: [...steps] });
    if (v.next(i) !== "node") return { v: null, last: { v, i }, seen, scale };
    steps.push(i);
    v = await tree.node(steps);
  }
  return { v, seen, scale };
}

/** A bot's action from a stored flop: its own hand's strategy. Null when its hand is not in there. */
export function flopAction(w, m, hole) {
  const f = w.v?.at(combo(swap(hole[0], m.map), swap(hole[1], m.map)))?.freq;
  if (!f) return null;
  const keep = f.map((x) => (x < 0.03 ? 0 : x));
  let t = Math.random() * sum(keep);
  const i = Math.max(0, keep.findIndex((x) => (t -= x) < 0));
  const a = w.v.acts[i];
  return a.allin ? "r9999" : a.to === undefined ? a.t : a.t + Math.round(a.to * w.scale * 100) / 100;
}

const turned = (r, m) => {
  const out = new Float32Array(1326);
  r.forEach((x, c) => x && (out[combo(swap(COMBOS[c][0], m.back), swap(COMBOS[c][1], m.back))] = x));
  return out;
};
/** Both ranges after the flop betting, by seat, for following the rest of the hand. */
export function libraryRanges(w, m) {
  if (!w?.last) return null;
  const r = w.last.v.reachAfter(w.last.i);
  const top = r.map((x) => Math.max(...x));
  if (!top.every((x) => x > 0)) return null;
  // A little of everything the flop solution allows stays in, since people stray from it.
  return Object.fromEntries(m.seats.map((p, k) => [p, [...turned(r[k], m)].map((x, c) => [c, Math.round((x / top[k]) * 1e4) / 1e4]).filter((x) => x[1] > 0.002)]));
}

export function gradeFlop(g, x, w, m, NodeView) {
  const at = w?.seen.find((s) => s.k === x.at);
  if (!at) return none(x, "The bet sizes on this flop are too far from the stored solution.");
  const v = at.v;
  const h = v.at(combo(...x.d.hero.cards.map((c) => swap(c, m.map))));
  if (!h) return none(x, "The solver never gets to this flop with your hand.");
  // The stored pot may be a little smaller or larger than the real one: bets and values are told in the real money.
  const real = (y) => Math.round(y * w.scale * 100) / 100;
  const most = Math.min(...m.seats.map((p) => x.d.seats[p].stack + x.d.seats[p].bet));
  const acts = v.acts.map((a) => (a.to === undefined ? a : { ...a, to: a.allin ? most : real(a.to) }));
  const hands = new Map([...v.hands].map(([c, y]) => [combo(swap(COMBOS[c][0], m.back), swap(COMBOS[c][1], m.back)), { ...y, ev: y.ev.map(real) }]));
  const view = new NodeView({ ...v, acts, pot: real(v.pot), stacks: v.stacks.map(real), bets: v.bets.map(real), board: x.d.board, reach: v.reach.map((r) => turned(r, m)), hands });
  const d = { ...x.d, kind: "postflop", drill: "play", key: `play-${m.entry.id}|${at.steps.join(".")}`, acts, freq: h.freq, ev: h.ev.map(real), view };
  graded(x, d, at.i, null, { sizes: !m.near }); // a flop of another pot is close, not exact: no word on the size
  if (m.near) x.why = [x.why, `Judged by a flop solved for ${m.near}, with the same ranges. That is close, not exact.`].filter(Boolean).join(" ");
  return x;
}

/* ---------- turns and rivers, solved in the background ---------- */

/** Whether a fresh solve can start here: turn or river, two players, the player one of them. */
export const canSolve = (g) => !g.h.done && g.h.street >= 2 && alive(g.h).length === 2 && !g.h.folded[g.hero];

/** Whether somebody's range after the flop is a guess, since the charts have no answer for how they got there. Such a spot is not graded. */
export async function guessedPot(h, preflop) {
  const seats = await guessed(h.log.filter((e) => e.street === 0).map(token), { stacks: h.start.map(inBB) }, preflop).catch(() => new Set());
  return seats.size > 0;
}
/** The note about raise sizes before the flop that the solver does not know (engine.sizeDoubt). The ranges after the flop come from the same charts, so it goes for every street. */
export async function sizeStory(h, preflop) {
  return (await sizeDoubt(h.log.filter((e) => e.street === 0).map(token), { stacks: h.start.map(inBB) }, preflop).catch(() => null))?.text || "";
}
/** Say it with a graded decision after the flop too, once. */
export function withDoubt(x, text) {
  if (!text || !x.street || x.state !== "graded" || x.d.doubt) return x;
  x.d.doubt = text;
  return Object.assign(x, { why: [x.why, text].filter(Boolean).join(" ") });
}
export const GUESSED = "The charts have no good answer for the betting before the flop in this hand, so the ranges are a guess and this is not graded.";

/** The spot to solve, taken when it begins. `ranges` is the engine's answer to do:"ranges". */
export function startSpot(g, ranges) {
  const h = g.h;
  const seats = alive(h);
  const bets = seats.map((p) => h.bet[p]);
  return {
    street: h.street, from: h.log.length, seats, known: !!g.known, later: !!g.lib?.tree?.agreed, // `known`: the ranges come from a stored flop. Else nothing is graded by them (HINT_SAY). `later`: from one after which nothing is graded (agree.js)
    req: {
      op: "table", do: "review", board: names(h.board), pot: inBB(pot(h) - sum(bets)), stacks: seats.map((p) => inBB(h.stack[p])), bets: bets.map(inBB),
      toAct: seats.indexOf(h.toAct), raises: h.raises, ranges: seats.map((p) => ranges[p]), hero: seats.indexOf(g.hero), cards: names(h.holes[g.hero]),
    },
  };
}

/**
 * How seldom the line up to each of the player's decisions is taken: the smallest share of a range that took any action on the way,
 * as Tree says it with `rare`. `nodes` are the decisions the engine read out, with both ranges as weights.
 */
export function rarity(nodes, foe) {
  const all = (l) => sum(l.map((x) => x[1]));
  let least = 1;
  let their = foe;
  return nodes.map((n, k) => {
    const last = nodes[k - 1];
    if (last) least = Math.min(least, sum(last.hands.map(([, w, f]) => w * f[last.chosen])) / (all(last.hands) || 1));
    if (their) least = Math.min(least, all(n.foe) / (their || 1));
    their = all(n.foe);
    return least;
  });
}
/** What the opponent's range weighs when the engine begins with it: without the board's cards and the hands it leaves out (trim() in table.rs). */
export function weighed(range, board, keep) {
  const dead = new Set(board);
  const w = range.filter(([, x]) => x > 0);
  const top = Math.max(...w.map((x) => x[1]), 0);
  const cut = Math.max(top * 0.02, Math.min([...w].sort((a, b) => b[1] - a[1])[keep]?.[1] ?? 0, top * 0.12));
  return sum(w.filter(([c, x]) => x >= cut && !COMBOS[c].some((y) => dead.has(y))).map((x) => x[1]));
}

/** Grade every decision the player made in a spot. `solve` runs the request. */
export async function gradeSpot(g, spot, notes, solve, NodeView) {
  const mine = notes.filter((x) => x.street === spot.street && x.at >= spot.from && x.state === "wait");
  if (!mine.length) return;
  const h = g.h;
  const line = h.log.slice(spot.from).filter((e) => e.street === spot.street).map(token);
  let r;
  try {
    r = await solve({ ...spot.req, line });
  } catch {
    mine.forEach((x) => none(x, "The solver could not finish this spot."));
    return;
  }
  const me = spot.req.hero;
  const nodes = r.nodes || [];
  const rare = rarity(nodes, weighed(spot.req.ranges[1 - me], parse(spot.req.board), spot.street === 2 ? 420 : 900));
  for (const x of mine) {
    const n = r.nodes.find((q) => q.at === x.at - spot.from);
    const own = n?.hands.find((q) => q[0] === combo(...x.d.hero.cards));
    if (!own) none(x, "This line was too rare to solve.");
    else if (r.exploit > 0.03) none(x, "The solver ran out of time before the answer was exact enough.");
    else {
      const s = x.d.seats;
      const reach = [new Float32Array(1326), new Float32Array(1326)];
      n.hands.forEach(([c, w]) => (reach[me][c] = w));
      n.foe.forEach(([c, w]) => (reach[1 - me][c] = w));
      const bets = spot.seats.map((p) => s[p].bet);
      const stacks = spot.seats.map((p) => s[p].stack);
      const acts = n.acts.map((a) => ({ ...a, allin: a.to !== undefined && a.to >= Math.min(bets[0] + stacks[0], bets[1] + stacks[1]) - 0.011 || undefined }));
      const view = new NodeView({
        player: me, street: spot.street, board: x.d.board, pot: x.d.pot, bets, stacks, reach, acts,
        hands: new Map(n.hands.map(([c, , freq, ev]) => [c, { freq, ev }])), source: "live", exploit: r.exploit, rare: rare[nodes.indexOf(n)], hint: !spot.known || undefined, ungraded: (spot.later && "later") || undefined,
      });
      const d = { ...x.d, kind: "postflop", drill: "play", key: `play|${names(x.d.board)}`, acts, freq: own[2], ev: own[3], view };
      graded(x, d, n.chosen, h.log.slice(0, x.at));
    }
  }
}

/** The same for three or more players, from the beginning of a turn or river on. */
export const canCrowd = (g) => !g.h.done && g.h.street >= 2 && alive(g.h).length > 2 && !g.h.folded[g.hero] && !g.h.log.some((e) => e.street === g.h.street) && alive(g.h).filter((p) => g.h.stack[p] > 0).length > 1;

export function startCrowd(g, ranges) {
  const h = g.h;
  const seats = alive(h);
  const last = h.log.findLast((e) => e.street === h.street - 1 && (e.t === "b" || e.t === "r"));
  const me = combo(...h.holes[g.hero]);
  // The player's real hand is always in the range, or there would be nothing to say about it.
  const own = (l) => (l.some(([c, w]) => c === me && w > 0.05) ? l : [...l.filter(([c]) => c !== me), [me, 0.05 * Math.max(...l.map((x) => x[1]), 0) || 1]]);
  return {
    crowd: true, street: h.street, from: h.log.length, seats, known: !!g.known,
    req: {
      op: "multi", board: names(h.board), pot: inBB(pot(h)), agg: last && seats.includes(last.p) ? seats.indexOf(last.p) : undefined,
      seats: seats.map((p) => ({ stack: inBB(h.stack[p]), in: inBB(h.total[p]), range: p === g.hero ? own(ranges[p]) : ranges[p] })),
    },
  };
}

/** The same as HINT_SAY for three and more players. Nothing is solved for them then, since no grade could come of it. */
export const CROWD_HINT = "Not graded: with three or more players in, who holds what after the flop is only an estimate here.";
/** Why nothing is graded where the table DOUBT (multiway-lib.js) has no line for so many players. */
export const TOO_MANY = "Not graded: with this many players in, our solution is too rough to call a single play right or wrong.";
/**
 * Grade the decisions made in such a spot. `call` asks the engine; `ms` is the longest it may solve. Nothing is graded unless the
 * engine calls the solve settled (SETTLED in engine/src/crowd.rs).
 */
export async function gradeCrowd(g, spot, notes, call, ms) {
  const mine = notes.filter((x) => x.street === spot.street && x.at >= spot.from && x.state === "wait");
  if (!mine.length) return;
  const all = (why) => mine.forEach((x) => none(x, why));
  if (!spot.known) return all(CROWD_HINT); // no flop of three players is stored for the table to go by, so for now this is always so
  if (doubtOf(spot.street, spot.seats.length, true) === null) return all(notYet(spot.street, spot.seats.length, true) || TOO_MANY); // nothing would be graded, so nothing is solved
  const line = g.h.log.slice(spot.from).filter((e) => e.street === spot.street).map(token).map(say);
  let pot;
  try {
    await call({ ...spot.req, line, over: true });
    const t0 = performance.now();
    let p;
    do p = await call({ op: "multiMore", ms: SLICE });
    while (!p.settled && performance.now() - t0 < ms);
    if (!p.settled) return all("Not graded: with three or more players in, this device did not get far enough for a fair answer.");
    const r = await call({ op: "multiStreet" });
    pot = Pot.alone(spot.seats.map((q) => SEATS[g.h.n][q]), r, bytes(r.data));
  } catch {
    return all("The solver could not finish this spot.");
  }
  const { sound, voice } = await import("./multiway.js");
  for (const x of mine) {
    let v = pot.node(0);
    const step = (a) => v.acts.findIndex((y) => y.t === a.t && (a.to === undefined || Math.abs(y.to - a.to) < 0.011));
    for (const a of line.slice(0, x.at - spot.from)) v = v && pot.node(0, [...v.path, step(a)]);
    const own = v?.at(combo(...x.d.hero.cards));
    const i = v ? step(line[x.at - spot.from]) : -1;
    if (!own || i < 0) none(x, "The solver would not get here with your hand, so it has no opinion.");
    else if (!sound(v, own)) none(x, "Not graded: the values of your choices are too uncertain here.");
    else {
      const d = { ...x.d, kind: "postflop", drill: "play", key: `play|${names(x.d.board)}`, acts: v.acts, freq: own.freq, ev: own.ev, limits: own.ev.map((_, k) => v.margin(own, k)), usual: v.usual?.(own), open: v.open, view: null, eq: null };
      d.multi = voice(d, v, own);
      graded(x, d, i);
    }
  }
}

/** Mark what no trustworthy answer exists for. */
export function markRest(notes, wasMulti) {
  for (const x of notes) {
    if (x.state !== "wait") continue;
    none(x, wasMulti(x) ? x.street === 1 ? "Three or more players saw this flop. That takes a computer far too long to solve while you play." : x.again ? "The page was opened again before this street was solved." : "Three or more players were in, and this spot could not be solved." : x.again && x.street > 1 ? "The page was opened again before this street was solved." : x.street === 1 ? "This flop is not in the solved library." : "Not solved.");
  }
}

/* ---------- results ---------- */

/** Results so far with an honest range: how far luck alone moves a sample this size. */
export function luck({ hands, won, sq }) {
  if (!hands) return null;
  const mean = won / hands;
  const seen = hands > 1 ? Math.sqrt(Math.max(0, sq / hands - mean * mean)) : 0;
  // Short samples understate how wild poker is; 9 bb a hand is typical for no-limit.
  const dev = Math.max(hands < 200 ? 9 : 5, seen);
  return { rate: mean * 100, swing: (1.96 * dev * 100) / Math.sqrt(hands) };
}
