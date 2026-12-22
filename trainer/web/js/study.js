// Study: preflop charts, solved flops and the custom solver behind one switch.
import { h, fill } from "./util.js";
import { pages } from "./pages.js";
import { seg } from "./study-kit.js";

const MODES = {
  preflop: ["Preflop", () => import("./study-preflop.js")],
  flops: ["Solved flops", () => import("./study-flops.js")],
  solver: ["Custom solver", () => import("./study-solver.js")],
};
// What each page of the browser's history showed. Modes write their position into their entry,
// so going back lands on the same line and hand.
const visits = new Map();
let count = 0;
let last = { mode: "preflop" };

/** opts: {mode: "preflop", line, players, stack} | {mode: "flops", id, steps, combo} | {mode: "solver", ...} */
export async function show(el, opts = {}) {
  let leave = null;
  let run = 0;
  const tabs = seg(Object.entries(MODES).map(([k, [t]]) => [k, t]), last.mode, (mode) => {
    const key = pg.now();
    const o = { mode };
    if (visits.has(key)) visits.set(key, o);
    draw(o);
  }, "Study mode");
  const body = h("div.study-body");
  fill(el, h("div.head", h("h1", "Study"), tabs), body);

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
    const at = h("div");
    fill(body, at);
    try {
      const m = await MODES[o.mode][1]();
      if (id !== run) return;
      const done = await m.show(at, o, { open });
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
  await draw(asked || visits.get(pg.now()) || last);
  return () => {
    run++;
    pg.stop();
    off();
  };
}
