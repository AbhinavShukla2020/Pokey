// What stands on a screen while something is on its way: its shape at once, and in plain words what is coming.
import { h, pct } from "./util.js";
import { coming, onComing } from "./engine.js";

/** The shape of a screen: its name, a line about what is coming and pale blocks where the content will be. */
export const waitShape = (name, text) => h("div.waiting", h("h1", name), h("p", { role: "status" }, text), h("div.shape", { "aria-hidden": "true" }, h("i.tall"), h("i"), h("i"), h("i")));

const mb = (b) => (b / 1048576).toFixed(1);
/** What the charts still need, in words; "" once they are here. Without a known size it does not guess one. */
export const chartWords = (c = coming) => (c.here ? "" : c.of ? `Loading the solver and its charts, ${mb(Math.min(c.bytes, c.of))} of ${mb(c.of)} MB. This is needed only once.` : "Loading the solver and its charts.");
const done = (c = coming) => (c.of ? Math.min(1, c.bytes / c.of) : 0);

/**
 * A line and a bar for a place that waits for the charts. While they are still loading it says how far they are, after a moment, so that
 * a quick start shows no figures; `text` is what follows then, or what is said at once when the charts are here.
 */
export function chartWait(text) {
  const p = h("p", text);
  const i = h("i");
  const bar = h("div.bar", { hidden: true }, i);
  const el = h("div.waitline", { role: "status" }, p, bar);
  if (coming.here) return el;
  let on = false;
  const draw = () => {
    if (on && !el.isConnected) return stop();
    if (coming.here) return stop(), (bar.hidden = true), void (p.textContent = text);
    if (!on) return;
    p.textContent = chartWords();
    bar.hidden = !coming.of;
    i.style.width = pct(done());
  };
  const stop = onComing(draw);
  setTimeout(() => ((on = true), draw()), 700);
  return el;
}
/** The same for a page that has not been drawn yet: a shape with that line. */
export const chartShape = (text) => h("div.waiting", chartWait(text), h("div.shape", { "aria-hidden": "true" }, h("i.tall"), h("i"), h("i")));

/** Something did not arrive. `again` tries once more. */
export const notHere = (title, text, again) => h("div.load", { role: "alert" }, h("h2", title), h("p", text), h("button.btn", { type: "button", onclick: again }, "Try again"));
