// Study, two flops side by side: the same decision on both, what changes and what goes with it, by hand and by kind of hand. Figures and sentences: flop-notes.js.
//   go("study", {mode: "flops", pair: [id, id or undefined], job: "bet" | "answer", k, look: "both" | "gap", choose: true for the list of other flops})
// The two charts stand next to each other, on a phone one under the other, with the hands marked that are clearly played differently; the switch shows only the difference.
import { fill, h, pct } from "./util.js";
import { className, flopLabel, parse, prettyAll } from "./cards.js";
import { SHUT_SAY, actColor, isAggro, seatsOf } from "./model.js";
import { cardRow } from "./table.js";
import { mixFill, rangeGrid } from "./grid.js";
import { classes, mixLine, seg, shade, stack, tutorLink } from "./study-kit.js";
import { sheet } from "./study-saved.js";
import { shutPot, unjudged } from "./menu.js";
import { styles } from "./range-style.js";
import { asked } from "./hands-report.js";
import { about, alike, bettor, carefulOf, changes, contrast, handOn, others, pairOf, pairSays, kindsWhy, playsOf, some } from "./flop-notes.js";

const ACTS = { bet: [{ t: "x" }, { t: "b" }], answer: [{ t: "f" }, { t: "c" }] };
const FIRST = 24;
/** From so many points on a hand counts as played differently: one hand alone is known less well than a whole range. */
const CLEAR = 0.2;
const CHANGED = { raiser: "The same flop after a raise from another seat", caller: "The same flop with another caller", size: "The same flop after another size of open" };
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const seat = (x, p) => seatsOf(x)[x.seats[p]];

export async function show(el, opt, ctx, ix) {
  await styles();
  opt.job = opt.job === "answer" ? "answer" : "bet";
  const usable = ix.filter((x) => !x.live && x.root && x.reply && !unjudged(x));
  const find = (id) => usable.find((x) => x.id === id);
  const x = find(opt.pair[0]);
  const back = () => ctx.open("flops", x ? { id: x.id } : {});
  ctx.head({ title: "Side by side", back: x ? prettyAll(parse(x.board)) : "Solved flops", onBack: back, tools: null });
  // A flop without grades is not compared: the lessons of this page would rest on it. Nor does another one take its place without a word.
  const shut = opt.pair.map((id) => ix.find((z) => z.id === id)).find((z) => z && !find(z.id) && shutPot(z.match));
  if (shut) return fill(el, h("div.load", h("h2", "These two are not compared for now"), h("p", `${shut.who}, ${shut.pot_type}: ${SHUT_SAY}`), h("button.btn", { type: "button", onclick: () => ctx.open("flops", { id: shut.id }) }, `Open ${prettyAll(parse(shut.board))}`))), null;
  if (!x) return fill(el, h("div.load", h("h2", "That flop is not in the library"), h("button.btn", { type: "button", onclick: back }, "All solved flops"))), null;
  const b = bettor(x);
  const y = find(opt.pair[1]) || contrast(x, usable) || alike(x, usable)[0];
  if (!y || bettor(y) !== b) return fill(el, h("div.load", h("h2", "There is nothing to compare it with"), h("p", "This is the only solved flop for this pot."), h("button.btn", { type: "button", onclick: back }, "Back to the flop"))), null;
  opt.pair = [x.id, y.id];
  opt.look = opt.look === "gap" ? "gap" : "both";
  let gone = false;
  const box = h("div.fr.hr.fp");
  fill(el, box);

  /** Another flop for side i, beside the one that stays. */
  function choose(i) {
    const stays = [y, x][i];
    const now = [x, y][i];
    const take = (z) => { dlg.close(); ctx.open("flops", { pair: i ? [stays.id, z.id] : [z.id, stays.id], job: opt.job, k: opt.k, look: opt.look }); };
    const flopBtn = (z, sub) => h("button.flop-btn", { type: "button", "aria-pressed": String(z === now), "aria-label": `${prettyAll(parse(z.board))}${sub ? `, ${sub}` : ""}`, onclick: () => take(z) }, h("span.baize", cardRow(parse(z.board))), h("span.soft.small", sub || flopLabel(parse(z.board))));
    const list = h("div.flops");
    const l = alike(stays, usable);
    const more = h("button.btn.small", { type: "button", onclick: () => draw(l.length) }, `Show all ${l.length}`);
    const draw = (n) => (fill(list, l.slice(0, n).map((z) => flopBtn(z))), (more.hidden = n >= l.length));
    draw(FIRST);
    const seats = others(stays, usable);
    const like = contrast(stays, usable);
    const dlg = sheet(`Next to ${prettyAll(parse(stays.board))}`, h("div.stackv.fp-pick",
      like && [h("h3", "Looks alike, played differently"), h("div.flops", flopBtn(like))],
      Object.entries(CHANGED).map(([what, title]) => ((s) => s.length > 0 && [h("h3", title), h("div.wrap", s.map((z) => h("button.btn.small", { type: "button", "data-what": what, "aria-pressed": String(z.x === now), onclick: () => take(z.x) }, cap(z.by))))])(seats.filter((z) => z.what === what))),
      l.length > 0 && [h("h3", "Other flops of this pot, the most alike first"), list, more]));
  }

  async function draw() {
    const job = opt.job;
    fill(box, top(null), h("p.soft", { role: "status" }, "Working out both flops"));
    let p;
    try {
      p = await pairOf(x, y, job);
      // Without the reasons the rest still stands.
      p.why = p.sides.every(Boolean) ? await kindsWhy(p).catch((e) => (console.error(e), {})) : {};
    } catch (e) {
      if (gone || opt.job !== job) return;
      console.error(e);
      return fill(box, top(null), h("div.load", h("h3", "This could not be opened"), h("p", e.unsolved || e.lost ? e.message : "Check your connection and try again."), h("button.btn", { type: "button", onclick: draw }, "Try again")));
    }
    if (gone || opt.job !== job) return;
    const lost = p.sides.findIndex((s) => !s);
    if (lost >= 0) {
      const z = [x, y][lost];
      return fill(box, top(p), h("p.notice.fp-none", `${seat(z, b)} hardly ever bets on ${prettyAll(parse(z.board))}${p.same ? "" : ` in ${z.who}, ${z.pot_type}${z.note ? `, ${z.note}` : ""}`}, so the solver has no answer to a bet there. Compare the first bet, or choose another flop.`));
    }
    const says = pairSays(p);
    const rough = [...new Set([x, y].map(carefulOf).filter(Boolean))];
    fill(box, top(p), h("div.fp-main.wide", h("div.fp-says.hr-says", h("ul", says.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text)))),
      tutorLink(() => asked({ kind: "topic", title: `${x.who}: ${p.sides.map((s) => s.name).join(" and ")}`, opener: "What should I learn from the difference between these two?", facts: [
        `No-limit hold'em, 100 bb, two players. ${p.sides.map((s) => `${s.x.who}, ${s.x.pot_type}, flop ${prettyAll(s.cards)}: ${p.job === "bet" ? `${seat(s.x, b)} bets ${some(s.go)}` : `${seat(s.x, 1 - b)} stays in ${some(s.go)} against a bet of ${s.size?.name}`}, ${seat(s.x, b)} has ${pct(s.eq)} equity and ${pct(s.strong[0])} strong hands against ${pct(s.strong[1])}`).join(". ")}. Strong is a good top pair or better.`,
        ...changes(p).filter((c) => c.gap >= 0).map((c) => `${c.name}: ${c.go.map(about).join(" and ")}.${p.why[c.id] ? ` ${p.why[c.id]}` : ""}`), ...says.map((s) => `${s.head}: ${s.text}`)] }, says))), chart(p, opt), kinds(p)),
    h("p.soft.small", `Both are stored solutions, each within ${pct(Math.max(x.exploit || 0, y.exploit || 0), 1)} of the pot of perfect play. How often a player bets is known only roughly, so shares are shown to the nearest 5%, and a gap under about 10 points for the whole range or 20 for one hand is not called a difference. All bet sizes count as one play.`), rough.map((t) => h("p.soft.small", t)));
  }

  /** Both flops, and which decision is compared. */
  function top(p) {
    const verb = opt.job === "bet" ? "Bets" : "Stays in";
    return [h("div.fp-two", [x, y].map((z, i) => {
      const s = p?.sides[i];
      return h("section", { "data-side": i }, h("span.baize", cardRow(parse(z.board))), h("div.fp-name", h("i", { class: `s${i}` }), h("b", z.who), z.note && h("span.soft.small", z.note)), h("p.fp-look-of.small", cap(flopLabel(parse(z.board)))),
        s ? [stack([1 - s.go, s.go], ACTS[opt.job], `${verb} ${some(s.go)}`), h("p.num", `${verb} `, h("b", about(s.go)), s.size && h("small.soft", ` against ${s.size.name}`)), h("p.fp-plays.small.soft.num", plays(p, s))] : h("p.soft", "\u00a0"),
        h("div.wrap", h("button.btn.small", { type: "button", "aria-label": `Change ${prettyAll(parse(z.board))}`, onclick: () => choose(i) }, "Change"), h("button.btn.quiet.small", { type: "button", "aria-label": `Open ${prettyAll(parse(z.board))}`, onclick: () => ctx.open("flops", { id: z.id, steps: s?.steps || (b ? [0] : []) }) }, "Open")));
    })), seg([["bet", `${seat(x, b) === seat(y, b) ? seat(x, b) : "Raiser"}'s first bet`], ["answer", `${seat(x, 1 - b)}'s answer to it`]], opt.job, (v) => { opt.job = v; draw(); }, "Which decision")];
  }

  /** The rest of the plays: how much is a raise, or which size the bets mostly have. */
  function plays(p, s) {
    const o = playsOf(p, s);
    if (p.job === "answer") return `Calls ${about(o.call)}, raises ${about(o.up)}`;
    if (o.up < 0.05) return "Hardly any bets";
    return o.main === null ? "Bets with several sizes" : o.main === "all-in" ? "Bets are mostly all-in" : `Bets are mostly ${pct(o.main)} of the pot`;
  }

  draw();
  if (opt.choose) (opt.choose = false), choose(1); // once: coming back does not ask again
  return () => { gone = true; document.querySelector("dialog.sheet .fp-pick")?.closest("dialog").close(); };
}

/** Both charts with the hands marked that are played differently, or one of only the difference. opt: {k, look}, kept up to date; more(k): what else to say about the hand picked. Also for two lines on one board (line-pair.js). */
export function chart(p, opt, more = () => null) {
  const cls = p.sides.map((s) => classes({ reach: s.v.reach[s.v.player], board: s.v.board, node: s.v }));
  const does = p.job === "bet" ? "bets" : "stays in";
  const on = (i) => `${p.same ? "on" : "after"} ${p.sides[i].name}`;
  const go = (i, k) => { const c = cls[i][k]; const a = p.sides[i].v.acts; return c?.freq && c.weight > 0.02 ? c.freq.reduce((t, f, j) => t + ((p.job === "bet" ? isAggro(a[j]) : a[j].t !== "f") ? f : 0), 0) : null; };
  const differs = (k) => { const [m, n] = [go(0, k), go(1, k)]; return m !== null && n !== null && Math.abs(m - n) >= CLEAR; };
  const own = (i) => (k) => { const f = go(i, k); return f === null ? null : { weight: 1, fill: mixFill([1 - f, f], ACTS[p.job]), title: `${does} ${some(f)}${differs(k) ? ", clearly different on the other" : ""}` }; };
  const cells = (k) => {
    const [m, n] = [go(0, k), go(1, k)];
    if (m === null && n === null) return null;
    if (m === null || n === null) return { fill: shade(0.02), weight: 1, dim: true, note: "\u2013", title: `only ${on(m === null ? 1 : 0)}` };
    const d = m - n;
    const small = Math.abs(d) < CLEAR;
    return { weight: 1, fill: small ? shade(0.02) : `linear-gradient(0deg,color-mix(in oklab,var(--p${d > 0 ? 0 : 1}) ${Math.round(25 + 75 * Math.min(1, Math.abs(d)))}%,var(--panel)) 0 0)`, note: small ? "" : `${Math.round(Math.abs(d) * 20) * 5}`, title: small ? "no clear difference" : `${does} ${Math.round(Math.abs(d) * 20) * 5} points more ${on(d > 0 ? 0 : 1)}` };
  };
  const read = h("div.fp-hand", { "aria-live": "polite" });
  const tell = () => {
    if (!(opt.k >= 0)) return fill(read, h("p.soft", "Tap a hand to see what it is on each and how it is played."));
    const l = handOn(p, opt.k);
    fill(read, h("h4", className(opt.k)), h("div.fp-two", l.map((o, i) => h("div", h("p.fp-name", h("i", { class: `s${i}` }), h("b", p.sides[i].name)), o ? [h("p", cap(o.what[0]), o.what.length > 1 && h("small.soft", `, or ${o.what[1]}${o.what.length > 2 ? " and more" : ""} by suit`)), mixLine(o.freq, o.acts, p.sides[i].v.pot), usually(o, p.sides[i].v)] : h("p.soft", "Not in the range here.")))), more(opt.k));
  };
  /** The bet it makes most, in words: the bar has only the shares. */
  const usually = (o, v) => { const l = o.acts.map((a, j) => [a, o.freq[j]]).filter(([a, f]) => p.job === "bet" && isAggro(a) && f >= 0.05).sort((m, n) => n[1] - m[1]); return l.length > 0 && h("small.soft.num", l[0][0].allin ? "When it bets: all-in" : `When it bets: mostly ${pct((l[0][0].to - v.bets[v.player]) / v.pot)} of the pot`); };
  const pick = (k) => { opt.k = opt.k === k ? undefined : k; grids.forEach((g) => g.mark(opt.k)); tell(); };
  let grids = [];
  const place = h("div");
  const n = Array.from({ length: 169 }, (_, k) => k).filter(differs).length;
  const drawCharts = () => {
    const gap = opt.look === "gap";
    grids = gap ? [rangeGrid({ cells, picked: opt.k, label: "The difference, hand by hand", onPick: pick })] : [0, 1].map((i) => rangeGrid({ cells: own(i), picked: opt.k, label: `${cap(does)} or not ${on(i)}, hand by hand`, onPick: pick }));
    if (gap) grids[0].classList.add("noted");
    else for (const g of grids) for (const c of g.querySelectorAll("[data-k]")) c.classList.toggle("differs", differs(+c.dataset.k));
    const only = Array.from({ length: 169 }, (_, k) => k).some((k) => (go(0, k) === null) !== (go(1, k) === null));
    fill(place, gap ? h("p.fp-key.small", [0, 1].map((i) => h("span", h("i", { class: `s${i}` }), `${cap(does)} more ${on(i)}`)), h("span.soft", `Numbers: how many hands in 100 more. Plain: no clear difference.${only ? " Faint: only one of the two has it." : ""}`))
      : h("p.fp-key.small", ACTS[p.job].map((a, i) => h("span", h("i.fp-act", { style: { background: actColor(a, ACTS[p.job]) } }), p.job === "bet" ? ["Checks", "Bets"][i] : ["Folds", "Stays in"][i])), h("span", h("i.fp-mark"), n ? `Clearly different, ${n} hands` : "No hand is clearly different")),
    gap ? grids : h("div.fp-charts", grids.map((g, i) => h("div", h("p.fp-name", h("i", { class: `s${i}` }), h("b", cap(p.sides[i].name))), g))));
  };
  drawCharts();
  tell();
  return h("section.fp-chart", h("div.fp-look", h("h3", "Hand by hand"), seg([["both", "Both charts"], ["gap", "Difference"]], opt.look, (v) => { opt.look = v; drawCharts(); }, "What the chart shows")), place, read);
}

export function kinds(p) {
  const l = changes(p);
  const bar = (k, i) => h("div", k.go[i] === null || k.w[i] < 0.005 ? h("span.soft.small", "hardly any") : [stack([1 - k.go[i], k.go[i]], ACTS[p.job], `${p.sides[i].name}: ${some(k.go[i])}`), h("b.num", about(k.go[i])), h("small.soft.num", `${pct(k.w[i])} of hands`)]);
  return h("section.fp-kinds", h("h3", "By kind of hand"), h("p.soft.small", p.job === "bet" ? "How often each kind bets. The biggest change is on top." : "How often each kind stays in, by a call or a raise. The biggest change is on top."),
    h("div.hr-kinds", h("div.fp-kind.fp-khead", h("span"), p.sides.map((s, i) => h("span.small", h("i", { class: `s${i}` }), s.name))), l.map((k) => h("div.fp-kind", { "data-kind": k.id }, h("div.fp-kname", h("b", k.name), k.gap >= 0 && k.gap < CLEAR ? h("small.soft", "No clear difference") : k.either && !p.why?.[k.id] && h("small.soft", "Either is mostly right")), bar(k, 0), bar(k, 1), p.why?.[k.id] && h("p.fp-why.small", p.why[k.id])))));
}
