// Study, "Kinds of board": on which kinds of flop the raiser bets, over all pots where the raiser has the same part. Figures: boards.js; sentences: patterns() in flop-find.js.
import { fill, h, sum } from "./util.js";
import { seg, stack, tutorLink } from "./study-kit.js";
import { styles } from "./range-style.js";
import { asked } from "./hands-report.js";
import { about, carefulOf } from "./flop-notes.js";
import { knownOf, load } from "./flop-why.js";
import { patterns, rowsOf } from "./flop-find.js";
import { FLOPS, LEAST, groupsOf, kindsIn } from "./boards.js";

const ACTS = [{ t: "x" }, { t: "b" }];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const flops = (n) => `${n} flop${n === 1 ? "" : "s"}`;

/** opt: {boards: true, match (where Back leads, and which group stands there first), group, kind}. `ix`: every flop on hand; those solved on this device are left out. */
export async function show(el, opt, ctx, ix) {
  await styles();
  ctx.head({ title: "Kinds of board", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  const rows = rowsOf(ix), groups = groupsOf(rows);
  if (!groups.length) return fill(el, h("div.load", h("h2", "Too few flops for this report"), h("p", `It needs several pots with at least ${FLOPS} solved flops each.`))), null;
  const box = h("div.fr.hr.kb");
  fill(el, box);
  let known; // why a pattern is there is said once its figures are here
  load().then((d) => { known = knownOf(rows, d); if (box.isConnected) draw(); }, () => {});

  function draw(look) {
    const g = groups.find((y) => y.id === opt.group) || groups.find((y) => [...y.pots, ...y.thin].some((q) => q.x.match === opt.match)) || groups[0];
    opt.group = g.id;
    const all = kindsIn(g), who = cap(g.who);
    const said = patterns(g.pots.flatMap((q) => q.rows), { least: LEAST }, known);
    const span = (k) => (about(k.lo) === about(k.hi) ? "The same in every pot" : `${about(k.lo)} to ${about(k.hi)} by pot`);
    const row = (k) => {
      const open = opt.kind === k.key;
      const some = k.pots.filter((q) => !q.few);
      return h("section.ff-pot", h("button.ff-head", { type: "button", "data-kind": k.key || "any", "aria-expanded": String(open), onclick: () => { opt.kind = open ? undefined : k.key; draw(`[data-kind="${k.key || "any"}"]`); } },
        h("b", k.name), h("span.num", k.f === null ? "too few" : about(k.f)), k.f !== null && stack([1 - k.f, k.f], ACTS, `Bets ${about(k.f)}`),
        h("small.num", k.f === null ? `Only ${some.length} of ${k.pots.length} pots have ${LEAST} such flops.` : [span(k), k.folds !== null && `${about(k.folds)} fold to a bet`, `${flops(sum(some.map((q) => q.n)))} in ${k.of < k.pots.length ? `${k.of} of ` : ""}${k.pots.length} pots`].filter(Boolean).join(". "))),
      open && h("div.kb-pots", k.pots.map((q) => h("button.kb-pot", { type: "button", "aria-label": `${q.x.who}: open these flops`, onclick: () => ctx.open("flops", { match: q.x.match, tex: k.key ? [k.key] : [], side: g.p }) },
        h("b", q.x.who), h("span.soft.num", flops(q.n)), q.few ? h("span.soft.kb-few", "too few") : [stack([1 - q.f, q.f], ACTS, `${q.by} bets ${about(q.f)}`), h("span.num", about(q.f))]))));
    };
    const sizes = g.pots.map((q) => q.rows.length), careful = carefulOf(g.pots[0].x);
    const rest = g.thin.length;
    const facts = () => asked({ kind: "topic", title: `${g.title}: which flops are bet`, opener: "What should I remember about these pots?", facts: [`${g.title}, 100 bb. Averages over ${g.pots.map((q) => `${q.x.who} (${q.rows.length} flops)`).join(", ")}. Pots count alike. Nothing here is graded.`,
      ...all.flatMap((t) => t.kinds).map((k) => `${k.name}: ${k.f === null ? "too few flops, no figure" : `bets ${about(k.f)}, ${span(k)}${k.folds === null ? "" : `; the other player folds ${about(k.folds)} to the usual bet`}`}.`), ...said.map((s) => `${s.head}: ${s.text} ${s.figures}`), ...(careful ? [careful] : [])] }, said.map((s) => ({ head: s.head, text: s.text })));
    fill(box, h("div.fr-bar", seg(groups.map((y) => [y.id, y.name]), g.id, (v) => (Object.assign(opt, { group: v, kind: undefined }), draw()), "Which pots")),
      h("p.fr-say", `${g.title}. How often ${g.who} bets the flop${g.p ? " after a check" : ""}. Tap a line to see each pot.`),
      said.length > 0 && h("section.hr-says", h("h3", "What the pattern teaches"), h("ul", said.map((s) => h("li", h("h4", s.head.replace("The raiser", who)), h("p", s.text), h("p.soft.small.num", s.figures), s.why.length > 0 && h("div.ff-why", h("b", "Why"), s.why.map((w) => h("p", w.text.replace("The raiser", who).replace("the raiser", g.who)))))))),
      all.map((t) => h("section", t.title && h("h3", t.title), h("div.hr-kinds", t.kinds.map(row)))),
      h("p.soft.small", `${g.pots.length} pots with ${Math.min(...sizes)} to ${Math.max(...sizes)} solved flops each. A pot counts in a line from ${LEAST} such flops on: with fewer, the average was too often wrong by 10 points or more when we checked it on the pots with many flops.${rest ? ` ${rest === 1 ? "One more pot has" : `${rest} more pots have`} fewer than ${FLOPS} flops, too few for this page: ${[...new Set(g.thin.map((q) => q.x.who + (q.x.note ? ` (${q.x.note})` : "")))].join(", ")}.` : ""} The figures are to the nearest 5%, and nothing here is graded.`),
      careful && h("p.soft.small", careful), h("div.wrap", h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { find: true, pot: g.pots[0].x.pot_type, tex: opt.kind ? [opt.kind] : [] }) }, "Find a pattern"), tutorLink(facts)));
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return null;
}
