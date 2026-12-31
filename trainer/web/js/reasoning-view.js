// "Your reasons" in Progress: what reasoning.js found, with the player's own hands as proof.
import { h } from "./util.js";
import { PLAYS, kindSay, overall, proofSay } from "./reasoning.js";

/** The line on the closed row. */
export const reasoningSay = (r) => (r.lead ? r.lead.title : !r.given ? "Right play, wrong reason? Practice can check why you do it" : r.plays >= PLAYS ? overall(r)[0] : "Too few checked so far to say anything");

/** act: {example(answer, label) -> element, on: does Practice ask for reasons, start()} */
export function reasoningView(r, act) {
  const ask = !act.on && h("button.btn", { type: "button", onclick: act.start }, "Ask me why in Practice");
  if (!r.given) return h("div.stackv", h("p", "A right play for a wrong reason counts as right, and it can still cost you later. Practice can ask why before it shows the answer. Your reason is then checked against the solver's data, and what keeps going wrong shows here."), act.on ? h("p.soft", "It is on. No reason is stored yet.") : ask);
  const [first, ...rest] = overall(r);
  const one = (k) => h("div.stackv.pg-reason", h("p.pg-tag", { class: k.sure ? "sure" : "early" }, k.sure ? "A habit" : "Worth watching, not proven"), h("h3", k.title), h("p", k.truth), h("p", h("b", "Ask yourself: "), k.ask), h("p.soft", kindSay(k)),
    k.proof.length > 0 && h("details.pg-ways", h("summary", h("span", k.proof.length === 1 ? "One of your hands" : "Your hands")), k.proof.map((p) => h("div.stackv", act.example(p.a, proofSay(p)) || h("p", proofSay(p))))));
  return h("div.stackv", h("p", h("b", first), rest.length > 0 && ` ${rest.join(" ")}`),
    r.kinds.length ? r.kinds.slice(0, 3).map(one) : r.plays >= PLAYS && h("p", "No kind of wrong reason comes back often enough to name one."),
    h("p.soft", `Only reasons given before the answer and checked by the solver's data count.${r.open ? ` In ${r.open} of ${r.given} answers the data could not tell, so they count neither way.` : ""}`), ask);
}
