// The one place that says what gets a grade today, what does not, and why. Other pages link here and do not explain it again.
// The lists follow the switches in trust.js, so a part that is opened or closed there changes its line here by itself.
import { h } from "./util.js";
import { CHECKED_RAISES, SURE, aloneIn, lateOwn, lateState, openerShut, openersBy } from "./trust.js";

/** Turns and rivers of two players: [graded, not graded], each a name or "". */
function lateParts() {
  const names = { turn: "turns", open: "rivers with no bet to answer", facing: "rivers facing a bet" };
  const say = (l) => (l.length === 3 ? "turns and rivers" : l.map((p) => names[p]).join(" and "));
  const all = Object.keys(names);
  return [say(all.filter((p) => lateState(p) !== "off")), say(all.filter((p) => lateState(p) === "off"))];
}
const orOf = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} or ${l.at(-1)}` : l[0]);
const cap = (t) => t && t[0].toUpperCase() + t.slice(1);

/** {yes, more, no}: lists of [what, words]. Pure but for the switches; the tests hold it against what is dealt. */
export function gradedLists() {
  const [on, off] = lateParts();
  const [good, bad] = openersBy();
  const reraised = !aloneIn(["f", "f", "f", "r2.5", "f", "r10"]); // the button against a blind's 3-bet
  return {
    yes: [
      ["Before the flop, with about 100 big blinds", `Everybody folds to you, from the first seat to the button. Or you are in the big blind against one raise of ${orOf(CHECKED_RAISES)} big blinds.${reraised ? " Or you raised on the button and a blind raises again." : ""} How sure: each hand was worked out by itself with our own ranges, and another program mostly agrees. It is not tested yet against players with other ranges.`],
      good.length > 0 && ["The flop, with two players", `After a raise from ${orOf(good)} and a call from the big blind: bet or check, facing a bet, facing a check-raise, and draws. How sure: solved again with other good starting ranges, and nearly all grades stayed.`],
      (SURE.has("3bet-pots") || SURE.has("4bet-pots")) && ["The flop in 3-bet and 4-bet pots", "When a blind made the 3-bet, or when it is the cutoff against the button after a 4-bet. Only on some flops, where solves with several sets of starting ranges agree."],
      on && [`${cap(on)}, with two players`, lateOwn("turn") ? "The play itself." : "Only where solves with several sets of starting ranges agree."],
      ["How much you bet", "On some flops you hear that your size is a good one. We do not call a size wrong: we cannot tell that well enough. What counts is the choice to bet or raise."],
    ].filter(Boolean),
    more: ["Rivers with three or more players", "A few flops with three or more players, and there only big mistakes"],
    no: [
      off && [`${cap(off)}, with two players`, "We solved them again with other good starting ranges, and about 4 in 100 grades changed. We allow 1.5. They come back when they pass."],
      [`Before the flop: limpers or callers in the pot, blind against blind, the small blind first in, 4-bets, a raise in front of you when you are not in the big blind, and ${reraised ? "most other 3-bets" : "3-bets"}`, "We trained our solver again or asked others, and 4 to 9 in 100 grades changed."],
      ["Before the flop: the big blind against a raise of more than 3.5 big blinds", "The same test, and more than 6 in 100 changed. At a live 1/2 table most raises are that big."],
      ["Before the flop: a table of two to five, the first seats of a table of seven or eight, and stacks far from 100 big blinds", "Not checked well enough. Under about 65 or over 140 big blinds our charts are only a rough guide."],
      ["Before the flop: the big blind against a small raise of another size, such as 2.2 or 3.5 big blinds", `We checked the answers to ${orOf(CHECKED_RAISES).replace(" or ", " and ")} only.`],
      bad.length > 0 && [`The flop after a raise from ${orOf(bad)}`, "With other good starting ranges slightly too many grades changed. They come back when they pass."],
      openerShut("other") && ["The flop in other pots of two players, also when you act first after your raise", "Not checked, or the check failed."],
      ["Most flops and all turns with three or more players", "These solutions are too rough to call one play right or wrong."],
      ["Hands that are too close", "Where two plays are worth about the same, neither is called wrong."],
    ].filter(Boolean),
  };
}

export function gradedPage() {
  const { yes, more, no } = gradedLists();
  const [on] = lateParts();
  const list = (l) => h("ul", l.map(([a, b]) => h("li", h("b", `${a}. `), b)));
  return h("article.lesson",
    h("header", h("h1", "What gets a grade"), h("p.soft", "And what does not, and why")),
    h("p", "A wrong grade teaches you a wrong habit. So we grade only what we checked, and say here how well. Everything else you see without a verdict."),
    h("h2", "Graded today"), list(yes),
    h("h2", "Graded only if you ask for it"), h("p", "These are rougher, so Practice leaves them out until you turn on Every kind of spot in Settings."), h("ul", more.map((t) => h("li", t))),
    h("h2", "Not graded"), list(no),
    h("h2", "What you see there"), h("p", "You still see what the solver does, but no right or wrong. It counts for nothing: not for your score, and not as a weakness."), on ? null : h("p", "A hand you play on after the flop is such a case: the flop is graded, the turn and river are not."),
    h("p", "This leaves out much of a live 1/2 table: limped pots, and pots with several players. A good score here says nothing about how you play those."));
}

/** The way here, for a page on which somebody looks for something that is closed. */
export const gradedLink = (text = "What gets a grade, and what does not") => h("button.btn.quiet.small", { type: "button", onclick: () => import("./app.js").then((m) => m.go("more", { page: "graded" })) }, text);
