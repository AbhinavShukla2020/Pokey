// Quick notes of hands and the log of live sessions: what is kept, and what it says in words. No page in here.
//
// Both are documents in `meta`, told apart by `kind`, so nothing that counts practice (`sessions`) ever sees them:
//   meta/note-<uid>  {kind: "note", when, cards: [a, b] or hand: "AKs", seat?, did?, players?, won?, text?, session?, done?}
//     hand     in place of cards when the suits were not said: "AKs", "AKo" or "77"
//     seat     name of the seat at a table of the size that was asked ("CO"); did one of DID, before the flop
//     players  how many saw the flop, the player among them: 2, 3, 4, 5 for five or more, 0 for no flop
//     end      how it ended for the player, one of ENDS
//     won      dollars, less than 0 for a loss; done: key of the finished hand (own-hands.js)
//   meta/live-<uid>  {kind: "live", start, end?, sb, bb, n, in, out?, buys?}
//     buys     the buy-ins one by one, only believed while they add up to `in`
//     in, out  dollars bought in for, all buy-ins together, and cashed out; n players at the table, 8 also for nine
// Whatever is missing was not said, and nobody may fill it in without asking.
import * as store from "./store.js";
import { SEATS } from "./model.js";
import { prettyAll } from "./cards.js";
import { settings } from "./settings.js";
import { dollars } from "./table-money.js";
import { uid } from "./util.js";

export const DID = [["raise", "Raised"], ["call", "Called a raise"], ["3bet", "3-bet"], ["limp", "Limped pot"], ["allin", "All in"]];
export const PLAYERS = [[2, "2"], [3, "3"], [4, "4"], [5, "5 or more"], [0, "No flop"]];
export const ENDS = [["fold", "I folded"], ["took", "They folded"], ["show", "Showdown"], ["runout", "All in, cards to come"]];
const HOUR = 36e5;
/** A session still open after that long was forgotten. */
export const LONG = 18 * HOUR;

const isHand = (t) => /^([2-9TJQKA])(\1|(?!\1)[2-9TJQKA][so])$/.test(t || "");
const rank = (r) => (r === "T" ? "10" : r);
/** "A♥ K♦", or "AK suited" where the suits were not said. */
export const cardsSay = (x) => (x.cards ? prettyAll(x.cards) : `${rank(x.hand[0])}${rank(x.hand[1])}${{ s: " suited", o: " offsuit" }[x.hand[2]] || ""}`);
const docs = (kind) => store.all("meta").filter((d) => d.kind === kind);
export const notes = () => docs("note").filter((d) => (Array.isArray(d.cards) && d.cards.length === 2) || isHand(d.hand)).sort((a, b) => b.when - a.when);
export const toFinish = () => notes().filter((x) => !x.done);
export const noteOf = (key) => notes().find((x) => x.done === key);
/** Without what was not said. */
const plain = (x) => Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== undefined && v !== null && v !== "" && k !== "id" && k !== "at"));
/** Keeps a note and returns its id. */
export function saveNote({ id = "note-" + uid(), ...x }) {
  store.put("meta", id, plain({ ...x, kind: "note" }));
  return id;
}
/** Changes a note and leaves the rest as it is kept by now, which another device or tab may have changed meanwhile. `was`: the note as it was shown. */
export const changeNote = (id, more, was) => saveNote({ ...(store.get("meta", id) || was), ...more, id });
export const dropNote = (id) => store.remove("meta", id);

export const sessions = () => docs("live").sort((a, b) => b.start - a.start);
export const saveSession = ({ id = "live-" + uid(), ...x }) => (store.put("meta", id, plain({ ...x, kind: "live" })), id);
/** Hands stay when their session goes. */
export const dropSession = (id) => store.remove("meta", id);
export const openSession = () => sessions().find((s) => !s.end);
/** The session being played now; one that was never ended does not count. */
export const current = (now = Date.now()) => sessions().find((s) => !s.end && now - s.start < LONG);

/** A hand of the session that is still being played: its grades and answers wait until that has ended. Help is for before and after, not for the table. */
export const held = (x) => !!x.session && current()?.id === x.session;
/** The buy-ins of a session one by one. An older version of the app adds to `in` alone: then they are not known. */
export const buysOf = (s) => (Array.isArray(s.buys) && s.buys.length && Math.abs(s.buys.reduce((a, b) => a + b, 0) - s.in) < 0.005 ? s.buys : null);
/** One more buy-in, or without `paid` the last one taken back. */
export function rebuy(s, paid) {
  const now = { ...(store.get("meta", s.id) || s), id: s.id }; // another device may have added one too
  const buys = buysOf(now) || [now.in];
  const next = paid ? [...buys, paid] : buys.slice(0, -1);
  if (next.length) saveSession({ ...now, buys: next, in: next.reduce((a, b) => a + b, 0) });
}

/** How many seats a note offers: those of the session, else those of the player's usual game, else a full table. */
export const seatsNow = (session = current()) => session?.n || (settings().game && settings().game !== "unsure" ? settings().seats : 8);

export const signedDollars = (x) => (x > 0 ? "+" : "") + dollars(x);
export const stakesSay = (s) => `${dollars(s.sb)}/${dollars(s.bb)}`;

/** A note in words, one sentence for each thing that was said. */
export function told(x) {
  return [
    x.hand && `You had ${cardsSay(x)}.`,
    x.seat && `You were in ${x.seat}.`,
    { raise: "You raised before the flop.", call: "You called a raise before the flop.", "3bet": "You 3-bet before the flop.", limp: "Nobody raised before the flop.", allin: "You were all in before the flop." }[x.did],
    x.players === 0 ? "There was no flop." : x.players > 0 && `${x.players === 5 ? "Five or more" : ["", "", "Two", "Three", "Four"][x.players]} players saw the flop.`,
    { fold: "You folded.", took: "They folded to you.", show: "It went to a showdown.", runout: "You were all in with cards to come: from there on it was luck." }[x.end],
    x.won === 0 ? "You broke even." : x.won && `You ${x.won > 0 ? "won" : "lost"} ${dollars(Math.abs(x.won))}.`,
    x.text && `"${x.text}"`,
  ].filter(Boolean);
}
/** The same, short, for a row in a list. */
export const brief = (x) => [x.hand && cardsSay(x), x.seat, x.did && DID.find(([k]) => k === x.did)?.[1].toLowerCase(), x.players === 0 ? "no flop" : x.players && `${x.players === 5 ? "5 or more" : x.players} to the flop`].filter(Boolean).join(", ");

/** What a note knows about the table, and what has to be asked: {n, seat, sb, bb, ask}. Stacks are never in a note. */
export function tableOf(x, session = x.session && store.get("meta", x.session)) {
  const n = session?.n >= 2 && session.n <= 8 ? session.n : undefined;
  const blinds = session?.bb > 0;
  return { n, seat: x.seat, ...(blinds && { sb: session.sb, bb: session.bb }), ask: [!n && "n", !(x.seat && (!n || SEATS[n].includes(x.seat))) && "seat", !blinds && "blinds", "stacks"].filter(Boolean) };
}

/**
 * Where a hand told action by action does not fit its note, in a sentence, or "". acts: actions() of hand.js; folds and all.
 * n: players at the table; flop: whether there was one; over: the hand has ended; won: dollars by the rules, null while that is not known. Only said, never corrected: either can be the mistake.
 */
export function differs(x, { acts, n, flop, over, won }) {
  const pre = acts.filter((a) => a.street === 0);
  if (!flop && !over) return ""; // still before the flop
  let raises = 0;
  const mine = new Set();
  let allin = false;
  for (const a of pre) {
    const up = a.act.t === "r" || a.act.t === "b";
    if (a.mine) mine.add(up ? (raises ? "3bet" : "raise") : a.act.t === "c" && raises ? "call" : "");
    if (up) raises++;
    allin ||= !!a.act.allin;
    if (a.mine && a.act.allin) mine.add("allin");
  }
  const did = { raise: mine.has("raise") || mine.has("3bet"), call: mine.has("call"), "3bet": mine.has("3bet"), limp: !raises, allin: mine.has("allin") }[x.did];
  if (did === false) return { raise: "Your note says that you raised before the flop. Here you do not.", call: "Your note says that you called a raise. Here you do not.", "3bet": "Your note says that you 3-bet. Here you do not.", limp: "Your note says that nobody raised before the flop. Here somebody does.", allin: "Your note says that you were all in before the flop. Here you are not." }[x.did];
  const saw = flop ? n - pre.filter((a) => a.act.t === "f").length : allin ? null : 0;
  if (x.players !== undefined && saw !== null && Math.min(5, saw) !== x.players) return `Your note says that ${x.players === 0 ? "there was no flop" : `${x.players === 5 ? "five or more" : x.players} players saw the flop`}. Here ${saw ? `it is ${saw}` : "there is none"}.`;
  if (x.won !== undefined && typeof won === "number" && (Math.sign(won) !== Math.sign(x.won) || Math.abs(won - x.won) > Math.max(10, Math.abs(x.won) * 0.25)))
    return `Your note says ${signedDollars(x.won)}, this hand comes to about ${signedDollars(Math.round(won))}. A bet or a stack may be off.`;
  return "";
}

/* ---------- the log ---------- */

export const hours = (s, now = Date.now()) => Math.max(0, ((s.end || now) - s.start) / HOUR);
export const net = (s) => (s.end && typeof s.out === "number" ? s.out - s.in : null);
export function lasted(h) {
  const min = Math.round(h * 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}

/** Live hands an hour, and how far one hand's result usually lies from the average, in bb: the figure lifetime() in playbot.js uses too. */
const PACE = 30;
const SWING = 9;
/**
 * Ended sessions together: {n, hours, net, swing}. `swing`: how many dollars luck alone moves such a total as a rule (one standard deviation).
 * There is no rate per hour in here on purpose.
 */
export function totals(list = sessions()) {
  const done = list.filter((s) => net(s) !== null);
  return {
    n: done.length, hours: done.reduce((t, s) => t + hours(s), 0), net: done.reduce((t, s) => t + net(s), 0),
    swing: Math.sqrt(done.reduce((t, s) => t + (SWING * s.bb) ** 2 * PACE * hours(s), 0)),
  };
}
/** What such a total says about how somebody plays: next to nothing. */
export function honestly(t) {
  if (!t.n) return "";
  const about = t.swing >= 100 ? Math.round(t.swing / 50) * 50 : Math.max(5, Math.round(t.swing / 5) * 5);
  const size = `A rough estimate, for ${PACE} hands an hour: luck alone usually moves a total like this by about ${dollars(about)}, up or down.`;
  return t.hours < 300 ? `${lasted(t.hours)} of poker ${t.hours < 40 ? "says almost nothing" : "still says very little"} about how well you play. ${size}`
    : `${size} Even after 1,000 hours a win rate can be off by about 3 big blinds an hour, so do not read one out of this.`;
}
