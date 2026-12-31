// Study, "Find a pattern": stored flops of all pots by what lies there and what happens there. Figures and sentences: flop-find.js.
//   go("study", {mode: "flops", find: true, tex: [], does: [], pot, seat, open: match})
import { go } from "./app.js";
import { fill, h, pct } from "./util.js";
import { prettyAll } from "./cards.js";
import { cardRow } from "./table.js";
import { FACETS, stack, tutorLink } from "./study-kit.js";
import { styles } from "./range-style.js";
import { asked } from "./hands-report.js";
import { about, carefulOf } from "./flop-notes.js";
import { ENOUGH, drillOf, holdsIn, knownOf, load } from "./flop-why.js";
import { DOES, byPot, find, patterns, rowsOf } from "./flop-find.js";

const FIRST = 12;
const POTS = 8; // so many pots stand there before all are asked for
const ACTS = [{ t: "x" }, { t: "b" }];

export async function show(el, opt, ctx, ix) {
  await styles();
  ctx.head({ title: "Find a pattern", back: "Solved flops", onBack: () => ctx.open("flops"), tools: null });
  const rows = rowsOf(ix);
  opt.tex ||= [];
  opt.does ||= [];
  opt.pot ||= "";
  opt.seat ||= "";
  const box = h("div.fr.hr.ff");
  fill(el, box);
  const flip = (l, k) => (l.includes(k) ? l.filter((y) => y !== k) : [...l, k]);

  let known; // why a pattern is there is told once its figures are here; without them the page does without
  load().then((d) => { known = knownOf(rows, d); if (box.isConnected) draw(); }, () => {});
  const counted = new Map();
  /** The button to Practice, once it is known that enough flops of the kind may be graded, and that the pattern is there in their pots. */
  const practiseOf = (s) => {
    const d = drillOf(s, opt);
    if (!d) return null;
    const place = h("div.hr-go.ff-go", { hidden: true });
    const key = JSON.stringify(d);
    if (!counted.has(key)) counted.set(key, import("./drills.js").then((m) => m.gradable(d)).then((l) => l, () => []));
    counted.get(key).then((l) => {
      if (l.length < ENOUGH || !holdsIn(s, rows, new Set(l.map((x) => x.match)))) return void place.remove();
      fill(place, h("button.btn.small", { type: "button", onclick: () => go("practice", { spec: d }) }, "Practise this pattern"), h("p.soft.small.num", `${l.length} flops, ${[...new Set(l.map((x) => x.who))].join(", ")}`));
      place.hidden = false;
    });
    return place;
  };

  function draw(look) {
    const hits = find(rows, opt);
    const pots = byPot(hits, find(rows, { pot: opt.pot, seat: opt.seat }));
    const says = patterns(rows, opt, known);
    const any = opt.tex.length || opt.does.length || opt.pot || opt.seat;
    // A choice says how many flops it would leave.
    const chip = (key, label, on, next) => { const n = on ? hits.length : find(rows, { ...opt, ...next }).length; return h("button.chip-btn", { type: "button", "data-chip": key, "aria-pressed": String(on), disabled: !on && !n, onclick: () => { Object.assign(opt, next, { open: undefined }); draw(`[data-chip="${key}"]`); } }, label, h("small.num", ` ${n}`)); };
    const line = (name, l) => h("div.facet", h("span.soft", name), h("div.wrap", { role: "group", "aria-label": name }, l));
    const choose = (name, key, l, all) => { const s = h("select", { "aria-label": name, "data-chip": key }, h("option", { value: "" }, all), l.map((v) => h("option", { value: v, selected: opt[key] === v }, v[0].toUpperCase() + v.slice(1)))); s.addEventListener("change", () => { opt[key] = s.value; opt.open = undefined; draw(`[data-chip="${key}"]`); }); return s; };
    const filters = h("div.facets.ff-facets",
      line("What happens", DOES.map(([k, label, , , group]) => chip(k, label, opt.does.includes(k), { does: opt.does.includes(k) ? flip(opt.does, k) : [...opt.does.filter((y) => DOES.find((d) => d[0] === y)[4] !== group), k] }))),
      FACETS.map(([name, l]) => line(name, l.map(([k, label]) => chip(k, label, opt.tex.includes(k), { tex: flip(opt.tex, k) })))));

    const flopRow = (r) => h("button.ff-flop", { type: "button", "aria-label": `Open ${prettyAll(r.cards)}: ${r.by} bets ${about(r.f)}`, onclick: () => ctx.open("flops", { id: r.x.id, steps: r.p ? [0] : [] }) }, cardRow(r.cards, { small: true }), stack([1 - r.f, r.f], ACTS, `Bets ${about(r.f)}`), h("span.num", about(r.f)), h("small.soft.num", r.size ? `${Math.round(r.size * 100)}% pot` : ""));
    const potRow = (g) => {
      const open = opt.open === g.key;
      const l = [...g.in].sort((a, b) => b.f - a.f);
      return h("section.ff-pot", h("button.ff-head", { type: "button", "data-pot": g.key, "aria-expanded": String(open), onclick: () => { opt.open = open ? undefined : g.key; opt.every = false; draw(`[data-pot="${g.key}"]`); } },
        h("b", g.x.who, h("small.soft", ` ${g.x.pot_type}${g.x.note ? `, ${g.x.note}` : ""}`)), h("span.num", `${g.n} of ${g.of}`), stack([1 - g.f, g.f], ACTS, `${g.by} bets ${about(g.f)}`),
        h("small.num", `${g.by} bets ${about(g.f)}${g.rest === null || g.few ? "" : `, other flops ${about(g.rest)}`}`)),
      open && h("div.ff-list", (opt.every ? l : l.slice(0, FIRST)).map(flopRow), l.length > FIRST && !opt.every && h("button.btn.small", { type: "button", onclick: () => { opt.every = true; draw(`[data-pot="${g.key}"]`); } }, `Show all ${l.length}`), carefulOf(g.x) && h("p.soft.small", carefulOf(g.x))));
    };
    const facts = () => asked({ kind: "topic", title: "A pattern over many flops", opener: "What should I remember from this pattern?", facts: [`Stored flops of all pots, 100 bb unless said. Chosen: ${[...DOES.filter((d) => opt.does.includes(d[0])).map((d) => d[1]), ...FACETS.flatMap(([, l]) => l).filter(([k]) => opt.tex.includes(k)).map((f) => f[1]), opt.pot, opt.seat].filter(Boolean).join(", ") || "all flops"}. ${hits.length} flops fit.`,
      ...pots.filter((g) => !g.few).slice(0, 20).map((g) => `${g.x.who}, ${g.x.pot_type}: ${g.n} of ${g.of} flops, ${g.by} bets ${about(g.f)}${g.rest === null ? "" : `, on its other flops ${about(g.rest)}`}.`), ...says.map((s) => `${s.head}: ${s.text} ${s.figures}${s.why.map((w) => ` Why: ${w.text} ${w.figures}`).join("")}`)] }, says);
    fill(box, h("p.fr-say", "Choose what lies on the flop, what happens there, or both. It looks through all pots, so you can learn one pattern instead of one flop at a time."),
      h("div.ff-who", choose("Kind of pot", "pot", [...new Set(rows.map((r) => r.pot))], "All pots"), choose("Seat", "seat", [...new Set(rows.flatMap((r) => [r.by, r.to]))], "All seats"), any && h("button.btn.quiet.small", { type: "button", onclick: () => { Object.assign(opt, { tex: [], does: [], pot: "", seat: "", open: undefined }); draw(); } }, "Clear")),
      filters,
      h("div.ff-main", h("section.hr-says", h("h3", "What they have in common"), says.length ? h("ul", says.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text), h("p.soft.small.num", s.figures), s.why.length > 0 && h("div.ff-why", h("b", "Why"), s.why.map((w) => [h("p", w.text), h("p.soft.small.num", w.figures)])), known && !s.why.length && h("p.soft.small", "Why: nothing in our figures explains it clearly."), practiseOf(s), s.tex && h("button.btn.quiet.small", { type: "button", onclick: () => { opt.tex = flip(opt.tex, s.tex); opt.open = undefined; draw(); } }, "Show only these")))) : h("p", "Nothing stands out clearly over enough pots. Look at single flops here, but do not learn a rule from the list."), hits.length > 0 && h("div.wrap", tutorLink(facts))),
        h("section", h("h3", `${hits.length} flop${hits.length === 1 ? "" : "s"} in ${pots.length} pot${pots.length === 1 ? "" : "s"}`), pots.length ? [h("div.hr-kinds", (opt.all ? pots : pots.filter((g, i) => i < POTS || g.key === opt.open)).map(potRow)), pots.length > POTS && !opt.all && h("button.btn.small.ff-more", { type: "button", onclick: () => { opt.all = true; draw(".ff-head"); } }, `Show all ${pots.length} pots`)] : h("div.load", h("p", "No stored flop fits all of these."), h("button.btn", { type: "button", onclick: () => { Object.assign(opt, { tex: [], does: [] }); draw(); } }, "Clear the filters")))),
      h("p.soft.small", `Often is 70% of the time or more, mostly checks 35% or less, big ${pct(0.7)} of the pot or more, small ${pct(0.45)} or less. The raiser is whoever raised last before the flop. How often it bets is known to about 5 points; which size it takes is less certain. A flop counts as often as it is dealt, and every pot counts alike. A reason is given only where it goes with the play on the other flops, too.`));
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return null;
}
