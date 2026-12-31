// Counts marks on turns and rivers whose flop was treated as not stored.   Plan and limits: LATER-STREETS.md
//   node bot/eval/later-streets-count.mjs FOLDER [SOURCES, default XD]
// FOLDER holds what typed-flops.mjs (branch typed-flops) or later-streets.mjs wrote: for each flop its lines, for each line the decisions of the turn (t) and river (r) behind the
// stored flop (A) and behind other ranges (D the device's flop, X the exact one to 0.3%, S similar flops). A source with a shifted twin (D has d, S has s) is also counted with a mark only where both give the same.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
const web = new URL("../../trainer/", import.meta.url);
const M = await import(new URL("web/js/model.js", web));
const { COMBOS } = await import(new URL("web/js/cards.js", web));

const LIMIT = M.LATE_LINE;
const sum = (l) => l.reduce((a, b) => a + b, 0);
/** A decision as grade() wants it, from a written row. How exact its solve was is not in the row: turns end at 0.2% or less, which stays under the line of 1.5%. */
export const decision = (n, h, river, on = false) => ({
  kind: "postflop", key: "x|", street: river ? 3 : 2, board: [], pot: n.pot, toCall: n.call, history: [], hero: { seat: n.p, cards: COMBOS[h[0]] }, exploit: river ? 0.0001 : 0.002,
  seats: [0, 1].map((p) => ({ name: p ? "IP" : "OOP", stack: n.stacks[p], bet: n.bets[p], folded: false })), acts: n.acts.map(M.readAct), freq: h[2], ev: h[3], view: { rare: on ? 1 : n.rare, stacks: n.stacks, bets: n.bets, player: n.p },
});
/** What is really so behind the stored flop: for every action {fine, share: what it loses}. `line`: under this a loss is no mistake. */
export function truth(n, h, river, line = LIMIT) {
  const d = decision(n, h, river, true);
  const base = Math.max(n.call > 0 ? M.price(d).win : n.pot, 1);
  const deep = river ? M.deepOnes(d) : [];
  const plain = (f, e) => f.map((x, i) => ({ share: Math.max(0, Math.max(...e) - e[i]) / base })).map((y, i) => ({ ...y, fine: f[i] >= Math.max(...f) - 1e-6 || f[i] >= 0.15 || y.share < line }));
  const out = plain(d.freq, d.ev);
  const rest = d.acts.map((_, i) => i).filter((i) => !deep.includes(i));
  if (deep.length && rest.length) {
    const [f, e] = [rest.map((i) => d.freq[i]), rest.map((i) => d.ev[i])];
    f[e.indexOf(Math.max(...e))] += sum(deep.map((i) => d.freq[i])); // the all-in set aside, as deepOnes() has it
    plain(f, e).forEach((y, k) => (out[rest[k]] = y));
  }
  return out;
}
/** The app's mark: 1 right, 0 wrong, null none. `line`: no grade for a seldom play that loses under this. */
export function mark(d, i, line = 0) {
  const g = M.grade(d, i);
  if (!M.counts(g)) return null;
  return g.score === 100 ? 1 : line && d.freq[i] < 0.15 && g.share < line ? null : 0;
}
const size = (a) => parseFloat(a.slice(1)) || 0;
const place = (acts, a) => { const k = acts.indexOf(a); return k >= 0 ? k : acts.findIndex((b) => b[0] === a[0] && size(a) && Math.abs(size(b) / size(a) - 1) < 0.03); };

/** One street of one line: {all, given, wrong, false, missed, ...} by weight, and the same by group. Marks from N, truth and weights from A, `twin`: the shifted rows. */
export function count(N, A, river, { line = 0, twin = null } = {}) {
  const by = new Map();
  const at = (k) => by.get(k) || by.set(k, { all: 0, given: 0, bad: 0, strict: 0, large: 0, no: 0, falseNo: 0 }).get(k);
  for (const a of A || []) {
    const n = N?.find((x) => x.at === a.at);
    const s = twin && twin.find((x) => x.at === a.at);
    if (!n || (twin && !s)) continue;
    const ix = a.acts.map((x) => place(n.acts, x));
    const sx = s && a.acts.map((x) => place(s.acts, x));
    const mine = new Map(n.hands.map((h) => [h[0], h]));
    const shifted = s && new Map(s.hands.map((h) => [h[0], h]));
    const tot = sum(a.hands.map((h) => h[1])) || 1;
    for (const h of a.hands) {
      const g = mine.get(h[0]);
      const g2 = shifted?.get(h[0]);
      if (!g || (twin && !g2)) continue;
      const w = (a.came * h[1]) / tot;
      const [T, H, d, d2] = [truth(a, h, river), truth(a, h, river, 0.005), decision(n, g, river), g2 && decision(s, g2, river)];
      a.acts.forEach((_, i) => {
        if (ix[i] < 0) return;
        let m = mark(d, ix[i], line);
        if (m !== null && twin && (sx[i] < 0 || mark(d2, sx[i], line) !== m)) m = null;
        for (const k of ["all", a.call > 0 ? "facing a bet" : "no bet yet"]) {
          const o = at(k);
          o.all += w;
          if (m === null) continue;
          o.given += w;
          const off = !!m !== T[i].fine;
          if (off) o.bad += w;
          if (!!m !== H[i].fine) o.strict += w;
          const cost = m ? T[i].share : M.grade(d, ix[i]).share;
          if (off && cost >= 0.025) o.large += w;
          if (!m) { o.no += w; if (off) o.falseNo += w; }
        }
      });
    }
  }
  return by;
}

const R = "23456789TJQKA";
export function groupsOf(r, L) {
  const b = r.id.split("-").at(-1);
  const [ranks, suits] = [[0, 2, 4].map((i) => R.indexOf(b[i])), new Set([1, 3, 5].map((i) => b[i])).size];
  const hi = Math.max(...ranks);
  const pot = r.id.slice(0, -7);
  const bets = L.flop.filter((a) => /^[br]/.test(a));
  const share = bets.length ? size(bets[0]) / (r.lines[0].t.A[0].pot - 2 * Math.max(0, ...r.lines[0].flop.map(size))) : 0;
  return [`pot ${pot}`, `kind: ${/3/.test(pot) ? "3-bet pots" : /-bb$/.test(pot) ? (pot === "sb-bb" ? "blind against blind" : "raised, big blind calls") : "raised, other"}`, `suits: ${["", "one", "two", "three"][suits]}`,
    new Set(ranks).size < 3 ? "paired" : "not paired", `high card: ${hi === 12 ? "A" : hi >= 10 ? "K or Q" : hi >= 8 ? "J or T" : "9 or lower"}`,
    `flop line: ${!bets.length ? "checked through" : bets.length > 1 ? "raised" : share < 0.5 ? "33% called" : share < 1 ? "75% called" : "130% called"}`];
}
/** Of all b the share of a, in percent, every flop alike, with the jackknife error over flops. */
export function mean(rows, a, b) {
  const l = rows.filter((x) => x.all > 0).map((x) => [x[a] / x.all, x[b] / x.all]);
  const [A, B] = [0, 1].map((k) => sum(l.map((x) => x[k])));
  if (!B) return [0, 0];
  const j = l.map(([x, y]) => (B - y > 0 ? (100 * (A - x)) / (B - y) : 0));
  const m = sum(j) / j.length;
  return [(100 * A) / B, l.length > 1 ? Math.sqrt(((l.length - 1) / l.length) * sum(j.map((x) => (x - m) ** 2))) : 99];
}
/** One row for each flop: {group: sums}, the lines of the flop alike. */
export function perFlop(r, street, who, opt = {}) {
  const out = {};
  for (const L of r.lines) {
    const [N, A] = [L[street]?.[who], L[street]?.A];
    if (!N || !A) continue;
    const by = count(N, A, street === "r", { ...opt, twin: opt.shifted ? L[street][who.toLowerCase()] || [] : null });
    const all = by.get("all");
    if (!all) continue;
    for (const [k, o] of [...by, ...groupsOf(r, L).map((g) => [g, all])]) {
      const x = (out[k] ??= { all: 0, given: 0, bad: 0, strict: 0, large: 0, no: 0, falseNo: 0 });
      for (const q in x) x[q] += o[q] / all.all;
    }
  }
  return out;
}
export const read = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith(".json.gz")).sort().map((f) => JSON.parse(gunzipSync(fs.readFileSync(path.join(dir, f))))).filter((r) => !r.failed && r.lines.length);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = read(process.argv[2]);
  const second = process.env.FIRST ? new Set(JSON.parse(fs.readFileSync(process.env.FIRST)).first) : null; // typed-flops-list.json
  const f = ([m, e]) => `${m.toFixed(2)}+-${e.toFixed(2)}`;
  console.log(all.length, "flops,", sum(all.map((r) => r.lines.length)), "lines,", sum(all.map((r) => r.lines.filter((L) => L.r?.A).length)), "rivers");
  for (const who of [...(process.argv[3] || "XD")]) for (const street of ["t", "r"]) for (const line of [0, 0.025, 0.04]) for (const shifted of all.some((r) => r.lines.some((L) => L.t[who.toLowerCase()])) ? [false, true] : [false]) {
    const say = (name, set, groups) => {
      const rows = set.map((r) => perFlop(r, street, who, { line, shifted }));
      const l = rows.map((x) => x.all).filter(Boolean);
      const m = mean(l, "bad", "given");
      console.log(`${who} ${street === "t" ? "turn " : "river"} line ${line ? 100 * line : 1.5}%${shifted ? " same when shifted" : ""} ${name}: ${l.length} flops, graded ${f(mean(l, "given", "all"))}, WRONG ${f(m)} ${m[0] <= 1 && m[0] + m[1] <= 1 ? "meets" : m[0] <= 1 ? "only just" : "misses"}, large ${f(mean(l, "large", "given"))}, by the harder truth ${f(mean(l, "strict", "given"))}, of the marks "wrong" false ${f(mean(l, "falseNo", "no"))}`);
      if (!groups) return;
      for (const g of [...new Set(rows.flatMap(Object.keys))].filter((x) => x !== "all").sort()) {
        const q = rows.map((x) => x[g]).filter(Boolean);
        const y = mean(q, "bad", "given");
        console.log(`    ${g.padEnd(34)} ${String(q.length).padStart(2)} flops  ${f(y)}  ${q.length < 4 ? "too few" : y[0] > 2 ? "OVER 2%" : "ok"}`);
      }
    };
    say("all", all, true);
    if (second && line) say("half that did not choose it", all.filter((r) => !second.has(r.id)));
  }
}
