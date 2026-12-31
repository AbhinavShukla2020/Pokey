// Study, before the flop: the player's own chart. Painted hand by hand (from ours or from nothing), kept on the account, printed four to a page, and laid next to ours.
//   go("study", {mode: "preflop", mine: true, what: "open" | "bb", seat: 0..3, to: 2 | 2.5 | 3, k})
//
//   ownChart(at)            -> 169 x "raise" | "call" | "fold", or null; at: {what, seat, to}
//   keepChart(at, chart)    keeps it; null takes it away
//   apart(chart, ours)      -> {sure: [{k, mine, ours}], open: [k]}: where the two differ. `sure` holds only plays the app itself calls wrong (grade() in model.js), all others are `open`: the player's own is as good there
//                              as far as we know. Nothing is counted and nothing here is a mark: the page says what differs.
//   oursOf(at, n)           -> {acts, play: 169 x our play, wrong(k, play), line}
//
// meta/ownchart-<what>-<seat>-<to>: {kind: "ownchart", what, seat, to, raise, call, t}; both lists as text. Seats count from the fourth before the blinds, so a table of eight has the same charts as one of six.
import { fill, h } from "./util.js";
import * as store from "./store.js";
import { CLASS, COMBOS, className, classSize } from "./cards.js";
import { SEATS, grade, isAggro, preflopDecision } from "./model.js";
import { preflop } from "./engine.js";
import { CHECKED_RAISES } from "./trust.js";
import { wantedSeats } from "./seats.js";
import { parseRange, rangeText } from "./rangepicker.js";
import { mixFill, rangeGrid } from "./grid.js";
import { amount, seg } from "./study-kit.js";
import { fourSeats, goes, inWords } from "./pre-seats.js";
import { runsOf } from "./opening.js";

const all = Array.from({ length: 169 }, (_, k) => k);
const FIRST = all.map((k) => CLASS.indexOf(k)); // one pair of cards of each hand
const part = (f) => all.reduce((t, k) => t + (f(k) ? classSize(k) : 0), 0) / 1326;
const spell = (f) => rangeText(all.map((k) => (f(k) ? 1 : 0)));
const idOf = ({ what, seat, to }) => `ownchart-${what}-${seat}-${what === "bb" ? to : 0}`;

export function ownChart(at) {
  const d = store.get("meta", idOf(at));
  if (d?.kind !== "ownchart" || typeof d.raise !== "string" || typeof d.call !== "string") return null;
  const [up, call] = [d.raise, d.call].map((t) => (t ? parseRange(t).range : null));
  return all.map((k) => (up?.[FIRST[k]] > 0 ? "raise" : call?.[FIRST[k]] > 0 ? "call" : "fold"));
}
export function keepChart(at, chart) {
  if (!chart) return void (store.get("meta", idOf(at)) && store.remove("meta", idOf(at)));
  store.put("meta", idOf(at), { kind: "ownchart", what: at.what, seat: at.seat, to: at.what === "bb" ? at.to : 0, raise: spell((k) => chart[k] === "raise"), call: spell((k) => chart[k] === "call"), t: Date.now() });
}

const kindOf = (a) => (a.t === "f" ? "fold" : isAggro(a) ? "raise" : "call");
export async function oursOf({ what, seat, to }, n = 6, ask = preflop) {
  const before = Array(n - 6 + seat).fill("f");
  const line = what === "open" ? before : [...before, `r${to}`, ...Array(n - 2 - before.length).fill("f")];
  const pf = await ask(line, { players: n, stack: 100 });
  const at = (play) => pf.acts.findIndex((a) => kindOf(a) === play && !a.allin);
  const seen = new Map();
  const wrong = (k, play) => {
    const id = `${k} ${play}`;
    if (!seen.has(id)) seen.set(id, at(play) >= 0 && ["inaccuracy", "mistake", "blunder"].includes(grade(preflopDecision(pf, line, COMBOS[FIRST[k]]), at(play)).grade));
    return seen.get(id);
  };
  // The plays of "Every seat on one chart". A hand that could go either way is played only where that keeps a run whole, as in its lists: a chart full of holes nobody can learn.
  const { does } = (await fourSeats(what, n, SEATS[n], to, ask))[seat];
  const run = runsOf(new Set(all.filter((k) => goes(does[k]))), new Set(all.filter((k) => does[k] === "either")));
  const on = what === "open" ? ["raise"] : ["call", "raise"];
  const play = does.map((x, k) => (goes(x) || x === "fold" ? x : (run.has(k) && on.find((y) => !wrong(k, y))) || "fold"));
  return { acts: pf.acts.filter((a) => !a.allin), play, wrong, line };
}
export function apart(chart, ours) {
  const out = { sure: [], open: [] };
  for (const k of all) if (chart[k] !== ours.play[k]) ours.wrong(k, chart[k]) ? out.sure.push({ k, mine: chart[k], ours: ours.play[k] }) : out.open.push(k);
  return out;
}

/** How many hands both play, in words: under 5 points apart is not called a difference. */
export function howMany(mine, ours, what) {
  const [a, b] = [mine, ours].map((l) => part((k) => goes(l[k])));
  const words = (x) => (x < 0.07 ? "hardly any hands" : x > 0.57 ? "more than half of all hands" : inWords(x));
  const verb = what === "open" ? "raise" : "play on with";
  if (Math.abs(a - b) < 0.05) return `You ${verb} about as many hands as our chart here: ${words(b)}.`;
  return `You ${verb} ${a > b ? "more" : "fewer"} hands than our chart here: ${words(a)}${words(a) === words(b) ? "" : `, and ours ${words(b)}`}.`;
}
/** The differences in groups: [{id, head, hands}]. */
export function groups(sure, what) {
  const g = what === "open" ? [["more", "You raise, our chart folds", (x) => goes(x.mine)], ["less", "You fold, our chart raises", (x) => !goes(x.mine)]]
    : [["more", "You play on, our chart folds", (x) => goes(x.mine) && !goes(x.ours)], ["less", "You fold, our chart plays on", (x) => !goes(x.mine)], ["up", "You 3-bet, our chart calls", (x) => x.mine === "raise" && x.ours === "call"], ["flat", "You call, our chart 3-bets", (x) => x.mine === "call" && x.ours === "raise"]];
  return g.map(([id, head, f]) => ({ id, head, hands: sure.filter(f).map((x) => x.k) })).filter((x) => x.hands.length);
}

/* ---------- the page ---------- */

const say = (what, play) => (play === "raise" ? (what === "bb" ? "3-bet" : "raise") : play);
const cap = (t) => t[0].toUpperCase() + t.slice(1);

export async function show(el, opt, ctx) {
  opt.what = opt.what === "bb" ? "bb" : "open";
  opt.to = CHECKED_RAISES.includes(opt.to) ? opt.to : 2.5;
  opt.seat = [0, 1, 2, 3].includes(opt.seat) ? opt.seat : 3;
  const n = wantedSeats();
  const seats = [n > 6 ? "LJ" : "UTG", "HJ", "CO", "BTN"];
  let gone = false;
  ctx.head({ title: "My own chart", back: "Preflop", onBack: () => ctx.open("preflop", { seats: opt.what, to: opt.to }), tools: null });
  const at = { what: opt.what, seat: opt.seat, to: opt.to };
  const ours = await oursOf(at, n);
  if (gone) return null;
  const again = (more) => ctx.open("preflop", { mine: true, what: opt.what, seat: opt.seat, to: opt.to, ...more });
  const whom = opt.what === "open" ? `First in from ${seats[opt.seat]}` : `Big blind against ${seats[opt.seat]}'s raise to ${amount(opt.to)}`;
  const plays = opt.what === "open" ? ["raise", "fold"] : ["call", "raise", "fold"];
  const fillOf = (play) => mixFill(ours.acts.map((a) => +(kindOf(a) === play)), ours.acts);
  let mine = ownChart(at);
  let editing = false;
  let brush = plays[0];
  const steps = []; // the charts before each change, for this visit
  const box = h("div.own");
  const keep = (next) => { steps.push(mine && [...mine]); mine = next; keepChart(at, mine); };

  function grid() {
    const { sure } = mine ? apart(mine, ours) : { sure: [] };
    const off = new Set(editing ? [] : sure.map((x) => x.k));
    const g = rangeGrid({ picked: editing ? undefined : opt.k, tips: false, label: `Your chart. ${whom}`, onPick: (k) => { if (!editing) (opt.k = opt.k === k ? undefined : k), g.mark(opt.k), tell(); },
      cells: (k) => (!mine ? { fill: "none", weight: 1, pale: true } : { fill: fillOf(mine[k]), weight: 1, title: say(opt.what, mine[k]) + (off.has(k) ? `, our chart: ${say(opt.what, ours.play[k])}` : "") }) });
    for (const b of g.querySelectorAll("[data-k]")) b.classList.toggle("apart", off.has(+b.dataset.k));
    if (!editing) return g;
    g.classList.add("rp-paint", "own-paint");
    let stroke = null;
    const dab = (k) => { if (!stroke || stroke.has(k)) return; stroke.add(k); mine[k] = brush; g.paint(); };
    const cellAt = (e) => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("button[data-k]"); return b && g.contains(b) ? +b.dataset.k : null; };
    const begin = () => { steps.push([...mine]); stroke = new Set(); };
    const end = () => { if (stroke) (stroke = null), keepChart(at, mine), tools(); };
    g.addEventListener("pointerdown", (e) => {
      const k = e.button ? null : cellAt(e);
      if (k === null) return;
      begin();
      try { g.setPointerCapture(e.pointerId); } catch { /* the pointer may be gone already */ }
      dab(k);
    });
    g.addEventListener("pointermove", (e) => { const k = stroke && cellAt(e); if (stroke && k !== null) dab(k); });
    for (const t of ["pointerup", "pointercancel"]) g.addEventListener(t, end);
    g.addEventListener("click", (e) => { const b = !e.detail && e.target.closest("button"); if (b) begin(), dab(+b.dataset.k), end(); }); // from the keyboard
    return g;
  }

  const read = h("div.own-hand", { "aria-live": "polite" });
  function tell() {
    const k = opt.k;
    if (!mine || editing || !(k >= 0)) return fill(read);
    const same = mine[k] === ours.play[k];
    fill(read, h("h3", className(k)), h("p", same ? `You ${say(opt.what, mine[k])}, and so does our chart.` : ours.wrong(k, mine[k]) ? `You ${say(opt.what, mine[k])}. Our chart: ${say(opt.what, ours.play[k])}.` : `You ${say(opt.what, mine[k])}, our chart: ${say(opt.what, ours.play[k])}. But we can't call yours wrong, so keep it if you like it.`),
      h("div.wrap", h("button.btn.small", { type: "button", onclick: () => ctx.open("preflop", { seats: opt.what, to: opt.to, k }) }, "Why, in every seat"), h("button.btn.small", { type: "button", onclick: () => ctx.open("preflop", { players: n, stack: 100, line: ours.line, k }) }, "Open our chart")));
  }

  const bar = h("div.own-tools");
  function tools() {
    const btn = (cls, text, onclick) => h(`button.btn.small${cls}`, { type: "button", onclick }, text);
    const undo = steps.length > 0 && btn("", "Undo", () => { mine = steps.pop(); keepChart(at, mine); if (!mine) editing = false; draw(); });
    if (!mine) return fill(bar, btn(".main", "Start from our chart", () => { keep([...ours.play]); editing = true; draw(); }), btn("", "Start with nothing", () => { keep(all.map(() => "fold")); editing = true; draw(); }), undo);
    if (editing) return fill(bar, h("div.own-brush", { role: "group", "aria-label": "Paint with" }, plays.map((p) => h("button", { type: "button", "aria-pressed": String(p === brush), onclick: () => { brush = p; tools(); } }, h("i", { style: { background: fillOf(p) } }), cap(say(opt.what, p))))), h("div.wrap", btn(".main", "Done", () => { editing = false; draw(); }), undo));
    fill(bar, h("div.wrap", btn("", "Change it", () => { editing = true; opt.k = undefined; draw(); }), btn("", "Print all four", printAll), btn(".quiet", "Delete", () => { keep(null); draw(); }), undo));
  }

  function beside() {
    if (!mine || editing) return h("p.soft", mine ? "Tap or drag over the hands. Every change is kept at once." : "Paint the hands you play here, print them, and see where they differ from ours. It is your chart: simpler than ours is fine.");
    const { sure, open } = apart(mine, ours);
    return h("div.own-says",
      h("p", howMany(mine, ours.play, opt.what)),
      groups(sure, opt.what).map((g) => h("section", { "data-id": g.id }, h("h4", g.head), h("p.range-text", spell((k) => g.hands.includes(k))))),
      !sure.length && h("section", { "data-id": "none" }, h("h4", "No certain difference"), h("p", open.length ? "Where the two differ we can't call your play wrong." : "Your chart is the same as ours.")),
      sure.length > 0 && open.length > 0 && h("p.soft", { "data-id": "open" }, `${open.length === 1 ? "One more hand differs" : `${open.length} more hands differ`}, but there we can't call yours wrong. Nothing to change.`));
  }

  const paper = h("div.own-paper", { "aria-hidden": "true" });
  async function printAll() {
    const l = await Promise.all([0, 1, 2, 3].map(async (seat) => { const own = ownChart({ ...at, seat }); return { seat, own: !!own, chart: own || (await oursOf({ ...at, seat }, n)).play }; }));
    if (gone) return;
    fill(paper, h("h1", opt.what === "open" ? "First in" : `Big blind against a raise to ${amount(opt.to)}`), h("p", `${opt.what === "open" ? "Everybody before has folded. Black: raise. White: fold." : "Black: 3-bet. Grey: call. White: fold."} Stacks of 100 bb.`),
      h("div", l.map((x) => h("section", h("h2", opt.what === "open" ? seats[x.seat] : `vs ${seats[x.seat]}`, h("small", x.own ? "my own" : "Pokey's chart")),
        rangeGrid({ tips: false, label: seats[x.seat], cells: (k) => ({ fill: { raise: "#111", call: "#bdbdbd", fold: "#fff" }[x.chart[k]], weight: 1, title: x.chart[k] }) }),
        ["raise", "call"].filter((p) => x.chart.includes(p)).map((p) => h("p", h("b", `${cap(say(opt.what, p))}: `), spell((k) => x.chart[k] === p)))))));
    print();
  }

  function draw() {
    tools();
    tell();
    const has = [0, 1, 2, 3].map((seat) => !!ownChart({ ...at, seat }));
    fill(box, h("div.ps-top", seg([["open", "First in"], ["bb", "In the big blind"]], opt.what, (v) => again({ what: v }), "Which decision"), opt.what === "bb" && h("label.ps-size", h("span.soft", "They raise to"), seg(CHECKED_RAISES.map((x) => [x, amount(x)]), opt.to, (v) => again({ to: v }), "Size of the raise"))),
      h("div.own-seats", seg(seats.map((x, i) => [i, `${opt.what === "bb" ? "vs " : ""}${x}${has[i] ? " \u2713" : ""}`]), opt.seat, (v) => again({ seat: v }), "Seat")),
      h("div.ps-main", h("section.ps-chart", h("h2", whom), grid(), mine && !editing && h("p.fp-key.small", plays.map((p) => h("span", h("i.fp-act", { style: { background: fillOf(p) } }), cap(say(opt.what, p)))), h("span", h("i.own-ring"), "Our chart is clearly different"))), h("div.ps-side", bar, read, beside())), paper);
  }
  fill(el, box);
  draw();
  return () => { gone = true; };
}
