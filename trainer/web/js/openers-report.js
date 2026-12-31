// Study, "Compare the seats": the same flop after a raise from an early or a late seat, side by side, and what changes over all flops that every seat has. Figures and sentences: openers.js.
import { fill, h, pct } from "./util.js";
import { flopLabel, prettyAll, rank } from "./cards.js";
import { seatsOf } from "./model.js";
import { cardRow } from "./table.js";
import { FACETS, fitsFacets, seg, stack, tutorLink } from "./study-kit.js";
import { FEW } from "./facing.js";
import { styles } from "./range-style.js";
import { about, asked, practise } from "./hands-report.js";
import { load, seatDrill } from "./hands.js";
import { SETS, average, findings, flopSay, kindsOn, oneFlop, sentences, sharedBy } from "./openers.js";
import { TRY } from "./menu.js";

const ACTS = [{ t: "x" }, { t: "b" }];
const FIRST = 10;
const height = (r) => [...r.cards].map(rank).sort((a, b) => b - a).reduce((t, x) => t * 13 + x, 0);

/** opt: {seats: true, match (where Back leads), two, tex, board, sort: "more" | "less" | "board", all} */
export async function show(el, opt, ctx, ix) {
  await styles();
  ctx.head({ title: "Compare the seats", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  const sorry = (t, p, ...more) => (fill(el, h("div.load", h("h2", t), h("p", p), ...more)), null);
  let data;
  try {
    data = await load();
  } catch (e) {
    return sorry("The figures did not arrive", e.away ? e.message : TRY, h("button.btn", { type: "button", onclick: () => show(el, opt, ctx, ix) }, "Try again"));
  }
  const sets = SETS.map((pots) => sharedBy(ix, data, pots));
  if (sets[1].length < FEW.all) return sorry("Too few flops for a comparison", "It needs the same flops solved for raises from different seats.");
  opt.tex ??= [];
  opt.sort ??= "more";
  if (sets[0].length < FEW.all) opt.two = true;
  const box = h("div.fr.hr.os");
  fill(el, box);

  function draw(look) {
    const all = sets[opt.two ? 1 : 0];
    const names = all[0].seats.map(({ x }) => seatsOf(x)[x.seats[1]]);
    const [a, z] = [names[0], names.at(-1)];
    const rows = all.filter((r) => fitsFacets(r.cards, opt.tex));
    const part = opt.tex.length > 0;
    const enough = rows.length >= (part ? FEW.kind : FEW.all);
    const said = sentences(findings(rows, part), a, z, rows.length);
    const which = sets[0].length >= FEW.all && seg([[false, `All four seats (${sets[0].length})`], [true, `${a} and ${z} (${sets[1].length})`]], !!opt.two, (v) => (Object.assign(opt, { two: v, all: false }), draw()), "Which seats");
    const facets = h("div.facets", FACETS.map(([t, l]) => h("div.facet", h("span.soft", t), h("div.wrap", { role: "group", "aria-label": t }, l.map(([k, s, f]) => h("button.chip-btn", { type: "button", "data-k": k, "aria-pressed": String(opt.tex.includes(k)), onclick: () => { opt.tex = opt.tex.includes(k) ? opt.tex.filter((y) => y !== k) : [...opt.tex, k]; draw(`[data-k="${k}"]`); } }, s, h("small.num", ` ${all.filter((r) => f(r.cards)).length}`)))))));

    /** One line a seat: strong hands on both sides, equity, betting. `l`: {mine, foe, eq, bet} for each seat. */
    const table = (l, open) => h("div.report.os-table", h("table", h("thead", h("tr", ["Raise from", "Strong", "BB strong", "Equity", "Bets", ""].map((t, i) => h("th", { scope: "col", class: i === 5 ? "wideonly" : "", "aria-label": i === 5 ? "Check or bet" : undefined }, t)))),
      h("tbody", l.map((s, i) => h("tr", { class: open ? "" : "still", onclick: open && (() => open(i)) }, h("td", open ? h("button.rowlink", { type: "button", "aria-label": `Open this flop after a raise from ${names[i]}`, onclick: (e) => (e.stopPropagation(), open(i)) }, h("b", names[i])) : h("b", names[i])),
        h("td", pct(s.mine)), h("td", pct(s.foe)), h("td", pct(s.eq)), h("td", about(s.bet)), h("td.wideonly", stack([1 - s.bet, s.bet], ACTS, `${names[i]} checks ${about(1 - s.bet)}, bets ${about(s.bet)}`)))))));
    const pattern = () => h("div.hr-top", h("div", table(names.map((_, i) => average(rows, i))), h("p.soft.small", "Strong is a good top pair or better, as a share of all hands the player can hold on the flop. Equity and bets are the raiser's, after BB checks."),
    ), h("div.hr-says", said.length > 0 && [h("h3", "What the pattern teaches"), h("ul", said.map((s) => h("li", h("h4", s.head), h("p", s.text))))],
      h("p.soft.small", `${rows.length === all.length ? "" : `${rows.length} of the `}${all.length} flops that are solved for ${opt.two ? "both seats" : "all four seats"}. Only the same flops are compared, each counted as often as it is dealt. BB called every raise. How often a player bets is known only roughly, so it is shown to the nearest 5%, and bet sizes are not graded.`)));

    const gap = (r) => r.seats[0].bet - r.seats.at(-1).bet;
    const list = [...rows].sort(opt.sort === "board" ? (p, q) => height(q) - height(p) : opt.sort === "less" ? (p, q) => gap(p) - gap(q) : (p, q) => gap(q) - gap(p));
    // At first a flop where being further ahead and betting more go together: there the reason is plain to see.
    const plain = (r) => { const o = oneFlop(r); return o.eq > 0 && o.bet > 0; };
    const one = rows.find((r) => r.board === opt.board) || list.find(plain) || list[0];
    const single = () => {
      const kinds = kindsOn(one);
      return h("section.os-one", h("div.os-flop", h("span.baize", cardRow(one.cards)), h("div", h("h3", `${a} or ${z} on this flop`), h("p", flopSay(one, a, z)))),
        table(one.seats, (i) => ctx.open("flops", { id: one.seats[i].x.id, steps: [0] })),
        kinds.length > 0 && [h("h4", "Which hands change"), h("div.report.os-kinds", h("table", h("thead", h("tr", h("th", { scope: "col" }, "Bets with"), names.map((n) => h("th", { scope: "col" }, n)))),
          h("tbody", kinds.map((k) => h("tr.still", h("td", k.name, k.either && h("small.soft", "Both are mostly right")), k.bets.map((b) => h("td", b === null ? "" : about(b)))))))),
        kinds.some((k) => k.either) && h("p.soft.small", "Where a bet and a check are mostly both right, the change is a habit of the solver and nothing to learn by heart.")],
        !kinds.length && h("p.soft", `No common kind of hand is played very differently by ${a} and ${z} here.`));
    };
    const more = list.length > FIRST && !opt.all;
    const picks = h("section.os-list", h("div.fr-bar", h("h3", "Flop by flop"), seg([["more", `${a} bets more`], ["less", `${z} bets more`], ["board", "High cards"]], opt.sort, (v) => (Object.assign(opt, { sort: v }), draw()), "Order")),
      h("div.report", h("table", h("thead", h("tr", h("th", { scope: "col" }, "Flop"), names.map((n, i) => h("th", { scope: "col", class: i && i < names.length - 1 ? "wideonly" : "" }, `${n} bets`)), h("th.wideonly", { scope: "col" }, `${a} equity`), h("th.wideonly", { scope: "col" }, `${z} equity`))),
        h("tbody", list.slice(0, more ? FIRST : undefined).map((r) => {
          const pickIt = () => ((opt.board = r.board), draw(".os-one"));
          return h("tr", { "aria-selected": String(r === one), onclick: pickIt }, h("td", h("button.rowlink", { type: "button", "aria-label": `Compare the seats on ${prettyAll(r.cards)}`, "aria-pressed": String(r === one), onclick: (e) => (e.stopPropagation(), pickIt()) }, cardRow(r.cards, { small: true }), h("span.soft.small.wideonly", flopLabel(r.cards)))),
            r.seats.map((s, i) => h("td", { class: i && i < names.length - 1 ? "wideonly" : "" }, about(s.bet))), h("td.wideonly", pct(r.seats[0].eq)), h("td.wideonly", pct(r.seats.at(-1).eq)));
        })))),
      more && h("button.btn.small.hr-all", { type: "button", onclick: () => ((opt.all = true), draw()) }, `Show all ${list.length}`));
    const facts = () => asked({ kind: "topic", title: `The same flop after a raise from ${a} or ${z}`, opener: `How should my plan on the flop change when the raise came from ${a} and not from ${z}?`, facts: [
      `Single raised pots, 100 bb, BB called. ${rows.length} flops, the same for every seat${part ? `, only: ${FACETS.flatMap(([, l]) => l).filter(([k]) => opt.tex.includes(k)).map(([, s]) => s.toLowerCase()).join(", ")}` : ""}. Strong means a good top pair or better.`,
      ...(enough ? names.map((n, i) => { const v = average(rows, i); return `${n}: strong ${pct(v.mine)}, BB strong ${pct(v.foe)}, equity ${pct(v.eq)}, bets ${about(v.bet)} after a check.`; }) : []), ...said.map((s) => `${s.head}: ${s.text}`),
      ...(one ? [`On ${prettyAll(one.cards)}: ${one.seats.map((s, i) => `${names[i]} strong ${pct(s.mine)}, BB strong ${pct(s.foe)}, equity ${pct(s.eq)}, bets ${about(s.bet)}`).join("; ")}. ${flopSay(one, a, z)}`] : [])] }, [...said, ...(one ? [{ head: `On ${prettyAll(one.cards)}`, text: flopSay(one, a, z) }] : [])]);

    fill(box, h("div.fr-bar", which), h("p.fr-say", "Someone raises, BB calls. How much does it matter where the raise came from?"), facets,
      !rows.length ? h("div.load", h("h3", "No flop fits all of these"), h("button.btn", { type: "button", onclick: () => ((opt.tex = []), draw()) }, "Clear the filters"))
        : [enough ? pattern() : h("p.soft", `Only ${rows.length} such ${rows.length === 1 ? "flop" : "flops"}: too few for an average.`), single(), picks],
      rows.length > 0 && h("section.os-go", h("h3", "Notice the seat"), h("p", "You are the big blind and face a bet. The same flops come back after a raise from another seat."),
        practise(seatDrill(rows, data, { tex: opt.tex }), "Sometimes the seat changes how your hand plays, sometimes not. We do not say when.")),
      h("div.wrap", tutorLink(facts)));
    if (look === ".os-one") {
      const to = box.querySelector(look);
      if (to.getBoundingClientRect().top < 0) to.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      box.querySelector('.os-list [aria-pressed="true"]')?.focus({ preventScroll: true });
    } else if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return null;
}
