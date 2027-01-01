// "Your own spots again": decisions of the player's own hands, dealt again as they stood at the table. Mistakes are mixed with as many decisions that were
// right, so that being asked gives nothing away. Nothing is solved and nothing new is judged: only decisions that already have a grade that counts are dealt.
//
//   dealable(hands)          every decision that can be dealt again: [{key, id, hand, at, street, d, step, was, right, g, said, kinds}]
//   roundOf(list, seen)      the ones of a round, at most ROUND, or [] while there is nothing to mix
//   verdictOn(x, kind)       {v: "right" | "wrong" | "open", same} for a new answer
//   show(root, {close, open, unitOf, icon})   the page, go("more", {page: "again"})
//
// Only the kind of play is asked: fold, check, call, bet or raise. Sizes are left out everywhere, because a stored flop cannot grade them (menu.js).
// meta/own-again: {kind: "own-again", seen: {<id>: [time, 1 right | 0 not]}}, the last KEEP. No score, no average and no level counts these answers.
import { h, fill, sum } from "./util.js";
import * as store from "./store.js";
import { STREETS, byKind, counts, grade, kindOf } from "./model.js";
import { leadFromLine, shutLine, wrongFromLine } from "./menu.js";
import { classOf, name } from "./cards.js";
import { follow, fromHistory } from "./hand.js";
import { guessedFrom, judge, kept, keyOf, later, onceEach, realOnes } from "./own-hands.js";
import { unsure } from "./hand-solve.js";
import { amountsOf } from "./table-money.js";

export const ROUND = 10;
const KEEP = 300;
const DAY = 864e5;
/** A spot answered right rests this long, one that was missed comes back the next day. */
export const REST = { right: 21 * DAY, wrong: 0.8 * DAY };

const right = (g) => g.score === 100;
/** A kept answer after the flop without its solution, with what grade() has to know of it: how far off it can be and which line its pot has. */
const again = (y, line, flop) => ({ ...y.d, exploit: y.exploit ?? 0, view: y.street === 1 ? { ...(shutLine(line, flop) && { ungraded: "pot" }), close: y.m, wrong: wrongFromLine(line), ...(!y.d.toCall && { lead: leadFromLine(line, y.d.hero.seat) }) } : null });

export function verdictOn(x, kind) {
  if (kind === x.was) return { v: x.right ? "right" : "wrong", same: true };
  // After a bet on the river a call and a fold can have a grade where a raise has none (byPrice in model.js), and the kept answer does not say so.
  if (x.street === 3 && x.d.toCall > 0 && kind === "raise") return { v: "open", same: false };
  const g = grade(x.d, x.kinds.find((k) => k.kind === kind).i, { simple: true });
  return { v: !counts(g) ? "open" : right(g) ? "right" : "wrong", same: false };
}

export async function dealable(hands) {
  const out = [];
  for (const hand of onceEach(realOnes(hands))) {
    const own = fromHistory(hand).hand;
    if (!own) continue;
    const { steps } = follow(own);
    const from = guessedFrom(hand);
    const add = (street, at, d, i, g, said) => {
      if (street >= from || !g || !counts(g) || !(i >= 0) || !steps[at] || steps[at].end) return;
      const x = { key: keyOf(hand), id: `${keyOf(hand)}|${at}`, hand, at, street, d, step: steps[at], was: kindOf(d.acts[i]), right: right(g), g, said, kinds: byKind(d) };
      // The rules have to say the same of the old play as its grade does. A size that was wrong is no question about the kind of play either.
      const now = grade(d, i, { simple: true });
      if (!counts(now) || right(now) !== x.right) return;
      // There has to be a right play and a wrong one, or there is nothing to answer.
      const all = x.kinds.map((k) => verdictOn(x, k.kind).v);
      if (all.includes("right") && all.includes("wrong")) out.push(x);
    };
    for (const v of await judge(hand).catch(() => [])) {
      const d = v.decision;
      if (v.grade && !(d.view?.seats?.[d.view.seat]?.reach[classOf(...hand.cards)] < 0.02)) add(0, v.i, d, v.chosen, v.grade);
    }
    const line = own.acts.slice(0, steps.filter((s) => s.street === 0 && s.act).length).map(String);
    const flop = own.board.slice(0, 3).map(name).join("");
    for (const y of later(hand) || []) if (!unsure(y) && y.from !== "own" && y.m !== null) add(y.street, y.at, again(y, line, flop), y.chosen, y.g, y.said);
  }
  return out;
}

const mix = (l, random) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
export function roundOf(list, seen = {}, { now = Date.now(), random = Math.random } = {}) {
  const due = list.filter((x) => !seen[x.id] || now - seen[x.id][0] > (seen[x.id][1] ? REST.right : REST.wrong));
  const taken = new Set();
  const take = (l, n) => l.filter((x) => taken.size < ROUND && n > 0 && !taken.has(x.key) && (n--, taken.add(x.key))); // one spot a hand: a second one would show how the first went on
  const wrong = due.filter((x) => !x.right).sort((a, b) => (b.g.loss || 0) - (a.g.loss || 0) || a.g.score - b.g.score);
  const good = due.filter((x) => x.right);
  const n = Math.min(ROUND / 2, new Set(wrong.map((x) => x.key)).size, new Set(good.map((x) => x.key)).size);
  const bad = take(wrong, n);
  // The right ones look like the wrong ones: the same street, the same question.
  const like = (x, y) => (x.street === y.street) * 2 + (x.d.toCall > 0 === y.d.toCall > 0) + (x.was !== y.was) * 0.5;
  const fine = bad.flatMap((b) => take(mix(good, random).sort((x, y) => like(y, b) - like(x, b)), 1));
  return fine.length ? mix([...bad.slice(0, fine.length + 1), ...fine], random) : [];
}

const DOC = "own-again";
export const seen = () => store.get("meta", DOC)?.seen || {};
function note(x, ok) {
  const all = Object.entries({ ...seen(), [x.id]: [Date.now(), ok ? 1 : 0] }).sort((a, b) => b[1][0] - a[1][0]).slice(0, KEEP);
  store.put("meta", DOC, { kind: DOC, seen: Object.fromEntries(all) });
}

const DO = { fold: "Fold", check: "Check", call: "Call", raise: "Raise" };
const DID = { fold: "folded", check: "checked", call: "called", raise: "raised" };
const ING = { fold: "Folding", check: "Checking", call: "Calling", raise: "Raising" };
const bets = (x) => !(x.d.toCall > 0) && x.d.acts.some((a) => a.t === "b");
const word = (l, x, kind) => (kind === "raise" && bets(x) ? (l === DO ? "Bet" : l === DID ? "bet" : "Betting") : l[kind]);

/** What stands under the verdict: the new answer next to the one at the table. */
export function beside(x, kind, v) {
  const did = word(DID, x, x.was);
  if (v === "open") return `At the table you ${did}, and that was ${x.right ? "right" : "wrong"}. For ${word(ING, x, kind).toLowerCase()} the solver has no safe verdict here, so this answer counts neither way.`;
  if (x.right) return v === "right" ? "You had this one right at the table too." : `At the table you ${did}, and that was right.`;
  if (kind === x.was) return `You ${did} at the table too. It was wrong then and it still is.`;
  return v === "right" ? `At the table you ${did}. This time you found the better play.` : `At the table you ${did}. That was wrong, and so is this.`;
}
/** The end of a round in words, from [{x, v}]. */
export function sumUp(done) {
  const ok = done.filter((y) => y.v === "right").length;
  const judged = done.filter((y) => y.v !== "open").length;
  const old = done.filter((y) => !y.x.right && y.v !== "open");
  const fixed = old.filter((y) => y.v === "right").length;
  const lost = done.filter((y) => y.x.right && y.v === "wrong").length;
  if (!judged) return { head: "No answer was judged", text: "For what you chose this time the solver has no safe verdict, so none of it counts. These spots come back." };
  return {
    head: `${ok} of ${judged} right`,
    text: [old.length > 0 && (fixed === 0 ? `None of the ${old.length === 1 ? "mistakes" : `${old.length} mistakes`} from the table is fixed yet.` : `Of ${old.length} ${old.length === 1 ? "mistake" : "mistakes"} from the table you now got ${fixed} right.`),
      lost > 0 && `${lost} that you had right at the table went wrong this time.`,
      fixed > 0 && "One right answer can be luck or memory. These hands come back in three weeks.", done.some((y) => y.v === "wrong") && "What you missed comes back tomorrow."].filter(Boolean).join(" "),
  };
}

/** The way in, on My hands. Empty while there is no round. */
export async function againCard(hands, start) {
  const list = roundOf(await dealable(hands), seen());
  return list.length < 2 ? null : h("section.hh-enter.oa-card", h("h2", "Your own spots again"),
    h("p.soft", `${list.length} decisions from your hands, dealt as they were. Some you got wrong, some right, and nothing tells you which.`), h("div.wrap", h("button.btn.main", { type: "button", onclick: start }, "Play them again")));
}

export function show(root, { close, open, unitOf, icon }) {
  let alive = true;
  let keys = null;
  const main = h("div.hh.oa");
  const top = (text) => h("div.hh-bar", h("button.btn.quiet.small.back", { type: "button", onclick: close }, icon("M15 5l-7 7 7 7"), "My hands"), h("h1.hand-title", "Your own spots"), text && h("span.soft.num", text));
  fill(root, main);
  fill(main, top(), h("p.soft", { role: "status" }, "Looking through your hands."));
  const nothing = () => fill(main, top(), h("p", "Nothing to deal right now. It needs hands with a mistake and hands that were played right, both judged by the solver. Spots you just played rest for a while."));
  (async () => {
    const [{ pokerTable, cardRow }, { mixBars }, { reason }] = await Promise.all([import("./table.js"), import("./grid.js"), import("./hand-results.js")]);
    const list = roundOf(await dealable(kept()), seen());
    if (!alive) return;
    if (!list.length) return nothing();
    const done = [];
    const ask = () => {
      const x = list[done.length];
      if (!x) return end();
      const u = unitOf(x.hand);
      const { step } = x;
      const shown = performance.now();
      const dock = h("div.hh-dock.oa-dock");
      const pick = (kind, e) => {
        if (keys !== choose || (e?.detail > 0 && performance.now() - shown < 300)) return; // the second half of a double tap on Next
        answer(x, kind, dock, u);
      };
      const choose = (n) => x.kinds[n] && pick(x.kinds[n].kind);
      keys = choose;
      const faces = step.toCall > 0.005 ? `${u.chips(step.toCall)} to call.` : "Nobody has bet.";
      fill(dock, h("p.replay-say", { role: "status", tabindex: "-1" }, h("b", STREETS[x.street]), `. You are ${step.seats[step.hero.seat].name}. ${faces}`),
        h("div.acts", x.kinds.map((k) => h("button.act", { type: "button", style: { "--c": { fold: "var(--fold)", check: "var(--call)", call: "var(--call)", raise: "var(--bet2)" }[k.kind] }, onclick: (e) => pick(k.kind, e) }, word(DO, x, k.kind)))));
      fill(main, top(`${done.length + 1} of ${list.length}`), h("div.hh-stage", pokerTable(step, { num: u.num })), dock);
    };
    const answer = (x, kind, dock, u) => {
      const { v } = verdictOn(x, kind);
      done.push({ x, kind, v });
      v !== "open" && note(x, v === "right");
      const why = h("div.oa-why");
      // The reason first. Before the flop there is one for every answer, after it the one kept with the play at the table.
      const put = (s, about) => s?.text && fill(why, about && h("p.soft.small", about), h("p.hh-why", u.text(s.text, amountsOf(x.d))), s.tip && h("p.hh-rule", h("b", "Remember: "), u.text(s.tip, amountsOf(x.d))));
      if (x.street) put(x.said, kind !== x.was && `${word(ING, x, x.was)}, your play at the table:`);
      else reason(x.d, x.kinds.find((k) => k.kind === kind).i).then((s) => alive && put(s), () => {});
      const share = x.kinds.map((k) => sum(k.all.map((j) => x.d.freq[j])));
      if (x.d.freq.words) share.words = x.kinds.map((k) => x.d.freq.words[k.i]);
      const next = h("button.btn.main", { type: "button", onclick: ask }, done.length < list.length ? "Next" : "How it went");
      keys = (n, enter) => enter && ask();
      fill(dock, h("div.hh-grade", { role: "status", class: { right: "ok", wrong: "bad", open: "soft" }[v] }, h("i", icon({ right: "check", wrong: "cross", open: "near" }[v])), h("b", { right: "Right", wrong: "Wrong", open: "Not judged" }[v])),
        h("p", beside(x, kind, v)), why,
        h("details", h("summary", "The numbers"), mixBars(x.kinds.map((k) => (k.kind === "raise" ? { t: bets(x) ? "b" : "r", to: x.d.acts[k.i].to } : x.d.acts[k.i])), share, { chosen: x.kinds.findIndex((k) => k.kind === kind), own: { act: (a) => word(DO, x, kindOf(a)) } }), h("p.soft.small", "How often the solver plays this hand each way.")),
        next);
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    };
    const end = () => {
      keys = null;
      const s = sumUp(done);
      const title = h("h2", { tabindex: "-1" }, s.head);
      fill(main, top(), h("section.hh-enter", title, h("p", s.text), h("div.wrap", h("button.btn.main", { type: "button", onclick: close }, "Done"))),
        h("ul.oa-list", done.map(({ x, kind, v }) => h("li", h("button.morerow", { type: "button", onclick: () => open("hand:" + x.key) }, h("span.oa-mark", { class: { right: "ok", wrong: "bad", open: "soft" }[v] }, icon({ right: "check", wrong: "cross", open: "near" }[v])), cardRow(x.hand.cards, { small: true }),
          h("span", h("b", `${STREETS[x.street]}: you ${word(DID, x, kind)}`), h("small", `At the table you ${word(DID, x, x.was)}, which was ${x.right ? "right" : "wrong"}`)))))));
      title.focus({ preventScroll: true });
      scrollTo(0, 0);
    };
    ask();
  })().catch((e) => (console.warn("own again", e), alive && fill(main, top(), h("p", "That could not be loaded. Check the connection."), h("button.btn", { type: "button", onclick: () => (alive = false, show(root, { close, open, unitOf, icon })) }, "Try again"))));
  const key = (e) => {
    if (!keys || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,select,textarea,[role=dialog]")) return;
    if (/^[1-9]$/.test(e.key)) keys(+e.key - 1);
    else if (e.key === "ArrowRight") keys(-1, true);
  };
  addEventListener("keydown", key);
  return () => ((alive = false), removeEventListener("keydown", key));
}
