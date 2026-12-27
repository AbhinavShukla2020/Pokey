// The sentences of the course held against more flops than the lessons show (wide.json, made by `jobs.sh evidence`).
//   node trainer/test/learn/wide.mjs     every check with how often it held, and the sentences behind those that did not
// A check in claims.mjs that goes through every flop of a kind is simply run again on both books together. Those that
// name their flops have a counterpart here under the same name: [flops on which it held or not, the part that must].
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as C from "./claims.mjs";

const { of, hold, bluffs, strong, mean, all, p, boards, NONE, ACE, LOW, MID, TOP, TWO, SET, BB, BTN } = C.tools;
const at = process.env.WIDE || new URL("wide.json", import.meta.url); // another file to try things out
const read = (u) => JSON.parse(fs.readFileSync(u));
const own = read(new URL("../../web/data/lesson-spots.json", import.meta.url));
export const extra = fs.existsSync(at) ? read(at) : null;
/** Evidence from other charts than the lessons' own proves nothing about them. */
export const stale = !!extra && extra.preflop !== own.preflop;
const both = [...own.spots, ...(extra?.spots || [])];

/** Every flop with this decision: f(node, board) -> [holds, figures] or null when it has nothing to say there. */
const each = (id, node, f) => boards(id, node).map((b) => [b, f(C.N(id, b, node), b)]).filter((x) => x[1]).map(([b, [ok, ...say]]) => [b, ok, ...say]);
const rivers = (f, kind = "bet") => [0, 1, 2].flatMap((r) => each("srp", `river${r}-${kind}`, f));
const has = (n, k, w = 0.03) => (n.hopes[k]?.[0] || 0) > w;
const suits = (b) => new Set(b.match(/[cdhs]/g)).size;
const DRAWS = ["flush draw", "straight draw", "gutshot"];
const drawn = (n, k) => { const l = DRAWS.filter((d) => has(n, d, 0.01)); const w = l.map((d) => n.hopes[d][0]); return l.length ? l.reduce((s, d, i) => s + w[i] * hold(n, d, k), 0) / w.reduce((a, b) => a + b) : null; };
/** The same flops after a small and a large open from each seat. */
const opens = (node, f) => [["srp", "live"], ["utg", "utgL"], ["co", "coL"]].flatMap(([a, b]) => boards(b, node).filter((x) => boards(a, node).includes(x)).map((x) => { const [ok, ...say] = f(C.N(a, x, node), C.N(b, x, node)); return [`${b} ${x}`, ok, ...say]; }));

export const WIDER = {
  // Two thirds, since the lessons' own flops have only three of these; on 27 December 2026 it was 14 of 19 with wide.json, and 9 of 11 for the draws below.
  "missed flush draws": () => [rivers((n) => has(n, "missed flush draw") && has(n, "nothing") && ((a, b) => [a < b, p(a), p(b)])(hold(n, "missed flush draw", "up"), hold(n, "nothing", "up"))), 0.65],
  "bluffs fit the sum": () => [rivers((n) => { const l = bluffs(n).filter((x) => x[0] > 0.04).map(([, b, s]) => [b, s / (1 + 2 * s)]); return l.length > 0 && [all(l, ([a, b]) => Math.abs(a - b) < 0.1), ...l.map((x) => x.map(p))]; }), 0.8],
  "turn bluffs": () => [each("srp", "turn-blank-bet", (n) => { const l = bluffs(n).filter((x) => x[0] > 0.1 && x[2] > 0.9); return l.length > 0 && [all(l, (x) => x[1] > 0.5), ...l.map((x) => p(x[1]))]; }), 0.8],
  "nothing bluffs before ace high": () => [rivers((n) => n.groups[NONE][0] > 0.04 && n.groups[ACE][0] > 0.04 && ((a, b) => [a > b, p(a), p(b)])(of(n, "up", n.groups[NONE]), of(n, "up", n.groups[ACE]))), 0.8],
  "value, bluffs and the middle": () => [rivers((n) => { const [v, b, m] = [hold(n, [TWO, SET], "up"), hold(n, [NONE], "up"), hold(n, [LOW, MID], "x")]; return [(v ?? 1) > 0.7 && (b ?? 1) > 0.15 && (m ?? 1) > 0.5, ...[v ?? 1, b ?? 1, m ?? 1].map(p)]; }), 0.75],
  "draws barrel": () => [each("srp", "turn-blank-bet", (n) => { const a = drawn(n, "up"); return a !== null && has(n, "nothing") && [a > hold(n, "nothing", "up"), p(a), p(hold(n, "nothing", "up"))]; }), 0.85],
  "blank turn": () => [each("srp", "turn-blank-bet", (n) => { const [v, m] = [hold(n, [TWO, SET, TOP], "up"), hold(n, [LOW, MID], "x")]; return [v > 0.6 && (m ?? 1) > 0.5, p(v), p(m ?? 1)]; }), 0.8],
  "caller is stronger on the turn": () => [each("srp", "turn-blank-bet", (n, b) => { const a = C.N("srp", b, "cbet").stand[BTN][0]; return [n.stand[BTN][0] < a, p(a), p(n.stand[BTN][0])]; }), 0.85],
  "facing the second bet": () => [each("srp", "turn-blank-face", (n) => { const [w, g] = [hold(n, [NONE, ACE, LOW], "f"), hold(n, [TOP, TWO, SET], "f")]; return [w > 0.5 && g < 0.2, p(w), p(g)]; }), 0.8],
  "draws fold the turn": () => [each("srp", "turn-blank-face", (n) => has(n, "gutshot", 0.01) && [hold(n, "gutshot", "f") > 0.5, p(hold(n, "gutshot", "f"))]), 0.65],
  "flush draws never fold the flop": () => [["small", "big"].flatMap((k) => each("srp", k, (n, b) => suits(b) === 2 && has(n, "flush draw", 0.01) && [hold(n, "flush draw", "f") < 0.05, p(hold(n, "flush draw", "f"))])), 1],
  "flush draws bet": () => [each("srp", "cbet", (n) => has(n, "flush draw", 0.01) && [hold(n, "flush draw", "up") > of(n, "up"), p(hold(n, "flush draw", "up")), p(of(n, "up"))]), 0.8],
  "raiser's lead gone after two checks": () => [each("srp", "quiet-first", (n, b) => { const c = C.N("srp", b, "cbet"); const [x, y] = [c, n].map((m) => strong(m, BTN) - strong(m, BB)); return x > 0.03 && [y < 0.5 * x, p(x), p(y)]; }), 0.8],
  "probe bets": () => [each("srp", "quiet-first", (n) => { const [t, d, u] = [hold(n, [TOP], "up"), drawn(n, "up"), of(n, "up")]; return [of(n, "x") > 0.4 && (t ?? 1) > u && (d ?? 1) > u, p(u), p(t ?? 1), p(d ?? 1)]; }), 0.65],
  "delayed bets with pairs": () => [each("srp", "quiet-second", (n, b) => { const [x, y] = [hold(n, [MID, TOP], "up"), hold(C.N("srp", b, "cbet"), [MID, TOP], "up")]; return x !== null && y !== null && [x > y, p(y), p(x)]; }), 0.65],
  "facing the probe": () => [each("srp", "quiet-face", (n) => { const [m, z] = [hold(n, [MID], "f") ?? 0, hold(n, "nothing", "f")]; return z !== null && [m < 0.3 && z > of(n, "f"), p(m), p(z), p(of(n, "f"))]; }), 0.8],
  "raiser's lead after a big open": () => [opens("cbet", (a, b) => [b.stand[BTN][0] < a.stand[BTN][0] + 0.005, p(a.stand[BTN][0]), p(b.stand[BTN][0])]), 0.8],
  "BTN after a big open": () => [opens("cbet", (a, b) => [of(b, "up") < of(a, "up") + 0.05, p(of(a, "up")), p(of(b, "up"))]), 0.8],
  "BB after a big open": () => [opens("small", (a, b) => [of(b, "f") < of(a, "f") + 0.05, p(of(a, "f")), p(of(b, "f"))]), 0.8],
};
/** What 3-bet pots do after the flop: no sentence says anything about it yet, so only the figures. */
const LOOK = {
  "3-bettor out of position, second bet": () => each("3bet", "turn-bet", (n) => [true, "bets", p(of(n, "up")), "best", p(hold(n, [TOP, TWO, SET], "up")), "nothing", p(hold(n, [NONE], "up") ?? 0)]),
  "3-bettor in position, second bet": () => each("3bip", "turn-bet", (n) => [true, "bets", p(of(n, "up")), "best", p(hold(n, [TOP, TWO, SET], "up")), "nothing", p(hold(n, [NONE], "up") ?? 0)]),
  "caller against the second bet": () => ["3bet", "3bip"].flatMap((id) => each(id, "turn-face", (n) => [true, "folds", p(of(n, "f")), "middling pairs", p(hold(n, [MID], "f") ?? 0), "best", p(hold(n, [TOP, TWO, SET], "f") ?? 0)])),
  "3-bettor on the river": () => ["3bet", "3bip"].flatMap((id) => each(id, "river-bet", (n) => [true, "bets", p(of(n, "up")), "bluffs in each size", bluffs(n).filter((x) => x[0] > 0.04).map(([, b, s]) => [p(s), p(b)])])),
};

/** {name: {ok, held, of, list}} for every check that rests on solved spots, on both books together. */
export async function run() {
  const old = C.useBook(both);
  const out = {};
  try {
    for (const k of C.names) {
      if (WIDER[k]) {
        const [list, part] = WIDER[k]();
        const held = list.filter((x) => x[1]).length;
        out[k] = { ok: list.length > 0 && held >= part * list.length, held, of: list.length, list };
      } else if (/\b(SRP|RIVER|boards)\(/.test(String(C.CHECKS[k]))) {
        const [ok, list] = await C.CHECKS[k]();
        out[k] = { ok, list };
      }
    }
  } finally {
    C.useBook(old);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ledger = read(new URL("ledger.json", import.meta.url));
  const needs = (k) => Object.entries(ledger).flatMap(([l, x]) => Object.entries(x).filter(([, v]) => [v].flat().includes("data: " + k)).map(([t]) => `      ${l}: ${t}`));
  console.log(extra ? `${extra.spots.length} more spots, solved ${extra.made}${stale ? ", FROM OTHER CHARTS than the lessons: solve them again" : ""}` : "no wide.json yet, only the lessons' own flops");
  for (const [k, r] of Object.entries(await run())) {
    console.log(r.ok ? "holds" : "FALSE", k, r.of === undefined ? "" : `${r.held} of ${r.of}`, JSON.stringify(r.list));
    if (!r.ok) console.log(needs(k).join("\n"));
  }
  const old = C.useBook(both);
  for (const [k, f] of Object.entries(LOOK)) console.log("  -  ", k, JSON.stringify(f()));
  C.useBook(old);
  await C.stop();
}
