// Solved flops: the library, a comparison of every flop of a matchup, and the explorer.
import { h, fill, bb, pct, sum } from "./util.js";
import { parse, prettyAll, rank, texture } from "./cards.js";
import { SEATS, actLabel } from "./model.js";
import { libraryIndex, openFlop } from "./tree.js";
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
  if (opt.report) return report(el, opt, ctx, ix);
  return library(el, opt, ctx, ix);
}

function library(el, opt, ctx, ix) {
  opt.pot ??= "all";
  opt.tex ??= [];
  const kinds = [...new Set(ix.map((x) => x.pot_type))];
  const list = h("div.stackv.wide");
  const has = TESTS.filter(([, , f]) => ix.some((x) => f(x.cards)));
  const chips = has.map(([k, t]) => h("button.chip-btn", { type: "button", "aria-pressed": String(opt.tex.includes(k)), onclick: (e) => {
    opt.tex = opt.tex.includes(k) ? opt.tex.filter((y) => y !== k) : [...opt.tex, k];
    e.currentTarget.setAttribute("aria-pressed", String(opt.tex.includes(k)));
    draw();
  } }, t));
  function draw() {
    const hits = ix.filter((x) => (opt.pot === "all" || x.pot_type === opt.pot) && TESTS.every(([k, , f]) => !opt.tex.includes(k) || f(x.cards)));
    const by = new Map();
    hits.forEach((x) => by.set(x.match, [...(by.get(x.match) || []), x]));
    if (!hits.length) return fill(list, h("div.load", h("h3", "No solved flop fits all of these"), h("button.btn", { type: "button", onclick: () => { opt.tex = []; opt.pot = "all"; library(el, opt, ctx, ix); } }, "Clear the filters")));
    fill(list, [...by].map(([m, l]) => {
      const p = attacker(l[0]);
      return h("section",
        h("div.spot-head", { style: { "margin-bottom": "10px" } }, h("h2", `${l[0].who}, ${l[0].pot_type}`),
          ix.filter((x) => x.match === m).length > 1 && h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { report: m }) }, "Compare flops")),
        h("p.soft.small", `Pot ${bb(l[0].pot)}, ${bb(l[0].stack)} behind. The bars show how often ${seats(l[0])[p]} bets${p ? " when checked to" : ""}.`),
        h("div.flops", l.map((x) => {
          const b = betting(x, p);
          return h("button.flop-btn", { type: "button", "aria-label": `${prettyAll(x.cards)}${b ? `, bets ${pct(b.freq)}` : ""}`, onclick: () => ctx.open("flops", { id: x.id }) },
            cardRow(x.cards, { small: true }), b && stack(b.mix, b.acts), b && h("span.num", `Bets ${share(b.freq)}`));
        })));
    }));
  }
  fill(el,
    h("div.stackv", h("p.soft", `${ix.length} flop${ix.length === 1 ? "" : "s"} solved in advance for 6-max at 100 bb. Turns and rivers not stored are solved here as you go.`),
      kinds.length > 1 && seg([["all", "All pots"], ...kinds.map((k) => [k, cap(k)])], opt.pot, (v) => { opt.pot = v; draw(); }, "Kind of pot"),
      ix.length > 3 && h("div.wrap.chips", { role: "group", "aria-label": "Texture" }, chips)),
    list);
  draw();
  return null;
}

function report(el, opt, ctx, ix) {
  const l = ix.filter((x) => x.match === opt.report);
  if (!l.length) return library(el, opt, ctx, ix);
  const names = seats(l[0]);
  const p = (opt.side ??= attacker(l[0]));
  opt.sort ??= "freq";
  opt.down ??= true;
  const label = (a, x) => (a.allin || a.to >= x.stack - 0.011 ? "All-in" : `${Math.round((a.to / x.pot) * 100)}%`);
  const rows = l.map((x) => {
    const b = betting(x, p);
    const by = {};
    b?.acts.forEach((a, i) => a.t === "b" && (by[label(a, x)] = (by[label(a, x)] || 0) + b.mix[i]));
    return { x, b, by };
  }).filter((r) => r.b);
  if (!rows.length) {
    fill(el, h("p.soft", "Nothing is stored for this side."));
    return null;
  }
  const order = (s) => (s === "All-in" ? 1e4 : parseFloat(s));
  const sizes = [...new Set(rows.flatMap((r) => Object.keys(r.by)))].sort((a, b) => order(a) - order(b));
  const val = {
    board: (r) => [...r.x.cards].map(rank).sort((a, b) => b - a).reduce((t, x) => t * 13 + x, 0), freq: (r) => r.b.freq, size: (r) => r.b.size ?? -1, ev: (r) => r.b.ev,
    ...Object.fromEntries(sizes.map((s) => ["s" + s, (r) => r.by[s] || 0])),
  };
  if (!val[opt.sort]) opt.sort = "freq";
  const mean = (l, f) => sum(l.map(f)) / l.length;
  // Average size over the bets actually made, so flops that rarely bet hardly count.
  const meanSize = (l) => {
    const f = sum(l.map((r) => r.b.freq));
    return f > 0.005 ? sum(l.map((r) => r.b.freq * (r.b.size ?? 0))) / f : null;
  };
  const table = h("div.report");
  const go = (r) => ctx.open("flops", { id: r.x.id, steps: p === 0 ? [] : [0] });
  function draw() {
    const f = val[opt.sort];
    const list = [...rows].sort((a, b) => (opt.down ? f(b) - f(a) : f(a) - f(b)));
    const th = (k, t, cls = "") => h("th", { class: cls, scope: "col", "aria-sort": opt.sort === k ? (opt.down ? "descending" : "ascending") : undefined }, h("button.sort", { type: "button", "data-on": opt.sort === k, onclick: () => { opt.down = opt.sort === k ? !opt.down : true; opt.sort = k; draw(); } }, t, opt.sort === k ? (opt.down ? " ↓" : " ↑") : ""));
    fill(table, h("table",
      h("thead", h("tr", th("board", "Flop"), h("th.wideonly", ""), th("freq", "Bets"), sizes.map((s) => th("s" + s, s === "All-in" ? s : `${s} pot`, "wideonly")), th("size", "Avg size"), th("ev", "EV"))),
      h("tbody", list.map((r) => h("tr", { onclick: () => go(r) },
        h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(r.x.cards)}`, onclick: (e) => { e.stopPropagation(); go(r); } }, cardRow(r.x.cards, { small: true }), h("span.soft.small.wideonly", texture(r.x.cards).join(", ")))),
        h("td.wideonly", stack(r.b.mix, r.b.acts)), h("td", share(r.b.freq)), sizes.map((s) => h("td.wideonly", share(r.by[s] || 0))), h("td", r.b.size === null ? "" : pct(r.b.size)), h("td", r.b.ev.toFixed(2))))),
      h("tfoot", h("tr", h("td", "Average"), h("td.wideonly"), h("td", share(mean(rows, val.freq))), sizes.map((s) => h("td.wideonly", share(mean(rows, val["s" + s])))), h("td", meanSize(rows) === null ? "" : pct(meanSize(rows))), h("td", mean(rows, val.ev).toFixed(2))))));
  }
  draw();
  const kinds = TESTS.map(([, t, f]) => [t, rows.filter((r) => f(r.x.cards))]).filter(([, m]) => m.length && m.length < rows.length);
  const title = `${l[0].who}, ${l[0].pot_type}`;
  fill(el,
    h("div.spot-head", h("h2", `${title}: ${rows.length} flops`), h("button.btn.small", { type: "button", onclick: () => ctx.open("flops") }, "All solved flops")),
    h("div.wrap", seg([[0, `${names[0]}, first to act`], [1, `${names[1]}, after a check`]], p, (v) => { opt.side = v; report(el, opt, ctx, ix); }, "Whose bets"),
      tutorLink(() => ({ kind: "topic", title: `How ${names[p]} bets flops: ${title}`, facts: [`6-max no-limit hold'em, 100 bb. ${title}, pot ${bb(l[0].pot)}. ${names[p]} ${p ? "acts after a check" : "acts first"}.`, ...rows.map((r) => `${prettyAll(r.x.cards)} (${texture(r.x.cards).join(", ")}): ${r.b.acts.map((a, i) => `${actLabel(a, { pot: r.x.pot })} ${pct(r.b.mix[i], 1)}`).join(", ")}; EV ${r.b.ev.toFixed(2)}.`)], opener: "What pattern should I learn from these flops?" })),
      drillLink(postSpec({ street: 1, player: p, toCall: 0, bets: [0, 0] }, names, l[0].pot_type))),
    h("p.soft.small", `EV is ${names[p]}'s average share of the ${bb(l[0].pot)} bb pot, in bb. Tap a flop to open it.`),
    table,
    kinds.length > 1 && h("section.stackv", h("h3", "By texture"), h("p.soft.small", `Plain averages over the ${rows.length} flops solved, not over every possible flop.`),
      h("div.scroll", h("table", h("thead", h("tr", ["Texture", "Flops", "Bets", "Avg size"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", kinds.map(([t, m]) => h("tr", h("td", t), h("td", m.length), h("td", share(mean(m, val.freq))), h("td", meanSize(m) === null ? "" : pct(meanSize(m))))))))));
  return null;
}


async function flop(el, opt, ctx, x) {
  fill(el, h("div.load", h("p", `Opening ${prettyAll(x.cards)}`)));
  const tree = await openFlop(x.id);
  const box = h("div.study-main");
  const title = `${x.who}, ${x.pot_type}`;
  const same = (await libraryIndex()).filter((y) => y.match === x.match);
  fill(el, h("div.spot-head", h("p", h("strong", title), h("span.soft.num", `, ${bb(x.stack)} behind`)),
    h("div.wrap", same.length > 1 && h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { report: x.match }) }, "Compare flops"),
      h("button.btn.small", { type: "button", onclick: () => ctx.open("flops") }, "All solved flops"),
      h("button.btn.small", { type: "button", onclick: () => ctx.open("preflop", { line: x.line, players: 6, stack: 100 }) }, "Preflop"))), box);
  if (!opt.steps) opt.steps = attacker(x) ? [0] : [];
  const w = walk(box, { tree, names: seats(x), title: `${title}, 6-max, 100 bb`, pos: opt, drill: (v) => postSpec(v, seats(x), x.pot_type) });
  return () => w.stop();
}
