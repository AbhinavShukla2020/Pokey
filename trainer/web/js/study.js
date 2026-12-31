// Study: a front page (study-front.js), and behind it preflop charts, solved flops, multiway pots and the custom solver, with one switch between them.
import { h, fill } from "./util.js";
import { icon, part, unopened } from "./app.js";
import { pages } from "./pages.js";
import { seg } from "./study-kit.js";
import { isBeginner } from "./beginner.js";

const FRONT = "front";
const front = () => import("./study-front.js");
const MODES = {
  preflop: ["Preflop", () => import("./study-preflop.js")],
  flops: ["Solved flops", () => import("./study-flops.js")],
  multi: ["Multiway", () => import("./multiway-study.js")],
  solver: ["Custom solver", () => import("./study-solver.js")],
};
// What each page of the browser's history showed. Modes write their position into their entry,
// so going back lands on the same line and hand.
const visits = new Map();
let count = 0;
let last = { mode: FRONT };
// A reload keeps the history's entries but not what they stood for, so that is laid by for this tab. A page that holds more than plain values (a solve of the player's own) is left out and opens as the front page.
const LAID = "pokey-study-pages";
let base = null; // what the page before the first step inside Study showed
const plain = (x, deep = 0) => x === null || x === undefined || ["string", "number", "boolean"].includes(typeof x) || (deep < 6 && typeof x === "object" && (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype) && Object.values(x).every((y) => plain(y, deep + 1)));
function layBy() {
  try {
    if (base || visits.size) sessionStorage.setItem(LAID, JSON.stringify({ count, base: plain(base) ? base : null, visits: [...visits].filter(([, o]) => plain(o)) }));
  } catch { /* no storage: a reload begins at the front page */ }
}
try {
  const x = JSON.parse(sessionStorage.getItem(LAID));
  if (x) (count = x.count), (base = x.base), x.visits.forEach(([k, o]) => visits.set(k, o));
} catch { /* as above */ }
addEventListener("pagehide", layBy);
let whole = false; // in beginner mode: whether everything has been asked for, for this visit

/** opts: {mode: "preflop", line, players, stack} | {mode: "flops", id, steps, combo} | {mode: "solver", ...}, or nothing for the front page */
export async function show(el, opts = {}) {
  let leave = null;
  let run = 0;
  const title = h("div.title");
  const tabs = seg(Object.entries(MODES).map(([k, [t]]) => [k, t]), MODES[last.mode] ? last.mode : "preflop", (mode) => {
    const key = pg.now();
    const o = { mode };
    if (visits.has(key)) visits.set(key, o);
    else mark(o);
    draw(o);
  }, "Study mode");
  const body = h("div.study-body");
  const top = h("div.head", title, tabs);
  fill(el, top, body);
  // A new player sees the chart, the hand they tap and why. The rest is one tap away and stays once asked for (.bg-study in css/beginner.css).
  if (isBeginner()) {
    const words = h("p.soft.bg-how", "Every square is a hand, coloured by what to do with it. Tap one to see why.");
    const more = h("button.btn.small.bg-all", { type: "button", onclick: () => ((whole = !whole), turn()) });
    const turn = () => {
      el.classList.toggle("bg-study", !whole);
      more.textContent = whole ? "Show less" : "Show everything";
    };
    turn();
    fill(el, top, h("div.bg-top", words, more), body);
  }
  /** Names what is open, with a way back and what else can be done with it. On a phone it takes the place of the switch. */
  const head = (x) => {
    top.classList.toggle("inside", !!x);
    fill(title, x ? [h("button.btn.quiet.back", { type: "button", "aria-label": x.back, title: x.back, onclick: x.onBack }, icon("M14.5 5.5L8 12l6.5 6.5")), h("h1", x.title), x.tools] : [last.mode !== FRONT && h("button.btn.quiet.st-all", { type: "button", "aria-label": "All of Study", title: "All of Study", onclick: () => open(FRONT) }, icon("M14.5 5.5L8 12l6.5 6.5")), h("h1", "Study")]);
  };

  const off = () => {
    try {
      leave?.();
    } catch (e) {
      console.error(e);
    }
    leave = null;
  };
  async function draw(o) {
    const id = ++run;
    off();
    document.querySelectorAll("dialog[open]").forEach((d) => d.close()); // the back button leaves a dialog too: what stands in it is about the place before
    last = o;
    top.classList.toggle("front", o.mode === FRONT);
    if (o.mode !== FRONT) tabs.set(o.mode);
    head(null);
    const at = h("div");
    fill(body, at);
    try {
      const m = await part("study " + o.mode, o.mode === FRONT ? front : MODES[o.mode][1]);
      if (id !== run) return;
      const done = await m.show(at, o, { open, head: (x) => id === run && head(x) });
      if (id === run) leave = done;
      else done?.();
    } catch (e) {
      if (id !== run) return;
      console.error(e);
      unopened(at, e, "This could not be opened", () => draw(o));
    }
  }
  /** Go to another mode, or another place in this one, as a step the back button undoes. */
  function open(mode, more = {}) {
    if (!visits.has(pg.now())) root = base = last;
    const key = "s" + ++count;
    visits.set(key, { ...more, mode });
    if (visits.size > 40) visits.delete(visits.keys().next().value);
    pg.open(key);
  }
  /** The page of the history that is open now stands for `o`, so that coming back to it from another screen finds it again. */
  function mark(o) {
    const key = "s" + ++count;
    visits.set(key, o);
    try {
      history.replaceState({ page: key }, "", "#study");
    } catch { /* a sandboxed page may not touch history */ }
  }
  let root = last;
  const pg = pages("study", (key) => draw(visits.get(key) || root));
  const asked = opts.mode || opts.id || opts.line ? { ...opts, mode: MODES[opts.mode] ? opts.mode : opts.id ? "flops" : "preflop" } : null;
  // The tab leads to the front page; a new player sees the chart first (beginner.js). A step back from another screen finds what was open there.
  const here = asked || visits.get(pg.now()) || { mode: isBeginner() && !whole ? "preflop" : FRONT };
  root = (!asked && visits.has(pg.now()) && base) || here; // steps back beyond the first one inside Study lead to where they began
  // Called for from outside while a deeper page is open: that entry of the history now stands for what was asked.
  if (asked && visits.has(pg.now())) visits.set(pg.now(), asked);
  else if (asked) mark(asked);
  await draw(here);
  return () => {
    run++;
    el.classList.remove("bg-study");
    pg.stop();
    off();
  };
}
