// The markers Claude writes to place a picture or a link inside an answer, and how it is told about them.
//
//   [[range who=them hand="A5s"]]     one line, a kind and simple key=value arguments
//
// Text only, no page elements: `split` cuts an answer into words and markers, whole or half written.
// What the markers draw is in tutor-show.js.

import { SEATS, order } from "./model.js";

/** Kinds, with other words Claude may reach for. */
export const KINDS = {
  range: ["chart", "grid"], ranges: ["compare_ranges", "versus"], makeup: ["composition"], plays: ["actions", "strategy"], hand: ["hands", "compare"],
  nextcard: ["next_card", "cards", "runout", "runouts"], equity: [], odds: ["pot_odds", "mdf"], line: ["street", "streets", "history"],
  example: ["examples"], study: ["spot"], solve: [], drill: ["practice"], lesson: [], past: ["mistake", "history_hand"],
  choices: ["why_not", "options", "side_by_side"], quiz: ["question"], walk: [], coach: [], played: [], spots: ["two_spots", "compare_spots"], moment: [],
  plan: ["rest", "ahead", "rest_of_hand"], whatif: ["what_if", "change"], against: ["one_or_more", "multiway"], // js/tutor-more.js
};
const KIND = new Map(Object.entries(KINDS).flatMap(([k, l]) => [k, ...l].map((x) => [x, k])));
/** The ones that are a card leading somewhere, not a drawing. */
export const LINKS = new Set(["example", "study", "solve", "drill", "lesson", "past"]);

const LONGEST = 500; // of one marker
const MOST = 4; // markers drawn in one answer

function args(s) {
  const out = {};
  let last = null;
  // key="value", key=value, or a bare word that carries on an unquoted value: line=f f r2.5
  const re = /([a-z][a-z_]*)\s*=\s*(?:"([^"]*)"|\u201c([^\u201d]*)\u201d|'([^']*)'|([^\s"']+))|(\S+)/gi;
  for (let m; (m = re.exec(s)); ) {
    if (m[1]) {
      const k = m[1].toLowerCase();
      const quoted = m[2] ?? m[3] ?? m[4];
      if (!Object.hasOwn(out, k)) out[k] = (quoted ?? m[5]).slice(0, 200).trim();
      last = quoted === undefined ? k : null;
    } else if (last) out[last] = `${out[last]} ${m[6]}`.slice(0, 200);
  }
  return out;
}

/** "range who=them" to {kind, args}; kind is null for one that does not exist. */
export function readMark(body) {
  const m = /^\s*(?:show\s+)?([a-z][a-z_-]*)\b:?/i.exec(body);
  const kind = m ? KIND.get(m[1].toLowerCase().replace(/-/g, "_")) || null : null;
  return { kind, args: m ? args(body.slice(m[0].length)) : {} };
}

/** What is left in front of a marker that was put in a list or in code quotes: [the words, how many quotes]. */
function before(t) {
  const q = /(`{1,3})[a-z]*[ \t]*\n?[ \t]*$/.exec(t);
  if (q) t = t.slice(0, q.index);
  return [t.replace(/(^|\n)[ \t]*(?:[-*>]|\d+[.)])[ \t]*$/, "$1"), q ? q[1].length : 0];
}

/**
 * An answer in pieces: {text} or {kind, args, src, open}. `live` is an answer still being written: what could be
 * the start of a marker is then held back, and a marker without its end comes as `open`.
 */
export function split(text, live = false) {
  const out = [];
  const seen = new Set();
  let rest = String(text || "");
  let cut = false; // the piece before this one was a marker
  let quotes = 0; // code quotes opened before a marker, to be dropped after it as well
  const words = (t, next) => {
    if (cut) {
      const q = quotes && new RegExp(`^\\s*\`{1,${quotes}}`).exec(t);
      if (q) t = t.slice(q[0].length), quotes = 0;
      t = t.replace(/^[ \t]*[.,;:](?=\s|$)/, "");
    }
    let n = 0;
    if (next) [t, n] = before(t);
    else if (live) [t] = before(t.replace(/\[$/, ""));
    quotes = n || quotes;
    if (t.trim()) out.push({ text: t });
  };
  for (;;) {
    const at = rest.indexOf("[[");
    if (at < 0) break;
    const body = rest.slice(at + 2);
    const gap = body.search(/\n\s*\n/);
    let end = body.indexOf("]]");
    if (end > LONGEST || (gap >= 0 && gap < end)) end = -1;
    words(rest.slice(0, at), true);
    cut = true;
    if (end < 0) {
      if (live && gap < 0 && body.length <= LONGEST) {
        // The kind is known once something follows it.
        const { kind } = readMark(body);
        if (kind && /^\s*[a-z_-]+[\s\]]/i.test(body)) out.push({ kind, args: {}, src: "", open: true });
        return cap(out);
      }
      // Never finished: the line it stands on goes, the rest of the answer stays.
      const nl = body.indexOf("\n");
      rest = nl < 0 ? "" : body.slice(nl);
      continue;
    }
    const src = body.slice(0, end).trim().replace(/\s+/g, " ");
    const m = readMark(src);
    if (m.kind && !seen.has(src)) out.push({ ...m, src, open: false });
    seen.add(src);
    rest = body.slice(end + 2);
  }
  words(rest, false);
  return cap(out);
}
function cap(l) {
  let n = 0;
  return l.filter((x) => x.text !== undefined || ++n <= MOST);
}
const FOLLOW = /\n+[\s*_#-]*(?:follow[\s-]?ups?|next questions?)\b[\s*_]*:?[\s*_]*([\s\S]*)$/i;
/** Take the line with follow-up questions off an answer: {text, next}. `live`: it is still being written. */
export function followUps(raw, live) {
  const m = FOLLOW.exec(raw);
  if (!m) return { text: live ? raw.replace(/\n+[\s*_#-]*f(o(l(l(o(w)?)?)?)?)?$/i, "") : raw, next: [] };
  const next = m[1].split(/\||\n/).map((x) => x.replace(/^[\s\-*\d.)]+/, "").replace(/[*_`]/g, "").trim()).filter((x) => x.length > 5 && x.length < 90).slice(0, 3);
  return { text: raw.slice(0, m.index).trim(), next };
}
/** The request for that line, in the first message of every chat. */
export const FOLLOW_HELP = `The line below your answer:
End every answer with one more line of its own, unless a note from the app says otherwise:
Follow-ups: first | second
Put in two questions this player would want to ask next about what you just said, in their own words, each under 60 characters, that the facts or a lookup can answer. The app takes the line off and makes buttons of it.`;

/** The words alone, for previews. */
export const plainText = (t) => split(t).filter((x) => x.text !== undefined).map((x) => x.text.trim()).join("\n\n");

/* ---------- what Claude is told ---------- */

/** `has`: {spot: "post" | "pre" | null, street, facing, drills: [[id, name]], byName: [[id, name]] only on request, lessons: [id], flops: [text], past} */
export function showHelp(has) {
  const { players: seats = 6, stack = 100, stacks } = has.table || {};
  const to = (f) => [...Array(seats - f).fill("f")].join(" "); // folds up to the last f seats
  const many = has.spot === "many"; // a pot with three or more players
  const here = !!has.spot;
  const post = has.spot === "post";
  const flops = has.flops?.length > 0;
  return `Pictures and links:
You can place a picture or a link inside an answer by writing a marker alone on its own line, exactly where it helps:
[[range who=them hand="A5s"]]
The app looks everything up in the solver and draws it. You choose what to show; the app supplies every number. The player never sees the marker itself.

When: use one if the answer is about a whole range, about several hands or cards at once, or if the player should try something. A single frequency or a definition needs only words. One per answer is usual, two at most. The words around it must make sense without it, so never write "as you can see below" and nothing else, and never claim what a picture shows unless the facts or a lookup told you.

Which spot: ${many ? `with nothing else, a marker is about the current decision, with all the players in the pot. ${has.rough || "The solution is rough."} The app writes that under every picture; say it yourself too when you draw a conclusion from one, and never call a figure from it exact. then="check; bet 33%; fold" walks on from here as far as the pot is stored. ` : here ? "with nothing else, a marker is about the current decision. " : "this chat has no decision of its own, so name the spot with line or flop. "}${post ? `then="${has.facing ? "call; Th; check" : "check; bet 33%; call; Th"}" goes on from there: actions by both players and cards, in order. ` : ""}line="${to(3)} r2.5 f" is any preflop spot, written as in preflop_lookup, ${seats} seats in the order ${order(seats).map((i) => SEATS[seats][i]).join(", ")} (f fold, c call, r2.5 raise to 2.5, a all-in), with ${stacks ? "the stacks of this hand" : `${stack} bb`}; players=${seats === 6 ? 8 : 6} for another table, stack=40 for other stacks. Text and picture must be about the same table, so look up and show the same line, players and stack.${flops ? ` flop="BTN vs BB, Kd8c5h" is the start of a stored flop, and then= goes on from it. Stored: ${has.flops.join("; ")}.` : ""} who= is me, them, or a seat like BTN.

Pictures:
[[range who=BTN line="${to(3)} r2.5"]] the 13x13 chart of one player: actions if they are to act, otherwise the hands they still have. hand="A5s" marks one hand, hand="QQ+, AKs" a group${post ? ', hand="flush draws" a kind of hand' : ""}.
[[ranges]] ${many ? "two players' ranges and the difference; a= and b= pick the seats, and their equity is the two against each other, without the others" : "both players' ranges and the difference, for questions about who the board or the spot favours. a= and b= pick seats"}.
[[makeup]] ${many ? "the ranges of all players in the pot" : "both ranges"} by hand type: strong, medium, draws, nothing. who= for one player.
[[plays]] which kinds of hands take each action.
${here ? `[[choices]] two actions of the current decision side by side, with how often, worth, folds, equity when called and price for both: use it for "why not the other action?". Alone it sets the player's choice beside the solver's; a="call" b="raise" name two.
` : ""}${(post || many) && has.street < 3 ? `[[plan]] the rest of the hand after the solver's play: every next card, whether it helps or hurts the hand${many ? "" : ", and once the app has solved them how often the hand is bet on each"}. Use it for "what am I hoping for" and "how many streets".
` : ""}${post || many ? `[[whatif]] one thing changed, with the answer before and after: change=kicker, suit, size (of the bet faced)${many ? "" : ", seat (acting first or last), stack"} or player (one more or fewer, where it is solved). Alone it lets the player pick.
[[against]] the same flop with one opponent and with more: bets, bluffs, strong hands and how often draws win.
` : ""}[[hand hand="A5s"]] one hand: how often each action, with its EV. hand="A5s, A4s, KQo" compares up to 5 at the same spot.
${here || flops ? `[[nextcard]] how equity changes with every next card. what=strategy shows how the next card is bet.
` : ""}${many ? `[[equity]] the player's hand against all opponents at once, beside an equal share, and against each one alone.
` : ""}[[equity a="AhKh" b=them]] who wins how often${many ? " against one opponent" : ""}. a and b: me, them, a hand, or a range; board="Kd8c5h" for another board.
[[odds]] the price of a call and how much of a range has to continue, as a drawn sum. pot=10 bet=7.5 for an invented example.
${here ? `[[line]] the hand street by street.
` : ""}If you want to show a range that is your own guess, such as a loose player's, write range="22+, A2s+, KTo+" with label="loose caller". The player sees it marked as your estimate. This works in range, and as a= or b= in ranges and equity.

${(here && !many) || flops ? `[[spots]] two spots side by side with both ranges and what differs most, for "why bet here but check there?". Alone it picks a contrast to this hand itself. Name the second spot with other_line, other_flop or other_then${post ? '; other_hand="KQo" compares two hands at this spot' : ""}.
` : ""}
Links, shown as a card to tap:
${(here && !(many && has.ungraded)) || flops ? `[[example kind=opposite]] real hands the app finds at this spot: opposite (same kind of hand, the solver does the reverse), similar (a new hand on the same idea, answer hidden), ${many ? "" : "bluff, value, "}call, fold, close.
` : ""}${has.drills?.length ? `[[example drill=${has.drills[0][0]}]] a fresh hand from a drill to try. [[drill id=${has.drills[0][0]}]] starts one. Drills: ${has.drills.map(([id, n]) => `${id} (${n})`).join(", ")}.${has.byName?.length ? ` The solver is less sure of the spots in these, so never suggest one yourself; link it only when the player asks for such spots, and say that the answers are rougher there: ${has.byName.map(([id, n]) => `${id} (${n})`).join(", ")}.` : ""}
` : ""}[[study]] opens the same spot in Study. Takes line, flop and then.
${post && has.street < 3 || flops ? `[[solve then="${post && has.facing ? "call; Th" : "check; check; Th"}"]] lets the player solve one turn or river card with a tap and see the result in the chat.
` : ""}${has.lessons?.length ? `[[lesson id=${has.lessons[0]}]] a lesson. Lessons: ${has.lessons.join(", ")}.
` : ""}${has.past ? `[[past]] one of the player's own earlier hands with the same mistake, if there is one.
` : ""}${has.drills?.length ? `[[quiz topic="turn barrels"]] a question the player answers in the chat, graded by the solver, for "quiz me". Never write a quiz question of your own.
` : ""}Offer a link when the player should do something next, not in every answer. If check_visual is available, call it before relying on what a picture will show, and before you talk about the hands an example brings up.`;
}
