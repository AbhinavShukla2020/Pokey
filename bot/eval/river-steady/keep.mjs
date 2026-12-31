// Which marks of the stored rivers with three or more players two longer solves repeat, by the rule of ../RIVER-STEADY.md; the others lose their grade.
//   node keep.mjs S1.json S2.json [write]      from trainer/engine/examples/riverranges.rs. `write` puts them into trainer/web/data/multi/*.bin (nodes[].wide = for every choice the hands whose line is widened)
import fs from "node:fs";
import zlib from "node:zlib";
import crypto from "node:crypto";
const T = new URL("../../../trainer/", import.meta.url);
globalThis.pokeyAllSpots = true;
const { load, stop } = await import(new URL("test/tutor/app.mjs", T).href);
const [L, M, MW, C] = await Promise.all(["multiway-lib", "model", "multiway", "cards"].map((f) => load(`${f}.js`)));
await MW.pots;
const long = process.argv.slice(2, 4).map((f) => JSON.parse(fs.readFileSync(f)));
const write = process.argv[4] === "write";
const pc = (x) => `${(100 * x).toFixed(1)}%`;
const side = (g) => (M.counts(g) ? (g.score === 100 ? "right" : "wrong") : "none");
const all = {};
for (const id of Object.keys(long[0])) {
  const pot = await L.openPot(id);
  const s = pot.streets.find((x) => x.cards.length === 5);
  if (write && s.steady) throw new Error(`${id}: was done already; begin with the file as multilib made it`);
  const by = long.map((l) => new Map(l[id].nodes.map((n) => [n.path.join("."), n])));
  const t = { marks: 0, w: 0, off: 0, offW: 0, also: 0, alsoW: 0, wrong: 0, wrongOff: 0, right: 0, rightOff: 0, bad: 0, plays: {}, places: new Map() };
  for (const x of s.nodes) {
    const v = pot.node(s.k, x.s).priced();
    if (x.acts.length < 2 || v.doubt === null) continue;
    const twice = by.map((m) => {
      const n = m.get(x.s.join("."));
      if (!n || n.seat !== pot.seats[v.p] || n.acts.length !== v.acts.length) throw new Error(`${id} ${v.key}: another tree`);
      return { n, at: new Map(n.hands.map((c, i) => [c, i])) };
    });
    const total = [...v.hands.keys()].reduce((q, c) => q + v.reach[v.p][c], 0);
    const kinds = v.acts.map(M.kindOf);
    const wide = v.acts.map(() => []);
    for (const [c, h] of v.hands) {
      const cards = [...C.COMBOS[c]].reverse();
      const grades = () => { const d = MW.decision(v, cards); return [false, true].map((simple) => v.acts.map((_, i) => M.grade(d, i, { simple }))); };
      const was = grades();
      // The same decision with the figures of a longer solve. The line stays that of the stored one.
      const longer = twice.map(({ n, at }) => {
        const j = at.get(c);
        if (j === undefined || !n.freq[j].length || !n.ev[j].every(Number.isFinite)) return null;
        const sum = n.freq[j].reduce((a, b) => a + b, 0) || 1;
        const keep = { ...h };
        Object.assign(h, { freq: n.freq[j].map((f) => f / sum), ev: n.ev[j].map((e, i) => (v.acts[i].t === "f" ? 0 : e)), noise: n.noise[j].map((e) => (Number.isFinite(e) ? e : Infinity)) });
        const g = grades();
        Object.assign(h, keep);
        return g;
      });
      const gone = was.map((l, k) => l.map((g, i) => side(g) !== "none" && !longer.every((y) => y && side(y[k][i]) === side(g))));
      if (gone.flat().some(Boolean)) {
        const best = h.ev.indexOf(Math.max(...h.ev));
        const flag = new Set();
        const rival = () => h.ev.reduce((m, e, j) => (kinds[j] !== kinds[best] && (m < 0 || e > h.ev[m]) ? j : m), -1);
        gone.forEach((l, k) => l.forEach((g, i) => {
          if (!g) return;
          if (side(was[k][i]) === "wrong") v.acts.forEach((_, j) => (j === i || (k && kinds[j] === kinds[i])) && flag.add(j));
          else if (rival() >= 0) flag.add(rival()); // a right play has no grade once another kind of play could be as good
        }));
        h.wide = [...flag].filter((j) => j !== best);
        // A right play that is not the best by value, or whose own size is in doubt: every other play is set beside it.
        if (grades().some((l, k) => l.some((g, i) => gone[k][i] && side(g) !== "none"))) h.wide = v.acts.map((_, j) => j).filter((j) => j !== best);
        h.wide.forEach((j) => wide[j].push(c));
      }
      const now = h.wide ? grades() : was;
      const w = (x.odds * v.reach[v.p][c]) / total;
      was.forEach((l, k) => l.forEach((g, i) => {
        const [a, b] = [side(g), side(now[k][i])];
        if (gone[k][i] && b !== "none") throw new Error(`${id} ${v.key} ${c} ${i}: still ${b}`);
        if (b !== a && b !== "none") throw new Error(`${id} ${v.key} ${c} ${i}: from ${a} to ${b}`);
        if (a === "none" || k) return;
        t.marks++, (t.w += w), t[a]++;
        if (b === "none") {
          t[`${a}Off`]++;
          gone[k][i] ? (t.off++, (t.offW += w)) : (t.also++, (t.alsoW += w));
          if (gone[k][i]) t.plays[`${a} ${kinds[i]}`] = (t.plays[`${a} ${kinds[i]}`] || 0) + 1, t.places.set(v.key, (t.places.get(v.key) || 0) + w);
        } else if (longer.some((y) => y[k][i].grade !== g.grade)) t.bad++;
      }));
    }
    if (wide.some((l) => l.length)) x.wide = wide.map((l) => l.sort((a, b) => a - b));
  }
  console.log(`${id} ${s.board}: ${t.marks} marks; not repeated ${t.off} (${pc(t.off / t.marks)}, by how often they come up ${pc(t.offW / t.w)}), beside them ${t.also} (${pc(t.also / t.marks)}, ${pc(t.alsoW / t.w)})`);
  console.log(`   wrong ${t.wrong} -> ${t.wrong - t.wrongOff}, right ${t.right} -> ${t.right - t.rightOff}; another degree (best/good, inaccuracy/mistake/blunder) ${t.bad}; ${Object.entries(t.plays).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  console.log(`   most at: ${[...t.places].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, w]) => `${k} ${pc(w / t.w)}`).join(", ")}`);
  Object.keys(t).forEach((k) => typeof t[k] === "number" && (all[k] = (all[k] || 0) + t[k]));
  if (write) {
    const file = new URL(`web/data/multi/${id}.bin`, T);
    const raw = fs.readFileSync(file);
    const zip = raw[0] === 0x1f && raw[1] === 0x8b;
    const buf = zip ? zlib.gunzipSync(raw) : raw;
    const n = buf.readUInt32LE(0);
    const head = JSON.parse(buf.subarray(4, 4 + n));
    const street = head.streets.find((y) => y.board === s.board);
    for (const x of street.nodes) { const y = s.nodes.find((z) => z.s.join() === x.s.join()); if (y.wide) x.wide = y.wide; }
    // Which numbers this was held against. test/multiway/steady.test.mjs fails for a file whose numbers are others.
    street.steady = crypto.createHash("sha256").update(buf.subarray(4 + n)).digest("hex").slice(0, 16);
    const text = Buffer.from(JSON.stringify(head));
    const len = Buffer.alloc(4);
    len.writeUInt32LE(text.length);
    const out = Buffer.concat([len, text, buf.subarray(4 + n)]);
    fs.writeFileSync(file, zip ? zlib.gzipSync(out, { level: 9 }) : out);
  }
}
console.log(`all: ${all.marks} marks, ${all.off} not repeated (${pc(all.offW / all.w)} by how often), ${all.also} beside them (${pc(all.alsoW / all.w)}); wrong ${all.wrong} -> ${all.wrong - all.wrongOff}, right ${all.right} -> ${all.right - all.rightOff}`);
stop();
process.exit();
