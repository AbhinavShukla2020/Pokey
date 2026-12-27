// Holds the device solver's play of a flop against the stored solution of the same flop, by the second rule in typed-flops.json.
//   node trainer/test/flops/typed-judge.mjs DIR_OF_RUNS DIR_OF_STORED_FLOPS      (the runs come from engine/src/bin/typed.rs)
import fs from "node:fs";
import zlib from "node:zlib";
const [, , RUNS, STORED] = process.argv;
const rule = JSON.parse(fs.readFileSync(new URL("./typed-flops.json", import.meta.url))).second;
const { seldom, close, within } = rule.hidden;
const card = (c) => "23456789TJQKA"[c >> 2] + "cdhs"[c & 3];
const HANDS = [];
for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) HANDS.push(card(j) + card(i));
const cell = (n) => (n[0] === n[2] ? n[0] + n[2] : n[0] + n[2] + (n[1] === n[3] ? "s" : "o"));
const pct = (x, d = 2) => (100 * x).toFixed(d) + "%";
let bad = 0;
const all = { w: 0, hid: 0, cells: 0, blank: 0, plain: [0, 0], late: [0, 0] }; // plain: a first bet, or the answer to one; late: once somebody has raised
for (const id of rule.flops) {
  const at = `${RUNS}/${id}.json`;
  if (!fs.existsSync(at)) { console.log(id, "MISSING"); bad++; continue; }
  const run = JSON.parse(fs.readFileSync(at));
  const play = run.plays[0];
  let b = fs.readFileSync(`${STORED}/${id}.bin`);
  if (b[0] === 0x1f) b = zlib.gunzipSync(b);
  const n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n));
  const fast = new Map(play.nodes.map((y) => [y.s.join("."), new Map(y.hands.map((q) => [q[0], q]))]));
  const w0 = () => h.weights.map((w) => w.map((x) => x / 1000));
  const lines = new Map([["", { mine: w0(), real: w0(), chance: 1, rare: false, put: [0, 0], ups: 0 }]]);
  const shown = [], hidden = [];
  let worst = [0, ""], W = 0, hid = 0;
  for (const x of h.nodes.filter((y) => y.s.every((s) => typeof s === "number")).sort((p, q) => p.s.length - q.s.length)) {
    const key = x.s.join("."), me = lines.get(key), g = fast.get(key);
    if (!me || !g) continue;
    const L = h.hands[x.p].length, off = 4 + n + x.off, na = x.acts.length, pot = h.pot + me.put[0] + me.put[1];
    const exact = h.hands[x.p].map((_, i) => {
      const f = x.acts.map((_, a) => b[off + a * L + i]), t = f.reduce((p, q) => p + q, 0) || 1;
      return { f: f.map((q) => q / t), ev: x.acts.map((_, a) => b.readInt16LE(off + na * L + 2 * (a * L + i)) / 100) };
    });
    const own = h.hands[x.p].map((c) => g.get(c));
    const total = me.real[x.p].reduce((p, q) => p + q, 0) || 1;
    const cells = new Map();
    if (!me.rare) h.hands[x.p].forEach((c, i) => {
      const s = h.weights[x.p][i] / 1000, q = own[i], left = me.mine[x.p][i] / s;
      if (!q || !(s > 0) || !(left > 0.005)) return; // the app shows no play for a hand that is not there at all
      const w = me.chance * me.real[x.p][i] / total;
      const top = q[1].indexOf(Math.max(...q[1]));
      const gap = (q[2][top] - Math.max(...q[2].filter((_, j) => j !== top))) / 100 / pot;
      const hide = left < seldom || (left < close && gap < within);
      const e = exact[i], loss = (Math.max(...e.ev) - e.ev[top]) / pot;
      const o = cells.get(cell(HANDS[c])) || cells.set(cell(HANDS[c]), [0, 0]).get(cell(HANDS[c]));
      o[1] += s, W += w;
      if (hide) o[0] += s, hid += w;
      if (me.real[x.p][i] > 0 && e.ev[0] > -300 && loss > rule.limits.favouriteCosts && e.f[top] < 0.15 && e.f[top] < Math.max(...e.f) - 1e-6)
        (hide ? hidden : shown).push(`${key || "start"} ${HANDS[c]}: ${pct(left, 1)} of it left, own gap ${pct(gap)}, loses ${pct(loss)}, plays ${q[1].map((v) => Math.round(100 * v)).join("/")} against ${e.f.map((v) => Math.round(100 * v)).join("/")}`);
    });
    const blank = [...cells.values()].filter((o) => o[0] >= o[1] / 2).length;
    all.cells += cells.size, all.blank += blank;
    const kind = all[me.ups > 1 ? "late" : "plain"];
    kind[0] += blank, kind[1] += cells.size;
    if (cells.size && blank / cells.size > worst[0]) worst = [blank / cells.size, key];
    x.acts.forEach((a, i) => {
      const mix = me.real[x.p].reduce((s, q, j) => s + q * exact[j].f[i], 0) / total;
      const [mine, real, put] = [[...me.mine], [...me.real], [...me.put]];
      mine[x.p] = mine[x.p].map((q, j) => q * (own[j] ? own[j][1][i] : 0));
      real[x.p] = real[x.p].map((q, j) => q * exact[j].f[i]);
      if (a.to) put[x.p] = a.to;
      lines.set([...x.s, i].join("."), { mine, real, chance: me.chance * mix, rare: me.rare || mix < 0.05, put, ups: me.ups + (a.t === "b" || a.t === "r") });
    });
  }
  all.w += W, all.hid += hid;
  const late = play.shown > rule.showUpTo, costs = run.cost?.length === 2 ? run.cost.map((c) => c.loss) : null;
  const ok = !late && costs && Math.max(...costs) <= rule.limits.trueLoss && !shown.length;
  if (!ok) bad++;
  console.log(id, ok ? "passes" : late ? "NOT SHOWN, too far off" : costs ? "MISSES" : "NOT FINISHED", `estimate ${pct(play.shown, 3)} after ${Math.round(play.secs)} s, ${Math.round(run.mb)} MB, true loss ${costs ? costs.map((x) => pct(x, 3)).join(" and ") : "?"}, hidden ${pct(hid / W)} of the hands held, at most ${pct(worst[0], 0)} of a grid (${worst[1] || "-"}), misses shown ${shown.length}, hidden ${hidden.length}`);
  shown.forEach((l) => console.log("    SHOWN ", l));
  hidden.forEach((l) => console.log("    hidden", l));
}
console.log(bad ? `${bad} of ${rule.flops.length} do not pass` : `all ${rule.flops.length} pass`, `| hidden: ${pct(all.hid / all.w)} of the hands held, ${pct(all.blank / all.cells, 1)} of the cells of the grids (${pct(all.plain[0] / all.plain[1], 1)} at a first bet or the answer to one, ${pct(all.late[0] / all.late[1], 1)} after a raise)`);
