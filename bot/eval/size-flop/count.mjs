// Counts a rule for size marks on what rows.mjs wrote. node count.mjs grid FILE.. | node count.mjs judge FILE..     Plan and limits: ../SIZE-FLOP.md
import fs from "node:fs";
import readline from "node:readline";
const [W, , , , SIZE, , SHARE, LOSS, MIX, , BOTH, ALL, THERE, FAV, OFTEN] = Array(16).keys();
export const LIMITS = { turned: 1.5, large: 0.3, least: 5 };
const LARGE = 0.025;
export const TRUE = { wrong: (r) => r[BOTH] >= 0.005 && r[THERE] < 0.15 && !r[FAV], fine: (r) => r[ALL] < 0.005 || r[OFTEN] >= 0.15 };
export const wrong = (line, seldom = 0.15, mix = 0) => (r) => r[SHARE] < seldom && r[LOSS] >= line && r[MIX] >= mix;
export const fine = (share, loss = 1) => (r) => r[SHARE] >= share && r[LOSS] < loss;
export async function load(file) {
  const out = [];
  for await (const l of readline.createInterface({ input: fs.createReadStream(file) })) out.push(JSON.parse(l));
  return out;
}
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const err = (l) => (l.length > 1 ? Math.sqrt(l.reduce((a, b) => a + (b - mean(l)) ** 2, 0) / (l.length - 1) / l.length) : NaN);
/** `of`: the flop a pair belongs to; pairs of one flop (other sources of ranges) are averaged first. */
export function count(pairs, kind, rule, of = (p) => p.id) {
  const by = {};
  for (const p of pairs) {
    const t = { all: 0, given: 0, turned: 0, large: 0 };
    for (const r of p.rows) {
      t.all += r[W];
      if (!rule(r)) continue;
      t.given += r[W];
      if (TRUE[kind](r)) continue;
      t.turned += r[W];
      if ((kind === "wrong" ? r[LOSS] : r[ALL]) >= LARGE) t.large += r[W];
    }
    (by[of(p)] ??= []).push(t);
  }
  const f = Object.entries(by).map(([id, l]) => ({ id, share: 100 * mean(l.map((t) => (t.all ? t.given / t.all : 0))), given: mean(l.map((t) => t.given)), t: mean(l.map((t) => t.turned)), l: mean(l.map((t) => t.large)) }));
  const g = f.filter((x) => x.given > 0);
  const [turned, large] = [g.map((x) => (100 * x.t) / x.given), g.map((x) => (100 * x.l) / x.given)];
  const all = g.reduce((a, x) => a + x.given, 0);
  const pool = ["t", "l"].map((k) => (100 * g.reduce((a, x) => a + x[k], 0)) / (all || 1));
  const r = { flops: f.length, with: g.length, share: mean(f.map((x) => x.share)), turned: mean(turned), te: err(turned), large: mean(large), le: err(large), pool, worst: g.map((x, i) => [x.id, turned[i], large[i]]).sort((a, b) => b[1] - a[1]).slice(0, 3) };
  const met = r.turned <= LIMITS.turned && r.large <= LIMITS.large && pool[0] <= LIMITS.turned && pool[1] <= LIMITS.large;
  r.verdict = !g.length ? "no marks" : !met ? "fails" : r.turned + r.te <= LIMITS.turned && r.large + r.le <= LIMITS.large ? (r.share >= LIMITS.least ? "PASSES" : "true, but too few marks") : "only just";
  return r;
}
export const say = (name, r) => console.log(`${name.padEnd(34)} ${String(r.with).padStart(3)} of ${r.flops} flops | marked ${r.share.toFixed(1).padStart(4)}% | turned ${r.turned.toFixed(2)} +-${r.te.toFixed(2)}, all marks ${r.pool[0].toFixed(2)} | large ${r.large.toFixed(2)} +-${r.le.toFixed(2)}, all marks ${r.pool[1].toFixed(2)} | ${r.verdict}`);
/** "btn-bb_dec23-AcJsTs" and its two sisters are one flop. */
export const flop = (p) => p.id.replace(/_[a-z0-9]+(?=-)/, "");
/** The rule under test (part 2 of the plan). "Too big": the hand's best size, by value, is a smaller one. */
export function rules(pairs) {
  for (const p of pairs) {
    const best = {};
    for (const r of p.rows) if (!best[r[1]] || r[LOSS] < best[r[1]][LOSS]) best[r[1]] = r;
    for (const r of p.rows) r.big = r[SIZE] > best[r[1]][SIZE];
  }
  return { wrong: (r) => r.big && wrong(0.03)(r), fine: fine(0.25) };
}
const [, , mode, ...files] = process.argv;
if (mode === "judge") {
  const P = (await Promise.all(files.map(load))).flat();
  const R = rules(P);
  for (const kind of ["wrong", "fine"]) {
    const r = count(P, kind, R[kind], flop);
    say(`${kind}, all`, r);
    const marks = new Set(P.flatMap((p) => p.rows.filter(R[kind]).map((x) => [flop(p), x[17], x[16], x[SIZE]].join())));
    console.log(`   marks counted as hand class, size and decision: ${marks.size}${kind === "wrong" && marks.size < 30 ? ", under 30: NOT TESTED" : ""}`);
    console.log("   worst:", r.worst.map(([id, t, l]) => `${id} ${t.toFixed(2)}/${l.toFixed(2)}`).join(", "));
    const parts = { pot: (p) => flop(p).replace(/-[^-]*$/, ""), source: (p) => /_([a-z0-9]+)-/.exec(p.id)?.[1] || "-" };
    for (const key of Object.values(parts)) for (const x of [...new Set(P.map(key))]) say(`   ${x}`, count(P.filter((p) => key(p) === x), kind, R[kind], flop));
  }
}
if (mode === "grid") for (const f of files) {
  const P = await load(f);
  console.log(`\n== ${P[0].set}`);
  for (const line of [0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.06, 0.08]) for (const seldom of [0.15, 0.05]) say(`wrong from ${100 * line}%, under ${seldom}`, count(P, "wrong", wrong(line, seldom), flop));
  for (const line of [0.02, 0.03, 0.04]) say(`wrong from ${100 * line}%, range 1%+`, count(P, "wrong", wrong(line, 0.15, 0.01), flop));
  for (const share of [0.15, 0.3, 0.5, 0.7]) say(`fine from a share of ${share}`, count(P, "fine", fine(share), flop));
}
