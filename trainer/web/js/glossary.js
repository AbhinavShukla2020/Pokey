// Words a lesson may use before it has explained them. In any lesson text the first time a term comes up in a step
// it can be tapped; the whole list is a page in Learn. Definitions only, no results.
import { h, fill } from "./util.js";

/** [term, other ways it is written in the lessons, meaning, lesson that explains it] */
export const TERMS = [
  ["backdoor draw", ["backdoor draws", "backdoor flush draw", "backdoor straight draw"], "A draw that needs both the turn and the river to complete, such as three hearts on the flop counting your own.", "facing"],
  ["balanced", ["balance"], "Betting strong hands and bluffs in such a proportion that the opponent gains nothing by always calling or always folding.", "sizing"],
  ["barrel", ["barrels", "second bet"], "Another bet on a later street by the player who bet the street before.", "turn"],
  ["big blind", ["bb"], "The larger forced bet, and the seat that posts it. Amounts in this app are counted in big blinds: at 1/2 one bb is 2.", "blinds"],
  ["blocker", ["blockers", "blocking", "block", "blocks"], "A card in your hand that makes some of the opponent's hands impossible or rarer.", "river"],
  ["bluff-catcher", ["bluff-catchers"], "A hand that beats every bluff and loses to every hand bet for value.", "river"],
  ["board", ["boards"], "The shared cards in the middle: three on the flop, four on the turn, five on the river."],
  ["c-bet", ["c-bets", "continuation bet"], "A bet on the flop by the player who made the last raise before the flop.", "cbet"],
  ["check-raise", ["check-raises", "check-raised"], "Checking and then raising when someone bets on the same street.", "checkraise"],
  ["combination", ["combinations", "combo", "combos"], "One exact pair of cards. A pair can be dealt in 6 ways, a suited hand in 4, an offsuit hand in 12.", "ranges"],
  ["connected", [], "Cards close in rank, so that they help to make straights."],
  ["delayed c-bet", [], "The first bet of the player who raised last before the flop, made on the turn after both checked the flop.", "quiet"],
  ["donk bet", ["donk bets", "lead"], "A bet into the player who raised last on the street before, instead of checking to them.", "advantage"],
  ["effective stack", ["effective stacks"], "The smaller of the two stacks. Nobody can win or lose more than that.", "stacks"],
  ["equity", [], "Your share of the pot on average if all cards were dealt now and nobody bet again.", "equity"],
  ["fold equity", [], "What a bet gains because the opponent sometimes folds.", "turn"],
  ["gutshot", ["gutshots"], "A straight draw that one rank completes: four cards, or outs.", "equity"],
  ["implied odds", [], "The bets you may still win on later streets if your draw gets there.", "odds"],
  ["in position", [], "Acting after your opponent on the flop, the turn and the river.", "position"],
  ["isolation raise", [], "A raise over a limp, meant to play the pot against the limper alone.", "limped"],
  ["kicker", ["kickers"], "The card beside your pair that decides between two equal pairs."],
  ["limp", ["limps", "limped", "limper", "limpers"], "Entering the pot before the flop by calling the big blind instead of raising.", "limped"],
  ["MDF", ["minimum defence frequency"], "Minimum defence frequency: the share of your range that must continue so that a bluff with no equity does not profit. Pot / (pot + bet).", "odds"],
  ["multiway", [], "A pot with three or more players.", "limped"],
  ["nut advantage", [], "Having more of the very strongest hands than the opponent has.", "advantage"],
  ["nuts", ["nut flush", "nut flush draw"], "The best hand possible on this board. The nut flush is the best flush possible."],
  ["offsuit", [], "Two cards of different suits."],
  ["open", ["opens", "opener"], "The first raise before the flop, and the player who makes it.", "position"],
  ["open-ended straight draw", ["open-ended"], "Four cards in a row that a card at either end completes: eight outs.", "equity"],
  ["out", ["outs"], "A card still to come that turns a losing hand into the winning one.", "equity"],
  ["out of position", [], "Acting before your opponent on the flop, the turn and the river.", "oop"],
  ["overbet", ["overbets"], "A bet larger than the pot.", "sizing"],
  ["overcard", ["overcards"], "A card higher than any card on the board, or a board card higher than your pair."],
  ["overpair", ["overpairs"], "A pocket pair higher than every card on the board."],
  ["polarised", ["polarized"], "A betting range of strong hands and bluffs, with the middling hands checking or calling.", "sizing"],
  ["pot odds", [], "The price of a call: call / (pot + bet + call). With more equity than that, calling beats folding if no more is bet.", "odds"],
  ["probe bet", ["probe bets", "probe"], "A turn bet by the player out of position after the raiser checked the flop behind.", "quiet"],
  ["rainbow", [], "A flop with three different suits."],
  ["rake", [], "What the house takes from the pot."],
  ["range", ["ranges"], "All the hands a player can have after what they did.", "ranges"],
  ["range advantage", [], "Having more equity on average than the opponent, over the whole range.", "advantage"],
  ["realise", ["realises"], "To turn equity into money. Hands that must often fold before the river realise less than their share.", "blinds"],
  ["semi-bluff", ["semi-bluffs"], "A bet with a hand that is probably behind but can still improve to the best one.", "draws"],
  ["set", ["sets"], "Three of a kind made with a pocket pair."],
  ["showdown", ["showdowns"], "When the hands are compared after the last round of betting."],
  ["SPR", ["stack-to-pot ratio"], "Stack-to-pot ratio: the effective stack divided by the pot on the flop.", "threebetpots"],
  ["squeeze", ["squeezes"], "A 3-bet after an open and at least one call.", "threebet"],
  ["suited", [], "Two cards of the same suit."],
  ["thin value", [], "A bet with a hand that is called by worse ones only a little more often than by better ones.", "thinvalue"],
  ["value bet", ["value bets", "for value"], "A bet that wants a call, because worse hands call it often enough.", "thinvalue"],
  ["3-bet", ["3-bets", "3-bettor", "3-betting"], "The second raise before the flop: someone opens and someone else raises again.", "threebet"],
  ["4-bet", ["4-bets", "4-bettor"], "A raise over a 3-bet.", "threebetpots"],
].map(([term, also, text, lesson]) => ({ term, also, text, lesson }));

const NAME = new Map(TERMS.flatMap((t) => [t.term, ...t.also].map((w) => [w.toLowerCase(), t])));
/** What the word or phrase means, or undefined. */
export const lookUp = (w) => NAME.get(w.toLowerCase());
const esc = (w) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
// Two-letter seat names and everyday words ("lead", "open", "out", "block") would be marked where they mean something else.
const QUIET = new Set(["bb", "lead", "open", "opens", "opener", "out", "board", "boards", "set", "sets", "balance", "block", "blocks", "blocking", "nuts", "connected", "second bet", "big blind", "suited", "offsuit"]);
const RE = new RegExp(`(?<![\\w-])(${[...NAME.keys()].filter((w) => !QUIET.has(w)).sort((a, b) => b.length - a.length).map(esc).join("|")})(?![\\w-])`, "gi");
/** Cuts a text into plain strings and {word, term}; each term once, those in `seen` not at all. */
export function cut(text, seen = new Set()) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(RE)) {
    const t = lookUp(m[0]);
    if (seen.has(t.term)) continue;
    seen.add(t.term);
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ word: m[0], term: t });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** Make the terms in these elements tappable. onLesson(id) opens a lesson from the note. `by`: another way to find them (beginner-words.js). */
export function linkTerms(els, { seen = new Set(), here, onLesson, by = cut } = {}) {
  for (const el of els.filter(Boolean)) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest("button,a,h1,h2,h3,code")) texts.push(walk.currentNode);
    for (const t of texts) {
      const parts = by(t.data, seen);
      if (!parts.some((x) => typeof x !== "string")) continue;
      const out = [];
      for (const [i, x] of parts.entries()) {
        if (typeof x === "string") {
          out.push(x);
          continue;
        }
        const word = h("button.term", { type: "button", "aria-expanded": "false", onclick: (e) => meant(e) || note(e.currentTarget, x.term, { here, onLesson }) }, x.word);
        // Safari breaks a line between a button and the full stop behind it, so the two are kept together.
        const stop = typeof parts[i + 1] === "string" ? /^[.,;:!?)]+/.exec(parts[i + 1])?.[0] : "";
        if (stop) parts[i + 1] = parts[i + 1].slice(stop.length);
        out.push(stop ? h("span", { style: { display: "inline-block", whiteSpace: "nowrap" } }, word, stop) : word);
      }
      t.replaceWith(...out);
    }
  }
}

/**
 * A word is lower than a fingertip, so its area is 44 px each way (learn.css) and reaches over the lines and words beside it. A tap there belongs to
 * what lies right under it: another button first, else the word that is nearest. True when it was passed on.
 */
function meant(e) {
  if (!e.detail) return false; // the keyboard, or passed on already
  const [me, x, y] = [e.currentTarget, e.clientX, e.clientY];
  const far = (b) => Math.min(...[...b.getClientRects()].map((r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))));
  if (far(me) === 0) return false;
  // Down to what the word stands on: a button behind a panel is not under the finger.
  const all = document.elementsFromPoint(x, y);
  const ground = all.findIndex((b) => b !== me && b.contains(me));
  const under = ground < 0 ? all : all.slice(0, ground);
  const other = under.map((b) => b.closest("button:not(.term),a,summary,label,select,input")).find((b) => b && !b.contains(me));
  const to = other || under.filter((b) => b.matches(".term")).sort((a, b) => far(a) - far(b))[0];
  if (!to || to === me) return false;
  to.click();
  return true;
}

let close = null;
const icon = (name) => {
  const el = h("span");
  import("./app.js").then((m) => el.replaceWith(m.icon(name)));
  return el;
};
/** A small note under the word: what it means, and the lesson about it. */
function note(btn, t, { here, onLesson }) {
  if (close?.(btn)) return;
  const el = h("div.term-note", { role: "note", tabindex: "-1" }, h("b", t.term), h("p", t.text), t.lesson && t.lesson !== here && onLesson && h("button.btn.quiet.small", { type: "button", onclick: () => (close(), onLesson(t.lesson)) }, "Go to the lesson"), h("button.term-x", { type: "button", "aria-label": "Close", onclick: () => (close(), btn.focus()) }, icon("cross")));
  btn.setAttribute("aria-expanded", "true");
  const block = btn.closest("p,li") || btn;
  block.after(el);
  const key = (e) => e.key === "Escape" && (e.stopImmediatePropagation(), close(), btn.focus());
  addEventListener("keydown", key, true);
  close = (by) => {
    el.remove();
    btn.setAttribute("aria-expanded", "false");
    removeEventListener("keydown", key, true);
    close = null;
    return by === btn;
  };
  el.scrollIntoView({ block: "nearest" });
}

/** The whole list, with a filter. */
export function glossaryPage(onLesson, back) {
  const list = h("dl.gl");
  const none = h("p.soft", { hidden: true, role: "status" }, "No term with that in it.");
  const draw = (q) => {
    const hit = TERMS.filter((t) => !q || [t.term, ...t.also, t.text].some((x) => x.toLowerCase().includes(q)));
    none.hidden = hit.length > 0;
    fill(list, hit.map((t) => h("div", h("dt", t.term), h("dd", t.text, t.lesson && h("button.btn.quiet.small", { type: "button", "aria-label": `Lesson about ${t.term}`, onclick: () => onLesson(t.lesson) }, "Lesson")))));
  };
  draw("");
  return h("div.gl-page", h("button.btn.quiet.small.back", { type: "button", onclick: back }, icon("M15 5l-7 7 7 7"), "All lessons"), h("h1", { tabindex: "-1" }, "Glossary"), h("p.soft", "In a lesson, tap an underlined word to see its meaning on the spot."),
    h("input", { type: "search", placeholder: "Find a word", "aria-label": "Find a word", oninput: (e) => draw(e.target.value.trim().toLowerCase()) }), none, list);
}
