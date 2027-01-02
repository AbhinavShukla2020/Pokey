// The one place that says what gets a grade today, what does not, and why. Other pages link here and do not explain it again.
// The lists follow the switches in trust.js, so a part that is opened or closed there changes its line here by itself.
import { h } from "./util.js";
import { CHART_SAY } from "./tsolver.js";
import { CHECKED_RAISES, FLOP_OPENERS, LATE_OPENERS, lateCharts, tsolverPre, SURE, canGrade, lateOwn, lateState, openerShut, openersBy, sizeOn } from "./trust.js";

const PARTS = { turn: "turns", turnFacing: "turns facing a bet", open: "rivers with no bet yet", facing: "rivers facing a bet" };
const list = (l, word = "or") => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${word} ${l.at(-1)}`);
const cap = (t) => t && t[0].toUpperCase() + t.slice(1);
/** The names of turns and rivers of two players that are in this state: "on", "agreed" (most have no grade) or "off". */
const parts = () => Object.keys(PARTS).filter((p) => p !== "turnFacing" || lateState(p) !== lateState("turn")); // turns facing a bet are named where they differ from the others
const nameOf = (p) => (p === "turn" && parts().includes("turnFacing") ? "turns with no bet yet" : PARTS[p]);
const late = (state) => parts().filter((p) => lateState(p) === state).map(nameOf);
/** After whose raise any of them has grades, where these come only with streets solved from TSolver's charts. */
const lateOf = () => Object.keys(LATE_OPENERS).filter((who) => Object.keys(PARTS).some((p) => lateCharts(p, who))).map((who) => who.toUpperCase());
const whole = (l) => (l.length === parts().length ? "turns and rivers" : list(l, "and"));

/** What the switches close before the flop, asked with one line of each kind. The page and the note on earlier answers both take their words from here. */
function preShut() {
  const none = (line, n) => !canGrade(line.split(" ").filter(Boolean), n);
  const KINDS = [["c", "a limper"], ["r2.5 c", "a caller"], ["f f f r2.5 f r10", tsolverPre() ? "a 3-bet from another seat or to another size" : "a 3-bet"], ["f f f r2.5 f r10 r22", "a 4-bet"], ["f f f r2.5", tsolverPre() ? "a raise when you are not on the button or in the big blind" : "a raise when you are not in the big blind"], ["f f f f", "only the blinds left"]];
  const spots = KINDS.filter(([l]) => none(l)).map(([, name]) => name);
  // Nearly all of it gone is said shorter by what is left.
  return { spots, few: none("f", 4), big: none("f f f r4.2 f"), left: spots.length >= 5 && !none("f f f") && !none("f f f r2.5 f") };
}
/** In a sentence, for the note on earlier answers (recount.js): which kinds of spots have lost their grades. */
export function takenBack() {
  const [off, most] = [late("off"), late("agreed")];
  const streets = most.length === parts().length ? ["most turns and rivers"] : off.length === parts().length ? ["turns and rivers"] : parts().filter((p) => lateState(p) !== "on").map((p) => (lateState(p) === "agreed" ? `most ${nameOf(p)}` : nameOf(p)));
  const [shut, on] = [true, false].map((x) => Object.keys(FLOP_OPENERS).filter((who) => who !== "other" && openerShut(who) === x).map((who) => who.toUpperCase()));
  const other = openerShut("other");
  const flops = other && shut.length ? `most flops${on.length ? ` except after a raise from ${list(on)}` : ""}` : shut.length ? `flops after a raise from ${list(shut)}` : other && "flops of less common pots";
  const { spots, few, left } = preShut();
  const pre = !tsolverPre() && left ? `before the flop everything but opening the pot and defending the big blind against one raise${few ? ", at tables of six or more" : ""}` : !tsolverPre() && spots.length > 0 && `before the flop most spots with ${list(spots)}`;
  const all = [streets.length > 0 && `${list(streets, "and")} against one player`, flops, pre, !left && !tsolverPre() && few && "tables of fewer than six"].filter(Boolean);
  return `${cap(all.length > 2 ? `${all.slice(0, -1).join(", ")}, and ${all.at(-1)}` : list(all, "and"))}.`;
}

/** {yes, more, no}: lists of [what, words]. Pure but for the switches; the tests hold it against what is dealt. */
export function gradedLists() {
  const [on, off] = [whole([...late("on"), ...late("agreed")]), whole(late("off"))];
  const [good, bad] = openersBy();
  const { spots, few, big } = preShut();
  return {
    yes: [
      tsolverPre() ? ["Before the flop, with 100 big blinds and raises to 2.5", `Everybody folds to you, from the first seat to the button. Or you are on the button or in the big blind against one raise. Or you raised first, and the button raises to 8.5 or the big blind to 11. ${CHART_SAY} We chose to trust this chart. We did not test it ourselves, and in the big blind and on the button we leave out hands that another good chart plays differently.`]
      : ["Before the flop, with about 100 big blinds", `Everybody folds to you, from the first seat to the button. Or you are in the big blind against one raise of ${list(CHECKED_RAISES)} big blinds.${spots.includes("a 3-bet") ? "" : " Or you raised on the button and a blind raises again."} How sure: each hand was worked out by itself with our own ranges, and another program mostly agrees. Hands on which our own checks disagree get no grade. None of it is tested yet against players with other ranges.`],
      good.length > 0 && ["The flop, with two players", `After a raise from ${list(good)} and a call from the big blind: bet or check, facing a bet, facing a check-raise, and draws. How sure: solved again with other good starting ranges, and nearly all grades stayed.`],
      (SURE.has("3bet-pots") || SURE.has("4bet-pots")) && ["The flop in 3-bet and 4-bet pots", "When a blind made the 3-bet, or when it is the cutoff against the button after a 4-bet. Only on some flops, where solves with several sets of starting ranges agree. Practice deals the button against either blind, the big blind against the cutoff, and that 4-bet pot. It leaves out UTG against either blind and the small blind against the cutoff: too few of their flops are checked, and one habit would get too many questions right. You can look at those in Study, under Solved flops."],
      on && [`${cap(on)}, with two players`, lateOwn("turn") ? "The play itself." : lateOf().length ? `After a raise from ${list(lateOf())} and a call from the big blind, and only in hands we solved ahead of time. The starting hands there come from TSolver's charts. The size of a bet has no grade.` : "Only where solves with several sets of starting ranges agree."],
      sizeOn("btn", "fine") && ["How much you bet", "On some flops you hear that your size is a good one. We do not call a size wrong: we cannot tell that well enough. What counts is the choice to bet or raise."],
    ].filter(Boolean),
    more: ["Rivers with three or more players", "A few flops with three or more players, and there only big mistakes"],
    no: [
      off && [`${cap(off)}, with two players`, "We solved them again with other good starting ranges, and about 4 in 100 grades changed. We allow 1.5. They come back when they pass."],
      spots.length > 0 && [`Before the flop: ${list(spots)}`, "We trained our solver again or asked others, and 4 to 9 in 100 grades changed."],
      big && ["Before the flop: the big blind against a raise of more than 3.5 big blinds", "The same test, and more than 6 in 100 changed."],
      [`Before the flop: a table of two${few ? " to five" : ""}, the first seats of a table of seven or eight, and ${tsolverPre() ? "stacks other than 100 big blinds each" : "stacks far from 100 big blinds"}`, `${tsolverPre() ? "The chart we grade by has no answer for them" : "Not checked well enough"}. Under about 65 or over 140 big blinds our charts are only a rough guide.`],
      tsolverPre() ? ["Before the flop: a raise to another size than 2.5 big blinds", "The chart has no answers for it. Study shows our own there."]
      : ["Before the flop: the big blind against a small raise of another size, such as 2.2 or 3.5 big blinds", `We checked the answers to ${list(CHECKED_RAISES).replace(" or ", " and ")} only.`],
      bad.length > 0 && [`The flop after a raise from ${list(bad)}`, "With other good starting ranges slightly too many grades changed. They come back when they pass."],
      openerShut("other") && ["The flop in other pots of two players, also when you act first after your raise", "Not checked, or the check failed."],
      ["Most flops and all turns with three or more players", "These solutions are too rough to call one play right or wrong."],
      ["Hands that are too close", "Where two plays are worth about the same, neither is called wrong."],
    ].filter(Boolean),
  };
}

export function gradedPage() {
  const { yes, more, no } = gradedLists();
  const items = (l) => h("ul", l.map(([a, b]) => h("li", h("b", `${a}. `), b)));
  return h("article.lesson",
    h("header", h("h1", "What gets a grade"), h("p.soft", "And what does not, and why")),
    h("p", `A wrong grade teaches you a wrong habit. So ${tsolverPre() ? "after the flop we grade only what we checked, and before it we go by one chart that we trust but did not check" : "we grade only what we checked, and say here how well"}. Everything else you see without a verdict.`),
    h("h2", "Graded today"), items(yes),
    h("h2", "Graded only if you ask for it"), h("p", "These are rougher, so Practice leaves them out until you turn on Every kind of spot in Settings."), h("ul", more.map((t) => h("li", t))),
    h("h2", "Not graded"), items(no),
    h("h2", "What you see there"), h("p", "You still see what the solver does, but no right or wrong. It counts for nothing: not for your score, and not as a weakness."), late("off").length === 3 && h("p", "A hand you play on after the flop is such a case: the flop is graded, the turn and river are not."),
    h("p", "This leaves out much of a live 1/2 table: limped pots, and pots with several players. A good score here says nothing about how you play those."));
}

/** The way here, for a page on which somebody looks for something that is closed. */
export const gradedLink = (text = "What gets a grade, and what does not") => h("button.btn.quiet.small", { type: "button", onclick: () => import("./app.js").then((m) => m.go("more", { page: "graded" })) }, text);
