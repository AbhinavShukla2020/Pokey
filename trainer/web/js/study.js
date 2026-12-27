// Study: preflop charts, solved flops, multiway pots and the custom solver behind one switch.
import { h, fill } from "./util.js";
import { icon } from "./app.js";
import { pages } from "./pages.js";
import { seg } from "./study-kit.js";
import { isBeginner } from "./beginner.js";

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
let last = { mode: "preflop" };
let whole = false; // in beginner mode: whether everything has been asked for, for this visit

/** opts: {mode: "preflop", line, players, stack} | {mode: "flops", id, steps, combo} | {mode: "solver", ...} */
export async function show(el, opts = {}) {
  let leave = null;
  let run = 0;
  const title = h("div.title");
  const tabs = seg(Object.entries(MODES).map(([k, [t]]) => [k, t]), last.mode, (mode) => {
    const key = pg.now();
    const o = { mode };
    if (visits.has(key)) visits.set(key, o);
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
    fill(title, x ? [h("button.btn.quiet.back", { type: "button", "aria-label": x.back, title: x.back, onclick: x.onBack }, icon("M14.5 5.5L8 12l6.5 6.5")), h("h1", x.title), x.tools] : h("h1", "Study"));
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
    last = o;
    tabs.set(o.mode);
    head(null);
    const at = h("div");
    fill(body, at);
    try {
      const m = await MODES[o.mode][1]();
      if (id !== run) return;
      const done = await m.show(at, o, { open, head: (x) => id === run && head(x) });
      if (id === run) leave = done;
      else done?.();
    } catch (e) {
      if (id !== run) return;
      console.error(e);
      fill(at, h("div.load", h("h2", "This could not be opened"), h("p", String(e.message || e)), h("button.btn", { onclick: () => draw(o) }, "Try again")));
    }
  }
  /** Go to another mode, or another place in this one, as a step the back button undoes. */
  function open(mode, more = {}) {
    if (!visits.has(pg.now())) root = last;
    const key = "s" + ++count;
    visits.set(key, { ...more, mode });
    if (visits.size > 40) visits.delete(visits.keys().next().value);
    pg.open(key);
  }
  let root = last;
  const pg = pages("study", (key) => draw(visits.get(key) || root));
  const asked = opts.mode || opts.id || opts.line ? { ...opts, mode: MODES[opts.mode] ? opts.mode : opts.id ? "flops" : "preflop" } : null;
  root = asked || last;
  // Called for from outside while a deeper page is open: that entry of the history now stands for what was asked.
  if (asked && visits.has(pg.now())) visits.set(pg.now(), asked);
  await draw(asked || visits.get(pg.now()) || last);
  return () => {
    run++;
    el.classList.remove("bg-study");
    pg.stop();
    off();
  };
}
