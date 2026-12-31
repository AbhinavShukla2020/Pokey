// "Remember from this flop": the short list under a stored flop in Study, and the way to a flop that looks alike. The sentences come from flop-notes.js.
import { fill, h } from "./util.js";
import { parse, prettyAll } from "./cards.js";
import { carefulOf, contrast, factsOf, notes } from "./flop-notes.js";
import { explainWords } from "./beginner-view.js";
import { unit } from "./setup.js";

const same = (a, b) => a.join() === b.join();
/** {at(steps, toLine)} -> the panel, the same element at every decision of the flop. Nothing is worked out before it is first asked for. compare(other flop or null, choose) opens both side by side, with `choose` the list of other flops as well. */
export function notesPanel(x, all, { compare }) {
  const el = h("section.fn", { "aria-label": "What to remember from this flop" });
  let started = null;
  let links = [];
  let now = [];
  let go = null;
  const mark = () => links.forEach(([b, steps]) => (b.hidden = same(steps, now)));
  const wait = () => fill(el, h("h3", "Remember from this flop"), h("p.soft", { role: "status" }, "Working it out"));
  async function work() {
    wait();
    try {
      const f = await factsOf(x, all);
      if (!f) return fill(el);
      links = [];
      const list = notes(f).map((n) => {
        const see = h("button.btn.quiet.small", { type: "button", "aria-label": `See it in the chart: ${n.head}`, onclick: () => { go?.(n.steps); el.closest(".wk")?.querySelector(".wk-main")?.scrollIntoView({ block: "nearest" }); } }, "See it");
        links.push([see, n.steps]);
        return h("li", { "data-id": n.id }, h("div.fn-head", h("h4", unit().text(n.head)), see), n.text && h("p", unit().text(n.text)),
          n.rows && h("dl.fn-rows", n.rows.map(([t, l]) => h("div", h("dt", t), h("dd", l)))), h("p.soft.small.num", unit().text(n.figures)));
      });
      const y = contrast(x, all);
      const careful = carefulOf(x);
      fill(el, h("h3", "Remember from this flop"), h("ol.fn-list", list),
        h("div.fn-pair", h("p", y ? `${prettyAll(parse(y.board))} looks much like this flop, but ${f.names[0]} plays it differently. Seeing both teaches more than either alone.` : "See this flop next to another one to find out what makes the difference."),
          h("div.wrap", y && h("button.btn.small", { type: "button", onclick: () => compare(y) }, `Compare with ${prettyAll(parse(y.board))}`), h("button.btn.small", { type: "button", onclick: () => compare(y, true) }, y ? "Another flop, seat or open size" : "Compare two flops"))),
        careful && h("p.soft.small", careful));
      explainWords([...el.querySelectorAll("p,dd")]);
      mark();
    } catch (e) {
      console.error(e);
      started = null;
      fill(el, h("h3", "Remember from this flop"), h("p.soft", "This could not be worked out."), h("button.btn.small", { type: "button", onclick: () => (started = work()) }, "Try again"));
    }
  }
  return { at(steps, toLine) {
    [now, go] = [steps, toLine];
    started ??= work();
    mark();
    return el;
  } };
}
