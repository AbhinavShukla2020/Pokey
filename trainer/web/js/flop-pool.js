// Flops by name: any two seats, any pot, any board, from the library or solved on this device.
//
// What a device solves is used only where menu.js allows it, which it does not today: Practice deals from stored flops alone, and what earlier
// versions solved here stays on the device without being shown or graded by.
//
// A solved flop is kept in the layout of the library's own files, on the device where that is allowed and in memory
// otherwise, so the next visit has flops at once. The same flop in other suits is the same problem, which gives
// new cards without new work.
//
//   entry   as in the library's index, plus {live: true, depth}. Its id names it completely:
//           "f:f-f-f-r2.5-f-c:100:Kd8c5h" is the line before the flop, the starting stack and the board.
//   flopOf(id)        the entry behind an id, from the library, this pool or worked out from the id
//   openBook(entry)   the Tree of an entry (tree.js); fails with "unsolved" when nobody has solved it yet or its file cannot be loaded
//   solveFlop(entry)  solve and keep it
//   kept()            what is on hand
import { sum } from "./util.js";
import { CLASS, COMBOS, classOf, combo, name, parse } from "./cards.js";
import { isAggro, seatedAt, seatsOf as namesOf } from "./model.js";
import { preflop } from "./engine.js";
import { blindThreeBet } from "./seats.js";
import { Tree, openFlop } from "./tree.js";
import { GONE, deviceFlops, noFlop, recorded, simplified } from "./menu.js";

const MOST = 48; // flops kept on the device
/** A solution further than this from perfect play is thrown away: no answer could be graded fairly by it. */
export const WORST = 0.03;
/**
 * Where a flop solved here stops. The margin of its answers (SPREAD in model.js) was fitted at this target and holds for no other: solved
 * on to 0.15% with the same factor, 6.9% of all answers were right ones marked wrong, against 1.4% (19 flops, 316 questions), because
 * the error of a single answer hardly shrinks with the distance reported. Change one only together with the other, measured again.
 */
export const LIMIT = { target: 0.005, maxMs: 60000 };
const POT = ["limped pot", "raised pot", "3-bet pot", "4-bet pot"];
const optOf = (depth, players = 6) => ({ ...(depth !== 100 && { stack: depth }), ...(players !== 6 && { players }) });
/** Options for preflop() at the table and stacks of an entry. */
export const optAt = (e) => optOf(depthOf(e), e.players);
/**
 * One raise to 2.5 bb, all others fold and the big blind calls, 100 bb deep: how it went and what everybody has left, as preflop() says it, but without the charts, which take long to come on a
 * slow line. Every hand solved ahead begins so. {log, seats}, or null for any other line. No size in it is one the strategy was not trained on (sizeNote() in engine.js).
 * test/practice/plain-line.test.mjs holds it against the engine.
 */
export function plainLine(e) {
  const n = e.players || 6;
  const line = e.line.map(String);
  const at = line.indexOf("r2.5");
  if (depthOf(e) !== 100 || line.length !== n || at < 0 || at > n - 3 || line.at(-1) !== "c" || line.some((t, i) => i !== at && i < n - 1 && t !== "f")) return null;
  const seat = (i) => (i + 2) % n; // the seats count from the small blind, and who comes after the big blind begins
  return {
    log: line.map((t, i) => ({ seat: seat(i), a: t === "f" ? { t: "f" } : t === "c" ? { t: "c", to: 2.5 } : { allin: false, t: "r", to: 2.5 } })),
    seats: Array.from({ length: n }, (_, i) => ({ stack: i === 0 ? 99.5 : i === 1 || i === seat(at) ? 97.5 : 100 })),
  };
}

/* ---------- how often a flop comes ---------- */

const kindOf = (board) => {
  const cards = parse(board);
  return `${new Set(cards.map((c) => c & 3)).size}${new Set(cards.map((c) => c >> 2)).size}`;
};
/**
 * One of these flops of one kind of pot, each about as often as real cards bring one like it: by the share the library's list gives it (`w`, worked out in
 * flop-set.mjs), and not evenly, since some kinds were solved far more often than they come. `of(x)` is the entry of x. Where the flop drawn is not
 * `fresh(x)`, a fresh one with as many suits and ranks takes its place, then any fresh one, then one seen before. A flop without a share comes only when
 * there is nothing else.
 */
export function byShare(list, { of = (x) => x, fresh = () => true, random = Math.random } = {}) {
  const w = (x) => of(x).w || 0;
  const real = list.filter((x) => w(x) > 0);
  const one = (l) => {
    let t = random() * sum(l.map(w));
    return l.find((x) => (t -= w(x)) < 0) || l.at(-1);
  };
  if (!real.length) {
    const l = list.filter(fresh);
    return (l.length ? l : list)[Math.floor(random() * (l.length || list.length))];
  }
  const x = one(real);
  if (fresh(x)) return x;
  const left = real.filter(fresh);
  const same = left.filter((y) => kindOf(of(y).board) === kindOf(of(x).board));
  return same.length ? one(same) : left.length ? one(left) : x;
}

/* ---------- who plays whom ---------- */

// [match, line before the flop, how often it comes up]. R is the solver's own raise size. Shares of all hands for the
// raised pots are those in BACKLOG.md; the others are our estimate.
const LINES = [
  ["btn-bb", "f f f R f c", 4.9], ["sb-bb", "f f f f R c", 4.1], ["co-bb", "f f R f f c", 4.4], ["hj-bb", "f R f f f c", 5.1], ["utg-bb", "R f f f f c", 4.4],
  ["co-btn", "f f R c f f", 0.8], ["hj-btn", "f R f c f f", 0.7], ["utg-btn", "R f f c f f", 0.7], ["hj-co", "f R c f f f", 0.5], ["utg-co", "R f c f f f", 0.5], ["utg-hj", "R c f f f f", 0.4],
  ["sb-bb-limp", "f f f f c x", 2],
  ["btn-co3", "f f R R f f c", 0.55], ["btn-hj3", "f R f R f f c", 0.35], ["btn-utg3", "R f f R f f c", 0.3], ["co-hj3", "f R R f f f c", 0.25],
  ["sb-btn3", "f f f R R f c", 0.7], ["bb-btn3", "f f f R f R c", 0.6], ["bb-sb3", "f f f f R R c", 0.45], ["sb-co3", "f f R f R f c", 0.35], ["bb-co3", "f f R f f R c", 0.3],
  ["co-btn4", "f f R R f f R c", 0.12],
];
// Pots with a 3-bet from a blind (`wide`) may reach the flop with too many hands for the caller, which is not settled: loosely() in seats.js knows.
export { blindThreeBet };
/** Seats left after a line: [out of position, in position]. */
function seatsOf(line) {
  const out = new Set();
  let s = 2;
  for (const t of line) {
    while (out.has(s)) s = (s + 1) % 6;
    if (t === "f") out.add(s);
    s = (s + 1) % 6;
  }
  return [0, 1, 2, 3, 4, 5].filter((x) => !out.has(x));
}
export const MATCHUPS = LINES.map(([match, l, w]) => {
  const plan = l.split(" ");
  return { match, plan, w, seats: seatsOf(plan), pot_type: POT[plan.filter((t) => t === "R").length], wide: blindThreeBet(plan) };
});

const sized = new Map();
/** The size of the open in a line, 0 where somebody limped or nobody raised. */
export const openOf = (line) => {
  const t = line.find((x) => x !== "f") || "";
  return /^r[\d.]+$/.test(t) ? parseFloat(t.slice(1)) : 0;
};
/** Is it one of the big opens of live tables? The charts answer those by a chart of their own. */
export const bigOpen = (line) => openOf(line) >= 3.6;
/**
 * The line of a matchup with the raises the solver makes at this depth, or with an open to `to`. Null when the pot cannot come about.
 */
export function lineFor(m, depth = 100, to = 0) {
  const k = `${m.match}|${depth}|${to}`;
  if (!sized.has(k)) {
    const p = (async () => {
      const line = [];
      for (const t of m.plan) {
        if (t !== "R") {
          line.push(t);
          continue;
        }
        if (to && !line.some((x) => x !== "f")) {
          line.push("r" + to);
          continue;
        }
        const pf = await preflop([...line], optOf(depth));
        const list = (pf.acts || []).filter((a) => a.t === "r" && !a.allin);
        if (!list.length) return null;
        // The size it uses most.
        const use = list.map((a) => sum(pf.grid.map((q) => q?.[pf.acts.indexOf(a)] || 0)));
        line.push("r" + list[use.indexOf(Math.max(...use))].to);
      }
      const pf = await preflop(line, optOf(depth));
      // Nothing to play for when the money is in already.
      return pf.over && pf.known && Math.min(...m.seats.map((s) => pf.seats[s].stack)) > 1 ? line : null;
    })();
    sized.set(k, p);
    p.catch(() => sized.delete(k));
  }
  return sized.get(k);
}

/* ---------- names ---------- */

const PERMS = (() => {
  const out = [];
  const go = (a, left) => (left.length ? left.forEach((x) => go([...a, x], left.filter((y) => y !== x))) : out.push(a));
  go([], [0, 1, 2, 3]);
  return out;
})();
const swap = (p, c) => (c & ~3) | p[c & 3];
const high = (cs) => [...cs].sort((a, b) => b - a);
/** The same name for every flop that differs only in its suits. */
export function canon(board) {
  if (!names.has(board)) names.set(board, PERMS.map((p) => high(parse(board).map((c) => swap(p, c))).map(name).join("")).sort()[0]);
  return names.get(board);
}
const names = new Map();
/** A way to swap suits that turns one board into the other, or null. */
export function between(a, b) {
  const want = high(b).join();
  return PERMS.find((p) => high(a.map((c) => swap(p, c))).join() === want) || null;
}
/** Is a dealt hand the one of this answer over again: the same two ranks on the same board, whatever the suits are called? It would show what was remembered, not what was understood. */
export function sameQuestion(d, a) {
  if (!d.board.length || d.board.length !== a.b?.length || classOf(...d.hero.cards) !== classOf(...a.c)) return false;
  const key = (cs) => [high(cs.slice(0, 3)), cs.slice(3)].join("|");
  return PERMS.some((p) => key(d.board.map((c) => swap(p, c))) === key(a.b));
}
export const depthOf = (e) => e.depth || 100;
/** The same line and stacks: flops of one kind of hand. */
export const lineKey = (e) => {
  // The same hand told at a bigger table, with folds in front, is still the same.
  let [line, n] = [e.line, e.players || 6];
  while (n > 6 && line[0] === "f") [line, n] = [line.slice(1), n - 1];
  return `${line.join(" ")}|${depthOf(e)}${size(n)}`;
};
/**
 * An entry told as a hand at a table of `n` seats, where the first seats have folded: other seats and names, the same ranges and
 * the same solution. Null when somebody plays who has no seat there. The same entry when it was solved for that table.
 */
export function tellAt(e, n) {
  const own = e.players || 6;
  if (n === own) return e;
  const line = seatedAt(e.line, own, n);
  if (!line) return null;
  const { players, ...rest } = e;
  const out = { ...rest, ...(n !== 6 && { players: n }), line, seats: e.seats.map((s) => (s < 2 ? s : s + n - own)) };
  const old = e.who.split(" vs ").map((w) => namesOf(e).indexOf(w));
  return { ...out, who: old.map((s) => namesOf(out)[s < 2 ? s : s + n - own]).join(" vs "), id: idOf(line.map(String), depthOf(e), e.board, n), live: true, depth: depthOf(e), base: e.base || e.id };
}
const baseKey = (e) => `${lineKey(e)}|${canon(e.board)}`;
const idOf = (line, depth, board, players) => `f:${line.join("-")}:${depth}${size(players)}:${board}`;
/** The table of an entry in its names, "x8", left out for six seats. */
const size = (players = 6) => (players === 6 ? "" : `x${players}`);
const readId = (id) => {
  const m = /^f:([^:]+):(\d+)(?:x(\d))?:((?:[2-9TJQKA][cdhs]){3})$/.exec(String(id));
  return m && { line: m[1].split("-"), depth: +m[2], players: +m[3] || 6, board: m[4] };
};
export const isLive = (id) => !!readId(id);
/** {line, depth, players} of a flop solved on this device, from its id alone, or null. */
export const lineOf = (id) => readId(id);

/** What sets a pot apart from the usual one of its name: the sizes of live tables, a limper. */
function noteOf(line, pf) {
  const ups = pf.log.filter((l) => isAggro(l.a));
  const limps = line.slice(0, line.findIndex((t) => t[0] === "r") + 1 || line.length).filter((t) => t === "c").length;
  const alone = pf.seats[0].folded === false; // the small blind's own limp is a pot of its own
  if (!ups.length) return limps === 1 && !alone ? "one limper, from any seat" : "";
  if (limps) return alone && line.find((t) => t !== "f") === "c" && line.indexOf("c") === pf.seats.length - 2 ? `raised to ${ups[0].a.to} bb after a limp` : `raise to ${ups[0].a.to} bb over a limp`;
  return bigOpen(line) ? `open to ${openOf(line)} bb${ups.slice(1).map((l, i) => `, ${i + 3}-bet to ${l.a.to} bb`).join("")}` : "";
}

/** An entry for any flop, solved or not. */
export async function entryFor(line, depth, board, players = 6) {
  const pf = await preflop(line, optOf(depth, players));
  const seats = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  if (!pf.over || seats.length !== 2 || new Set(parse(board)).size !== 3) throw new Error("This hand does not reach a flop with two players.");
  const ups = pf.log.filter((l) => isAggro(l.a)).length;
  const names = seats.map((s) => namesOf({ players })[s]);
  const opener = pf.log.find((l) => isAggro(l.a))?.seat ?? seats[0];
  const who = opener === seats[1] ? [names[1], names[0]] : names;
  const note = noteOf(line, pf);
  return {
    id: idOf(line, depth, board, players), live: true, depth, match: line.join("-") + ":" + depth + size(players), who: who.join(" vs "), pot_type: POT[ups] || "5-bet pot", ...(note && { note }), ...(players !== 6 && { players }),
    line: [...line], seats, board, pot: pf.pot, stack: Math.min(...seats.map((s) => pf.seats[s].stack)),
  };
}

/* ---------- a solved flop as bytes ---------- */

const SCALE = 250;
/** The sizes of a tree solved here, as the library writes them down. */
const bettingOf = ({ sizes: s = {} }) => ({ bet: [s.flopBet, s.turnBet, s.riverBet].map((x) => x || []), raise: [s.flopRaise, s.turnRaise, s.riverRaise].map((x) => x || []) });
/** Write a solved flop the way tree.js reads library files: numbers first, then a hand by hand table per decision. */
export function pack(tree, exploit) {
  const nodes = [...tree.cache].filter(([k]) => !/[cdhs]/.test(k));
  const hands = [0, 1].map((p) => {
    const have = new Set();
    for (const [, v] of nodes) if (v.player === p) for (const c of v.hands.keys()) have.add(c);
    return [...have].filter((c) => tree.start.reach[p][c] > 0.0005).sort((a, b) => a - b);
  });
  const table = [];
  let off = 0;
  for (const [k, v] of nodes) {
    table.push({ s: k ? k.split(".").map(Number) : [], p: v.player, acts: v.acts.map(({ t, to }) => (to === undefined ? { t } : { t, to })), off });
    off += v.acts.length * hands[v.player].length * 3;
  }
  const head = new TextEncoder().encode(JSON.stringify({
    betting: bettingOf(tree), board: tree.board.map(name).join(""), pot: tree.start.pot, stack: Math.min(...tree.start.stacks), exploit, hands,
    weights: hands.map((l, p) => l.map((c) => Math.max(1, Math.round(tree.start.reach[p][c] * 1000)))), nodes: table,
  }));
  const out = new Uint8Array(4 + head.length + off);
  const view = new DataView(out.buffer);
  view.setUint32(0, head.length, true);
  out.set(head, 4);
  nodes.forEach(([, v], n) => {
    const l = hands[v.player];
    const at = 4 + head.length + table[n].off;
    v.acts.forEach((_, a) => l.forEach((c, i) => {
      const x = v.at(c);
      out[at + a * l.length + i] = x ? Math.round(x.freq[a] * SCALE) : 0;
      view.setInt16(at + v.acts.length * l.length + (a * l.length + i) * 2, x ? Math.max(-32767, Math.min(32767, Math.round(x.ev[a] * 100))) : -32768, true);
    }));
  });
  return out.buffer;
}
/** The same file in other suits. Only names of cards change, so the numbers behind them are copied as they are. */
export function resuit(buf, p) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const cards = (t) => parse(t).map((c) => name(swap(p, c))).join("");
  head.board = cards(head.board);
  head.hands = head.hands.map((l) => l.map((c) => combo(swap(p, COMBOS[c][0]), swap(p, COMBOS[c][1]))));
  head.nodes = head.nodes.map((x) => ({ ...x, s: x.s.map((y) => (typeof y === "string" ? cards(y) : y)) }));
  const text = new TextEncoder().encode(JSON.stringify(head));
  const out = new Uint8Array(4 + text.length + buf.byteLength - 4 - n);
  new DataView(out.buffer).setUint32(0, text.length, true);
  out.set(text, 4);
  out.set(new Uint8Array(buf, 4 + n), 4 + text.length);
  return out.buffer;
}

/* ---------- kept on the device ---------- */

let base;
const db = () => (base ??= new Promise((res) => {
  try {
    const q = indexedDB.open("pokey-flops", 1);
    q.onupgradeneeded = () => (q.result.createObjectStore("heads", { keyPath: "key" }), q.result.createObjectStore("files"));
    q.onsuccess = () => {
      q.result.onclose = () => (base = null);
      res(q.result);
    };
    q.onerror = q.onblocked = () => res(null);
  } catch {
    res(null); // a page that may not store anything keeps its flops in memory
  }
}));
async function act(mode, fn, again = true) {
  const d = await db();
  if (!d) return null;
  let t;
  try {
    t = d.transaction(["heads", "files"], mode);
  } catch {
    // An iPhone may cut the connection while the app is in the background. Open it once more.
    base = null;
    return again ? act(mode, fn, false) : null;
  }
  return new Promise((res) => {
    try {
      const q = fn(t.objectStore("heads"), t.objectStore("files"));
      t.oncomplete = () => res(q?.result ?? null);
      t.onerror = t.onabort = () => res(null);
    } catch {
      res(null);
    }
  });
}

/** May a flop solved here be used? */
const usable = (e) => deviceFlops() && !simplified(recorded(e.betting));
/** key -> {key, entry, print, at, buf?} */
const have = new Map();
/** Which ranges a flop was solved with. After the strategy before the flop changes, old flops must go. */
async function printOf(e) {
  const pf = await preflop(e.line, optAt(e));
  return e.seats.map((s) => Math.round(sum(Array.from(pf.seats[s].reach, (w, k) => w * (k + 1))) * 100)).join("-");
}
/** Resolves once the flops of earlier visits are known. */
export const opened = (async () => {
  const heads = (await Promise.race([act("readonly", (h) => h.getAll()), new Promise((r) => setTimeout(r, 3000))])) || [];
  for (const x of heads) {
    if (!usable(x.entry)) continue; // solved by an earlier version with too few sizes: left where it is
    // New charts: what was solved with the old ranges is neither listed nor dealt. A chart that cannot be read now says nothing.
    const now = await printOf(x.entry).catch(() => x.print);
    if (now === x.print) have.set(x.key, x);
    else act("readwrite", (h, f) => (h.delete(x.key), f.delete(x.key)));
  }
})().catch(() => {});

/** Flops solved on this device, newest first. */
export const kept = () => [...have.values()].sort((a, b) => b.at - a.at).map((x) => x.entry);

async function file(x) {
  if (x.buf) return x.buf;
  const b = await act("readonly", (_, f) => f.get(x.key));
  // What was solved with other ranges than today's is of no use.
  if (b && (await printOf(x.entry)) === x.print) return b;
  have.delete(x.key);
  act("readwrite", (h, f) => (h.delete(x.key), f.delete(x.key)));
  return null;
}
async function keep(entry, buf) {
  const key = baseKey(entry);
  const x = { key, entry, print: await printOf(entry), at: Date.now() };
  have.set(key, { ...x, buf }); // memory first, so it can be used even if the disk says no
  // The answer is the key when it was written, and null when there was no room or no disk.
  if (await act("readwrite", (h, f) => (h.put(x), f.put(buf, key)))) have.set(key, { ...have.get(key), filed: true });
  const old = [...have.values()].sort((a, b) => b.at - a.at).slice(MOST);
  for (const y of old) (have.delete(y.key), act("readwrite", (h, f) => (h.delete(y.key), f.delete(y.key))));
  // Only what can be read back from the disk may leave the memory.
  for (const y of [...have.values()].sort((a, b) => b.at - a.at).slice(6)) if (y.filed) delete y.buf;
}

/* ---------- opening and solving ---------- */

let library = [];
let byKey = new Map();
/** drills.js hands over the library's index once it has loaded. */
export function useLibrary(list) {
  library = list;
  byKey = new Map();
  for (const x of list) if (!x.live && !byKey.has(baseKey(x))) byKey.set(baseKey(x), x);
}
const same = (e) => byKey.get(baseKey(e));
/** Is this flop, in these or other suits, in the library? */
export const inLibrary = (e) => !!same(e);
/** The name of the library's flop that is this one, in these or other suits and at any table, or undefined. */
export const libraryId = (e) => same(e)?.id;
/** A flop of the library under the name that says all about it. */
export const asOwn = (e) => (e.live ? e : { ...e, id: idOf(e.line.map(String), depthOf(e), e.board, e.players), live: true, depth: depthOf(e), base: e.base || e.id });

/** The library's flop as it was dealt: in the suits and at the table of `id`, with everything the library knows of it. null when it is not in there. */
export async function asDealt(id) {
  const e = readId(id) && (await flopOf(id));
  const lib = e && same(e);
  return lib ? { ...lib, ...e, match: lib.match, base: lib.id } : null;
}
/** The entry behind an id in an old answer. */
export async function flopOf(id) {
  const e = library.find((x) => x.id === id);
  if (e) return e;
  const r = readId(id);
  if (!r) throw noFlop(GONE);
  return entryFor(r.line, r.depth, r.board, r.players);
}
/** Can this flop be opened without solving? */
export const onHand = (e) => !e.live || have.has(baseKey(e)) || !!same(e);

const books = new Map();
const gone = new Map(); // library id -> when its file could not be loaded
const AGAIN = 120000; // so long the flop solved here in its place is used without asking for the file again
/** The tree of a library flop, or null when its file cannot be loaded and one solved here (`own`) stands in. Fails with "unsolved", `lost: true`, when there is none. */
async function fromLibrary(id, own) {
  if (own && Date.now() - (gone.get(id) ?? -AGAIN) < AGAIN) return null;
  try {
    return await openFlop(id);
  } catch (e) {
    if (!e?.lost) throw e;
    gone.set(id, Date.now());
    if (own) return null;
    throw Object.assign(new Error("unsolved"), { lost: true, newer: e.newer, away: e.away });
  }
}
/** The tree of a flop on hand. Fails with "unsolved" when it has to be solved here, `lost: true` when that is because its file could not be loaded. */
export function openBook(e) {
  if (!e.live) return fromLibrary(e.id, have.has(baseKey(e))).then((t) => t || openBook(asOwn(e)));
  if (!books.has(e.id)) {
    const p = (async () => {
      // The library's file is the more exact one. A flop solved here stands in for it where it cannot be loaded.
      const x = have.get(baseKey(e));
      const lib = same(e);
      let from = lib;
      const first = lib && (await fromLibrary(lib.id, !!x));
      let buf = first?.buf;
      if (!buf && x) [from, buf] = [x.entry, await file(x)];
      if (!buf) throw new Error("unsolved");
      const p = between(parse(from.board), parse(e.board));
      return Object.assign(new Tree(resuit(buf, p)), first?.agreed && { agreed: true, votes: first.votes }); // verdicts go by the order of the hands, which stays
    })();
    books.set(e.id, p);
    p.catch(() => books.delete(e.id));
    if (books.size > 8) books.delete(books.keys().next().value);
  }
  return books.get(e.id);
}

/** Solve a flop and keep it, where menu.js allows that; today only tests do. Runs until it is good or time is up; `run(tree, steps)` lets the caller queue the work. */
export async function solveFlop(e, run = (t, s) => t.node(s), sizes) {
  const pf = await preflop(e.line, optAt(e));
  const board = parse(e.board);
  const ranges = e.seats.map((s) => COMBOS.map((c, i) => (board.includes(c[0]) || board.includes(c[1]) ? 0 : pf.seats[s].reach[CLASS[i]])));
  const tree = new Tree({ ranges, board, pot: e.pot, stacks: [e.stack, e.stack], limit: LIMIT, sizes });
  const root = await run(tree, []);
  if (!(root.exploit <= WORST)) throw new Error("This device could not solve that flop well enough to grade by.");
  const reply = tree.cache.get("0");
  const brief = (n) => n && { acts: n.acts.map(({ t, to }) => ({ t, to })), mix: n.mix, ev: n.ev };
  const entry = { ...e, betting: bettingOf(tree), exploit: root.exploit, root: brief(root), reply: brief(reply) };
  await keep(entry, pack(tree, root.exploit));
  return entry;
}

/** The same flop in other suits, as an entry of its own. `keep(swapped)`: only suits for which that holds; `swapped(card)` is what a card becomes. */
export function recolour(e, random = Math.random, keep) {
  const some = keep ? PERMS.filter((p) => keep((c) => swap(p, c))) : PERMS;
  const p = some[Math.floor(random() * some.length)];
  const board = high(parse(e.board).map((c) => swap(p, c))).map(name).join("");
  return { ...e, id: idOf(e.line.map(String), depthOf(e), board, e.players), live: true, depth: depthOf(e), board, base: e.base || e.id };
}
/** Three cards off the top of a shuffled deck. */
export function anyBoard(random = Math.random) {
  const cs = new Set();
  while (cs.size < 3) cs.add(Math.floor(random() * 52));
  return high(cs).map(name).join("");
}
