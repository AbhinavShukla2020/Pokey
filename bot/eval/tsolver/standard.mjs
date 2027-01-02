// The count of ../TSOLVER-STANDARD.md, part 4: node standard.mjs DATA CHART.json OPENS-WAYS.json RAISES.json     DATA: bot/data, read only. CHART: from chart.py. OPENS-WAYS: our marks first in from before the cut. RAISES: from raises.mjs.
// Solves nothing, changes nothing. Of GTOpen only names of hands are printed.
import fs from "node:fs";
import { C, charts } from "../call-sources/charts.mjs";
const { load } = await import("../../../trainer/test/tutor/app.mjs");
const H = await load("habits.js");
const read = (i) => JSON.parse(fs.readFileSync(process.argv[i], "utf8"));
const chart = read(3), before = read(4), raises = read(5);
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"], N = [...Array(169).keys()].map((k) => C.className(k)), size = (h) => (h.length === 2 ? 6 : h.endsWith("s") ? 4 : 12);
const cards = (k) => C.COMBOS.find((c) => C.classOf(...c) === k), KIND = (t) => (t === "f" ? "fold" : t === "c" ? "call" : "raise"), at = { fold: 0, call: 1, raise: 2 };
const pct = (l, hold = () => 1) => l.reduce((s, h) => s + size(h) * hold(h), 0);
// The rule as laid down. Other words on the line (right=0.85 small=-9 gto=0) are variants, added after the first count.
const { right: RIGHT, only: ONLY, wrong: WRONG, small: SMALL, far: FAR, gto: GTO } = { right: 0.15, only: 0.85, wrong: 0.03, small: 0.05, far: 0.5, gto: 1, ...Object.fromEntries(process.argv.slice(6).map((x) => x.split("=")).map(([k, v]) => [k, +v])) };
const f = (n) => Array(n).fill("f");
const spots = [
  ...[0, 1, 2, 3].map((i) => ({ name: `first in ${SEATS[i]}`, line: f(i), i })),
  ...[0, 1, 2].map((i) => ({ name: `BTN against ${SEATS[i]}`, line: [...f(i), "r2.5", ...f(2 - i)], i, gto: true })),
  ...[0, 1, 2, 3].map((i) => ({ name: `BB against ${SEATS[i]}`, line: [...f(i), "r2.5", ...f(4 - i)], i, gto: true, bb: true })),
  ...[0, 1, 2].map((i) => ({ name: `${SEATS[i]} against BTN's 3-bet`, line: [...f(i), "r2.5", ...f(2 - i), "r8.5", "f", "f"], ours: [...f(i), "r2.5", ...f(2 - i), "r7.5", "f", "f"], i, gto: true, three: true })),
  ...[0, 1, 2, 3].map((i) => ({ name: `${SEATS[i]} against BB's 3-bet`, line: [...f(i), "r2.5", ...f(4 - i), "r11"], ours: [...f(i), "r2.5", ...f(4 - i), "r10"], i, gto: true, three: true })),
];
const P = (x) => `${Math.round(x)}%`.padStart(4);
const O_MARKS = JSON.parse(fs.readFileSync(new URL("../../../trainer/web/data/close-opens.json", import.meta.url), "utf8")).marks;
for (const s of spots) {
  const q = chart.spots[s.line.join(" ")];
  console.log(`\n## ${s.name}   [${s.line.join(" ")}]`);
  if (!q) { console.log("  not in the chart"); continue; }
  const kinds = [...new Set(q.acts.map(KIND))], g = charts.gtopen(s.ours || s.line)?.rows, parent = s.three && chart.spots[f(s.i).join(" ")];
  // Hands are dealt as the player holds them there: after an open, by how often the chart opens them.
  const hold = (h) => (parent ? parent.mix[h].reduce((a, x, k) => a + (KIND(parent.acts[k]) === "raise" ? x : 0), 0) : 1);
  const out = { value: [], gto: [], far: [], flip: [] }, rows = [], share = { fold: 0, call: 0, raise: 0 };
  let known = 0, all = 0;
  N.forEach((h, k) => {
    const m = q.mix[h], w = size(h) * hold(h);
    all += w;
    if (!m) return;
    known += w;
    const p = { fold: 0, call: 0, raise: 0 };
    q.acts.forEach((t, j) => (p[KIND(t)] += m[j]));
    for (const x in p) share[x] += w * p[x];
    const fav = kinds.reduce((a, b) => (p[b] > p[a] ? b : a)), mark = Object.fromEntries(kinds.map((x) => [x, p[x] >= RIGHT ? 1 : p[x] <= WRONG ? 0 : null]));
    // Our own value of call (big blind) or raise (first in) over a fold: how much the play loses against the favourite.
    const v = s.bb ? raises.grades[SEATS[s.i]][h]?.value : !s.gto ? O_mark(s.i, h) : undefined, hot = s.bb ? "call" : "raise";
    if (v !== undefined) for (const x of kinds) if (mark[x] === 0 && ((x === "fold" && fav === hot) || (x === hot && fav === "fold")) && (fav === hot ? v : -v) < SMALL) { mark[x] = null; out.value.push(`${h} ${x}`); }
    const plain = { ...mark };
    const o = g?.[k];
    if (o) {
      const far = kinds.some((x) => Math.abs(o[at[x]] - p[x]) >= FAR);
      const lost = kinds.filter((x) => (mark[x] === 1 && o[at[x]] < RIGHT) || (mark[x] === 0 && o[at[x]] >= RIGHT));
      if (far) out.far.push(h); else if (lost.length) out.gto.push(h);
      if (s.gto && GTO) { if (far) for (const x of kinds) mark[x] = null; else for (const x of lost) mark[x] = null; }
    }
    const old = s.bb ? raises.grades[SEATS[s.i]][h] : !s.gto ? before[SEATS[s.i]].grades[h] : null;
    if (old) for (const x of kinds) if ((mark[x] === 1 && old[x] === -1) || (mark[x] === 0 && old[x] === 1)) out.flip.push(`${h} ${x}: ${mark[x] ? "right" : "wrong"} now`);
    const asks = (m) => Object.values(m).includes(1) && Object.values(m).includes(0);
    const d = { street: 0, board: [], hero: { cards: cards(k), seat: 0 }, acts: q.acts.map((t) => ({ t: t[0], to: +t.slice(1) || 0 })), toCall: s.line.some((t) => t !== "f") ? 1.5 : 0, raiser: false, line: s.line, seats: Array(6).fill({}), view: { raises: s.line.filter((t) => t[0] === "r").length } };
    const say = Object.fromEntries(H.sayings(d).map((x) => [x.id, x.kind]));
    say["always folds"] = "fold";
    rows.push({ h, w, p, fav, mark, ask: asks(mark), askPlain: asks(plain), one: p[fav] >= ONLY, either: kinds.filter((x) => mark[x] === 1).length > 1, say });
  });
  const W = (l) => l.reduce((a, r) => a + r.w, 0), Q = rows.filter((r) => r.ask);
  console.log(`  chart: folds ${P((100 * share.fold) / known)}, calls ${P((100 * share.call) / known)}, raises ${P((100 * share.raise) / known)}   acts ${q.acts.join(" ")}${known < all * 0.999 ? `   no answer for ${P(100 - (100 * known) / all)}` : ""}`);
  console.log(`  a question: ${P((100 * W(Q)) / all)} of hands dealt, ${Q.length} kinds (without GTOpen's say ${P((100 * W(rows.filter((r) => r.askPlain))) / all)}); one answer ${Q.filter((r) => r.one).length}, two right ${Q.filter((r) => r.either).length}; the answer is fold ${P((100 * W(Q.filter((r) => r.fav === "fold"))) / W(Q))}, call ${P((100 * W(Q.filter((r) => r.fav === "call"))) / W(Q))}, raise ${P((100 * W(Q.filter((r) => r.fav === "raise"))) / W(Q))}`);
  console.log(`  a wrong taken away by our values: ${out.value.length}  ${out.value.join(", ")}`);
  console.log(`  GTOpen ${!g ? "has nothing there" : s.gto ? "takes" : "would take, and does not"}: whole hands ${out.far.length} (${P((100 * out.far.reduce((a, h) => a + size(h) * hold(h), 0)) / all)})  ${out.far.join(" ")}\n     single marks in ${out.gto.length} hands  ${out.gto.join(" ")}`);
  if (!s.gto || s.bb) console.log(`  turned against a mark of ours: ${out.flip.length}  ${out.flip.join(", ")}`);
  const ids = Object.keys(rows[0].say), seen = (id, l) => l.filter((r) => r.mark[r.say[id]] !== null && r.mark[r.say[id]] !== undefined);
  console.log("  right, as dealt: " + ids.map((id) => { const l = seen(id, Q); return `${id} ${P((100 * W(l.filter((r) => r.mark[r.say[id]] === 1))) / W(l))}`; }).join(", "));
  const miss = Q.filter((r) => r.mark[r.say.looks] === 0), three = Q.filter((r) => ids.slice(0, -1).filter((id) => r.mark[r.say[id]] === 0).length * 2 >= ids.length - 1);
  console.log(`  looks gets wrong: ${miss.length} kinds (${P((100 * W(miss)) / W(Q))} of questions)  ${miss.map((r) => r.h).join(" ")}`);
  console.log(`  hard (half of the simple players wrong): ${three.length} kinds${miss.length < 15 ? "   UNDER 15: half hard questions would repeat" : ""}`);
}
function O_mark(i, h) { const m = O_MARKS[5 - i]?.[h]; return m ? m[1] : undefined; }
process.exit(0);
