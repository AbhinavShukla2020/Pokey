// What the solved rivers say (engine/src/bin/turns.rs --rivers), for the report over many flops and for judging how exact it is. No app file is written here.
//   rows(file, picks)   one row a river: {flop, key, way, turn, w (its share of all rivers on this flop and this way), kind, bet, lead, fold: {33, 75, 130}, hands}
//   of(rows, get)       the average of a flop, over the rivers where get() is known
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { load } from "./test/tutor/app.mjs";
const [C, S, U, M] = await Promise.all(["cards", "range-score", "util", "model"].map((f) => load(`${f}.js`)));

export function rows(file, picks) {
  const raw = fs.readFileSync(file), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n)), d = b.subarray(4 + n);
  const nodes = new Map(h.nodes.map((x) => [x.s.join("."), x])), reaches = new Map(h.reach.map((x) => [x.s.join("."), x.off]));
  const board = C.parse(h.board), out = [];
  for (const p of picks[h.id]) for (const w of p.ways) {
    const at = [...p.line, p.card, ...w.path].join("."), off = reaches.get(at), first = h.hands[0].length;
    const reach = [0, 1].map((q) => { const r = new Float64Array(C.COMBOS.length); h.hands[q].forEach((c, i) => { r[c] = d.readUInt16LE(off + 2 * (i + (q ? first : 0))) / 1e4; }); return r; });
    const all = U.sum(w.rivers.map((r) => r.w));
    for (const river of w.rivers) {
      const on = [...board, C.parse(p.card)[0], C.parse(river.c)[0]];
      const gone = reach.map((r) => r.map((x, c) => (C.COMBOS[c].some((y) => on.includes(y)) ? 0 : x)));
      /** Shares of the actions of a decision reached with these ranges, by combo and in all, and the range after an action. */
      const look = (steps, r) => {
        const x = nodes.get([at, river.c, ...steps].join("."));
        if (!x) return null;
        const hs = h.hands[x.p], na = x.acts.length, by = new Map(hs.map((c, i) => { const v = Array.from({ length: na }, (_, a) => d[x.off + a * hs.length + i]); const t = U.sum(v); return [c, t ? v.map((y) => y / t) : null]; }));
        const deal = S.dealt({ player: x.p, reach: r });
        const mix = Array(na).fill(0);
        let t = 0;
        for (const [c, f] of by) if (f && deal[c] > 0) { t += deal[c]; f.forEach((y, a) => (mix[a] += deal[c] * y)); }
        return { x, by, deal, mix: mix.map((y) => (t ? y / t : 0)), after: (a) => r.map((v, q) => (q === x.p ? v.map((y, c) => y * (by.get(c)?.[a] ?? 0)) : v)) };
      };
      const top = look([], gone);
      const row = { flop: h.id, match: h.match, key: p.line.join("."), way: w.path.length > 2 ? "b" : "x", turn: p.card, river: river.c, kind: river.kind, w: (p.w * w.share * river.w) / all, lead: 1 - top.mix[0], bet: null, fold: {}, hands: {} };
      if (top.mix[0] >= M.RARE) {
        const r1 = top.after(0), v = look([0], r1);
        row.w1 = row.w * top.mix[0]; // the raiser's play counts as often as the big blind checks
        row.bet = 1 - v.mix[0];
        const start = v.x.acts.filter((a) => a.t === "b").map((a) => a.to);
        v.x.acts.forEach((a, i) => { if (a.t !== "b" || i > 3 || i > start.length || v.mix[i] < M.RARE) return; const y = look([0, i], v.after(i)); if (y) row.fold[[33, 75, 130][i - 1]] = { f: y.mix[0], w: row.w1 * v.mix[i] }; });
        for (const [c, f] of v.by) if (f && v.deal[c] > 0) { const o = (row.hands[S.kindOn(C.COMBOS[c], on)] ??= [0, 0]); o[0] += v.deal[c]; o[1] += v.deal[c] * (1 - f[0]); }
      }
      out.push(row);
    }
  }
  return { rows: out, h };
}
export const of = (l, get, w = (x) => x.w1) => { const k = l.filter((x) => get(x) !== null && get(x) !== undefined); const t = U.sum(k.map(w)); return t ? U.sum(k.map((x) => w(x) * get(x))) / t : null; };
