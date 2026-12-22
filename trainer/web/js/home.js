// Home: one hand to play at once, and what to do next.
import { h, fill, bb, day, draw as roll, pct, sum, uid } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { classCombos, classSize, className, classOf, COMBOS } from "./cards.js";
import { preflop } from "./engine.js";
import { GRADES, actColor, actLabel, attempt, grade, preflopDecision } from "./model.js";
import { pokerTable, toldActs } from "./table.js";
import { motif, ring } from "./motif.js";
import { lineOf } from "./lesson-live.js";
import { nextLesson, stopped } from "./learn.js";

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

/** A hand worth thinking about: close decisions come up most, hopeless ones seldom. */
function dealHand(pf) {
  const reach = pf.seats[pf.seat].reach;
  const plays = (k) => (pf.grid[k] ? 1 - pf.grid[k][0] : 0);
  const w = pf.grid.map((q, k) => {
    if (!q || reach[k] < 0.05) return 0;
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
  // Rare lines may be missing from a strategy file; then another spot takes its place.
  for (let n = 0; n < 8; n++) {
    let i = Math.floor(Math.random() * SPOTS.length);
    if (i === last) i = (i + 1) % SPOTS.length;
    try {
      const line = await lineOf(SPOTS[i].line);
      const pf = await preflop(line);
      if (pf.over || !pf.known) continue;
      last = i;
      return { spot: SPOTS[i], d: preflopDecision(pf, line, dealHand(pf), { title: SPOTS[i].title, drill: SPOTS[i].drill }) };
    } catch (e) {
      if (n > 5) throw e;
    }
  }
  throw new Error("No preflop spot could be read.");
}

/** What the solver does with this hand, in one sentence. */
function solverSay(d) {
  const parts = d.acts.map((a, i) => [a, d.freq[i]]).filter((x) => x[1] >= 0.02).sort((x, y) => y[1] - x[1]);
  const word = (a) => ({ f: "folds", x: "checks", c: "calls", r: a.allin ? "goes all-in" : `raises to ${bb(a.to)}`, b: "bets" })[a.t];
  const name = className(classOf(...d.hero.cards));
  if (parts.length === 1 || parts[0][1] > 0.975) return `With ${name} here the solver always ${word(parts[0][0])}.`.replace("always", parts[0][1] > 0.995 ? "always" : "nearly always");
  return `With ${name} here the solver ${parts.map(([a, f]) => `${word(a)} (${pct(f)})`).join(" or ")}.`;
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
  const el = h("section.hm-hand", { "aria-label": "A hand to play" });
  const after = h("section.hm-after", { "aria-label": "What the solver does", hidden: true });
  let cur = null;
  let chosen = null;
  let count = 0;
  let changed = 0;
  // "Next hand" appears where the answers were, so the second half of a double tap must do nothing.
  const quick = (e) => e.detail > 0 && performance.now() - changed < 300;
  let session = null;
  let alive = true;
  async function next() {
    chosen = null;
    try {
      cur = await newSpot();
      cur.table = pokerTable(cur.d, { deal: true }); // kept for the answer, so nothing on it moves
      if (alive) draw();
    } catch (e) {
      console.warn(e);
      if (alive) fill(el, h("div.load", h("h2", "The solver could not start"), h("p", "Check your connection and reload the page. Your history is safe."), h("button.btn", { type: "button", onclick: () => location.reload() }, "Reload")));
    }
  }
  function answer(i) {
    if (!cur || chosen !== null) return;
    chosen = i;
    count++;
    const a = attempt(cur.d, i);
    session ??= { id: uid(), start: Date.now(), hands: [] };
    if (session.hands.length >= 100) session = { id: uid(), start: Date.now(), hands: [] };
    session.hands.push(a);
    store.put("sessions", session.id, { start: session.start, drill: cur.d.drill, mode: "home", hands: session.hands });
    if (grade(cur.d, i).score < 60) review(a);
    draw();
    onPlayed();
  }
  const more = () => go("practice", { drill: cur.spot.drill });
  function draw() {
    changed = performance.now();
    const { d, spot } = cur;
    const top = h("div.hm-top", h("h1", chosen === null ? "Your turn" : GRADES[grade(d, chosen).grade].label), h("p", chosen === null ? `${spot.title}. ${d.toCall > 0 && d.history.some((x) => /raises/.test(x)) ? `${bb(d.toCall)} bb to call.` : "100 bb, 6 players."}` : `${spot.title}.`));
    top.append(goalRing());
    if (chosen !== null) top.firstChild.className = grade(d, chosen).score >= 100 ? "ok" : grade(d, chosen).score >= 60 ? "warn" : "bad";
    top.setAttribute("role", "status");
    const table = cur.table;
    after.hidden = chosen === null;
    if (chosen === null) {
      fill(el, top, table, h("div.hm-dock", h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: (e) => !quick(e) && answer(i) }, actLabel(a), a.t === "c" && h("small", `${bb(d.toCall)} bb`))))));
      return;
    }
    const tutor = h("span.link-slot");
    import("./tutor.js").then((m) => fill(tutor, m.tutorButton({ kind: "decision", decision: d, chosen }, "Ask the tutor"))).catch(() => {});
    const g = grade(d, chosen);
    if (g.loss >= 0.005) top.children[1].append(` Your choice costs about ${g.loss.toFixed(2)} bb.`);
    top.classList.add("land");
    fill(el, top, table, h("div.hm-dock", toldActs(d.acts, d.freq, { ev: settings().showEv && d.ev, chosen }), h("button.btn.main", { type: "button", onclick: (e) => !quick(e) && next() }, "Next hand")));
    fill(after, h("div.land", h("p.hm-say", solverSay(d)), h("div.hm-two", h("button.btn", { type: "button", onclick: more }, count > 2 ? "Keep going in practice" : "Practise this spot"), tutor)));
  }
  const keys = (e) => {
    if (!cur || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,select,textarea,button,a,[role=dialog]")) return;
    const i = +e.key - 1;
    if (chosen === null && i >= 0 && i < cur.d.acts.length) answer(i);
    else if (chosen !== null && (e.key === " " || e.key === "Enter")) next(), e.preventDefault();
  };
  addEventListener("keydown", keys);
  fill(el, h("div.load", h("p", "Dealing a hand.")));
  next();
  return { el, after, stop: () => ((alive = false), removeEventListener("keydown", keys)) };
}

/** Something to do next: a drawing or a mark, what it is, and where it leads. The whole card is the button. */
const row = (mark, title, text, label, onclick) => h("li", h("button.hm-card", { type: "button", onclick },
  mark instanceof Node ? mark : h("span.hm-mark", icon(mark)), h("span", h("b", title), h("span.soft", text), h("span.hm-go", label, icon("next")))));

/** Today's answers against the daily goal, small, for the head of the page on a phone. */
function goalRing() {
  const today = store.all("sessions").flatMap((s) => s.hands || []).filter((x) => day(x.t) === day()).length;
  const goal = Math.max(1, +settings().dailyGoal || 30);
  return ring(today / goal, today >= goal ? icon("check") : String(today), { cls: "goal", label: `${today} of ${goal} hands today` });
}

/** Hands per day over two weeks, today last. */
function fortnight(act) {
  const n = Array.from({ length: 14 }, (_, i) => act.days[act.back(13 - i)] || 0);
  const top = Math.max(...n, 1);
  return h("div.hm-chart", h("div.hm-days", { role: "img", "aria-label": `Hands per day in the last 14 days: ${n.join(", ")}` }, n.map((x) => h("i", { style: { height: pct(x / top) } }))),
    h("p.soft", h("span", "Last 14 days"), h("span.num", `${sum(n)} hand${sum(n) === 1 ? "" : "s"}`)));
}

async function nextUp(el, alive) {
  const sessions = store.all("sessions");
  const answers = sum(sessions.map((s) => s.hands?.length || 0));
  const lesson = nextLesson();
  const learn = lesson && row("learn", lesson.name, `Next lesson. ${stopped(lesson.sum)}`, "Read", () => go("learn", { lesson: lesson.id }));
  if (!answers) {
    fill(el, h("h2", "New here?"), h("p", "Pick what you would do with the hand on the table. You see at once what the solver does with it, and how often."),
      h("ul.hm-list", learn, row(motif({ id: "vs-cbet" }), "Practice", "Endless hands from one kind of spot, graded as you go.", "Start", () => go("practice")), row("paste", "Your own hands", "Paste hands from PokerStars or GGPoker and compare your play.", "Paste", () => go("more", { page: "hands" }))),
      h("p.soft", "After a few dozen hands this page shows your progress and your most costly habit."));
    return;
  }
  const [leaks, drills] = await Promise.all([import("./leaks.js").catch(() => null), import("./drills.js").catch(() => null)]);
  if (!alive()) return;
  const act = leaks?.activity(sessions, day);
  const goal = Math.max(1, +settings().dailyGoal || 30);
  const today = act?.today ?? 0;
  const known = (id) => drills?.DRILLS?.find((d) => d.id === id);
  const due = store.all("cards").filter((c) => c.due <= Date.now()).length;
  const leak = leaks?.analyse(sessions).leaks[0];
  const before = [...sessions].filter((s) => s.mode !== "home" && s.drill && s.drill !== "home").sort((a, b) => b.start - a.start)[0];
  const resume = before && known(before.drill);
  fill(el,
    h("div.hm-today", h("div", { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(goal), "aria-valuenow": String(Math.min(goal, today)), "aria-label": "Hands today" }, ring(today / goal, String(today), { cls: "goal" })),
      h("div", h("h2", today >= goal ? "Goal reached today" : "Today"), h("p.soft.num", `${today} of ${goal} hands`), act?.streak > 1 && h("p.soft.num", `${act.streak} days in a row`))),
    act && fortnight(act),
    h("ul.hm-list",
      due > 0 && row("review", due === 1 ? "1 hand to review" : `${due} hands to review`, "Spots you missed, due again now.", "Review", () => go("practice", { mode: "review" })),
      leak && row(known(leak.drill) ? motif(known(leak.drill)) : "leak", leak.title, leak.detail, known(leak.drill) ? "Work on it" : "See why", () => (known(leak.drill) ? go("practice", { drill: leak.drill }) : go("progress"))),
      resume && resume.id !== leak?.drill && row(motif(resume), resume.name, `Your last drill, ${before.hands.length} hand${before.hands.length === 1 ? "" : "s"}.`, "Continue", () => go("practice", { drill: resume.id })),
      learn),
    !leak && h("p.soft", "No clear leak yet. A few more hands will tell."));
}

export function show(el) {
  let on = true;
  const side = h("aside.next-up", { "aria-label": "What to do next" });
  let timer;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(() => nextUp(side, () => on).catch((e) => console.error(e)), 60);
  };
  const hand = liveHand(refresh);
  fill(el, h("div.hm.split", hand.el, h("div.split-side", hand.after, side)));
  nextUp(side, () => on).catch((e) => console.error(e));
  const off = store.watch(refresh);
  return () => {
    on = false;
    clearTimeout(timer);
    off();
    hand.stop();
  };
}
