// How the player plays: asked once, in one tap, and changed in More. It sets the stakes, the size of the table, money or big
// blinds, and how large opens usually are, as far as the trained charts can follow. What they cannot follow is said (`differ`).
//
//   meta/settings: {game: "live12" | "live25" | "online" | "unsure", stakes, seats: 6 | 7 | 8, money: true | false, opens: 0 | 4 | 5}
import { h, fill, toast } from "./util.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { bigNow, bigOpens, bigTables } from "./seats.js";
import { amountsOf, blinds, rakeWords, wholeDollars, writer } from "./table-money.js";
import { onlySure } from "./trust.js";
import { isBeginner, setBeginner } from "./beginner.js";

export const GAMES = [
  { id: "live12", name: "Live 1/2", words: "Casino or home game", set: { stakes: "live $1/$2", seats: 8, money: true, opens: 0 } },
  { id: "live25", name: "Live 2/5", words: "Casino or home game", set: { stakes: "live $2/$5", seats: 8, money: true, opens: 0 } },
  { id: "online", name: "Online", words: "Six players at a table", set: { seats: 6, money: false, opens: 0 } },
  { id: "unsure", name: "Not sure", words: "A good place to begin", set: { seats: 6, money: false, opens: 0 } },
];
/** Usual opens the charts can tell apart: they were trained on about 2.5 bb and on 4.2 bb. Every game starts with the first: live tables differ, so whose players open bigger says so in Settings. */
export const OPENS = [[0, "2 to 3 bb"], [4, "About 4 bb"], [5, "5 bb or more"]];
const isLive = (s) => /^live /.test(s.stakes);

/** Everything a game sets, in one write. Stakes chosen for online play are kept. */
export function choose(id) {
  const g = GAMES.find((x) => x.id === id);
  const now = store.get("meta", "settings") || {};
  store.put("meta", "settings", { ...now, game: id, ...(!g.set.stakes && /^live /.test(now.stakes || "") && { stakes: "NL10" }), ...g.set });
}

/** The writer for the player's own unit, read afresh each time, since settings can change. */
export const unit = () => {
  const s = settings();
  const b = s.money && blinds(s.stakes);
  return writer(b?.bb || 0, null, b && wholeDollars({ ...b, live: isLive(s) }) && b);
};
/** Words about one decision, with its amounts as the table and the buttons write them. */
/** One decision, or several where the words are about a whole hand. */
export const textOf = (...ds) => { const u = unit(); return u.money ? ((l) => (t) => u.text(t, l))(ds.filter(Boolean).flatMap(amountsOf)) : u.text; };
/** An action as a button says it. Until somebody has said how they play, big blinds are written out: at a live table nobody says "bb". */
export const full = (a) => (settings().game ? unit().full(a) : unit().full(a).replace(/ bb$/, " big blinds"));
/** One line about the game for the tutor, in place of the bare stakes. */
export function plays(s = settings()) {
  if (!s.game) return s.stakes === "NL10" ? "not said yet, so assume no stakes and name amounts in big blinds" : s.stakes;
  const u = s.money && blinds(s.stakes)?.bb;
  return [s.game === "unsure" ? "they are not sure yet which game they will play" : s.stakes, `${s.seats} seats`, s.opens && `opens at their table are usually ${s.opens === 5 ? "5 bb or more" : "about 4 bb"}`, u && `their screen shows amounts in money, 1 bb = $${u}, so name bets and pots in dollars`].filter(Boolean).join(", ");
}

/**
 * Where the charts differ from the player's game: [[title, words]]. `borrowed`: the charts for eight seats still take their
 * answers from six (seats.js looks at the charts themselves, so this goes away when they are trained).
 * `inOrder`: the charts for big opens passed their check at this table size, so the first raise is judged by them too.
 * `sure`: Practice keeps to the spots the solver is sure of (trust.js): small opens, and none from a seat that six players do not have.
 */
export function differ(s = settings(), borrowed = true, inOrder = false, sure = onlySure()) {
  const u = blinds(s.stakes);
  const $ = (x) => writer(u?.bb || 0).say(x);
  const out = [];
  if (s.opens) out.push(["Opens", `The charts know two sizes of open, 2.5 bb and 4.2 bb. ${sure ? "Practice keeps to its most reliable spots, where others open to 2 to 3 bb. Turn on Every kind of spot in Settings for" : "Practice now has"} opens of ${s.opens === 5 ? "5 bb" : "4 or 5 bb"}${isLive(s) ? `, ${s.opens === 5 ? $(5) : `${$(4)} or ${$(5)}`} at your stakes` : ""}, and the solver answers as against 4.2. The other opens stay small: with ${borrowed ? "callers or " : ""}limpers in, and with stacks under 100 bb. ${inOrder ? "When you are first in, you answer from the chart that raises to 4.2 bb." : "When you are first in, the chart you answer from still raises to 2.5 bb."}${s.opens === 5 ? " Above about 5 bb there is no chart: continue with fewer hands than you see here." : ""}`]);
  if (isLive(s)) out.push(["Limps", "The solver only limps from the small blind. When others limp, it assumes a loose, passive player. That is our model, not a count of real live players."]);
  const two = s.seats > 7;
  if (s.seats > 6) out.push(["Table", sure ? `Practice and the quick hand on Home seat ${s.seats}, and the first ${two ? "two players" : "player"} always ${two ? "fold" : "folds"}. What is left is a table of six, where our charts are most reliable. They leave one thing out: whoever folds seldom had an ace, so the others hold one a little more often. By our estimate that hardly changes your chances. For the first ${two ? "two seats" : "seat"} they are ${borrowed ? "too loose" : "less reliable"}: when somebody raises from there, continue with fewer hands than against the lojack.${s.seats === 8 ? " Nine-handed the same goes for the first three." : ""} Play seats ${borrowed ? "six" : s.seats}.`
    : borrowed ? "There are charts for up to eight seats, so nine-handed the first seat should play tighter still. For now the first two of eight seats borrow the answers of a six-player table, which is too loose for them. Practice seats six, as if the first players had folded. Play can seat eight and judges a hand once the first two have folded."
    : `Practice, the quick hand on Home and Play seat ${s.seats}.${s.seats === 8 ? " Nine-handed the first seat should play tighter still." : ""} Only pots with three or more players after the flop are dealt with six, as if the first players had folded: the seat called UTG there is your lojack.`]);
  if (s.opens) out.push(["After the flop", "Solved flops start from opens of about 2.5 bb. After a bigger open the pot is larger and the stacks are shorter against it."]);
  if (isLive(s)) out.push(["Rake", `${rakeWords(u?.bb)} Ask what yours takes: where it is more than the solver's, fold the closest calls.`]);
  if (s.money && u && u.sb * 2 !== u.bb) out.push(["Small blind", `The solver's small blind is half the big one, so the table shows $${(u.bb / 2).toFixed(2)} where yours is $${Number.isInteger(u.sb) ? u.sb : u.sb.toFixed(2)}.`]);
  return out;
}
/** Whether the bigger charts are borrowed. When the charts cannot be asked, the careful answer. */
export const isBorrowed = () => bigTables().then((ok) => !ok, () => true);

export const differList = (el = h("dl.su-differ")) => {
  const draw = ([b, ok]) => fill(el, differ(settings(), b, ok.has(b ? 6 : settings().seats)).map(([t, x]) => h("div", h("dt", t), h("dd", x))));
  fill(el, h("div", h("dd", "Looking at the charts."))); // on a slow start they are not there yet
  Promise.all([isBorrowed(), bigOpens().catch(() => new Set())]).then(draw);
  return el;
};

/**
 * What a choice has set, in a sentence: only what Practice does with it now. With the reliable spots alone it seats the player's
 * table and others open small; with every kind of spot the table is theirs once the charts are trained for it, and so are the opens.
 */
export function said(s = settings(), { sure = onlySure(), trained = bigNow() } = {}) {
  const u = blinds(s.stakes);
  return [`Practice deals ${sure || trained ? s.seats : 6} seats`, s.money && u ? `amounts in dollars, 1 bb is $${u.bb}` : "amounts in big blinds (bb)", s.opens && !sure ? `opens of ${s.opens === 5 ? "5 bb" : "4 to 5 bb"}` : "opens of 2 to 3 bb"].join(", ");
}

// The answer stays on the page until the player has read it, however often Home draws itself.
let answered = false;
export const asking = () => !settings().game || answered;
const titleOf = (g) => (/^live/.test(g.id) ? `Set for ${g.name.toLowerCase()}` : g.id === "online" ? "Set for online play" : "Set for six players");
/** The question on Home. `alone`: nothing else is asked for on the page. `done()` is called when it has been read.
 * `quick`: a hand is waiting, so what the choice has set is said in passing. Settings has all of it, also where the charts differ. */
export function setupCard({ alone, quick, done }) {
  const el = h("section.su", { "aria-label": "How you play" });
  const draw = (focus) => {
    if (!answered) {
      return fill(el, h("h2", "How do you play?"), h("p.soft", "One tap sets your stakes, table and bet sizes. You can change it later in More, under Settings."),
        // Only on a first visit: who has a history here is not new. One tap answers both questions, for a new player has no game yet.
        alone && [h("button.su-new", { type: "button", onclick: () => ((answered = true), choose("unsure"), setBeginner(true), draw(true)) }, h("b", "New to poker"), h("span", "Clear hands first, and poker words explained")), h("p.su-or.soft", "I know the game. I play:")],
        h("div.su-games", GAMES.map((g) => h("button.su-game", { type: "button", onclick: () => (choose(g.id), quick ? (toast(`${titleOf(g)}. ${g.set.seats} players, amounts in ${g.set.money ? "dollars" : "big blinds"}.`), done()) : ((answered = true), draw(true))) }, h("b", g.name), h("span", g.words)))));
    }
    const s = settings();
    const live = isLive(s);
    const g = GAMES.find((x) => x.id === s.game);
    const fresh = isBeginner();
    const words = h("p", fresh ? "You start with hands that have one clear answer. They get harder as you get them right. Tap an underlined word to see what it means. A wrong play is still called wrong." : `${said(s)}.`);
    if (!fresh && bigNow() === undefined) bigTables().then(() => fill(words, `${said(settings())}.`), () => {});
    fill(el, h("h2", { tabindex: "-1" }, fresh ? "Beginner mode is on" : titleOf(g)), words, fresh && h("p.soft", "Switch it off in More, under Settings, whenever you like."),
      live && h("details.su-more", h("summary", "Where the charts differ from your game"), differList()),
      h("div", h("button.btn", { type: "button", class: alone ? "main" : "", onclick: () => ((answered = false), done()) }, alone ? "Continue" : "Got it")));
    if (focus) el.querySelector("h2").focus({ preventScroll: true });
  };
  draw();
  return el;
}
