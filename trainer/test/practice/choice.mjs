// What an ordinary player meets in Endless and in Today's session: made-up players answer hand after hand, their answers are stored as the app stores them, and the mix goes by them.
//   nice node trainer/test/practice/choice.mjs OUT.jsonl PLAYER[,PLAYER] adapts|hard|day SEED N        deals (day: N sessions, one a day). ON=1 plays the later streets on, BACK=1 lets missed hands come back as in Practice
//   WEB=<other copy>/web/js/ measures another version. choice-table.mjs prints the tables. What the players are is in PLAYERS below.
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
const [, , out, who = "beginner", how = "adapts", seed = "1", n = "200"] = process.argv;
globalThis.pokeyAllSpots = false; // the default: only the spots the solver is sure of
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 2;
const { load } = await import("../tutor/app.mjs");
const [D, X, S, C, M, H, Y, L, A] = await Promise.all(["drills.js", "mix.js", "store.js", "cards.js", "model.js", "habits.js", "daily.js", "leaks.js", "agree.js"].map(load));
await D.listsIn;
await A.agreeIn();
await (await load("bb-exact.js")).loadBB?.();
await new Promise((r) => setTimeout(r, 50));

const say = (v, id) => v.find((x) => x.id === id)?.kind;
const quiet = (d) => (d.toCall > 0 ? "fold" : "check");
/** A play of the habits in habits.js: before the flop, against a 3-bet, after the flop. */
const habit = (pre, three, post) => (d, v) => (d.street ? say(v, post(d)) : say(v, three) ?? say(v, pre)) ?? quiet(d);
const loose = habit("loose", "attached", () => "sticky");
/** Nits before the flop, bets every flop they raised, then gives up, folds to pressure, never raises without two pair. */
const tight = habit("careful", "scared", (d) => (d.toCall > 0 ? "tight" : "gives-up"));
const plain = habit("looks", "looks", () => "rules");
/** What hands of this kind (top pair, no pair ...) mostly do at this very decision: who plays so knows the game, and goes wrong only with the hands that are an exception. */
const byClass = (d, v) => {
  if (!d.street || d.multi || !d.view?.hands) return plain(d, v);
  const { cat } = C.read(d.hero.cards, d.board);
  const t = {};
  for (const [c, h] of d.view.hands) {
    const w = d.view.reach[d.view.player][c];
    if (w > 0 && C.read(C.COMBOS[c], d.board).cat === cat) h.freq.forEach((q, i) => (t[M.kindOf(d.view.acts[i])] = (t[M.kindOf(d.view.acts[i])] || 0) + w * q));
  }
  return Object.keys(t).sort((a, b) => t[b] - t[a])[0] ?? plain(d, v);
};
const missed = (d) => ((r) => r.group < 2)(C.read(d.hero.cards, d.board));
/** {play, sees: how often they find the right play where the habit is wrong, leak: {at, does}}. */
const good = { play: plain, sees: 0.75 };
const PLAYERS = {
  beginner: { play: loose, sees: 0.1, slips: 0.08 }, regular: { play: tight, sees: 0.25, slips: 0.03 }, good: { ...good, slips: 0.02 },
  // Better still: knows what each kind of hand does, sees a third of the exceptions.
  expert: { play: byClass, sees: 0.33, pre: 0.85, slips: 0.02 },
  "folds rivers": { ...good, leak: { at: (d) => d.street === 3 && d.toCall > 0 && C.read(d.hero.cards, d.board).group < 5, does: "fold" } },
  "never bluffs": { ...good, leak: { at: (d) => d.street > 0 && !(d.toCall > 0) && missed(d), does: "check" } },
  "calls blinds": { ...good, leak: { at: (d) => !d.street && d.seats[d.hero.seat].name === "BB", does: "call" } },
  "chases turns": { ...good, leak: { at: (d) => d.street === 2 && d.toCall > 0 && C.read(d.hero.cards, d.board).group < 5, does: "call" } },
};
const lines = fs.createWriteStream(out, { flags: "a" });
const DAY = 864e5;
for (const name of who.split(",")) {
  Math.random = rng(+seed * 7919 + 13);
  const P = PLAYERS[name];
  for (const k of ["sessions", "cards"]) for (const s of S.all(k)) S.remove(k, s.id);
  S.put("meta", "settings", { ...(how === "hard" && { hardness: "hard" }) });
  let now = Date.now() - 40 * DAY;
  let doc = null;
  let i = 0;
  const open = (mode) => (doc = { start: now, drill: "mixed", mode, hands: [] });
  const avoid = [], flops = [], turns = new Set(), due = [];
  const t0 = Date.now();
  const meet = (d, via) => {
    now += 30000;
    const at = { who: name, how, seed: +seed, i: i++, via };
    if (d.kind === "question") return void lines.write(JSON.stringify({ ...at, q: d.drill || d.what || "question", s: d.street || 0 }) + "\n");
    const v = H.sayings(d);
    const marks = Object.fromEntries(M.byKind(d).map((g) => [g.kind, ((x) => (M.counts(x) ? x.score === 100 : null))(M.grade(d, g.i, { simple: true }))]));
    const kinds = Object.keys(marks);
    const best = M.kindOf(d.acts[M.mainOf(d)]);
    const fit = (k) => (kinds.includes(k) ? k : k === "raise" && kinds.includes("call") ? "call" : kinds.includes("check") ? "check" : k === "call" && kinds.includes("raise") ? "raise" : "fold");
    const r = [Math.random(), Math.random(), Math.random()];
    let k = fit(P.play(d, v));
    if (r[0] < (d.street ? P.sees : P.pre ?? P.sees)) k = best;
    const leak = !!P.leak?.at(d) && fit(P.leak.does);
    if (leak) k = leak;
    else if (r[1] < P.slips) k = kinds[Math.floor(r[2] * kinds.length)];
    const a = M.byKind(d).find((g) => g.kind === k)?.i ?? M.mainOf(d);
    const e = M.attempt(d, a, { sm: 1, ...(d.picked && { hc: 1 }) });
    e.t = now;
    doc.hands.push(e);
    S.put("sessions", "c" + doc.start, doc);
    const look = d.multi ? null : H.lookOf(d);
    lines.write(JSON.stringify({ ...at, d: d.drill, s: d.street, f: d.toCall > 0 && (d.street > 0 || d.view?.raises > 0) ? 1 : 0, k: d.key, c: C.names(d.hero.cards), b: C.names(d.board || []), sig: d.sig, kind: L.handKind({ s: d.street, c: d.hero.cards, b: d.board }), marks, best, did: k, ok: marks[k], leak: leak ? marks[leak] : undefined,
      od: d.street && !d.multi ? +H.isException(d) : 0, votes: look ? look.wrong : null, hard: look ? +look.hard : null, trivial: look ? +look.trivial : null, twin: d.look?.twin ? 1 : 0, pot: d.pot, three: d.entry?.pot_type === "3-bet pot" ? 1 : 0, multi: d.multi ? 1 : 0 }) + "\n");
    return { a, e, wrong: marks[k] === false };
  };
  const opt = () => ({ avoid: new Set(avoid.slice(how === "hard" ? 0 : -200)), flops: flops.slice(-60), turns, signal: new AbortController().signal, fast: false });
  const had = (d) => {
    avoid.push(d.sig);
    const b = (d.d || d).board;
    if (b?.length > 2) flops.push(C.names(b.slice(0, 3)).replace(/ /g, ""));
    if (b?.length > 3) turns.add(D.turnName(b.map(C.name).join("")));
  };
  const comes = async (d, x) => {
    if (!process.env.BACK || !x?.wrong) return;
    const y = await D.similar(x.e, { ...opt(), other: true }).catch(() => null);
    if (y && String([...y.hero.cards].sort()) !== String([...x.e.c].sort())) due.push([i + 4 + Math.floor(Math.random() * 3), Object.assign(y, { was: M.kindOf(M.readAct(x.e.acts[x.e.f.indexOf(Math.max(...x.e.f))])) })]);
  };
  if (how === "day") {
    for (let day = 0; day < +n; day++) {
      now = Math.floor(now / DAY + 1) * DAY + 18 * 36e5;
      open("daily");
      const all = S.all("sessions");
      const pr = D.profile(all, L.analyse(all));
      for (const it of Y.plan(pr, [], D.DRILLS, D.ALIKE).todo) {
        if (it.t === "ask") { meet({ kind: "question", drill: "ranges" }, "new"); continue; }
        const d = D.drill(it.id);
        const x = await d.make({ ...opt(), ...D.tuned(pr, d), wide: false }).catch((e) => void console.log("  ", it.id, e.message));
        if (x) had(x), meet(x, "new");
      }
    }
  } else {
    open("endless");
    const mix = X.endlessMix();
    let bad = 0;
    // SEES=1: what the app makes of the answers so far, every 50 hands: what the mix goes by.
    const sees = () => {
      const all = S.all("sessions");
      const f = L.analyse(all);
      const pr = D.profile(all, f);
      const s = (l) => (l || []).map((x) => `${x.id || x.key || x.drill}${x.sure ? ` (${x.sure})` : ""}`).join(", ") || "-";
      console.log(`  ${name} ${seed} after ${i}: level ${pr.level}, score ${Math.round(pr.score)}; leaks ${s(f.leaks)}; signs ${s(f.signs)}; wanted ${JSON.stringify(pr.wanted)}; hunch ${pr.hunch || "-"}${pr.strong ? "; strong" : ""}; tend ${JSON.stringify(pr.tend)}`);
    };
    for (let j = 0; j < +n && bad < 20; j++) {
      if (doc.hands.length >= 100) open("endless");
      if (process.env.SEES && j && j % 50 === 0) sees();
      if (due.length && due[0][0] <= i) { const [, y] = due.shift(); had(y); meet(y, y.was === M.kindOf(y.acts[M.mainOf(y)]) ? "back same" : "back other"); continue; }
      const o = opt();
      const d = await mix.source(o).catch((e) => void (bad++, console.log("  ", e.message)));
      if (!d) continue;
      had(d);
      const x = meet(d, "new");
      await comes(d, x);
      for (let k = 0; k < 2; k++) await mix.ahead().catch(() => {});
      if (!process.env.ON || d.street !== 1 || !d.entry || d.kind === "question" || d.acts[x.a].t === "f") continue;
      const hand = D.playOn(d);
      let a = x.a;
      for (let g = 0; hand && g < 6; g++) {
        const y = (await hand.act(a, undefined, { reading: true }).catch(() => null))?.decision;
        if (!y || y.proxy || y.rough) break;
        a = meet(y, "on").a;
      }
      hand?.stop();
    }
  }
  console.log(name, how, seed, i, "hands", ((Date.now() - t0) / 1000).toFixed(0), "s");
}
lines.end(() => process.exit(0));
