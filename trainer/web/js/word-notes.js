// Poker words outside Learn explain themselves on a tap: a quiet dotted line, one sentence. The meanings are those of the glossary in Learn
// (glossary.js); seats and a few words it does not have come from beginner-words.js. No meaning is written here.
// Each word once on a page, and only a few words at a time. Settings: `words`. In beginner mode beginner-view.js does this with simpler words,
// and lessons mark their own.
import { linkTerms, lookUp } from "./glossary.js";
import { TERMS } from "./beginner-words.js";
import { isBeginner } from "./beginner.js";
import { settings } from "./settings.js";

const MOST = 5; // on one page
const ONE = 2; // in one paragraph
/** Written exactly so: seats and units. "CO" is a seat, "co" is not. */
const EXACT = ["BTN", "CO", "HJ", "LJ", "UTG1", "UTG", "SB", "BB", "bb", "EV", "SPR", "MDF"];
/** The words a player who knows the rules may still not know. Everyday ones ("open", "set", "flush") would only underline the page. */
const WORDS = ["range", "ranges", "equity", "blocker", "blockers", "thin value", "rainbow", "two-tone", "monotone", "3-bet", "3-bets", "4-bet", "4-bets", "c-bet", "c-bets", "check-raise", "check-raises", "bluff-catcher", "bluff-catchers",
  "semi-bluff", "semi-bluffs", "pot odds", "implied odds", "fold equity", "overbet", "overbets", "polarised", "nut advantage", "range advantage", "backdoor draw", "backdoor flush draw", "backdoor straight draw", "gutshot", "gutshots",
  "in position", "out of position", "limp", "limps", "limped", "squeeze", "donk bet", "probe bet", "barrel", "barrels", "effective stack", "isolation raise", "delayed c-bet", "combos", "stack to pot", "stack-to-pot ratio"];
const SAME = { "stack to pot": "SPR" };
const more = new Map(TERMS.flatMap((t) => [t.term, ...t.also].map((w) => [w, t])));
/** What a word means, the same on every page. "bb" is the unit here and not the seat, so its own line is taken. */
export const meaning = (w) => (EXACT.includes(w) && more.get(w)) || lookUp(SAME[w.toLowerCase()] || w) || more.get(w.toLowerCase());
const esc = (w) => w.replace(/[-/]/g, "\\$&");
const any = (l) => [...l].sort((a, b) => b.length - a.length).map(esc).join("|");
const RE = new RegExp(`(?<![\\w-])(?:${any(EXACT)}|${any(WORDS.flatMap((w) => [w, w[0].toUpperCase() + w.slice(1)]))})(?![\\w-])`, "g");

/** Cuts a text into plain strings and {word, term}, like cut() in glossary.js. `seen`: terms on the page already. */
export function cut(text, seen = new Set(), most = MOST) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(RE)) {
    const t = meaning(m[0]);
    if (!t || seen.has(t.term) || seen.size >= most) continue;
    seen.add(t.term);
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ word: m[0], term: t });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

const SKIP = "button,a,summary,label,select,dialog,h1,h2,h3,h4,[role=status],[aria-live],.term-note,.learn,.no-words";
/** Paragraphs in view that are running text: a row of parts would fall apart if a word in it became a part of its own. */
const folded = (x) => !!x.closest("details:not([open])");
const fits = (p) => !p.closest(SKIP) && !folded(p) && p.getClientRects().length > 0 && /^(block|list-item)$/.test(getComputedStyle(p).display);

/** Looks after everything a screen draws, once it has stopped drawing. */
export function watch(main) {
  let due = 0;
  const run = () => {
    due = 0;
    if (!settings().words || isBeginner() || main.querySelector(".screen.learn")) return;
    const seen = new Set([...main.querySelectorAll(".term")].filter((b) => !folded(b)).map((b) => meaning(b.textContent)?.term || b.textContent));
    for (const p of main.querySelectorAll("p,li,dd")) {
      if (seen.size >= MOST) break;
      if (fits(p)) linkTerms([p], { seen, by: ((top) => (t, on) => cut(t, on, top))(Math.min(MOST, seen.size + ONE)) });
    }
  };
  const soon = () => { clearTimeout(due); due = setTimeout(run, 350); };
  new MutationObserver(soon).observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["open", "hidden"] });
  soon();
}
