// The rest of a hand, one thing changed, and more opponents against one: three cards of the tutor. What is on them is worked out
// in tutor-ahead.js, tutor-whatif.js and tutor-versus.js.
//
//   [[plan]]                     the next cards, good and bad, and how the hand goes on
//   [[whatif]]  [[whatif change=kicker]]   one change, the answer before and after it (kicker, suit, size, seat, stack, player)
//   [[against]]                  the same flop with one opponent and with more
//   planStrip(d) -> {el, stop()}  the first one in short, under a practice answer; null when there is nothing to plan
import { h, fill, pct, signed } from "./util.js";
import { pretty, prettyAll } from "./cards.js";

import { actColor, actLabel } from "./model.js";
import { cardRow } from "./table.js";
import { MOVES, aheadExact, aheadOf } from "./tutor-ahead.js";
import { change, offers, saySide } from "./tutor-whatif.js";
import { versus } from "./tutor-versus.js";
import { cardGrid, frame } from "./tutor-pictures.js";
import { roughness } from "./tutor-facts.js";
import { solving } from "./engine.js";
import { handheld } from "./spare.js";
import { Gone } from "./tutor-spot.js";

const no = (t) => { throw new Gone(t); };
const low = (t) => t[0].toLowerCase() + t.slice(1);
const swatch = (c) => h("i.tv-dot", { style: { background: c } });

/* ---------- the rest of the hand ---------- */

/** What is known about one card, in short sentences. */
export function cardSay(a, c) {
  const x = a.at(c);
  if (!x || x.eq === undefined) return `${pretty(c)}: not worked out yet.`;
  const out = [`${pretty(c)}: you win ${a.many > 2 ? "about " : ""}${pct(x.eq)}, ${Math.abs(x.d) < 0.005 ? "no change" : `${signed(x.d * 100, 0)} points`}.`];
  const o = x.own;
  if (!o || o.none) return out.join(" ");
  out.push(o.bet < 0.01 ? "The solver checks." : `The solver bets ${pct(o.bet)} of the time${o.bet >= 0.2 && o.value !== null ? `, ${o.value ? "for value" : "mostly to make them fold"}` : ""}.`);
  if (o.bet >= 0.2 && o.afterBet) out.push(`After a call it bets ${pct(o.afterBet.bet)} of rivers.`);
  if (o.facing) out.push(`Facing a bet it folds ${pct(o.facing.fold)}.`);
  return out.join(" ");
}
const NONE = "There is no rest of this hand to plan: the solver folds, all the money goes in, or its answer is in doubt.";

function planBody(a, { alive = () => true, waited = true } = {}) {
  const lead = h("p.ta-lead", { "aria-live": "polite" });
  const list = h("ul.ta-list");
  const line = h("p.ta-card", { "aria-live": "polite" });
  const state = h("div.ta-state");
  const exact = h("p.tm-exact");
  let shown = null;
  const { d } = a;
  const deck = cardGrid([...d.board, ...d.hero.cards], (c) => ((shown = c), pick()));
  deck.el.classList.add("ta-deck");
  // The cards are narrow on a phone, so two full-size buttons go from card to card as well.
  const step = (by) => {
    const l = [...deck.at.keys()].filter((c) => a.deck.includes(c));
    const at = l.indexOf(shown);
    const c = at < 0 ? l[by > 0 ? 0 : l.length - 1] : l[(at + by + l.length) % l.length];
    deck.at.get(c).click();
  };
  const walk = h("div.ta-walk", h("button.btn.quiet", { type: "button", "aria-label": "Card before", onclick: () => step(-1) }, "\u2039"), line, h("button.btn.quiet", { type: "button", "aria-label": "Next card", onclick: () => step(1) }, "\u203a"));
  const pick = () => (line.textContent = shown === null ? "Tap a card to see what it does." : cardSay(a, shown));
  const go = () => a.solve({ waited: true });
  function draw() {
    if (!alive()) return a.stop();
    for (const [c, b] of deck.at) {
      const x = a.at(c);
      if (!x || x.eq === undefined) continue;
      const by = Math.abs(x.d) < MOVES ? 0.18 : 0.4 + Math.min(1, Math.abs(x.d) / 0.3) * 0.5;
      b.style.background = Math.abs(x.d) < MOVES ? "" : `color-mix(in oklab,var(--p${x.d > 0 ? 0 : 1}) ${Math.round(by * 80)}%,var(--panel))`;
      b.classList.toggle("bets", !!x.own && x.own.bet >= 0.5);
      b.setAttribute("aria-label", cardSay(a, c));
    }
    pick();
    const l = a.lines();
    const plan = l.find((x) => x.id === "plan");
    lead.textContent = plan ? plan.text : "";
    lead.hidden = !plan;
    fill(list, l.filter((x) => x !== plan).map((x) => h("li", { "data-id": x.id }, x.text)));
    const n = a.deck.length;
    fill(state, a.many > 2 || a.solved ? null : a.running ? [h("span.ta-bar", { role: "progressbar", "aria-valuemin": 0, "aria-valuemax": n, "aria-valuenow": a.done }, h("i", { style: { width: pct(a.done / n) } })), h("span.soft.num", `Solving each ${a.street}: ${a.done} of ${n}`)]
      : [h("span.soft", a.error || `The plan for betting needs every ${a.street} solved.`), h("button.btn.small", { type: "button", onclick: () => (go(), draw()) }, a.done ? "Go on" : "Solve them")]);
    state.hidden = !state.childNodes.length;
    exact.textContent = `${aheadExact(a)} ${d.multi ? "" : roughness(d)}`.trim();
  }
  const off = a.watch(draw);
  draw();
  if (waited) go(), draw();
  const cap = h("p.tv-cap.ta-cap", swatch("var(--p0)"), h("span", "helps"), swatch("var(--p1)"), h("span", "hurts"), a.many > 2 ? null : [h("i.ta-mark"), h("span", "mostly bet")]);
  return { parts: [lead, deck.el, cap, walk, list, state, exact], stop: () => (off(), a.stop()) };
}
const subOf = (a, s) => `${s.said}. You win ${a.many > 2 ? "about " : ""}${pct(a.now)} now`;

export async function planCard(_, ctx, env) {
  const d = ctx.decision;
  if (!d) no("A plan needs a hand. Open one from Practice or bring your own.");
  if (d.street === 3) no("After the river there is no next card to plan for.");
  if (!d.street) no("The plan for later streets can be made once there is a flop.");
  const a = aheadOf(d) || no(NONE);
  const s = await a.start();
  if (!s || !(await a.chances(env.alive)) || a.now === null) no(NONE);
  const body = planBody(a, { alive: env.alive });
  const words = () => `The rest of the hand, ${low(s.said)}: ${a.lines().map((l) => l.text).join(" ")} ${aheadExact(a)}`;
  const more = a.many > 2 ? undefined : Promise.resolve(a.running).then(words);
  return { say: words(), more, el: frame("plan", { title: `The rest of the hand: every ${a.street}`, sub: subOf(a, s) }, body.parts) };
}

/** Under a practice answer. The chances come at once. A computer also solves the cards by itself; a phone does so when it is asked. */
export function planStrip(d) {
  const a = aheadOf(d);
  if (!a) return null;
  const say = h("p.ta-short", h("span.soft", "Looking at the cards to come...")); // its room is there from the start: what stands below must not move when the words come
  const room = h("div.ta-room");
  const btn = h("button.btn.small", { type: "button", "aria-expanded": "false", onclick: () => toggle() }, "See every card");
  const el = h("section.co-plan", { "aria-label": "The rest of the hand" }, h("div.ta-top", h("h4", "The rest of the hand"), btn), say, room);
  let gone = false;
  let body = null;
  let timer;
  const draw = () => {
    const l = a.lines();
    const by = (id) => l.find((x) => x.id === id)?.text;
    fill(say, by("plan") && h("b", by("plan"), " "), [by("good"), by("bad")].filter(Boolean).join(" ") || by("flat"));
  };
  function toggle() {
    if (body) body.stop(), (body = null), fill(room);
    else {
      body = planBody(a, { alive: () => !gone });
      fill(room, h("div.tv.is-plan", body.parts));
    }
    btn.textContent = body ? "Close" : "See every card";
    btn.setAttribute("aria-expanded", String(!!body));
    say.hidden = !!body;
  }
  const off = a.watch(() => !gone && draw());
  a.chances(() => !gone).then((ok) => {
    if (gone) return;
    if (!ok) return void (el.hidden = true);
    draw();
    // Later than the coach begins to speak, so that whoever goes straight on to the next hand costs nothing.
    if (!handheld()) timer = setTimeout(() => !gone && a.solve(), 2500);
  }).catch(() => (el.hidden = true));
  return { el, stop: () => ((gone = true), clearTimeout(timer), off(), body?.stop(), a.stop()) };
}

/* ---------- one thing changed ---------- */

const ASKED = [["kicker", /kick|side/], ["suit", /suit|colou?r/], ["size", /siz|bet/], ["seat", /seat|posit|place/], ["stack", /stack|deep|depth|short/], ["player", /play|oppon|more|multi/]];
export async function whatifCard(a, ctx, env) {
  const d = ctx.decision;
  if (!d?.street) no("One thing can be changed in a hand after the flop. This chat has none.");
  const list = await offers(d);
  if (!list.length) no("Nothing in this spot can be changed fairly: the solver's answer is not firm enough here.");
  const want = a.change && ASKED.find(([, re]) => re.test(String(a.change).toLowerCase()))?.[0];
  if (a.change && !list.some((x) => x.id === want)) no(want === "player" ? "This flop has not been solved with another number of players." : "That cannot be changed fairly in this spot.");
  const out = h("div.ta-out", { "aria-live": "polite" });
  const row = h("div.ta-row", { role: "group", "aria-label": "What to change" }, list.map((x) => h("button.ta-pick", { type: "button", "aria-pressed": "false", "data-id": x.id, onclick: () => run(x.id) }, x.label)));
  const kept = new Map();
  let now = 0;
  /** The solver may be taken over by another spot once; then this one simply comes after it. */
  const firm = async (id, opt) => {
    for (let go = 0; ; go++) try {
      return await change(d, id, opt);
    } catch (e) {
      if (!/stopped/.test(e.message) || go > 1 || !env.alive()) throw e;
      do await new Promise((r) => setTimeout(r, 300)); while (solving() && env.alive());
    }
  };
  async function run(id) {
    const me = ++now;
    [...row.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
    const wait = h("p.soft", ["seat", "stack"].includes(id) ? "Solving the changed spot" : "Looking it up");
    if (!kept.has(id)) fill(out, wait);
    try {
      if (!kept.has(id)) kept.set(id, await firm(id, { onProgress: (p) => p?.ms > 700 && (wait.textContent = `Solving the changed spot, ${Math.round(p.ms / 1000)} s`) }));
      if (me !== now) return null;
      const x = kept.get(id);
      fill(out, both(x));
      env.note({ say: sayChange(x), id });
      return x;
    } catch (e) {
      if (me === now) fill(out, h("p.soft", e instanceof Gone ? e.message : /stopped/.test(e.message) ? "The solver was needed elsewhere. Tap again." : "That could not be solved here."));
      if (!(e instanceof Gone) && !/stopped/.test(e.message)) console.warn("what if", id, e);
      return null;
    }
  }
  const first = want || env.memo()?.id || list[0].id;
  const x = await run(list.some((y) => y.id === first) ? first : list[0].id);
  return {
    say: x ? sayChange(x) : `The player can change one thing: ${list.map((y) => low(y.label)).join(", ")}.`,
    el: frame("whatif", { title: "What if one thing were different?", sub: `${prettyAll(d.hero.cards)} on ${prettyAll(d.board)}` }, row, out),
  };
}
export const sayChange = (x) => `One thing changed (${low(x.title)}): ${x.words} ${x.sides.map(saySide).join(". ")}. ${x.verdict}${x.moved ? " " + x.moved.text : ""}${x.why ? ` After the change: ${x.why}` : ""} ${x.exact}`;
function both(x) {
  const ids = x.sides[0].rows.map((r) => r.id).filter((id) => x.sides[1].rows.some((r) => r.id === id)); // a figure of one side alone compares nothing
  const cell = (s, id) => s.rows.find((r) => r.id === id)?.text ?? "";
  const label = (id) => x.sides.flatMap((s) => s.rows).find((r) => r.id === id).label;
  return [
    h("p.tm-line", x.words),
    h("p.ta-lead", x.verdict),
    h("div.tm-two.ta-two", x.sides.map((s, i) => {
      const most = Math.max(...s.freq);
      return h("div.tm-side", h("b", s.name), h("span.soft", i ? "After" : "Before"), cardRow(s.cards, { small: true }),
        h("ul.ta-acts.num", s.acts.map((y, k) => h("li", { class: s.freq[k] === most ? "top" : "" }, h("span", actLabel(y, { pot: s.pot })), h("b", s.freq[k] > 0 && s.freq[k] < 0.01 ? "<1%" : pct(s.freq[k])), h("i", { style: { width: pct(s.freq[k]), background: actColor(y, s.acts) } })))));
    })),
    h("table.tm-diff.num", h("tbody", ids.map((id) => h("tr", { class: x.moved?.id === id ? "most" : "" }, h("th", { scope: "row" }, label(id)), x.sides.map((s) => h("td", cell(s, id))))))),
    x.moved && h("p.tm-line", x.moved.text),
    x.why && h("p.tm-line", h("b", "Why now: "), x.why),
    h("p.tm-exact", x.exact),
  ];
}

/* ---------- more opponents ---------- */

export async function versusCard(_, ctx) {
  const v = (await versus(ctx.decision || null)) || no("No flop is stored both with one opponent and with more.");
  const head = v.n.map((n) => (n === 1 ? "One opponent" : `${n} opponents`));
  const bar = (x, k) => h("span.ta-meter", h("i", { class: "p" + k, style: { width: pct(x) } }), h("b", pct(x)));
  return {
    say: `${v.note ? v.note + " " : ""}${v.lines.map((l) => l.text).join(" ")} ${v.exact}`,
    el: frame("against", { title: `${v.seat} against one and against ${["", "one", "two", "three", "four"][v.n[1]]}`, sub: `${v.facing ? "Facing a bet" : "Checked to"} on ${prettyAll(v.board)}` },
      v.note && h("p.tm-rough", v.note),
      h("p.tv-cap", swatch("var(--p0)"), h("span", head[0]), swatch("var(--p1)"), h("span", head[1])),
      h("div.ta-pairs.num", v.rows.map((r) => h("div.ta-pair", h("span", r.label), h("div", bar(r.one, 0), bar(r.many, 1)))), v.draws.map((r) => h("div.ta-pair", h("span", `Wins: ${r.label.replace(/^(a|the) /, "")}`), h("div", bar(r.one, 0), bar(r.many, 1))))),
      h("ul.ta-list", v.lines.map((l) => h("li", l.text))),
      h("p.tm-rough", v.exact)),
  };
}
