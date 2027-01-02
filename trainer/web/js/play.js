// Play: a cash table against bots that never ends. The rules are in dealer.js, what the bots are
// told and how decisions are graded in playbot.js. This file is the table on the screen.
import { mixSaid, nearWord, openOf, turnedSay } from "./close-opens.js";
import { h, fill, bb, signed, toast, uid, clamp } from "./util.js";
import { face, read } from "./cards.js";
import { HINT_SAY, SEATS, STREETS, GRADES, actLabel, counts, grade, labelOf, toneOf, price as priceOf } from "./model.js";
import { guessed, preflop, sizeDoubt, start } from "./engine.js";
import { LATE, libraryIndex, openFlop, NodeView } from "./tree.js";
import { mixBars } from "./grid.js";
import { fold } from "./study-fold.js";
import { bigNow, bigTables } from "./seats.js";
import { settings } from "./settings.js";
import { unit as usualUnit } from "./setup.js";
import { amountsOf, blinds, wholeDollars, writer } from "./table-money.js";
import { cardRow, chips, pokerTable, settle } from "./table.js";
import { go as open, icon } from "./app.js";
import * as store from "./store.js";
import { act, alive, deal, finalStacks, fromToken, inBB, legal, pot, publicLog, strength } from "./dealer.js";
import * as bot from "./playbot.js";
import * as review from "./play-review.js";
import * as steer from "./play-steer.js";

const BUYIN = 10000;
const HANDS_KEPT = 40;
/** Table sizes on offer: seven only once the charts are trained for it. What is not judged at eight until then is said (play-review.js). */
const tables = () => [[6, "6 seats"], ...(bigNow() ? [[7, "7 seats"]] : []), [8, "8 seats"], [2, "Heads-up"]];
const usual = () => ((n) => (n === 7 && !bigNow() ? 8 : n))(clamp(settings().seats || 6, 6, 8));
/** Which hands are dealt (play-steer.js). */
const DEALS = [["1", "Can be judged"], ["", "Anything"]];
/** How amounts are written at this table: as everywhere in the app, or as the player picked here. The cards and the solver do not change with it. */
const MONEY = [["", "As usual"], ["bb", "In bb"], ["live $1/$2", "$1/$2"], ["live $2/$5", "$2/$5"]];
let money = ""; // of the table on the screen, also while it is being set up
const unit = () => {
  if (!money) return usualUnit();
  const b = blinds(money);
  return writer(b?.bb || 0, null, b && wholeDollars({ ...b, live: true }) && b);
};
/** Words about one decision, with the amounts as its buttons had them (textOf in setup.js). */
const textOf = (d) => { const u = unit(); return u.money && d ? ((l) => (t) => u.text(t, l))(amountsOf(d)) : u.text; };
const RUN_KEPT = 1000;
const ICON = { list: "M4 6h16M4 12h16M4 18h10", gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5", back: "M15 5l-7 7 7 7", fwd: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18" };

/** The table in play. It outlives the screen, so leaving and coming back carries on. */
let T = null;
/** Finished hands of this visit, newest first: {no, g, net}. */
let recent = [];
let last = null; // how the table was set that the player has just left
let judge = null; // solves the player's turns and rivers in the background
let queue = Promise.resolve();
let waiting = 0;
let onScreen = false;

// Amounts are written in the player's own unit, big blinds or money. Rates stay in bb per 100 hands, and so does what the tutor reads.
const signedBB = (x) => signed(x, Math.abs(x) >= 100 ? 0 : 1);
const gain = (x) => (unit().money ? (x > 0 ? "+" : "") + unit().num(x) : signedBB(x));
const gainIn = (x) => (unit().money ? gain(x) : `${signedBB(x)} bb`);
const num = (x) => unit().num(x);
const amount = (x) => unit().chips(x);
/** What a decision gave up, to the cent. */
const cost = (x) => unit().say(x);
/** A size as it stands in the field where it can be typed: 7.5, 12.50 in dollars. */
const typed = (x) => {
  const v = unit().whole ? Math.round(x * unit().size) : Math.round(x * unit().size * 100) / 100;
  return unit().money && !Number.isInteger(v) ? v.toFixed(2) : String(v);
};
/** Chips (hundredths of a bb) in a whole dollar where bets are made in whole dollars, else 0. */
const dollar = () => (unit().money && unit().size >= 1 ? 100 / unit().size : 0);
/** Offered sizes come out even: whole dollars at a live table, tenths of a bb otherwise. */
const even = (x) => (dollar() ? Math.round(Math.round(x / dollar()) * dollar()) : Math.round(x / 10) * 10);
const told = (h) => bot.told(h).map((t) => unit().text(t));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- the table's memory ---------- */

/** How long bots take and results stand, against normal. The solver's own thinking time is never cut. */
const SPEEDS = { relaxed: 1.7, normal: 1, quick: 0.4, fast: 0 };
const tempo = () => SPEEDS[T?.cfg.speed] ?? 1;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** "Fast": no pauses, nothing moves, and a fold leads straight to the next hand. */
const rush = () => T?.cfg.speed === "fast";
const still = { get matches() { return calm.matches || rush(); } };
const folds = () => T.cfg.fast || rush();
/** A finger, not a mouse: sums get a number pad of their own, since the phone's keyboard would cover the buttons. */
const finger = matchMedia("(pointer: coarse)");
/** A new table. On a phone a fold deals the next hand at once. */
const fresh = () => ({ n: usual(), kind: "mix", fast: finger.matches, auto: true, speed: "normal", judged: true });
/** On a phone's narrow table the seats stay where table.js puts them; its styles for phones are made for those places. */
const roomy = (at) => (at?.clientWidth || innerWidth) > 480;
/** The five cards that make a hand. */
function bestFive(cards) {
  const top = strength(cards);
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 7; j++) {
    const five = cards.filter((_, k) => k !== i && k !== j);
    if (strength(five) === top) return five;
  }
  return cards;
}

// `seen` hands have vp and pf counted; tables saved by older versions have hands without them.
const freshStats = () => ({ hands: 0, won: 0, sq: 0, seen: 0, vp: 0, pf: 0, evLost: 0, graded: 0, mistakes: 0, ungraded: 0, rough: 0, by: {}, clean: bot.CLEAN });
function newTable(cfg) {
  return {
    cfg, no: 0, button: Math.floor(Math.random() * cfg.n), stats: freshStats(), run: [], sid: null, g: null,
    players: Array.from({ length: cfg.n }, (_, i) => ({ kind: i ? bot.seatKind(cfg.kind) : "you", stack: BUYIN })),
  };
}
function save() {
  if (!T) return;
  // The hand in progress is kept as well, and so are the hands before it with an answer still to come. Solver answers are not: they are rebuilt when needed.
  const pack = (g) => ({ id: g.id, seed: g.seed, h: g.h, hero: g.hero, kinds: g.kinds, known: g.known, plan: g.plan, dealt: g.dealt, picked: g.picked, retry: g.retry, over: g.over, counted: g.notes.filter((x) => x.counted).map((x) => x.at) });
  const now = T.aside || T.g; // a hand put aside for one played again is the one to come back to
  const g = now && pack(now);
  const late = recent.filter((r) => r.g !== T.g && r.g.table === T && r.g.notes.some((x) => !x.counted)).map((r) => ({ no: r.no, g: pack(r.g) }));
  store.put("meta", "play", { v: 1, cfg: T.cfg, no: T.no, button: T.button, stats: T.stats, run: T.run, sid: T.sid, players: T.players, g: g ? JSON.stringify(g) : null, ...(late.length && { late: JSON.stringify(late) }) });
}
function load() {
  const d = store.get("meta", "play");
  if (!d || d.v !== 1 || !d.players) return null;
  try {
    const g = d.g && JSON.parse(d.g);
    // The answers were not saved, so the decisions made before the page was closed are looked up again.
    // Answers go into a session of their own from here on: the table may come from another device, and two
    // devices writing the same session would each wipe out what the other one added.
    const open = (x) => { const notes = bot.renote(x, x.counted).filter((q) => !x.retry || q.at >= x.retry.at); return { ...x, notes, again: notes.length > 0, spots: [] }; };
    const old = g && open(g);
    recent = [...(old?.over && !old.retry ? [{ no: d.no, g: old }] : []), ...JSON.parse(d.late || "[]").map((x) => ({ no: x.no, g: open(x.g) }))].map((x) => ({ ...x, net: inBB(x.g.h.result.net[x.g.hero]) }));
    return { cfg: d.cfg, no: d.no, button: d.button, stats: bot.cleaned({ ...freshStats(), clean: 0, ...d.stats }, store.all("sessions"), d.cfg), run: Array.isArray(d.run) ? d.run : [], sid: null, players: d.players, g: old };
  } catch {
    return null;
  }
}

/** The stored session that answers go into, at most 100 answers each. */
function session(T) {
  let d = T.sid && store.get("sessions", T.sid);
  if (!d || d.hands.length >= 100) {
    T.sid = "play-" + uid();
    d = { start: Date.now(), drill: "play", mode: "play", hands: [], play: { n: T.cfg.n, kind: T.cfg.kind, ...(T.cfg.only && { only: T.cfg.only }), hands: 0, won: 0, evLost: 0, ungraded: 0, sq: 0 } };
  }
  return { ...d, hands: [...d.hands], play: { ...d.play } };
}
function record(change, table = T) {
  const d = session(table);
  change(d);
  store.put("sessions", table.sid, d);
}
/** A decision has its answer, or never will: count it once. */
function settled(x, g) {
  if (x.counted || x.state === "wait") return;
  if (g.retry) return void (x.counted = true); // a hand played again is practice: the answer has been seen
  const table = g.table || T; // answers may come after the player has left that table, and still belong to its session
  if (!table) return;
  x.counted = true;
  const s = table.stats;
  if (x.state === "graded" && !counts(x.grade)) {
    s.ungraded++;
    if (x.several || x.alone) s.rough = (s.rough || 0) + 1;
    record((d) => (d.hands.push(bot.toAttempt(x, g.id)), d.play.ungraded++), table);
  } else if (x.state === "graded") {
    s.graded++;
    s.by = { ...s.by, [x.grade]: (s.by[x.grade] || 0) + 1 };
    s.evLost += x.loss || 0;
    if (GRADES[x.grade].score < 50) s.mistakes++;
    record((d) => {
      d.hands.push(bot.toAttempt(x, g.id));
      d.play.evLost = Math.round((d.play.evLost + (x.loss || 0)) * 100) / 100;
    }, table);
  } else {
    s.ungraded++;
    record((d) => d.play.ungraded++, table);
  }
  if (T === table) save(); // so that it is not counted again after a reload, also when it is about the hand before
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
  if (!T && (T = load())) [T.g, ...recent.map((r) => r.g)].forEach((g) => g && (g.table ??= T));
  if (opts.n > 6) await bigTables().catch(() => false); // whether such a table can be offered
  const only = steer.TABLES[opts.table] ? opts.table : ""; // go("play", {table: "bb"}): straight to that table; one that is going on there goes on
  if (only && T?.cfg.only !== only) {
    if (usual() > 6) await bigTables().catch(() => false);
    T = newTable({ ...fresh(), ...(T?.cfg || last), only, n: Math.max(6, (T?.cfg || last)?.n || usual()) });
    recent = [];
  } else if (opts.n || opts.kind) {
    const cfg = { ...fresh(), ...T?.cfg, n: tables().some(([v]) => v === opts.n) ? opts.n : opts.n ? 6 : usual(), kind: bot.KINDS[opts.kind] ? opts.kind : "mix" };
    T = newTable(cfg);
    recent = [];
  }
  const root = h("div.playroom");
  fill(el, root);
  // Sitting at the table, a phone gives the whole screen to it.
  let close = T ? room(root) : lobby(root);
  function lobby(at) {
    const cfg = { ...fresh(), ...(last || T?.cfg) };
    money = cfg.money || "";
    at.classList.remove("on");
    fill(at, lobbyView(cfg, () => {
      T = newTable({ ...cfg });
      recent = [];
      save();
      close = room(at);
    }));
    return () => {};
  }
  function room(at) {
    at.classList.add("on");
    money = T.cfg.money || "";
    return openRoom(at, () => {
      close();
      last = T.cfg;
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
const toggle = (label, words, on, set) => h("label.playswitch", h("span", h("b", label), h("small", words)), h("input", { type: "checkbox", role: "switch", checked: on, onchange: (e) => set(e.target.checked) }));

/**
 * Seven seats and more: pokerTable spreads them on a circle, where the side seats would cover the
 * board on a phone. Here they stand along the top and in the corners. [seat x, y, bet x, y], clockwise from the player.
 * Bets of the upper side seats lie above the board, or beside their owner while there is none.
 */
const WIDE = {
  7: [[50, 88, 77, 80], [12, 68, 30, 66], [12, 33, 28, 30], [33, 8, 37, 22.5], [67, 8, 63, 22.5], [88, 33, 72, 30], [88, 68, 70, 66]],
  8: [[50, 88, 77, 80], [12, 68, 30, 66], [12, 34, 28, 30], [22, 8, 32, 22.5], [50, 8, 50, 22.5], [78, 8, 68, 22.5], [88, 34, 72, 30], [88, 68, 70, 66]],
  9: [[50, 88, 77, 80], [27, 88, 24, 73], [10, 62, 28, 62], [10, 34, 27, 30], [25, 8, 33, 22.5], [50, 8, 50, 22.5], [75, 8, 67, 22.5], [90, 34, 73, 30], [90, 64, 71, 62]],
};
export function spread(el, d) {
  const n = d.seats.length;
  const at = WIDE[n];
  if (!at) return el;
  el.classList.add("many");
  const bets = [...el.querySelectorAll(".bet")];
  [...el.querySelectorAll(".seat")].forEach((s, i) => {
    const k = (i - d.hero.seat + n) % n;
    const [x, y, bx, up] = at[k];
    const by = up === 30 && !d.board.length ? 42 : up;
    s.style.left = x + "%";
    s.style.top = y + "%";
    s.classList.toggle("top", y < 15);
    if (!(d.seats[i].bet > 0)) return;
    const b = bets.shift();
    if (!b) return;
    b.className = "bet " + (k ? (y < 15 ? "top" : y < 50 ? "high" : "low") : "me");
    b.style.left = bx + "%";
    b.style.top = by + "%";
    b.style.setProperty("--bx", bx + "%");
  });
  return el;
}

function lobbyView(cfg, sit) {
  const kinds = h("div.playkinds", { role: "radiogroup", "aria-label": "Opponents" });
  const model = h("p.soft.small", bot.MODEL);
  const paint = () => ([...kinds.children].forEach((b) => b.setAttribute("aria-checked", b.dataset.k === cfg.kind)), (model.hidden = cfg.kind === "balanced"));
  Object.entries(bot.KINDS).forEach(([k, v]) => kinds.append(h("button", { type: "button", role: "radio", "data-k": k, onclick: () => ((cfg.kind = k), paint()) }, h("b", v.name), h("span", v.text))));
  paint();
  // The table as it will be set, seen before sitting down.
  const art = h("div.playart", { "aria-hidden": "true" });
  const set = () => {
    const d = { pot: 0, street: 0, board: [], hero: { seat: cfg.n - 1, cards: [51, 46] }, seats: SEATS[cfg.n].map((name, i) => ({ name, stack: 100, bet: 0, button: i === cfg.n - 1 })) };
    const el = roomy() ? spread(pokerTable(d, { num }), d) : pokerTable(d, { num });
    el.querySelector(".middle").remove();
    fill(art, el);
  };
  set();
  const words = () => `Play money, ${unit().money ? `${amount(100)} stacks (100 bb)` : "100 bb stacks"}, topped up after every hand. Rake is 5% up to ${amount(4)}.`;
  const terms = h("small", words());
  let picked = false;
  const size = h("div.playsize-pick");
  // Whoever plays with seven or eight is told why that table is not here.
  const early = h("p.soft.small");
  const warn = () => fill(early, cfg.n < 6 ? `At a table of ${["", "", "two", "three", "four", "five"][cfg.n]} your play before the flop is not judged: our charts are only a rough guide there. They were checked for six seats and more.` : bigNow() !== true && cfg.n > 6 && (cfg.judged || cfg.only ? "Our charts are made for six seats. So the first two seats always fold, and you are never dealt into them." : "Our charts are made for six seats. So a hand is judged only once the first two seats have folded. In those two seats you are not judged."));
  const deals = h("section");
  const drawDeals = () => {
    if (cfg.n < 3) cfg.only = "";
    fill(deals, h("h3", "Hands"),
      cfg.n > 2 && h("select.playonly", { "aria-label": "Situation", onchange: (e) => ((cfg.only = e.target.value), drawDeals(), warn()) }, [["", "Every seat in turn"], ...Object.entries(steer.TABLES).map(([k, v]) => [k, v.name])].map(([v, t]) => h("option", { value: v, selected: v === (cfg.only || "") }, t))),
      cfg.only ? h("p.soft.small", steer.TABLES[cfg.only].text) : seg(DEALS, cfg.judged ? "1" : "", (v) => ((cfg.judged = !!v), drawDeals(), warn()), "Which hands"),
      (cfg.only || cfg.judged) && h("p.soft.small", steer.JUDGED));
  };
  drawDeals();
  const drawSizes = () => (warn(), fill(size, seg(tables(), cfg.n, (v) => ((picked = true), (cfg.n = v), set(), drawDeals(), warn()), "Table size"), early));
  drawSizes();
  if (bigNow() === undefined) bigTables().then((ok) => {
    if (!size.isConnected) return;
    if (ok && !picked) (cfg.n = usual()), set();
    drawSizes();
  }, () => {});
  return h("div.playlobby.split", art, h("div.playform.split-side",
    h("div", h("h1", "Play"), h("p.soft", "A cash table against bots, for as long as you like. Your decisions are checked against the solver where we are sure of its answer.")),
    h("section", h("h3", "Table"), size),
    deals,
    h("section", h("h3", "Opponents"), kinds, model),
    h("section", h("h3", "Amounts"), seg(MONEY, cfg.money || "", (v) => ((cfg.money = money = v), fill(terms, words())), "Amounts")),
    h("section", h("h3", "Speed"), pace(cfg, () => {})),
    h("section.playopts", ...options(cfg, () => {})),
    record0(),
    h("div.playgo", h("button.btn.main.playsit", { type: "button", onclick: sit }, "Take a seat")),
    h("p.soft", terms)));
}
const pace = (cfg, done) => seg([["relaxed", "Relaxed"], ["normal", "Normal"], ["quick", "Quick"], ["fast", "Fast"]], cfg.speed || "normal", (v) => ((cfg.speed = v), done()), "Speed");
/** The result at all tables so far, with what it is worth. */
function record0() {
  const l = bot.lifetime(store.all("sessions"));
  return l && h("section.playever", h("h3", "So far"), h("p", h("b", plural(l.hands, "hand")), `, ${gainIn(l.won)}. `, h("span.soft", rateNote(l))));
}
const rateNote = (l) => l.hands < 100 ? "Far too few hands to say anything about your play." : Math.abs(l.rate) <= l.swing ? `That is ${signed(l.rate, 0)} bb per 100 hands. Luck alone moves a sample this size by about ${Math.round(l.swing)} either way, so it could still be chance.`
  : `That is ${signed(l.rate, 0)} bb per 100 hands, more than the ${Math.round(l.swing)} that luck alone usually explains.`;
const options = (cfg, done) => [
  toggle("Fold and on", "A fold deals the next hand at once", cfg.fast, (v) => ((cfg.fast = v), done())),
  toggle("Deal by itself", "The next hand starts after a short pause", cfg.auto, (v) => ((cfg.auto = v), done())),
];

/** The run of results, hand by hand. */
function runChart(run) {
  const sums = [0];
  run.forEach((x) => sums.push(sums.at(-1) + x));
  const [lo, hi] = [Math.min(...sums), Math.max(...sums)];
  const [W, H, P] = [340, 120, 8];
  const X = (i) => (i / (sums.length - 1)) * W;
  const Y = (v) => P + ((hi - v) / (hi - lo || 1)) * (H - 2 * P);
  const S = (t, o) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", t);
    for (const [k, v] of Object.entries(o)) e.setAttribute(k, v);
    return e;
  };
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" });
  svg.append(S("line", { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: "zero" }), S("path", { d: sums.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(""), class: "run" }));
  const end = sums.at(-1);
  return h("div.playrun", { role: "img", "aria-label": `Result by hand, from 0 to ${gainIn(end)}. Highest ${gain(hi)}, lowest ${gain(lo)}.` }, svg,
    h("span.at", { style: { top: (Y(end) / H) * 100 + "%" } }, gain(end)), Math.abs(Y(0) - Y(end)) > 18 && h("span.at.nil", { style: { top: (Y(0) / H) * 100 + "%" } }, "0"));
}

let budget = 650; // the bots' thinking time per solve on this device, in ms (playbot.js): kept while the app is open, so that only the first street is played without knowing it
function openRoom(root, leave) {
  let on = true; // false once the screen has gone
  let desk = null; // the bots' engine
  let timer = 0;
  let cameAt = -1e4; // when a hand was last dealt by itself: a tap meant for the one before must not play this one
  let shown = 0; // board cards already on the table
  let bet = 0;
  let prefold = false;
  let sheet = null;
  let busy = 0;

  const bar = h("div.playbar");
  const stage = h("div.playstage");
  const say = h("div.playsay", { "aria-live": "polite" });
  const dock = h("div.playdock");
  // The second tap of a double tap lands on whatever has just taken the button's place: it is not a decision.
  let calm = 0;
  dock.addEventListener("click", (e) => {
    if (!e.detail) return; // from the keyboard, or a script
    if (e.timeStamp < calm) return e.stopPropagation(), e.preventDefault();
    if (e.target.closest(".act, .btn.main")) calm = e.timeStamp + 350;
  }, true);
  const log = h("section.playnow");
  const sess = h("section");
  const side = h("aside.playside.split-side", { "aria-label": "Action and session" }, log, sess);
  fill(root, h("h1.sr-only", "Your table"), h("div.playtable.split", h("div.playmain", bar, stage, say, dock), side));

  // Turned on its side, the table is drawn anew: its seats have other places then.
  const turned = matchMedia("(orientation: portrait)");
  const redo = () => requestAnimationFrame(() => on && T?.g && !T.g.skip && draw());
  turned.addEventListener("change", redo);

  /* ----- workers ----- */
  function deskCall(req) {
    desk ??= start({ preflop: true });
    return Promise.race([desk.call(req), desk.ready.then(() => new Promise(() => {}))]);
  }
  const many = (hand) => alive(hand).length > 2;
  const time = (hand) => bot.paceFor(budget, hand.street, many(hand));
  let timed = ""; // one solution serves the whole street, and counts once
  function timing(g, r) {
    const what = [g.id, g.h.street, r.iters].join();
    if (what === timed) return;
    timed = what;
    budget = bot.nextPace(budget, { ...r, street: g.h.street, many: many(g.h) });
  }

  /* ----- one hand ----- */
  function dealNext() {
    clearTimeout(timer);
    if (T.aside) {
      T.g = T.aside;
      T.aside = null;
      shown = T.g.h.board.length;
      prefold = false;
      return void go();
    }
    const n = T.cfg.n;
    T.no++;
    const fixed = T.cfg.only ? steer.buttonFor(T.cfg.only, n) : null;
    // Where hands are to be judged, the player is not dealt into the seats that only a table of seven or eight has while their charts are borrowed.
    const early = () => (T.cfg.judged || T.cfg.only) && review.earlySeat({ n, log: [] }, (2 * n - 1 - T.button) % n, 0);
    do T.button = fixed ?? (T.button + 1) % n; while (early());
    T.players.forEach((p, i) => {
      // Bots who win big leave now and then; anyone below 100 bb is topped up.
      if (i && (p.stack > 25000 || (T.cfg.kind === "mix" && T.no > 1 && Math.random() < 0.03))) Object.assign(p, { kind: bot.seatKind(T.cfg.kind), stack: BUYIN });
      p.stack = Math.max(p.stack, BUYIN);
    });
    const at = (s) => (T.button + 1 + s) % n; // player in seat s
    const seats = Array.from({ length: n }, (_, s) => at(s));
    T.g = {
      id: uid(), seed: Math.floor(Math.random() * 1e9), h: deal(seats.map((i) => T.players[i].stack)), hero: seats.indexOf(0),
      kinds: seats.map((i) => T.players[i].kind), who: seats, notes: [], spots: [], over: false, table: T, plan: steer.planOf(T.cfg),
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
    await steady(g);
    if (!live()) return;
    if (drawn.g === g && (drawn.street !== g.h.street || g.h.done)) await gather(g);
    if (!live()) return;
    draw();
    try {
      while (live()) {
        const { h: hand } = g;
        if (g.again) {
          await relook(g);
          if (!live()) return;
        }
        if (hand.done) return finish(g);
        await prepare(g);
        if (!live()) return;
        if (hand.toAct === g.hero) {
          if (prefold) {
            prefold = false;
            mine = true;
            return choose(legal(hand).canFold ? "f" : "x");
          }
          if (hand.street === 1 && g.lib) {
            const list = await steer.flopSizes(hand, g.lib).catch(() => []);
            if (!live()) return;
            g.sizes = { at: hand.log.length, list };
          }
          save();
          controls();
          if (hand.street > 0) deskCall({ ...bot.publicView(g), do: "think", ms: time(hand) }).catch(() => {});
          return;
        }
        waitingFor(hand);
        const seat = hand.toAct;
        const t0 = performance.now();
        const did = await botMove(g, seat, live);
        if (!live()) return;
        // A fold is quickly seen; the pause is for what matters to the player.
        if (!g.skip) await pause(Math.max(0, (hand.street ? 620 : 420) * tempo() * (did === "f" ? 0.45 : 1) - (performance.now() - t0)));
        if (!live()) return;
        if (did === "f") muck(g, seat);
        const street = hand.street;
        act(hand, did);
        await steady(g);
        after(g);
        if (hand.street !== street || hand.done) await gather(g);
        if (!live()) return;
        draw();
        if (!g.skip && hand.street !== street && !hand.done) await pause(380 * tempo());
      }
    } catch (e) {
      if (!live()) return;
      console.error(e);
      fill(dock, h("div.playover", h("p", "The table stopped: " + (e.message || e)), h("button.btn.main", { type: "button", onclick: () => ((desk?.end(), (desk = null)), go()) }, "Try again")));
    }
  }

  /** The street is over: its bets slide into the pot before the next card comes. */
  async function gather(g) {
    const bets = [...stage.querySelectorAll(".bet")];
    const pile = stage.querySelector(".pot");
    if (g.skip || still.matches || !bets.length || !pile || document.hidden) return;
    const to = pile.getBoundingClientRect();
    bets.forEach((b) => {
      const at = b.getBoundingClientRect();
      b.animate({ translate: `${to.x + to.width / 2 - at.x - at.width / 2}px ${to.y - at.y}px`, opacity: [1, 0.2] }, { duration: 180, easing: "ease-in", fill: "forwards", composite: "add" });
    });
    await pause(160);
  }

  const centre = (e) => {
    const r = e?.getBoundingClientRect();
    return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  };
  /** The pot goes to whoever won it. */
  function award(from, to) {
    if (still.matches || document.hidden) return;
    for (const s of to) {
      const at = centre(s.querySelector(".plate"));
      const box = stage.getBoundingClientRect();
      if (!at) continue;
      const pile = h("span.award", { "aria-hidden": "true", style: { left: `${from.x - box.x}px`, top: `${from.y - box.y}px` } }, chips(30));
      stage.append(pile);
      pile.animate({ translate: ["-50% -50%", `calc(${at.x - from.x}px - 50%) calc(${at.y - from.y}px - 50%)`], opacity: [1, 1, 0] }, { duration: 260, delay: 60, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" }).finished.then(() => pile.remove(), () => {});
    }
  }
  /** Folded cards go to the middle. */
  function muck(g, seat) {
    const row = stage.querySelectorAll(".seat")[seat]?.querySelector(".cards");
    if (g.skip || still.matches || document.hidden || !row) return;
    const [at, to] = [centre(row), centre(stage.querySelector(".pot"))];
    if (at && to) row.animate({ translate: `${(to.x - at.x) * 0.45}px ${(to.y - at.y) * 0.45}px`, scale: 0.7, opacity: 0 }, { duration: 180, easing: "ease-in", fill: "forwards" });
  }

  let stored = null; // the list of solved flops
  /** What a steered hand needs before it is looked at: the player's cards at some tables, and a solved flop as the flop comes. */
  async function steady(g) {
    if (!g.plan) return;
    if (!stored) stored = await libraryIndex().catch(() => null);
    if (!g.dealt) {
      if (!g.h.log.length) await steer.dealHero(g, asker(g, g.hero)).catch((e) => console.warn("play", e));
      g.dealt = true;
    }
    if (!g.picked && g.h.street === 1 && !g.h.folded[g.hero]) {
      (g.picked = true), steer.pickFlop(g.h, stored || []);
    }
  }
  const asker = (g, seat) => {
    const opt = steer.stacksOf(g.h);
    return { bot: async (kind) => (await deskCall(bot.askSeat(g, seat, kind, 300))).act, chart: (line) => preflop(line, opt), guess: async (line) => (await guessed(line, opt)).size > 0, index: stored };
  };

  async function botMove(g, seat) {
    const did = await ownMove(g, seat);
    const l = g.plan && g.lib && !g.skip && !g.h.folded[g.hero] && g.h.street === 1 && legal(g.h);
    if (!l) return did;
    // Where hands are to be judged, a bot keeps to bets the stored flop knows (play-steer.js).
    const word = typeof did === "string" ? did : (g.h.cur > 0 ? "r" : "b") + inBB(did.to);
    return fromToken(g.h, await steer.flopWord(g.h, g.lib, word).catch(() => word));
  }
  async function ownMove(g, seat) {
    const kind = g.kinds[seat];
    const hand = g.h;
    const led = await steer.steered(g, seat, asker(g, seat)).catch((e) => (console.warn("play", e), null));
    if (led) return fromToken(hand, led);
    if (g.lib && hand.street === 1 && kind === "balanced" && !g.skip) {
      const w = await bot.walkFlop(hand, g.lib.m, g.lib.tree).catch(() => null);
      const t = w && bot.flopAction(w, g.lib.m, hand.holes[seat]);
      if (t) return fromToken(hand, T.cfg.kind === "mix" ? bot.typical(hand, seat, t, kind) : t);
    }
    // Once the player is out nothing is graded any more, so quick play will do.
    const quick = g.skip || (hand.folded[g.hero] && hand.street === 0);
    if (hand.street > 0 && kind !== "balanced" && !hand.folded[g.hero] && !g.skip) await deskCall({ ...bot.publicView(g), do: "think", ms: time(hand) });
    const r = await deskCall(bot.askSeat(g, seat, quick && kind === "balanced" && hand.street > 0 ? "quick" : kind, time(hand)));
    if (r.from === "solver" || r.from === "sampled") timing(g, r);
    return fromToken(hand, T.cfg.kind === "mix" ? bot.typical(hand, seat, r.act, kind) : r.act);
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
    const many = bot.canCrowd(g);
    if ((many || bot.canSolve(g)) && g.spots.at(-1)?.street !== hand.street) {
      const r = await deskCall({ ...bot.publicView(g), do: "ranges" });
      if (g.h.street === hand.street) g.spots.push((many ? bot.startCrowd : bot.startSpot)(g, r.ranges));
    }
  }

  /** A hand opened again after a reload: play it over so that every street is prepared as it was, then grade it all. */
  async function relook(g) {
    if (!g.again) return;
    const was = { ...g, id: `${g.id}-again`, known: undefined, h: deal(g.h.start, { deck: [...g.h.holes.flat(), ...g.h.deck], rake: g.h.rake }), spots: [], lib: undefined };
    const from = g.h.log.length;
    for (const e of [...g.h.log, null]) {
      if (!was.h.done && was.h.street > 0) await prepare(was);
      if (e) act(was.h, e.to !== undefined && (e.t === "b" || e.t === "r") ? { to: e.to } : e.t);
    }
    if (!g.again || g.h.log.length !== from) return;
    g.again = false;
    Object.assign(g, { spots: was.spots, lib: was.lib, known: was.known });
    g.notes.forEach((x) => judgeNow(g, x));
    after(g);
  }

  /** The player acts. */
  function choose(word) {
    const g = T.g;
    const hand = g.h;
    if (!mine || hand.done || hand.toAct !== g.hero || performance.now() - cameAt < 350) return;
    mine = false;
    keys = null;
    dock.classList.remove("typing");
    if (word === "f" && (g.retry || !folds())) muck(g, g.hero);
    const l = legal(hand);
    // The words the engine uses: b for a first bet, r for a raise.
    const t = typeof word === "number" ? (hand.cur > 0 ? "r" : "b") + inBB(word) : word;
    const x = bot.note(g, t);
    act(hand, typeof word === "number" ? { to: clamp(word, l.minTo, l.maxTo) } : word);
    g.notes.push(x);
    acted(hand);
    judgeNow(g, x);
    if (word === "f" && folds() && !g.retry) g.skip = true;
    after(g);
    save();
    go();
  }

  /** The decision is made: until the next one or the next player's turn, nothing on the dock can be tapped any more. */
  function acted(hand) {
    dock.querySelectorAll("button, input").forEach((b) => (b.disabled = true));
    fill(say, h("span", `You ${bot.asYou(told(hand).at(-1))}`));
  }

  /* ----- grading ----- */
  function judgeNow(g, x) {
    const done = () => (settled(x, g), refresh());
    const n = x.d.seats.filter((s) => !s.folded).length;
    if (steer.given(g, x)) Object.assign(x, { state: "none", why: steer.GIVEN }), done();
    else if (review.earlySeat(g.h, g.hero, x.at)) Object.assign(x, { state: "none", why: review.EARLY }), done();
    else if (x.street === 0) bot.gradePreflop(g, x, preflop).then(async () => {
      const doubt = x.state === "graded" && (await sizeDoubt(x.line, { stacks: g.h.start.map(inBB) }).catch(() => null));
      if (!doubt) return;
      const fair = grade(Object.assign(x.d, { doubt: doubt.text, lean: doubt.lean }), x.i);
      Object.assign(x, { grade: fair.grade, loss: fair.loss, tied: fair.tied, why: `${x.why} ${doubt.text}`.trim() });
    }).catch(() => Object.assign(x, { state: "none", why: "The charts could not be read." })).then(done);
    else if (n > 2 && !g.spots.some((s) => s.crowd && s.street === x.street && x.at >= s.from)) bot.markRest([x], () => true), done();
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
          const doubt = await bot.sizeStory(hand, preflop);
          mine.forEach((x) => settled(bot.withDoubt(x, doubt), g));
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
        if (await bot.guessedPot(g.h, preflop)) return mine.forEach((x) => Object.assign(x, { state: "none", why: bot.GUESSED }));
        judge ??= start({});
        if (s.crowd) return bot.gradeCrowd(g, s, g.notes, judge.call, s.street === 2 ? 90000 : 20000);
        await bot.gradeSpot(g, s, g.notes, (req) => Promise.race([judge.call({ ...req, target: LATE[s.street === 2 ? "turn" : "river"].target, allinSpr: LATE[s.street === 2 ? "turn" : "river"].allinSpr, ms: s.street === 2 ? 15000 : 4000, maxMb: 450 }), pause(60000).then(() => Promise.reject(new Error("too slow")))]), NodeView);
      }).catch(() => {}).then(() => bot.sizeStory(g.h, preflop)).then((doubt) => {
        waiting--;
        mine.forEach((x) => (x.state === "wait" && Object.assign(x, { state: "none", why: "The solver could not finish this spot." }), settled(bot.withDoubt(x, doubt), g)));
        if (T) save();
        if (!onScreen && !waiting) judge?.end(), (judge = null);
        refresh();
      });
    }
  }

  function finish(g) {
    const hand = g.h;
    if (g.retry) g.over = true;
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
      T.run.push(Math.round(net * 100) / 100);
      T.run = T.run.slice(-RUN_KEPT);
      const own = bot.entered(hand, g.hero);
      s.seen++;
      s.vp += own.vp;
      s.pf += own.pf;
      record((d) => {
        d.play.hands++;
        // A session begun by an older version has no swings to add to: lifetime() then uses a typical one.
        if (d.play.sq !== undefined) d.play.sq = Math.round((d.play.sq + net * net) * 100) / 100;
        d.play.won = Math.round((d.play.won + net) * 100) / 100;
      });
      recent.unshift({ no: T.no, g, net });
      recent.length = Math.min(recent.length, HANDS_KEPT);
      save();
      fill(sess, sidePanel()); // the top line counts this hand already, so the panel beside it has to as well
    }
    if (g.skip) return dealNext();
    // The last action has drawn the table already: a second time would stop the chips on their way to the winner.
    if (drawn.g === g && drawn.done) drawBar(), drawLog();
    else draw();
    over(g);
    if (T.cfg.auto && !sheet && !g.retry) {
      const wait = rush() ? (review.countOf(g.notes).wrong ? 3000 : hand.result.showdown ? 1800 : 900) : Math.round((hand.folded[g.hero] ? 1100 : hand.result.showdown ? 4200 : 2200) * Math.max(0.55, tempo()));
      const i = h("i");
      dock.querySelector(".nexthand")?.append(i);
      if (!rush()) requestAnimationFrame(() => (i.style.transition = `width ${wait}ms linear`, i.style.width = "100%"));
      timer = setTimeout(() => on && T?.g === g && ((cameAt = performance.now()), dealNext()), wait);
    }
  }
  const hold = () => {
    clearTimeout(timer);
    dock.querySelector(".nexthand i")?.remove();
  };

  /* ----- drawing ----- */
  let drawn = {}; // the hand, the street and the number of actions on the table right now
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
    const fresh = drawn.g !== g && !hand.log.length && !rush();
    let el = pokerTable(d, { num, reveal, deal: fresh });
    if (roomy(stage)) el = spread(el, d);
    if (fresh) el.querySelectorAll(".mine .deal").forEach((c) => c.classList.add("fresh"));
    // Only the chips that have just been put in move.
    const lastIn = hand.log.at(-1);
    if (drawn.g === g && drawn.at < hand.log.length && lastIn?.add && !rush()) [...el.querySelectorAll(".bet")][d.seats.filter((q, i) => q.bet > 0 && i < lastIn.p).length]?.classList.add("fresh");
    const last = drawn;
    drawn = { g, street: hand.street, at: hand.log.length, done: hand.done };
    el.querySelectorAll(".board .deal").forEach((c, i) => i >= shown && !rush() && (c.classList.add("fresh"), c.style.setProperty("--i", i - shown)));
    shown = hand.board.length;
    const seats = [...el.querySelectorAll(".seat")];
    seats.forEach((s, i) => {
      const plate = s.querySelector(".plate"); // what a seat did is written over its hidden cards, so nothing on the table has to make room
      if (res) {
        const won = res.net[i] > 0;
        s.classList.toggle("won", won);
        if (won) plate.append(h("span.did.win", gain(inBB(res.net[i]))));
        return;
      }
      if (i === hand.toAct) {
        s.classList.add("turn");
        if (i !== g.hero) plate.append(h("span.did.think", { title: "Thinking" }, h("i"), h("i"), h("i")));
      }
      const last = [...hand.log].reverse().find((e) => e.p === i && e.street === hand.street);
      if (last && !(i === hand.toAct)) plate.append(h("span.did", last.t === "f" ? "Fold" : last.t === "x" ? "Check" : last.allin ? "All-in" : last.t === "c" ? "Call" : last.t === "b" ? "Bet" : "Raise"));
    });
    if (res?.showdown) {
      // The hand that takes the main pot, card by card: what is not part of it steps back.
      const top = res.pots[0].winners[0];
      const five = bestFive([...hand.holes[top], ...hand.board]);
      const mark = (row, cards) => [...row].forEach((c, k) => c.classList.add(five.includes(cards[k]) ? "in" : "off"));
      mark(el.querySelectorAll(".board .card"), hand.board);
      res.pots[0].winners.forEach((p) => {
        const own = bestFive([...hand.holes[p], ...hand.board]);
        [...seats[p].querySelectorAll(".cards .card")].forEach((c, k) => c.classList.add(own.includes(hand.holes[p][k]) ? "in" : "off"));
      });
    }
    const paid = res && last.g === g && !last.done ? centre(stage.querySelector(".pot")) : null;
    if (res) el.classList.toggle("shown", !!paid);
    fill(stage, el);
    settle(el);
    if (rush()) stage.getAnimations?.({ subtree: true }).forEach((a) => { try { a.finish(); } catch { a.cancel(); } }); // one without an end cannot be finished
    if (paid) award(paid, seats.filter((_, i) => res.net[i] > 0));
    drawBar();
    drawLog();
  }
  const drawLog = () => T?.g && fill(log, h("h2", `Hand ${T.no}`), handLog(T.g.h, T.g.hero));

  /** What happened, street by street. With `at` and `jump` every line leads to its place in the replay. */
  function handLog(hand, hero, at, jump) {
    const nm = SEATS[hand.n];
    const list = h("ol.playacted");
    const words = told(hand);
    let street = -1;
    let same = null; // the same plain action by one player after another takes one line
    hand.log.concat(null).forEach((e, i) => {
      const to = e ? e.street : hand.board.length ? hand.board.length - 2 : 0;
      while (street < to) {
        street++;
        same = null;
        const cards = street === 0 ? null : street === 1 ? hand.board.slice(0, 3) : hand.board.slice(street + 1, street + 2);
        list.append(h("li.street", h("b", STREETS[street]), cards && cardRow(cards, { small: true })));
        if (!street) list.append(h("li.off", h("b", "SB, BB"), h("span", `post ${num(0.5)} and ${amount(1)}`)));
      }
      if (!e) return;
      const text = words[i];
      const plain = e.p !== hero && !jump && !e.allin && e.t !== "b" && e.t !== "r";
      if (plain && same?.t === text) {
        same.names.push(nm[e.p]);
        return void fill(same.li, h("b", same.names.join(", ")), h("span", bot.asYou(text)));
      }
      const inside = [h("b", e.p === hero ? "You" : nm[e.p]), h("span", e.p === hero ? bot.asYou(text) : text)];
      const li = h("li", { class: `${e.p === hero ? "you" : ""} ${e.t === "f" ? "off" : ""}` }, jump ? h("button", { type: "button", "aria-current": i === at ? "step" : null, onclick: () => jump(i) }, inside) : inside);
      same = plain ? { li, t: text, names: [nm[e.p]] } : null;
      list.append(li);
    });
    return list;
  }
  function drawBar() {
    const s = T.stats;
    fill(bar,
      h("button.btn.quiet.small.playquit", { type: "button", onclick: finishSession }, "Finish"),
      h("div.playsum", h("b", { class: s.won > 0 ? "ok" : "" }, `${gainIn(s.won)}`), h("span", plural(s.hands, "hand")), lastNote()),
      h("button.btn.quiet.small.handsbtn", { type: "button", "aria-label": "Session and hands", onclick: () => panel(h("div.playlog", h("section.playnow", h("h2", `Hand ${T.no}`), handLog(T.g.h, T.g.hero)), sidePanel())) }, icon(ICON.list)),
      h("button.btn.quiet.small", { type: "button", "aria-label": "Table options", onclick: () => panel(optionsView()) }, icon(ICON.gear)));
  }
  /** Getting up: the session in one view first, if there was one. */
  function finishSession() {
    if (!T.stats.hands) return leave();
    panel(summary(), true);
  }
  /** The worst mistake of the last finished hand, since answers often arrive a hand later. */
  function lastNote() {
    const r = recent[0]?.g === T.g ? null : recent[0]; // a hand just over has its grades under the table
    if (!r) return null;
    const bad = r.g.notes.filter((x) => x.state === "graded" && GRADES[x.grade].score < 100).sort((a, b) => GRADES[a.grade].score - GRADES[b.grade].score)[0];
    if (!bad) return null;
    return h("button.playlast", { type: "button", class: GRADES[bad.grade].score < 50 && !bad.wrongSize ? "bad" : "warn", onclick: () => openReview(r) }, `Last hand: ${labelOf(bad).toLowerCase()}`);
  }

  function waitingFor(hand) {
    if (T.g.skip) return;
    const g = T.g;
    const nm = SEATS[hand.n][hand.toAct];
    const last = hand.log.at(-1);
    const words = last && told(hand).at(-1);
    fill(say, last ? h("span", last.p === g.hero ? `You ${bot.asYou(words)}` : `${SEATS[hand.n][last.p]} ${words}`) : null);
    if (hand.folded[g.hero]) {
      fill(dock, h("p.playthink", "You folded. ", h("b", nm), " to act."), h("button.btn.main.big", { type: "button", onclick: skip }, "Next hand"));
      return;
    }
    const thinker = [h("b", nm), " is thinking"];
    const ready = hand.acted[g.hero] === null || hand.bet[g.hero] < hand.cur;
    const box = dock.querySelector(".prefold");
    if (box) {
      box.disabled = !ready;
      box.setAttribute("aria-pressed", String(prefold));
      return void fill(dock.querySelector(".thinker"), thinker);
    }
    fill(dock, h("p.playthink.thinker", thinker),
      h("button.btn.big.prefold", { type: "button", "aria-pressed": String(prefold), disabled: !ready, onclick: (e) => ((prefold = !prefold), e.currentTarget.setAttribute("aria-pressed", String(prefold))) }, h("i"), "Check or fold when it is my turn"));
  }
  function skip() {
    const g = T.g;
    if (!g || g.h.done || !g.h.folded[g.hero]) return;
    g.skip = true;
    go();
  }

  /** Sizes worth one tap: [label, chips]. */
  function quick(hand, l) {
    // On a stored flop the sizes that can be graded: half the pot lies too far from all of them.
    if (hand.street === 1 && T.g.sizes?.at === hand.log.length && T.g.sizes.list.length) {
      const now = hand.total.reduce((a, b) => a + b, 0) + l.toCall;
      return [...T.g.sizes.list.filter((x) => x >= l.minTo && x < l.maxTo * 0.95).map((x) => [`${Math.round(((x - hand.cur) / now) * 100)}%`, x]), ["All-in", l.maxTo]];
    }
    const p = hand.total.reduce((a, b) => a + b, 0) + l.toCall;
    const of = (f) => hand.cur + p * f;
    let list;
    if (hand.street === 0 && hand.raises === 0) {
      const limps = hand.log.filter((e) => e.t === "c").length * 100;
      list = (settings().opens ? [3, 4, 5, 6] : [2, 2.5, 3, 4]).map((x) => [amount(even(x * 100 + limps) / 100), x * 100 + limps]);
    } else if (hand.cur > 0) list = [["2.5x", hand.cur * 2.5], ["3x", hand.cur * 3], ["4x", hand.cur * 4], ["Pot", of(1)]];
    else list = [["33%", of(0.33)], ["50%", of(0.5)], ["75%", of(0.75)], ["Pot", of(1)]];
    return [...list.map(([t, x]) => [t, even(x)]).filter(([, x]) => x >= l.minTo && x < l.maxTo * 0.95), ["All-in", l.maxTo]];
  }

  let mine = false; // the buttons on screen belong to the decision at hand
  let keys = null; // what the shortcuts do right now
  function controls() {
    const g = T.g;
    const hand = g.h;
    const l = legal(hand);
    mine = true;
    const made = hand.street ? read(hand.holes[g.hero], hand.board).label : "";
    const now = priceOf(bot.snapshot(hand, g.hero));
    const part = now.win < inBB(pot(hand)) - 0.01 ? ` to win ${num(now.win)}` : ""; // a bet above the player's stack counts only in part
    const price = l.toCall ? `${amount(inBB(l.toCall))} to call${part}${hand.street ? `, ${Math.round(now.need * 100)}% equity needed` : ""}` : "";
    fill(say, h("span.playthen", unit().text(bot.since(hand, g.hero))), h("span", made && h("b", `You have ${made}`), price && h("span.soft.playprice", `${made ? ". " : ""}${price}`), l.toCall > 0 && hand.street > 0 && h("span.soft.playneed", `${made ? ". " : ""}${Math.round(now.need * 100)}% equity to call`)));
    const sizes = l.canRaise ? quick(hand, l) : [];
    const row = h("div.playsizes", { role: "group", "aria-label": "Bet sizes" });
    const range = h("input", { type: "range", min: 0, max: 1000, step: 1, "aria-label": "Bet size", oninput: () => set(snap(l.minTo * (l.maxTo / l.minTo) ** (range.value / 1000)), range) });
    // Any size can be typed; it is brought within the rules when the field is left.
    const box = h("input", { type: "text", inputmode: finger.matches ? "none" : "decimal", readonly: finger.matches, autocomplete: "off", enterkeyhint: "done", "aria-label": `Bet size in ${unit().money ? "dollars" : "big blinds"}`,
      onfocus: () => (finger.matches ? openPad() : box.select()),
      oninput: () => {
        const v = parseFloat(box.value.replace(",", "."));
        if (v > 0) set(Math.round((v / unit().size) * 100), box);
      },
      onblur: () => !padded() && set(bet),
      onkeydown: (e) => {
        // On a phone the field only shows what the pad says, so that no keyboard comes up. One that is attached still works.
        const typed = box.readOnly && padded() && (/^[\d.]$/.test(e.key) ? e.key : e.key === "Backspace" ? "del" : null);
        if (!typed && e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        typed ? put(typed) : (closePad(), go_.focus());
      } });
    const go_ = h("button.act", { type: "button", onclick: () => choose(bet) });
    // The number pad: the first digit replaces the old sum, and the button says all along what will be bet.
    let clean = false;
    const padded = () => dock.classList.contains("typing");
    const put = (t) => {
      const was = clean ? "" : box.value;
      clean = false;
      box.value = t === "del" ? was.slice(0, -1) : t === "." ? (was.includes(".") ? was : `${was || "0"}.`) : /\.\d\d$/.test(was) || was.length > 6 ? was : was + t;
      box.dispatchEvent(new Event("input"));
      if (!box.value) set(l.minTo, box);
    };
    const pad = h("div.playpad", { role: "group", "aria-label": "Type a size", hidden: true }, [..."123456789", ".", "0", "del"].map((t) =>
      h("button", { type: "button", "aria-label": t === "del" ? "Delete" : t === "." ? "Point" : null, onpointerdown: (e) => e.preventDefault(), onclick: () => put(t) }, t === "del" ? icon("M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4") : t)));
    const done_ = h("button.btn.small.paddone", { type: "button", onclick: () => closePad() }, "Done");
    function openPad() {
      if (padded()) return;
      clean = true;
      pad.hidden = false;
      dock.classList.add("typing");
    }
    function closePad() {
      if (!padded()) return;
      dock.classList.remove("typing");
      pad.hidden = true;
      set(bet);
      box.blur();
    }
    const snap = (x) => clamp(dollar() ? even(x) : x >= 2000 ? Math.round(x / 100) * 100 : x >= 300 ? Math.round(x / 50) * 50 : Math.round(x / 10) * 10, l.minTo, l.maxTo);
    const potNow = hand.total.reduce((a, b) => a + b, 0);
    function set(x, from) {
      bet = clamp(x, l.minTo, l.maxTo);
      const edge = from !== box ? "" : x < l.minTo - 0.5 ? ", the least" : x > l.maxTo + 0.5 ? ", all you have" : "";
      if (from !== range) range.value = l.maxTo > l.minTo ? (1000 * Math.log(bet / l.minTo)) / Math.log(l.maxTo / l.minTo) : 1000;
      if (from !== box) box.value = typed(inBB(bet));
      range.style.setProperty("--p", range.value / 10 + "%");
      range.setAttribute("aria-valuetext", unit().money ? amount(inBB(bet)) : `${bb(inBB(bet))} big blinds`);
      [...row.children].forEach((b) => b.setAttribute("aria-pressed", +b.dataset.x === bet));
      const all = bet >= l.maxTo;
      const share = Math.round(((bet - hand.cur) / (potNow + l.toCall)) * 100);
      go_.style.setProperty("--c", all ? "var(--jam)" : "var(--bet2)");
      fill(go_, all ? "All-in" : hand.cur > 0 ? "Raise" : "Bet", h("small", all || hand.cur > 0 ? `${hand.cur > 0 ? "to " : ""}${amount(inBB(bet))}${edge}` : `${amount(inBB(bet))}${edge || `, ${share}%`}`));
    }
    sizes.forEach(([t, x], i) => row.append(h("button.chip-btn", { type: "button", "data-x": x, title: `${amount(inBB(x))}, key ${i + 1}`, onclick: () => set(x) }, t)));
    const nudge = (k) => set(snap(bet + k * Math.max(dollar(), bet >= 2000 ? 100 : bet >= 300 ? 50 : 10)));
    const passive = l.toCall ? "c" : "x";
    dock.classList.remove("typing");
    fill(dock,
      l.canRaise ? row : h("span"),
      l.canRaise && h("div.playslide",
        h("button.btn.small", { type: "button", "aria-label": "Smaller", onclick: () => nudge(-1) }, "\u2212"), range,
        h("button.btn.small", { type: "button", "aria-label": "Bigger", onclick: () => nudge(1) }, "+"), h("label.playsize", { class: unit().money ? "money" : "" }, unit().money && h("span", "$"), box, !unit().money && h("span", "bb")), done_),
      l.canRaise && pad,
      h("div.playacts",
        l.canFold && h("button.act", { type: "button", style: { "--c": "var(--fold)" }, onclick: () => choose("f") }, "Fold"),
        h("button.act", { type: "button", style: { "--c": "var(--call)" }, onclick: () => choose(passive) }, l.toCall ? "Call" : "Check", l.toCall ? h("small", `${amount(inBB(l.toCall))}${hand.stack[g.hero] <= l.toCall ? ", all-in" : ""}`) : null),
        l.canRaise && go_),
      h("p.playkeys.soft", "F fold, C check or call, R bet or raise, 1 to 5 sizes, arrows to adjust"));
    if (l.canRaise) {
      const limps = hand.log.filter((e) => e.t === "c").length;
      const first = hand.street === 0 ? (hand.raises ? hand.cur * 3 : (settings().opens * 100 || (g.hero === 0 && hand.n > 2 ? 300 : 250)) + 100 * limps) : hand.cur ? hand.cur * 3 : (potNow * 0.5);
      const near = T.g.sizes?.at === hand.log.length && sizes.length > 1 && hand.street === 1 && sizes.slice(0, -1).reduce((a, b) => (Math.abs(Math.log(b[1] / first)) < Math.abs(Math.log(a[1] / first)) ? b : a))[1];
      set(near || even(first));
    }
    keys = { f: () => l.canFold && choose("f"), c: () => choose(passive), r: () => l.canRaise && choose(bet), size: (i) => sizes[i] && set(sizes[i][1]), nudge: (k) => l.canRaise && nudge(k) };
  }

  function over(g) {
    keys = null;
    sayOver(g);
    fill(dock, h("div.playover", noteList(thisHand())), h("div.playafter", g.notes.length > 0 && h("button.btn.big.lookhand", { type: "button", onclick: () => openReview(thisHand()) }, "Look back"), h("button.btn.main.big.nexthand", { type: "button", onclick: g.retry?.back ? () => panel(summary(), true) : dealNext }, h("span", g.retry?.back ? "Back to the session" : T.aside ? "Back to your hand" : "Next hand"))));
  }

  const thisHand = () => ({ g: T.g, no: T.g.retry?.no ?? T.no, net: inBB(T.g.h.result.net[T.g.hero]) });

  /* ----- a hand played again ----- */
  /** The same cards from the decision that went wrong. It is practice: no money, no count, no answer kept. The bots play on as they like. */
  async function playAgain(r, x, back = false) {
    if (!T?.g) return;
    if (!T.g.over && !T.g.retry) T.aside = T.g; // the hand that is going on waits
    closePanel();
    hold();
    const me = ++busy;
    const was = r.g;
    const g = {
      id: uid(), seed: Math.floor(Math.random() * 1e9), h: deal(was.h.start, { deck: [...was.h.holes.flat(), ...was.h.deck], rake: was.h.rake }), hero: was.hero, kinds: was.kinds, who: was.who, notes: [], spots: [], over: false, table: T,
      // The cards are settled: only the way the bots bet is still kept to what can be judged.
      dealt: true, picked: true, plan: was.plan && { a: was.plan.a, b: was.plan.b }, retry: { no: r.no, back, at: x.at, did: wordOf(x), said: labelOf(x) },
    };
    fill(dock, h("p.playthink", "Back to that decision"));
    // Up to here nothing differs, so every solve starts from the very ranges it started from before: worked out anew they come out a little
    // different, and with them what the same play costs.
    if (was.lib !== undefined) g.lib = was.lib;
    const ready = async () => {
      const st = g.h.street;
      if (!st) return;
      if (st > 1 && was.known !== undefined) g.known = was.known;
      const s = was.spots?.find((q) => q.street === st);
      if (s && g.spots.at(-1)?.street !== st) g.spots.push({ ...s, sent: false });
      await prepare(g);
    };
    for (const e of was.h.log.slice(0, x.at)) {
      await ready();
      if (!on || me !== busy) return;
      act(g.h, e.to !== undefined && (e.t === "b" || e.t === "r") ? { to: e.to } : e.t);
    }
    await ready();
    if (!on || me !== busy) return;
    T.g = g;
    shown = g.h.board.length;
    prefold = false;
    go();
  }
  /** Before and now, once a hand has been played again. */
  function compared(g) {
    const x = g.retry && g.notes[0];
    if (!x) return null;
    const now = x.state === "wait" ? "the solver is still working on it" : x.state === "graded" && !x.hint ? labelOf(x).toLowerCase() : "not graded";
    return h("span", h("b", `Now: ${wordOf(x)}, ${now}.`), ` Before: ${g.retry.did}, ${g.retry.said.toLowerCase()}. Not counted.`);
  }
  /** What stands over the table when a hand is over: the result, or before and now where it was played again. */
  function sayOver(g) {
    const net = inBB(g.h.result.net[g.hero]);
    fill(say, compared(g) || [h("b.playnet", { class: net > 0 ? "ok" : "" }, gainIn(net)), h("span", bot.outcome(g.h, g.hero, (p) => read(g.h.holes[p], g.h.board).text))]);
  }

  /* ----- reviews ----- */
  const gradeTag = (x) => x.state === "wait" ? h("span.tag", "Solving") : x.state === "none" ? h("span.tag", "Not graded")
    : h("span.tag", { class: toneOf(x) }, labelOf(x), x.loss > 0.005 ? ` \u2212${unit().money ? cost(x.loss) : `${x.loss.toFixed(2)} bb`}` : "");
  const wordOf = (x, label = unit().act) => {
    const t = x.did;
    const to = t.length > 1 ? parseFloat(t.slice(1)) : undefined;
    return label({ t: t[0], to, allin: to !== undefined && to >= x.d.seats[x.d.hero.seat].stack + x.d.seats[x.d.hero.seat].bet - 0.01 });
  };
  function noteList(r) {
    const l = r.g.notes;
    if (!l.length) return h("p.playthink", "You had no decision to make.");
    return h("div.playnotes", l.map((x) => h("button", { type: "button", class: x.state === "graded" ? `g-${toneOf(x.grade)}` : "", onclick: () => openHand(r, x.at) }, h("span", STREETS[x.street]), h("b", wordOf(x)), gradeTag(x))));
  }

  function sidePanel() {
    const s = T.stats;
    const k = bot.luck(s);
    const off = (s.by?.slip || 0) + (s.by?.inaccuracy || 0) + (s.by?.mistake || 0) + (s.by?.blunder || 0);
    const none = off > 0 && s.evLost < 0.05; // wrong plays, and no cost known for any: "0.0" would say they were free
    const cell = (v, t, cls = "") => h("div", h("b", { class: cls }, v), h("span", t));
    return h("div.playlog",
      h("h2", "This session"),
      s.graded > 0 && h("button.btn.playtaught", { type: "button", onclick: () => panel(summary(), true) }, "What it taught you"),
      h("div.playstats",
        cell(String(s.hands), "hands"), cell(`${gain(s.won)}`, unit().money ? "won" : "bb won", s.won > 0 ? "ok" : ""),
        cell(s.hands >= 30 ? signed(k.rate, 0) : "\u2013", "bb per 100 hands"), cell(none ? "\u2013" : unit().money ? cost(s.evLost) : s.evLost.toFixed(1), unit().money ? "given up" : "bb given up"),
        s.seen > 0 && cell(share(s.vp, s.seen), "of hands played"), s.seen > 0 && cell(share(s.pf, s.seen), "raised before the flop")),
      h("section", h("h3", "Hands"),
        recent.length ? handList(recent) : h("p.soft", "Finished hands are listed here. Open one to replay it.")),
      T.run.length > 1 && runChart(T.run),
      s.graded > 0 && gradeBar(s),
      off > 0 && h("p.soft", h("small", "What a wrong play before the flop costs is mostly not known, so it is not in what you gave up.")),
      k && h("p.soft", h("small", s.hands < 30 ? "Far too few hands for the win rate to mean anything." : `Luck alone can move a sample this size by about ${Math.round(k.swing)} bb per 100 either way.`, " Decisions tell you more than results.")),
      s.ungraded > 0 && h("p.soft", h("small", review.leftSay(s))));
  }
  const share = (x, n) => `${Math.round((x / n) * 100)}%`;
  /** Single decisions, each with what was done, what the solver mostly does and the cost. A tap opens the replay there. */
  const lookList = (l) => h("ol.playlooks", l.map(({ r, x }) => {
    return h("li", h("button", { type: "button", onclick: () => openHand(r, x.at) },
      h("span.mini", x.d.hero.cards.map((c) => small(c))),
      h("span", h("b", `${STREETS[x.street]}: ${wordOf(x)}`), h("small", `${x.d.title}. ${bot.solverDoes(x.d, unit().act)}`)),
      gradeTag(x)));
  }));
  const handList = (l) => h("div.playhands", l.map((r) => {
    const g = r.g.h;
    const worst = r.g.notes.filter((x) => x.state === "graded").sort((a, b) => GRADES[a.grade].score - GRADES[b.grade].score)[0];
    return h("button", { type: "button", onclick: () => openHand(r) }, h("span.mini", g.holes[r.g.hero].map((c) => small(c))), h("span.playwho", h("b", SEATS[g.n][r.g.hero]), g.board.length > 0 && h("span.mini.flat", g.board.map((c) => small(c)))),
      worst && GRADES[worst.grade].score < 100 ? h("span.tag", { class: ["inaccuracy", "slip"].includes(worst.grade) || worst.wrongSize ? "warn" : "bad" }, labelOf(worst)) : h("span"),
      h("b", { class: r.net > 0 ? "ok" : "" }, gain(r.net)));
  }));
  /** How the graded decisions split, as one strip with its counts underneath. */
  function gradeBar(s) {
    const by = s.by || {};
    const parts = [["ok", "right", (by.best || 0) + (by.good || 0)], ["warn", "inaccurate", (by.slip || 0) + (by.inaccuracy || 0)], ["bad", "wrong", (by.mistake || 0) + (by.blunder || 0)]].filter((x) => x[2]);
    if (!parts.length) return h("p.soft", h("small", `${plural(s.graded, "decision")} graded, ${plural(s.mistakes, "mistake")}.`));
    return h("div.playgrades", h("h3", "Decisions"), h("div.gradestrip", { "aria-hidden": "true" }, parts.map(([c, , n]) => h("i", { class: c, style: { "flex-grow": n } }))), h("p", parts.map(([c, t, n]) => h("span", h("b", { class: c }, String(n)), " " + t))));
  }
  /**
   * The end of a session: one line on the play, the dearest mistake with the button that leads to it, and the rest in rows: the other mistakes, one drill,
   * how the decisions split, the money, the hands that were kept. An answer that comes late is put in place.
   */
  function summary() {
    const body = h("div.playlog.playsummary");
    const kept = keptLine();
    const state = () => `${T.stats.graded} ${T.stats.ungraded} ${recent.map((r) => r.g.notes.filter((x) => x.state === "wait").length)}`;
    let was = null;
    let turn = 0;
    const paint = async () => {
      was = state();
      const me = ++turn;
      const s = T.stats;
      const k = bot.luck(s);
      const said = review.sessionOf(s, k, { gain: (x) => (unit().money ? unit().num(x) : `${bb(x)} bb`), cost: (x) => (unit().money ? cost(x) : `${x.toFixed(1)} bb`) });
      const solving = recent.some((r) => r.g.notes.some((x) => x.state === "wait"));
      let learnt = null;
      if (s.graded > 0) try { const A = await import("./play-after.js"); learnt = { ...(await A.taught(recent)), drillSay: A.drillSay }; } catch (e) { console.warn("play", e); }
      if (me !== turn) return;
      const [first, ...more] = learnt?.top || [];
      const drill = learnt?.drill;
      const wait = solving && h("p.soft", h("small", first ? "The solver is still working on some decisions, so another one may turn out to have cost more." : "The solver is still working on some decisions."));
      const from = recent.length < s.hands && h("p.soft", h("small", `Chosen from the last ${plural(recent.length, "hand")}, the ones still open to replay.`));
      const unknown = first && [first, ...more].some((q) => q.cost === null) && h("p.soft", h("small", first.cost === null ? "What it cost is not known, so this is the plainest mistake, not surely the dearest." : "Where no cost is given it is not known, so those come last."));
      fill(body,
        h("h2", "What this session taught you"),
        T.cfg.only && h("p.soft.playwhich", steer.TABLES[T.cfg.only].name),
        h("p.playsaid", said.play),
        first ? h("section.playlead", h("h3", first.cost === null ? "The mistake to look at first" : more.length ? "What cost you most" : "What cost you"), costly(first, true), !more.length && unknown)
          : learnt && h("p", s.graded > (s.by?.best || 0) + (s.by?.good || 0) ? "The hands with the mistakes can no longer be replayed: they were too long ago, or the page was loaded again since." : "No graded decision here needs another look."),
        s.ungraded > 0 && h("p.soft.playleft", h("small", review.leftSay(s))),
        wait,
        h("div.playrows",
          more.length > 0 && fold("play-more", more.length > 1 ? `${more.length} more mistakes` : "One more mistake", h("div", more.map((q) => costly(q)), unknown, from)),
          drill && fold("play-drill", "What to practise", h("section.playtwo.playdrill", h("p", learnt.drillSay(drill)), h("button.btn", { type: "button", onclick: () => (closePanel(), open("practice", { drill: drill.id })) }, `Practise: ${drill.name}`))),
          s.graded > 0 && fold("play-split", "How you played", h("div", gradeBar(s))),
          fold("play-money", `The money: ${gainIn(s.won)} over ${plural(s.hands, "hand")}`, h("section.playtwo", T.run.length > 1 && runChart(T.run),
            h("p", said.money, s.hands >= 100 && h("span.soft", ` ${signed(k.rate, 0)} bb per 100, and luck alone moves it by about ${Math.round(k.swing)} either way.`)))),
          kept && fold("play-kept", "Hands kept", kept)),
        h("div.playends", h("button.btn", { type: "button", onclick: () => (closePanel(), T.g?.over && dealNext()) }, "Keep playing"), h("button.btn", { class: first ? "" : "main", type: "button", onclick: () => (closePanel(), leave()) }, "Leave the table")));
    };
    paint();
    redraw = () => sheet?.contains(body) && state() !== was && paint();
    return body;
  }

  /** One of the dearest decisions: what was done, why it was wrong, and the same hand once more. `first`: the one the page is about. */
  function costly({ r, x, cost: c }, first) {
    const why = h("p", { role: "status" }, h("span.soft", "Working out why"));
    review.lessonOf(x).then((l) => fill(why, l ? textOf(x.d)(l.text) : bot.solverDoes(x.d, unit().act)));
    const price = typeof x.loss !== "number" && c ? h("p.soft", h("small", `Cost about ${unit().money ? cost(c) : `${c.toFixed(2)} bb`}, measured before the flop.`)) : null;
    return h("section.playcostly", lookList([{ r, x }]), price, why, h("button.btn.playretry", { class: first ? "main big" : "", type: "button", onclick: () => playAgain(r, x, true) }, "Play that hand again"));
  }
  /** "Practise this": the table waits, and coming back carries on with it. */
  function practise(x) {
    const slot = h("div.wrap", { hidden: true });
    review.drillOf(x).then((d) => d && ((slot.hidden = false), fill(slot, h("button.btn", { type: "button", onclick: () => (closePanel(), open("practice", { drill: d.id })) }, `Practise this: ${d.name}`))), () => {});
    return slot;
  }
  /** At the end of a session the hands with a mistake are kept, each once. */
  function keptLine() {
    const l = review.toKeep(recent);
    if (!l.length) return null;
    const at = h("p.playkept", { role: "status" });
    review.keepHands(l).then((k) => fill(at, k.n > 0 && [`${k.n === 1 ? "The hand with a mistake is" : `${k.n} hands with a mistake are`} kept in My hands. `, h("button.btn.quiet.small", { type: "button", onclick: () => (closePanel(), open("more", { page: "hands" })) }, "Open My hands")], k.full && " There is no room for more hands."), () => fill(at, "The hands could not be kept."));
    return at;
  }

  /** A finished hand looked back at: what could be judged, what was right, and one thing to remember. */
  function openReview(r) {
    const body = h("div.playlog.playreview");
    const paint = () => {
      const c = review.countOf(r.g.notes);
      const x = review.pickOf(r.g.notes);
      const luck = review.luckOf(r.net, c);
      const learn = h("section.playlesson", { role: "status" });
      if (x && !c.wait) review.lessonOf(x).then((l) => l && fill(learn,
        l.tip && [h("h3", "Remember"), h("p.playtip", textOf(x.d)(l.tip))],
        h("h3", `Why, ${STREETS[x.street].toLowerCase()}`), h("p", textOf(x.d)(l.text)),
        l.low && T.cfg.kind !== "balanced" && [h("h3", "Against players like these"), h("p", textOf(x.d)(l.low), " ", h("span.soft", "That is a judgement, not the solver's answer."))],
        GRADES[x.grade].score < 100 && practise(x)));
      fill(body, h("div.head", h("h2", `Hand ${r.no}${r.g.retry ? ", played again" : ""}`), h("b", { class: r.net > 0 ? "ok" : "" }, gainIn(r.net))),
        h("p.playverdict", review.verdictOf(c, (v) => (unit().money ? cost(v) : `${v.toFixed(2)} bb`))),
        luck && h("p.soft", luck),
        h("ol.playlooks", r.g.notes.map((q) => h("li", h("button", { type: "button", onclick: () => openHand(r, q.at) },
          h("span.playst", STREETS[q.street]),
          h("span", h("b", wordOf(q)), h("small", q.state === "wait" ? "The solver is still working on this one." : q.state === "graded" && !q.hint ? bot.solverDoes(q.d, unit().act) : textOf(q.d)(q.why || "Not judged."))), gradeTag(q))))),
        x && GRADES[x.grade].score < 100 && h("div.wrap", h("button.btn.playretry", { type: "button", onclick: () => playAgain(r, x) }, "Play that hand again"), h("span.soft.small", `Same cards, from your ${wordOf(x).toLowerCase()} ${x.street ? `on the ${STREETS[x.street].toLowerCase()}` : "before the flop"}. It does not count.`)),
        learn,
        h("div.playends", !r.g.retry && h("button.btn", { type: "button", onclick: (e) => keepOne(e.currentTarget, r) }, "Keep in My hands"), h("button.btn.main", { type: "button", onclick: () => (closePanel(), T.g?.over && dealNext()) }, T.g?.over ? "Next hand" : "Back to the table")));
    };
    paint();
    panel(body, true);
    let was = JSON.stringify(review.countOf(r.g.notes));
    redraw = () => {
      const now = JSON.stringify(review.countOf(r.g.notes));
      if (sheet?.contains(body) && now !== was) (was = now), paint();
    };
  }
  const keepOne = (b, r) => {
    b.disabled = true;
    review.keepHands([r]).then((k) => fill(b, k.n ? "Kept" : "No room left"), () => ((b.disabled = false), toast("That could not be kept.")));
  };

  function optionsView() {
    return h("div.playlog",
      h("h2", "Table options"),
      h("p.soft", `${(tables().find(([n]) => n === T.cfg.n) || [0, T.cfg.n + " seats"])[1]}, ${bot.KINDS[T.cfg.kind].name.toLowerCase()}. 100 bb stacks, topped up after every hand.`),
      T.cfg.only ? h("p", h("b", steer.TABLES[T.cfg.only].name), h("br"), h("span.soft", steer.TABLES[T.cfg.only].text)) : h("section", h("h3", "Hands, from the next one on"), seg(DEALS, T.cfg.judged ? "1" : "", (v) => ((T.cfg.judged = !!v), save()), "Which hands")),
      h("section", h("h3", "Speed"), pace(T.cfg, save)),
      h("section", h("h3", "Amounts"), seg(MONEY, T.cfg.money || "", (v) => ((T.cfg.money = money = v), save(), drawBar(), draw(), T.g.h.toAct === T.g.hero && !T.g.over && mine && controls()), "Amounts")),
      h("div.playopts", options(T.cfg, save)),
      h("p.soft", "You can close the app at any point. The hand waits for you."),
      h("div.playends", h("button.btn", { type: "button", onclick: () => (closePanel(), open("practice")) }, "Back to practice"), h("button.btn", { type: "button", onclick: () => (closePanel(), finishSession()) }, "Finish and change table")));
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
    const words = told(hand);
    const paint = () => {
      const deck = [...hand.holes.flat(), ...hand.deck];
      const s = deal(hand.start, { deck, rake: hand.rake });
      hand.log.slice(0, k).forEach((e) => act(s, e.to !== undefined && (e.t === "b" || e.t === "r") ? { to: e.to } : e.t));
      const d = bot.snapshot(s, hero);
      if (s.done) d.seats.forEach((q) => (q.bet = 0)), (d.pot -= inBB(s.result.back?.amount || 0));
      const show_ = s.done && s.result.showdown ? Object.fromEntries(alive(s).filter((p) => p !== hero).map((p) => [p, s.holes[p]])) : {};
      const x = notes.find((q) => q.at === k);
      let table = pokerTable(d, { num, reveal: show_ });
      if (innerWidth > 980) table = spread(table, d);
      const done = k === last;
      fill(body,
        h("div.head", h("h2", `Hand ${r.no}`), h("b", { class: r.net > 0 ? "ok" : r.net < 0 ? "bad" : "" }, `${gainIn(r.net)}`)),
        h("div.playleft", table,
          h("p.playline", done ? bot.outcome(s, hero, (p) => read(s.holes[p], s.board).text) : hand.log[k].p === hero ? `You ${bot.asYou(words[k])}` : `${SEATS[hand.n][hand.log[k].p]} ${words[k]}`),
          h("div.playstep",
            h("button.btn", { type: "button", "aria-label": "Back", disabled: k === 0, onclick: () => (k--, paint()) }, icon(ICON.back)),
            h("input", { type: "range", min: 0, max: last, value: String(k), style: { "--p": (k / last) * 100 + "%" }, "aria-label": "Position in the hand", oninput: (e) => ((k = +e.target.value), paint(), body.querySelector("input").focus()) }),
            h("button.btn", { type: "button", "aria-label": "Forward", disabled: k === last, onclick: () => (k++, paint()) }, icon(ICON.fwd)))),
        h("div.playright",
          x ? answer(x) : notes.length ? h("div.playnotes", notes.map((q) => h("button", { type: "button", onclick: () => ((k = q.at), paint()) }, h("span", STREETS[q.street]), h("b", wordOf(q)), gradeTag(q)))) : null,
          !x && h("button.btn", { type: "button", onclick: () => ask({ kind: "topic", title: `Hand ${r.no}`, facts: handFacts(r), opener: "What was the key moment in this hand?" }) }, "Ask the tutor about this hand"),
          handLog(hand, hero, k, (i) => ((k = i), paint()))));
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
    const note = d.hint ? `Solved from the estimated hands, within ${(d.view.exploit * 100).toFixed(1)}% of the pot.` : d.multi ? `${d.multi.exact()} Everybody's range is estimated from the earlier betting.` : d.freq.words ? turnedSay(openOf(d)) : d.street === 0 ? (d.ev ? "How often the solver takes each action with this hand, and what each is worth." : "How often the solver takes each action with this hand.") : d.view.source === "library" ? "From the stored flop solution."
      : `Solved for this hand, within ${(d.view.exploit * 100).toFixed(1)}% of the pot. It assumes both sides reached this street with solver-like ranges.`;
    return h("div.panel.stackv", h("div.wrap", gradeTag(x), h("span.soft", d.title)),
      mixBars(d.acts, d.freq, { ev: d.ev, pot: d.street ? d.pot : undefined, chosen: x.i, own: unit() }),
      x.wrongSize && h("p", `${d.acts[x.i].t === "b" ? "Betting" : "Raising"} is right here. Only this size is wrong.`),
      x.why && h("p.soft", h("small", textOf(d)(x.why))), h("p.soft", h("small", note)),
      h("button.btn.main", { type: "button", onclick: () => ask({ kind: "decision", decision: d, chosen: x.i }) }, "Ask the tutor"));
  }
  const spotFacts = async (x, hand) => [
    `Spot: ${x.d.title}. All amounts in big blinds.`, `The player holds ${cardsText(x.d.hero.cards)} in ${x.d.seats[x.d.hero.seat].name}.`,
    `Action so far: ${x.d.history.join("; ")}.`, `Pot ${bb(x.d.pot)}, ${bb(x.d.toCall)} to call.`, `The player chose: ${wordOf(x, actLabel)}.`,
    `No solver answer exists for this decision (${x.why}) so any advice here is judgement, not a solution.`,
    ...(await import("./tutor-why.js").then((m) => m.openFacts(x.d, { stacks: hand.start.map(inBB), log: publicLog(hand, x.at) })).catch(() => []))];
  const handFacts = (r) => [
    `A ${r.g.h.n === 2 ? "heads-up" : r.g.h.n + "-handed"} cash hand against bots, 100 bb stacks. The player was ${SEATS[r.g.h.n][r.g.hero]} with ${cardsText(r.g.h.holes[r.g.hero])}. Result: ${signedBB(r.net)} bb.`,
    `Whole hand: ${bot.historyLines(r.g.h).join("; ")}.`,
    ...r.g.notes.map((x) => `${STREETS[x.street]}: the player chose ${wordOf(x, actLabel)}. ${x.hint ? `Not graded: ${HINT_SAY} Estimate: ${mixSaid(x.d.acts.map((a) => actLabel(a)), x.d.freq)}. Do not call this play right or wrong.` : x.state === "graded" ? `Grade: ${labelOf(x)}${x.loss ? `, ${x.loss.toFixed(2)} bb lost` : ""}${x.tied ? `, ${nearWord(x.d, x.i)}, so not graded` : ""}. Solver: ${mixSaid(x.d.acts.map((a) => actLabel(a)), x.d.freq)}.` : "Not graded."}`)];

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
    fill(sess, sidePanel());
    drawLog();
    if (T.g?.over && !T.g.skip) {
      const box = dock.querySelector(".playover");
      if (box) fill(box, noteList(thisHand())), sayOver(T.g);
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
  // The last hands before a reload may still wait for their answers: they come while the next one is played.
  const last = T.g;
  (async () => {
    for (const { g } of recent.filter((r) => r.g.table === T && r.g.over && r.g.again).reverse()) await relook(g).catch((e) => {
      if (!on) return; // the screen was left meanwhile: looked up again when it comes back
      console.warn("play", e);
      g.again = false;
      bot.markRest(g.notes.filter((x) => x.state === "wait"), () => false);
      g.notes.forEach((x) => settled(x, g));
      refresh();
    });
  })();
  if (!last || last.over) dealNext();
  else go();
  return () => {
    on = false;
    clearTimeout(timer);
    removeEventListener("keydown", key);
    turned.removeEventListener("change", redo);
    desk?.end();
    closePanel(true);
  };
}

const cardsText = (cs) => cs.map((c) => face(c) + "\u2663\u2666\u2665\u2660"[c & 3]).join(" ");
const small = (c) => h("i", { class: "s-" + "cdhs"[c & 3] }, "23456789TJQKA"[c >> 2]);
