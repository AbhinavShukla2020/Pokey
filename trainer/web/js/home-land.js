// Home for somebody who opens the app for the first time: the game itself, then what it can do, shown with the app's own spots, charts and
// words. Nothing here is made up: the hand and its charts come from first-spots.js, the reasons from the solver as soon as it is here.
import { h, fill, pct } from "./util.js";
import { go } from "./app.js";
import { parse, className, classOf } from "./cards.js";
import { card, pokerTable, toldActs } from "./table.js";
import { rangeGrid, preflopCells } from "./grid.js";
import { actColor, preflopMix } from "./model.js";
import { becausePre, meetPre } from "./preflop-why.js";
import { suggestions } from "./tutor-facts.js";
import { STEPS } from "./review-cards.js";
import { chartWait } from "./waiting.js";
import { asking, full, setupCard, textOf, unit } from "./setup.js";
import { clothOf, still } from "./chart-cloth.js";
import { early, liveHand } from "./home-hand.js";
import { FIRST, chartOf } from "./first-spots.js";
import { turnedSay } from "./close-opens.js";

const HAND = parse("JsTh");
/** The show: one hand from two seats, because where one sits decides it. */
const SCENES = [["f f f", "You're on the button, everyone folded"], ["", "Same cards, but you're first to act"], ["f f f", "You're on the button, everyone folded"]];

/** Waits that stand still while nobody can see the page or the thing they belong to. */
function clock(el) {
  let seen = true;
  let job = null; // {left, from, id, done}
  const runs = () => seen && !document.hidden;
  const go = () => {
    if (!job || job.id || !runs()) return;
    job.from = performance.now();
    job.id = setTimeout(() => {
      const { done } = job;
      job = null;
      done();
    }, job.left);
  };
  const hold = () => {
    if (!job?.id) return;
    clearTimeout(job.id);
    job.id = 0;
    job.left = Math.max(0, job.left - (performance.now() - job.from));
  };
  const turn = () => (runs() ? go() : hold());
  const eye = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), turn()), { threshold: 0.2 });
  eye.observe(el);
  document.addEventListener("visibilitychange", turn);
  return {
    wait: (ms) => new Promise((done) => ((job = { left: ms, id: 0, done }), go())),
    stop: () => (hold(), (job = null), eye.disconnect(), document.removeEventListener("visibilitychange", turn)),
  };
}

/** Counts the figure in `el` up to `to` (a share). */
function count(el, to, ms = 520) {
  if (still() || to < 0.01) return void (el.textContent = pct(to));
  const from = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - from) / ms);
    el.textContent = pct(to * (1 - (1 - t) ** 3));
    if (t < 1 && el.isConnected) requestAnimationFrame(step);
  };
  step(from);
}

/** How long a question of the show stands before it answers itself: the first one long enough to read the page and tap. */
const [READ, SEEN] = [6000, 3000];

/** The first screen: the hand in the show can be answered as long as the show has not done it, and the button deals another one at any time. */
function hero(onPlay, ask) {
  const spots = new Map([["f f f", early("f f f", HAND)], ["", early("", HAND)]]);
  const hand = liveHand(() => {}, { wait: true, ask });
  const cap = h("p.ld-cap");
  const button = h("button.btn.main.ld-play", { type: "button", onclick: () => play() }, "Deal me a hand");
  const el = h("section.ld-hero", { "aria-label": "Play a hand" },
    h("div.ld-words", h("h1", "Would you play this hand?"), h("p", "Tap your answer. Then the solver, a program that works out the best play, shows its own and why.")), hand.el, button);
  const time = clock(el);
  let cloth = null;
  let on = true;
  let now = null; // the scene on the table: {line, text, lit, light()}
  function scene([line, text], moves = true) {
    const mine = (now = { line, text, lit: false });
    const { d } = spots.get(line);
    const table = pokerTable(d, { deal: moves, num: unit().num });
    fill(table.querySelector(".seat.hero .plate"), h("b", "You")); // the seats' names can wait until a hand is played
    const asks = h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: () => play(spots.get(line), i) }, full(a))));
    cloth?.stop();
    fill(hand.el, table, h("div.hm-dock", cap, asks));
    fill(cap, text);
    cloth = clothOf(table, d);
    now.light = () => {
      mine.lit = true;
      mine.at = performance.now();
      const told = toldActs(d.acts, d.freq, { own: { ...unit(), act: full } });
      told.classList.add("lit");
      asks.replaceWith(told);
      told.children[d.freq.indexOf(Math.max(...d.freq))].classList.add("best");
      if (!d.freq.words) told.querySelectorAll("b").forEach((b, i) => count(b, d.freq[i]));
      cloth?.light();
    };
  }
  (async () => {
    for (const s of still() ? SCENES.slice(0, 1) : SCENES) {
      scene(s);
      await time.wait(s === SCENES[0] ? READ : SEEN);
      if (!on) return;
      now.light();
      if (s === SCENES.at(-1) || still()) return;
      await time.wait(4200);
      if (!on) return;
    }
  })();
  /** The amounts in the player's own unit, once that has been chosen further down the page. */
  let said = unit().say(1);
  const again = () => {
    if (!on) return hand.again();
    if (said === unit().say(1) || !now) return;
    said = unit().say(1);
    const { lit, line, text } = now;
    scene([line, text], false);
    if (lit) now.light();
  };
  /** `spot` and `i`: the hand of the show, answered. Without them a new one is dealt. */
  function play(spot, i) {
    if (!on) return;
    on = false;
    onPlay();
    time.stop();
    cloth?.stop();
    const swap = () => {
      el.classList.add("playing");
      button.remove();
      spot ? hand.take(spot, i) : hand.play();
    };
    // The table moves to its new place where the browser can do that by itself.
    if (document.startViewTransition && !still()) document.startViewTransition(swap).ready.catch(() => {});
    else swap();
    if (scrollY > 0) scrollTo(0, 0);
  }
  // A tap on the table deals too, once the answer is out. Before that, and right after, it was meant for an answer.
  hand.el.addEventListener("click", (e) => !e.target.closest("button") && now?.lit && performance.now() - now.at > 700 && play());
  // The cards lean towards the pointer.
  let lean = 0;
  const tilt = (e) => {
    if (e.pointerType !== "mouse" || lean || still()) return;
    lean = requestAnimationFrame(() => {
      lean = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--tx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      el.style.setProperty("--ty", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
  };
  el.addEventListener("pointermove", tilt);
  return { el, again, spot: spots.get("f f f"), stop: () => ((on = false), time.stop(), cloth?.stop(), cancelAnimationFrame(lean), hand.stop()) };
}

const part = (cls, title, text, ...show) => h("section.ld-part", { class: cls }, h("div.ld-say", h("h2", title), h("p", text)), h("div.ld-show", show));

/** Why: the reasons for the hand above, worked out by the solver here and now. */
function reasons(spot) {
  const out = h("div.ld-why", chartWait("The solver is working it out"));
  const { d } = spot;
  const name = className(classOf(...d.hero.cards));
  spot.solver().then(() => meetPre(d)).then(() => {
    const b = becausePre(d);
    const r = d.meet?.raise;
    if (!b || r?.eq == null) throw new Error("no reasons");
    const bar = (label, share, mark, note) => h("div.ld-bar", h("span", label), h("b.num", pct(share)), h("i", h("i", { style: { "--f": share.toFixed(3) } }), mark && h("em", { style: { "--at": pct(mark, 1) } }, note)));
    fill(out, h("div.ld-bars", bar("Everyone folds to your raise", r.fold, r.need, `${pct(r.need)} would pay by itself`), bar(`${name}'s equity when somebody goes on`, r.eq)),
      h("p.ld-lead", textOf(d)(b.lead)), b.tips[0] && h("p.ld-tip", h("b", "Remember: "), textOf(d)(b.tips[0][1])));
    out.classList.add("here");
  }).catch(() => fill(out, h("p.soft", "The reasons did not arrive this time. They stand under every hand you play.")));
  return part("lp-why", "A reason with every answer", "Not only what to do, but what makes it right, in words you can take to the table.", out);
}

/** Study: the chart of three seats, which grows as fewer players are left to act. */
function charts() {
  const seats = [["", "UTG"], ["f f", "CO"], ["f f f", "BTN"]].map(([line, name]) => ({ name, pf: chartOf(FIRST.find((x) => x.line === line)) }));
  let at = 0;
  const cells = (k) => preflopCells(seats[at].pf)(k);
  const said = ({ name, pf }, k) => (pf.grid[k].words ? `${className(k)} from ${name}: ${turnedSay(pf.measured[k]).replace(/^A/, "a")}` : `${className(k)} from ${name}: raise ${pct(pf.grid[k][1])} of the time.`);
  const share = h("b.num");
  const note = h("p.soft", { role: "status" });
  const grid = rangeGrid({ cells, tips: false, label: "Hands to raise", onPick: (k) => fill(note, said(seats[at], k)) });
  [...grid.children].forEach((b, i) => b.style.setProperty("--w", Math.floor(i / 13) + (i % 13)));
  const pick = h("div.seg", { role: "group", "aria-label": "Seat" }, seats.map((s, i) => h("button", { type: "button", "aria-pressed": String(!i), onclick: () => show(i) }, s.name)));
  function show(i) {
    at = i;
    [...pick.children].forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    grid.mark(null);
    grid.classList.remove("wave");
    void grid.offsetWidth; // the wave starts over
    grid.classList.add("wave");
    count(share, preflopMix(seats[i].pf).mix[1]);
    fill(note, "Tap a hand to see how often it raises.");
  }
  const el = part("lp-charts", "See the whole chart", "The closer you sit to the button, the more hands you can open. Change the seat and watch the chart grow.",
    h("div.ld-seat", pick, h("p", share, " of hands raise")), grid, h("div.ld-under", note, h("button.btn.quiet", { type: "button", onclick: () => go("study") }, "Open Study")));
  el.enter = () => show(0);
  fill(share, pct(preflopMix(seats[0].pf).mix[1]));
  return el;
}

/** The tutor: the questions the app itself would offer under this hand. */
function tutor(spot) {
  const ctx = { kind: "decision", decision: spot.d, chosen: 1 };
  const list = h("div.ld-asks");
  const el = part("lp-tutor", "Ask the tutor anything", "Claude talks the hand through with you, and it has the solver's numbers in front of it. Ask about this hand, or bring one you played last night.", list,
    h("button.btn", { type: "button", onclick: () => go("tutor") }, "Bring a hand you played"));
  spot.solver().catch(() => {}).then(() => {
    let l = [];
    try {
      l = suggestions(ctx).filter((q) => !/drill/i.test(q)).slice(0, 3);
    } catch { /* the button is enough */ }
    fill(list, l.map((q, i) => h("button.ld-ask", { type: "button", style: { "--i": i }, onclick: () => go("tutor", { ctx, ask: q }) }, textOf(spot.d)(q))));
  });
  return el;
}

/** What was missed comes back: the real steps of review-cards.js. */
function returns() {
  const say = (n) => (n === 1 ? "Tomorrow" : n === 7 ? "A week later" : `${n} days later`);
  const el = part("lp-back", "What you miss comes back", "A hand you get wrong returns the next day. Every right answer sends it further away, until it is yours. Progress shows what still costs you most.",
    h("ol.ld-back", STEPS.map((n, i) => h("li", { style: { "--i": i } }, h("span.ld-pair", { "aria-hidden": "true" }, HAND.map((c) => card(c, { small: true }))), h("span", say(n)))), h("li.done", { style: { "--i": STEPS.length } }, h("span.ld-pair", { "aria-hidden": "true" }, "\u2713"), h("span", "Yours"))));
  return el;
}

/** Draws the page. `onPlay()` when the first hand is begun, `onSet()` once the player has said how they play. */
export function landing(el, { onPlay, onSet }) {
  const game = h("section.ld-part.lp-game", setupCard({ alone: true, done: onSet }));
  // One hand first. How they play is asked before the second, in its place, unless it has been said further down.
  const top = hero(onPlay, (go) => asking() && (game.remove(), setupCard({ alone: true, quick: true, done: go })));
  const parts = [reasons(top.spot), charts(), tutor(top.spot), returns(), game];
  fill(el, h("div.ld", top.el, parts));
  const eye = new IntersectionObserver((l) => l.forEach((e) => {
    if (!e.isIntersecting) return;
    eye.unobserve(e.target);
    e.target.classList.add("in");
    e.target.enter?.();
  }), { threshold: 0.25 });
  if (still()) parts.forEach((p) => (p.classList.add("in"), p.enter?.()));
  else parts.forEach((p) => eye.observe(p));
  return { again: top.again, stop: () => (eye.disconnect(), top.stop()) };
}
