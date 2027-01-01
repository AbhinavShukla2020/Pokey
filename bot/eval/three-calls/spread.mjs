// How far a hand's value swings from flop to flop, and what the stored three-player flops say about a call:   node spread.mjs [flops]     See ../THREE-CALLS.md.
// Part 1, two players (button and big blind, stored flops, exact): the spread of a class over the flops, as it is and after the swing that its chance to win explains. Part 2: three players, the flops with values.
import fs from "node:fs";
import zlib from "node:zlib";
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = true;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const shim = await import(T + "test/core/shim.mjs");
const [L, C] = await Promise.all(["multiway-lib", "cards"].map((f) => load(`${f}.js`)));
const E = shim.rawEngine();
const { famOf } = await import(new URL("../ranges-3bb/lib.mjs", import.meta.url));
const { weigh } = await import(T + "flop-set.mjs");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const CLS = C.COMBOS.map((c) => C.classOf(...c));
const F = new URL("../../../trainer/web/data/flops/", import.meta.url);
/** The first player's value by class on a two-player flop (its own play at the start of it), its chance to win, its weight. */
function two(file) {
  const raw = zlib.gunzipSync(fs.readFileSync(new URL(file, F)));
  const n = raw.readUInt32LE(0), h = JSON.parse(raw.subarray(4, 4 + n)), d = raw.subarray(4 + n);
  const x = h.nodes.find((q) => !q.s.length), H = h.hands[x.p], m = H.length, na = x.acts.length;
  const R = h.hands.map((l, p) => l.map((c, i) => [c, h.weights[p][i] / 1000]));
  const q = E({ op: "equity", a: R[x.p], b: R[1 - x.p], board: h.board, combos: true });
  const win = new Map(q.combos || []);
  if (!win.size) throw new Error(JSON.stringify(q).slice(0, 200));
  const o = Array.from({ length: 169 }, () => [0, 0, 0]);
  H.forEach((c, i) => {
    let v = 0;
    for (let a = 0; a < na; a++) { const e = d.readInt16LE(x.off + na * m + 2 * (a * m + i)); if (e === -32768) return; v += (d[x.off + a * m + i] / 200) * (e / 100); }
    const w = h.weights[x.p][i] / 1000, e = win.get(c);
    if (!(w > 0) || !(e >= 0)) return;
    o[CLS[c]][0] += 1; o[CLS[c]][1] += v; o[CLS[c]][2] += e;
  });
  return { board: h.board, pot: h.pot, by: o.map(([n, v, e]) => (n ? [v / n, e / n] : null)) };
}
const files = fs.readdirSync(F).filter((f) => /^btn-bb-\w{6}\.bin$/.test(f));
const want = +(process.argv[2] || 150);
let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const some = files.map((f) => [rnd(), f]).sort((a, b) => a[0] - b[0]).slice(0, want).map((x) => two(x[1]));
const W = weigh(some.map((x) => x.board));
const fam = {};
for (let k = 0; k < 169; k++) {
  const l = some.map((x, i) => x.by[k] && [W[i], ...x.by[k]]).filter(Boolean);
  if (l.length < want / 3) continue;
  const t = sum(l.map((x) => x[0]));
  const [mv, me] = [1, 2].map((j) => sum(l.map((x) => x[0] * x[j])) / t);
  const s = [0, 0, 0];
  for (const [w, v, e] of l) { s[0] += (w * (v - mv) ** 2) / t; s[1] += (w * (e - me) ** 2) / t; s[2] += (w * (v - mv) * (e - me)) / t; }
  (fam[famOf(C.className(k))] ??= []).push({ k, v: mv, sd: Math.sqrt(s[0]), left: Math.sqrt(Math.max(0, s[0] - s[2] ** 2 / s[1])), slope: s[2] / s[1] });
}
console.log(`button and big blind, ${some.length} flops, pot ${some[0].pot}: the big blind's hands, in bb`);
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
for (const [f, l] of [...Object.entries(fam), ["all", Object.values(fam).flat()]]) console.log(String(f).padEnd(16), `${String(l.length).padStart(3)} hands | spread over flops ${mid(l.map((x) => x.sd)).toFixed(2)} | what the chance to win does not explain ${mid(l.map((x) => x.left)).toFixed(2)} | bb for 1% more chance ${(mid(l.map((x) => x.slope)) / 100).toFixed(3)}`);
// Three players.
const NAME = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];
for (const id of ["btn-sb-bb-Kd8c5h", "btn-sb-bb-9s8s6d", "co-btn-bb-Kd8c5h", "utg-btn-bb-Kd8c5h", "btn-sb-bb-KhJsTd", "btn-sb-bb-AhJd3d", "btn-sb-bb-KcTc7d", "btn-sb-bb-Js8s4c", "btn-sb-bb-AhTh6s", "btn-sb-bb-Qs9c4c", "btn-sb-bb-JhTh9c", "btn-sb-bb-JcTd4c"]) {
  const pot = await L.openPot(id);
  for (const way of [[], [0]]) {
  const v = pot.node(0, way);
  const l = [...v.hands].filter(([c]) => v.reach[v.p][c] > 0);
  const val = l.filter(([, y]) => y.ev.every(Number.isFinite));
  const own = val.map(([c, y]) => [CLS[c], sum(y.freq.map((f, i) => f * y.ev[i])), y.eq, v.reach[v.p][c]]);
  let more = "no values stored";
  if (own.length) {
    const t = sum(own.map((x) => x[3])), [mv, me] = [1, 2].map((j) => sum(own.map((x) => x[3] * x[j])) / t);
    const sl = sum(own.map((x) => x[3] * (x[1] - mv) * (x[2] - me))) / sum(own.map((x) => x[3] * (x[2] - me) ** 2));
    const left = Math.sqrt(sum(own.map((x) => x[3] * (x[1] - mv - sl * (x[2] - me)) ** 2)) / t);
    more = `${new Set(own.map((x) => x[0])).size} classes, mean ${mv.toFixed(2)} bb, bb for 1% more chance ${(sl / 100).toFixed(3)}, between hands not explained ${left.toFixed(2)}`;
  }
  console.log(id.padEnd(20), way.length ? "after a check" : "first to act ", NAME[pot.seats[v.p]], `${Math.round(l.length)} hands |`, more);
  }
}
stop();
process.exit();
