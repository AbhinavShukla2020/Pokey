// Home: where to start today, with one main action, and a quick hand to play on the side.
import { h, fill, day, draw as roll, felt, pct, sum, uid } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { noLonger } from "./guessed-answers.js";
import { settings } from "./settings.js";
import { asking, setupCard, unit } from "./setup.js";
import { classCombos, classSize, className, classOf, COMBOS } from "./cards.js";
import { preflop } from "./engine.js";
import { weigh } from "./preflop-why.js";
import { openingChart, preOpt, seatsFor } from "./seats.js";
import { GRADES, actColor, attempt, counts, doubtful, grade, outOfOrder, preflopDecision, toneOf, unsureSay } from "./model.js";
import { card, cardRow, pokerTable, tableTop, toldActs } from "./table.js";
import { motif, ring } from "./motif.js";
import { lineOf } from "./lesson-live.js";
import { going, nextUp, session } from "./next.js";
import { skipCheck } from "./check.js";
import { onlySure, sureLine } from "./trust.js";
import { chartWait, notHere, waitShape } from "./waiting.js";

/** Common preflop decisions: line (R is the solver's own raise size), what to call it, its drill. */
const SPOTS = [
  { line: "", title: "UTG, first to act", drill: "open" },
  { line: "f f", title: "CO, folded to you", drill: "open" },
  { line: "f f f", title: "BTN, folded to you", drill: "open" },
  { line: "f f f f", title: "SB, folded to you", drill: "open" },
  { line: "f f f R f", title: "BB against a BTN raise", drill: "bb-defend" },
  { line: "f f R f f", title: "BB against a CO raise", drill: "bb-defend" },
  { line: "f f f f R", title: "BB against an SB raise", drill: "bb-defend" },
  { line: "f f f R", title: "SB against a BTN raise", drill: "vs-open" },
  { line: "f f R", title: "BTN against a CO raise", drill: "vs-open" },
  { line: "f f f R f R", title: "BTN facing a 3-bet from BB", drill: "vs-3bet" },
];
/** The same at a bigger table, where the first seats fold to them, and some that only such a table has. */
const spotsAt = (n) => n === 6 ? SPOTS : [
  ...SPOTS.map((x) => ({ ...x, line: `${"f ".repeat(n - 6)}${x.line}`.trim(), title: x.title.replace("UTG, first to act", "LJ, folded to you") })),
  { line: "", title: "UTG, first to act", drill: "open" },
  ...(n > 7 ? [{ line: "f", title: "UTG1, UTG has folded", drill: "open" }] : []),
  { line: `R ${"f ".repeat(n - 4)}`.trim(), title: "BTN against a UTG raise", drill: "vs-open" },
  { line: `c c c ${"f ".repeat(n - 6)}`.trim(), title: "BTN against 3 limpers", drill: "limpers" },
  { line: `R ${"f ".repeat(n - 5)}c f f`, title: "BB against a UTG raise and a call", drill: "squeeze" },
];

/** A hand worth thinking about: close decisions come up most, hopeless ones seldom. */
function dealHand(pf) {
  const reach = pf.seats[pf.seat].reach;
  const plays = (k) => (pf.grid[k] ? 1 - pf.grid[k][0] : 0);
  const w = pf.grid.map((q, k) => {
    if (!q || reach[k] < 0.05 || outOfOrder(pf, k) !== null) return 0;
    const near = [k - 1, k + 1, k - 13, k + 13].some((x) => x >= 0 && x < 169 && Math.abs(plays(x) - plays(k)) > 0.4);
    const mixed = Math.max(...q) < 0.9;
    return reach[k] * classSize(k) * (mixed ? 5 : near ? 4 : plays(k) > 0.5 ? 1.5 : 0.15);
  });
  const list = classCombos(roll(w));
  const [a, b] = COMBOS[list[Math.floor(Math.random() * list.length)]];
  return a > b ? [a, b] : [b, a];
}

let last = -1;
async function newSpot() {
  const only = onlySure();
  const seats = only ? 6 : await seatsFor();
  const all = spotsAt(seats).filter((x) => !only || sureLine(x.line.split(" ").filter(Boolean)));
  // The very first hands are ones nobody has raised yet: the easiest question to read off a table one has not seen before.
  const easy = store.all("sessions").some((s) => s.hands?.length) ? [] : all.filter((x) => !/[rac]/i.test(x.line));
  const list = easy.length > 1 ? easy : all;
  // Rare lines may be missing from a strategy file; then another spot takes its place.
  for (let n = 0; n < 8; n++) {
    let i = Math.floor(Math.random() * list.length);
    if (i === last) i = (i + 1) % list.length;
    try {
      const opt = preOpt(100, seats);
      const line = await lineOf(list[i].line, opt);
      const pf = await openingChart(line, opt);
      if (pf.over || !pf.known) continue;
      const d = await weigh(preflopDecision(pf, line, dealHand(pf), { title: list[i].title, drill: list[i].drill }), opt);
      if ((n < 6 || only) && doubtful(d)) continue; // nobody learns from an uncertain answer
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

/** The playable hand. Calls `onPlayed()` after each answer. */
function liveHand(onPlayed) {
  const el = h("section.hm-hand.split-side", { "aria-label": "A quick hand" });
  const after = h("div.hm-after", { hidden: true });
  let cur = null;
  let chosen = null;
  let count = 0;
  let changed = 0;
  // "Next hand" appears where the answers were, so the second half of a double tap must do nothing.
  // The first hand has nothing before it to tap twice.
  const quick = (e) => count > 0 && e.detail > 0 && performance.now() - changed < 300;
  let kept = null;
  let alive = true;
  let coach = null;
  async function next() {
    coach?.stop();
    coach = null;
    cur = null; // a key pressed while the next hand is dealt must not answer the last one again
    chosen = null;
    try {
      cur = await newSpot();
      cur.table = pokerTable(cur.d, { deal: true, num: unit().num }); // kept for the answer, so nothing on it moves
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
    onPlayed();
  }
  const more = (spot) => go("practice", { drill: spot.drill });
  function draw() {
    changed = performance.now();
    const { d, spot } = cur;
    const top = h("div.hm-top", h("h2", chosen === null ? "A quick hand" : GRADES[grade(d, chosen).grade].label), h("p", chosen === null ? `${spot.title}. ${d.toCall > 0 && d.history.some((x) => /raises/.test(x)) ? `${unit().say(d.toCall)} to call.` : `${unit().say(100)}, ${d.seats.length} players.`}` : `${spot.title}.`));
    if (chosen !== null) top.firstChild.className = toneOf(grade(d, chosen));
    top.setAttribute("role", "status");
    const table = cur.table;
    after.hidden = chosen === null;
    if (chosen === null) {
      fill(el, top, table, h("div.hm-dock", h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: (e) => !quick(e) && answer(i) }, unit().act(a), a.t === "c" && h("small", unit().say(d.toCall)))))), after);
      return;
    }
    // The reasons at once, then the tutor, as in practice (coach.js).
    const tutor = h("span.link-slot");
    const mine = cur;
    import("./coach.js").then((m) => {
      if (!alive || cur !== mine || chosen === null) return;
      coach?.stop();
      fill(tutor, (coach = m.coachPanel({ kind: "decision", decision: d, chosen }, { score: grade(d, chosen).score })).el);
    }).catch(() => {});
    const g = grade(d, chosen);
    if (!counts(g)) top.children[1].append(` ${unsureSay(g)} does not count.`);
    if (g.loss >= 0.005) top.children[1].append(` Your choice costs about ${unit().money ? unit().say(g.loss) : `${g.loss.toFixed(2)} bb`}.`);
    top.classList.add("land");
    fill(el, top, table, h("div.hm-dock", toldActs(d.acts, d.freq, { own: unit(), ev: settings().showEv && d.ev, chosen }), h("button.btn.main", { type: "button", onclick: (e) => !quick(e) && next() }, "Next hand")), after);
    fill(after, h("div.land", tutor, h("button.btn", { type: "button", onclick: () => more(spot) }, count > 2 ? "Keep going in practice" : "Practise this spot")));
  }
  const keys = (e) => {
    if (!cur || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,select,textarea,[role=dialog]")) return;
    if ((e.key === " " || e.key === "Enter") && e.target.closest?.("button,a,summary")) return;
    const i = +e.key - 1;
    if (chosen === null && i >= 0 && i < cur.d.acts.length) answer(i);
    else if (chosen !== null && (e.key === " " || e.key === "Enter")) next(), e.preventDefault();
  };
  addEventListener("keydown", keys);
  /** The table and the buttons have their places before there is a hand, so nothing moves when it comes. */
  const dealing = () => fill(el, h("div.hm-top", h("h2", "A quick hand"), chartWait("Dealing a hand")), h("div.felt", tableTop()), h("div.hm-dock", h("div.acts", { "aria-hidden": "true" }, h("i.act.empty"), h("i.act.empty"))));
  dealing();
  next();
  /** Amounts in the player's unit, once that has changed. The cards and the question stay. */
  let said = unit().say(1);
  const again = () => {
    if (said === unit().say(1) || !cur || chosen !== null) return;
    said = unit().say(1);
    cur.table = pokerTable(cur.d, { num: unit().num });
    draw();
  };
  return { el, again, stop: () => ((alive = false), coach?.stop(), removeEventListener("keydown", keys)) };
}

/** Something to do next: a drawing or a mark, what it is, and where it leads. The whole row is the button. */
const row = ({ art, title, text, go: onclick }) => h("li", h("button.hm-row", { type: "button", onclick },
  art instanceof Node ? art : h("span.hm-mark", icon(art)), h("span", h("b", title), h("span.soft", text)), icon("next")));

/** The one thing to start with: large, with its own picture and the page's only main button. */
const lead = ({ art, scene, title, text, label, go: onclick, skip }) => h("section.hm-lead", { "aria-label": "Start here" },
  h("div", h("h2", title), h("p.soft", text), h("div.hm-go", h("button.btn.main", { type: "button", onclick }, label), skip && h("button.btn.quiet", { type: "button", onclick: skip }, "Skip"))),
  h("div.hm-art", { "aria-hidden": "true" }, scene || art));

/** The player's end of a table with two cards on it. */
const ownTable = (cards) => h("span.pr-art", tableTop(), h("span.cards.mine", cards.map((c) => card(c))));
/** Hands as they lie: the ones that come back today, or a sample of what is asked. */
const waiting = (cards) => h("span.hm-due", cards.map((c) => cardRow(c)));

/** Hands per day over two weeks, today last. */
function fortnight(act) {
  const n = Array.from({ length: 14 }, (_, i) => act.days[act.back(13 - i)] || 0);
  const top = Math.max(...n, 1);
  return h("section.hm-chart", h("h2", "Last 14 days"), h("div.hm-days", { role: "img", "aria-label": `Spots per day in the last 14 days: ${n.join(", ")}` }, n.map((x) => h("i", { style: { height: pct(x / top) } }))),
    h("p.soft.num", `${sum(n)} spot${sum(n) === 1 ? "" : "s"}${act.streak > 1 ? `, ${act.streak} days in a row` : ""}`));
}

const DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
/** The ring is today's session, the one thing a day asks for. Hands beyond it are told in words. */
function head(s, hands) {
  const done = s.state === "done";
  const played = `${hands} spot${hands === 1 ? "" : "s"} today`;
  return h("header.hm-head", h("div", h("h1", "Today"), h("p.soft", DATE.format(new Date()))),
    // Before the session has begun the card below says all there is to say about it.
    s.state === "waiting" ? hands > 0 && h("div.hm-goal", h("span", h("span.soft", played))) : h("div.hm-goal", { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(s.size), "aria-valuenow": String(s.done), "aria-label": "Today's session" },
      h("span.num", h("b", done ? "Session done" : `${s.done} of ${s.size} spots`), h("span.soft", hands ? played : "Today's session")), ring(s.done / Math.max(1, s.size), done ? icon("check") : String(s.done), { cls: "goal" })));
}

/** What each entry of next.js looks like here. */
const MARK = { check: "goal", session: "practice", retest: "progress", plan: "goal", recall: "review", lesson: "learn", endless: "practice" };
const STEP_MARK = { lesson: "learn", study: "study", quiz: "tutor", review: "review" };
function dress(x, find, due) {
  const d = x.id === "plan" && find(x.drill);
  const art = d ? motif(d) : x.id === "plan" ? STEP_MARK[x.step?.kind] || "goal" : MARK[x.id];
  const scene = x.id === "session" && due.length ? waiting(due) : x.id === "check" ? waiting([[50, 45], [34, 33], [23, 18]]) : art instanceof Node ? null : ownTable([51, 47]);
  return { ...x, art, scene, go: x.open, ...(x.id === "check" && { skip: skipCheck }) };
}

/** Draws the left side. `quick`: what is known at once, before the week's plan has been looked up. */
async function plan(el, alive, quick, setup) {
  const up = await nextUp({ make: !quick });
  const [leaks, drills] = quick ? [] : await Promise.all([import("./leaks.js").catch(() => null), import("./drills.js").catch(() => null)]);
  if (!alive()) return;
  const act = leaks?.activity(store.all("sessions"), day);
  const cards = store.all("cards").filter((c) => c.due <= Date.now() && c.attempt?.c?.length === 2 && !noLonger(c.attempt) && (!onlySure() || drills?.isSure(c.attempt))).sort((a, b) => a.due - b.due).slice(0, 3).map((c) => c.attempt.c);
  const [first, ...rest] = up.list.map((x) => dress(x, (id) => id && drills?.DRILLS?.find((d) => d.id === id), cards));
  if (first.id === "session" && first.session.state === "waiting" && up.focus) first.text += ` This week's focus, ${up.focus.name}, is among them.`;
  // For a first visit the other ways in are named too, but only the check asks for attention.
  // How the player plays comes before anything else on a first visit; later it is one more card, and the day still leads.
  const played = store.all("sessions").some((x) => x.hands?.length);
  if (asking() && !played) return void fill(el, h("header.hm-head", h("div", h("h1", "Welcome"), h("p.soft", "Learn to play well, a few spots a day."))), setup(true));
  const own = !act?.today && !Object.keys(act?.days || {}).length && { art: "paste", title: "Your own hands", text: "Paste them from PokerStars or GGPoker, or describe a live one.", go: () => go("more", { page: "hands" }) };
  const sign = going();
  fill(el, head(up.session, act?.today ?? 0), asking() && setup(false), lead(first), h("h2.hm-also", "Also today"), h("ul.hm-list", rest.slice(0, 3).map(row), own && row(own)),
    sign && h("button.hm-going", { type: "button", onclick: () => go("progress") }, icon("progress"), h("span", { class: sign.tone }, sign.text), icon("next")),
    act && Object.keys(act.days).length > 0 && fortnight(act));
}

export function show(el, opt = {}) {
  if (opt.check) return check(el);
  let on = true;
  const today = h("div.hm-plan");
  let timer;
  let turn = 0;
  let card = null; // kept between drawings, so the answer stays where it was read
  const setup = (alone) => (card ??= setupCard({ alone, done: () => ((card = null), draw().then(() => scrollTo(0, 0))) }));
  const draw = (quick) => {
    const mine = ++turn;
    return plan(today, () => on && mine === turn, quick, setup).catch((e) => console.error(e)).then(() => {
      if (mine === turn || !today.querySelector(".waiting")) hand.el.style.display = "";
    });
  };
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 60);
  };
  const hand = liveHand(refresh);
  // The day comes first on the page. Until it is known its shape stands there, and the hand below waits, so that nothing is pushed down.
  fill(today, waitShape("Today", "Opening your day"));
  hand.el.style.display = "none";
  fill(el, h("div.hm.split", today, hand.el));
  // The session leads whatever the plan says, so it can stand there while the plan is being read.
  if (store.status.state !== "starting" && session().state !== "done") draw(true).then(() => on && draw());
  else draw();
  const off = store.watch(() => (refresh(), hand.again()));
  return () => {
    on = false;
    clearTimeout(timer);
    off();
    hand.stop();
  };
}

/** The starting check takes the whole screen, then hands over to Home. */
function check(el) {
  let stop = null;
  let gone = false;
  import("./check.js").then((m) => !gone && (stop = m.startCheck(el, () => go("home"))));
  return () => ((gone = true), stop?.());
}
