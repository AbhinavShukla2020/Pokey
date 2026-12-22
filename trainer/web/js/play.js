// Play: a cash table against bots that never ends. The rules are in dealer.js, what the bots are
// told and how decisions are graded in playbot.js. This file is the table on the screen.
import { h, fill, bb, signed, toast, uid, clamp } from "./util.js";
import { read } from "./cards.js";
import { SEATS, STREETS, GRADES, actLabel } from "./model.js";
import { preflop, start } from "./engine.js";
import { libraryIndex, openFlop, NodeView } from "./tree.js";
import { mixBars } from "./grid.js";
import { pokerTable } from "./table.js";
import { icon } from "./app.js";
import * as store from "./store.js";
import { act, alive, deal, finalStacks, fromToken, inBB, legal, publicLog } from "./dealer.js";
import * as bot from "./playbot.js";

const BUYIN = 10000;
const HANDS_KEPT = 40;
const ICON = { list: "M4 6h16M4 12h16M4 18h10", gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5", back: "M15 5l-7 7 7 7", fwd: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18" };

/** The table in play. It outlives the screen, so leaving and coming back carries on. */
let T = null;
/** Finished hands of this visit, newest first: {no, g, notes, net}. */
let recent = [];
let judge = null; // solves the player's turns and rivers in the background
let queue = Promise.resolve();
let waiting = 0;
let onScreen = false;

const signedBB = (x) => signed(x, Math.abs(x) >= 100 ? 0 : 1);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- the table's memory ---------- */

const freshStats = () => ({ hands: 0, won: 0, sq: 0, evLost: 0, graded: 0, mistakes: 0, ungraded: 0 });
function newTable(cfg) {
  return {
    cfg, no: 0, button: Math.floor(Math.random() * cfg.n), stats: freshStats(), sid: null, g: null,
    players: Array.from({ length: cfg.n }, (_, i) => ({ kind: i ? bot.seatKind(cfg.kind) : "you", stack: BUYIN })),
  };
}
function save() {
  if (!T) return;
  // The hand in progress is kept as well. Solver answers are not: they are rebuilt when needed.
  const g = T.g && { id: T.g.id, seed: T.g.seed, h: T.g.h, hero: T.g.hero, kinds: T.g.kinds, known: T.g.known, over: T.g.over };
  store.put("meta", "play", { v: 1, cfg: T.cfg, no: T.no, button: T.button, stats: T.stats, sid: T.sid, players: T.players, g: g ? JSON.stringify(g) : null });
}
function load() {
  const d = store.get("meta", "play");
  if (!d || d.v !== 1 || !d.players) return null;
  try {
    const g = d.g && JSON.parse(d.g);
    return { cfg: d.cfg, no: d.no, button: d.button, stats: { ...freshStats(), ...d.stats }, sid: d.sid, players: d.players, g: g && { ...g, notes: [], spots: [] } };
  } catch {
    return null;
  }
}

/** The stored session that answers go into, at most 100 answers each. */
function session() {
  let d = T.sid && store.get("sessions", T.sid);
  if (!d || d.hands.length >= 100) {
    T.sid = "play-" + uid();
    d = { start: Date.now(), drill: "play", mode: "play", hands: [], play: { n: T.cfg.n, kind: T.cfg.kind, hands: 0, won: 0, evLost: 0, ungraded: 0 } };
  }
  return { ...d, hands: [...d.hands], play: { ...d.play } };
}
function record(change) {
  const d = session();
  change(d);
  store.put("sessions", T.sid, d);
}
/** A decision has its answer, or never will: count it once. */
function settled(x, g) {
  if (x.counted || x.state === "wait") return;
  x.counted = true;
  const s = T.stats;
  if (x.state === "graded") {
    s.graded++;
    s.evLost += x.loss || 0;
    if (GRADES[x.grade].score < 50) s.mistakes++;
    record((d) => {
      d.hands.push(bot.toAttempt(x, g.id));
      d.play.evLost = Math.round((d.play.evLost + (x.loss || 0)) * 100) / 100;
    });
  } else {
    s.ungraded++;
    record((d) => d.play.ungraded++);
  }
}

/* ---------- the screen ---------- */

/** The page may not list this screen's styles yet. */
function styles() {
  if (document.querySelector('link[href$="css/play.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/play.css", import.meta.url).href, onload: done, onerror: done })));
}

export async function show(el, opts = {}) {
  onScreen = true;
  await styles();
  T = T || load();
  if (opts.n || opts.kind) {
    const cfg = { fast: false, auto: true, ...T?.cfg, n: opts.n === 2 ? 2 : 6, kind: bot.KINDS[opts.kind] ? opts.kind : "mix" };
    T = newTable(cfg);
    recent = [];
  }
  const root = h("div.playroom");
  fill(el, root);
  let close = T ? room(root) : lobby(root);
  function lobby(at) {
    const cfg = { n: 6, kind: "mix", fast: false, auto: true, ...T?.cfg };
    fill(at, lobbyView(cfg, () => {
      T = newTable({ ...cfg });
      recent = [];
      save();
      close = room(at);
    }));
    return () => {};
  }
  function room(at) {
    return openRoom(at, () => {
      close();
      T = null;
      store.remove("meta", "play");
      close = lobby(at);
    });
  }
  return () => {
    onScreen = false;
    close();
    if (T) save();
    if (!waiting) judge?.end(), (judge = null);
  };
}

function seg(list, now, pick, label) {
  const el = h("div.seg", { role: "group", "aria-label": label });
  const paint = (v) => [...el.children].forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === String(v)));
  list.forEach(([v, t]) => el.append(h("button", { type: "button", "data-v": v, onclick: () => (pick(v), paint(v)) }, t)));
  paint(now);
  return el;
}
const toggle = (label, on, set) => h("label.playswitch", h("input", { type: "checkbox", checked: on, onchange: (e) => set(e.target.checked) }), h("span", label));

function lobbyView(cfg, sit) {
  const kinds = h("div.playkinds", { role: "radiogroup", "aria-label": "Opponents" });
  const paint = () => [...kinds.children].forEach((b) => b.setAttribute("aria-checked", b.dataset.k === cfg.kind));
  Object.entries(bot.KINDS).forEach(([k, v]) => kinds.append(h("button", { type: "button", role: "radio", "data-k": k, onclick: () => ((cfg.kind = k), paint()) }, h("b", v.name), h("span", v.text))));
  paint();
  return h("div.playlobby",
    h("div.head", h("h1", "Play")),
    h("p.soft", "Sit at a cash table against bots for play money and play as long as you like. Your decisions are checked against the solver where an exact answer exists."),
    h("h3", "Table"), seg([[6, "6-max"], [2, "Heads-up"]], cfg.n, (v) => (cfg.n = v), "Table size"),
    h("h3", "Opponents"), kinds,
    h("div.playopts", toggle("Fast fold: skip to the next hand when you fold", cfg.fast, (v) => (cfg.fast = v)), toggle("Deal the next hand automatically", cfg.auto, (v) => (cfg.auto = v))),
    h("button.btn.main.playsit", { type: "button", onclick: sit }, "Take a seat"),
    h("p.soft", h("small", "100 bb stacks, topped up after every hand. Rake is 5% up to 4 bb.")));
}

function openRoom(root, leave) {
  let on = true; // false once the screen has gone
  let desk = null; // the bots' engine
  let budget = 650; // thinking time per solve, in ms; grows on slow devices
  let timer = 0;
  let shown = 0; // board cards already on the table
  let bet = 0;
  let prefold = false;
  let sheet = null;
  let busy = 0;

  const bar = h("div.playbar");
  const stage = h("div.playstage");
  const say = h("div.playsay", { "aria-live": "polite" });
  const dock = h("div.playdock");
  const side = h("aside.playside");
  fill(root, h("div.playmain", bar, stage, say, dock), side);

  /* ----- workers ----- */
  function deskCall(req) {
    desk ??= start({ preflop: true });
    return Promise.race([desk.call(req), desk.ready.then(() => new Promise(() => {}))]);
  }
  /** Slower devices get more time per solve, up to a few seconds. */
  function timing(street, iters) {
    if (!iters) return;
    const enough = street === 1 ? 500 : 24;
    budget = clamp(iters < enough ? budget * 1.4 : budget * 0.95, 550, 2600);
  }

  /* ----- one hand ----- */
  function dealNext() {
    clearTimeout(timer);
    const n = T.cfg.n;
    T.no++;
    T.button = (T.button + 1) % n;
    T.players.forEach((p, i) => {
      // Bots who win big leave now and then; anyone below 100 bb is topped up.
      if (i && (p.stack > 25000 || (T.cfg.kind === "mix" && T.no > 1 && Math.random() < 0.03))) Object.assign(p, { kind: bot.seatKind(T.cfg.kind), stack: BUYIN });
      p.stack = Math.max(p.stack, BUYIN);
    });
    const at = (s) => (T.button + 1 + s) % n; // player in seat s
    const seats = Array.from({ length: n }, (_, s) => at(s));
    T.g = {
      id: uid(), seed: Math.floor(Math.random() * 1e9), h: deal(seats.map((i) => T.players[i].stack)), hero: seats.indexOf(0),
      kinds: seats.map((i) => T.players[i].kind), who: seats, notes: [], spots: [], over: false,
    };
    shown = 0;
    prefold = false;
    save();
    go();
  }

  /** Play on until the player has to act or the hand is over. Safe to call again at any time. */
  async function go() {
    const me = ++busy;
    const g = T.g;
    const live = () => on && me === busy && T?.g === g;
    draw();
    try {
      while (live()) {
        const { h: hand } = g;
        if (hand.done) return finish(g);
        await prepare(g);
        if (!live()) return;
        if (hand.toAct === g.hero) {
          if (prefold) {
            prefold = false;
            mine = true;
            return choose(legal(hand).canFold ? "f" : "x");
          }
          save();
          controls();
          if (hand.street > 0) deskCall({ ...bot.publicView(g), do: "think", ms: budget }).then((r) => timing(hand.street, r.iters)).catch(() => {});
          return;
        }
        waitingFor(hand);
        const seat = hand.toAct;
        const t0 = performance.now();
        const did = await botMove(g, seat);
        if (!live()) return;
        if (!g.skip) await pause(Math.max(0, (hand.street ? 620 : 420) - (performance.now() - t0)));
        if (!live()) return;
        const street = hand.street;
        act(hand, did);
        after(g);
        draw();
        if (!g.skip && hand.street !== street && !hand.done) await pause(380);
      }
    } catch (e) {
      if (!live()) return;
      console.error(e);
      fill(dock, h("div.playover", h("p", "The table stopped: " + (e.message || e)), h("button.btn.main", { type: "button", onclick: () => ((desk?.end(), (desk = null)), go()) }, "Try again")));
    }
  }

  async function botMove(g, seat) {
    const kind = g.kinds[seat];
    const hand = g.h;
    if (g.lib && hand.street === 1 && kind === "balanced" && !g.skip) {
      const w = await bot.walkFlop(hand, g.lib.m, g.lib.tree).catch(() => null);
      const t = w && bot.flopAction(w, g.lib.m, hand.holes[seat]);
      if (t) return fromToken(hand, t);
    }
    // Once the player is out nothing is graded any more, so quick play will do.
    const quick = g.skip || (hand.folded[g.hero] && hand.street === 0);
    if (hand.street > 0 && kind !== "balanced" && !hand.folded[g.hero] && !g.skip) await deskCall({ ...bot.publicView(g), do: "think", ms: budget });
    const r = await deskCall(bot.askSeat(g, seat, quick && kind === "balanced" && hand.street > 0 ? "quick" : kind, budget));
    if (r.from === "solver" || r.from === "sampled") timing(hand.street, r.iters);
    return fromToken(hand, r.act);
  }

  /** Look things up as a street begins: a stored flop, or the ranges for a background solve. */
  async function prepare(g) {
    const hand = g.h;
    if (hand.street >= 1 && g.lib === undefined) {
      g.lib = null;
      if (hand.street === 1 && !hand.folded[g.hero]) {
        const m = bot.matchFlop(hand, await libraryIndex().catch(() => []));
        const tree = m && (await openFlop(m.entry.id).catch(() => null));
        if (tree) g.lib = { m, tree };
      }
    }
    if (hand.street >= 2 && g.lib && g.known === undefined) {
      const w = await bot.walkFlop(hand, g.lib.m, g.lib.tree).catch(() => null);
      g.known = bot.libraryRanges(w, g.lib.m) || null;
    }
    if (bot.canSolve(g) && g.spots.at(-1)?.street !== hand.street) {
      const r = await deskCall({ ...bot.publicView(g), do: "ranges" });
      if (g.h.street === hand.street) g.spots.push(bot.startSpot(g, r.ranges));
    }
  }

  /** The player acts. */
  function choose(word) {
    const g = T.g;
    const hand = g.h;
    if (!mine || hand.done || hand.toAct !== g.hero) return;
    mine = false;
    keys = null;
    const l = legal(hand);
    // The words the engine uses: b for a first bet, r for a raise.
    const t = typeof word === "number" ? (hand.cur > 0 ? "r" : "b") + inBB(word) : word;
    const x = bot.note(g, t);
    act(hand, typeof word === "number" ? { to: clamp(word, l.minTo, l.maxTo) } : word);
    g.notes.push(x);
    judgeNow(g, x);
    if (word === "f" && T.cfg.fast) g.skip = true;
    after(g);
    save();
    go();
  }

  /* ----- grading ----- */
  function judgeNow(g, x) {
    const done = () => (settled(x, g), refresh());
    const n = x.d.seats.filter((s) => !s.folded).length;
    if (x.street === 0) bot.gradePreflop(g, x, preflop).catch(() => Object.assign(x, { state: "none", why: "The charts could not be read." })).then(done);
    else if (n > 2) bot.markRest([x], () => true), done();
    else if (x.street === 1 && !g.lib) bot.markRest([x], () => false), done();
    else if (x.street > 1 && !g.spots.some((s) => s.street === x.street && x.at >= s.from)) bot.markRest([x], () => false), done();
  }
  /** After every action: start grading the streets that are complete. */
  function after(g) {
    const hand = g.h;
    const past = (st) => hand.done || hand.street > st;
    if (g.lib && past(1) && !g.flopDone) {
      g.flopDone = true;
      const mine = g.notes.filter((x) => x.street === 1 && x.state === "wait");
      if (mine.length) {
        bot.walkFlop(hand, g.lib.m, g.lib.tree).catch(() => null).then(async (w) => {
          // A size far from the stored ones ends the walk; what came before it can still be graded.
          for (const x of mine) bot.gradeFlop(g, x, w || (await bot.walkFlop(hand, g.lib.m, g.lib.tree, x.at + 1).catch(() => null)), g.lib.m, NodeView);
          mine.forEach((x) => settled(x, g));
          refresh();
        });
      }
    }
    for (const s of g.spots) {
      if (s.sent || !past(s.street)) continue;
      s.sent = true;
      const mine = g.notes.filter((x) => x.street === s.street && x.at >= s.from && x.state === "wait");
      if (!mine.length) continue;
      waiting++;
      queue = queue.then(async () => {
        judge ??= start({});
        await bot.gradeSpot(g, s, g.notes, (req) => Promise.race([judge.call({ ...req, ms: s.street === 2 ? 15000 : 4000, maxMb: 450 }), pause(60000).then(() => Promise.reject(new Error("too slow")))]), NodeView);
      }).catch(() => {}).then(() => {
        waiting--;
        mine.forEach((x) => (x.state === "wait" && Object.assign(x, { state: "none", why: "The solver could not finish this spot." }), T && settled(x, g)));
        if (T) save();
        if (!onScreen && !waiting) judge?.end(), (judge = null);
        refresh();
      });
    }
  }

  function finish(g) {
    const hand = g.h;
    if (!g.over) {
      g.over = true;
      const end = finalStacks(hand);
      const n = T.cfg.n;
      hand.start.forEach((_, s) => (T.players[(T.button + 1 + s) % n].stack = end[s]));
      const net = inBB(hand.result.net[g.hero]);
      const s = T.stats;
      s.hands++;
      s.won += net;
      s.sq += net * net;
      record((d) => {
        d.play.hands++;
        d.play.won = Math.round((d.play.won + net) * 100) / 100;
      });
      recent.unshift({ no: T.no, g, net });
      recent.length = Math.min(recent.length, HANDS_KEPT);
      save();
    }
    if (g.skip) return dealNext();
    draw();
    over(g);
    if (T.cfg.auto && !sheet) {
      const wait = hand.folded[g.hero] ? 1100 : hand.result.showdown ? 4200 : 2200;
      const i = h("i");
      dock.querySelector(".nexthand")?.append(i);
      requestAnimationFrame(() => (i.style.transition = `width ${wait}ms linear`, i.style.width = "100%"));
      timer = setTimeout(() => on && T?.g === g && dealNext(), wait);
    }
  }
  const hold = () => {
    clearTimeout(timer);
    dock.querySelector(".nexthand i")?.remove();
  };

  /* ----- drawing ----- */
  function draw() {
    const g = T.g;
    if (!g || g.skip) return;
    const hand = g.h;
    const d = bot.snapshot(hand, g.hero);
    const res = hand.done ? hand.result : null;
    if (res) {
      // Show the chips where they ended up, not in front of the players.
      d.seats.forEach((s, i) => ((s.bet = 0), (s.stack = inBB(finalStacks(hand)[i]))));
      d.pot = inBB(hand.total.reduce((a, b) => a + b, 0) - (res.back?.amount || 0));
    }
    const reveal = res?.showdown ? Object.fromEntries(alive(hand).filter((p) => p !== g.hero).map((p) => [p, hand.holes[p]])) : {};
    const el = pokerTable(d, { reveal });
    el.querySelectorAll(".deal").forEach((c, i) => i >= shown && (c.classList.add("fresh"), c.style.setProperty("--i", i - shown)));
    shown = hand.board.length;
    roomForChips(el);
    const seats = [...el.querySelectorAll(".seat")];
    seats.forEach((s, i) => {
      if (res) {
        const won = res.net[i] > 0;
        s.classList.toggle("won", won);
        if (won) s.append(h("span.did.win", signedBB(inBB(res.net[i]))));
        return;
      }
      if (i === hand.toAct) s.classList.add("turn");
      const last = [...hand.log].reverse().find((e) => e.p === i && e.street === hand.street);
      if (last && !(i === hand.toAct)) s.append(h("span.did", last.t === "f" ? "Fold" : last.t === "x" ? "Check" : last.allin ? "All-in" : last.t === "c" ? "Call" : last.t === "b" ? "Bet" : "Raise"));
    });
    fill(stage, el);
    drawBar();
  }

  /** The player's own chips would sit under the big cards: move them beside those. */
  function roomForChips(el) {
    for (const b of el.querySelectorAll(".bet")) if (parseFloat(b.style.top) > 72) (b.style.left = "70%"), (b.style.top = "93%");
  }

  function drawBar() {
    const s = T.stats;
    fill(bar,
      h("div.playsum", h("b", { class: s.won > 0 ? "ok" : s.won < 0 ? "bad" : "" }, `${signedBB(s.won)} bb`), h("span", plural(s.hands, "hand")), lastNote()),
      h("button.btn.quiet.small.handsbtn", { type: "button", "aria-label": "Session and hands", onclick: () => panel(sidePanel()) }, icon(ICON.list)),
      h("button.btn.quiet.small", { type: "button", "aria-label": "Table options", onclick: () => panel(optionsView()) }, icon(ICON.gear)));
  }
  /** The worst mistake of the last finished hand, since answers often arrive a hand later. */
  function lastNote() {
    const r = recent.find((x) => x.g !== T.g || T.g.over);
    if (!r) return null;
    const bad = r.g.notes.filter((x) => x.state === "graded" && GRADES[x.grade].score < 100).sort((a, b) => GRADES[a.grade].score - GRADES[b.grade].score)[0];
    if (!bad) return null;
    return h("button.playlast", { type: "button", class: GRADES[bad.grade].score < 50 ? "bad" : "warn", onclick: () => openHand(r, bad.at) }, `Last hand: ${GRADES[bad.grade].label.toLowerCase()}`);
  }

  function waitingFor(hand) {
    if (T.g.skip) return;
    const g = T.g;
    const nm = SEATS[hand.n][hand.toAct];
    fill(say);
    if (hand.folded[g.hero]) {
      fill(dock, h("div.playwait", h("p.soft", `You folded. ${nm} to act.`)), h("button.btn.main.big", { type: "button", onclick: skip }, "Next hand"));
      return;
    }
    if (dock.querySelector(".prefold")) return void (dock.querySelector(".thinker").textContent = `${nm} is thinking`);
    const ready = hand.acted[g.hero] === null || hand.bet[g.hero] < hand.cur;
    fill(dock, h("div.playwait", h("p.soft.thinker", `${nm} is thinking`)),
      h("button.btn.big.prefold", { type: "button", "aria-pressed": prefold, disabled: !ready, onclick: (e) => ((prefold = !prefold), e.currentTarget.setAttribute("aria-pressed", prefold)) }, "Check or fold when it is my turn"));
  }
  function skip() {
    const g = T.g;
    if (!g || g.h.done || !g.h.folded[g.hero]) return;
    g.skip = true;
    go();
  }

  /** Sizes worth one tap: [label, chips]. */
  function quick(hand, l) {
    const p = hand.total.reduce((a, b) => a + b, 0) + l.toCall;
    const of = (f) => hand.cur + p * f;
    const ten = (x) => Math.round(x / 10) * 10;
    let list;
    if (hand.street === 0 && hand.raises === 0) {
      const limps = hand.log.filter((e) => e.t === "c").length * 100;
      list = [2, 2.5, 3, 4].map((x) => [`${bb(x + limps / 100)} bb`, x * 100 + limps]);
    } else if (hand.cur > 0) list = [["2.5x", hand.cur * 2.5], ["3x", hand.cur * 3], ["4x", hand.cur * 4], ["Pot", of(1)]];
    else list = [["33%", of(0.33)], ["50%", of(0.5)], ["75%", of(0.75)], ["Pot", of(1)]];
    return [...list.map(([t, x]) => [t, ten(x)]).filter(([, x]) => x >= l.minTo && x < l.maxTo * 0.95), ["All-in", l.maxTo]];
  }

  let mine = false; // the buttons on screen belong to the decision at hand
  let keys = null; // what the shortcuts do right now
  function controls() {
    const g = T.g;
    const hand = g.h;
    const l = legal(hand);
    mine = true;
    const made = hand.street ? read(hand.holes[g.hero], hand.board).label : "";
    fill(say, made ? h("span", `You have ${made}`) : h("span", l.toCall ? `${bb(inBB(l.toCall))} bb to call` : "Your turn"));
    const sizes = l.canRaise ? quick(hand, l) : [];
    const row = h("div.playsizes", { role: "group", "aria-label": "Bet sizes" });
    const range = h("input", { type: "range", min: 0, max: 1000, step: 1, "aria-label": "Bet size", oninput: () => set(snap(l.minTo * (l.maxTo / l.minTo) ** (range.value / 1000)), true) });
    const box = h("output.playsize");
    const go_ = h("button.act", { type: "button", onclick: () => choose(bet) });
    const snap = (x) => clamp(x >= 2000 ? Math.round(x / 100) * 100 : x >= 300 ? Math.round(x / 50) * 50 : Math.round(x / 10) * 10, l.minTo, l.maxTo);
    const potNow = hand.total.reduce((a, b) => a + b, 0);
    function set(x, fromRange) {
      bet = clamp(x, l.minTo, l.maxTo);
      if (!fromRange) range.value = l.maxTo > l.minTo ? (1000 * Math.log(bet / l.minTo)) / Math.log(l.maxTo / l.minTo) : 1000;
      box.textContent = `${bb(inBB(bet))} bb`;
      range.setAttribute("aria-valuetext", `${bb(inBB(bet))} big blinds`);
      [...row.children].forEach((b) => b.setAttribute("aria-pressed", +b.dataset.x === bet));
      const all = bet >= l.maxTo;
      const share = Math.round(((bet - hand.cur) / (potNow + l.toCall)) * 100);
      go_.style.setProperty("--c", all ? "var(--jam)" : "var(--bet2)");
      fill(go_, all ? "All-in" : hand.cur > 0 ? "Raise" : "Bet", h("small", all || hand.cur > 0 ? `${hand.cur > 0 ? "to " : ""}${bb(inBB(bet))} bb` : `${bb(inBB(bet))} bb, ${share}%`));
    }
    sizes.forEach(([t, x], i) => row.append(h("button.chip-btn", { type: "button", "data-x": x, title: `Key ${i + 1}`, onclick: () => set(x) }, t)));
    const nudge = (k) => set(snap(bet + k * (bet >= 2000 ? 100 : bet >= 300 ? 50 : 10)));
    const passive = l.toCall ? "c" : "x";
    fill(dock,
      l.canRaise && row,
      l.canRaise && h("div.playslide",
        h("button.btn.small", { type: "button", "aria-label": "Smaller", onclick: () => nudge(-1) }, "\u2212"), range,
        h("button.btn.small", { type: "button", "aria-label": "Bigger", onclick: () => nudge(1) }, "+"), box),
      h("div.playacts",
        l.canFold && h("button.act", { type: "button", style: { "--c": "var(--fold)" }, onclick: () => choose("f") }, "Fold"),
        h("button.act", { type: "button", style: { "--c": "var(--call)" }, onclick: () => choose(passive) }, l.toCall ? "Call" : "Check", l.toCall ? h("small", `${bb(inBB(l.toCall))} bb${hand.stack[g.hero] <= l.toCall ? ", all-in" : ""}`) : null),
        l.canRaise && go_),
      h("p.playkeys.soft", "F fold, C check or call, R bet or raise, 1 to 5 sizes, arrows to adjust"));
    if (l.canRaise) {
      const limps = hand.log.filter((e) => e.t === "c").length;
      const first = hand.street === 0 ? (hand.raises ? hand.cur * 3 : (g.hero === 0 && hand.n > 2 ? 300 : 250) + 100 * limps) : hand.cur ? hand.cur * 3 : (potNow * 0.5);
      set(Math.round(first / 10) * 10);
    }
    keys = { f: () => l.canFold && choose("f"), c: () => choose(passive), r: () => l.canRaise && choose(bet), size: (i) => sizes[i] && set(sizes[i][1]), nudge: (k) => l.canRaise && nudge(k) };
  }

  function over(g) {
    keys = null;
    const hand = g.h;
    const net = inBB(hand.result.net[g.hero]);
    const res = hand.result;
    const nm = SEATS[hand.n];
    const best = res.pots.at(-1).winners.concat(res.pots[0].winners).filter((p, i, a) => a.indexOf(p) === i);
    const other = best.filter((p) => p !== g.hero);
    const what = (p) => (res.showdown ? ` with ${read(hand.holes[p], hand.board).text}` : "");
    const mine = hand.folded[g.hero] ? "You folded" : net > 0 ? `You win ${bb(net)} bb${what(g.hero)}` : net < 0 ? `You lose ${bb(-net)} bb` : "You break even";
    fill(say, h("span", mine + (other.length ? `. ${other.map((p) => nm[p] + (best.length > 1 && res.pots.length === 1 ? " splits" : " wins") + what(p)).join(", ")}` : "")));
    fill(dock, h("div.playover", noteList({ g, no: T.no, net })), h("button.btn.main.big.nexthand", { type: "button", onclick: dealNext }, h("span", "Next hand")));
  }

  /* ----- reviews ----- */
  const gradeTag = (x) => x.state === "wait" ? h("span.tag", "Solving") : x.state === "none" ? h("span.tag", "Not graded")
    : h("span.tag", { class: GRADES[x.grade].score >= 100 ? "ok" : x.grade === "inaccuracy" ? "warn" : "bad" }, GRADES[x.grade].label, x.loss > 0.005 ? ` \u2212${x.loss.toFixed(2)} bb` : "");
  const wordOf = (x) => {
    const t = x.did;
    const to = t.length > 1 ? parseFloat(t.slice(1)) : undefined;
    return actLabel({ t: t[0], to, allin: to !== undefined && to >= x.d.seats[x.d.hero.seat].stack + x.d.seats[x.d.hero.seat].bet - 0.01 });
  };
  function noteList(r) {
    const l = r.g.notes;
    if (!l.length) return h("p.soft", "You had no decision to make.");
    return h("div.playnotes", l.map((x) => h("button", { type: "button", onclick: () => openHand(r, x.at) }, h("span", STREETS[x.street]), h("b", wordOf(x)), gradeTag(x))));
  }

  function sidePanel() {
    const s = T.stats;
    const k = bot.luck(s);
    const cell = (v, t, cls = "") => h("div", h("b", { class: cls }, v), h("span", t));
    return h("div.playlog",
      h("h2", "This session"),
      h("div.playstats",
        cell(String(s.hands), "hands"), cell(`${signedBB(s.won)}`, "bb won", s.won > 0 ? "ok" : s.won < 0 ? "bad" : ""),
        cell(s.hands >= 30 ? signed(k.rate, 0) : "\u2013", "bb per 100 hands"), cell(s.evLost.toFixed(1), "bb given up in graded spots")),
      k && h("p.soft", h("small", s.hands < 30 ? "Far too few hands for the win rate to mean anything." : `Luck alone can move a sample this size by about ${Math.round(k.swing)} bb per 100 either way.`, " Decisions tell you more than results.")),
      h("p.soft", h("small", `${plural(s.graded, "decision")} graded, ${plural(s.mistakes, "mistake")}. ${s.ungraded} not graded, for lack of an exact answer. Only answers that come with an EV add to the bb given up.`)),
      h("h3", "Hands"),
      recent.length ? h("div.playhands", recent.map((r) => {
        const own = r.g.h.holes[r.g.hero];
        const worst = r.g.notes.filter((x) => x.state === "graded").sort((a, b) => GRADES[a.grade].score - GRADES[b.grade].score)[0];
        return h("button", { type: "button", onclick: () => openHand(r) }, h("span.mini", own.map((c) => small(c))), h("span", SEATS[r.g.h.n][r.g.hero]),
          worst && GRADES[worst.grade].score < 100 ? h("span.tag", { class: worst.grade === "inaccuracy" ? "warn" : "bad" }, GRADES[worst.grade].label) : h("span"),
          h("b", { class: r.net > 0 ? "ok" : r.net < 0 ? "bad" : "" }, signedBB(r.net)));
      })) : h("p.soft", "Finished hands are listed here. Open one to replay it."));
  }

  function optionsView() {
    return h("div.playlog",
      h("h2", "Table options"),
      h("p.soft", `${T.cfg.n === 2 ? "Heads-up" : "6-max"}, ${bot.KINDS[T.cfg.kind].name.toLowerCase()}. 100 bb stacks, topped up after every hand.`),
      h("div.playopts", toggle("Fast fold: skip to the next hand when you fold", T.cfg.fast, (v) => ((T.cfg.fast = v), save())), toggle("Deal the next hand automatically", T.cfg.auto, (v) => ((T.cfg.auto = v), save()))),
      h("p.soft", h("small", "You can close the app at any point. The hand waits for you.")),
      h("button.btn", { type: "button", onclick: () => (closePanel(), leave()) }, "Leave this table and choose another"));
  }

  function panel(content, big) {
    hold();
    closePanel(true);
    const from = document.activeElement;
    const x = h("button.btn.quiet.small.playclose", { type: "button", "aria-label": "Close", onclick: () => closePanel() }, icon(ICON.close));
    sheet = h("div.playsheet", { class: big ? "big" : "", onclick: (e) => e.target === sheet && closePanel() }, h("div.playpaper", { role: "dialog", "aria-modal": "true", tabindex: -1 }, x, content));
    sheet.back = from;
    root.append(sheet);
    sheet.firstChild.focus({ preventScroll: true });
  }
  function closePanel(keep) {
    if (!sheet) return;
    const back = sheet.back;
    sheet.remove();
    sheet = null;
    if (!keep) back?.isConnected && back.focus?.({ preventScroll: true });
  }
  let redraw = null; // repaint the open replay when an answer arrives

  /** Step through a hand. `at` is an index into its actions. */
  function openHand(r, at) {
    const { h: hand, hero, notes } = r.g;
    const body = h("div.playreplay");
    let k = at ?? 0;
    const last = hand.log.length;
    const paint = () => {
      const deck = [...hand.holes.flat(), ...hand.deck];
      const s = deal(hand.start, { deck, rake: hand.rake });
      hand.log.slice(0, k).forEach((e) => act(s, e.to !== undefined && (e.t === "b" || e.t === "r") ? { to: e.to } : e.t));
      const d = bot.snapshot(s, hero);
      if (s.done) d.seats.forEach((q) => (q.bet = 0));
      const show_ = s.done && s.result.showdown ? Object.fromEntries(alive(s).filter((p) => p !== hero).map((p) => [p, s.holes[p]])) : {};
      const x = notes.find((q) => q.at === k);
      const lines = bot.historyLines(hand, k);
      const table = pokerTable(d, { reveal: show_ });
      roomForChips(table);
      const done = k === last;
      fill(body,
        h("div.head", h("h2", `Hand ${r.no}`), h("b", { class: r.net > 0 ? "ok" : r.net < 0 ? "bad" : "" }, `${signedBB(r.net)} bb`)),
        table,
        h("p.playline", done ? (s.result.showdown ? "Showdown" : "Hand over") : x ? `You: ${wordOf(x)}` : lines.at(-1) || "Cards are dealt"),
        h("div.playstep",
          h("button.btn", { type: "button", "aria-label": "Back", disabled: k === 0, onclick: () => (k--, paint()) }, icon(ICON.back)),
          h("input", { type: "range", min: 0, max: last, value: String(k), "aria-label": "Position in the hand", oninput: (e) => ((k = +e.target.value), paint(), body.querySelector("input").focus()) }),
          h("button.btn", { type: "button", "aria-label": "Forward", disabled: k === last, onclick: () => (k++, paint()) }, icon(ICON.fwd))),
        x ? answer(x) : notes.length ? h("div.playnotes", notes.map((q) => h("button", { type: "button", onclick: () => ((k = q.at), paint()) }, h("span", STREETS[q.street]), h("b", wordOf(q)), gradeTag(q)))) : null,
        !x && h("button.btn", { type: "button", onclick: () => ask({ kind: "topic", title: `Hand ${r.no}`, facts: handFacts(r), opener: "What was the key moment in this hand?" }) }, "Ask the tutor about this hand"));
    };
    paint();
    panel(body, true);
    redraw = () => sheet?.contains(body) && !body.contains(document.activeElement?.closest?.("input")) && paint();
  }
  function answer(x) {
    if (x.state === "wait") return h("div.panel", h("p", "The solver is still working on this one."));
    if (x.state === "none") {
      return h("div.panel.stackv", h("div.wrap", gradeTag(x)), h("p", x.why),
        h("button.btn", { type: "button", onclick: async () => (toast("Looking at the ranges"), ask({ kind: "topic", title: x.d.title, facts: await spotFacts(x, r.g.h), opener: "How should I think about this decision?" })) }, "Ask the tutor"));
    }
    const d = x.d;
    const note = d.street === 0 ? (d.ev ? "How often the solver takes each action with this hand, and what each is worth." : "How often the solver takes each action with this hand.") : d.view.source === "library" ? "From the stored flop solution."
      : `Solved for this hand, within ${(d.view.exploit * 100).toFixed(1)}% of the pot. It assumes both sides reached this street with solver-like ranges.`;
    return h("div.panel.stackv", h("div.wrap", gradeTag(x), h("span.soft", d.title)),
      mixBars(d.acts, d.freq, { ev: d.ev, pot: d.street ? d.pot : undefined, chosen: x.i }),
      x.why && h("p.soft", h("small", x.why)), h("p.soft", h("small", note)),
      h("button.btn.main", { type: "button", onclick: () => ask({ kind: "decision", decision: d, chosen: x.i }) }, "Ask the tutor"));
  }
  const spotFacts = async (x, hand) => [
    `Spot: ${x.d.title}. All amounts in big blinds.`, `The player holds ${cardsText(x.d.hero.cards)} in ${x.d.seats[x.d.hero.seat].name}.`,
    `Action so far: ${x.d.history.join("; ")}.`, `Pot ${bb(x.d.pot)}, ${bb(x.d.toCall)} to call.`, `The player chose: ${wordOf(x)}.`,
    `No solver answer exists for this decision (${x.why}) so any advice here is judgement, not a solution.`,
    ...(await import("./tutor-why.js").then((m) => m.openFacts(x.d, { stacks: hand.start.map(inBB), log: publicLog(hand, x.at) })).catch(() => []))];
  const handFacts = (r) => [
    `A ${r.g.h.n === 2 ? "heads-up" : "6-max"} cash hand against bots, 100 bb stacks. The player was ${SEATS[r.g.h.n][r.g.hero]} with ${cardsText(r.g.h.holes[r.g.hero])}. Result: ${signedBB(r.net)} bb.`,
    `Whole hand: ${bot.historyLines(r.g.h).join("; ")}.`,
    ...r.g.notes.map((x) => `${STREETS[x.street]}: the player chose ${wordOf(x)}. ${x.state === "graded" ? `Grade: ${GRADES[x.grade].label}${x.loss ? `, ${x.loss.toFixed(2)} bb lost` : ""}. Solver: ${x.d.acts.map((a, i) => `${actLabel(a)} ${Math.round(x.d.freq[i] * 100)}%`).join(", ")}.` : "Not graded."}`)];

  async function ask(ctx) {
    try {
      const m = await import("./tutor.js");
      await m.openTutor(ctx);
    } catch (e) {
      console.warn(e);
      toast("The tutor could not be opened.");
    }
  }

  function refresh() {
    if (!on || !T) return;
    drawBar();
    fill(side, sidePanel());
    if (T.g?.over && !T.g.skip) {
      const box = dock.querySelector(".playover");
      if (box) fill(box, noteList({ g: T.g, no: T.no, net: inBB(T.g.h.result.net[T.g.hero]) }));
    }
    redraw?.();
  }

  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (sheet) {
      if (e.key === "Escape") closePanel();
      return;
    }
    if (e.target.closest?.("input:not([type=range]):not([type=checkbox]), textarea, [role=dialog]")) return;
    const k = e.key.toLowerCase();
    const over_ = T.g?.over;
    if (over_ && (k === " " || k === "enter" || k === "n")) return e.preventDefault(), dealNext();
    if (!over_ && T.g?.h.folded[T.g.hero] && (k === " " || k === "n")) return e.preventDefault(), skip();
    if (!keys || T.g?.h.toAct !== T.g?.hero) return;
    if (k === "f" || k === "c" || k === "r") keys[k]();
    else if (k === "x") keys.c();
    else if (k === "b") keys.r();
    else if (/^[1-9]$/.test(k)) keys.size(+k - 1);
    else if (k === "arrowup" || k === "arrowright") keys.nudge(1);
    else if (k === "arrowdown" || k === "arrowleft") keys.nudge(-1);
    else return;
    e.preventDefault();
  }
  addEventListener("keydown", key);

  refresh();
  if (!T.g || T.g.over) dealNext();
  else go();
  return () => {
    on = false;
    clearTimeout(timer);
    removeEventListener("keydown", key);
    desk?.end();
    closePanel(true);
  };
}

const cardsText = (cs) => cs.map((c) => "23456789TJQKA"[c >> 2] + "\u2663\u2666\u2665\u2660"[c & 3]).join(" ");
const small = (c) => h("i", { class: "s-" + "cdhs"[c & 3] }, "23456789TJQKA"[c >> 2]);
