// The grades of "Solve this flop properly" against the measurement they rest on (bot/eval/LATER-STREETS.md, way D with the shift, line 4%).
//   nice node trainer/test/flops/own-flop-check.mjs FOLDER ID ...      FOLDER: what later-streets.mjs wrote (bot/data/deep-runs/later-streets-2026-12-30/ls-all)
// Solves each flop as the app does, walks the lines that were dealt there, and holds every mark against the reference's mark and against the stored flop. CORES: processors the workers are told of (3).
// LINES=1 also says for each line what the marks that the reference has and the app has not were lost to. STREETS=t leaves the rivers out.
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { install, nested, stopWorkers } from "../core/shim.mjs";
import { decision, mark, truth } from "../../../bot/eval/later-streets-count.mjs";
install({ library: "bare" });
nested.cores = +(process.env.CORES || 3);
const W = "../../web/js/";
const { openFlop, libraryIndex } = await import(W + "tree.js");
const O = await import(W + "own-flop.js");
const J = await import(W + "flop-job.js");
const { HandSolve, verdict } = await import(W + "hand-solve.js");
const { blank } = await import(W + "hand.js");
const { COMBOS, parse, name } = await import(W + "cards.js");
const { counts } = await import(W + "model.js");
const [, , dir, ...ids] = process.argv;
const say = (a) => a.t + (a.to ?? "") + (a.allin ? "!" : "");
const index = await libraryIndex();
const PRE = Object.fromEntries(index.filter((e) => O.POTS.includes(e.match)).map((e) => [e.match, e]));
let bad = 0;
for (const id of ids) {
  const ref = JSON.parse(gunzipSync(fs.readFileSync(`${dir}/${id}.json.gz`)));
  const e = PRE[id.slice(0, -7)];
  const flop = parse(id.slice(-6));
  const handOf = (L, street, at, seat, cards, act) => blank({ n: 6, hero: e.seats[seat], cards, stacks: Array(6).fill(100), sb: 0.5, bb: 1, cur: "", board: [...flop, parse(L.turn)[0], ...(street === "r" ? parse(L.river) : [])],
    acts: [...e.line, ...L.flop, ...(street === "r" ? L.r.path : []), ...(at ? at.split(" ") : []), act].map((t) => (/!$/.test(t) ? "a" : t)) });
  // The way through the turn is not in these files: it is what the river's pot and the other file say.
  const typed = JSON.parse(gunzipSync(fs.readFileSync(`${dir}/../typed/${id}.json.gz`)));
  ref.lines.forEach((L, k) => (L.r.path = typed.lines[k].turnActs));
  // The ranges are those of the stored flop?
  const L0 = ref.lines[0];
  const any = L0.t.A[0];
  const probe = handOf(L0, "t", "", any.p, COMBOS[any.hands.find((h) => !COMBOS[h[0]].some((c) => parse(L0.turn).includes(c)))[0]], any.call > 0 ? "c" : "x");
  const plan0 = O.planOf(probe, index);
  if (!plan0.ok) throw new Error(plan0.why);
  const root = await (await openFlop(id)).node([]);
  const mine = await O.rangesOf(plan0, flop);
  console.log(id, "range off by at most", Math.max(...[0, 1].flatMap((p) => { const [a, b] = [Math.max(...mine[p]), Math.max(...root.reach[p])]; return [...mine[p]].map((w, c) => (w / a > 0.01 ? Math.abs(w / a - root.reach[p][c] / b) : 0)); })).toFixed(4));
  const t0 = Date.now();
  const req = await O.requestOf(plan0, flop);
  await new Promise((ok, no) => J.begin(plan0.id, req, (r) => (r.ok ? ok() : no(new Error(r.why)))));
  const rec = await J.recordFor(plan0.id);
  console.log(id, "solved in", Math.round((Date.now() - t0) / 1000), "s,", rec.iters, "rounds,", (rec.exploit * 100).toFixed(4) + "%,", rec.mb, "MB,", rec.nodes.length, "decisions,", Math.round(JSON.stringify(rec.nodes.map((n) => [...n.freq])).length / 1e3), "kB as text");
  const T = { t: {}, r: {} };
  const add = (o, k, w) => (o[k] = (o[k] || 0) + w);
  for (const L of ref.lines) for (const s of ["t", "r"]) {
    if (!L[s].D || !(process.env.STREETS || "tr").includes(s)) continue;
    const by = {};
    const lost = {};
    for (const row of L[s].D) {
      const [a, d] = [L[s].A.find((x) => x.at === row.at), L[s].d.find((x) => x.at === row.at)];
      if (!a || !d) continue;
      const plan = O.planOf(handOf(L, s, row.at, row.p, COMBOS[row.hands[0][0]], row.call > 0 ? "c" : "x"), index);
      const board = [...flop, parse(L.turn)[0], ...(s === "r" ? parse(L.river) : [])];
      const { plain, shifted } = O.treeOf(plan, rec, board);
      const views = [];
      for (const t of [plain, shifted]) {
        const steps = O.flopSteps(plan, t);
        const go = async (list) => { for (const x of list) { const v = await t.node(steps); const i = O.sameAct(v, { t: x[0], to: parseFloat(x.slice(1)) || undefined }); if (i < 0) throw new Error(`no ${x} in ${v.acts.map(say)}`); steps.push(i); } };
        steps.push(L.turn);
        if (s === "r") await go(L.r.path), steps.push(L.river);
        await go(row.at ? row.at.split(" ") : []);
        views.push(await t.node(steps));
      }
      if (views.some((v) => !O.settled(v))) throw new Error("not settled");
      const [H, S, X] = [row, d, a].map((r) => new Map(r.hands.map((h) => [h[0], h])));
      const tot = a.hands.reduce((z, h) => z + h[1], 0);
      for (const h of a.hands) {
        const [g, g2, q, q2] = [H.get(h[0]), S.get(h[0]), views[0].at(h[0]), views[1].at(h[0])];
        if (!g || !g2) continue;
        const w = (a.came * h[1]) / tot;
        const D = (v, x) => ({ ...decision(row, [h[0], 0, x.freq, x.ev], s === "r"), pot: v.pot, toCall: v.toCall, acts: v.acts, view: v, exploit: v.exploit });
        const [T0, R, R2] = [truth(X.has(h[0]) ? a : row, h, s === "r"), decision(row, g, s === "r"), decision(d, g2, s === "r")];
        row.acts.forEach((_, i) => {
          const want = mark(R, i, O.LINE) === mark(R2, i, O.LINE) ? mark(R, i, O.LINE) : null;
          const got = q && q2 ? O.ruled(D(views[0], q), i, D(views[1], q2), i) : { grade: "unsure" };
          const m = counts(got) ? +(got.score === 100) : null;
          add(by, "all", w);
          if (m === want) add(by, "same", w);
          if (m !== null && want !== null && m !== want) add(by, "opposite", w);
          if (m !== null) add(by, "given", w), m !== +T0[i].fine && add(by, "wrong", w);
          if (want !== null) add(by, "refGiven", w);
          if (want !== null && m === null) add(lost, `${row.at || "first"} ${row.acts[i]}: ${(got.own || "no such hand").slice(0, 32)}`, w);
          if (want === null && m !== null) add(by, "more", w);
          // Each of the two solves by itself: how much has a mark behind the flop as it is, and behind the shifted one.
          if (q && q2) [[views[0], q, R], [views[1], q2, R2]].forEach(([v, x, r], k) => { const d1 = D(v, x); add(by, `app${k}`, counts(O.ruled(d1, i, d1, i)) ? w : 0); add(by, `ref${k}`, mark(r, i, O.LINE) === null ? 0 : w); });
        });
      }
    }
    for (const k of Object.keys(by)) add(T[s], k, by[k] / by.all);
    if (process.env.LINES) {
      const p = (x) => (100 * (x || 0) / by.all).toFixed(1);
      console.log(`  ${s} ${L.flop.join(" ")} ${L.turn}: graded ${p(by.given)} (reference ${p(by.refGiven)}), more ${p(by.more)}; plain ${p(by.app0)} (${p(by.ref0)}), shifted ${p(by.app1)} (${p(by.ref1)})`);
      Object.entries(lost).sort((x, y) => y[1] - x[1]).slice(0, 8).forEach(([k, w]) => console.log(`      lost ${p(w)}  ${k}`));
    }
    // The whole way of the app for one hand of the line: the same decision out of HandSolve.
    const row = L[s].D[0];
    const h = [...row.hands].sort((x, y) => y[1] - x[1])[7 % row.hands.length];
    const hand = handOf(L, s, "", row.p, COMBOS[h[0]], row.call > 0 ? "c" : "x");
    const solve = new HandSolve(hand);
    solve.library = async () => {};
    await solve.run();
    const x = solve.spots.at(-1);
    console.log("   ", L.flop.join(" "), L.turn, s === "r" ? `${L.r.path.join(" ")} ${L.river}` : "", hand.cards.map(name).join(""), "|", x.state, x.from, verdict(x)?.text, x.why || "");
    if (x.state === "done" && x.from !== "own") bad++;
  }
  for (const s of ["t", "r"]) if (T[s].all) {
    const p = (k, o) => ((100 * (T[s][k] || 0)) / T[s][o]).toFixed(2) + "%";
    console.log(id, s === "t" ? "turns " : "rivers", `same mark as the reference ${p("same", "all")}, the opposite ${p("opposite", "all")}, graded ${p("given", "all")} (reference ${p("refGiven", "all")}), wrong by the stored flop ${p("wrong", "given")} of the marks`);
    if ((T[s].opposite || 0) / T[s].all > 0.002) bad++;
  }
}
await stopWorkers();
console.log(bad ? "FAIL" : "ok");
process.exit(bad ? 1 : 0);
