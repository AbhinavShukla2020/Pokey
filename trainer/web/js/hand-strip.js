// The hand pinned above a chat: your cards, the board as far as you have stepped, what happened, and what the
// solver says about your decision there. Versions of the hand ("what if") sit side by side.
import { h, fill, pct } from "./util.js";
import { icon } from "./app.js";
import { SEATS, STREETS, actColor } from "./model.js";
import { cardRow, pokerTable } from "./table.js";
import { seg } from "./tools.js";
import { money, says } from "./hand.js";
import { howSure, mixWords, optionWord, verdict } from "./hand-solve.js";

const BACK = "M15 5l-7 7 7 7";
const ON = "M9 5l7 7-7 7";

/**
 * chat: a HandChat. Draws its version in view and keeps `chat.at` (the step looked at) up to date.
 * onEdit(), onWhatIf() open the builder.
 */
export function handStrip(chat, { onEdit, onWhatIf }) {
  const el = h("section.hs", { "aria-label": "The hand" });
  let table = false;
  let folded = null; // the player's choice; by itself it folds on a short screen once the talk has begun
  const btn = (label, d, onclick, disabled) => h("button.btn.quiet.ticon", { type: "button", "aria-label": label, disabled, onclick }, icon(d));

  function draw() {
    const v = chat.version;
    const { hand, solve } = v;
    const steps = solve.steps;
    v.at = Math.max(0, Math.min(steps.length - 1, v.at ?? 0));
    const s = steps[v.at];
    const me = (p) => p === hand.hero;
    const x = solve.spots.find((y) => y.at === v.at);
    const small = folded ?? (innerHeight < 700 && innerWidth < 761 && chat.turns.length > 0);
    const to = (k) => ((v.at = k), draw());
    const nm = SEATS[hand.n];
    const said = s.act ? `${me(s.act.p) ? "You" : nm[s.act.p]} ${me(s.act.p) ? says(hand, s.act).replace(/^(\w+)s\b/, "$1") : says(hand, s.act)}` : steps.length === 1 ? "Before anyone acts" : s.actor >= 0 ? `${me(s.actor) ? "Your turn" : `${nm[s.actor]} to act`}` : "The end of the hand";
    const first = [0, 1, 2, 3].map((k) => steps.findIndex((y) => y.street === k && !y.end));
    const mark = x && verdict(x);
    const good = x && x.state === "done";
    fill(el,
      chat.versions.length > 1 && h("div.hs-versions", seg(chat.versions.map((y, k) => [k, k ? `What if ${k}` : "As played"]), chat.view, (k) => chat.look(k), "Version of the hand")),
      chat.view > 0 && h("p.hs-label", v.label),
      h("div.hs-top", cardRow(hand.cards, { small: true }), h("span.hs-seat", nm[hand.hero]), s.board.length > 0 && cardRow(s.board, { small: true }), h("span.hs-pot", h("small", "Pot "), h("b", money(hand, s.pot)))),
      table && !small && h("div.hs-table", pokerTable({ ...s, title: "", acts: [], freq: [] }), h("small.soft", "In big blinds")),
      h("div.hs-step", btn("Step back", BACK, () => to(v.at - 1), v.at === 0), h("p", { "aria-live": "polite" }, h("small", STREETS[s.street] + " "), h("b", said)), btn("Step forward", ON, () => to(v.at + 1), v.at === steps.length - 1),
        h("button.btn.quiet.ticon.hs-fold", { type: "button", "aria-expanded": String(!small), "aria-label": small ? "Show more of the hand" : "Show less of the hand", onclick: () => ((folded = !small), draw()) }, icon(small ? "M6 9.5l6 6 6-6" : "M6 14.5l6-6 6 6"))),
      small && mark && h("p.hs-short", h("b", { class: mark.tone }, mark.text), good ? h("span.soft", " ", mixWords(hand, x)) : ""),
      !small && h("div.hs-more",
        h("div.hs-row", seg([0, 1, 2, 3].filter((k) => first[k] >= 0).map((k) => [k, STREETS[k]]), s.street, (k) => {
          // The player's own decision on that street, or else its first action.
          const own = solve.spots.find((y) => y.street === k);
          to(own ? own.at : first[k]);
        }, "Street")),
        x && h("div.hs-say", { role: "status" },
          mark && h("b", { class: mark.tone }, mark.text + ". "),
          good ? h("span", x.from === "sampled" ? "Estimate: " : "Solver: ", mixWords(hand, x), ".") : h("span.soft", x.state === "wait" ? (solve.busy ? solve.busy + "." : "Waiting for the solver.") : x.why),
          good && h("div.hs-mix", { "aria-hidden": "true" }, x.d.acts.map((a, i) => x.d.freq[i] > 0.01 && h("i", { style: { flexGrow: x.d.freq[i], background: actColor(a, x.d.acts) }, title: `${optionWord(hand, a)} ${pct(x.d.freq[i])}` }))),
          good && h("small.soft", howSure(x, hand)),
          good && x.why && h("small.soft", x.why)),
        !x && solve.busy && h("p.soft.hs-busy", { role: "status" }, solve.busy + "."),
        solve.note && s.street === 0 && h("small.soft", solve.note + "."),
        h("div.hs-row", h("button.btn.small.quiet", { type: "button", onclick: () => onWhatIf() }, "What if"), chat.view === 0 && h("button.btn.small.quiet", { type: "button", onclick: () => onEdit() }, "Correct it"),
          chat.view > 0 && h("button.btn.small.quiet", { type: "button", onclick: () => chat.drop(chat.view) }, "Remove"),
          h("button.btn.small.quiet", { type: "button", "aria-pressed": String(table), onclick: () => ((table = !table), draw()) }, table ? "Hide table" : "Show table"))));
    // Stepping with the arrows keeps the focus on the arrow that was used.
    if (draw.key) el.querySelector(`[aria-label="${draw.key}"]:not(:disabled)`)?.focus({ preventScroll: true }), (draw.key = null);
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".hs-step button");
    if (b) draw.key = b.getAttribute("aria-label");
  }, true);
  draw();
  return { el, draw };
}
