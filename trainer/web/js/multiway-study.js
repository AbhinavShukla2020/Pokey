// Study, "Multiway": stored pots with three to eight players. A list by kind of pot, and one pot at a time:
// everybody's range by seat, what everybody does along the line, each player's equity, and how exact it all is.
import { h, fill, pct } from "./util.js";
import { parse, pretty } from "./cards.js";
import { STREETS } from "./model.js";
import { cardRow, card } from "./table.js";
import { amount, mixLine, num, tiles } from "./study-kit.js";
import { accuracyTag, betShare, byKind, checkedTo, exactness, kindNames, label, makeup, multiIndex, openPot, trusted } from "./multiway-lib.js";
import { legend, rangeOf } from "./multiway.js";

/** "bets 33%", "folds": what somebody did. */
const did = (n, i) => label(n, n.acts[i]).toLowerCase().replace(/^[a-z]+/, "$&s");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const main = (q) => q.indexOf(Math.max(...q));
const ORDER = ["raised pot", "3-bet pot", "limped pot", "heads-up"];
const NAMES = { "heads-up": "One opponent, to compare with" };
const worst = (x) => ({ street: 1, start: x.pot, gain: trusted(x.worst[0], 3) });

export async function show(el, opt, ctx) {
  fill(el, h("div.load", h("p", "Opening the multiway pots")));
  const ix = await multiIndex().catch(() => []);
  if (!ix.length) {
    fill(el, h("div.load", h("h2", "No multiway pot is stored yet"), h("p", "They are solved on a computer beforehand, because a phone would need too long.")));
    return null;
  }
  const x = opt.id && ix.find((y) => y.id === opt.id);
  if (x) return view(el, opt, ctx, x, ix);
  list(el, ctx, ix);
  return null;
}

/* ---------- the list ---------- */

function list(el, ctx, ix) {
  const kinds = [...new Set(ix.map((x) => x.kind))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  fill(el, h("div.mw-list",
    h("p.soft.mw-lead", "Pots with three or more players, solved beforehand. With this many players no solver can promise a perfect answer, so each flop says how much of the pot we found one player could still gain by playing differently. The true figure can be higher."),
    kinds.map((k) => {
      const mine = ix.filter((x) => x.kind === k);
      return h("section", h("h2", NAMES[k] || cap(k) + "s"), [...new Set(mine.map((x) => x.match))].map((m) => {
        const l = mine.filter((x) => x.match === m);
        return h("div.mw-match", h("div.mw-what", h("b", l[0].title), h("span.soft", `${l[0].live} players, ${amount(l[0].pot)} in the pot, ${num(l[0].stack)} behind`)),
          h("div.mw-pots", l.map((x) => h("button.mw-pot", { type: "button", "aria-label": `${x.title}, flop ${x.board}`, onclick: () => ctx.open("multi", { id: x.id }) },
            cardRow(parse(x.board), { small: true }), h("small.num", accuracyTag(worst(x)))))));
      }));
    })));
}

/* ---------- one pot ---------- */

/** opt: {id, k, path, who} */
async function view(el, opt, ctx, x, ix) {
  const pot = await openPot(x.id);
  ctx.head({ title: x.title, back: "All multiway pots", onBack: () => ctx.open("multi") });
  let v = pot.node(opt.k || 0, opt.path || []) || pot.node(0);
  let who = null; // whose chart is open; null follows whoever acts
  let cards = null; // {k, path, i, list} once an action has ended the street
  const go = (n, w = null) => {
    v = n;
    who = w;
    cards = null;
    Object.assign(opt, { k: v.k, path: v.path }); // the browser's Back returns to this place
    draw();
  };
  const pick = (i) => {
    const to = v.next(i);
    if (to?.node) return go(pot.node(v.k, to.node));
    cards = { i, list: to?.cards || [] };
    draw();
  };

  const trailBar = h("nav.mw-trail", { "aria-label": "The hand so far" });
  const seats = h("div.mw-seats", { role: "group", "aria-label": "Players" });
  const mainEl = h("div.mw-main");
  const side = h("div.mw-side");

  function draw() {
    const q = who ?? v.p;
    // The way here, every step a way back.
    const steps = pot.trail(v.k, v.path);
    const crumb = (kids, on, now) => h("button.mw-step", { type: "button", "aria-current": now ? "step" : undefined, onclick: on }, kids);
    fill(trailBar, crumb([cardRow(pot.cards, { small: true })], () => go(pot.node(0)), !steps.length),
      steps.map((t) => (t.card !== undefined ? crumb([card(t.card, { small: true })], () => go(pot.node(t.k)), false)
        : crumb([h("b", t.node.name), " ", did(t.node, t.i)], () => go(t.node), false))),
      crumb([h("b", v.name), cards ? ` ${did(v, cards.i)}` : " to act"], () => go(v), true));
    trailBar.scrollLeft = trailBar.scrollWidth;

    fill(seats, pot.names.map((nm, i) => h("button.mw-seat", { type: "button", class: `${v.in[i] ? "" : "out"} ${i === v.p ? "acts" : ""}`, disabled: !v.in[i], "aria-pressed": String(i === q), onclick: () => ((who = i), draw()) },
      h("b", nm), h("span.mw-eq.num", v.in[i] ? pct(v.eq[i]) : ""), h("small", v.in[i] ? "equity" : "folded"),
      h("span.mw-eqbar", { "aria-hidden": "true" }, h("i", { style: { width: v.in[i] ? pct(v.eq[i]) : 0 } })),
      h("small.num", v.bets[i] > 0 ? `${amount(v.bets[i])} in front` : `${amount(v.stacks[i])} behind`))));

    const acting = q === v.p;
    fill(mainEl,
      h("h2", acting ? `${v.name} to act` : `${pot.names[q]}'s range`),
      h("p.soft.num", `${STREETS[v.street]}, ${amount(v.pot)} in the pot${v.toCall ? `, ${num(v.toCall)} to call` : ""}. ${acting ? "Tap an action to follow it." : `${v.name} is the one to act.`}`),
      acting && tiles(v.acts, v.mix, { pot: v.pot, chosen: cards?.i, onPick: pick }),
      cards && next(),
      rangeOf(v, q, {}), acting ? legend(v) : h("p.soft", "The fuller a square, the more of that hand is still in the range."));

    fill(side, everybody(), kinds(q), compare(), h("section", h("h3", "How exact this is"), h("p", exactness(v)),
      h("p.soft", `Solved with a few bet sizes and rake of ${pct(x.rake[0])}, at most ${amount(x.rake[1])}. ${x.kind === "limped pot" ? "The limpers are modelled as loose players; the blinds play our own strategy." : "The ranges before the flop are our own strategy's."}${x.old ? " These ranges come from an earlier version of the strategy." : ""}`)));
  }

  /** The street is over, or nobody is left: solved next cards, or where the store ends. */
  function next() {
    const a = v.acts[cards.i];
    if (cards.list.length) return h("div.mw-next", h("span", "Next card"), cards.list.map((k) => h("button.mw-card", { type: "button", "aria-label": `${pretty(pot.streets[k].cards.at(-1))}`, onclick: () => go(pot.node(k)) }, card(pot.streets[k].cards.at(-1)))));
    const left = v.live.length - (a.t === "f" ? 1 : 0);
    return h("p.mw-end", { role: "status" }, left < 2 ? "That ends the hand." : v.mix[cards.i] < 0.01 ? "The solver almost never does this, so what follows is not stored." : v.street === 3 && a.t !== "b" && a.t !== "r" ? "That ends the betting." : "What follows is not stored for this line.");
  }

  /** Everybody's strategy: this street so far, now, and what most often comes next. */
  function everybody() {
    const row = (n, i, cls) => h("button.mw-row", { type: "button", class: cls, onclick: () => go(n) }, h("b", n.name), mixLine(n.mix, n.acts, n.pot), h("small", i === null ? "now" : `${cls === "past" ? "" : "mostly "}${did(n, i)}`));
    const rows = v.path.map((i, j) => row(pot.node(v.k, v.path.slice(0, j)), i, "past"));
    rows.push(row(v, null, "now"));
    let n = v;
    for (let j = 0; j < 7; j++) {
      const to = n.next(main(n.mix));
      if (!to?.node) break;
      n = pot.node(v.k, to.node);
      rows.push(row(n, main(n.mix), "then"));
    }
    return h("section", h("h3", "Everybody's play on this street"), h("div.mw-rows", rows), rows.length > v.path.length + 1 && h("p.soft", "Below the current decision: what follows if everyone takes their most common action."));
  }

  /** What a range is made of and, for the player to act, what each part of it does. */
  function kinds(q) {
    const acting = q === v.p;
    const by = acting ? byKind(v) : null;
    const reach = v.reach[q];
    const share = acting ? null : makeup(reach, v.board);
    return h("section", h("h3", acting ? `What ${v.name} does with each kind of hand` : `What ${pot.names[q]} holds`), h("div.mw-kinds", kindNames(v.street).map(([k, t]) => {
      const s = acting ? by[k]?.share || 0 : share[k];
      return h("div", h("span", t), h("b.num", pct(s, s > 0 && s < 0.1 ? 1 : 0)), acting ? (by[k] ? mixLine(by[k].mix, v.acts, v.pot) : h("span")) : h("span.mw-track", h("i", { style: { width: pct(s) } })));
    })));
  }

  /** The same story with one opponent, when that has been solved too. */
  function compare() {
    const box = h("section", { hidden: true });
    const solo = x.solo && ix.find((y) => y.id === x.solo);
    const first = v.k === 0 && v.path.every((i, j) => pot.node(0, v.path.slice(0, j)).acts[i].t === "x");
    if (!solo || !first || !solo.names.includes(v.name)) return box;
    openPot(solo.id).then((p) => {
      const n = checkedTo(p, v.name);
      if (!n) return;
      box.hidden = false;
      fill(box, h("h3", "With only one opponent"), h("div.mw-rows", [[`${v.live.length} players`, v], [`${solo.names.join(" and ")}`, n]].map(([t, y]) => h("div.mw-row", h("b", t), mixLine(y.mix, y.acts, y.pot), h("small.num", `bets ${pct(betShare(y))}`)))),
        h("button.btn.small", { type: "button", onclick: () => ctx.open("multi", { id: solo.id, k: 0, path: n.path }) }, "Open that pot"));
    }).catch(() => {});
    return box;
  }

  fill(el, h("div.mw", trailBar, h("div.mw-who", seats, h("p.soft", "Percentages are equity: how often each player would win if the rest were dealt out now.")), mainEl, side));
  draw();
  return null;
}
