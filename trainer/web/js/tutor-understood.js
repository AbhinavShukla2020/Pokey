// "Check that I understood": one question about another hand at the same decision, answered from the solution, then a
// matching spot to play. Needs no connection. Whatever it says about the second hand is what the solver clearly does.
//
//   question(d)                      {cards, name, options, right, after, same} or null when no clear hand is near
//   understood(ctx, {onMatch, chat}) the part of the page: a button first, the question when it is tapped
import { h, fill, pct } from "./util.js";
import { className, classOf } from "./cards.js";
import { cardRow } from "./table.js";
import { textOf, unit } from "./setup.js";
import { certainty } from "./close-opens.js";
import { KIND, byAction, mainKind, neighbour } from "./tutor-contrast.js";
import { topicOfSpot } from "./tutor-topics.js";
import { noteStruggle } from "./tutor-memory.js";

const DOES = { fold: "folds", check: "checks", call: "calls" };
const ING = { fold: "folding", check: "checking", call: "calling" };
const hash = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const two = (x) => `${x < -0.005 ? "\u2212" : ""}${Math.abs(x).toFixed(2)} bb`;

export function question(d) {
  const mine = mainKind(d);
  if (!mine) return null;
  // Now and then the second hand plays the same way, so that "the opposite" is not always the answer.
  const flip = hash(d.sig || d.key) % 3 === 0;
  const x = neighbour(d, { same: flip }) || neighbour(d, { same: !flip });
  if (!x) return null;
  const bet = d.acts.some((a) => a.t === "b");
  const up = bet ? ["bets", "betting", "Bet"] : ["raises", "raising", "Raise"];
  const does = (k) => (k === "up" ? up[0] : DOES[k]);
  const kinds = ["fold", "check", "call", "up"].filter((k) => d.acts.some((a) => KIND(a) === k));
  if (kinds.length < 2) return null;
  const same = x.kind === mine;
  const hand = d.street ? "your hand" : className(classOf(...d.hero.cards));
  let after = `The solver ${does(x.kind)} it ${pct(x.often)} of the time${x.made ? ` with ${x.made}` : ""}.`;
  if (x.ev) {
    const other = kinds.filter((k) => k !== x.kind).map((k) => [k, Math.max(...x.ev.filter((_, i) => KIND(d.acts[i]) === k))]).sort((a, b) => b[1] - a[1])[0];
    const word = (k) => (k === "up" ? up[1] : ING[k]);
    after += ` ${word(x.kind)[0].toUpperCase()}${word(x.kind).slice(1)} is worth ${two(x.ev[x.i])}, ${word(other[0])} ${two(other[1])}.`;
  }
  const by = byAction(d.acts, d.freq);
  const often = by[mine];
  const both = Object.keys(by).filter((k) => by[k] >= 0.15).sort((a, b) => by[b] - by[a]).slice(0, 2);
  after += mine === "mix" ? ` With ${hand} it does more than one thing: it ${both.map((k) => `${does(k)} ${pct(by[k])}`).join(" and ")} of the time.` : same ? ` That is the same play as with ${hand}.` : d.freq.words ? ` With ${hand} it ${does(mine)}. ${certainty(d)}.` : ` With ${hand} it mostly ${does(mine)}, ${pct(often)} of the time${d.street ? "" : ", so the line runs somewhere between the two"}.`;
  return { cards: x.cards, name: x.name, options: kinds.map((k) => (k === "up" ? up[2] : k[0].toUpperCase() + k.slice(1))), right: kinds.indexOf(x.kind), after, same };
}

export function understood(ctx, { onMatch, chat } = {}) {
  const { decision: d } = ctx;
  const q = question(d);
  if (!q) return null;
  const el = h("div.co-check");
  const answer = (k) => {
    const ok = k === q.right;
    const about = topicOfSpot(d)?.id;
    if (!ok && about) noteStruggle(about);
    const text = textOf(d);
    // The talk below should know about it when the player asks on.
    if (chat) chat.aside = `the app asked what the solver does with ${q.name} at this same decision. The player said ${q.options[k].toLowerCase()}, which is ${ok ? "right" : "wrong"}. ${q.after}`;
    const next = onMatch && h("button.btn.small", { type: "button", onclick: onMatch }, "Deal me a matching spot");
    fill(el, h("div.co-checked", { role: "status" }, cardRow(q.cards, { small: true }), h("p", ok ? h("b.ok", "Right. ") : h("b.warn", "Wrong. "), text(q.after))), next);
    next?.focus({ preventScroll: true });
  };
  const ask = () => {
    fill(el, h("div.co-ask", cardRow(q.cards, { small: true }), h("p", h("b", `Same spot, but you hold ${q.name}. What does the solver do?`))),
      h("div.co-options", q.options.map((t, k) => h("button.btn", { type: "button", onclick: () => answer(k) }, t))));
    el.querySelector(".co-options .btn")?.focus({ preventScroll: true });
  };
  fill(el, h("button.btn.small", { type: "button", onclick: ask }, "Check that I understood"));
  return el;
}
