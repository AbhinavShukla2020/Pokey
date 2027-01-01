// The starting check: eight varied spots, about two minutes, for a level to begin at. Shown on Home.
//
//   meta/check: {level: 1 | 2 | 3, right, of, missed: [drill ids], when}   or {skipped: true, when}
// The answers are not hands: they count in no average. drills.profile() uses `level` and `missed` only until there are
// enough real answers, and tutor-plan.js takes the first plan's subject from `missed`.
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { actColor } from "./model.js";
import { textOf, unit } from "./setup.js";
import { settings } from "./settings.js";
import { pokerTable } from "./table.js";
import { nextQuestion } from "./lesson-spots.js";
import { prettyAll } from "./cards.js";
import { drillShut } from "./trust.js";

/** Before the flop, on it and, where they have grades, on the turn and river; to bet and facing a bet; every kind has clear answers only. */
const SHUT = ["turn-barrel", "turn-defence", "river-call", "river-bet"].some(drillShut); // no grades on a turn or river (LATE_PARTS in trust.js): other spots take those places
export const SPOTS = [
  { drill: "open", name: "Opening the pot", from: [{ line: "f" }, { line: "f f" }, { line: "f f f" }] },
  { drill: "cbet-ip", name: "Betting the flop", from: [{ spot: "srp", node: "cbet" }] },
  { drill: "bb-defend", name: "Defending the big blind", from: [{ line: "f f f R f" }, { line: "f f R f f" }] },
  SHUT ? { drill: "vs-raise", name: "Facing a check-raise", from: [{ spot: "srp", node: "raised" }] } : { drill: "turn-barrel", name: "The second bet on the turn", from: ["blank", "ace", "nine", "king"].map((x) => ({ spot: "srp", node: `turn-${x}-bet` })) },
  { drill: "vs-cbet", name: SHUT ? "Facing a small flop bet" : "Facing a flop bet", from: [{ spot: "srp", node: "small" }, ...(SHUT ? [] : [{ spot: "srp", node: "big" }])] },
  SHUT ? { drill: "vs-cbet", name: "Facing a big flop bet", from: [{ spot: "srp", node: "big" }] } : { drill: "turn-defence", name: "Facing a bet on the turn", from: [{ spot: "srp", node: "turn-blank-face" }] },
  SHUT ? { drill: "bb-defend", name: "Big blind against an early raise", from: [{ line: "R f f f f" }, { line: "f R f f f" }] } : { drill: "river-call", name: "Facing a river bet", from: [{ spot: "srp", node: "river0-face" }, { spot: "srp", node: "river1-face" }, { spot: "srp", node: "river2-face" }] },
  SHUT ? { drill: "cbet-ip", name: "Betting another flop", from: [{ spot: "srp", node: "cbet" }] } : { drill: "river-bet", name: "Value and bluffs on the river", from: [{ spot: "srp", node: "river0-bet" }, { spot: "srp", node: "river1-bet" }] },
];
/** Guessing gets three or four right, so that much proves nothing. */
export const levelOf = (right) => (right <= 4 ? 1 : right <= 6 ? 2 : 3);
export const LEVEL = {
  1: ["Start with the clear ones", "Your first hands have a plain right answer, so the main ideas can settle."],
  2: ["Start in the middle", "Your first hands mix clear answers with closer ones."],
  3: ["Start with the hard ones", "Your first hands lean on close decisions, where good players still go wrong."],
};
/** What is stored for these marks, one per spot: true, false, or null when a spot could not be dealt. */
export function result(marks, now = Date.now()) {
  const asked = marks.filter((x) => x !== null && x !== undefined).length;
  const right = marks.filter(Boolean).length;
  return { level: levelOf(asked ? Math.round((right / asked) * SPOTS.length) : 0), right, of: asked, missed: SPOTS.filter((_, i) => marks[i] === false).map((s) => s.drill), when: now };
}
export const skipCheck = () => store.put("meta", "check", { ...store.get("meta", "check"), skipped: true, when: Date.now() });

/** Plays the check in `el`. `done(finished)` is called when the player leaves it. Returns a function that stops it. */
export function startCheck(el, done) {
  let gone = false;
  let icon = () => null;
  import("./app.js").then((m) => (icon = m.icon)); // late, so that the rules above run without a page
  let at = 0;
  let q = null;
  const kinds = {};
  const marks = [];
  const told = [];
  const again = store.get("meta", "check")?.right !== undefined;
  const bar = h("div.ck-bar", { role: "progressbar", "aria-label": "Spots answered", "aria-valuemin": "0", "aria-valuemax": String(SPOTS.length) }, SPOTS.map(() => h("i")));
  const count = h("span.num.soft");
  const page = h("div.ck-page");
  const skip = h("button.btn.quiet.small", { type: "button", onclick: () => {
    if (!again) skipCheck();
    done(false);
  } }, again ? "Stop" : "Skip the check");
  fill(el, h("section.ck", { "aria-label": "Starting check" }, h("header.ck-top", h("h1", "Starting check"), count, skip, bar), page));
  const ask = (i) => nextQuestion(SPOTS[i].from, { kinds });
  // The next spot is fetched while this one is being answered.
  let coming = ask(0);
  coming.catch(() => {});
  async function next() {
    [...bar.children].forEach((x, i) => (x.className = i < at ? "past" : i === at ? "now" : ""));
    bar.setAttribute("aria-valuenow", String(at));
    if (at >= SPOTS.length) return end();
    count.textContent = `${at + 1} of ${SPOTS.length}`;
    // A spot that does not come is asked for once more, and then left out alone: the ones after it are still dealt.
    q = await coming.catch(() => ask(at)).catch((e) => (console.warn("check:", e.message || e), null));
    if (gone) return;
    if (!q) {
      if (at + 1 < SPOTS.length) (coming = ask(at + 1)).catch(() => {});
      marks.push(null);
      told.push(null);
      return on();
    }
    kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    if (at + 1 < SPOTS.length) (coming = ask(at + 1)).catch(() => {});
    const { d } = q;
    const shown = performance.now();
    const pick = (i, e) => {
      // The next buttons appear where these were: the second half of a double tap must not answer for the player.
      if (!q || (at > 0 && e?.detail > 0 && performance.now() - shown < 300)) return;
      const r = q.answer(i);
      marks.push(r.right);
      told.push({ d, i, why: r.why });
      q = null;
      on();
    };
    page.pick = pick;
    fill(page, h("div.ck-table", pokerTable(d, { deal: true, num: unit().num })), h("div.ck-dock",
      h("p.ck-say", { role: "status", tabindex: "-1" }, textOf(d)(q.say.replace(/(\S+) to act\.$/, "Your turn, as $1."))),
      at === 0 && settings().seats > 6 && h("p.soft.small.ck-six", `These eight spots are dealt six-handed, not at a table of ${settings().seats} like yours.`),
      h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: (e) => pick(i, e) }, unit().act(a, { pot: d.pot }))))));
  }
  const on = () => (at++, next());
  function end() {
    const r = result(marks);
    if (!r.of) {
      skipCheck();
      fill(page, h("div.load", h("h2", "The spots could not be loaded"), h("p", "Nothing is lost. You can take the check later, from More."), h("button.btn.main", { type: "button", onclick: () => done(false) }, "Go to Home")));
      return;
    }
    store.put("meta", "check", r);
    count.textContent = "";
    skip.remove();
    const [title, text] = LEVEL[r.level];
    fill(page, h("div.ck-end",
      h("div.ck-head", h("h2", { tabindex: "-1" }, title), h("p", `${r.right} of ${r.of} right. ${text}`), h("p.soft", "Eight spots give a rough idea, no more. After about 15 hands your real answers take over. Tap a spot below to see why it was right or wrong."), h("button.btn.main", { type: "button", onclick: () => done(true) }, "See what comes first")),
      h("ol.ck-list", told.map((t, i) => t && h("li", h("details", h("summary", h("span.ck-mark", { class: marks[i] ? "ok" : "bad" }, icon(marks[i] ? "check" : "cross")), h("span", h("b", SPOTS[i].name), h("small.soft", `${prettyAll(t.d.hero.cards)}${t.d.board.length ? ` on ${prettyAll(t.d.board)}` : ""}. You ${said(t.d.acts[t.i])}.`)), h("span.sr-only", marks[i] ? "Right" : "Missed")), h("p", textOf(t.d)(t.why))))))));
    page.querySelector("h2").focus({ preventScroll: true });
  }
  const said = (a) => ({ f: "folded", x: "checked", c: "called", b: "bet", r: "raised" })[a.t];
  const keys = (e) => {
    if (!q || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,select,textarea,[role=dialog]")) return;
    const i = /^[1-9]$/.test(e.key) ? +e.key - 1 : -1;
    if (q.d.acts[i]) page.pick(i);
  };
  addEventListener("keydown", keys);
  next();
  return () => ((gone = true), removeEventListener("keydown", keys));
}
