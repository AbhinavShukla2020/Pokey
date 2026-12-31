// Quickfire: endless short exercises for spare minutes. The questions come from quickfire-games.js.
import { pages } from "./pages.js";
import { h, fill, uid, clamp, feel, pick, pct, sum, bb } from "./util.js";
import { className } from "./cards.js";
import { rangeGrid, cellClass } from "./grid.js";
import { card, cardRow, chips, pokerTable, tableTop } from "./table.js";
import { SEATS, order } from "./model.js";
import { equity, preflop } from "./engine.js";
import { chartWait } from "./waiting.js";
import { byShare } from "./flop-pool.js";
import { libraryIndex, openFlop } from "./tree.js";
import { unjudged } from "./menu.js";
import * as store from "./store.js";
import { GAMES, betsReady, make, nextLevel, score } from "./quickfire-games.js";

export { GAMES };

const MIX = { id: "mix", name: "Mix", blurb: "A bit of everything." };
const SIXTY = 60000;
const PER_DOC = 100;
const gameOf = (id) => (id === "mix" ? MIX : GAMES.find((g) => g.id === id));

let css;
const styles = () => (css ??= new Promise((done) => {
  const l = h("link", { rel: "stylesheet", href: new URL("../css/quickfire.css", import.meta.url).href, onload: done, onerror: done });
  document.head.append(l);
}));

/* ---------- the account ---------- */

const saved = () => {
  const d = store.get("meta", "quickfire") || {};
  return { ...d, levels: d.levels || {}, best: d.best || {} };
};
const save = (change) => store.put("meta", "quickfire", change(saved()));
const levelOf = (id) => saved().levels[id] || 1;

/* ---------- questions ---------- */

// A handful of flops at a time, so a phone does not download the whole library for one game.
let some = null;
let used = 0;
const env = {
  equity,
  preflop: (line) => preflop(line, { players: 6, stack: 100 }),
  openFlop,
  async flops() {
    const all = (await libraryIndex()).filter((x) => !x.players && !unjudged(x)); // the game seats six
    if (!some || ++used > 12) {
      used = 0;
      some = [];
      // Any pot, then a flop of it as often as real cards bring one like it.
      for (const left = [...all]; left.length && some.length < 5;) {
        const { match } = pick([...new Map(left.map((x) => [x.match, x])).values()]);
        some.push(...left.splice(left.indexOf(byShare(left.filter((x) => x.match === match))), 1));
      }
    }
    return some;
  },
};
let ready;
/** Asked again next time after a no, since the phone may just have been offline. */
const canBet = () => (ready ??= betsReady(env).then((ok) => (ok || (ready = null), ok)));

/* ---------- drawings ---------- */

// The app's own icon paths, kept here: importing app.js would start the whole app wherever this screen is loaded alone.
const ICONS = { play: "M8 5.2v13.6l10.5-6.8z", check: "M5 12.5l4.5 4.5L19 7.5", cross: "M6.5 6.5l11 11M17.5 6.5l-11 11" };
function icon(k) {
  const s = h("span");
  s.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
  return s.firstChild;
}

const f = (x, y, w, c = "") => `<rect x="${x}" y="${y}" width="${w}" height="${w * 1.4}" rx="${w * 0.15}" class="qa-face ${c}"/>`;
const pile = (x, y, n) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x}" cy="${y - i * 4}" rx="8" ry="4" class="qa-chip"/>`).join("");
const squares = (on) => Array.from({ length: 28 }, (_, i) => `<rect x="${27 + (i % 7) * 9.4}" y="${11 + Math.floor(i / 7) * 9.8}" width="8" height="8.4" rx="1.2" class="${on.includes(i) ? "qa-face" : "qa-dim"}"/>`).join("");
const ART = {
  equity: '<circle cx="60" cy="30" r="19" class="qa-dim"/><path d="M60 30V11A19 19 0 1 1 43.5 39.5z" class="qa-face"/>',
  odds: `${pile(44, 42, 5)}${pile(66, 42, 3)}${pile(82, 42, 1)}`,
  outs: [0, 1, 2, 3].map((i) => `<g transform="rotate(${-21 + i * 14} 60 74)">${f(51, 12, 18, i === 2 ? "lit" : i % 2 ? "b" : "")}</g>`).join(""),
  board: [0, 1, 2, 3, 4].map((i) => f(22.5 + i * 15.4, 21, 13.4, i % 2 ? "b" : "")).join(""),
  combos: [0, 1, 2, 3, 4, 5].map((i) => `<g class="${i > 2 ? "faint" : ""}">${f(26 + (i % 3) * 25, 9 + Math.floor(i / 3) * 23, 11)}${f(34 + (i % 3) * 25, 9 + Math.floor(i / 3) * 23, 11, "b")}</g>`).join(""),
  ranges: `${f(36, 13, 22)}${f(62, 13, 22, "b")}`,
  paint: squares([0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 14, 15, 16, 21]),
  bets: `${f(24, 12, 17)}${f(36, 12, 17, "b")}${pile(80, 44, 6)}`,
};
/** Only the fixed drawings above go in as markup. */
function art(id) {
  const el = h("span.qf-art", { "aria-hidden": "true" });
  el.innerHTML = `<svg viewBox="0 0 120 60">${ART[id] || ""}</svg>`;
  return el;
}
const pips = (level) => h("span.qf-pips", { role: "img", "aria-label": `Level ${Math.round(level)} of 5` }, [1, 2, 3, 4, 5].map((i) => h("i", { class: i <= Math.round(level) ? "on" : "" })));

const hover = () => matchMedia("(hover: hover)").matches;
const keyHint = (k) => hover() && h("kbd", { "aria-hidden": "true" }, k);

export async function show(el, opts = {}) {
  await styles();
  let run = null;
  let mode = opts.mode === "sixty" || (!opts.mode && !opts.game && saved().mode === "sixty") ? "sixty" : "endless";
  const root = h("div.qf");
  fill(el, root);

  /* ---------- the list of games ---------- */

  let menuNo = 0;
  // A run is a step that the back button undoes, back to the games.
  const pg = pages("quickfire", (id) => id || menu());
  const begin = (id) => (pg.open("run"), play(id));
  async function menu() {
    pg.front();
    run = null;
    const no = ++menuNo;
    const list = h("div.qf-list");
    const mix = h("div");
    const rows = (bets) => {
      const { best, levels } = saved();
      const record = (id) => {
        const b = best[id]?.[mode === "sixty" ? "sixty" : "streak"];
        return b ? (mode === "sixty" ? `${b} points` : `${b} in a row`) : "";
      };
      const mine = record("mix");
      fill(mix, h("button.qf-mix", { type: "button", onclick: () => begin("mix") }, h("span.qf-mixart", { "aria-hidden": "true" }, tableTop(), h("span.cards", card(48 + 3), card(40 + 1), card(28 + 2))),
        h("b", "Play a mix of games"), h("span", mine ? `Best: ${mine}` : "A new kind of question every time."), h("span.qf-start", "Start", icon("play"))));
      fill(list, GAMES.filter((g) => (!g.flops || bets) && !(g.slow && mode === "sixty")).map((g) => {
        const b = best[g.id]?.[mode === "sixty" ? "sixty" : "streak"];
        return h("button.qf-game", { type: "button", onclick: () => begin(g.id) }, art(g.id),
          h("b", g.name), h("small", g.blurb),
          h("span.qf-rec.num", b ? [h("strong", b), h("small", mode === "sixty" ? "points, best" : "in a row, best")] : levels[g.id] && h("small", "No best yet")), levels[g.id] ? pips(levels[g.id]) : null);
      }));
    };
    const about = h("p.soft.qf-about");
    const say = () => (about.textContent = mode === "sixty"
      ? "The clock stops while you read the answer. A right answer scores its level, from 1 to 5."
      : "No clock and no end. Questions get harder as you get them right.");
    const seg = h("div.seg", { role: "group", "aria-label": "Length" }, [["endless", "Endless"], ["sixty", "60 seconds"]].map(([k, t]) =>
      h("button", { type: "button", "aria-pressed": String(mode === k), onclick: (e) => {
        mode = k;
        [...seg.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
        save((d) => ({ ...d, mode }));
        say();
        rows(bets);
      } }, t)));
    let bets = false;
    say();
    rows(bets);
    root.className = "qf";
    fill(root, h("div.head", h("h1", "Quickfire"), seg), about, mix, list);
    bets = await canBet();
    if (bets && no === menuNo && !run) rows(bets);
  }

  /* ---------- a run ---------- */

  function play(id) {
    menuNo++;
    const game = gameOf(id);
    const sixty = mode === "sixty" && !game.slow;
    const r = run = {
      id, sixty, start: Date.now(), answers: [], streak: 0, top: 0, points: 0, spent: 0, on: 0, recent: {}, state: "load", next: null, last: null,
      old: { ...saved().best[id] }, doc: null, drop: new Set(),
    };
    const clock = h("span.qf-clock.num", { role: "timer", "aria-label": "Seconds left" });
    const count = h("span.qf-streak.num");
    const level = h("span.soft.num");
    const body = h("div.qf-body");
    const foot = h("div.qf-foot");
    const dock = h("div.qf-dock");
    const time = h("i");
    r.body = body;
    r.foot = foot;
    r.dock = dock;
    root.className = "qf on split";
    fill(root,
      h("div.qf-top", h("button.btn.quiet.small", { type: "button", onclick: () => finish(r) }, "Stop", keyHint("Esc")), h("b.qf-name", game.name), h("span.grow"), count, level, sixty && clock, sixty && h("span.qf-time", { "aria-hidden": "true" }, time)),
      body, dock);
    r.paintTop = (q) => {
      if (count.dataset.n !== String(r.streak)) {
        count.dataset.n = r.streak;
        fill(count, r.streak > 1 && h("span.qf-pile", { "aria-hidden": "true" }, Array.from({ length: Math.min(6, r.streak) }, (_, i) => h("i", { class: i === Math.min(6, r.streak) - 1 ? "new" : "", style: { "--k": i } }))), r.streak > 1 && h("span", `${r.streak} in a row`));
      }
      if (level.dataset.n !== String(q?.level)) (level.dataset.n = q?.level), fill(level, q && [h("small", "Level"), pips(q.level)]);
      const left = Math.max(0, SIXTY - r.spent);
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle("low", left < 10000);
      time.style.width = pct(left / SIXTY, 1);
    };
    r.paintTop();
    scrollTo(0, 0);
    ask(r);
  }

  async function choose(r) {
    let id = r.id;
    if (id === "mix") {
      const bets = await Promise.race([canBet(), Promise.resolve(false)]);
      const list = GAMES.filter((g) => !g.slow && (!g.flops || bets) && g.id !== r.last && !r.drop.has(g.id));
      id = r.last = pick(list).id;
    }
    return make(id, levelOf(id), env, (r.recent[id] ??= []));
  }
  const prepare = (r) => {
    r.next = choose(r);
    r.next.catch(() => {});
  };

  async function ask(r) {
    r.state = "load";
    if (!r.next) prepare(r);
    const wait = setTimeout(() => r === run && r.state === "load" && (fill(r.dock), fill(r.body, h("div.load", chartWait("Working out a question")))), 250);
    let q;
    try {
      q = await r.next;
    } catch (e) {
      clearTimeout(wait);
      if (r !== run) return;
      console.warn(e);
      if (r.last) r.drop.add(r.last); // a mix goes on without a game that fails
      r.next = null;
      if (r.id === "mix" && r.drop.size < 4) return ask(r);
      fill(r.dock);
      return fill(r.body, h("div.load", h("h2", "No question right now"), h("p", String(e.message || e)),
        h("div.wrap", h("button.btn.main", { type: "button", onclick: () => ((r.drop = new Set()), ask(r)) }, "Try again"), h("button.btn", { type: "button", onclick: () => pg.close() }, "All games"))));
    }
    clearTimeout(wait);
    if (r !== run) return;
    r.next = null;
    r.q = q;
    r.on = 0;
    r.tick = performance.now();
    r.state = "ask";
    r.paintTop(q);
    r.view = VIEWS[q.kind](q, (given) => answer(r, given));
    root.className = `qf on split k-${q.kind} g-${q.game}`;
    fill(r.body, h("div.qf-q", q.kind === "paint" ? r.view.el : scene(q), h("div.qf-ask", h("h2", q.ask), q.note && h("p.soft", q.note))));
    fill(r.foot, r.view.foot);
    fill(r.dock, q.kind !== "paint" && r.view.el, r.foot);
  }

  function answer(r, given) {
    if (r !== run || r.state !== "ask") return;
    count(r);
    if (r.state !== "ask") return; // the clock ran out in between
    const q = r.q;
    const s = score(q, given);
    r.state = "told";
    r.told = performance.now();
    feel(s.ok ? "right" : "wrong");
    r.answers.push({ game: q.game, ok: s.ok, off: s.off, ms: Math.round(r.on), pct: q.kind === "slider" });
    r.streak = s.ok ? r.streak + 1 : 0;
    r.top = Math.max(r.top, r.streak);
    if (s.ok) r.points += q.level;
    keep(r, q, s);
    r.paintTop(q);
    r.view.mark(given, s);
    root.classList.add("told");
    const next = h("button.btn.main", { type: "button", onclick: () => go(r) }, "Next", keyHint("Enter"));
    fill(r.foot,
      h("div.qf-fb", { role: "status" },
        h("h3", { class: s.ok ? "ok" : "bad" }, h("span.qf-mark", icon(s.ok ? "check" : "cross")), verdict(q, given, s), r.sixty && s.ok && h("span.qf-plus", `+${q.level}`)), r.view.key2,
        q.outs && h("div.qf-outs", q.outs.map((c) => card(c, { small: true })), q.dirty.length > 0 && q.dirty.length <= 6 && [h("small.soft", "not clean"), q.dirty.map((c) => card(c, { small: true, dim: true }))]),
        h("p", q.why), q.tip && h("p.soft", q.tip)),
      next);
    if (hover()) next.focus({ preventScroll: true });
    prepare(r);
  }
  function go(r) {
    // A quick double tap on an answer must not skip its explanation.
    if (r === run && r.state === "told" && performance.now() - r.told > 350) ask(r);
  }

  /** Save the answer, the new level and any new best at once: the player may leave at any time. */
  function keep(r, q, s) {
    if (!r.doc || r.doc.quick.length >= PER_DOC) {
      r.doc = { start: r.doc ? Date.now() : r.start, drill: "quickfire", mode: "quickfire", hands: [], quick: [] };
      r.docId = uid();
    }
    const { game, ok, off, ms } = r.answers[r.answers.length - 1];
    r.doc.quick.push({ game, ok, off, ms });
    store.put("sessions", r.docId, r.doc);
    save((d) => {
      const b = { ...d.best[r.id] };
      if (!r.sixty) b.streak = Math.max(b.streak || 0, r.top);
      return { ...d, levels: { ...d.levels, [q.game]: nextLevel(d.levels[q.game] || 1, s.ok) }, best: { ...d.best, [r.id]: b } };
    });
  }

  function finish(r, timeUp) {
    if (r !== run || r.state === "over") return;
    if (!r.answers.length && !timeUp) return pg.close();
    r.state = "over";
    const a = r.answers;
    const right = a.filter((x) => x.ok).length;
    const value = r.sixty ? r.points : r.top;
    const before = r.old[r.sixty ? "sixty" : "streak"] || 0;
    // Only a full minute counts as a 60-second score.
    const counts = !r.sixty || timeUp;
    if (r.sixty && timeUp && value > before) save((d) => ({ ...d, best: { ...d.best, [r.id]: { ...d.best[r.id], sixty: Math.max(d.best[r.id]?.sixty || 0, value) } } }));
    const unit = (n) => (r.sixty ? `${n} ${n === 1 ? "point" : "points"}` : `${n} in a row`);
    const guesses = a.filter((x) => x.pct);
    const games = [...new Set(a.map((x) => x.game))];
    const row = (t, v) => h("div", h("dt", t), h("dd.num", v));
    const fresh = counts && value > before && value > 0;
    root.className = "qf over split";
    fill(root,
      h("div.qf-end",
        h("div.qf-prize", tableTop(), h("div", h("h1", timeUp ? "Time" : "Your run"),
          h("p.qf-big.num", r.sixty ? [h("b", r.points), h("span", r.points === 1 ? "point" : "points")] : [h("b", right), h("span", `of ${a.length} right`)]),
          h("p", { class: fresh ? "qf-new" : "" }, !counts ? "Stopped early, so this one does not count as a best." : fresh ? (before ? `New best. The old one was ${unit(before)}.` : `Your first best: ${unit(value)}.`) : before ? `Your best is ${unit(before)}.` : "Get one right to set a best."))),
        h("div.qf-sum",
          a.length > 1 && h("div.qf-trail", { role: "img", "aria-label": `Your answers in order: ${a.slice(-60).map((x) => (x.ok ? "right" : "missed")).join(", ")}` }, a.slice(-60).map((x) => h("i", { class: x.ok ? "on" : "" }))),
          a.length > 0 && h("dl.bignums.qf-stats",
            r.sixty && row("Right", `${right} of ${a.length}`),
            row("Longest streak", r.top),
            row("Per answer", `${(sum(a.map((x) => x.ms)) / a.length / 1000).toFixed(1)} s`),
            guesses.length > 0 && row("Points off, equity", (sum(guesses.map((x) => x.off)) / guesses.length).toFixed(1))),
          games.length > 1 && h("div.qf-by", games.map((g) => {
            const l = a.filter((x) => x.game === g);
            const k = l.filter((x) => x.ok).length;
            return h("div", h("span", gameOf(g).name), h("span.qf-share", h("i", { style: { width: pct(k / l.length) } })), h("b.num", `${k} of ${l.length}`));
          }))),
        h("div.qf-go", h("button.btn.main", { type: "button", onclick: () => play(r.id) }, "Go again", keyHint("Enter")), h("button.btn", { type: "button", onclick: () => pg.close() }, "All games"))));
    scrollTo(0, 0);
  }

  /* ---------- the clock: runs only while a question is open and the page is visible ---------- */

  function count(r) {
    const now = performance.now();
    const d = now - r.tick;
    r.tick = now;
    if (r.state !== "ask" || document.hidden) return;
    r.on += d;
    r.spent += d;
    if (!r.sixty) return;
    r.paintTop(r.q);
    if (r.spent >= SIXTY) finish(r, true);
  }
  const timer = setInterval(() => run && count(run), 200);
  // Time spent on another tab does not count.
  const seen = () => run && !document.hidden && (run.tick = performance.now());
  document.addEventListener("visibilitychange", seen);

  /* ---------- keyboard ---------- */

  function key(e) {
    const r = run;
    if (!r || e.metaKey || e.ctrlKey || e.altKey || !root.isConnected || document.querySelector("dialog[open]")) return;
    const enter = e.key === "Enter" || e.key === " ";
    if (r.state === "over") {
      if (e.key === "Enter" && !e.target.closest?.("button, a")) play(r.id);
      return;
    }
    if (e.key === "Escape") return e.preventDefault(), finish(r);
    if (r.state === "told" && enter && !e.repeat && !e.target.closest?.("a, .qf-top")) return e.preventDefault(), go(r);
    if (r.state === "ask" && !e.target.closest?.("a, .qf-top") && r.view.key?.(e)) e.preventDefault();
  }
  document.addEventListener("keydown", key);

  if (opts.game && gameOf(opts.game) && (!gameOf(opts.game).flops || (await canBet()))) play(opts.game);
  else menu();

  return () => {
    pg.stop();
    run = null;
    menuNo++;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", seen);
    document.removeEventListener("keydown", key);
  };
}

/* ---------- what a question looks like ---------- */

function scene(q) {
  if (q.game === "ranges") {
    // Everyone before this seat has folded and the blinds are in.
    const turn = order(6);
    const at = turn.indexOf(q.seat);
    return h("div.qf-felt.whole", pokerTable({ street: 0, board: [], pot: 1.5, hero: { seat: q.seat, cards: q.hands[0].cards }, seats: SEATS[6].map((name, i) => {
      const bet = [0.5, 1][i] || 0;
      return { name, bet, stack: 100 - bet, folded: turn.indexOf(i) < at, button: i === 5 };
    }) }));
  }
  const side = (who, cards) => h("div.qf-side", h("span.qf-who", who), cards);
  const [me, foe] = [q.hands?.find((x) => x.who === "You"), q.hands?.find((x) => x.who !== "You")];
  const m = q.money;
  return h("div.qf-felt", tableTop(), h("div.qf-lay",
    foe && side(foe.who, cardRow(foe.cards)),
    q.range && side(q.range.who, q.range.text ? h("b.qf-text", q.range.text) : mini(q.range.weights)),
    m?.bet > 0 && h("div.qf-side", h("span.qf-who", m.mine ? "They raise to" : "They bet"), h("span.qf-money", chips(m.bet), h("b.num", bb(m.bet)))),
    q.board && h("div.qf-side.qf-board", cardRow(q.board)),
    m && h("div.qf-side.qf-pot", h("span.qf-who", "Pot"), h("b.num", bb(m.pot))),
    m?.mine > 0 && h("div.qf-side", h("span.qf-who", "You bet"), h("span.qf-money", chips(m.mine), h("b.num", bb(m.mine)))),
    me && side("You", cardRow(me.cards))));
}
/** A small chart of a range, aces top left. */
function mini(weights) {
  const n = sum(weights.map((w, k) => w * (k % 14 === 0 ? 6 : Math.floor(k / 13) > k % 13 ? 4 : 12)));
  return h("span.qf-minirow",
    h("span.qf-mini", { role: "img", "aria-label": `Chart of the range, ${pct(n / 1326)} of all hands` },
      Array.from({ length: 169 }, (_, i) => h("i", { style: { opacity: Math.round(clamp(weights[cellClass(Math.floor(i / 13), i % 13)], 0, 1) * 100) / 100 } }))),
    h("small.num", `${pct(n / 1326)} of hands`));
}

function verdict(q, given, s) {
  if (q.kind === "slider") return `${q.answer.toFixed(1)}%. You were ${s.off} ${s.off === 1 ? "point" : "points"} off.`;
  if (q.kind === "pad") return s.ok ? `Right, ${q.answer}.` : `It is ${q.answer}. You said ${given}.`;
  if (q.kind === "paint") return `${Math.round(s.score)}% overlap${s.ok ? "." : `, ${q.need}% needed.`}`;
  if (q.either) return "Either is fine.";
  const o = q.options[q.answer];
  return s.ok ? "Right." : o.text ? `The answer is ${/^\d/.test(o.text) ? o.text : o.text.toLowerCase()}.` : "Not that one.";
}

/**
 * How each kind of answer is given. Each returns
 *   el, foot (goes in the bar at the bottom), mark(given, score) to show the result, key(event) -> handled
 */
const VIEWS = {
  choice(q, done) {
    const acts = q.options.every((o) => o.key);
    const cards = q.options.some((o) => o.cards);
    const el = h("div", { class: acts ? "acts" : `qf-opts${cards ? " cards-in" : ""}${q.options.length === 3 ? " three" : ""}` }, q.options.map((o, i) =>
      acts ? h("button.act", { type: "button", style: { "--c": { f: "var(--fold)", c: "var(--call)", r: "var(--bet2)" }[o.key] }, onclick: () => done(i) }, o.text, keyHint(o.key.toUpperCase()))
        : h("button.btn.qf-opt", { type: "button", onclick: () => done(i) }, keyHint(i + 1), o.cards ? cardRow(o.cards) : h("span", o.text), h("small.qf-after"))));
    return {
      el, foot: null,
      mark(given) {
        [...el.children].forEach((b, i) => {
          b.disabled = true;
          const good = i === q.answer || q.either;
          b.classList.add(good ? "is-right" : i === given ? "is-wrong" : "is-rest");
          if (i === given) b.classList.add("is-mine");
          const after = b.querySelector(".qf-after");
          if (after) after.textContent = q.options[i].after || (i === given && i !== q.answer ? "your answer" : "");
        });
      },
      key(e) {
        const i = acts ? q.options.findIndex((o) => o.key === e.key.toLowerCase()) : +e.key - 1;
        const j = acts && i < 0 ? { ArrowLeft: 0, ArrowRight: 1 }[e.key] ?? -1 : i;
        if (!q.options[j]) return false;
        done(j);
        return true;
      },
    };
  },

  pad(q, done) {
    let typed = "";
    const foot = h("p.soft.qf-typed", { "aria-live": "polite" }, hover() ? "Tap a number, or type it and press Enter." : null);
    const el = h("div.qf-pad", { role: "group", "aria-label": "Your count" }, Array.from({ length: 21 }, (_, i) => h("button.btn.num", { type: "button", onclick: () => done(i) }, i)));
    const paint = () => [...el.children].forEach((b, i) => b.classList.toggle("typed", typed !== "" && i === +typed));
    return {
      el, foot,
      mark: () => el.remove(),
      key(e) {
        if (/^\d$/.test(e.key)) typed = +(typed + e.key) <= 20 ? String(+(typed + e.key)) : e.key;
        else if (e.key === "Backspace") typed = typed.slice(0, -1);
        else if (e.key === "Enter" && typed !== "") return done(+typed), true;
        else return false;
        paint();
        return true;
      },
    };
  },

  slider(q, done) {
    let v = null;
    const big = h("output.qf-guess.num", "?");
    const range = h("input", { type: "range", min: "0", max: "100", step: "1", "aria-label": "Your equity in percent" });
    range.value = "50";
    const lock = h("button.btn.main", { type: "button", disabled: true, onclick: () => v !== null && done(v) }, "Check", keyHint("Enter"));
    const set = (x) => {
      v = clamp(Math.round(x), 0, 100);
      range.value = String(v);
      big.textContent = v + "%";
      lock.disabled = false;
    };
    range.addEventListener("input", () => set(+range.value));
    // A tap in the middle leaves the value at 50 and sends no input event, but it is still a guess.
    range.addEventListener("pointerup", () => set(+range.value));
    const step = (d) => h("button.btn", { type: "button", "aria-label": d > 0 ? "One more" : "One less", onclick: () => set((v ?? 50) + d) }, d > 0 ? "+1" : "\u22121");
    const row = h("div.qf-slide", step(-1), range, step(1));
    const el = h("div.qf-slider", h("div.qf-big-row", big, h("small.soft", `Within ${q.within} points counts`)), row);
    return {
      el, foot: lock,
      mark(given) {
        const at = (x, cls, t) => h("span", { class: cls, style: { left: clamp(x, 0, 100) + "%" } }, h("small", t));
        fill(el, h("div.qf-line", { role: "img", "aria-label": `You said ${given}%, exact ${q.answer.toFixed(1)}%` },
          h("i", { style: { left: clamp(q.answer - q.within, 0, 100) + "%", right: 100 - clamp(q.answer + q.within, 0, 100) + "%" } }), at(q.answer, "exact", `exact ${q.answer.toFixed(1)}%`), at(given, "mine", `you ${given}%`)));
      },
      key(e) {
        const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[e.key];
        if (d) return set((v ?? 50) + d * (e.shiftKey ? 10 : 1)), true;
        if (e.key === "Enter" && v !== null && !e.target.closest?.(".qf-slide button")) return done(v), true;
        return false;
      },
    };
  },

  paint(q, done) {
    const on = new Set();
    const tone = (c, share) => `linear-gradient(color-mix(in oklab, ${c} ${share}%, var(--panel)), color-mix(in oklab, ${c} ${share}%, var(--panel)))`;
    // Striped as well as red, so it can be told from a miss without colour.
    const LOOSE = "repeating-linear-gradient(-45deg, color-mix(in oklab, var(--bad) 62%, var(--panel)) 0 4px, color-mix(in oklab, var(--bad) 34%, var(--panel)) 4px 8px)";
    let cells = (k) => (on.has(k) ? { fill: tone("var(--brand)", 50), weight: 1, title: "in your range" } : { weight: 0 });
    const grid = rangeGrid({ cells: (k) => cells(k), label: "Paint your range" });
    grid.classList.add("qf-paint");
    const n = h("span.num.soft");
    const count = () => (n.textContent = `${pct(sum([...on].map((k) => (className(k).length === 2 ? 6 : className(k)[2] === "s" ? 4 : 12))) / 1326)} of hands`);
    count();
    // The first hand touched decides whether this stroke paints or rubs out.
    let stroke = null;
    let live = true;
    const at = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".qf-paint button")?.dataset.k;
    const put = (k) => {
      on[stroke ? "add" : "delete"](k);
      grid.paint();
      count();
    };
    grid.addEventListener("pointerdown", (e) => {
      const k = at(e);
      if (!live || k === undefined || e.button) return;
      e.preventDefault();
      grid.setPointerCapture(e.pointerId);
      stroke = !on.has(+k);
      put(+k);
    });
    grid.addEventListener("pointermove", (e) => {
      const k = live && stroke !== null && at(e);
      if (k) put(+k);
    });
    const stop = () => (stroke = null);
    grid.addEventListener("pointerup", stop);
    grid.addEventListener("pointercancel", stop);
    grid.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!live || e.detail || !b) return; // the pointer has already painted
      stroke = !on.has(+b.dataset.k);
      put(+b.dataset.k);
      stop();
    });
    const clear = h("button.btn.small", { type: "button", onclick: () => (on.clear(), grid.paint(), count()) }, "Clear");
    const el = h("div.qf-chart", grid);
    const key2 = h("div.qf-key");
    return {
      el, key2, foot: h("div.qf-under", n, clear, h("button.btn.main", { type: "button", onclick: () => done(new Set(on)) }, "Check")),
      mark(_, s) {
        live = false;
        const [miss, extra] = [new Set(s.miss), new Set(s.extra)];
        cells = (k) => {
          if (q.skip?.has(k)) return { fill: tone("var(--ink)", 26), weight: 1, title: "too close or uncertain, not counted" };
          const f = `solver plays it ${pct(q.freq[k])}`;
          if (miss.has(k)) return { fill: tone("var(--warn)", 52), weight: 1, title: `missed, ${f}` };
          if (extra.has(k)) return { fill: LOOSE, weight: 1, title: `should not be here, ${f}` };
          return { fill: tone("var(--brand)", 50), weight: q.freq[k] < 0.02 ? 0 : q.freq[k], title: f };
        };
        grid.paint();
        const names = (l) => l.slice(0, 5).map(className).join(", ") + (l.length > 5 ? ` and ${l.length - 5} more` : "");
        fill(key2,
          h("span", h("i", { style: { background: "var(--brand)" } }), "Solver plays"),
          q.skip?.size > 0 && h("span", h("i", { style: { background: "color-mix(in oklab, var(--ink) 26%, var(--panel))" } }), "Not counted"),
          h("span", h("i", { style: { background: "var(--warn)" } }), s.miss.length ? `Missed: ${names(s.miss)}` : "Missed: none"),
          h("span", h("i.loose"), s.extra.length ? `Too loose: ${names(s.extra)}` : "Too loose: none"));
      },
    };
  },
};
