// Tables of seven and eight: whether the charts are really trained for them, and every situation before the flop at a table
// of n. The first part asks the charts themselves, so nothing has to be switched on by hand when trained ones arrive.
//
//   borrowed(n, stack)  the charts for n seats only repeat the six-seat ones
//   bigTables()         resolves to true once seven and eight seats have answers of their own; `bigNow()` is what is known so far
//   seatsFor()          how many seats a practice run is dealt: the player's table (setup.js), or what they picked for this visit
//   linesOf(n)          [{spot, n, hero, villain, line, w}], seats counted in the order they act, "R" for a raise
//   looseThreeBets()    are 3-bets from the blinds called with too many hands: measured (trainer/threebets.mjs), true until then; `looseNow()`
//   preKey, readPreKey  the name of a spot before the flop: "pf|f f r2.5", with "|40" for stacks and "|100|8" for a bigger table
import { preflop } from "./engine.js";
import { SEATS, order, preKey, readPreKey } from "./model.js";
import * as store from "./store.js";

export const MOST = 8;

/* ---------- are the charts trained for it ---------- */

/** Whether a bigger table only borrows the answers of a smaller one: then its first two seats open exactly alike. */
export async function borrowed(n, stack = 100, ask = preflop) {
  if (n <= 6) return false;
  const [a, b] = await Promise.all([[], ["f"]].map((l) => ask(l, { players: n, stack })));
  return !a.grid || !b.grid || a.grid.every((q, k) => String(q) === String(b.grid[k]));
}
export const BORROWED = "The solver was not trained at this table size yet and borrows its 6-max answers. With everyone before the lojack folding they fit; seats before the lojack should play tighter than shown.";

let big;
let now; // undefined until the charts have been asked
/** Both bigger tables or neither: a chart for eight that is trained and one for seven that is not would be a broken file. */
export const bigTables = () => (big ??= Promise.all([borrowed(7), borrowed(8)]).then((l) => (now = !l.some(Boolean)), (e) => {
  big = undefined; // the engine did not start: ask again next time
  throw e;
}));
export const bigNow = () => now;

/* ---------- seats at a practice table ---------- */

let run = null; // picked for this visit
export const pickSeats = (n) => (run = n);
/** What the player asked for, whether or not the charts can follow. */
export const wantedSeats = () => run ?? Math.min(MOST, Math.max(6, store.get("meta", "settings")?.seats || 6));
export const seatsFor = async () => (wantedSeats() > 6 && (await bigTables().catch(() => false)) ? wantedSeats() : 6);

/* ---------- names ---------- */

/** Seats in the order they act before the flop. */
export const acting = (n) => order(n).map((s) => SEATS[n][s]);
export { preKey, readPreKey };
/** What the engine wants to know besides the line. */
export const preOpt = (stack = 100, n = 6) => ({ ...(stack !== 100 && { stack }), ...(n !== 6 && { players: n }) });

/* ---------- every situation before the flop ---------- */

const R = "R"; // a raise, sized when the line is built
const f = (n) => Array(Math.max(0, n)).fill("f");
/** Every way to choose k of a list, in order. */
const choose = (l, k) => (!k ? [[]] : l.flatMap((x, i) => choose(l.slice(i + 1), k - 1).map((r) => [x, ...r])));
/** Folds up to seat `to`, except what `did` says of a seat. */
const story = (to, did) => Array.from({ length: to }, (_, i) => did[i] || "f");

function six() {
  const out = [];
  const put = (spot, hero, villain, line, w = 1) => out.push({ spot, n: 6, hero, villain, line, w });
  for (let i = 0; i < 5; i++) put("rfi", i, null, f(i));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 6; j++) {
    raises(put, 6, i, j);
    put("vs_limp", j, i, [...f(i), "c", ...f(j - i - 1)]);
    for (let k = i + 1; k < j; k++) {
      put("squeeze", j, i, [...f(i), R, ...f(k - i - 1), "c", ...f(j - k - 1)]);
      put("vs_limp", j, i, [...f(i), "c", ...f(k - i - 1), "c", ...f(j - k - 1)], 0.35);
    }
  }
  blinds(put, 6);
  return out;
}
function raises(put, n, i, j) {
  const open = [...f(i), R, ...f(j - i - 1)];
  const three = [...open, R, ...f(n - 1 - j)];
  put("vs_open", j, i, open);
  put("vs_3bet", i, j, three);
  put("vs_4bet", j, i, [...three, R]);
}
function blinds(put, n) {
  const [s, b, l] = [n - 2, n - 1, f(n - 2)];
  put("bvb", s, b, l, 2);
  put("bvb", b, s, [...l, "c"], 2);
  put("bvb", b, s, [...l, R], 3);
  put("bvb", s, b, [...l, "c", R], 1.5);
  put("bvb", s, b, [...l, R, R], 1.5);
  put("bvb", b, s, [...l, "c", R, R], 0.4);
  put("bvb", b, s, [...l, R, R, R], 0.7);
}
/** How often spots with so many limpers or callers are dealt, in a mixed drill. Our choice, so that all of them come up; not a count from real games. */
const LIMPERS = [0, 1, 1, 0.6, 0.35, 0.15];
const CALLERS = [0, 1, 0.6, 0.3, 0.1];
/** At seven and eight seats crowds are common, so they are dealt too: up to five limpers and up to four callers. */
function many(n) {
  const out = [];
  const put = (spot, hero, villain, line, w = 1, more) => out.push({ spot, n, hero, villain, line, w, ...more });
  for (let i = 0; i < n - 1; i++) put("rfi", i, null, f(i));
  for (let j = 1; j < n; j++) {
    const late = j / (n - 1); // later seats meet limpers and callers more often
    for (let i = 0; i < Math.min(j, n - 2); i++) raises(put, n, i, j);
    // The small blind limps along behind others, but its own limp is blind against blind.
    const sets = (k) => choose([...Array(j).keys()], k).filter((x) => x[0] < n - 2);
    for (let k = 1; k <= 5; k++) {
      const l = sets(k);
      for (const x of l) put("vs_limp", j, x[0], story(j, Object.fromEntries(x.map((s) => [s, "c"]))), (4 * LIMPERS[k] * late) / l.length, { limpers: k });
    }
    for (let k = 1; k <= 4; k++) {
      const l = sets(k + 1);
      for (const x of l) put("squeeze", j, x[0], story(j, Object.fromEntries(x.map((s, q) => [s, q ? "c" : R]))), (4 * CALLERS[k] * late) / l.length, { callers: k });
    }
    // One or two limpers and a raise in front: somebody else isolates.
    for (let k = 1; k <= 2; k++) {
      const l = sets(k + 1);
      for (const x of l) put("vs_iso", j, x[k], story(j, Object.fromEntries(x.map((s, q) => [s, q < k ? "c" : R]))), (2 * late) / l.length, { limpers: k });
    }
  }
  blinds(put, n);
  return out;
}
const lines = new Map();
export function linesOf(n) {
  if (!lines.has(n)) lines.set(n, n === 6 ? six() : many(n));
  return lines.get(n);
}

/** Does a line have a 3-bet from a blind? */
export function blindThreeBet(line, n = 6) {
  const out = new Set();
  let s = 2 % n;
  let ups = 0;
  for (const t of line) {
    while (out.has(s)) s = (s + 1) % n;
    if (t === "f") out.add(s);
    if (/^(r|a|R)/.test(t) && ++ups === 2) return s < 2;
    s = (s + 1) % n;
  }
  return false;
}

/* ---------- are such pots to be trusted ---------- */

/** What the button and the cutoff answer to a 3-bet from each blind, at six and eight seats. ask(line, {players}). */
export async function blindAnswers(ask = preflop) {
  const out = [];
  const size = async (line, players) => {
    const pf = await ask(line, { players });
    const list = (pf.acts || []).map((a, i) => [a, sum(pf.grid.map((q) => q?.[i] || 0))]).filter(([a]) => a.t === "r" && !a.allin);
    return list.length ? "r" + list.sort((a, b) => b[1] - a[1])[0][0].to : null; // the size it uses most
  };
  for (const n of [6, 8]) for (const after of [1, 2]) for (const blind of [0, 1]) {
    const first = Array(n - 2 - after).fill("f");
    const open = await size(first, n);
    const line = [...first, open, ...Array(after - 1 + blind).fill("f")];
    const up = open && (await size(line, n));
    if (!up) continue;
    line.push(up, ...Array(1 - blind).fill("f"));
    const pf = await ask(line, { players: n });
    if (pf.known && pf.grid) out.push({ pf, line, players: n, blind, short: `${after}${blind}`, name: `${SEATS[n][pf.seat]} vs ${SEATS[n][blind]}, ${n} seats` });
  }
  return out;
}
const sum = (l) => l.reduce((a, b) => a + b, 0);
/** A name for these answers, so that a measurement made on other charts is not taken for one of these. */
export async function printOf(ask = preflop) {
  let h = 2166136261;
  for (const { line, pf } of await blindAnswers(ask)) for (const c of `${line.join(" ")}|${pf.grid.map((q) => (q ? q.map((x) => Math.round(x * 100)).join() : "")).join(";")}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36);
}
let loose = true; // until measured: rather one warning too many
let asked;
/** Are pots with a 3-bet from a blind called with too many hands? Measured by trainer/threebets.mjs on these very charts, else taken for true. */
export const looseThreeBets = () => (asked ??= fetch(new URL("../data/threebets.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => (loose = !(m && m.loose === false && m.charts === (await printOf()))))
  .catch(() => ((asked = undefined), (loose = true))));
/** What is known of it so far. */
export const looseNow = () => loose;
/** Is this a line whose numbers are to be taken loosely? */
export const loosely = (line, n = 6) => loose && blindThreeBet(line, n);
