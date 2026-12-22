// Solved flops: the library, a comparison of every flop of a matchup, and the explorer.
import { h, fill, bb, pct, sum } from "./util.js";
import { parse, prettyAll, rank, texture } from "./cards.js";
import { SEATS, actLabel } from "./model.js";
import { libraryIndex, openFlop } from "./tree.js";
import { mixBars } from "./grid.js";
import { cardRow } from "./table.js";
import { drillLink, postSpec, readLine, seg, share, stack, tutorLink } from "./study-kit.js";
import { walk } from "./study-walk.js";

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const seats = (x) => x.seats.map((s) => SEATS[6][s]);
/** Who is expected to bet the flop: the last raiser before it, or the player in position in a limped pot. */
const attacker = (x) => {
  const { last } = readLine(x.line);
  return x.seats[0] === last ? 0 : 1;
};
/** Out of position acts first; in position is looked at after a check. */
const spot = (x, p) => (p === 0 ? x.root : x.reply);

/** How often and how big a player bets: {freq, size (share of the pot), acts, mix, ev} */
export function betting(x, p) {
  const n = spot(x, p);
  if (!n) return null;
  const bets = n.acts.map((a, i) => [a, n.mix[i]]).filter(([a]) => a.t === "b");
  const tot = sum(n.mix) || 1;
  const freq = sum(bets.map((b) => b[1])) / tot;
  return { freq, size: freq > 0.005 ? sum(bets.map(([a, m]) => (a.to / x.pot) * m)) / tot / freq : null, acts: n.acts, mix: n.mix, ev: n.ev };
}

const SUITEDNESS = ["rainbow", "two-tone", "monotone"];
const HIGH = [["ace", "Ace-high", (r) => r === 12], ["king", "King-high", (r) => r === 11], ["mid", "Queen or jack-high", (r) => r === 10 || r === 9], ["low", "Ten-high or lower", (r) => r <= 8]];
const TESTS = [
  ...SUITEDNESS.map((t) => [t, cap(t), (b) => texture(b).includes(t)]),
  ["paired", "Paired", (b) => texture(b).includes("paired")],
  ["connected", "Connected", (b) => texture(b).some((t) => t === "connected" || t.startsWith("one card"))],
  ...HIGH.map(([k, t, f]) => [k, t, (b) => f(Math.max(...b.map(rank)))]),
];

export async function show(el, opt, ctx) {
  fill(el, h("div.load", h("p", "Opening the library")));
  const ix = (await libraryIndex()).map((x) => ({ ...x, cards: parse(x.board) }));
  if (opt.id) {
    const x = ix.find((y) => y.id === opt.id);
    if (x) return flop(el, opt, ctx, x);
    fill(el, h("div.load", h("h2", "That flop is not in the library"), h("button.btn", { onclick: () => ctx.open("flops") }, "All solved flops")));
    return null;
  }
  if (opt.report) Object.assign(opt, { match: opt.report, view: "table" });
  return library(el, opt, ctx, ix);
}

const SORTS = [["freq", "Bets most"], ["rare", "Bets least"], ["size", "Biggest bets"], ["ev", "Highest EV"], ["board", "Highest cards"]];
const height = (x) => [...x.cards].map(rank).sort((a, b) => b - a).reduce((t, r) => t * 13 + r, 0);
const mean = (l, f) => sum(l.map(f)) / l.length;
/** Average size over the bets actually made, so flops that rarely bet hardly count. */
const meanSize = (l) => {
  const f = sum(l.map((r) => r.b.freq));
  return f > 0.005 ? sum(l.map((r) => r.b.freq * (r.b.size ?? 0))) / f : null;
};
const sizeName = (a, x) => (a.allin || a.to >= x.stack - 0.011 ? "All-in" : `${Math.round((a.to / x.pot) * 100)}%`);

/** opt: {match, side, tex, sort, down, view: "tiles" | "table"} */
function library(el, opt, ctx, ix) {
  if (!ix.length) return fill(el, h("div.load", h("h2", "No flop is stored yet"), h("p", "Any turn or river can be solved in the custom solver."), h("button.btn.main", { type: "button", onclick: () => ctx.open("solver") }, "Open the custom solver"))), null;
  const by = new Map();
  ix.forEach((x) => by.set(x.match, [...(by.get(x.match) || []), x]));
  const all = by.get(opt.match) || by.get((opt.match = ix[0].match));
  const names = seats(all[0]);
  const title = `${all[0].who}, ${all[0].pot_type}`;
  opt.side ??= attacker(all[0]);
  opt.tex ??= [];
  opt.view ??= "tiles";
  opt.sort ??= "freq";
  const p = opt.side;
  const again = (x) => library(el, Object.assign(opt, x), ctx, ix);
  const change = (m) => again({ match: m, report: undefined, side: undefined, tex: [] });
  const go = (x) => ctx.open("flops", { id: x.id, steps: p === 0 ? [] : [0] });
  const rows = all.map((x) => {
    const b = betting(x, p);
    const sizes = {};
    b?.acts.forEach((a, i) => a.t === "b" && (sizes[sizeName(a, x)] = (sizes[sizeName(a, x)] || 0) + b.mix[i]));
    return { x, b, by: sizes };
  });

  const matches = by.size > 1 && h("nav.matches", { "aria-label": "Matchups" }, [...by].map(([m, l]) => h("button.match", { type: "button", "aria-pressed": String(m === opt.match), onclick: () => change(m) },
    h("b", l[0].who), h("span", cap(l[0].pot_type)), h("span.num", String(l.length)))));
  const choose = by.size > 1 && h("select.match-pick", { "aria-label": "Matchup" }, [...by].map(([m, l]) => h("option", { value: m, selected: m === opt.match }, `${l[0].who}, ${l[0].pot_type} (${l.length})`)));
  choose && choose.addEventListener("change", () => change(choose.value));

  const has = TESTS.map(([k, t, f]) => [k, t, all.filter((x) => f(x.cards)).length]).filter(([, , n]) => n && n < all.length);
  const chips = all.length > 3 && h("div.wrap.chips", { role: "group", "aria-label": "Texture" }, has.map(([k, t, n]) => h("button.chip-btn", { type: "button", "aria-pressed": String(opt.tex.includes(k)), onclick: (e) => {
    opt.tex = opt.tex.includes(k) ? opt.tex.filter((y) => y !== k) : [...opt.tex, k];
    e.currentTarget.setAttribute("aria-pressed", String(opt.tex.includes(k)));
    draw();
  } }, t, h("small.num", ` ${n}`))));

  const list = h("div");
  const sort = h("select", { "aria-label": "Order" }, SORTS.map(([k, t]) => h("option", { value: k }, t)));
  sort.addEventListener("change", () => {
    opt.sort = sort.value === "rare" ? "freq" : sort.value;
    opt.down = sort.value !== "rare";
    draw();
  });
  const value = (k) => ({ board: (r) => height(r.x), freq: (r) => r.b?.freq ?? -1, size: (r) => r.b?.size ?? -1, ev: (r) => r.b?.ev ?? -99 }[k] || ((r) => r.by[k.slice(1)] || 0));
  function draw() {
    const f = value(opt.sort);
    const hits = rows.filter((r) => TESTS.every(([k, , t]) => !opt.tex.includes(k) || t(r.x.cards))).sort((a, b) => (opt.down === false ? f(a) - f(b) : f(b) - f(a)));
    sort.value = opt.sort === "freq" && opt.down === false ? "rare" : SORTS.some(([k]) => k === opt.sort) ? opt.sort : "";
    if (!hits.length) return fill(list, h("div.load", h("h3", "No solved flop fits all of these"), h("button.btn", { type: "button", onclick: () => again({ tex: [] }) }, "Clear the filters")));
    fill(list, all.length === 1 ? alone(hits[0]) : opt.view === "table" ? table(hits) : tilesOf(hits));
  }
  const tilesOf = (hits) => h("div.flops", { class: hits.length < 4 ? "few" : "" }, hits.map(({ x, b }) => h("button.flop-btn", { type: "button", "aria-label": `Open ${prettyAll(x.cards)}${b ? `, ${names[p]} bets ${share(b.freq)}` : ""}`, onclick: () => go(x) },
    h("span.baize", cardRow(x.cards)),
    b ? [stack(b.mix, b.acts), h("span.say.num", h("b", `Bets ${share(b.freq)}`), b.size !== null && h("span.soft", `size ${pct(b.size)}`))] : h("span.soft", texture(x.cards).join(", ")))));
  const alone = ({ x, b }) => h("div.alone", h("button.flop-btn", { type: "button", "aria-label": `Open ${prettyAll(x.cards)}`, onclick: () => go(x) }, h("span.baize", cardRow(x.cards))),
    h("div", h("h3", `${names[p]} on a ${texture(x.cards).join(", ")} flop`), b && mixBars(b.acts, b.mix, { pot: x.pot }), h("button.btn.main", { type: "button", onclick: () => go(x) }, "Walk this hand")));
  function table(hits) {
    const l = hits.filter((r) => r.b);
    if (!l.length) return h("p.soft", "Nothing is stored for this side.");
    const order = (s) => (s === "All-in" ? 1e4 : parseFloat(s));
    const sizes = [...new Set(l.flatMap((r) => Object.keys(r.by)))].sort((a, b) => order(a) - order(b));
    const th = (k, t, cls = "") => h("th", { class: cls, scope: "col", "aria-sort": opt.sort === k ? (opt.down === false ? "ascending" : "descending") : undefined }, h("button.sort", { type: "button", "data-on": opt.sort === k, onclick: () => { opt.down = opt.sort === k ? opt.down === false : true; opt.sort = k; draw(); } }, t, opt.sort === k ? (opt.down === false ? " ↑" : " ↓") : ""));
    return h("div.report", h("table",
      h("thead", h("tr", th("board", "Flop"), h("th.wideonly", ""), th("freq", "Bets"), sizes.map((s) => th("s" + s, s === "All-in" ? s : `${s} pot`, "wideonly")), th("size", "Size"), th("ev", "EV"))),
      h("tbody", l.map((r) => h("tr", { onclick: () => go(r.x) },
        h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(r.x.cards)}`, onclick: (e) => { e.stopPropagation(); go(r.x); } }, cardRow(r.x.cards, { small: true }), h("span.soft.small.wideonly", texture(r.x.cards).join(", ")))),
        h("td.wideonly", stack(r.b.mix, r.b.acts)), h("td", share(r.b.freq)), sizes.map((s) => h("td.wideonly", share(r.by[s] || 0))), h("td", r.b.size === null ? "" : pct(r.b.size)), h("td", r.b.ev.toFixed(2))))),
      h("tfoot", h("tr", h("td", "Average"), h("td.wideonly"), h("td", share(mean(l, value("freq")))), sizes.map((s) => h("td.wideonly", share(mean(l, value("s" + s))))), h("td", meanSize(l) === null ? "" : pct(meanSize(l))), h("td", mean(l, value("ev")).toFixed(2))))));
  }
  draw();

  const known = rows.filter((r) => r.b);
  const kinds = TESTS.map(([, t, f]) => [t, known.filter((r) => f(r.x.cards))]).filter(([, m]) => m.length && m.length < known.length);
  // What kind of flop is bet, as bars that can be compared at a glance.
  const pattern = known.length > 3 && kinds.length > 1 && h("section.stackv", h("h3", `How often ${names[p]} bets, by texture`),
    h("div.textures", kinds.map(([t, m]) => h("div.tx", h("span", t, h("small.soft.num", ` ${m.length} flop${m.length === 1 ? "" : "s"}`)), h("span.txbar", h("i", { style: { width: pct(mean(m, value("freq")), 1) } })), h("b.num", share(mean(m, value("freq")))), h("small.soft.num", meanSize(m) === null ? "" : `size ${pct(meanSize(m))}`)))),
    h("p.soft.small", `Plain averages over the ${known.length} flops solved, not over every possible flop.`));
  const facts = () => ({ kind: "topic", title: `How ${names[p]} bets flops: ${title}`, facts: [`6-max no-limit hold'em, 100 bb. ${title}, pot ${bb(all[0].pot)}. ${names[p]} ${p ? "acts after a check" : "acts first"}.`, ...known.map((r) => `${prettyAll(r.x.cards)} (${texture(r.x.cards).join(", ")}): ${r.b.acts.map((a, i) => `${actLabel(a, { pot: r.x.pot })} ${pct(r.b.mix[i], 1)}`).join(", ")}; EV ${r.b.ev.toFixed(2)}.`)], opener: "What pattern should I learn from these flops?" });
  fill(el, h("div.lib", { class: by.size > 1 ? "" : "one" }, matches, h("div.lib-main", choose,
    h("div.wk-say", h("h2", title), h("span.soft.num", `Pot ${bb(all[0].pot)}, ${bb(all[0].stack)} behind`)),
    h("div.lib-bar", seg([[0, `${names[0]} first to act`], [1, `${names[1]} after a check`]], p, (v) => again({ side: v }), "Whose bets"),
      all.length > 1 && [seg([["tiles", "Flops"], ["table", "Compare"]], opt.view, (v) => { opt.view = v; draw(); }, "View"), sort]),
    chips, list, pattern,
    h("div.wrap", known.length > 0 && tutorLink(facts), drillLink(postSpec({ street: 1, player: p, toCall: 0, bets: [0, 0] }, names, all[0].pot_type)),
      h("button.btn.small", { type: "button", onclick: () => ctx.open("solver") }, "Solve another board")),
    h("p.soft.small", `Solved in advance for 6-max at 100 bb. EV is ${names[p]}'s average share of the pot, in bb.`))));
  return null;
}

async function flop(el, opt, ctx, x) {
  fill(el, h("div.load", h("p", `Opening ${prettyAll(x.cards)}`)));
  const tree = await openFlop(x.id);
  const title = `${x.who}, ${x.pot_type}`;
  const before = () => ctx.open("preflop", { line: x.line, players: 6, stack: 100 });
  const same = (await libraryIndex()).filter((y) => y.match === x.match);
  ctx.head({ title, back: "All solved flops", onBack: () => ctx.open("flops", { match: x.match }), tools: same.length > 1 && h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { report: x.match }) }, "Compare flops") });
  if (!opt.steps) opt.steps = attacker(x) ? [0] : [];
  const w = walk(el, { before: [{ end: "Preflop", sub: "", onView: before }], tree, names: seats(x), title: `${title}, 6-max, 100 bb`, pos: opt, drill: (v) => postSpec(v, seats(x), x.pot_type) });
  return () => w.stop();
}
