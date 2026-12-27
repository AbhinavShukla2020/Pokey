// Where Practice and Study meet the playbook (playbook.js): what an answer has to do with a plan of the player's, and the button that makes a plan
// from the spot on the screen. Whether the plan was followed and whether the play was right are two things, and are said as two.
import { h, toast } from "./util.js";
import { go } from "./app.js";
import { unit } from "./setup.js";
import { besideThePlan, planFrom, planSay, plansFor, spotOf, studySpot, uidOf } from "./playbook.js";

const view = () => import("./playbook-view.js");
const lost = () => toast("That could not be loaded. Check the connection.");
/** Under an answer after the flop: what the player's plan has to do with it. Nothing where there is no plan. */
export function planNote(e) {
  if (!e.d.street || e.d.proxy) return null;
  const x = besideThePlan(e, undefined, (a, o) => unit().act(a, o));
  if (!x) return null;
  return h("div.pr-plan", { "data-did": String(x.did) }, h("p", h("b", x.did ? "You followed your plan." : "You left your plan."), ` ${x.text}`), h("button.link", { type: "button", onclick: () => go("playbook", { plan: uidOf(x.plan) }) }, planSay(x.plan)));
}

/** "Make a plan" for a spot, or the way to the plan there is. `spot()` gives what spotOf() gives, or a promise of it. */
export function planLink(spot, cls = "") {
  return h("button.btn.small" + cls, { type: "button", onclick: async () => {
    try {
      const s = await spot();
      if (!s) return toast("There is no plan to be made for this spot.");
      const [p] = plansFor(s);
      p ? go("playbook", { plan: uidOf(p) }) : (await view()).openForm(planFrom(s));
    } catch (e) {
      console.error(e);
      lost();
    }
  } }, "Plan for this spot");
}
/** The spot of a place in a solved tree in Study. `x`: {line, seats, players} of its flop. */
export async function spotAt(tree, x, v, steps) {
  const past = [];
  for (let i = 0; i < steps.length; i++) {
    if (typeof steps[i] !== "number") continue;
    const n = await tree.node(steps.slice(0, i));
    past.push({ p: n.player, street: n.street, a: n.acts[steps[i]] });
  }
  return studySpot(x, past, v);
}
/** The look-up over the page. */
export const lookUpNow = (o) => view().then((m) => m.openBook(o), lost);
