// "Opening hands on one page": four seats to learn by heart, on a phone one at a time, on a computer together, and on one printed page.
// Reached from More and from the opening charts in Study. What stands in which group is worked out in opening.js.
import { h, fill } from "./util.js";
import { go, icon } from "./app.js";
import { SEATS } from "./model.js";
import { rangeGrid } from "./grid.js";
import { CHART_SAY } from "./tsolver.js";
import { openingSheet } from "./opening.js";
import { wantedSeats } from "./seats.js";
import { seg } from "./study-kit.js";
import { unit } from "./setup.js";
import { MEANS } from "./seat-names.js";

function styles() {
  if (document.querySelector('link[href$="css/opening.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/opening.css", import.meta.url).href, onload: done, onerror: done })));
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** A run must not break in the middle: "A4s+" and "88-77" stay whole. */
const runs = (t) => t.split(", ").flatMap((x, i, l) => [h("span", x + (i < l.length - 1 ? "," : "")), " "]);
/** The reliable drill of one seat, or of all four. Exported for the test. */
export const quizSpec = (seats, n) => ({ name: seats.length > 1 ? "Opening hands, four seats" : `Opening hands from ${seats[0]}`, street: "preflop", hero: seats, spots: ["rfi"], stacks: [100], ...(n !== 6 && { seats: n }) });

let shown = 0; // the seat a phone shows, for this visit

export async function show(el, opt = {}) {
  await styles();
  const n = wantedSeats();
  const u = unit();
  const sheet = await openingSheet(n, SEATS[n]);
  if (Number.isInteger(opt.seat)) shown = Math.max(0, Math.min(3, opt.seat));
  const quiz = (seats) => go("practice", { spec: quizSpec(seats, n) });
  const one = (x, i) => {
    const kind = (k) => (x.either.has(k) ? "either way" : x.unsure.has(k) ? "not sure" : x.raise.has(k) ? "raise" : "fold");
    const FILL = { raise: "var(--op-raise)", "either way": "var(--op-even)", "not sure": "var(--op-unsure)", fold: "var(--op-fold)" };
    const grid = rangeGrid({ label: `${x.name}'s opening hands`, tips: false, cells: (k) => ({ fill: FILL[kind(k)], weight: 1, title: kind(k) + (x.close.has(k) ? ", close" : ""), pale: kind(k) === "fold" }), onPick: (k) => go("study", { mode: "preflop", players: n, stack: 100, line: x.line, k }) });
    return h("section.op-seat", { "data-seat": i, "aria-label": x.name },
      h("header", h("h2", x.name), h("p", x.name === "UTG" ? "First to act, three seats before the button" : cap(MEANS[x.name]))),
      h("div.op-words",
        h("div.op-raise", h("h3", h("i"), "Raise"), h("p", runs(x.text.raise))),
        x.text.either && h("div.op-even", h("h3", h("i"), "Either way is fine"), h("p", runs(x.text.either)), [...x.either].some((k) => x.learn.has(k)) && h("small", "Even those inside the raise list.")),
        x.text.unsure && h("div.op-unsure", h("h3", h("i"), "Not sure"), h("p", runs(x.text.unsure))),
        h("div.op-fold", h("h3", h("i"), "Fold"), h("p", "Everything else")),
        x.close.size > 0 && h("p.op-dot", h("i"), "A dot: close. We can't call the other play wrong."),
        h("button.btn", { type: "button", onclick: () => quiz([x.name]) }, `Quiz me on ${x.name}`)),
      grid);
  };
  const seats = h("div.op-seats", sheet.map(one));
  const pick = (i) => {
    shown = i;
    [...seats.children].forEach((s, j) => s.classList.toggle("now", i === j));
  };
  pick(shown);
  const to = u.chips(sheet[0].to);
  const early = n === 8 ? "UTG and UTG1, the first two seats at your table," : n === 7 ? "UTG, the first seat at your table," : "At a table of seven or eight, the seats before the lojack";
  fill(el, h("article.op",
    h("button.btn.quiet.small.back", { type: "button", onclick: () => (opt.from ? history.back() : go("more")) }, icon("M15 5l-7 7 7 7"), opt.from === "study" ? "Study" : "More"),
    h("div.op-top", h("div", h("h1", "Opening hands"), h("p", `Everybody before you has folded. Raise to ${to}${u.money ? ` (${sheet[0].to} bb)` : ""} or fold. Never just call.`)),
      h("div.op-do", h("button.btn.main", { type: "button", onclick: () => quiz(sheet.map((x) => x.name)) }, "Quiz me on all four"), h("button.btn.op-print", { type: "button", onclick: () => print() }, "Print this page"))),
    h("div.op-pick", seg(sheet.map((x, i) => [i, x.name]), shown, pick, "Seat")),
    seats,
    h("dl.op-notes",
      h("div", h("dt", "When it holds"), h("dd", sheet.every((x) => x.standard) ? `${CHART_SAY} It has no answer for tables where 4 to 5 bb${u.money ? ` (${u.chips(4)} to ${u.chips(5)})` : ""} is usual.` : `Stacks of ${u.chips(100)}${u.money ? " (100 bb)" : ""}, at tables where people open to 2 to 3 bb${u.money ? `, ${u.chips(2)} to ${u.chips(3)}` : ""}. Where 4 to 5 bb is usual, these lists are not checked.`)),
      h("div", h("dt", "Seats without a chart"), h("dd", `${early} ${n === 7 ? "has" : "have"} no chart here. Play tighter than the lojack there. Study shows TSolver's chart, ungraded. The small blind is not here either: for that seat there is no list good enough to learn from.`)),
      h("div", h("dt", "How hands were sorted"), h("dd", sheet.every((x) => x.standard) ? "Each hand stands on the side the chart plays. Either way is fine where it both raises and folds a hand, each at least 15 times in 100. We did not check the chart ourselves." : sheet.every((x) => x.measured)
        ? "Every hand was checked by itself and stands on the side that came out better. With a dot the gap is tiny, or too uncertain: learn the side, but do not worry about it. Not sure means that both are played and which is better is not known. The raise lists run through a few of the grey hands to stay short: folding those is just as good."
        : "The solver plays some hands both ways. Each stands on the side it takes more often. Which of them are close is not known here."))),
    h("p.op-tap", "Tap a hand in a chart for its exact numbers.")));
}
