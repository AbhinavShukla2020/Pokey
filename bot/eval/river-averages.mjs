// What the solved rivers say over the flops of a pot, with the error of the draw (river-report-plan.md, limit 4): node river-averages.mjs RIVERS PICKS.json [OUT.json]
// A line "0.3.1" (130% called) is left out: the first job did not judge it. Flops weigh as in data/rivers.json. The error is found by leaving out one flop after the other.
import fs from "node:fs";
import { of, rows } from "../../trainer/rivers-solved.mjs";
import { stop } from "../../trainer/test/tutor/app.mjs";
const [folder, picksFile, out] = process.argv.slice(2);
const picks = JSON.parse(fs.readFileSync(picksFile)), index = JSON.parse(fs.readFileSync(new URL("../../trainer/web/data/rivers.json", import.meta.url)));
const weight = Object.fromEntries(Object.entries(index).flatMap(([m, l]) => l.map(([b, w]) => [`${m}-${b}`, w])));
const FEW = 8, WIDE = 0.05, GAP = 0.08, KINDS = ["flush", "pair", "straight", "over", "blank"];
const cells = new Map(), put = (k, f, v, w) => { if (v !== null && w > 0) { if (!cells.has(k)) cells.set(k, []); cells.get(k).push({ f, v, w: w * (weight[f] ?? 0) }); } };
const sum = (l) => l.reduce((a, b) => a + b, 0);
for (const f of fs.readdirSync(folder).filter((x) => x.endsWith(".bin")).sort()) {
  const id = f.slice(0, -4);
  if (!(id in weight)) { console.log(id, "has no weight: left out"); continue; }
  const all = rows(`${folder}/${f}`, picks).rows.filter((r) => r.key !== "0.3.1");
  for (const key of new Set(all.map((r) => `${r.key} ${r.way}`))) {
    const l = all.filter((r) => `${r.key} ${r.way}` === key), at = `${l[0].match} ${key}`;
    put(`${at} | bet`, id, of(l, (r) => r.bet), sum(l.map((r) => r.w1 || 0)));
    put(`${at} | lead`, id, of(l, (r) => r.lead, (r) => r.w), sum(l.map((r) => r.w)));
    for (const s of [33, 75, 130]) put(`${at} | fold ${s}`, id, of(l, (r) => r.fold[s]?.f, (r) => r.fold[s].w), sum(l.map((r) => r.fold[s]?.w || 0)));
    for (const k of KINDS) {
      // As in rivers.js: next to the other rivers of the same turns.
      const on = l.filter((r) => r.kind === k), turns = new Set(on.map((r) => r.turn)), o = l.filter((r) => r.kind !== k && turns.has(r.turn));
      if (!on.length || !o.length) continue;
      const share = (t, q) => sum(q.filter((r) => r.turn === t).map((r) => r.w1 || 0));
      const a = of(on, (r) => r.bet), b = of(o, (r) => r.bet, (r) => ((r.w1 || 0) * share(r.turn, on)) / (share(r.turn, o) || 1));
      if (a !== null && b !== null) put(`${at} | bet on ${k} next to others`, id, a - b, sum(on.map((r) => r.w1 || 0)));
    }
  }
}
const mean = (l) => sum(l.map((x) => x.w * x.v)) / sum(l.map((x) => x.w));
const p = (x) => (100 * x).toFixed(1), end = {};
for (const [k, l] of [...cells].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const m = mean(l), n = l.length, less = n > 1 ? l.map((x) => mean(l.filter((y) => y !== x))) : [m], c = sum(less) / n;
  const err = Math.sqrt(((n - 1) / n) * sum(less.map((x) => (x - c) ** 2)));
  const gap = k.includes("next to"), same = l.filter((x) => x.v * m > 0).length, shown = n >= FEW && 2 * err <= WIDE;
  const lesson = gap && shown && Math.abs(m) >= GAP && same > 0.8 * n;
  end[k] = { mean: m, err, flops: n, same: gap ? same : undefined, shown, lesson: gap ? lesson : undefined };
  console.log(`${k.padEnd(58)} ${p(m).padStart(6)} +-${p(2 * err)}  ${n} flops${gap ? `, ${same} the same way` : ""}${shown ? "" : "  NOT SHOWN"}${lesson ? "  LESSON" : ""}`);
}
if (out) fs.writeFileSync(out, JSON.stringify(end, null, 1));
stop();
