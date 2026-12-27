// Study, "Facing a bet": how often the answer to a bet on the flop is a fold, a call or a raise, over all stored flops of a pot. The figures come from facing.js.
import { fill, h, pct } from "./util.js";
import { prettyAll, rank, texture } from "./cards.js";
import { seatsOf } from "./model.js";
import { openFlop } from "./tree.js";
import { cardRow } from "./table.js";
import { FACETS, fitsFacets, mixLine, seg, share, stack, tutorLink } from "./study-kit.js";
import { go } from "./app.js";
import { roughness } from "./tutor-facts.js";
import { FEW, average, facesOf, faced, flopsOf as flops, groups, sentences } from "./facing.js";
import { potsOf, usable } from "./range-spots.js";
import { closeUnder, recorded } from "./menu.js";
import { styles } from "./range-style.js";

/** The three answers as actions, for the bars. */
const ACTS = [{ t: "f" }, { t: "c" }, { t: "r" }];
const bars = (x) => [x.f, x.c, x.r ?? 0];
const height = (r) => [...r.cards].map(rank).sort((a, b) => b - a).reduce((t, x) => t * 13 + x, 0);

/** A list made before it had `face`: the figures are read from the flops themselves, one after the other. `tell(done, all)`. */
async function filled(l, tell) {
  const out = [];
  for (const x of l) {
    if (x.face) out.push(x);
    else {
      tell(out.length, l.length);
      const t = await openFlop(x.id).catch(() => null);
      if (t) out.push(Object.assign(x, { face: await facesOf(t) }));
    }
  }
  return out;
}

/** opt: {facing: true, match, side, size, tex, sort, down, view}. `ix`: every flop on hand; those solved on this device are left out. */
export async function show(el, opt, ctx, ix) {
  let run = 0;
  await styles();
  const lib = ix.filter((x) => !x.live && x.root && x.reply);
  const pots = potsOf(lib);
  const named = ix.find((x) => x.match === opt.match);
  ctx.head({ title: "Facing a bet", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  if (!pots.length) return fill(el, h("div.load", h("h2", "No solved flops yet"), h("p", "This report needs flops that were fully solved. A rougher solve is not used for it."))), null;
  if (named && !pots.some((p) => p.match === opt.match)) return fill(el, h("div.load", h("h2", `No solved flops for ${named.who}, ${named.pot_type}`), h("p", "What this device solved by itself is too rough for a report."), h("button.btn", { type: "button", onclick: () => ctx.open("flops", { facing: true, match: pots[0].match }) }, `See ${pots[0].who}`))), null;
  const pot = pots.find((p) => p.match === opt.match) || pots[0];
  opt.match = pot.match;
  opt.tex ??= [];
  opt.view ??= "flops";
  opt.sort ??= "f";
  const says = h("p", { role: "status" }, "Reading the flops");
  const box = h("div");
  const pick = h("select.match-pick.fr-pot", { "aria-label": "Which pot" }, pots.map((p) => h("option", { value: p.match, selected: p === pot }, `${p.who}, ${p.pot_type}${p.note ? `, ${p.note}` : ""} (${p.flops.length})`)));
  pick.addEventListener("change", () => ctx.open("flops", { facing: true, match: pick.value }));
  fill(el, h("div.fr", pick, box));
  fill(box, h("div.load", says));
  const id = ++run;
  const all = await filled(pot.flops, (n, of) => (says.textContent = `Reading flop ${n + 1} of ${of}`));
  if (id !== run || !el.isConnected) return null;
  const names = all.length ? all[0].seats.map((s) => seatsOf(all[0])[s]) : [];
  const lost = pot.flops.length - all.length;
  if (!all.length) return fill(box, h("div.load", h("h2", "The flops did not arrive"), h("p", "Check your connection and open this again."))), null;

  const both = [0, 1].map((side) => faced(all, side));
  const enough = (s) => s.flops.filter((r) => r.w > 0).length >= FEW.all;
  opt.side ??= both[0].some(enough) || !both[1].some(enough) ? 0 : 1;

  function draw() {
    const p = opt.side;
    const [who, foe] = [names[p], names[1 - p]];
    const sizes = both[p];
    const size = sizes.find((s) => s.key === opt.size) || [...sizes].sort((a, b) => b.flops.length - a.flops.length)[0];
    opt.size = size?.key;
    const top = h("p.fr-say", p ? `${foe} is first to act and bets into ${who}. Sizes are shares of the pot.` : `${who} checks and ${foe} bets. Sizes are shares of the pot.`);
    const sides = seg([[0, `${names[0]} answers`], [1, `${names[1]} answers`]], p, (v) => ((opt.side = v), (opt.tex = []), (opt.size = undefined), draw()), "Who faces the bet");
    if (!size) return fill(box, h("div.fr-bar", sides), top, h("p.soft", "No bet here is stored."));

    const overview = h("div.report.fr-sizes", h("table", h("thead", h("tr", ["Bet", "", "Fold", "Call", "Raise", "Flops"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", sizes.map((s) => {
        const a = average(s.flops);
        const pickIt = () => ((opt.size = s.key), draw());
        return h("tr", { "aria-selected": String(s === size), onclick: pickIt }, h("td", h("button.rowlink", { type: "button", "aria-pressed": String(s === size), onclick: (e) => (e.stopPropagation(), pickIt()) }, h("b", s.name))),
          a ? [h("td.fr-mix", mixLine(bars(a), ACTS)), h("td", share(a.f)), h("td", share(a.c)), h("td", a.r === null ? "none" : share(a.r))] : [h("td.fr-mix"), h("td.soft", { colspan: 3 }, s.flops.length ? "Too few flops for an average" : `${foe} hardly ever bets this`)], h("td", String(s.flops.length)));
      }))));
    const said = enough(size) ? sentences(size, sizes, who) : [];
    const rows = size.flops;
    const body = h("div");
    const list = () => {
      const hits = rows.filter((r) => fitsFacets(r.cards, opt.tex));
      const f = { board: height, f: (r) => r.f, c: (r) => r.c, r: (r) => r.r ?? -1, often: (r) => r.often }[opt.sort];
      hits.sort((a, b) => (opt.down === false ? f(a) - f(b) : f(b) - f(a)));
      const on = FACETS.flatMap(([, l]) => l).filter(([k]) => opt.tex.includes(k));
      const th = (k, t, cls = "") => h("th", { class: cls, scope: "col", "aria-sort": opt.sort === k ? (opt.down === false ? "ascending" : "descending") : undefined }, h("button.sort", { type: "button", "data-on": opt.sort === k, onclick: () => { opt.down = opt.sort === k ? opt.down === false : true; opt.sort = k; draw(); } }, t, opt.sort === k ? (opt.down === false ? " ↑" : " ↓") : ""));
      const open = (r) => ctx.open("flops", { id: r.x.id, steps: r.steps });
      const chips = on.length > 0 && h("div.fchips", on.map(([k, s]) => h("button.fchip", { type: "button", "aria-label": `Remove ${s}`, onclick: () => ((opt.tex = opt.tex.filter((y) => y !== k)), draw()) }, s, h("span", { "aria-hidden": "true" }, "×"))));
      if (!hits.length) return [chips, h("p.soft", `${foe} hardly ever makes this bet on ${on.length ? "such a flop" : "any stored flop"}, so there is no answer to show.`)];
      return [chips, h("div.report", h("table", h("thead", h("tr", th("board", "Flop"), h("th", ""), th("f", "Fold"), th("c", "Call"), th("r", "Raise"), th("often", `${foe} bets this`, "wideonly"))),
        h("tbody", hits.map((r) => h("tr", { onclick: () => open(r) },
          h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(r.cards)} in Study`, onclick: (e) => (e.stopPropagation(), open(r)) }, cardRow(r.cards, { small: true }), h("span.soft.small.wideonly", texture(r.cards).join(", ")))),
          h("td", stack(bars(r), ACTS, `Fold ${share(r.f)}, call ${share(r.c)}, raise ${share(r.r ?? 0)}`)), h("td", share(r.f)), h("td", share(r.c)), h("td", r.r === null ? "none" : share(r.r)), h("td.wideonly", share(r.often)))))))];
    };
    const kinds = () => {
      const g = groups(rows).filter((x) => x.kinds.length);
      const few = groups(rows).flatMap((x) => x.few);
      if (!g.length) return h("p.soft", `Too few flops of any one kind. A kind needs ${FEW.kind}.`);
      return [h("div.report.by", h("table", h("thead", h("tr", ["Kind of flop", "", "Fold", "Call", "Raise", "Flops"].map((t) => h("th", { scope: "col" }, t)))),
        g.map((x) => h("tbody", h("tr.sub", h("th", { colspan: 6, scope: "colgroup" }, x.title)), x.kinds.map((k) => {
          const open = () => (Object.assign(opt, { tex: [k.key], view: "flops" }), draw());
          return h("tr", { onclick: open }, h("td", h("button.rowlink", { type: "button", onclick: (e) => (e.stopPropagation(), open()) }, k.name)), h("td", stack(bars(k), ACTS, `Fold ${share(k.f)}, call ${share(k.c)}, raise ${share(k.r ?? 0)}`)), h("td", share(k.f)), h("td", share(k.c)), h("td", k.r === null ? "none" : share(k.r)), h("td", String(k.n)));
        }))))), few.length > 0 && h("p.soft.small", `Left out, with fewer than ${FEW.kind} flops: ${few.join(", ").toLowerCase()}.`)];
    };
    const n = rows.filter((r) => r.w > 0).length;
    const basis = `${enough(size) ? `The averages for ${size.name === "All-in" ? "all-in" : `a ${size.name} bet`} rest on ${flops(n)} of the ${all.length} solved for this pot, each counted as often as such flops are dealt.` : n ? `Only ${flops(n)} of the ${all.length} solved for this pot ${n === 1 ? "has" : "have"} this bet. That is too few for an average.` : `${foe} hardly ever bets this size on any of the ${flops(all.length)} solved for this pot, so there is nothing to report.`}${n && size.left.length ? ` On the other ${size.left.length === 1 ? "one" : size.left.length}, ${foe} hardly ever bets this size, so what ${who} should do then is not known well.` : ""}${lost ? ` ${flops(lost)} did not arrive.` : ""}`;
    const rough = roughness({ key: `${all[0].id}|`, entry: all[0], title: pot.pot_type, street: 1 });
    const few1 = all.filter((x) => closeUnder(recorded(x.betting)) > 0).length;
    const one = few1 > 0 && `${few1 === all.length ? "These flops were" : `${few1} of these flops were`} solved with one bet size on the river. The figures show what the solver does there. Nothing is graded here.`;
    const facts = () => ({ kind: "topic", title: `${who} against a bet on the flop: ${pot.who}, ${pot.pot_type}`, opener: "What should I learn from this about answering a bet?", facts: [
      `${pot.who}, ${pot.pot_type}, 100 bb, pot ${all[0].pot} bb. ${p ? `${foe} acts first and bets.` : `${who} checks and ${foe} bets.`} Solved flops only, averages weighted by how often such flops are dealt.${one ? ` ${one}` : ""}`,
      ...sizes.map((s) => { const a = average(s.flops); return `Against ${s.name}: ${a ? `fold ${pct(a.f)}, call ${pct(a.c)}, raise ${pct(a.r ?? 0)} over ${flops(a.n)}` : `only ${flops(s.flops.length)}, no average`}.`; }),
      ...rows.map((r) => `${prettyAll(r.cards)} (${texture(r.cards).join(", ")}) against ${size.name}: fold ${pct(r.f)}, call ${pct(r.c)}, raise ${pct(r.r ?? 0)}.`)] });
    fill(body, rows.length > 0 && [h("div.fr-bar", h("h3", `Against ${size.name === "All-in" ? "all-in" : size.name}, flop by flop`), seg([["flops", "Each flop"], ["kinds", "By kind"]], opt.view, (v) => ((opt.view = v), draw()), "View")), opt.view === "kinds" ? kinds() : list()]);
    if (opt.view === "kinds") body.querySelector("h3").textContent = `Against ${size.name === "All-in" ? "all-in" : size.name}, by kind of flop`;
    fill(box, h("div.fr-bar", sides), top, h("div.fr-top", overview, h("div.fr-words", said.length > 0 && h("ul", said.map((t) => h("li", t))), h("p.soft.small", basis), rough && h("p.soft.small", rough), one && h("p.soft.small", one))),
      body, h("div.wrap", usable(all, true).length > 0 && h("button.btn.small", { type: "button", onclick: () => go("range", { match: pot.match, from: "study" }) }, "Practise the whole range"), tutorLink(facts)));
  }
  draw();
  return () => void run++;
}
