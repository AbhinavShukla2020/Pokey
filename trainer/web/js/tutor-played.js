// A hand the player really played, walked through in the chat: it stops at each of their own decisions and puts what the solver
// does beside what they did, with the reason. The app does all of it, so it also works without Claude. The hand is the one of the
// chat (hand-chat.js); what the solver found out is in hand-solve.js. An estimate is never called a mistake.
//
//   playedAsk(text, chat)        "walk me through the hand I played", "go on", "end this walk" -> the app's answer, or null
//   playedChips(chat)            the buttons while it goes on, or null
//   playedCard(args, ctx, env)   [[played n="2"]] one decision, [[played n="end"]] the whole hand, [[played]] a list to choose from
//   openPlayed(hand)             a chat about this hand that begins with the walk
//
// Where a walk stands is read off the turns, and every card keeps what it showed, so both survive a reload.
import { certainty, mixSaid, nearly } from "./close-opens.js";
import { ruling } from "./honest.js";
import { h, ago, fill, pct } from "./util.js";
import { SEATS, STREETS, counts, mainOf, readAct } from "./model.js";
import { name, prettyAll, read } from "./cards.js";
import { inBB } from "./dealer.js";
import { cardRow, toldActs } from "./table.js";
import { settings } from "./settings.js";
import { actions, follow, fromHistory, inChipsOf, money, problem, says, titleOf, worth } from "./hand.js";
import { wholeDollars, writer } from "./table-money.js";
import { howSure, optionWord, unsure, verdict } from "./hand-solve.js";
import { roughness } from "./tutor-facts.js";
import { crowdRough } from "./tutor-crowd.js";
import { reasonBlock, reasonOf, story } from "./tutor-spotcard.js";
import { times } from "./plain.js";
import * as store from "./store.js";

export const PLAYED = "Walk me through the hand I played";
export const STOP_IT = "End this walk";
const NUMBER = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const HEAD = "(?:ok(?:ay)?,? |please |now |can you |could you |will you |let'?s |i want to )*";
const GO = "(?:walk|guide|take|lead|talk) me through|(?:go|run|step|walk) (?:through|over)|look at|review";
const OWN = "(?:(?:the|a|my|this|that)(?: \\w+)? hand (?:that )?(?:i|we)(?: have|'ve)? (?:just )?played|(?:my|the) (?:last|latest|own|saved|imported) (?:played )?hand)";
const ASK = new RegExp(`^${HEAD}(?:${GO}) ${OWN}(?: with me| step by step)?[\\s.!?]*$`, "i");
/** With a hand on the table, "this hand" can only be that one. "Go through the whole hand with me" asks for words and stays with Claude. */
const THIS = new RegExp(`^${HEAD}(?:walk|guide|take|lead) me through (?:the|this|my)(?: whole| entire| full)? hand(?: with me| step by step| again)?[\\s.!?]*$`, "i");
const ON = /^(?:ok(?:ay)?,? )?(?:show the whole hand|go on|continue|carry on|next(?: street| step| decision)?)[\s.!?]*$/i;
const STOP = /^(?:stop|end|finish|leave)(?: (?:the|this))? (?:hand|walk)[\s.!?]*$/i;
const low = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

const spotsOf = (chat) => chat.versions?.[0]?.solve.spots || [];
/** The step on screen last: a number, "end", or null when none has begun. */
function stands(chat) {
  for (let i = chat.turns.length - 1; i >= (chat.since || 0); i--) { // since: the hand was corrected there
    const m = chat.turns[i].role === "assistant" && /\[\[played n="(\d+|end)"\]\]/.exec(chat.turns[i].text);
    if (m) return m[1] === "end" ? "end" : +m[1];
  }
  return null;
}
const mark = (n) => `[[played n="${n}"]]`;

export function playedAsk(text, chat) {
  const t = String(text).trim();
  if (!chat.versions) return ASK.test(t) ? { text: "Pick the hand. It stops at each of your own decisions and shows the solver's answer beside what you did.\n\n[[played]]" } : null;
  const spots = spotsOf(chat);
  if (ASK.test(t) || THIS.test(t)) {
    if (!spots.length) return { text: "You had no decision in this hand yet, so there is nothing to stop at." };
    return { text: `${spots.length === 1 ? "You had one decision" : `You had ${NUMBER[spots.length] || spots.length} decisions`} in this hand. Each step shows what you did beside what the solver does.\n\n${mark(1)}` };
  }
  const at = stands(chat);
  if (typeof at !== "number") return null;
  if (STOP.test(t)) return { text: mark("end") };
  if (ON.test(t)) return { text: mark(at < spots.length ? at + 1 : "end") };
  return null;
}
export function playedChips(chat, off) {
  const at = chat.versions && stands(chat);
  if (at === "end" && !off && /n="end"/.test(chat.turns.at(-1).text)) return ["What should I take from this hand?", "Which of my decisions mattered most?", "Make me a drill for spots like this"];
  if (typeof at !== "number") return null;
  const x = spotsOf(chat)[at - 1];
  const v = x && verdict(x);
  const next = chat.turns.at(-1)?.next?.[0];
  const ask = next || (!x || x.state !== "done" ? "How should I think about this decision?" : v?.tone && v.tone !== "ok" ? "What did I miss here?" : "Why is this right?");
  return [at < spotsOf(chat).length ? "Go on" : "Show the whole hand", !off && ask, STOP_IT].filter(Boolean);
}

/* ---------- one decision, as plain data ---------- */

/** The dealer counts in chips, the solver in big blinds. */
const did = (hand, a) => optionWord(hand, { ...a, to: a.to === undefined ? undefined : inBB(a.to) }, money);
/** The hand up to this decision, in its own money. */
function soFar(hand, at) {
  const out = [];
  let on = 0;
  for (const s of follow(hand, at + 1).steps.slice(0, at + 1)) {
    if (s.street > on) (on = s.street), out.push(`${STREETS[on]} ${s.board.slice(on === 1 ? 0 : -1).map(name).join(" ")}`);
    if (s.at < at && s.act && s.act.t !== "f") out.push(`${s.seats[s.act.p].name} ${says(hand, s.act)}`);
  }
  return out.slice(-16);
}
const street = (x) => STREETS[x.street];
/** Why this answer is rougher than others, or "". */
function roughWords(x, hand) {
  // Who saw the street counts, not who is left: the ranges were shaped by all of them.
  const n = follow(hand).steps.find((s) => s.street === x.street).seats.filter((s) => !s.folded).length;
  // What was decided on earlier streets shapes this one: every raise before the flop counts, up to this decision.
  const line = x.street ? preflopOf(hand) : hand.acts.slice(0, x.at);
  if (x.street && n > 2) return `${crowdRough({ street: x.street, many: n, here: true }).split(":")[0]}: a rough estimate. It is not graded, so read it as a first impression and not as the right answer.`;
  return roughness({ k: "hand", s: x.street, entry: { line, players: hand.n, stack: hand.stacks } });
}
/** The actions before the flop. */
function preflopOf(hand) {
  const n = actions(hand).findIndex((s) => s.street > 0);
  return n < 0 ? hand.acts : hand.acts.slice(0, n);
}
/** The rough count of an estimate in words. It says what was counted, never that a choice was right or wrong. */
export function guess(x, folds) {
  const crowd = x.players > 2;
  const lead = `Against ${crowd ? "everyone still in" : "the hands this betting suggests"}, your hand wins ${times(x.equity)} by a rough count.`;
  if (x.need === null || x.need === undefined) return { lines: [lead], tip: crowd ? "The more players are still in, the better a hand has to be to win at the end." : "" };
  const gap = x.equity - x.need;
  const price = `The price asks for ${times(x.need)}`;
  const next = Math.abs(gap) <= 0.05 ? "so it is close." : gap < 0 ? "and that is more than you have." : x.street < 3 ? `so the price alone would allow a call${folds ? ", but more bets can follow and you often have to give up before the end" : ""}.` : "so the price allows a call.";
  return { lines: [`${lead} ${price}, ${next}`], tip: "Before you call a bet, ask which worse hands would bet like this." };
}
async function reasons(x) {
  const { d } = x;
  const i = x.chosen ?? mainOf(d);
  if (d.estimate) {
    if (x.equity === null || x.equity === undefined) return { lines: [], tip: "", nums: [] };
    const all = x.players > 2 ? "against everyone still in at once" : "against the range this betting suggests";
    const price = x.need === null || x.need === undefined ? "" : `, and a call needs ${pct(x.need)}`;
    const fair = x.players > 2 ? ` An equal share would be ${pct(1 / x.players)}.` : "";
    const more = x.need !== null && x.equity > x.need + 0.05 && x.street < 3 && (d.freq[d.acts.findIndex((a) => a.t === "f")] || 0) >= 0.1
      ? "Folding can still be right: equity is not all won, because more bets can follow and you often have to give up before the showdown." : "";
    return { ...guess(x, !!more), nums: [`You have about ${pct(x.equity)} equity ${all}${price}.${fair}`, more].filter(Boolean) };
  }
  try {
    const [{ why }, dr] = await Promise.all([import("./why.js"), import("./drills.js")]);
    await dr.rangeEquity(d);
    return reasonOf(why(d, i));
  } catch (e) {
    console.warn("played", e);
    return { lines: [], tip: "", nums: [] };
  }
}
/** The money of a hand, kept with its cards: a hand in dollars is told in dollars throughout. */
const unitOf = (hand) => (hand.cur ? { cur: hand.cur, bb: hand.bb } : null);
const soundUnit = (u) => (u && typeof u.cur === "string" && num(u.bb) && u.bb > 0 ? u : { cur: "", bb: 1 });
const inMoney = (hand) => writer(hand.cur ? hand.bb : 0, hand.cur && ((x) => worth(hand, x)), hand.cur === "$" && wholeDollars(hand) && hand).text;
/** Goes up when decisions after the flop are graded by another rule: a card kept from before is worked out again from the hand of the chat. */
const RULES = 1;
/** What a card shows of a decision and keeps with the chat. */
export async function stepData(x, hand, n, of) {
  const s = x.step;
  const v = verdict(x);
  const base = {
    n, of, s: x.street, rules: RULES, b: s.board, c: hand.cards, p: SEATS[hand.n][hand.hero], pot: inChipsOf(hand, s.pot), call: s.toCall > 0 ? inChipsOf(hand, s.toCall) : "", h: soFar(hand, x.at), ...(x.at === 0 && { first: true }), cash: hand.cur ? 1 : 0,
    did: cap(did(hand, s.act)), sure: howSure(x, hand), rough: x.state === "done" ? roughWords(x, hand) : "", state: x.state,
  };
  if (x.state !== "done") return base;
  const { lines, tip, nums } = await reasons(x);
  const near = !unsure(x) && nearly(x.g, x.d, x.chosen);
  if (near) lines.unshift(near.say);
  const text = inMoney(hand);
  const best = mainOf(x.d);
  const l = x.d.acts.map((a) => cap(optionWord(hand, a)));
  return {
    ...base, acts: x.d.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), l, fr: x.d.freq.map((f) => Math.round(f * 1e4) / 1e4), ev: unsure(x) || !x.d.ev ? null : x.d.ev.map((e) => Math.round(e * 1e4) / 1e4), a: x.chosen, best, ...(x.d.freq.words && { said: x.d.freq.words }),
    est: unsure(x) ? 1 : 0, v, loss: !unsure(x) && x.g && counts(x.g) && x.g.loss !== null ? x.g.loss : null, lines: lines.map(text), tip: tip && text(tip), nums: nums.map(text), note: text(x.why || ""), ...(hand.cur && { unit: unitOf(hand) }),
  };
}
const num = (x) => typeof x === "number" && Number.isFinite(x);
const cards = (l, n) => Array.isArray(l) && l.length <= n && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
const strings = (l) => Array.isArray(l) && l.every((t) => typeof t === "string");
/** Storage may hold anything; only a whole record is drawn. */
const sound = (q) => !!q && cards(q.c, 2) && cards(q.b, 5) && num(q.s) && !!STREETS[q.s] && typeof q.did === "string" && strings(q.h)
  && (q.state !== "done" || (strings(q.acts) && strings(q.l) && strings(q.lines) && Array.isArray(q.fr) && q.fr.length === q.acts.length && q.l.length === q.acts.length && q.fr.every(num) && !!q.l[q.best] && (!q.ev || (q.ev.length === q.acts.length && q.ev.every(num)))));

/** The shares, or the words that stand for them (close-opens.js). */
const shares = (q) => (strings(q.said) && q.said.length === q.fr.length ? Object.assign([...q.fr], { words: q.said }) : q.fr);
/** In one line, for Claude. */
export const stepSay = (q) => `Decision ${q.n} of ${q.of} of the player's own hand, ${STREETS[q.s].toLowerCase()}: ${prettyAll(q.c)}${q.b.length ? ` on ${prettyAll(q.b)}` : ""}, pot ${q.pot}. The player: ${low(q.did)}. ${q.state !== "done" ? `No answer from the solver: ${q.sure}` : `${q.est ? "Estimate" : "Solver"}: ${mixSaid(q.l.map(low), shares(q))}.${q.v ? ` ${q.v.text}.` : ""} How exact: ${q.sure}${q.rough ? ` ${q.rough}` : ""}`}`;

/* ---------- the cards ---------- */

function stepCard(q, foot) {
  const done = q.state === "done";
  const unit = soundUnit(q.unit);
  const acts = done && q.acts.map(readAct);
  const worded = done && !!shares(q).words;
  const share = done && !worded && num(q.a) ? q.fr[q.a] : null;
  return h("figure.tv.tm-card.is-played",
    h("div.tv-head", h("div.tv-names", h("b.tv-title", `Your decision ${q.n} of ${q.of}: ${STREETS[q.s].toLowerCase()}`), h("span.tv-sub", q.b.length ? cap(read(q.c, q.b).label) : `You are in ${q.p}`))),
    h("div.tm-hand", h("div", h("small", `You, ${q.p}`), cardRow(q.c, { small: true })), q.b.length > 0 && h("div", h("small", STREETS[q.s]), cardRow(q.b, { small: true })),
      h("dl.tm-figs", h("div", h("dt", "Pot"), h("dd", q.pot)), q.call && h("div", h("dt", "To call"), h("dd", q.call)))),
    story(q), q.rough && h("p.tm-rough", q.rough),
    h("div.tm-beside", h("div", h("small", "You"), h("b", q.did), share !== null && h("span", `${q.est ? "the estimate" : "the solver"} does this ${share > 0 && share < 0.005 ? "<1%" : pct(share)}`)),
      h("div", h("small", worded ? certainty(q) : q.est ? "Estimate, mostly" : "Solver, mostly"), done ? [h("b", q.l[q.best]), h("span", worded ? q.said[q.best] : `${pct(q.fr[q.best])} of the time`)] : h("b.soft", "No answer"))),
    done && q.v && h("p.tm-result", h("b", { class: q.v.tone }, q.v.text), num(q.loss) && q.loss >= 0.005 ? `, costs about ${worth(unit, q.loss)}` : ""),
    done && toldActs(acts, shares(q), { ev: settings().showEv && q.ev, chosen: q.a, own: { act: (a) => q.l[acts.indexOf(a)], money: !!unit.cur, say: (e) => worth(unit, e) } }),
    done && reasonBlock(q),
    done && q.note && h("p.tm-exact", String(q.note)), h("p.tm-exact", String(q.sure)), foot);
}
/** The hand in a table. Nothing is added up over estimates. */
export function endData(chat) {
  const { hand, solve } = chat.versions[0];
  const rows = solve.spots.map((x) => {
    const v = verdict(x);
    return {
      street: street(x), did: cap(did(hand, x.step.act)), best: x.state === "done" ? cap(optionWord(hand, x.d.acts[mainOf(x.d)])) : "", result: x.state === "wait" ? "Still being solved" : v ? v.text : "No answer",
      loss: x.state === "done" && !unsure(x) && x.g && counts(x.g) && num(x.g.loss) ? x.g.loss : null, est: x.state === "done" && unsure(x) ? 1 : 0,
    };
  });
  const cost = rows.filter((r) => r.loss >= 0.005).sort((a, b) => b.loss - a.loss)[0];
  const sure = solve.spots.filter((x) => x.state === "done" && !unsure(x) && x.g && counts(x.g));
  const said = solve.spots.some((x) => x.state === "wait") ? "" : ruling({ near: solve.spots.filter((x) => x.state === "done" && !unsure(x) && x.g?.tied).length, judged: sure.length, bad: sure.filter((x) => x.g.score < 100).length, lost: sure.reduce((n, x) => n + (x.g.loss || 0), 0), cost: (l) => worth(hand, l) });
  return { rules: RULES, verdict: said, title: titleOf(hand), c: hand.cards, b: hand.board, rows, ...(chat.versions[0].tale && { tale: (({ head, text, rule }) => ({ head, text: inMoney(hand)(text), rule }))(chat.versions[0].tale) }), worst: cost ? `The decision that cost most: the ${cost.street.toLowerCase()}, about ${worth(hand, cost.loss)}.` : "", ...(hand.cur && { unit: unitOf(hand) }) };
}
const soundEnd = (e) => !!e && cards(e.c, 2) && cards(e.b, 5) && Array.isArray(e.rows) && e.rows.every((r) => r && strings([r.street, r.did, r.best, r.result]));
function endCard(e) {
  return h("figure.tv.tm-card.is-played",
    h("div.tv-head", h("div.tv-names", h("b.tv-title", "Your whole hand"), h("span.tv-sub", String(e.title || "")))),
    e.verdict && h("p.tm-line", h("b", String(e.verdict))),
    h("div.tm-hand", h("div", h("small", "You"), cardRow(e.c, { small: true })), e.b.length > 0 && h("div", h("small", "Board"), cardRow(e.b, { small: true }))),
    h("table.tm-diff.tm-steps-table.tm-played", h("thead", h("tr", h("td"), ["You", "Solver, mostly", "Result"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", e.rows.map((r) => h("tr", h("th", { scope: "row" }, r.street), h("td", r.did), h("td", r.best || "No answer"), h("td", r.result, num(r.loss) && r.loss >= 0.005 && h("span.num", ` ${worth(soundUnit(e.unit), r.loss)}`)))))),
    typeof e.tale?.text === "string" && h("p.tm-line", !(/^No mistake/.test(e.verdict) && /^No mistake/.test(e.tale.head)) && h("b", `${e.tale.head}. `), e.tale.text), e.tale?.rule && h("p.tm-line", h("b", "Next time: "), String(e.tale.rule)),
    e.worst && h("p.tm-line", String(e.worst)),
    e.rows.some((r) => r.est) && h("p.tm-rough", "An answer that is only an estimate is not graded: on a turn or river after a flop that is not in our library, with three or more players in, after betting before the flop that the charts do not know, or at a table of 7 or 8 where an early seat played."),
    h("p.tm-exact", "How the hand ended says nothing about how well you played: each decision is judged by what you could know then."));
}

/** The walk through an own hand that was left before its end, newest first, from what the chats have stored: {id, title, at, when}, or null. */
export function openWalk() {
  const l = store.all("chats").filter((c) => c?.hand && Array.isArray(c.turns)).sort((a, b) => (b.updated || b.at || 0) - (a.updated || a.at || 0));
  // Only the hand talked about last: an older walk was left on purpose.
  const c = l[0];
  const at = c && stands({ turns: c.turns.filter((t) => typeof t?.text === "string"), since: c.since });
  return typeof at === "number" ? { id: c.id, title: c.title, at, when: c.updated || c.at || 0 } : null;
}
/** Hands the player saved: from "Review my hands", and those they talked about with the tutor. Newest first: [{hand, when}] */
export async function savedHands(most = 6) {
  const { kept } = await import("./handhistory.js");
  const own = [];
  let bots = 0; // a session against bots keeps up to ten hands: two are listed here, so that they do not push out the real ones
  for (const x of kept()) {
    if (own.length >= most) break;
    if (x.site === "Against bots" && ++bots > 2) continue;
    const r = fromHistory(x);
    if (r.hand) own.push({ hand: r.hand, when: x.when || 0 });
  }
  const told = store.all("chats").filter((c) => c?.hand && Array.isArray(c.hand.acts) && Array.isArray(c.hand.stacks) && Array.isArray(c.hand.board)).map((c) => ({ hand: { shown: {}, notes: [], cur: "", ...c.hand }, when: c.updated || c.at || 0 }))
    .filter((x) => { try { return !problem(x.hand); } catch { return false; } });
  const seen = new Set();
  return [...own, ...told].sort((a, b) => b.when - a.when).filter((x) => { const k = JSON.stringify([x.hand.cards, x.hand.acts, x.hand.board]); return !seen.has(k) && seen.add(k); }).slice(0, most);
}
export async function openPlayed(hand) {
  const { go } = await import("./app.js");
  go("tutor", { hand, ask: PLAYED });
}
async function listCard(env) {
  const l = await savedHands().catch(() => []);
  const enter = async (how) => { const m = await import("./hand-builder.js"); how === "tap" ? m.openBuilder(null, openPlayed) : m.openText(openPlayed); };
  return {
    say: l.length ? `A list of ${l.length} hands the player saved, to choose one from: ${l.map((x) => titleOf(x.hand)).join("; ")}. None is chosen yet.` : "The player has saved no hand yet. Two buttons let them enter one.",
    el: h("figure.tv.tm-card.is-played", h("div.tv-head", h("div.tv-names", h("b.tv-title", l.length ? "Which hand?" : "No hand is saved yet"), h("span.tv-sub", l.length ? "Your latest ones" : "Enter one, then we go through it"))),
      l.length > 0 && h("ul.tv-hands", l.map((x) => h("li", cardRow(x.hand.cards, { small: true }), h("div.tv-names", h("b", titleOf(x.hand)), x.when > 0 && h("span.tv-act", ago(x.when))),
        h("button.btn.small.tv-go", { type: "button", "aria-label": `Walk through ${titleOf(x.hand)}`, onclick: () => openPlayed(x.hand) }, "Start")))),
      h("div.wrap", h("button.btn.small", { type: "button", onclick: () => enter("text") }, "Paste or describe a hand"), h("button.btn.small", { type: "button", onclick: () => enter("tap") }, "Tap one in"))),
  };
}

export async function playedCard(a, ctx, env) {
  if (a.n === undefined) return listCard(env);
  const { chat } = env;
  const box = h("div");
  const kept = env.memo() || {};
  const isNow = () => chat && String(stands(chat)) === String(a.n);
  const foot = () => isNow() && h("div.tm-foot", h("button.btn.small.main", { type: "button", onclick: () => chat.live || !isNow() || chat.send("Go on") }, +a.n < spotsOf(chat).length ? "Go on" : "Show the whole hand"));
  if (a.n === "end") {
    if (soundEnd(kept.end) && kept.end.rules === RULES && !kept.end.rows.some((r) => /Still being/.test(r.result))) fill(box, endCard(kept.end));
    else if (chat?.versions) {
      const put = () => {
        const e = endData(chat);
        fill(box, endCard(e));
        env.note({ end: e, say: `The player's own hand, all decisions: ${e.rows.map((r) => `${r.street.toLowerCase()} ${low(r.did)} (solver mostly ${low(r.best) || "no answer"}; ${low(r.result)})`).join("; ")}. ${e.worst}` });
      };
      put();
      const { solve } = chat.versions[0];
      if (!solve.over || chat.versions[0].tale === undefined) chat.work?.()?.then(put);
    } else return { el: h("p.tv-gone", "This hand was not kept."), say: "Nothing: the hand was not kept." };
    return { el: box, say: env.memo()?.say || "The whole hand." };
  }
  // The button goes when the next step is there.
  const draw = (q) => {
    const f = foot();
    fill(box, stepCard(q, f));
    if (f) {
      const off = chat.watch(() => !isNow() && (f.remove(), off()));
    }
  };
  if (sound(kept.q) && (kept.q.rules === RULES || !kept.q.s) && kept.q.state !== "wait") {
    draw(kept.q);
    return { el: box, say: kept.say || stepSay(kept.q) };
  }
  const v = chat?.versions?.[0];
  const x = v?.solve.spots[+a.n - 1];
  if (!x) return { el: h("p.tv-gone", "This step is not in the hand any more."), say: "Nothing: this step is not in the hand any more." };
  const ready = async () => {
    const q = await stepData(x, v.hand, +a.n, v.solve.spots.length);
    // Talk and lookups are about this decision from now on.
    if (isNow()) (chat.moved = true), (v.at = x.at), chat.view ? chat.look(0) : chat.bar?.draw();
    env.note({ q, say: stepSay(q) });
    draw(q);
    chat.tell();
    return stepSay(q);
  };
  if (x.state !== "wait") return { el: box, say: await ready() };
  const words = h("span.tv-sub", { role: "status" }, "The solver works on this decision");
  fill(box, h("figure.tv.tm-card.is-played", h("div.tv-head", h("div.tv-names", h("b.tv-title", `Your decision ${a.n} of ${v.solve.spots.length}`), words)), h("div.tm-hand", h("div", h("small", "You"), cardRow(v.hand.cards, { small: true })), x.step.board.length > 0 && h("div", h("small", street(x)), cardRow(x.step.board, { small: true }))),
    h("p", `You: ${low(did(v.hand, x.step.act))}.`), h("div.tv-hole", { style: { height: "90px" } })));
  chat.work();
  const more = (async () => {
    while (x.state === "wait" && !v.solve.gone) {
      await new Promise((r) => setTimeout(r, 250));
      words.textContent = v.solve.busy || "The solver works on this decision";
    }
    return x.state === "wait" ? "The hand was changed." : ready();
  })().catch((e) => (console.warn("played", e), fill(box, h("p.tv-gone", "This step could not be drawn.")), "Nothing: it could not be drawn."));
  return { el: box, say: "The solver is still working on this decision.", more };
}
