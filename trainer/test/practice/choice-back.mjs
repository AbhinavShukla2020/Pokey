// What comes back. For every drill of an ordinary player: how often a missed hand that comes back has the other answer (Practice: 4 to 6 hands later), and whether a re-test finds its 20 hands.
//   nice node trainer/test/practice/choice-back.mjs back SEED N [drill,drill]      nice node trainer/test/practice/choice-back.mjs retest SEED [id,id]
import { nested, rng } from "../core/shim.mjs";
const [, , job, seed = "1", ...rest] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
Math.random = rng(+seed * 104729);
nested.cores = 2;
const { load } = await import("../tutor/app.mjs");
const [D, M, H, A, E, L, C, P] = await Promise.all(["drills.js", "model.js", "habits.js", "agree.js", "retest.js", "leaks.js", "cards.js", "patterns.js"].map(load));
await D.listsIn;
await A.agreeIn();
await (await load("bb-exact.js")).loadBB?.();
await new Promise((r) => setTimeout(r, 50));
const names = (d) => C.names(d.board.slice(0, 3)).replace(/ /g, "");
if (job === "back") {
  const [n = "40", only] = rest;
  for (const d of D.DRILLS.filter((x) => !x.multi && (!only || only.split(",").includes(x.id)))) {
    const [avoid, flops] = [[], []];
    const c = { made: 0, none: 0, same: 0, other: 0, hard: 0, trivial: 0, by: {} };
    const t0 = Date.now();
    for (let i = 0; i < +n; i++) {
      const x = await d.make({ level: 2, avoid: new Set(avoid), flops: flops.slice(-20), stored: true }).catch(() => null);
      if (!x) continue;
      avoid.push(x.sig);
      if (x.street) flops.push(names(x));
      const l = H.lookOf(x);
      if (!l.clear) continue; // nobody can miss it
      c.made++;
      const wrong = M.byKind(x).find((g) => l.marks[g.kind] === false).i;
      let y = null;
      // As comeBack() in practice.js: two looks for one in which something is graded wrong.
      for (let k = 0; k < (x.street > 1 ? 1 : 5) && !y; k++) {
        y = await D.similar(M.attempt(x, wrong), { avoid: new Set(avoid), flops, other: true }).catch(() => null);
        if (y && !(y.ready || H.lookOf(y).clear)) y = null;
      }
      if (!y || String([...y.hero.cards].sort()) === String([...x.hero.cards].sort())) { c.none++; continue; }
      const m = H.lookOf(y);
      const same = m.best === l.best;
      c[same ? "same" : "other"]++;
      c.hard += m.hard;
      c.trivial += m.trivial;
      const b = (c.by[l.best] ??= [0, 0]);
      b[+!same]++;
    }
    console.log(`${d.id.padEnd(14)} missed ${c.made}, comes back ${c.same + c.other}, other answer ${Math.round((100 * c.other) / Math.max(1, c.same + c.other))}%, hard ${c.hard}, trivial ${c.trivial}; by the answer then [same, other] ${JSON.stringify(c.by)}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} else {
  const ids = rest[0]?.split(",") || ["first-check-river", "value-check", "bluff-check", "first-raise-river", "facing-fold-river", "facing-call-river", "facing-call-turn", "area-3bet"];
  for (const id of ids) {
    // As retestFeed() in practice.js.
    const { drills, order, wants } = E.layout(id);
    const from = drills.map((x) => D.drill(x)).filter((d) => d && d.available !== false);
    const x = P.finding(id);
    const avoid = [], flops = [];
    const got = { tell: 0, other: 0 };
    const s = {};
    const t0 = Date.now();
    for (let i = 0, misses = 0; i < order.length; ) {
      const d = from[(i + misses) % from.length];
      const y = await d.make({ avoid: new Set(avoid), flops: flops.slice(-20), level: 2, wide: false, tells: wants(order[i]) }).catch(() => null);
      if (!y) { if (++misses > 2 * from.length) i++, (misses = 0); continue; }
      misses = 0;
      avoid.push(y.sig);
      if (y.street) flops.push(names(y));
      const [h] = L.flatten([{ hands: [{ ...M.attempt(y, M.mainOf(y)), t: 1 }] }]);
      const w = h ? E.worth(x, h) : { tell: 0, other: false };
      const ok = order[i] === "tell" ? w.tell > 0 : w.other;
      s[`${d.id}${ok ? "" : " (says nothing)"}`] = (s[`${d.id}${ok ? "" : " (says nothing)"}`] || 0) + 1;
      if (ok) got[order[i]]++;
      i++;
    }
    console.log(`${id.padEnd(20)} tell ${got.tell} of ${order.filter((k) => k === "tell").length}, other ${got.other} of ${order.filter((k) => k === "other").length}, flops ${new Set(flops).size}, ${((Date.now() - t0) / 1000).toFixed(0)} s  ${JSON.stringify(s)}`);
  }
}
process.exit(0);
