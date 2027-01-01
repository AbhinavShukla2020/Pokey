// What is in a player's store on the morning of 2 January 2027, when turns, rivers and much before the flop stop having grades: made with the modules of the version before (commit b8fab0b8), by the players of players.mjs.
//   git archive b8fab0b8 trainer | tar -x -C FOLDER; copy this file to FOLDER/trainer/test/progress/ and there (the three files are packed by hand, as N.json.gz):
//   nice node test/progress/make.mjs OUT-FOLDER        writes old-200.json, old-1000.json and old-5000.json
// They play today's session and Endless, every fourth day with every kind of spot, and every third day at the bot table. On the last day the session is left in the middle, with a turn or river on screen.
import fs from "node:fs";
process.env.SURE_ONLY = "1";
const { loadApp } = await import("./the-app.mjs");
const { poolOf } = await import("./run.mjs");
const { live } = await import("./players.mjs");
const { rng } = await import("../core/shim.mjs");
const at = (f) => new URL(f, import.meta.url).pathname;
const js = (f) => import(`../../web/js/${f}.js`);
const app = await loadApp();
const [G, M, B, U] = [await js("guessed-answers"), await js("model"), await js("playbot"), await js("util")];
const DAY = 864e5;
const END = new Date(2027, 0, 1, 12).getTime(); // the noon of their last day; it has begun when the update comes
const pool = { sure: await poolOf(at("pool-sure.jsonl.gz")), all: await poolOf(at("pool.jsonl.gz")) };
for (const p of Object.values(pool)) { // what had no grade then is not dealt
  const ok = (x) => !G.noLonger({ ...x.a, t: END, a: x.best, g: "best", l: 0 });
  p.all = p.all.filter(ok);
  for (const [k, l] of p.by) p.by.set(k, l.filter(ok));
}
const strip = ({ p, used, ...c }) => c;
const PLAYERS = [
  { n: 200, days: 9, perDay: 24, seed: 5, sees: [0.45, 0.6], much: 0.5 },
  { n: 1000, days: 24, perDay: 43, seed: 8, sees: [0.5, 0.75], much: 0.6 },
  { n: 5000, days: 50, perDay: 101, seed: 13, sees: [0.5, 0.8], much: 0.45 },
];
for (const who of PLAYERS) {
  const r = rng(who.seed * 97);
  Math.random = rng(who.seed * 31 + 5);
  const a = app();
  const start = END - (who.days - 1) * DAY;
  const river = (p) => (p.a.s === 3 && p.face && !p.strong ? "fold" : null); // folds rivers too often: a weakness in a part that closes
  const real = Date.now;
  const out = live({ sees: who.sees[0], slips: 0.04, leak: river, much: who.much, mood: ({ day }) => ({ sees: who.sees[0] + ((who.sees[1] - who.sees[0]) * day) / who.days }) },
    { pool, app: a, seed: who.seed, days: who.days, perDay: who.perDay, start, spots: (d) => (d % 4 === 3 && d < who.days - 1 ? "all" : "sure"), look: ({ t }) => (Date.now = () => t) });
  Date.now = real;
  app0(false);
  const sessions = {};
  const last = out.sessions.filter((s) => s.day === who.days - 1);
  out.sessions.forEach(({ day, ...s }, i) => (sessions[`s${i}`] = { ...s, id: `s${i}`, at: s.hands.at(-1).t }));
  for (const s of last) if (s.mode !== "daily") delete sessions[`s${out.sessions.indexOf(s)}`];
  /* Today's session: seven of sixteen are answered. */
  const first = Object.values(sessions).filter((s) => s.mode === "daily").at(-1);
  first.hands = first.hands.slice(0, 7);
  first.at = first.hands.at(-1).t;
  const now = first.at + 20 * 60000;
  const ticks = Object.fromEntries(first.hands.map((h, i) => [`t${i}`, { item: { t: "drill", id: h.d }, right: M.counts(h.g) ? M.GRADES[h.g].score === 100 : null }]));
  /* The bot table, every third day: decisions of the same kinds, kept as the table keeps them. */
  const table = { hands: 0, won: 0, sq: 0, evLost: 0, graded: 0, mistakes: 0, ungraded: 0, by: {}, clean: B.CLEAN };
  for (let d = 1; d < who.days - 1; d += 3) {
    const t0 = start + d * DAY + 5 * 36e5;
    const play = { n: 6, kind: "mix", hands: 30, won: Math.round(40 * (r() - 0.5)), sq: 2400, evLost: 0, graded: 0, ungraded: 0 };
    const l = pool.all.all.filter((p) => !/^mw/.test(p.a.k) && !/^(limp|squ|short|4bet|3bet)/.test(p.a.d));
    const hands = Array.from({ length: Math.max(3, Math.round(who.perDay / 8)) }, (_, i) => {
      const p = l[Math.floor(r() * l.length)];
      const j = r() < 0.7 ? p.best : Math.floor(r() * p.G.length);
      const [g, loss, cl] = p.G[j];
      if (M.counts(g)) { play.graded++; play.evLost += loss || 0; table.by[g] = (table.by[g] || 0) + 1; if (M.GRADES[g].score < 50) table.mistakes++; } else play.ungraded++;
      return { t: t0 + i * 60000, ...p.a, d: "play", a: j, g, l: loss, ...(cl && { cl: 1 }), x: { hand: `p${d}-${i}`, line: [], did: 0, ...(p.a.s > 1 && { rg: 1 }), ...(p.a.s === 3 && { tq: 1 }) } };
    });
    for (const k of ["hands", "won", "sq", "evLost", "graded", "ungraded"]) table[k] += play[k];
    sessions[`p${d}`] = { id: `p${d}`, start: t0, at: t0 + 36e5, mode: "play", play, hands };
  }
  /* The missed hands. Answers after the seventh of today have not happened. */
  const cards = Object.fromEntries([...out.cards].filter(([, c]) => c.attempt.t <= now).map(([id, c]) => [id, { ...strip(c), id, at: c.attempt.t }]));
  /* A question on screen when the page was closed (practice-open.js). */
  const q = pool.sure.all.filter((p) => p.a.d === "turn-defence")[who.seed];
  const todo = [{ t: "drill", id: "turn-defence" }, { t: "drill", id: "river-call" }, ...Object.values(cards).filter((c) => c.attempt.s > 1).slice(0, 2).map((c) => ({ t: "card", id: c.attempt.d, card: c.id })), ...Object.values(cards).filter((c) => c.attempt.s === 1).slice(0, 1).map((c) => ({ t: "card", id: c.attempt.d, card: c.id })), { t: "drill", id: "cbet-ip" }, { t: "ask", id: "ranges" }, { t: "drill", id: "open" }, { t: "drill", id: "river-bet" }];
  const meta = {
    settings: { game: "live12", stakes: "live $1/$2", dailyGoal: 40, seats: 6 },
    check: { when: start - DAY, skipped: true },
    daily: { kind: "daily", day: U.day(now), size: 7 + todo.length, todo, done: 7, right: Object.values(ticks).filter((x) => x.right).length, ticks, why: [{ id: "river-call", text: "You score 61 out of 100, and it comes up often." }, { id: "turn-defence", text: "You score 70 out of 100, and it comes up often." }], repeats: 2, past: [] },
    plan: { kind: "plan", plan: a.plan },
    "practice-open-day": { kind: "open", v: 1, mode: "daily", date: U.day(now), count: 7, streak: 2, ids: [first.id], q: { a: { ...q.a, t: now, a: 0, g: q.G[0][0], l: q.G[0][1] }, more: { item: { t: "drill", id: "turn-defence" } } }, t: now },
    play: { v: 1, cfg: { n: 6, kind: "mix" }, no: 1, button: 0, stats: table, run: null, sid: null, players: [], g: null },
    "drill-own": { kind: "drill", spec: { name: "Rivers in position", street: 3, pots: ["btn-bb"], side: "facing" }, created: start + 3 * DAY, by: "app" },
  };
  const rivers = Object.values(a.K.skillMap(a.L.flatten(Object.values(sessions))).cells || {}).filter((c) => c.n > 5);
  const s3 = rivers.find((c) => c.street === 3 && c.act === "face") || rivers.find((c) => c.street > 1);
  if (s3) meta.goal = { kind: "goal", situation: s3.id, name: s3.name, start: now - 4 * DAY, from: s3.per100 ?? null, unit: s3.unit, place: { id: s3.id, street: s3.street, pot: s3.pot, side: s3.side, act: s3.act, spot: s3.spot } };
  const all = a.L.flatten(Object.values(sessions));
  meta.review = { kind: "review", done: all.filter((h) => h.score < 100).slice(0, 5).map((h) => `${h.k}|${h.c}`) };
  for (const [id, m] of Object.entries(meta)) Object.assign(m, { id, at: now });
  fs.writeFileSync(`${process.argv[2]}/old-${who.n}.json`, JSON.stringify({ now, sessions, cards, chats: {}, meta }));
  const raw = Object.values(sessions).flatMap((s) => s.hands);
  console.log(who.n, "answers", raw.length, "graded", all.length, "cards", Object.keys(cards).length, "sessions", Object.keys(sessions).length, "plan", a.plan?.topic, a.plan?.leak, "goal", meta.goal?.name);
}
function app0(on) { globalThis.pokeyAllSpots = on; }
process.exit(0);
