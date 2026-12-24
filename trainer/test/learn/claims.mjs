// What the lessons say about the solver, held against what the solver says. Each check is named; ledger.json gives every
// sentence of the course its kind and, where it speaks about solutions, the checks that must hold for it to stand.
//   node trainer/test/learn/claims.mjs [FOLDER of parts]     every check with its figures; parts are those of lesson-data.mjs
// Nothing here is taken from the lessons' own code but the reading of a stored spot.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, stop } from "../tutor/app.mjs";

import { LATE } from "./late-claims.mjs";

const C = await load("cards.js");
const E = await load("engine.js");
const { preflopMix, isAggro } = await load("model.js");
const { askKind, unpack, realLine } = await load("lesson-spots.js");

const file = new URL("../../web/data/lesson-spots.json", import.meta.url);
const dir = process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2];
const book = dir ? { spots: fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f)))) } : JSON.parse(fs.readFileSync(file));
const sum = (l) => l.reduce((a, b) => a + b, 0);
const mean = (l) => sum(l) / l.length;
const p = (x) => Math.round(x * 100);

/* ---------- reading a spot ---------- */

/** For the test that a wrong book is noticed. */
export const useBook = (b) => { const old = book.spots; book.spots = b; return old; };
const spot = (id, board) => book.spots.find((s) => s.id === id && s.board === board);
export function N(id, board, node) {
  const n = spot(id, board)?.nodes[node];
  if (!n) throw new Error(`no solved spot ${id} ${board} ${node}`);
  return n;
}
const boards = (id, node) => book.spots.filter((s) => s.id === id && s.nodes[node]).map((s) => s.board);
const K = (t) => (/^[br]/.test(t) ? "up" : t[0]);
/** Share of a row of figures ([weight, ...percent]) or of the whole range that plays kind k. */
const of = (n, k, row) => sum(n.acts.map((a, i) => (K(a) === k ? (row ? row[i + 1] / 100 : n.mix[i]) : 0)));
const [NONE, ACE, LOW, MID, TOP, TWO, SET] = [0, 1, 2, 3, 4, 5, 6];
/** The same for kinds of hands together (indices of GROUPS), or for one of HOPES. Null when nobody holds them. */
function hold(n, which, k) {
  const l = (Array.isArray(which) ? which.map((i) => n.groups[i]) : [n.hopes[which]]).filter((r) => r && r[0] > 0.003);
  return l.length ? sum(l.map((r) => r[0] * of(n, k, r))) / sum(l.map((r) => r[0])) : null;
}
const size = (n, i) => parseFloat(n.acts[i].slice(1)) / n.pot;
const avgSize = (n) => sum(n.acts.map((a, i) => (K(a) === "up" ? n.mix[i] * size(n, i) : 0))) / of(n, "up");
const small = (n) => sum(n.acts.map((a, i) => (K(a) === "up" && size(n, i) < 0.5 ? n.mix[i] : 0))) / of(n, "up");
const strong = (n, who) => n.stand[who][1];
const [BB, BTN] = [0, 1];
/** Bluffs in each bet: [share of the range that bets so, part of it without a real pair, size]. */
const bluffs = (n) => n.acts.map((a, i) => { const w = n.groups.map((g) => g[0] * g[i + 1]); return [n.mix[i], sum(w.slice(0, 3)) / (sum(w) || 1), K(a) === "up" ? size(n, i) : 0]; }).filter((x) => x[2]);

/* ---------- reading a chart ---------- */

async function chart(line, opt = {}) {
  const pf = await E.preflop(await realLine(line, opt), opt);
  const mix = preflopMix(pf).mix;
  const at = (h) => { const q = pf.grid[C.classFrom(h)]; const k = (t) => sum(pf.acts.map((a, i) => ((t === "up" ? isAggro(a) : a.t === t) ? q[i] : 0))); return { up: k("up"), c: k("c"), f: k("f"), x: k("x"), on: 1 - k("f") }; };
  return { pf, at, up: sum(mix.filter((_, i) => isAggro(pf.acts[i]))), c: sum(mix.filter((_, i) => pf.acts[i].t === "c")), on: 1 - sum(mix.filter((_, i) => pf.acts[i].t === "f")), to: pf.acts.find((a) => a.t === "r" && !a.allin)?.to };
}
/** Hands with a range's weight on a board. */
const weights = (seat, board = []) => C.COMBOS.map((c, i) => [i, Math.round(seat.reach[C.CLASS[i]] * 1e4) / 1e4]).filter(([i, w]) => w > 0.01 && !C.COMBOS[i].some((x) => board.includes(x)));

/* ---------- the checks: () -> [holds, figures] ---------- */

const OPEN = ["", "f", "f f", "f f f"];
const all = (l, test) => l.length > 0 && l.every(test);
const most = (l, test, part = 0.7) => l.filter(test).length >= part * l.length;
const SRP = () => boards("srp", "cbet");
const HIGH = ["Kd8c5h", "Ah7h2c", "QhJd4c", "KhKc7s"];
const TURN = () => ["blank", "ace", "nine", "king", "straight", "flush", "eight"].flatMap((t) => boards("srp", `turn-${t}-bet`).map((b) => [b, t]));
const RIVER = () => [0, 1, 2].flatMap((r) => boards("srp", `river${r}-bet`).map((b) => [b, r]));

export const CHECKS = {
  /* before the flop */
  "opens widen": async () => { const l = (await Promise.all(OPEN.map((x) => chart(x)))).map((x) => x.up); return [l.every((x, i) => !i || x > l[i - 1]), l.map(p)]; },
  "small blind limps": async () => { const [s, ...o] = await Promise.all(["f f f f", ...OPEN].map((x) => chart(x))); return [s.c > 0.05 && o.every((x) => x.c < 0.005), [p(s.c), ...o.map((x) => p(x.c))]]; },
  "J7 suited before offsuit": async () => { const l = await Promise.all([...OPEN, "f f f f"].map((x) => chart(x))); return [l.every((x) => x.at("J7s").on >= x.at("J7o").on - 0.03) && l[3].at("J7s").on > l[3].at("J7o").on + 0.15, l.map((x) => [p(x.at("J7s").on), p(x.at("J7o").on)])]; },
  "BB keeps most hands": async () => { const [b, s, c] = await Promise.all(["f f f R f", "f f f R", "f f R"].map((x) => chart(x))); return [b.on > 1.5 * Math.max(s.on, c.on), [b, s, c].map((x) => p(x.on))]; },
  "BB by opener": async () => { const l = await Promise.all(["R f f f f", "f f R f f", "f f f R f"].map((x) => chart(x))); return [l[0].on < l[1].on && l[1].on < l[2].on && l[0].at("K9o").on < 0.2 && l[2].at("K9o").on > 0.8, l.map((x) => [p(x.on), p(x.at("K9o").on)])]; },
  "BB by size": async () => { const l = await Promise.all(["f f f R f", "f f f L f", "R f f f f", "L f f f f"].map((x) => chart(x))); return [l[1].on < l[0].on - 0.08 && l[3].on < l[2].on - 0.08, l.map((x) => p(x.on))]; },
  "first to go against a big open": async () => { const [a, b] = await Promise.all(["f f f R f", "f f f L f"].map((x) => chart(x))); const H = ["K9o", "Q9o", "J9o", "K8o", "Q8o"].filter((h) => a.at(h).on > 0.5); return [H.length > 0 && H.every((h) => b.at(h).on < 0.5), H.map((h) => [h, p(a.at(h).on), p(b.at(h).on)])]; },
  "folds with enough raw equity": async () => {
    const pf = (await chart("f f f R f")).pf;
    const their = weights(pf.seats[5]);
    const out = [];
    for (const h of ["K6o", "K4o", "Q7o", "Q5o", "J7o", "T7o", "96o", "K2o"]) if ((await chart("f f f R f")).at(h).f > 0.8) {
      const own = C.COMBOS.map((_, i) => i).filter((i) => C.CLASS[i] === C.classFrom(h)).map((i) => [i, 1]);
      out.push([h, (await E.equity({ a: own, b: their, board: "" })).equity]);
    }
    return [out.length >= 4 && out.every((x) => x[1] > 0.273), out.map(([h, e]) => [h, p(e)])];
  },
  "3-bets the best": async () => { const [bb, btn, sb] = await Promise.all(["f f f R f", "f f f R f R", "f f f R"].map((x) => chart(x))); return [["AA", "KK", "QQ", "AKs", "AKo"].every((h) => bb.at(h).up > 0.85 && sb.at(h).up > 0.7) && btn.at("AA").up > 0.6 && btn.at("KK").up > 0.6, ["AA", "KK", "QQ", "AKs"].map((h) => [h, p(bb.at(h).up), p(btn.at(h).up)])]; },
  "KJ offsuit by opener": async () => { const [t, w] = await Promise.all(["R f", "f f f R"].map((x) => chart(x))); return [t.at("KJo").on < 0.2 && w.at("KJo").on > 0.7, [p(t.at("KJo").on), p(w.at("KJo").on)]]; },
  "tighter against an early open": async () => { const [t, w] = await Promise.all(["R f", "f f R"].map((x) => chart(x))); return [t.on < w.on && t.up < w.up, [p(t.up), p(w.up)]]; },
  "BB calls its bluffing hands": async () => { const b = await chart("f f f R f"); const l = ["A5s", "76s", "87s"].map((h) => b.at(h).c); return [l.every((x) => x > 0.6), l.map(p)]; },
  "small blind calls few": async () => { const s = await chart("f f f R"); return [s.c < 0.13 && s.c < s.up + 0.02, [p(s.c), p(s.up)]]; },
  "3-bets are larger out of position": async () => { const [o, i] = await Promise.all(["f f f R", "f f R"].map((x) => chart(x))); return [o.to > i.to, [o.to, i.to]]; },
  "many hands mix": async () => { const x = await chart("f f R"); const n = x.pf.grid.filter((q) => q && Math.max(...q) < 0.9).length; return [n > 12, n]; },
  "short stacks open as wide": async () => { const [a, b] = await Promise.all([40, 100].map((stack) => chart("f f f", { stack }))); return [Math.abs(a.up - b.up) < 0.07, [p(a.up), p(b.up)]]; },
  "raises limpers with big cards": async () => { const x = await chart("c f f"); const H = ["AKo", "AQo", "KQo", "AA", "KK", "QQ"]; return [H.every((h) => x.at(h).up > 0.6), H.map((h) => p(x.at(h).up))]; },
  "raises limpers larger from BB": async () => { const [x, y] = await Promise.all(["c f f", "f f c f f"].map((l) => chart(l))); return [y.to >= x.to, [x.to, y.to]]; },
  "no first limps": async () => { const l = await Promise.all(OPEN.map((x) => chart(x))); return [l.every((x) => x.c < 0.005), l.map((x) => p(x.c))]; },
  "caller of a 3-bet kept aces": async () => { const b = await chart("f f f R f R"); const l = ["AQs", "AJs", "ATs", "A9s", "A5s", "A4s"].map((h) => b.at(h).c); return [l.filter((x) => x > 0.4).length >= 3, l.map(p)]; },
  "BB keeps aces": async () => { const b = await chart("f f f R f"); const l = ["A9s", "A8s", "A7s", "A6s", "A5s", "A4s", "A9o", "A8o"].map((h) => b.at(h).c); return [l.filter((x) => x > 0.5).length >= 4, l.map(p)]; },

  "big open size": async () => { const l = [realLine("f f f L"), realLine("f f f R")]; const [a, b] = (await Promise.all(l)).map((x) => parseFloat(x.at(-1).slice(1))); return [a > 4 && a <= 4.6 && b < 3, [a, b]]; },

  /* whose flop */
  "most hands miss": () => { const l = [...SRP().map((b) => N("srp", b, "first")), ...SRP().map((b) => N("srp", b, "cbet"))].map((n) => n.groups[0][0] + n.groups[1][0]); return [most(l, (x) => x > 0.5, 0.8), l.map(p)]; },
  "raiser a little ahead": () => { const l = SRP().map((b) => N("srp", b, "first").stand[BTN][0]); return [most(l, (x) => x > 0.5, 0.85) && l.every((x) => x < 0.62), l.map(p)]; },
  "average does not set the bets": () => { const l = SRP().map((b) => N("srp", b, "cbet")); const o = l.map((n) => of(n, "up")); return [Math.max(...o) - Math.min(...o) > 0.3, l.map((n) => [n.board.length ? p(n.stand[BTN][0]) : 0, p(of(n, "up"))])]; },
  "best hands by flop": () => { const d = (b) => strong(N("srp", b, "first"), BTN) - strong(N("srp", b, "first"), BB); const [hi, lo] = [["Kd8c5h", "Ah7h2c"].map(d), ["9s8s6d", "7c5d2h", "5h5c3d"].map(d)]; return [Math.min(...hi) > 0.05 && Math.max(...lo) < Math.min(...hi) && lo.some((x) => x < 0.02), [hi.map(p), lo.map(p)]]; },
  "leads by flop": () => { const [lo, hi] = [["5h5c3d", "7c5d2h"], ["QhJd4c", "KhKc7s", "Kd8c5h"]].map((l) => l.map((b) => of(N("srp", b, "first"), "up"))); return [Math.max(...lo) > 0.12 && Math.max(...hi) < 0.05 && mean(lo) > mean(hi), [lo.map(p), hi.map(p)]]; },
  "ahead on an ace, still checks": () => { const n = N("srp", "Ah7h2c", "cbet"); return [n.stand[BTN][0] > 0.5 && strong(n, BTN) > strong(n, BB) && of(n, "x") > 0.5, [p(n.stand[BTN][0]), p(strong(n, BTN)), p(strong(n, BB)), p(of(n, "x"))]]; },
  "BB checks to the raiser": () => { const l = SRP().map((b) => of(N("srp", b, "first"), "x")); return [most(l, (x) => x > 0.8), l.map(p)]; },
  "AK4 against 875": async () => { const pf = await E.preflop(await realLine("f f f R f c")); const e = await Promise.all(["AcKd4h", "8h7h5c"].map((b) => E.equity({ a: weights(pf.seats[1], C.parse(b)), b: weights(pf.seats[5], C.parse(b)), board: b }))); return [e[1].equity > e[0].equity + 0.01, e.map((x) => p(x.equity))]; },

  /* the flop bet */
  "dry king": () => { const n = N("srp", "Kd8c5h", "cbet"); return [small(n) > 0.6 && of(N("srp", "Kd8c5h", "small"), "f") > 0.25 && hold(n, [LOW, MID], "up") > 0.25, [p(small(n)), p(hold(n, [LOW, MID], "up"))]]; },
  "connected flop": () => { const n = N("srp", "9s8s6d", "cbet"); const u = of(n, "up"); return [small(n) < 0.4 && hold(n, [TWO, SET], "up") > 0.75 && hold(n, "flush draw", "up") > u && hold(n, "nothing", "up") > 0.25 && hold(n, [LOW, MID], "x") > 0.6, { small: p(small(n)), all: p(u), flush: p(hold(n, "flush draw", "up")), nothing: p(hold(n, "nothing", "up")), pairs: p(hold(n, [LOW, MID], "x")) }]; },
  "raised more on wet flops": () => { const r = (b, k) => of(N("srp", b, k), "up"); return [["small", "big"].every((k) => r("9s8s6d", k) > r("Kd8c5h", k) && r("9s8s6d", k) > r("Ah7h2c", k)), ["9s8s6d", "Kd8c5h", "Ah7h2c"].map((b) => [p(r(b, "small")), p(r(b, "big"))])]; },
  "size changes most": () => { const l = SRP().filter((b) => b !== "KhKc7s").map((b) => N("srp", b, "cbet")); const span = (x) => Math.max(...x) - Math.min(...x); const [o, s] = [l.map((n) => of(n, "up")), l.map(small)]; return [span(s) > 1.5 * span(o), [o.map(p), s.map(p)]]; },
  "paired king": () => { const n = N("srp", "KhKc7s", "cbet"); return [of(n, "up") > 0.8 && small(n) > 0.85, [p(of(n, "up")), p(small(n))]]; },
  "bigger bets on 986": () => { const [a, b] = ["9s8s6d", "Kd8c5h"].map((x) => avgSize(N("srp", x, "cbet"))); return [a > b + 0.15, [p(a), p(b)]]; },
  "habit bets on an ace": () => { const [a, k] = ["Ah7h2c", "Kd8c5h"].map((b) => of(N("srp", b, "cbet"), "up")); return [a <= k + 0.03 && a < 0.65, [p(a), p(k)]]; },
  "flush draws bet": () => { const l = ["Td9h4h", "9s8s6d", "Ah7h2c"].map((b) => N("srp", b, "cbet")).map((n) => [hold(n, "flush draw", "up"), of(n, "up")]); return [all(l, ([a, b]) => a > b + 0.05), l.map((x) => x.map(p))]; },
  "backdoor draws": () => { const l = SRP().map((b) => N("srp", b, "cbet")).filter((n) => (n.hopes["backdoor flush draw"]?.[0] || 0) > 0.03 && (n.hopes.nothing?.[0] || 0) > 0.03).map((n) => [hold(n, "backdoor flush draw", "up"), hold(n, "nothing", "up")]); return [l.some(([a, b]) => a > b) && l.some(([a, b]) => a < b), l.map((x) => x.map(p))]; },
  "strong hands bet": () => { const l = SRP().map((b) => hold(N("srp", b, "cbet"), [TWO, SET], "up")).filter((x) => x !== null); return [most(l, (x) => x > 0.75, 0.8), l.map(p)]; },
  "medium pairs check": () => { const l = SRP().map((b) => hold(N("srp", b, "cbet"), [MID], "x")).filter((x) => x !== null); return [most(l, (x) => x > 0.5, 0.7), l.map(p)]; },
  "overpairs check on wet flops": () => { const n = N("srp", "9s8s6d", "cbet"); return [hold(n, [TOP], "x") > 0.3, p(hold(n, [TOP], "x"))]; },
  "UTG checks to BTN": () => { const l = boards("oop", "first").map((b) => N("oop", b, "first")); return [all(l, (n) => of(n, "x") > 0.5) && most(l.map((n) => hold(n, [TOP, TWO, SET], "x")), (x) => x > 0.35, 0.75), l.map((n) => [p(of(n, "x")), p(hold(n, [TOP, TWO, SET], "x"))])]; },
  "BTN caller is stronger than BB": async () => { const [bb, btn] = await Promise.all([["f f f R f c", 1], ["R f f c f f", 5]].map(async ([l, s]) => { const pf = await E.preflop(await realLine(l)); const w = weights(pf.seats[s]); const deck = weights({ reach: Array(169).fill(1) }); return (await E.equity({ a: w, b: deck, board: "" })).equity; })); return [btn > bb, [p(btn), p(bb)]]; },

  /* sizes */
  "polarised": () => { const l = RIVER().map(([b, r]) => N("srp", b, `river${r}-bet`)).filter((n) => n.groups[MID][0] > 0.02); const x = l.map((n) => hold(n, [LOW, MID], "x")); return [most(x, (v) => v > 0.6, 0.75), x.map(p)]; },
  "river changes the size": () => { const l = [0, 1, 2].map((r) => N("srp", "Kd8c5h", `river${r}-bet`)).map(avgSize); return [Math.max(...l) - Math.min(...l) > 0.15, l.map(p)]; },
  "one size is enough": () => { const l = ["Kd8c5h", "9s8s6d"].map((b) => { const v = (id) => N(id, b, "cbet").ev; return [v("srp"), Math.max(v("one33"), v("one75"))]; }); return [l.every(([two, one]) => two - one < 0.01 * 5.5), l]; },

  /* facing a bet */
  "folds more than MDF": () => { const l = SRP().flatMap((b) => ["small", "big"].map((k) => { const n = N("srp", b, k); return [of(n, "f"), n.toCall / n.pot]; })); return [all(l, ([a, b]) => a > b - 0.01), l.map((x) => x.map(p))]; },
  "small bet, more calls": () => { const l = SRP().map((b) => [of(N("srp", b, "small"), "f"), of(N("srp", b, "big"), "f")]); return [all(l, ([a, b]) => a < b - 0.08), l.map((x) => x.map(p))]; },
  "high cards with a backdoor draw": () => { const l = SRP().filter((b) => (N("srp", b, "small").hopes["backdoor flush draw"]?.[0] || 0) > 0.03).map((b) => ["small", "big"].map((k) => 1 - hold(N("srp", b, k), "backdoor flush draw", "f"))); const w = SRP().filter((b) => (N("srp", b, "small").hopes["backdoor flush draw"]?.[0] || 0) > 0.03).map((b) => 1 - hold(N("srp", b, "small"), "nothing", "f")); return [l.some((x) => x[0] > 0.4) && mean(l.map((x) => x[1])) < 0.25 && mean(l.map((x) => x[0])) > mean(w), [l.map((x) => x.map(p)), w.map(p)]]; },
  "raise, call, fold": () => { const l = SRP().map((b) => N("srp", b, "small")); return [most(l, (n) => (hold(n, [SET], "up") ?? 1) > 0.6) && all(l, (n) => (hold(n, [MID], "c") ?? 1) > 0.6) && most(l, (n) => hold(n, "nothing", "f") > 0.45) && most(l.filter((n) => hold(n, "gutshot", "f") !== null), (n) => hold(n, "gutshot", "f") < 0.5), l.map((n) => [p(hold(n, [SET], "up") ?? 1), p(hold(n, [MID], "c") ?? 1), p(hold(n, "nothing", "f")), p(hold(n, "gutshot", "f") ?? 0)])]; },
  "medium pairs call": () => { const l = SRP().map((b) => hold(N("srp", b, "small"), [MID], "c")).filter((x) => x !== null); return [most(l, (x) => x > 0.8, 0.8), l.map(p)]; },
  "bottom pair": () => { const [a, b] = [hold(N("srp", "Kd8c5h", "small"), [LOW], "f"), hold(N("srp", "Kd8c5h", "turn-blank-face"), [LOW], "f")]; return [a < 0.35 && b > 0.5, [p(a), p(b)]]; },
  "value raises": () => { const l = SRP().map((b) => N("srp", b, "small")); const m = (g) => mean(l.map((n) => hold(n, g, "up")).filter((x) => x !== null)); const [s, t, o] = [m([SET]), m([TWO]), m([TOP])]; return [s > 0.7 && t > 0.4 && o < 0.4, [p(s), p(t), p(o)]]; },
  "draws raise": () => { const l = ["9s8s6d", "Kd8c5h", "Ah7h2c", "Td9h4h"].map((b) => N("srp", b, "small")); const d = l.map((n) => [Math.max(...["flush draw", "straight draw", "gutshot"].map((k) => hold(n, k, "up") ?? 0)), hold(n, "nothing", "up")]); return [all(d, ([a, b]) => a > 0.2 && a > b + 0.15), d.map((x) => x.map(p))]; },
  "raises by flop": () => { const r = (b) => of(N("srp", b, "small"), "up"); const [lo, dry] = [["9s8s6d", "7c5d2h", "5h5c3d"].map(r), r("Ah7h2c")]; return [Math.min(...lo) > dry, [lo.map(p), p(dry)]]; },
  "small bets get raised more": () => { const l = SRP().map((b) => [of(N("srp", b, "small"), "up"), of(N("srp", b, "big"), "up")]); return [most(l, ([a, b]) => a > b, 0.9), l.map((x) => x.map(p))]; },
  "check-raise on 962": () => {
    const h = (cs) => { const s = unpack(spot("srp", "9h6h2c"), "small"); const l = s.hands.filter((x) => cs.includes(C.className(C.CLASS[x.c]))); return l.map((x) => sum(x.freq.filter((_, i) => K(s.acts[i].t) === "up" || s.acts[i].t === "r"))); };
    const [a, b, c] = [h(["87s", "87o"]), h(["A6s", "A6o"]), h(["KJo"])];
    return [mean(a) > 0.25 && (!b.length || mean(a) > mean(b) + 0.1) && (!c.length || mean(a) > mean(c) + 0.1), [a, b, c].map((x) => x.map(p))];
  },

  /* draws */
  "flush draws never fold the flop": () => { const l = ["Td9h4h", "9s8s6d", "Ah7h2c"].flatMap((b) => ["small", "big"].map((k) => hold(N("srp", b, k), "flush draw", "f"))); return [all(l, (x) => x < 0.05), l.map(p)]; },
  "gutshots and size": () => { const [a, b] = ["small", "big"].map((k) => hold(N("srp", "Td9h4h", k), "gutshot", "f")); return [a < 0.25 && b > a + 0.2, [p(a), p(b)]]; },
  "some strong draws raise": () => { const n = N("srp", "Td9h4h", "small"); const l = ["flush draw", "straight draw"].map((k) => hold(n, k, "up")); return [all(l, (x) => x > 0.1 && x < 0.9), l.map(p)]; },
  "draws fold the turn": () => { const n = N("srp", "Td9h4h", "turn-blank-face"); const [g, f] = ["gutshot", "flush draw"].map((k) => hold(n, k, "f")); return [g > 0.8 && f > 0.15 && f < 0.85, [p(g), p(f)]]; },
  "draws barrel": () => { const l = ["Td9h4h", "Kd8c5h"].map((b) => N("srp", b, "turn-blank-bet")).map((n) => { const w = ["flush draw", "straight draw", "gutshot"].filter((k) => hold(n, k, "up") !== null); return [sum(w.map((k) => n.hopes[k][0] * hold(n, k, "up"))) / sum(w.map((k) => n.hopes[k][0])), hold(n, "nothing", "up")]; }); return [all(l, ([a, b]) => a > b + 0.2), l.map((x) => x.map(p))]; },

  /* turn */
  "caller is stronger on the turn": () => { const l = ["Kd8c5h", "Td9h4h"].map((b) => [N("srp", b, "cbet").stand[BTN][0], N("srp", b, "turn-blank-bet").stand[BTN][0]]); return [all(l, ([a, b]) => b < a), l.map((x) => x.map(p))]; },
  "big cards suit the raiser": () => { const e = (b, t) => N("srp", b, `turn-${t}-bet`).stand[BTN][0]; const l = [[e("Kd8c5h", "ace"), e("Kd8c5h", "blank")], [e("Td9h4h", "king"), e("Td9h4h", "blank")]]; return [all(l, ([a, b]) => a > b + 0.01), l.map((x) => x.map(p))]; },
  "straight cards suit the caller": () => { const e = (t) => N("srp", "Td9h4h", `turn-${t}-bet`); return [e("straight").stand[BTN][0] < e("blank").stand[BTN][0] + 0.005 && strong(e("straight"), BTN) < strong(e("blank"), BTN) && of(e("straight"), "up") < of(e("blank"), "up"), ["straight", "blank"].map((t) => [p(e(t).stand[BTN][0]), p(strong(e(t), BTN)), p(of(e(t), "up"))])]; },
  "blank turn": () => { const l = ["Kd8c5h", "Td9h4h"].map((b) => N("srp", b, "turn-blank-bet")); return [all(l, (n) => hold(n, [TWO, SET, TOP], "up") > 0.8 && hold(n, [LOW, MID], "x") > 0.6 && of(n, "up", n.groups[NONE]) > 0.2 && hold(n, "nothing", "x") > 0.5), l.map((n) => [p(hold(n, [TOP, TWO, SET], "up")), p(hold(n, [LOW, MID], "x")), p(hold(n, "nothing", "x"))])]; },
  "king or eight on 973": () => { const [k, e] = ["king", "eight"].map((t) => N("srp", "9s7d3h", `turn-${t}-bet`)); return [k.stand[BTN][0] > e.stand[BTN][0] && of(k, "up", k.groups[NONE]) + of(k, "up") > of(e, "up", e.groups[NONE]) + of(e, "up"), [k, e].map((n) => [p(n.stand[BTN][0]), p(of(n, "up")), p(of(n, "up", n.groups[NONE]))])]; },
  "KQ on 973 and a deuce": () => { const s = unpack(spot("srp", "9s7d3h"), "turn-blank-bet"); const l = s.hands.filter((x) => /^KQ/.test(C.className(C.CLASS[x.c]))).map((x) => x.freq[0]); return [l.length > 0 && mean(l) > 0.5, l.map(p)]; },
  "facing the second bet": () => { const l = TURN().filter(([b]) => ["Kd8c5h", "Td9h4h"].includes(b)).map(([b, t]) => N("srp", b, `turn-${t}-face`)); const weak = l.map((n) => hold(n, [NONE, ACE, LOW], "f")); const good = l.map((n) => hold(n, [TOP, TWO, SET], "f")); return [most(weak, (x) => x > 0.6, 0.85) && most(good, (x) => x < 0.15), [weak.map(p), good.map(p)]]; },

  /* the turn after two checks */
  "raiser's lead gone after two checks": () => { const l = [["Kd8c5h"], ["Ah7h2c"]].map(([b]) => [strong(N("srp", b, "cbet"), BTN) - strong(N("srp", b, "cbet"), BB), strong(N("srp", b, "quiet-first"), BTN) - strong(N("srp", b, "quiet-first"), BB)]); return [all(l, ([a, b]) => a > 0.05 && b < 0.4 * a), l.map((x) => x.map(p))]; },
  "probe bets": () => { const l = boards("srp", "quiet-first").map((b) => N("srp", b, "quiet-first")); const d = (n) => Math.max(...["flush draw", "straight draw", "gutshot"].map((k) => hold(n, k, "up") ?? 0)); return [all(l, (n) => of(n, "x") > 0.4) && most(l, (n) => hold(n, [TOP], "up") > of(n, "up"), 0.65) && most(l, (n) => d(n) > of(n, "up"), 0.65), l.map((n) => [n.acts.length, p(of(n, "up")), p(hold(n, [TOP], "up")), p(d(n))])]; },
  "BB weaker after two checks": () => { const l = boards("srp", "quiet-second").map((b) => [strong(N("srp", b, "quiet-second"), BB), strong(N("srp", b, "quiet-first"), BB)]); return [all(l, ([a, b]) => a <= b + 0.005), l.map((x) => x.map(p))]; },
  "delayed bets with pairs": () => { const l = boards("srp", "quiet-second").map((b) => [hold(N("srp", b, "quiet-second"), [MID, TOP], "up"), hold(N("srp", b, "cbet"), [MID, TOP], "up")]); return [most(l, ([a, b]) => a > b, 0.65), l.map((x) => x.map(p))]; },
  "facing the probe": () => { const l = boards("srp", "quiet-face").map((b) => N("srp", b, "quiet-face")); return [all(l, (n) => hold(n, [MID], "f") < 0.25 && hold(n, "nothing", "f") > 0.5 && hold(n, "nothing", "f") > of(n, "f")), l.map((n) => [p(of(n, "f")), p(hold(n, [MID], "f")), p(hold(n, "nothing", "f"))])]; },

  /* river */
  "bluffs fit the sum": () => { const l = [0, 1, 2].flatMap((r) => bluffs(N("srp", "Kd8c5h", `river${r}-bet`)).filter((x) => x[0] > 0.04)).map(([, b, s]) => [b, s / (1 + 2 * s)]); return [all(l, ([a, b]) => Math.abs(a - b) < 0.07), l.map((x) => x.map(p))]; },
  "turn bluffs": () => { const l = ["Kd8c5h", "Td9h4h"].flatMap((b) => bluffs(N("srp", b, "turn-blank-bet")).filter((x) => x[0] > 0.1 && x[2] > 0.9)); return [all(l, ([, b]) => b > 0.5 && b < 0.7), l.map(([w, b, s]) => [p(w), p(b), p(s)])]; },
  "nothing bluffs before ace high": () => { const l = [["Kd8c5h", 0], ["Ah7h2c", 1]].map(([b, r]) => N("srp", b, `river${r}-bet`)); const w = RIVER().map(([b, r]) => N("srp", b, `river${r}-bet`)).filter((n) => n.groups[NONE][0] > 0.04 && n.groups[ACE][0] > 0.04).map((n) => [of(n, "up", n.groups[NONE]), of(n, "up", n.groups[ACE])]); return [N("srp", "Kd8c5h", "river0-bet").groups[ACE][0] > 0.03 && most(w, ([a, c]) => a > c + 0.1, 0.8) && all(l, (n) => hold(n, [NONE], "x") > 0.2), [w.map((x) => x.map(p)), l.map((n) => p(hold(n, [NONE], "x")))]]; },
  "missed flush draws": () => { const l = [1, 2].map((r) => N("srp", "Td9h4h", `river${r}-bet`)).map((n) => [hold(n, "missed flush draw", "up"), hold(n, "nothing", "up")]); return [all(l, ([a, b]) => a < b - 0.05), l.map((x) => x.map(p))]; },
  "better pairs call more": () => { const l = RIVER().map(([b, r]) => N("srp", b, `river${r}-face`)).filter((n) => n.groups[LOW][0] > 0.04).map((n) => [hold(n, [LOW], "f"), hold(n, [TOP, TWO], "f")]).filter((x) => x[1] !== null); return [most(l, ([a, b]) => a > b, 0.8), l.map((x) => x.map(p))]; },
  "value, bluffs and the middle": () => { const l = [0, 1, 2].map((r) => N("srp", "Kd8c5h", `river${r}-bet`)); return [all(l, (n) => hold(n, [TWO, SET], "up") > 0.8 && hold(n, [NONE], "up") > 0.2 && of(n, "x") > 0.15) && most(l, (n) => hold(n, [LOW, MID], "x") > 0.6, 0.6), l.map((n) => [p(hold(n, [TWO, SET], "up")), p(hold(n, [NONE], "up")), p(hold(n, [LOW, MID], "x"))])]; },
  "rivers near MDF": () => { const l = RIVER().map(([b, r]) => N("srp", b, `river${r}-face`)).map((n) => [of(n, "f"), n.toCall / n.pot]); return [all(l, ([a, b]) => Math.abs(a - b) < 0.09), l.map((x) => x.map(p))]; },

  /* out of position */
  "wins less than its equity": () => { const l = SRP().map((b) => { const n = N("srp", b, "first"); return [n.stand[BB][0], n.ev / n.pot]; }); return [all(l, ([e, w]) => w < e - 0.04 && e > 0.42 && e < 0.52), l.map((x) => x.map(p))]; },
  "suited hands realise more": async () => { const pf = await E.preflop(await realLine("f f f R f c")); const out = { good: [], weak: [] }; for (const b of ["Kd8c5h", "QhJd4c", "Tc7d2s", "7c5d2h", "9s8s6d", "Ah7h2c"]) { const s = unpack(spot("srp", b), "first"); const their = weights(pf.seats[5], s.board); for (const [k, H] of [["good", ["87s", "76s", "65s", "98s", "T9s", "54s", "86s"]], ["weak", ["K9o", "Q9o", "J9o", "T8o", "A4o", "A2o", "A6o", "K8o", "Q8o"]]]) for (const x of s.hands.filter((h) => H.includes(C.className(C.CLASS[h.c])))) { const e = (await E.equity({ a: [[x.c, 1]], b: their, board: C.names(s.board) })).equity; out[k].push([e, sum(x.freq.map((f, i) => f * x.ev[i])) / s.pot]); } } const r = (l) => sum(l.map((x) => x[1])) / sum(l.map((x) => x[0])); return [r(out.good) > r(out.weak) + 0.05, [p(r(out.good)), p(r(out.weak)), out.good.length, out.weak.length]]; },
  "UTG after a check": () => { const l = boards("oop", "vsstab").map((b) => N("oop", b, "vsstab")); return [most(l, (n) => (hold(n, [SET], "up") ?? 1) > 0.6) && most(l, (n) => (hold(n, [MID, TOP], "c") ?? 1) > 0.7), l.map((n) => [p(hold(n, [SET], "up") ?? 1), p(hold(n, [MID, TOP], "c") ?? 1), p(of(n, "f"))])]; },

  /* big opens, other stacks, 3-bet pots */
  "raiser's lead after a big open": () => { const l = boards("live", "cbet").map((b) => [N("srp", b, "cbet").stand[BTN][0], N("live", b, "cbet").stand[BTN][0]]); return [all(l, ([a, b]) => b < a), l.map((x) => x.map(p))]; },
  "BTN after a big open": () => { const l = boards("live", "cbet").map((b) => [of(N("srp", b, "cbet"), "up"), of(N("live", b, "cbet"), "up")]); return [all(l, ([a, b]) => b < a + 0.05) && l.some(([a, b]) => b < a - 0.06), l.map((x) => x.map(p))]; },
  "BB after a big open": () => { const l = boards("live", "small").map((b) => [of(N("srp", b, "small"), "f"), of(N("live", b, "small"), "f")]); const m = boards("live", "small").map((b) => N("live", b, "small")); return [all(l, ([a, b]) => b < a + 0.04 && b > a - 0.12) && all(m, (n) => hold(n, [MID, TOP], "f") < 0.1 && hold(n, "nothing", "f") > 0.55), [l.map((x) => x.map(p)), m.map((n) => [p(hold(n, [MID, TOP], "f")), p(hold(n, "nothing", "f"))])]]; },
  "top pair by stack": () => { const [a, b] = ["deep40", "deep200"].map((id) => hold(N(id, "Kd8c5h", "small"), [TOP], "up")); return [a > b + 0.1, [p(a), p(b)]]; },
  "3-bet pots by flop": () => { const u = (b) => of(N("3bet", b, "first"), "up"); return [u("Kd8c5h") > 0.55 && u("Ah7h2c") < u("Kd8c5h") - 0.1 && u("9s8s6d") < u("Kd8c5h") - 0.1, ["Kd8c5h", "Ah7h2c", "QhJd4c", "9s8s6d", "7c5d2h"].map((b) => [b, p(u(b))])]; },
  "big bets on 986 in a 3-bet pot": () => { const n = N("3bet", "9s8s6d", "first"); return [small(n) < 0.3, p(small(n))]; },
  "3-bettor's lead by flop": () => { const l = ["9s8s6d", "Kd8c5h"].map((b) => N("3bet", b, "first")).map((n) => strong(n, BB) - strong(n, BTN)); return [l[0] < 0.02 && l[1] > 0.1, l.map(p)]; },
  "3-bettor holds the big pairs": async () => { const pf = await E.preflop(await realLine("f f f R f R c")); const w = (s) => sum(["AA", "KK", "QQ"].map((h) => pf.seats[s].reach[C.classFrom(h)])); return [w(1) > 2 * w(5), [w(1), w(5)].map((x) => Math.round(x * 100) / 100)]; },
  "missed hands go on in 3-bet pots": () => { const l = boards("3bet", "face").map((b) => N("3bet", b, "face")); return [all(l, (n) => hold(n, [NONE, ACE], "f") < 0.75), l.map((n) => p(hold(n, [NONE, ACE], "f")))]; },
};

/* ---------- several players, from the stored multiway pots ---------- */

const L = await load("multiway-lib.js");
let packs;
/** BTN raising into both blinds, and the same flop against BB alone: [{multi, solo}] */
const crowds = () => (packs ??= L.multiIndex().then((all) => Promise.all(all.filter((x) => x.solo && x.match === "btn-sb-bb").map(async (x) => ({ multi: await L.openPot(x.id), solo: await L.openPot(x.solo) })))));
const [multi, solo] = [0, 1];
/** f on BTN's decision after everybody checked: [[several players, one opponent]] per flop. */
const checkedOn = async (f) => (await crowds()).map((x) => [x.multi, x.solo].map((o) => { const v = L.checkedTo(o, "BTN"); return f(v, L.byKind(v)); }));
/** Every player who faces the usual bet, the ones before folding: [{name, fold, pair, price}] */
const faces = (o) => { const out = []; let u = L.follow(L.checkedTo(o, "BTN"), ["b"]); for (; u && u.toCall > 0; u = L.follow(u, ["f"])) { const k = L.byKind(u); out.push({ name: u.name, fold: L.foldShare(u), pair: k.pair && L.foldShare(u, k.pair.mix), price: u.toCall / u.pot }); } return out; };
Object.assign(CHECKS, {
  "nothing bets less in a crowd": async () => { const l = await checkedOn((v, k) => L.betShare(v, k.air.mix)); return [all(l, (x) => x[multi] < x[solo]), l.map((x) => x.map(p))]; },
  "draws may check more than nothing": async () => { const l = await checkedOn((v, k) => [L.betShare(v, k.draw.mix), L.betShare(v, k.air.mix)]); return [l.some((x) => x[multi][0] < x[multi][1]), l.map((x) => x.map((y) => y.map(p)))]; },
  "the same hand has less in a crowd": async () => { const l = await checkedOn((v, k) => ["strong", "top", "pair"].map((t) => k[t].eq)); return [all(l, (x) => x[multi].every((e, i) => e < x[solo][i])), l.map((x) => x.map((y) => y.map(p)))]; },
  "middling pairs check in a crowd": async () => { const l = await checkedOn((v, k) => L.betShare(v, k.pair.mix)); return [all(l, (x) => x[multi] < 0.5), l.map((x) => x.map(p))]; },
  "strong hands bet in a crowd": async () => { const l = await checkedOn((v, k) => L.betShare(v, k.strong.mix)); return [all(l, (x) => x[multi] > 0.6), l.map((x) => x.map(p))]; },
  "last to act defends more": async () => { const l = (await crowds()).map((x) => faces(x.multi)); return [all(l, ([sb, b]) => b.fold < sb.fold && b.pair < sb.pair), l.map((x) => x.map((y) => [y.name, p(y.fold), p(y.pair)]))]; },
  "sharing the defence": async () => { const l = (await crowds()).map((x) => [faces(x.multi), faces(x.solo)]); return [all(l, ([m, [one]]) => mean(m.map((y) => y.fold)) > one.fold && m[0].fold * m[1].fold < one.fold + 0.05), l.map((x) => x.map((y) => y.map((z) => [z.name, p(z.fold), p(z.price)])))]; },
});

/* ---------- cheap measurements behind single sentences ---------- */

Object.assign(CHECKS, {
  /* Rivers after two bets: how far the caller's own cards move the share of bluffs among hands of one kind, and how far a habit does. */
  "blockers against habits": () => {
    const l = RIVER().filter(([b]) => ["Kd8c5h", "Td9h4h"].includes(b)).map(([b, r]) => {
      const s = spot("srp", b);
      const n = s.nodes[`river${r}-bet`];
      const bets = n.chart.flatMap(([k, share, ...f]) => C.COMBOS.filter((c, i) => C.CLASS[i] === k && !c.some((x) => n.board.includes(x))).map((c) => [c, share * sum(n.acts.map((a, i) => (K(a) === "up" ? f[i] : 0))), C.read(c, n.board).group < LOW + 1]));
      const share = (keep, w = 1) => { let [a, b] = [0, 0]; for (const [c, x, bluff] of bets) if (keep(c)) bluff ? (a += x * w) : (b += x); return a / (a + b); };
      const mine = unpack(s, `river${r}-face`).hands.map((h) => C.COMBOS[h.c]).map((c) => [C.read(c, n.board).group, share((x) => !x.some((y) => c.includes(y)))]);
      const off = [LOW, MID, TOP].flatMap((g) => { const v = mine.filter((x) => x[0] === g).map((x) => x[1]); return v.map((x) => Math.abs(x - mean(v))); });
      return [mean(off), share(() => true) - share(() => true, 0.5)];
    });
    return [all(l, ([own, habit]) => own < 0.04 && habit > 3 * own), l.map((x) => x.map(p))];
  },
  "BB raises behind a small blind call": async () => { const x = await chart("f f f R c"); return [x.up > 0.03, p(x.up)]; },
  "small pairs want deep stacks": async () => { const l = await Promise.all([100, 200].map((stack) => chart("f f f R f R", { stack }))); const v = l.map((x) => mean(["22", "33", "44"].map((h) => x.at(h).c))); return [l[0].pf.toCall === l[1].pf.toCall && v[1] > v[0] + 0.2, [v.map(p), l.map((x) => x.pf.toCall)]]; },
  "deep stacks like suited hands": async () => { const l = await Promise.all([40, 200].map((stack) => chart("f f R", { stack }))); const v = l.map((x) => [mean(["76s", "65s", "54s", "T9s", "JTs"].map((h) => x.at(h).c)), mean(["AJo", "KQo", "AQo"].map((h) => x.at(h).up))]); return [v[1][0] > v[0][0] + 0.08 && v[1][1] < v[0][1] - 0.08, v.map((x) => x.map(p))]; },
  "straight outs": () => { const outs = (h, b) => C.COMBOS.flat().filter((x, i, l) => l.indexOf(x) === i && ![...C.parse(h), ...C.parse(b)].includes(x) && C.read(C.parse(h), [...C.parse(b), x]).group >= 5 && !C.read(C.parse(h), [...C.parse(b), x]).label.includes("pair")).length; const v = [outs("8c7d", "6h5sKc"), outs("8c7d", "5h4sKc")]; return [v[0] === 8 && v[1] === 4, v]; },
  "weak hands suffer first in a crowd": async () => {
    const l = await Promise.all((await crowds()).map(async ({ multi: o }) => {
      const v = o.node(0, []);
      const g = { weak: [0, 0], strong: [0, 0] };
      for (const [c, h] of v.hands) { const w = v.reach[v.p][c]; const k = C.read(C.COMBOS[c], v.board).group < 3 ? "weak" : "strong"; if (w && h.eq != null) (g[k][0] += w * h.eq), (g[k][1] += (w * sum(h.freq.map((f, i) => f * h.ev[i]))) / v.pot); }
      return [v.name, ...Object.values(g).map(([e, x]) => x / e)];
    }));
    return [all(l, ([n, w, s]) => n === "SB" && w < 0.75 && w < s), l.map(([n, ...x]) => [n, ...x.map(p)])];
  },
  "flush draws on one suit": () => { const [a, b] = ["small", "big"].map((k) => hold(N("srp", "Js6s3s", k), "flush draw", "f")); return [a < 0.05 && b > 0.15 && b < 0.6, [p(a), p(b)]]; },
});

Object.assign(CHECKS, LATE);

/** The questions of the lessons that the solver answers from a stored spot: is the hand held, is the answer clear? */
export function asked(lessons) {
  return lessons.flatMap((l) => l.checks.filter((c) => c.solver?.spot).map((c) => {
    const { spot: id, board, node, kind } = c.solver;
    const n = { ...unpack(spot(id, board), node) };
    return { lesson: l.id, q: c.q, kind, ...askKind(n, kind) };
  }));
}
export const names = Object.keys(CHECKS);
/** For wide.mjs, which holds the same sentences against more flops. */
export const tools = { of, hold, bluffs, strong, small, avgSize, mean, most, all, p, boards, NONE, ACE, LOW, MID, TOP, TWO, SET, BB, BTN };
export { stop };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [k, f] of Object.entries(CHECKS)) {
    try {
      const [ok, say] = await f();
      console.log(ok ? "holds" : "FALSE", k, JSON.stringify(say));
    } catch (e) {
      console.log("  ?  ", k, e.message);
    }
  }
  await stop();
}
