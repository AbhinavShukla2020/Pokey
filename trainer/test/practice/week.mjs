// A week of one player: today's session and 40 hands of Endless a day, the answers of every day carried to the next, with the clock moved on.
//   nice node trainer/test/practice/week.mjs regular|good [seed] [days] [hands of Endless]     OUT=FILE one JSON a line for every hand; week-sum.mjs adds them up
// Dealt, graded and remembered by the app's own modules, without a page. The few lines practice.js keeps to itself (what rests, what comes back after a miss) are written out here.
// The players are those of no-grade.mjs; here their answers are drawn.
import fs from "node:fs";
globalThis.pokeyLate = process.env.LATE || {}; globalThis.pokeyOpeners = process.env.LATE || {}; // what the page deals today. LATE=on: turns and rivers as they were while our own solution alone graded them
const args = process.argv.slice(2);
const [who = "regular", seed = "1", DAYS = "7", MORE = "40"] = args;
process.argv.length = 2;
process.argv.push("mix", "0", seed); // no-grade.mjs is asked for its players only
process.env.PLAYERS_ONLY = "1";
const { chances, load, stop, seeded } = await import("./no-grade.mjs");
const names = ["drills.js", "mix.js", "cards.js", "model.js", "habits.js", "leaks.js", "store.js", "daily.js", "why.js", "low-stakes.js", "review-cards.js", "size-mark.js", "util.js", "range-spots.js", "next.js", "trust.js", "guessed-answers.js", "range-questions.js", "flop-pool.js", "told.js"];
const [D, X, C, M, H, L, store, Y, W, low, R, Z, U, , N, T, G, Q, F, O] = await Promise.all(names.map(load));

/* the clock */
const real = Date.now;
const began = real();
const from = new Date(2027, 0, 4, 19).getTime();
let clock = from;
Date.now = () => clock;

/* what practice.js keeps */
const sessions = () => store.all("sessions");
const due = (found) => R.inOrder(store.all("cards").filter((c) => c.attempt?.k && !G.noLonger(c.attempt) && (!T.onlySure() || D.isSure(c.attempt)) && (c.due || 0) <= Date.now()), Date.now(), found);
let boards = [];
const turns = new Set();
const rows = [];
let avoid = [];
const flopName = (b) => b.slice(0, 3).map(C.name).join("");
const saw = (d) => {
  avoid.push(d.sig);
  if (d.board?.length > 2) boards.push(flopName(d.board));
  if (d.board?.length > 3) turns.add(D.turnName(d.board.map(C.name).join("")));
};
const signal = new AbortController().signal;
let before = []; // the hands before the flop of the last two weeks, as preHad() there has them
const had = () => {
  const l = sessions().flatMap((s) => s.hands).sort((a, b) => a.t - b.t);
  boards = l.filter((a) => a.b?.length > 2).slice(-300).map((a) => flopName(a.b));
  before = [...new Set(l.filter((a) => !a.s && a.t > Date.now() - 14 * 864e5).map(D.sigOfAnswer).filter(Boolean).reverse())].reverse();
};
const opt = () => ({ avoid: new Set(avoid), before, flops: boards, turns, signal, fast: false });
/** The first sentence that gives a reason: the verdict before it is the same few words every time, and should be. */
const first = (t) => ((l) => l.find((x) => !/mistake here\.$|^The solver |costs almost nothing|does not matter which/.test(x)) || l[0])((t || "").split(/(?<=[.!?])\s/));

const pickBy = (p) => {
  let x = Math.random() * Object.values(p).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(p)) if ((x -= v) <= 0) return k;
  return Object.keys(p)[0];
};
const { rangeEquity } = D;
async function answer(d, run, more) {
  const kinds = M.byKind(d);
  let p = null;
  try { p = chances(d)[who]; } catch { /* a pot these habits say nothing about */ }
  const best = M.mainOf(d);
  const kind = p ? pickBy(p) : Math.random() < (who === "good" ? 0.75 : 0.4) ? M.kindOf(d.acts[best]) : kinds[Math.floor(Math.random() * kinds.length)].kind;
  const i = kind === M.kindOf(d.acts[best]) ? best : (kinds.find((g) => g.kind === kind) || kinds[0]).i;
  const g = Z.gradeAnswer(d, i, {});
  const a = M.attempt(d, i, { ...Z.sizeKept(d, i, g) });
  const marks = kinds.map((k) => ((x) => (M.counts(x) ? x.score === 100 : null))(M.grade(d, k.i, { simple: true })));
  const l = (() => { try { return H.lookOf(d); } catch { return {}; } })();
  const words = await (async () => {
    try {
      await rangeEquity(d); // what every reason is made of, before the flop too
      await low.meetLow(d);
      return W.why(d, i, {}).plain || {};
    } catch (e) { return { bad: String(e.message).slice(0, 80) }; }
  })();
  const pot = d.multi ? "multi" : d.street ? d.entry?.pot_type || "?" : "pre";
  rows.push({ day: run.day, src: run.mode, why: more.why || "", drill: d.drill, s: d.street, f: +(d.toCall > 0), pot, k: d.key, c: C.names(d.hero.cards), cls: C.className(C.classOf(...d.hero.cards)), flop: d.board?.length > 2 ? F.canon(flopName(d.board)) : "",
    board: (d.board || []).map(C.name).join(""), kind: L.handKind({ s: d.street, c: d.hero.cards, b: d.board || [] }), code: words.code, tip: words.tip && !O.restsRule(d, words.tip, M.counts(g) && g.score < 100) ? words.tip : "", say: first(words.text), bad: words.bad, title: d.title,
    graded: +M.counts(g), right: M.counts(g) ? +(g.score === 100) : null, none: +!marks.includes(false), ungraded: +marks.every((x) => x === null), trivial: +!!l.trivial, hard: +!!l.hard, loss: g.loss });
  if (!(d.proxy || d.rough)) {
    const known = Z.wrongSize(g) ? M.GRADES[g.grade].score : g.score;
    run.hands.push(a);
    const id = d.card || D.cardId(a);
    if (M.counts(g)) {
      const { card: c, say } = R.nextCard(store.get("cards", id), a, known);
      if (say === "learned") store.remove("cards", id);
      else if (say) store.put("cards", id, c);
      a.missed = say === "missed";
    } else {
      const c = d.card && R.putOff(store.get("cards", d.card));
      if (c) store.put("cards", d.card, c);
    }
    store.put("sessions", run.id, { start: run.start, mode: run.mode, hands: run.hands.map(({ missed, ...x }) => x) });
  }
  clock += 30000;
  return a;
}
const question = (q, run) => rows.push({ day: run.day, src: run.mode, why: "question", q: q.type || q.ask || q.what || "q", drill: "question", s: -1, flop: "", tip: "", say: "", title: q.title || "" });

/** A miss comes back after a few hands as a look-alike (comeBack in practice.js). */
function back(run, length) {
  const wait = [];
  let rested = 0;
  return {
    async missed(d, a) {
      const id = d.card || D.cardId(a);
      const times = d.soon || 0;
      if (times > 1 || wait.length > 1 || wait.some((x) => x.id === id)) return;
      if (wait.filter((x) => x.from === a.d).length >= Y.roomFor(a.d, sessions())) return;
      const n = run.count;
      const least = Math.max(rested, ...wait.map((x) => x.due + 4));
      let at = Math.max(least, n + 4 + Math.floor(Math.random() * 3));
      if (length && at > length - 1) at = length - 1;
      if (at < Math.max(least, n + 2)) return;
      const x = await D.similar(a, { ...opt(), other: true, week: true }).catch(() => null);
      if (!x || F.sameQuestion(x, a) || String([...x.hero.cards].sort()) === String([...a.c].sort()) || x.proxy || x.rough || M.doubtful(x, M.mainOf(x)) || !(x.multi || x.ready || H.lookOf(x).clear)) return;
      wait.push({ id, d: Object.assign(x, { card: id, soon: times + 1 }), due: at, from: a.d });
    },
    due() {
      if ((length && run.count >= length) || run.count < rested) return null;
      const i = wait.findIndex((x) => x.due <= run.count);
      if (i < 0) return null;
      rested = run.count + 4;
      return wait.splice(i, 1)[0];
    },
  };
}

for (let day = 0; day < +DAYS; day++) {
  clock = from + day * 864e5;
  seeded(+seed * 1000003 + day * 7919);
  /* today's session */
  {
    const run = { day, id: `s${day}`, start: clock, mode: "daily", hands: [], count: 0 };
    const found = L.analyse(sessions());
    const pr = D.profile(sessions(), found);
    const list = D.DRILLS.filter((d) => d.available !== false);
    const { todo } = Y.plan({ ...pr, focus: N.focus()?.drill, room: Object.fromEntries(Object.keys(Y.MOST).map((id) => [id, Y.roomFor(id, sessions())])) }, due(found).filter((c) => !D.isWide(c.attempt)), list, D.ALIKE);
    const b = back(run, todo.length);
    avoid = [];
    had();
    while (todo.length) {
      const again = b.due();
      let d = again?.d;
      let why = again ? "soon" : "";
      if (again) {
        const i = todo.findIndex((x) => x.t === "drill" && x.id === again.from);
        const j = i < 0 ? todo.findIndex((x) => x.t === "drill") : i;
        if (j >= 0) todo.splice(j, 1);
      } else {
        const it = todo.shift();
        if (it.t === "ask") {
          const q = await D.rangeSpot({ ...opt(), wide: false }).then((x) => Q.questionOf(x, {})).catch(() => null);
          if (q) question(q, run), boards.push(flopName(q.d?.board || [])), run.count++;
          continue;
        }
        if (it.t === "card") {
          const c = store.get("cards", it.card);
          d = c && (await D.similar(c.attempt, { ...opt(), week: true }).catch(() => null));
          if (d) Object.assign(d, { card: it.card }), (why = "card");
        }
        d ||= await D.drill(it.id)?.make({ ...opt(), ...D.tuned(pr, D.drill(it.id)), wide: false }).catch(() => null);
      }
      if (!d) continue;
      saw(d);
      const a = await answer(d, run, { why });
      run.count++;
      if (a.missed) await b.missed(d, a);
    }
  }
  /* Endless */
  const run = { day, id: `e${day}`, start: clock, mode: "endless", hands: [], count: 0 };
  const mix = X.endlessMix({ due });
  const b = back(run, 0);
  avoid = [];
  had();
  let last = null;
  for (let tries = 0; run.count < +MORE && tries < 3 * +MORE; tries++) {
    const again = b.due();
    const d = again?.d || (await mix.source(opt()).catch(() => null));
    for (let g = 0; g < 2; g++) await mix.ahead().catch(() => {});
    if (!d) continue;
    if (d.kind === "question") { question(d, run); run.count++; continue; }
    const why = again ? "soon" : d.card ? "card" : last?.pair && last.pair === d.pair ? "pair" : last && d.street === 1 && String(last.hero.cards) === String(d.hero.cards) ? "pair" : "";
    if (!again) last = d;
    saw(d);
    const a = await answer(d, run, { why });
    run.count++;
    if (a.missed) await b.missed(d, a);
  }
  console.error(`${who} ${seed} day ${day + 1}: ${rows.length} so far, ${store.all("cards").length} missed hands kept, ${Math.round((real() - began) / 1000)} s`);
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
}
await stop();
process.exit(0);
