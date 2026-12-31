// The hand a talk is about. On a wide Tutor screen it is a stage beside the talk: the table as far as you have
// stepped, the streets, and the solver's answer on the app's own action tiles. Anywhere narrower it is pinned above
// the talk, small once the talk has begun, and opens with a tap.
//
//   handStrip(chat, {onEdit, onWhatIf})  a hand the player brought (hand-chat.js), with its "what if" versions
//   overview(chat)                       that hand decision by decision, for the head of the talk
//   spotStrip(chat)                      the practice spot of a chat from tutor.js: its decision, or the stored answer
//   tiles(list), spotTable(attempt)      the parts, for the front of the Tutor screen
import { h, fill, ago, bb, pct } from "./util.js";
import { icon } from "./app.js";
import { GRADES, SEATS, STREETS, actColor, counts, labelOf, readAct, toneOf } from "./model.js";
import { noLonger } from "./guessed-answers.js";
import { markOfStored, storedAs } from "./size-mark.js";
import { shutTurn } from "./multiway-lib.js";
import { card, cardRow, pokerTable, tableTop } from "./table.js";
import { seg } from "./tools.js";
import { inChipsOf, money, says } from "./hand.js";
import { unit } from "./setup.js";
import { howSure, optionWord, unsure, verdict } from "./hand-solve.js";
import { inWords } from "./close-opens.js";

const BACK = "M15 5l-7 7 7 7";
const ON = "M9 5l7 7-7 7";
const DOWN = "M6 9.5l6 6 6-6";
const UP = "M6 14.5l6-6 6 6";
const wide = matchMedia("(min-width: 981px)");
// A phone, upright or on its side: there the hand would leave the talk no room.
const phone = matchMedia("(max-width: 760px), (max-width: 980px) and (max-height: 500px)");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const btn = (label, d, onclick, disabled) => h("button.btn.quiet.ticon", { type: "button", "aria-label": label, title: label, disabled, onclick }, icon(d));
const share = (x) => pct(x, x > 0 && x < 0.0995 ? 1 : 0);

/* ---------- parts ---------- */

/** The share of a tile, or the word that stands for it (close-opens.js). */
const told = (x) => x.said ?? share(x.f);
const inShort = (list) => list.filter((q) => q.f >= 0.02 || q.mine || q.said).sort((a, b) => b.f - a.f).slice(0, 3);

/** list: [{label, f, worth, top, color, mine}], filled as high as the solver takes each action. `small` is one line of them. */
export function tiles(list, { small = false } = {}) {
  return h("div", { class: small ? "hs-mini" : "acts told", role: "list", "aria-label": "How often the solver takes each action" }, list.map((x) => h(small ? "div" : "div.tell", {
    role: "listitem", class: x.mine ? "mine" : "", style: { "--c": x.color, "--f": (x.said === undefined ? x.f : 0).toFixed(3) }, "aria-label": `${x.mine ? "Your choice: " : ""}${x.label}${told(x) && `, ${told(x)}`}${x.worth ? `, worth ${x.worth}` : ""}`,
  }, small ? [h("span", x.label), h("b", told(x))] : [x.said === undefined && h("i"), h("span", x.label), told(x) && h("b", { class: x.said === undefined ? "" : "asword" }, told(x)), x.worth && h("small", { class: x.top ? "top" : "" }, x.worth), x.mine && h("em", "You")])));
}
/** From a decision's options, in the player's unit. */
const tilesOf = (acts, freq, ev, pot, mine) => {
  const best = ev ? Math.max(...ev) : 0;
  return acts.map((a, i) => ({ label: unit().act(a, { pot }), f: freq[i], said: freq.words?.[i], worth: ev && (unit().money ? unit().say(ev[i]) : `${ev[i].toFixed(2)} bb`.replace("-", "\u2212")), top: ev && ev[i] >= best - 0.005, color: actColor(a, acts), mine: mine === i }));
};
/** The same for a hand in the player's own money. */
function tilesFor(hand, x) {
  const { acts, freq, ev } = x.d;
  const best = ev ? Math.max(...ev) : 0;
  const worth = (e) => (Math.abs(e) < 0.005 ? money(hand, 0) : (e < 0 ? "\u2212" : "") + money(hand, Math.abs(e)));
  return acts.map((a, i) => ({ label: cap(optionWord(hand, a)), f: freq[i], said: freq.words?.[i], worth: ev && worth(ev[i]), top: ev && ev[i] >= best - 0.005, color: actColor(a, acts), mine: x.chosen === i }));
}

/** The table at one step, with every amount in the money the player told the hand in. */
export function handTable(hand, s) {
  const x = (v) => (hand.cur ? +inChipsOf(hand, v).replace(/[^\d.]/g, "") : v);
  const d = { ...s, title: "", acts: [], freq: [], pot: x(s.pot), seats: s.seats.map((q) => ({ ...q, stack: x(q.stack), bet: x(q.bet) })) };
  const el = pokerTable(d);
  if (hand.cur) {
    const put = (n, v) => n && /^\d/.test(n.textContent) && (n.textContent = inChipsOf(hand, v));
    el.setAttribute("aria-label", `Poker table. Pot ${inChipsOf(hand, s.pot)}.`);
    el.querySelectorAll(".plate span").forEach((n, i) => put(n, s.seats[i].stack));
    const bets = s.seats.filter((q) => q.bet > 0);
    el.querySelectorAll(".bet b").forEach((n, i) => put(n, bets[i].bet));
    put(el.querySelector(".pot b"), s.pot);
    const small = el.querySelector(".pot small");
    if (small) small.textContent = ` (${inChipsOf(hand, s.pot - bets.reduce((a, q) => a + q.bet, 0))} before bets)`;
  }
  return el;
}

const okCards = (l, n) => Array.isArray(l) && l.length <= n && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
/** A table drawn from a stored answer alone: board, pot and the player's cards, until the whole spot is back. */
export function spotTable(a) {
  const cards = okCards(a?.c, 2) ? a.c : [];
  return h("div.felt", { role: "img", "aria-label": "Poker table" }, tableTop(),
    h("div.middle", h("div.board", (okCards(a?.b, 5) ? a.b : []).map((c) => card(c))), a?.pot > 0 && h("div.pot", "Pot ", h("b", unit().num(a.pot)))),
    h("div.seat.hero", { style: { left: "50%" } }, h("span.cards.mine", cards.map((c) => card(c))), a?.p && h("span.plate", h("b", String(a.p)))));
}
/** Tiles of a stored answer. Anything odd in storage gives none. */
export function spotTiles(a, showEv = true) {
  if (!Array.isArray(a?.acts) || !Array.isArray(a.f) || a.f.length !== a.acts.length || a.f.some((x) => !Number.isFinite(x))) return [];
  if (shutTurn(a)) return [];
  const acts = a.acts.map((x) => readAct(String(x)));
  const ev = showEv && Array.isArray(a.e) && a.e.length === acts.length && a.e.every(Number.isFinite) ? a.e : null;
  return tilesOf(acts, inWords(a, a.f.map((x) => x / 100)), ev, a.s ? a.pot : undefined, a.a);
}
export { toneOf };

const foldBtn = (small, onclick) => h("button.btn.quiet.ticon.hs-fold", { type: "button", "aria-expanded": String(!small), "aria-label": small ? "Show more of the hand" : "Show less of the hand", onclick }, icon(small ? DOWN : UP));

/* ---------- a hand the player brought ---------- */

/**
 * chat: a HandChat. Draws its version in view and keeps the step looked at (`version.at`) up to date.
 * onEdit(), onWhatIf() open the builder.
 */
export function handStrip(chat, { onEdit, onWhatIf }) {
  const el = h("section.hs", { "aria-label": "The hand" });
  let folded = null; // the player's choice; by itself it folds on a phone once the talk has begun

  function draw() {
    const v = chat.version;
    const { hand, solve } = v;
    const steps = solve.steps;
    v.at = Math.max(0, Math.min(steps.length - 1, v.at ?? 0));
    const s = steps[v.at];
    const me = (p) => p === hand.hero;
    const x = solve.spots.find((y) => y.at === v.at);
    const big = wide.matches && !!el.closest(".docked");
    const small = !big && (folded ?? (phone.matches && chat.turns.length > 0));
    const to = (k) => ((v.at = k), draw());
    const nm = SEATS[hand.n];
    const said = s.act ? `${me(s.act.p) ? "You" : nm[s.act.p]} ${me(s.act.p) ? says(hand, s.act).replace(/^(\w+)s\b/, "$1") : says(hand, s.act)}` : steps.length === 1 ? "Before anyone acts" : s.actor >= 0 ? `${me(s.actor) ? "Your turn" : `${nm[s.actor]} to act`}` : "The end of the hand";
    const first = [0, 1, 2, 3].map((k) => steps.findIndex((y) => y.street === k && !y.end));
    const mark = x && verdict(x);
    const done = x && x.state === "done";
    const next = !x && (solve.spots.find((y) => y.at > v.at) || solve.spots.at(-1));
    // How each street went, once it is known: the worst of the player's decisions there.
    const went = (k) => solve.spots.filter((y) => y.street === k && !unsure(y)).map((y) => verdict(y)?.tone).sort((a, b) => ["bad", "warn", "ok"].indexOf(a || "ok") - ["bad", "warn", "ok"].indexOf(b || "ok"))[0];
    const streets = seg([0, 1, 2, 3].filter((k) => first[k] >= 0).map((k) => [k, STREETS[k]]), s.street, (k) => {
      // The player's own decision on that street, or else its first action.
      const own = solve.spots.find((y) => y.street === k);
      to(own ? own.at : first[k]);
    }, "Street");
    [0, 1, 2, 3].filter((k) => first[k] >= 0).forEach((k, i) => went(k) && streets.children[i].append(h("i.hs-went", { class: went(k), title: { ok: "Played well", warn: "Slightly off", bad: "A mistake" }[went(k)] })));
    el.classList.toggle("small", small);
    fill(el,
      chat.versions.length > 1 && h("div.hs-versions", seg(chat.versions.map((y, k) => [k, k ? `What if ${k}` : "As played"]), chat.view, (k) => chat.look(k), "Version of the hand"), chat.view > 0 && h("p.hs-label", v.label)),
      h("div.hs-top", cardRow(hand.cards, { small: true }), h("span.hs-seat", nm[hand.hero]), s.board.length > 0 && cardRow(s.board, { small: true }), h("span.hs-pot", h("small", "Pot "), h("b", inChipsOf(hand, s.pot)))),
      h("div.hs-step", btn("Step back", BACK, () => to(v.at - 1), v.at === 0), h("p", { "aria-live": "polite" }, h("small", STREETS[s.street] + " "), h("b", said)), btn("Step forward", ON, () => to(v.at + 1), v.at === steps.length - 1),
        foldBtn(small, () => ((folded = !small), draw()))),
      small && (done ? tiles(inShort(tilesFor(hand, x)), { small: true }) : x && h("p.hs-short.soft", x.state === "wait" ? (solve.busy || "Waiting for the solver") + "." : x.why)),
      !small && h("div.hs-more",
        h("div.hs-table", handTable(hand, s)),
        h("div.hs-row.hs-streets", streets),
        h("div.hs-dock",
          x && h("div.hs-say", { role: "status" },
            h("p", mark && h("b.hs-mark", { class: mark.tone }, mark.text + ". "),
              done ? h("small.soft", x.from === "sampled" && !/estimate/i.test(howSure(x, hand)) ? "Estimate. " : "", howSure(x, hand), x.why ? " " + x.why : "") : h("span.soft", x.state === "wait" ? (solve.busy ? solve.busy + "." : "Waiting for the solver.") : x.why))),
          done && tiles(tilesFor(hand, x)),
          x?.state === "wait" && h("div.acts.hs-wait", { "aria-hidden": "true" }, h("i"), h("i"), h("i")),
          !x && h("div.hs-idle", h("p.soft", solve.busy ? { role: "status", class: "hs-busy" } : {}, solve.busy ? solve.busy + "." : next ? "Step to one of your decisions to see what the solver does." : "You have no decision in this hand yet."),
            next && h("button.btn.small", { type: "button", onclick: () => to(next.at) }, `Your ${next.at > v.at ? "next " : ""}decision`)),
          solve.note && s.street === 0 && h("small.soft", solve.note + ".")),
        h("div.hs-row.hs-do", h("button.btn.small.quiet", { type: "button", onclick: () => onWhatIf() }, "What if"), chat.view === 0 && h("button.btn.small.quiet", { type: "button", onclick: () => onEdit() }, "Correct it"),
          chat.view > 0 && h("button.btn.small.quiet", { type: "button", onclick: () => chat.drop(chat.view) }, "Remove"))));
    // Stepping with the arrows keeps the focus on the arrow that was used.
    if (draw.key) el.querySelector(`[aria-label="${draw.key}"]:not(:disabled)`)?.focus({ preventScroll: true }), (draw.key = null);
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".hs-step button");
    if (b) draw.key = b.getAttribute("aria-label");
  }, true);
  for (const m of [wide, phone]) m.addEventListener("change", () => el.isConnected && draw());
  draw();
  return { el, draw };
}

/** Every decision with its verdict; a tap goes to it. */
export function overview(chat) {
  const el = h("section.ho", { "aria-label": "Your decisions" });
  function draw() {
    const { hand, solve } = chat.version;
    const l = solve.spots;
    el.hidden = !l.length;
    const marks = l.map(verdict);
    const bad = marks.filter((m, i) => m && !unsure(l[i]) && (m.tone === "warn" || m.tone === "bad")).length;
    const known = l.filter((x, i) => marks[i] && !unsure(x)).length; // an estimate grades nothing
    const rough = marks.some(Boolean);
    const n = (k) => (k === 1 ? "One decision" : `${k} decisions`);
    fill(el,
      h("p.ho-sum", !solve.over ? "The solver is going through your hand." : !known ? rough ? "Nothing here can be graded: the answers are only estimates. We can still go through the hand." : "The solver has no answer for this hand, but we can still talk it through." : bad ? `${n(bad)}${l.length > 1 ? ` of ${l.length}` : ""} ${bad === 1 ? "is" : "are"} worth a second look.` : known < l.length ? `Nothing wrong in the ${n(known).toLowerCase()} the solver could check.` : l.length === 1 ? "You played it the way the solver does." : `All ${l.length} decisions hold up.`),
      h("ul", l.map((x, i) => {
        const m = marks[i];
        const lost = !unsure(x) && x.g?.loss >= 0.05 ? `${hand.cur ? money(hand, x.g.loss) : bb(x.g.loss) + " bb"} lost` : "";
        return h("li", h("button", { type: "button", onclick: () => chat.step(x.at) }, h("span.soft", STREETS[x.street]), h("b", cap(says(hand, x.step.act).replace(/^(\w+)s\b/, "$1"))),
          h("span.ho-mark", { class: m?.tone || "soft" }, m ? m.text : x.state === "wait" ? "Solving" : "Not solved", lost && h("small.soft", lost))));
      })));
  }
  draw();
  return { el, draw };
}

/* ---------- a spot from practice ---------- */

/** Null while the chat has no hand. `draw()` takes over the solver's decision once it is back. */
export function spotStrip(chat) {
  const now = () => [chat.ctx.decision, chat.attempt];
  if (!now().some(Boolean) || (chat.ctx.decision && !(chat.ctx.decision.hero?.cards?.length === 2))) return null;
  const el = h("section.hs.is-spot", { "aria-label": "The hand" });
  let open = false;
  let drawn;
  let table;
  function draw(force) {
    const [d, a] = now();
    const key = d || a;
    const big = wide.matches && !!el.closest(".docked");
    const small = !big && !open;
    if (!force && drawn?.key === key && drawn.small === small) return;
    if (drawn?.key !== key || !table) table = d ? pokerTable(d, { num: unit().num }) : spotTable(a);
    drawn = { key, small };
    const cards = d ? d.hero.cards : okCards(a.c, 2) ? a.c : [];
    const board = d ? d.board : okCards(a.b, 5) ? a.b : [];
    // A spot of a drill that is not answered yet keeps its answer to itself.
    const list = a ? spotTiles(a) : chat.ctx.chosen !== undefined && chat.ctx.chosen !== null || !d.drill ? tilesOf(d.acts, d.freq, d.ev, d.street ? d.pot : undefined, chat.ctx.chosen) : [];
    const title = d?.title || a?.n || chat.title;
    const story = (d?.history || []).filter((x) => !/ folds$/.test(x) && !/^(Flop|Turn|River) /.test(x)).slice(-3).join(", ");
    const was = a && (noLonger(a) ? { grade: "unsure" } : storedAs(a));
    const g = GRADES[was?.grade];
    const lost = was?.loss === undefined ? a?.l : was.loss;
    el.classList.toggle("small", small);
    fill(el,
      h("div.hs-top", cardRow(cards, { small: true }), h("span.hs-seat", d ? d.seats[d.hero.seat].name : a.p || ""), board.length > 0 && cardRow(board, { small: true }), h("span.hs-pot", h("small", "Pot "), h("b", unit().num(d ? d.pot : a.pot || 0))), foldBtn(small, () => ((open = !open), draw(true)))),
      h("div.hs-step", h("p", h("b", title), h("small", unit().text(story) || (a?.t ? ago(a.t) : "")))),
      small && list.length > 0 && tiles(inShort(list), { small: true }),
      !small && h("div.hs-more", h("div.hs-table", table),
        list.length > 0 && h("div.hs-dock", g && h("div.hs-say", h("p", h("b.hs-mark", { class: toneOf(was) }, labelOf(was) + ". "), h("small.soft", counts(was) && lost >= 0.005 ? `It cost ${unit().money ? unit().say(lost) : `${lost.toFixed(2)} bb`}.` : "", counts(was) && markOfStored(a)?.mark === "unsure" ? "Which size is best cannot be told here." : "", a.t ? ` You played this ${ago(a.t)}.` : ""))), tiles(list))));
  }
  for (const m of [wide, phone]) m.addEventListener("change", () => el.isConnected && draw());
  draw();
  return { el, draw };
}
