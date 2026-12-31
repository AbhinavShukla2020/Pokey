// Study's sentences over the flops of the library itself, not the small sample of says.test.mjs: about the range, about single hands (also where a flop is only good for what to do, `rough`)
// and about a filtered group. Every sentence is worked out again from the solution.
//   STEP=40 SEED=3 node test/study/says-more.test.mjs   every 40th flop (the lower, the more)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { rng } from "../core/shim.mjs";
import { C, beatable, drills, judge, TIPS, load, seldom, settledPrice, show, stop, truth } from "../tutor/dealt-words.mjs";
import { lines, wrong } from "./says-rules.mjs";
import { groupFault } from "./group-rules.mjs";
import { plainPost } from "../tutor/plain-claims.mjs";
import { model as M } from "../tutor/app.mjs";
const [S, G, V, P, K, T] = await Promise.all(["study-say", "group-say", "study-view", "study-parts", "study-kit", "tree"].map((f) => load(`${f}.js`)));
after(stop);
const seed = +(process.env.SEED || 3);
const rnd = rng(seed);
Math.random = rng(seed);
await drills.flopsIn;
const know = { TIPS, judge, seldom, settled: settledPrice };

const SHARE = { "almost all": [0.85, 1], "ahead of most": [0.6, 0.85], "about half": [0.4, 0.6], "behind most": [0.15, 0.4], "almost none": [0, 0.15] };
/** What is said of a hand where nothing is graded: how it mostly plays, and where it stands. */
function roughFault(text, d, t) {
  const by = {};
  d.acts.forEach((a, i) => (by[M.kindOf(a)] = (by[M.kindOf(a)] || 0) + d.freq[i]));
  const of = (x) => by[{ folds: "fold", checks: "check", calls: "call", bets: "raise", raises: "raise" }[x]] || 0;
  const most = Math.max(...Object.values(by));
  const [first, ...rest] = lines(text);
  let m;
  if ((m = /^The solver mostly (\w+) .* here\.$/.exec(first))) { if (!(of(m[1]) >= 0.595)) return "mostly"; }
  else if ((m = /^The solver mixes here: .*? often (.*)\.$/.exec(first))) { if (!m[1].match(/folds|checks|calls|bets|raises/g).every((x) => of(x) >= 0.245)) return "mixes"; if (rest[0] !== "No choice stands out.") return "no choice"; rest.shift(); }
  else if ((m = /^The solver (\w+) .* more than anything else here\.$/.exec(first))) { if (of(m[1]) < most - 1e-9) return "more than anything"; }
  else return "unknown";
  for (const x of rest) {
    if (/^No hand beats your /.test(x)) { if (beatable(d) || /right now/.test(x) !== d.board.length < 5) return "the best hand"; continue; }
    const k = Object.keys(SHARE).find((y) => x.includes(y));
    if (!k || !(t.beats >= SHARE[k][0] - 0.012 && t.beats <= SHARE[k][1] + 0.012)) return `where it stands: ${t.beats}`;
    if (k === "almost all" && t.beats > 0.98 && !beatable(d)) return "nothing beats it";
  }
  return "";
}

const seen = { range: [0, []], hand: [0, []], rough: [0, []], group: [0, []] };
const count = (k, n, bad) => ((seen[k][0] += n), seen[k][1].push(...bad));
const list = (await T.libraryIndex()).filter((x) => x.seats?.length === 2);
const step = +(process.env.STEP || 150);
for (let e = seed % step; e < list.length; e += step) {
  const x = list[e];
  const tree = await T.openFlop(x.id);
  const names = x.seats.map((s) => M.seatsOf(x)[s]);
  const open = [[]];
  for (let n = 0; open.length && n < 6; n++) {
    const steps = open.shift();
    const v = await tree.node(steps);
    v.acts.forEach((_, i) => v.mix[i] >= 0.05 && v.next(i) === "node" && open.push([...steps, i]));
    const at = { v, tree, steps, names, history: [], title: x.id };
    const where = `${x.id} ${steps.join(".")}`;
    const r = await S.sayRange(at);
    if (r) count("range", lines(r.text).length, (await wrong(r.text, at)).map((y) => `${where}: ${y}\n   ${r.text}`));
    // Single hands, as the flop is, and as it would be if only what to do were certain.
    const hands = [...v.hands.keys()].filter((c) => v.reach[v.player][c] > 0.05);
    for (let k = 0; k < 3 && hands.length; k++) {
      const c = hands[Math.floor(rnd() * hands.length)];
      const rough = { ...at, v: Object.assign(Object.create(v), { ungraded: true }) };
      for (const here of [at, rough]) {
        const h = await S.sayHand(here, C.CLASS[c], c);
        if (!h || h.kind === "set") continue;
        await drills.rangeEquity(h.d);
        const t = await truth(h.d);
        if (!t) continue;
        const i = M.mainOf(h.d);
        const same = h.d.freq.reduce((s, f, j) => s + (M.kindOf(h.d.acts[j]) === M.kindOf(h.d.acts[i]) ? f : 0), 0);
        const title = /^Why \S+ is a mix$/.test(h.title) ? same < 0.6 : /^Why /.test(h.title) ? same >= 0.6 : true;
        if (h.rough) { const f = roughFault(h.text, h.d, t); count("rough", lines(h.text).length, f ? [`${f}: ${h.text}\n   ${show(h.d)}`] : []); continue; }
        const p = (await load("plain.js")).plain(h.d, i);
        const out = p?.text === h.text ? plainPost(p, t, h.d, i, know) : [];
        count("hand", out.length + 1, [...out.filter((y) => y.ok === false).map((y) => `${y.kind}: ${y.text}\n   ${show(h.d)}`), ...(title ? [] : [`title: ${h.title}\n   ${show(h.d)}`])]);
      }
    }
    // Groups.
    const eq = await K.equities(v.reach, v.board);
    const mine = eq.by[v.player];
    const parts = [...P.holdsOf(v.board).map((h) => ({ holds: [h.id] })), { holds: ["none"] }, ...K.families({ reach: v.reach[v.player], board: v.board }).map((y) => ({ kinds: [y.id] })), { draws: ["flush draw"] }];
    for (const part of parts) {
      if (v.rare < M.RARE) break;
      const f = { ...V.noFilter(), ...part };
      const fits = V.matcher(f, v, v, mine);
      const base = f.holds.length ? V.matcher({ ...f, holds: [] }, v, v, mine) : () => true;
      const s = G.groupSays({ v, eq, names, filter: f, fits, base });
      const bad = groupFault(s, v, mine, fits, base, f);
      count("group", s ? s.text.split(/(?<=\.)\s/).length : 0, bad ? [`${where} ${JSON.stringify(part)} ${bad}: ${s?.text}`] : []);
      if (process.env.SHOW && s) console.log(`GROUP ${where} ${JSON.stringify(part)}: ${s.text} ${s.figures || ""}`);
    }
    if (process.env.SHOW && r) console.log(`RANGE ${where} [${v.acts.map((a, i) => `${M.actLabel(a)} ${Math.round(100 * v.mix[i])}%`).join(", ")}]: ${r.text}`);
  }
}
for (const [k, [n, bad]] of Object.entries(seen)) {
  test(`${k}: no sentence is false or unknown`, () => {
    console.log(`${k}: ${n} sentences, ${bad.length} false or unknown`);
    assert.ok(n > 50, `${n} sentences`);
    assert.deepEqual([...new Set(bad)].slice(0, 30), []);
  });
}
