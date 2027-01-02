// Solved flops: the library, a comparison of every flop of a matchup, and the explorer.
import { h, fill, bb, pct, sum } from "./util.js";
import { boardSay, flopLabel, parse, prettyAll, rank, texture } from "./cards.js";
import { actLabel as bareLabel, seatsOf } from "./model.js";
import { libraryIndex, openFlop } from "./tree.js";
import { mixBars } from "./grid.js";
import { cardRow } from "./table.js";
import { equity, preflop, sizeNote } from "./engine.js";
import { before } from "./study-columns.js";
import { drillLink, ev2, evIn, FACETS, fitsFacets, num, postSpec, readLine, seg, share, spread, stack, svgEl, tutorLink } from "./study-kit.js";
import { unit } from "./setup.js";
import { go as screen } from "./app.js";
import { sheet } from "./study-saved.js";
import { notebook } from "./spot-note.js";
import { walk } from "./study-walk.js";
import { spotAt } from "./playbook-link.js";
import { asDealt, canon, depthOf, kept, lineKey, openBook, opened } from "./flop-pool.js";
import { FEW, betFindings, betSentences } from "./facing.js";
import { POTS as HANDS } from "./hands.js";
import { carefulOf } from "./flop-notes.js";
import { notesPanel } from "./flop-notes-view.js";
import { fold } from "./study-fold.js";
import { hasNext } from "./next-card.js";
import { NEWER, deviceFlops, noFlop, notHere, recorded, ungraded, unjudged } from "./menu.js";

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const seats = (x) => x.seats.map((s) => seatsOf(x)[s]);
/** Who is expected to bet the flop: the last raiser before it, or the player in position in a limped pot. */
const attacker = (x) => {
  const { last } = readLine(x.line, x.players);
  return x.seats[0] === last ? 0 : 1;
};
/** Out of position acts first; in position is looked at after a check. */
const spot = (x, p) => (p === 0 ? x.root : x.reply);

/** How often and how big a player bets: {freq, checks, size (share of the pot), acts, mix, ev} */
export function betting(x, p) {
  const n = spot(x, p);
  if (!n) return null;
  const bets = n.acts.map((a, i) => [a, n.mix[i]]).filter(([a]) => a.t === "b");
  const tot = sum(n.mix) || 1;
  const freq = sum(bets.map((b) => b[1])) / tot;
  const checks = sum(n.acts.map((a, i) => (a.t === "x" ? n.mix[i] : 0))) / tot;
  return { freq, checks, size: freq > 0.005 ? sum(bets.map(([a, m]) => (a.to / x.pot) * m)) / tot / freq : null, acts: n.acts, mix: n.mix, ev: n.ev };
}

/** Rows shown before all are asked for: a pot may have many hundreds of flops, too much for a phone to draw at once. */
const FIRST = 60;
/** Flops the tutor is told of at most. */
const TOLD = 120;
const equityOf = new Map();
/** Equity of the player out of position on a flop, both with the ranges they bring from before it. The list says it for the library's flops (index.mjs). */
function flopEquity(x) {
  if (!equityOf.has(x.id)) {
    const p = preflop(x.line, { players: x.players || 6, stack: depthOf(x) }).then((pf) => {
      const [a, b] = x.seats.map((i) => [...spread(pf.seats[i].reach)].map((w, c) => [c, w]).filter(([, w]) => w >= 0.005));
      return equity({ a, b, board: x.board });
    }).then((r) => r.equity);
    equityOf.set(x.id, p);
    p.catch(() => equityOf.delete(x.id));
  }
  return equityOf.get(x.id);
}

/** The library, and after it the flops solved on this device where menu.js allows them, without repeats. */
async function everyFlop() {
  const lib = await libraryIndex();
  await opened;
  const same = (x) => `${lineKey(x)}|${canon(x.board)}`;
  const seen = new Set(lib.map(same));
  return [...lib, ...kept().filter((x) => x.root && !seen.has(same(x)) && seen.add(same(x)))].map((x) => ({ ...x, cards: parse(x.board) }));
}
const tableSay = (x) => (x.players ? `${x.players} seats` : "6-max");
const book = (x) => (x.live ? openBook(x).catch(() => { throw noFlop("That flop is no longer kept on this device."); }) : openFlop(x.id));
/** The same, with words for a file that cannot be loaded. No flop is solved here in its place (menu.js). */
const bookOr = (x) => book(x).catch((e) => {
  throw e.newer ? Object.assign(noFlop(NEWER), { newer: true }) : e.away ? noFlop(notHere(prettyAll(x.cards))) : e.lost ? noFlop(`${prettyAll(x.cards)} could not be loaded. Check your connection and try again.`) : e;
});
const OTHER = deviceFlops() ? "Any other board goes to the custom solver, with the same ranges." : "On any other board the custom solver can start from the turn, with the same ranges.";
/** What sets a line apart from the usual one of its name: stacks, or a bigger open. */
const deep = (x) => (depthOf(x) === 100 ? "" : `, ${depthOf(x)} bb`) + (x.note ? `, ${x.note}` : "");

/** "How would you play it?": the way to paint this decision oneself first, where there is one to paint (range-spots.js); elsewhere the way to one that can be. */
const ownFirst = (x, open) => {
  let can = null;
  const boxes = new Map();
  return (steps) => {
    const key = steps.join();
    if (!boxes.has(key)) {
      const el = h("section.fn", { hidden: true });
      boxes.set(key, el);
      (can ??= import("./range-spots.js").then((m) => m.jobs([x]).map((j) => j.s.steps.join()), () => [])).then((l) => {
        el.hidden = false;
        if (!l.includes(key)) return void fill(el, h("button.btn.small", { type: "button", onclick: () => open(steps.filter((s) => typeof s === "number").slice(0, 3)) }, "Play the whole range"));
        fill(el, h("h3", "How would you play it?"), h("p", "Say what each kind of hand does. Then see where you and the solver differ."), h("button.btn.small", { type: "button", onclick: () => open(steps) }, "Play this range yourself"));
      });
    }
    return boxes.get(key);
  };
};

export async function show(el, opt, ctx) {
  fill(el, h("div.load", h("p", "Opening the library")));
  const ix = await everyFlop();
  if (opt.id) {
    // Practice deals every flop in new suits and at the player's own table, under a name that says so.
    const x = ix.find((y) => y.id === opt.id) || (await asDealt(opt.id).then((y) => y && { ...y, cards: parse(y.board) }).catch(() => null));
    if (x) return flop(el, opt, ctx, x);
    fill(el, h("div.load", h("h2", "That flop is not in the library"), h("button.btn", { onclick: () => ctx.open("flops") }, "All solved flops")));
    return null;
  }
  if (opt.facing) return (await import("./facing-report.js")).show(el, opt, ctx, ix);
  if (opt.hands) return (await import("./hands-report.js")).show(el, opt, ctx, ix);
  if (opt.seats) return (await import("./openers-report.js")).show(el, opt, ctx, ix);
  if (opt.pair) return (await import("./flop-pair.js")).show(el, opt, ctx, ix);
  if (opt.boards) return (await import("./boards-report.js")).show(el, opt, ctx, ix);
  if (opt.find) return (await import("./flop-find-view.js")).show(el, opt, ctx, ix);
  if (opt.next) return (await import("./next-card-view.js")).show(el, opt, ctx, ix);
  if (opt.rivers) return (await import("./rivers-report.js")).show(el, opt, ctx, ix);
  if (opt.turns) return (await import("./turns-report.js")).show(el, opt, ctx, ix);
  if (opt.report) Object.assign(opt, { match: opt.report });
  return library(el, opt, ctx, ix);
}

const height = (x) => [...x.cards].map(rank).sort((a, b) => b - a).reduce((t, r) => t * 13 + r, 0);
/** How much each row counts. The library's flops carry weights that make them stand for every flop; flops solved on this device were dealt at random or picked, so they count only where nothing else is there. */
const counts = (l) => (l.some((r) => r.x.w > 0) ? l.map((r) => r.x.w || 0) : l.map(() => 1));
const mean = (l, f) => {
  const w = counts(l);
  return sum(l.map((r, i) => (w[i] ? w[i] * f(r) : 0))) / sum(w);
};
/** Average size over the bets actually made, so flops that rarely bet hardly count. */
const meanSize = (l) => {
  const f = mean(l, (r) => r.b.freq);
  return f > 0.005 ? mean(l, (r) => r.b.freq * (r.b.size ?? 0)) / f : null;
};
/** What the averages over these rows can be trusted to say. */
function averaged(l, all) {
  const own = l.filter((r) => r.x.w > 0).length;
  if (!own) return "Plain averages over these, not over every possible flop.";
  const rest = l.length - own;
  const extra = rest ? ` ${rest} solved on this device ${rest === 1 ? "is" : "are"} listed but not counted.` : "";
  const total = all.filter((r) => r.x.w > 0).length;
  if (l.length < all.length) return `Averages weighted by how many real flops each one stands for.${own < 4 ? " So few are only a rough guide." : ""}${extra}`;
  return (total < 12 ? "Weighted by how many real flops each one stands for, but with so few this is a rough guide." : "Weighted so that together they stand for all 22,100 flops. An average over every flop would differ a little.") + extra;
}
const sizeName = (a, x) => (a.allin || a.to >= x.stack - 0.011 ? "All-in" : `${Math.round((a.to / x.pot) * 100)}%`);

let lastMatch; // the matchup shown last in this visit
/** opt: {match, side, tex, sort, down, view: "table" | "groups"}. Everything comes from the index, so a new file in the library shows up here by itself. */
function library(el, opt, ctx, ix) {
  if (!ix.length) return fill(el, h("div.load", h("h2", "No flop is stored yet"), h("p", `Any ${deviceFlops() ? "flop, " : ""}turn or river can be solved in the custom solver.`), h("button.btn.main", { type: "button", onclick: () => ctx.open("solver") }, "Open the custom solver"))), null;
  // The pots a player meets most stand first; among those of a kind, the matchup with the most flops.
  const often = (l) => ["raised pot", "3-bet pot", "limped pot", "4-bet pot"].indexOf(l[0].pot_type) + 1 || 9;
  const lines = new Map();
  ix.forEach((x) => lines.set(lineKey(x), [...(lines.get(lineKey(x)) || []), x]));
  const by = new Map([...lines].sort(([, a], [, b]) => often(a) - often(b) || b.length - a.length));
  // Without a matchup asked for, the one looked at last opens again.
  const asked = ix.find((x) => x.match === (opt.match ?? lastMatch));
  const all = (asked && by.get(lineKey(asked))) || [...by.values()][0];
  lastMatch = all[0].match;
  opt.match = all[0].match;
  const names = seats(all[0]);
  const title = `${all[0].who}, ${all[0].pot_type}${deep(all[0])}`;
  opt.side ??= attacker(all[0]);
  opt.tex ??= [];
  if (opt.view !== "groups") opt.view = "table";
  opt.sort ??= "freq";
  const p = opt.side;
  const again = (x) => library(el, Object.assign(opt, x), ctx, ix);
  const change = (m) => again({ match: m, report: undefined, side: undefined, tex: [], every: false });
  const go = (x) => ctx.open("flops", { id: x.id, steps: p === 0 ? [] : [0] });
  const eqOf = (x) => (Number.isFinite(x.eq) ? { eq: p ? 1 - x.eq : x.eq } : null);
  const rows = all.map((x) => {
    const b = betting(x, p);
    const sizes = {};
    b?.acts.forEach((a, i) => a.t === "b" && (sizes[sizeName(a, x)] = (sizes[sizeName(a, x)] || 0) + b.mix[i]));
    return { x, b, by: sizes, ...eqOf(x) };
  });
  const known = rows.filter((r) => r.b);

  const matches = by.size > 1 && h("nav.matches", { "aria-label": "Matchups" }, [...by.values()].map((l) => h("button.match", { type: "button", "aria-pressed": String(l === all), onclick: () => change(l[0].match) },
    h("b", l[0].who), h("span", cap(l[0].pot_type) + deep(l[0])), h("span.num", String(l.length)))));
  const choose = by.size > 1 && h("select.match-pick", { "aria-label": "Matchup" }, [...by.values()].map((l) => h("option", { value: l[0].match, selected: l === all }, `${l[0].who}, ${l[0].pot_type}${deep(l[0])} (${l.length})`)));
  choose && choose.addEventListener("change", () => change(choose.value));

  const facets = all.length > 3 && h("div.facets", FACETS.map(([t, l]) => [t, l.map((x) => [...x, all.filter((y) => x[2](y.cards)).length]).filter((x) => x[3])]).filter(([, l]) => l.length > 1).map(([t, l]) => h("div.facet", h("span.soft", t),
    h("div.wrap", { role: "group", "aria-label": t }, l.map(([k, s, , n]) => h("button.chip-btn", { type: "button", "aria-pressed": String(opt.tex.includes(k)), onclick: (e) => {
      opt.tex = opt.tex.includes(k) ? opt.tex.filter((y) => y !== k) : [...opt.tex, k];
      e.currentTarget.setAttribute("aria-pressed", String(opt.tex.includes(k)));
      draw();
    } }, s, h("small.num", ` ${n}`)))))));

  // Equity is worked out here, all flops together, a moment after the page is drawn. Until then its columns say so, and without it they go.
  let priced = rows.every((r) => r.eq) ? "done" : "wait";
  const eqCell = (r, f) => (r.eq ? pct(f(r)) : priced === "wait" ? h("span.soft", { "aria-label": "being worked out" }, "\u2026") : "");
  const list = h("div");
  const value = (k) => ({ board: (r) => height(r.x), freq: (r) => r.b?.freq ?? -1, size: (r) => r.b?.size ?? -1, ev: (r) => r.b?.ev ?? -99, eq: (r) => r.eq ?? -1, eqr: (r) => (r.eq && r.b ? r.b.ev / (r.eq * r.x.pot) : -1), check: (r) => r.b?.checks ?? -1 }[k] || ((r) => r.by[k.slice(1)] || 0));
  function draw() {
    if (!known.length) return fill(list, h("p.soft", `${names[p]}'s play is not in the overview of these flops. Open one to walk through it.`), plainList(rows));
    const f = value(opt.sort);
    const hits = known.filter((r) => fitsFacets(r.x.cards, opt.tex)).sort((a, b) => (opt.down === false ? f(a) - f(b) : f(b) - f(a)));
    if (!hits.length) return fill(list, h("div.load", h("h3", "No solved flop fits all of these"), h("button.btn", { type: "button", onclick: () => again({ tex: [] }) }, "Clear the filters")));
    fill(list, known.length === 1 ? alone(hits[0]) : [summary(hits), pattern(), opt.view === "groups" ? grouped(hits) : table(hits), hits.length > 7 && opt.view !== "groups" && scatter(hits)]);
  }
  const plainList = (l) => h("div.flops", l.map(({ x }) => h("button.flop-btn", { type: "button", "aria-label": `Open ${prettyAll(x.cards)}`, onclick: () => go(x) }, h("span.baize", cardRow(x.cards)), h("span.soft.small", flopLabel(x.cards)))));
  const alone = ({ x, b }) => h("div.alone", h("button.flop-btn", { type: "button", "aria-label": `Open ${prettyAll(x.cards)}`, onclick: () => go(x) }, h("span.baize", cardRow(x.cards))),
    h("div", h("h3", `${names[p]} on ${boardSay(x.cards)}`), mixBars(b.acts, b.mix, { pot: x.pot, own: unit() }), h("button.btn.main", { type: "button", onclick: () => go(x) }, "Walk this hand")));
  /** The averages over the flops that pass the filters, next to those over all of them. */
  function summary(l) {
    const some = l.length < known.length;
    const priced = known.every((r) => r.eq);
    const one = (t, f) => (f(l) === null ? null : h("div", h("dt", t, some && f(known) !== null && h("span", `, all ${f(known)}`)), h("dd", f(l))));
    return h("div.lib-sum", h("dl.bignums", one("bets", (m) => share(mean(m, value("freq")))), one("of the pot when it bets", (m) => (meanSize(m) === null ? null : pct(meanSize(m)))), one("equity", (m) => (priced ? pct(mean(m, value("eq"))) : null)), one(unit().money ? "EV" : "bb EV", (m) => ev2(mean(m, value("ev"))))),
      h("p.soft.small", `${names[p]} on ${some ? `${l.length} of ${known.length}` : `${l.length}`} solved flops. ${averaged(l, known)}`));
  }
  /** What all solved flops of the pot clearly show together, whatever the filters leave. */
  function pattern() {
    const own = known.filter((r) => r.x.w > 0);
    if (own.length < FEW.all) return null;
    const first = (x) => x.face?.[p ? "0.1" : "1"]?.[0];
    const said = betSentences(betFindings(own.map((r) => ({ cards: r.x.cards, w: r.x.w, f: r.b.freq, eq: r.eq, folds: first(r.x) }))), names[p], names[1 - p]);
    return h("section.lib-says", h("h3", "What the pattern teaches"),
      said.length ? said.map((t) => h("p", t)) : h("p", `No kind of flop stands out clearly for ${names[p]} here. Do not learn a rule by flop from this list: ask what your hand wants to do.`));
  }
  /** What to be careful about with this pot, as elsewhere in Study. */
  const careful = () => carefulOf(all[0]);
  const REAL = () => h("p.soft.small.wideonly", "Realised is how much of its fair share of the pot the range really wins. 100% is exactly its equity; more means it also wins from later bets.");
  function table(l) {
    const order = (s) => (s === "All-in" ? 1e4 : parseFloat(s));
    const sizes = [...new Set(l.flatMap((r) => Object.keys(r.by)))].sort((a, b) => order(a) - order(b));
    const th = (k, t, cls = "") => h("th", { class: cls, scope: "col", "aria-sort": opt.sort === k ? (opt.down === false ? "ascending" : "descending") : undefined }, h("button.sort", { type: "button", "data-on": opt.sort === k, onclick: () => { opt.down = opt.sort === k ? opt.down === false : true; opt.sort = k; draw(); } }, t, opt.sort === k ? (opt.down === false ? " ↑" : " ↓") : ""));
    return h("div.report", h("table",
      h("thead", h("tr", th("board", "Flop"), h("th", ""), th("freq", "Bets"), sizes.map((s) => th("s" + s, s, "wideonly")), th("size", "Size", "wideonly"), priced && th("eq", "Equity"), th("ev", "EV"), priced && th("eqr", "Realised", "wideonly"))),
      h("tbody", (opt.every ? l : l.slice(0, FIRST)).map((r) => h("tr", { onclick: () => go(r.x) },
        h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(r.x.cards)}`, onclick: (e) => { e.stopPropagation(); go(r.x); } }, cardRow(r.x.cards, { small: true }), h("span.soft.small.wideonly", flopLabel(r.x.cards)))),
        h("td", stack(r.b.mix, r.b.acts)), h("td", share(r.b.freq)), sizes.map((s) => h("td.wideonly", share(r.by[s] || 0))), h("td.wideonly", r.b.size === null ? "" : pct(r.b.size)), priced && h("td", eqCell(r, (y) => y.eq)), h("td", ev2(r.b.ev)), priced && h("td.wideonly", eqCell(r, value("eqr"))))))), !opt.every && l.length > FIRST && h("button.btn.small", { type: "button", "data-every": "", onclick: () => ((opt.every = true), draw()) }, `Show all ${l.length} flops`), REAL());
  }
  /** One row per kind of flop, sorted under what they are kinds of. */
  function grouped(l) {
    const priced = l.every((r) => r.eq);
    const line = (name, m) => [h("td", name), h("td", String(m.length)), h("td.wideonly", h("span.txbar", h("i", { style: { width: pct(mean(m, value("freq")), 1) } }))), h("td", share(mean(m, value("freq")))), h("td", meanSize(m) === null ? "" : pct(meanSize(m))), h("td", priced ? pct(mean(m, value("eq"))) : ""), h("td", ev2(mean(m, value("ev")))), h("td.wideonly", priced ? pct(mean(m, value("eqr"))) : "")];
    return h("div.report.by", h("table", h("thead", h("tr", ["Texture", "Flops", null, "Bets", "Size", "Equity", "EV", "Realised"].map((t, i) => h("th", { scope: "col", class: i === 2 || i === 7 ? "wideonly" : "" }, t)))),
      FACETS.map(([t, all]) => {
        const kinds = all.map(([k, s, f]) => [k, s, l.filter((r) => f(r.x.cards))]).filter(([, , m]) => m.length);
        return h("tbody", h("tr.sub", h("th", { colspan: 8, scope: "colgroup" }, t)), kinds.map(([k, s, m]) => m.length < FEW.kind ? h("tr.few", h("td", s), h("td", String(m.length)), h("td.soft", { colspan: 6 }, "Too few to average")) : h("tr", { onclick: () => again({ tex: [k], view: "table" }) }, line(h("button.rowlink", { type: "button", onclick: (e) => { e.stopPropagation(); again({ tex: [k], view: "table" }); } }, s), m))));
      })), REAL());
  }
  /** Every flop as a point: equity across, how often it is bet up. */
  function scatter(l) {
    if (!l.every((r) => r.eq)) return null;
    const [W, H, L, B] = [560, 230, 38, 30];
    const eq = l.map((r) => r.eq);
    const [lo, hi] = [Math.floor(Math.min(...eq) * 50) / 50, Math.ceil(Math.max(...eq) * 50) / 50];
    const X = (e) => L + 8 + ((e - lo) / (hi - lo || 1)) * (W - L - 20);
    const Y = (f) => 8 + (1 - f) * (H - B - 8);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "curve scatter", role: "img", "aria-label": `How often ${names[p]} bets each flop, against its equity there` });
    for (const v of [0, 0.5, 1]) svg.append(svgEl("line", { class: "gl", x1: L, x2: W, y1: Y(v), y2: Y(v) }), svgEl("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" }, pct(v)));
    svg.append(svgEl("text", { x: X(lo), y: H - 8 }, `${pct(lo)} equity`), svgEl("text", { x: X(hi), y: H - 8, "text-anchor": "end" }, `${pct(hi)} equity`));
    const read = h("p.curve-read.soft", "Each point is a flop. Touch one to see which.");
    for (const r of l) {
      const dot = svgEl("circle", { cx: X(r.eq), cy: Y(r.b.freq), r: 5.5, class: "pt" });
      dot.addEventListener("pointerenter", () => (read.textContent = `${prettyAll(r.x.cards)}: ${names[p]} has ${pct(r.eq)} equity and bets ${share(r.b.freq)}`));
      dot.addEventListener("click", () => go(r.x));
      svg.append(dot);
    }
    return h("section.stackv", h("h3", "Does more equity mean more betting?"), svg, read);
  }
  draw();
  if (priced === "wait") Promise.allSettled(rows.filter((r) => !r.eq).map((r) => flopEquity(r.x).then((e) => (r.eq = p ? 1 - e : e)))).then(() => {
    priced = rows.some((r) => r.eq) ? "done" : "";
    if (el.isConnected !== false) draw();
  });

  /** The reports of this pot in the order of the questions: this hand, the board, the seat, the cards to come. */
  const reports = () => {
    const to = (text, o) => h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { ...o, match: all[0].match }) }, text), own = HANDS.includes(all[0].match);
    // Three stand there at once, the others behind one button. Two flops: the first one shown that has a flop to stand beside.
    const sound = (x) => !x.live && x.root && x.reply && !unjudged(x), two = all.filter(sound).length > 1 && (known.find((r) => sound(r.x))?.x || all.find(sound));
    const first = [own && to("What each hand does", { hands: true }), to("Facing a bet", { facing: true }), to("Kinds of board", { boards: true })].filter(Boolean);
    const rest = [own && to("Compare the seats", { seats: true }), own && to("Turn cards", { turns: true }), own && to("River cards", { rivers: true }), to("Find a pattern", { find: true, tex: [...opt.tex] }), two && to("Two flops side by side", { pair: [two.id] })].filter(Boolean);
    if (rest.length < 2) return [...first, ...rest];
    const more = h("button.btn.small.quiet", { type: "button", "data-more": "", "aria-expanded": "false", onclick: () => { more.replaceWith(...rest); rest[0].focus({ preventScroll: true }); } }, "More reports");
    return [...first, more];
  };
  const facts = () => ({ kind: "topic", title: `How ${names[p]} bets flops: ${title}`, facts: [`6-max no-limit hold'em, ${depthOf(all[0])} bb. ${title}, pot ${bb(all[0].pot)}. ${names[p]} ${p ? "acts after a check" : "acts first"}.`, ...(known.length > TOLD ? [`These are ${TOLD} of the ${known.length} solved flops, spread over all of them.`] : []), ...known.filter((_, i) => known.length <= TOLD || Math.floor((i * TOLD) / known.length) > Math.floor(((i - 1) * TOLD) / known.length)).map((r) => `${prettyAll(r.x.cards)} (${texture(r.x.cards).join(", ")}): ${r.b.acts.map((a, i) => `${bareLabel(a, { pot: r.x.pot })} ${pct(r.b.mix[i], 1)}`).join(", ")}; EV ${r.b.ev.toFixed(2)}.`)], opener: "What pattern should I learn from these flops?" });
  fill(el, h("div.lib", { class: by.size > 1 ? "" : "one" }, matches, h("div.lib-main", choose,
    h("div.wk-say", h("h2", title), h("span.soft.num", `Pot ${num(all[0].pot)}, ${num(all[0].stack)} behind`)),
    h("div.lib-bar", seg([[0, `${names[0]} first to act`], [1, `${names[1]} after a check`]], p, (v) => again({ side: v }), "Whose bets"),
      known.length > 1 && seg([["table", "Flop by flop"], ["groups", "By texture"]], opt.view, (v) => again({ view: v }), "View"),
      reports()),
    facets, list,
    h("div.wrap", known.length > 0 && tutorLink(facts), !all.every(unjudged) && drillLink(postSpec({ street: 1, player: p, toCall: 0, bets: [0, 0] }, names, all[0].pot_type, all[0].players)),
      h("button.btn.small", { type: "button", onclick: () => ctx.open("solver") }, "Solve another board")),
    h("p.soft.small", `Solved for ${tableSay(all[0])} at ${depthOf(all[0])} bb${all.some((x) => x.live) ? `, ${all.filter((x) => x.live).length} of them on this device while you practised` : ""}, each within ${pct(Math.max(...all.map((x) => x.exploit || 0)), 1)} of the pot of perfect play. EV is ${names[p]}'s average share of the pot, in ${evIn()}. Realised is EV as a share of equity times the pot. Which size a flop gets is not settled, so nothing is graded by size.`), careful() && h("p.soft.small", careful()))));
  return null;
}

async function flop(el, opt, ctx, x) {
  const says = h("p", { role: "status" }, `Opening ${prettyAll(x.cards)}`);
  fill(el, h("div.load", says));
  const turns = hasNext(x);
  const drills = import("./drills.js").catch(() => null); // for one question: may Practice grade this pot
  let tree = await bookOr(x);
  // Opened from a hand whose turn and river are from other charts: those, and not what this flop would lead to here.
  if (opt.charts) {
    const m = await import("./late-tree.js");
    tree = m.ownTree(tree, opt.charts);
    await m.bring(x, tree, opt.steps || [], { sure: true });
  }
  if (opt.lines && !x.live) return (await import("./line-pair.js")).show(el, opt, ctx, x, tree, seats(x));
  const title = `${x.who}, ${x.pot_type}${x.note ? `, ${x.note}` : ""}`;
  const depth = depthOf(x);
  const all = (await everyFlop()).filter((y) => lineKey(y) === lineKey(x));
  const conf = { players: x.players || 6, stack: depth };
  const custom = () => ctx.open("solver", { board: "", pot: x.pot, stacks: [x.stack, x.stack], ranges: tree.start.reach, names: seats(x), title, line: x.line, conf });
  const onBoard = () => {
    // Very many are easier to find by rank.
    const inOrder = all.length > FIRST ? [...all].sort((a, b) => height(b) - height(a)) : all;
    const dlg = sheet("Board", h("div.stackv", h("p.soft", all.length > 1 ? `Solved flops for ${title}. ${OTHER}` : `This is the only solved flop for this line so far. ${OTHER}`),
      h("div.flops", inOrder.map((y) => h("button.flop-btn", { type: "button", "aria-label": prettyAll(parse(y.board)), "aria-pressed": String(y.id === (x.base || x.id)), onclick: () => { dlg.close(); if (y.id !== (x.base || x.id)) ctx.open("flops", { id: y.id, lens: opt.lens }); } }, h("span.baize", cardRow(parse(y.board)))))),
      h("div.wrap", h("button.btn.main", { type: "button", onclick: () => (dlg.close(), custom()) }, "Another board"))));
  };
  const doubt = await sizeNote(x.line, conf).catch(() => "");
  const slot = h("div.tool-slot");
  ctx.head({ title: x.players ? `${title}, ${tableSay(x)}` : title, back: "All solved flops", onBack: () => ctx.open("flops", { match: x.match }), tools: [slot] });
  if (!opt.steps) opt.steps = attacker(x) ? [0] : [];
  const remember = !x.live && !unjudged(x) && notesPanel(x, await everyFlop(), { compare: (y, choose) => ctx.open("flops", { pair: [x.id, y?.id], job: "bet", choose }) });
  const next = await turns;
  /** To the page of all turn cards; once a bet of the flop is open or chosen, with the way through it. */
  const toNext = (v, st) => next && v.street === 1 && h("section.fn.nc-link", h("h3", "What the next card changes"), h("p", "Which turn cards are good for whom, and what one hand does on each of the 49."), h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { next: x.id, ...(v.player === 0 && st.length > 1 && { job: "answer" }), ...(st.length > 1 && st[0] === 0 && { line: st[1] ? `0.${st[1]}.1` : "0.0" }), ...(opt.combo !== null && opt.combo !== undefined && { hand: opt.combo }) }) }, "Every turn card"));
  /** The same cards and the same decision after another line: from the turn on. */
  const otherLine = (v, st) => !x.live && !ungraded(recorded(x.betting)) && v.street > 1 && h("section.fn.nc-link.lp-link", h("h3", "The same card after another line"), h("p", "What changes here if an earlier street had been checked, or bet, and why."), h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { id: x.id, lines: [st], k: opt.k ?? undefined }) }, "Compare two lines"));
  const D = await drills;
  const sure = !x.live && !unjudged(x) && !!(D?.sureEntry(x) || D?.agreedFlop(x)); // the second kind has a grade where several solutions agree (agree.js)
  const rests = sure && (await D.potRests(x).catch(() => false)) && "Practice does not deal this pot for now. Too few of its flops are checked, and one habit would get too many of them right. You can still look at it here.";
  const book = notebook();
  const note = (s, st) => book.at({ key: `${x.base || x.id}|${st.join(".")}`, group: x.base || x.id, name: s.name, sub: s.sub, opts: { ...s.opts, k: null }, open: (y) => ctx.open(y.mode, structuredClone(y)) });
  const paint = !x.live && !unjudged(x) && ownFirst(x, (steps) => screen("range", { id: x.id, steps, from: "study" }));
  // No "Practise this" on a flop without grades: Practice asks nothing there.
  const w = walk(el, { note, before: await before(x.line, conf, ctx.open), tree, names: seats(x), title: `${title}, ${tableSay(x)}, ${depth} bb`, pos: opt, opts: () => ({ mode: "flops", id: x.id, ...(opt.charts && { charts: opt.charts }) }), quizId: x.id, sure, open: (y) => ctx.open(y.mode, y), onBoard, tools: (b) => fill(slot, b), drill: (v) => (v.street === 1 && unjudged(x) ? null : postSpec(v, seats(x), x.pot_type, x.players)), plan: (v, st) => spotAt(tree, x, v, st), facts: [doubt, rests].filter(Boolean), extra: (v, st, toLine) => ({
    top: (doubt || rests) && [doubt && h("p.notice.odd-size", doubt), rests && v.street === 1 && h("p.soft.fl-rests", rests)],
    range: v.street === 1 && remember && fold("remember", "Remember from this flop", remember.at(st, toLine)),
    practise: paint && paint(st),
    more: [v.street === 1 && fold("next", "What the next card changes", toNext(v, st)), fold("line", "The same card after another line", otherLine(v, st))],
  }) });
  return () => w.stop();
}
