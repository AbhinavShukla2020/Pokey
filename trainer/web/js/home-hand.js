// A hand to play right on Home: dealt, answered, graded and explained in one place. The first one of a visit is there before the
// solver is: it comes from a chart the page brings along (first-spots.js), and the solver's own takes its place as soon as it has arrived.
import { h, fill, draw as roll, felt, uid } from "./util.js";
import { go } from "./app.js";
import { ask } from "./files.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { full, unit } from "./setup.js";
import { figures, narrow } from "./beginner.js";
import { classCombos, className, classOf, classSize, COMBOS } from "./cards.js";
import { coming } from "./engine.js";
import { weigh } from "./preflop-why.js";
import { openingChart, preOpt, seatsFor, wantedSeats } from "./seats.js";
import { actColor, attempt, counts, doubtful, grade, labelOf, outOfOrder, preflopDecision, toneOf, unsureSay } from "./model.js";
import { pokerTable, tableTop, toldActs } from "./table.js";
import { lineOf } from "./lesson-live.js";
import { onlySure, sureLine } from "./trust.js";
import { mayDeal } from "./bb-exact.js";
import { chartWait, notHere } from "./waiting.js";
import { clothOf } from "./chart-cloth.js";
import { FIRST, chartOf } from "./first-spots.js";

/** Common preflop decisions: line (R is the solver's own raise size), what to call it (`plain` for a first visit), its drill. */
const SPOTS = [
  { line: "", title: "UTG, first to act", plain: "You're first to act", drill: "open" },
  { line: "f f", title: "CO, folded to you", plain: "You're one seat before the button, everyone folded", drill: "open" },
  { line: "f f f", title: "BTN, folded to you", plain: "You're on the button, everyone folded", drill: "open" },
  { line: "f f f f", title: "SB, folded to you", plain: "You're in the small blind, everyone folded", drill: "open" },
  { line: "f f f R f", title: "BB against a BTN raise", drill: "bb-defend" },
  { line: "f f R f f", title: "BB against a CO raise", drill: "bb-defend" },
  { line: "f f f f R", title: "BB against an SB raise", drill: "bb-defend" },
  { line: "f f f R", title: "SB against a BTN raise", drill: "vs-open" },
  { line: "f f R", title: "BTN against a CO raise", drill: "vs-open" },
  { line: "f f f R f R", title: "BTN facing a 3-bet from BB", drill: "vs-3bet" },
];
/** The same at a bigger table, where the first seats fold to them, and some that only such a table has. */
const spotsAt = (n) => n === 6 ? SPOTS : [
  ...SPOTS.map((x) => ({ ...x, line: `${"f ".repeat(n - 6)}${x.line}`.trim(), title: x.title.replace("UTG, first to act", "LJ, folded to you"), plain: x.plain?.replace("You're first to act", "The first seats folded, now it's on you") })),
  { line: "", title: "UTG, first to act", drill: "open" },
  ...(n > 7 ? [{ line: "f", title: "UTG1, UTG has folded", drill: "open" }] : []),
  { line: `R ${"f ".repeat(n - 4)}`.trim(), title: "BTN against a UTG raise", drill: "vs-open" },
  { line: `c c c ${"f ".repeat(n - 6)}`.trim(), title: "BTN against 3 limpers", drill: "limpers" },
  { line: `R ${"f ".repeat(n - 5)}c f f`, title: "BB against a UTG raise and a call", drill: "squeeze" },
];

/** How many hands count as the first few. Those have one clear answer, and never one the solver is unsure of. */
const FEW = 4;
const CLEAR = 0.95;
const green = () => store.all("sessions").reduce((n, s) => n + (s.hands?.length || 0), 0) < FEW;

/** A hand worth thinking about: close decisions come up most, hopeless ones seldom. `clear`: only ones the solver always plays the same, and where the other play was not measured to cost next to nothing. */
function dealHand(pf, sure, clear) {
  const reach = pf.seats[pf.seat].reach;
  const plays = (k) => (pf.grid[k] ? 1 - pf.grid[k][0] : 0);
  const w = pf.grid.map((q, k) => {
    if (!q || reach[k] < 0.05 || sure?.[k] === "0" || outOfOrder(pf, k) !== null) return 0;
    if (clear && (q.words || Math.max(...q) < CLEAR || sure?.[k] === "2" || (pf.measured?.[k]?.how ?? "clear") !== "clear")) return 0;
    const near = [k - 1, k + 1, k - 13, k + 13].some((x) => x >= 0 && x < 169 && Math.abs(plays(x) - plays(k)) > 0.4);
    const mixed = Math.max(...q) < 0.9;
    if (clear) return reach[k] * classSize(k) * (plays(k) > 0.5 ? 2 : near ? 1.5 : 0.3);
    return reach[k] * classSize(k) * (mixed ? 5 : near ? 4 : plays(k) > 0.5 ? 1.5 : 0.15);
  });
  const list = classCombos(roll(w));
  const [a, b] = COMBOS[list[Math.floor(Math.random() * list.length)]];
  return a > b ? [a, b] : [b, a];
}

let asked = null;
const brought = () => (asked ??= ask(new URL("../data/first-why.json", import.meta.url)).then((r) => r.json()));
/** A decision from one of the charts the page brings along: {spot, d, solver(), words}. `words`: the reasons for each action, brought along as well. `solver()` resolves once the solver's own chart stands behind it. */
export function early(line, hand) {
  const x = FIRST.find((f) => f.line === line);
  const spot = SPOTS.find((s) => s.line === line);
  const at = line.split(" ").filter(Boolean);
  const pf = chartOf(x);
  const extra = { title: spot.title, drill: spot.drill };
  const d = preflopDecision(pf, at, hand || dealHand(pf, x.sure, green()), extra);
  const opt = preOpt(100, 6);
  let real = null;
  const solver = () => {
    if (!real) (real = openingChart(at, opt).then((own) => weigh(Object.assign(d, preflopDecision(own, at, d.hero.cards, extra)), opt))).catch(() => (real = null));
    return real;
  };
  const words = settings().game ? null : brought().then((l) => l[line]?.[className(classOf(...d.hero.cards))], () => null);
  solver(); // it may fail: the hand can be played all the same, only its reasons need the solver
  return { spot, d, solver, words };
}
/** Is the player's table the one those charts are for? */
const usual = () => wantedSeats() === 6 && !settings().opens;

let last = -1;
async function newSpot() {
  if (!coming.here && usual()) return early(FIRST[Math.floor(Math.random() * FIRST.length)].line);
  const only = onlySure();
  const seats = only ? wantedSeats() : await seatsFor();
  const all = spotsAt(seats).filter((x) => !only || sureLine(x.line.split(" ").filter(Boolean), { n: seats }));
  // The first few hands are ones nobody has raised yet: the easiest question to read off a table one has not seen before.
  const few = green() || !!narrow(); // and as long as a new player is dealt clear hands in Practice
  const easy = !few ? [] : all.filter((x) => !/[rac]/i.test(x.line));
  const list = easy.length > 1 ? easy : all;
  // Rare lines may be missing from a strategy file; then another spot takes its place.
  for (let n = 0; n < (few ? 40 : 8); n++) {
    let i = Math.floor(Math.random() * list.length);
    if (i === last) i = (i + 1) % list.length;
    try {
      const opt = preOpt(100, seats);
      const line = await lineOf(list[i].line, opt);
      const pf = await openingChart(line, opt);
      if (pf.over || !pf.known) continue;
      const d = await weigh(preflopDecision(pf, line, dealHand(pf, null, few), { title: list[i].title, drill: list[i].drill }), opt);
      if ((few || n < 6 || only) && doubtful(d)) continue; // nobody learns from an uncertain answer
      if (only && !mayDeal(d)) continue;
      if (few && !d.acts.every((_, k) => counts(grade(d, k)))) continue;
      last = i;
      return { spot: list[i], d };
    } catch (e) {
      if (n > 5) throw e;
    }
  }
  throw new Error("No preflop spot could be read.");
}

/** A missed hand comes back in practice tomorrow, filed the way practice does it. */
async function review(a) {
  const m = await import("./drills.js").catch(() => null);
  if (!m?.cardId) return;
  const id = m.cardId(a);
  const was = store.get("cards", id);
  store.put("cards", id, { attempt: was?.attempt || a, box: 0, due: Date.now() + 20 * 3600e3, seen: (was?.seen || 0) + 1 });
}

/**
 * The playable hand. Calls `onPlayed()` after each answer. With `wait` it stays empty until `play()` deals the first one.
 * `ask(go)` may give something to show before the next hand, which calls `go()` when it is done.
 */
export function liveHand(onPlayed, { wait, ask } = {}) {
  const el = h("section.hm-hand.split-side", { "aria-label": "A quick hand" });
  const after = h("div.hm-after", { hidden: true });
  let cur = null;
  let chosen = null;
  let count = 0;
  let changed = 0;
  // "Next hand" appears where the answers were, so the second half of a double tap must do nothing.
  // The first hand has nothing before it to tap twice, unless a button dealt it.
  const quick = (e) => (count > 0 || wait) && e.detail > 0 && performance.now() - changed < 300;
  let kept = null;
  let alive = true;
  let cloth = null; // the chart in the table's surface, which lights up with the answer
  let coach = null;
  async function next() {
    coach?.stop();
    coach = null;
    cur = null; // a key pressed while the next hand is dealt must not answer the last one again
    chosen = null;
    try {
      cur = await newSpot();
      cur.table = pokerTable(cur.d, { deal: true, num: unit().num }); // kept for the answer, so nothing on it moves
      cloth?.stop();
      cloth = clothOf(cur.table, cur.d);
      if (alive) draw();
    } catch (e) {
      console.warn(e);
      if (alive) fill(el, notHere("The charts did not arrive", "Check your connection. Your history is safe.", () => (dealing(), next())));
    }
  }
  function answer(i) {
    if (!cur || chosen !== null) return;
    chosen = i;
    count++;
    const a = attempt(cur.d, i);
    kept ??= { id: uid(), start: Date.now(), hands: [] };
    if (kept.hands.length >= 100) kept = { id: uid(), start: Date.now(), hands: [] };
    kept.hands.push(a);
    store.put("sessions", kept.id, { start: kept.start, drill: cur.d.drill, mode: "home", hands: kept.hands });
    const mark = grade(cur.d, i);
    if (counts(mark)) felt(mark.score);
    if (mark.score < 60) review(a);
    draw();
    cloth?.light();
    onPlayed();
  }
  function onward() {
    const card = ask?.(() => (el.classList.remove("asking"), begin()));
    if (!card) return next();
    coach?.stop();
    coach = cur = null;
    el.classList.add("asking");
    fill(el, card);
    card.querySelector("button")?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }
  const more = (spot) => go("practice", { drill: spot.drill });
  function draw() {
    changed = performance.now();
    const { d, spot } = cur;
    const title = (wait && spot.plain) || spot.title;
    const top = h("div.hm-top", h("h2", chosen === null ? "A quick hand" : labelOf(grade(d, chosen))), h("p", chosen === null && title !== spot.plain ? `${title}. ${d.toCall > 0 && d.history.some((x) => /raises/.test(x)) ? `${unit().say(d.toCall)} to call.` : `${unit().say(100)}, ${d.seats.length} players.`}` : `${title}.`));
    if (chosen !== null) top.firstChild.className = toneOf(grade(d, chosen));
    top.setAttribute("role", "status");
    const table = cur.table;
    after.hidden = chosen === null;
    if (chosen === null) {
      fill(el, top, table, h("div.hm-dock", h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: (e) => !quick(e) && answer(i) }, full(a), a.t === "c" && h("small", unit().say(d.toCall)))))), after);
      return;
    }
    // The reasons at once, then the tutor, as in practice (coach.js).
    const tutor = h("span.link-slot");
    const mine = cur;
    const here = () => alive && cur === mine && chosen !== null;
    // The very first answer has its reasons at once: the page brought them along (data/first-why.json). The panel says the same when it takes their place.
    let said = null;
    const arriving = (text) => fill(tutor, said, chartWait(text));
    if (mine.solver) arriving(coming.here ? "The solver is working it out" : "The reasons are loading. The first time takes a few seconds");
    if (count === 1 && !settings().game && !settings().beginner) mine.words?.then((l) => {
      if (!here() || coach || !l?.[chosen]) return;
      const [text, tip, long] = l[chosen]; // text is "" where the rule says enough
      said = h("div.co", h("div.co-body", h("div.co-why", { class: long ? "long" : "" }, text && h("p.co-lead", text), tip && h("p.co-tip", h("b", "Remember: "), tip))));
      arriving("The tutor and the numbers are loading");
    });
    const reasons = () => Promise.all([import("./coach.js"), import("./drills.js"), mine.solver?.()]).then(([m, { rangeEquity }]) => rangeEquity(d).catch(() => {}).then(() => m)).then((m) => {
      if (!here()) return;
      coach?.stop();
      fill(tutor, (coach = m.coachPanel({ kind: "decision", decision: d, chosen }, { score: grade(d, chosen).score })).el);
    }).catch(() => here() && fill(tutor, said, notHere(said ? "The tutor did not arrive" : "The reasons did not arrive", "Check your connection. Your answer is kept.", () => (arriving("The solver is working it out"), reasons()))));
    reasons();
    const g = grade(d, chosen);
    if (!counts(g)) top.children[1].append(` ${unsureSay(g)} does not count.`);
    if (g.loss >= 0.005) top.children[1].append(` Your choice costs about ${unit().money ? unit().say(g.loss) : `${g.loss.toFixed(2)} bb`}.`);
    top.classList.add("land");
    fill(el, top, table, h("div.hm-dock", toldActs(d.acts, d.freq, { own: { ...unit(), act: full }, ev: figures() && d.ev, chosen }), h("button.btn.main", { type: "button", onclick: (e) => !quick(e) && onward() }, "Next hand")), after);
    fill(after, h("div.land", tutor,
      // What the reasons take for granted, once: until the player has said how they play.
      !settings().game && h("p.soft.small", "The seats in order: UTG acts first, then HJ, CO and BTN, the button, then the blinds, SB and BB. In a hand like ATo the o means two suits, an s means one suit."),
      h("button.btn", { type: "button", onclick: () => more(spot) }, count > 2 ? "Keep going in practice" : "Practise this spot")));
  }
  const keys = (e) => {
    if (!cur || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,select,textarea,[role=dialog]")) return;
    if ((e.key === " " || e.key === "Enter") && e.target.closest?.("button,a,summary")) return;
    const i = +e.key - 1;
    if (chosen === null && i >= 0 && i < cur.d.acts.length) answer(i);
    else if (chosen !== null && (e.key === " " || e.key === "Enter")) onward(), e.preventDefault();
  };
  addEventListener("keydown", keys);
  /** The table and the buttons have their places before there is a hand, so nothing moves when it comes. */
  const dealing = () => fill(el, h("div.hm-top", h("h2", "A quick hand"), chartWait("Dealing a hand")), h("div.felt", tableTop()), h("div.hm-dock", h("div.acts", { "aria-hidden": "true" }, h("i.act.empty"), h("i.act.empty"))));
  const begin = () => (dealing(), next());
  if (!wait) begin();
  /** Amounts in the player's unit, once that has changed. The cards and the question stay. */
  let said = unit().say(1);
  const again = () => {
    if (said === unit().say(1) || !cur || chosen !== null) return;
    said = unit().say(1);
    cur.table = pokerTable(cur.d, { num: unit().num });
    cloth?.stop();
    cloth = clothOf(cur.table, cur.d);
    draw();
  };
  /** A hand that is on the page already, with the answer given to it. */
  const take = (spot, i) => {
    cur = spot;
    cur.table = pokerTable(cur.d, { num: unit().num });
    cloth?.stop();
    cloth = clothOf(cur.table, cur.d);
    answer(i);
  };
  return { el, again, play: begin, take, stop: () => ((alive = false), cloth?.stop(), coach?.stop(), removeEventListener("keydown", keys)) };
}
