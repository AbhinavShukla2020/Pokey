// Study, "What each hand does": what each kind of hand does on the flop, over all stored flops of a pot. The figures and the sentences come from hands.js.
import { fill, h } from "./util.js";
import { CLASS, COMBOS, flopLabel, prettyAll } from "./cards.js";
import { SHUT_SAY, actColor, seatsOf } from "./model.js";
import { openFlop } from "./tree.js";
import { cardRow } from "./table.js";
import { FACETS, drillLink, fitsFacets, seg, stack, tutorLink } from "./study-kit.js";
import { keepInMind, lineSpec } from "./study-line.js";
import { go } from "./app.js";
import { lateOwn } from "./trust.js";
import { FEW } from "./facing.js";
import { aiReady } from "./ai.js";
import { potsOf } from "./range-spots.js";
import { dealt, kindOn } from "./range-score.js";
import { styles } from "./range-style.js";
import { TRY, shutPot, wrongFrom } from "./menu.js";
import { POTS, handDrill, jobsOf, lessons, load, listSay, raisedAgain, sentences, table, verdict, where } from "./hands.js";


/** The button to Practice with what it deals, or the reason why there is none. `d`: handDrill() or seatDrill(). */
export const practise = (d, note) => h("div.hr-go", d.spec ? [h("button.btn.small.main", { type: "button", onclick: () => go("practice", { spec: d.spec }) }, "Practise this"), h("p.soft.small", h("b.num", `${d.n} flops. `), note)] : h("p.soft.small", d.say));

/** The way to Practice from a turn or river report: the same line and the same kind of card, from either chair. `o` as for lineSpec() in study-line.js, without `side`; `lesson`: what the report teaches about this card. */
export const practiseLine = ({ lesson, ...o }) => h("section.pl-do", { "aria-label": "Practise it" }, h("h3", "Practise it"),
  h("div.pl-sides", ["bet", "answer"].map((side) => { const s = lineSpec({ ...o, side }), me = side === "bet" ? o.who : o.foe; return h("div", h("h4", `You are ${me}`), h("p", s.blurb), h("p.soft", keepInMind({ ...o, side, lesson: side === "bet" || o.street > 2 ? lesson : undefined })), drillLink(s, `Practise as ${me}`)); })),
  h("p.soft.small", `${lateOwn(o.street === 2 ? "turn" : "open") ? "Practice marks each hand by its own solution, not by the averages here." : "These hands get no grade for now: you see what the solver does with each of them."} ${o.street > 2 ? "Turn and river are" : "The turn is"} solved on this device, so each hand takes some seconds to come.`));

const BET = [{ t: "x" }, { t: "b" }];
const ANSWER = [{ t: "f" }, { t: "c" }, { t: "r" }];
/** A share as it may be said: how often a hand mixes is known only roughly, so to the nearest twentieth. */
export const about = (x) => (x < 0.025 ? "<5%" : x > 0.975 ? ">95%" : `${Math.round(x * 20) * 5}%`);
const CALL = ANSWER.slice(0, 2);
/** What the tutor is told. Where nobody can answer, the sentences of the page stand there as the answer, so that the button never leads nowhere. */
export const asked = async (ctx, said) => ((await aiReady().catch(() => ({ ok: false }))).ok || !said.length ? ctx : { ...ctx, said: said.map((s) => `**${s.head}.** ${s.text}`).join("\n\n") });
const FIRST = 10; // flops listed until all are asked for

/** opt: {hands: true, match, job, kind, tex, all, down}. `ix`: every flop on hand; those solved on this device are left out. */
export async function show(el, opt, ctx, ix) {
  await styles();
  const pots = potsOf(ix.filter((x) => !x.live && POTS.includes(x.match) && x.root && x.reply));
  ctx.head({ title: "What each hand does", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  const sorry = (t, p, ...more) => (fill(el, h("div.load", h("h2", t), h("p", p), ...more)), null);
  if (!pots.length) return sorry("No solved flops yet", "This report needs stored flops of a raise that the big blind called.");
  const pot = pots.find((p) => p.match === opt.match) || pots[0];
  opt.match = pot.match;
  opt.tex ??= [];
  let figures;
  try {
    figures = await load();
  } catch (e) {
    return sorry("The figures did not arrive", e.away ? e.message : TRY, h("button.btn", { type: "button", onclick: () => show(el, opt, ctx, ix) }, "Try again"));
  }
  const jobs = jobsOf(pot.flops, figures);
  if (!jobs.length) return sorry("Too few flops for a report", `${pot.who} has fewer than ${FEW.all} flops to go by.`);
  const names = pot.flops[0].seats.map((s) => seatsOf(pot.flops[0])[s]);
  const pick = h("select.match-pick.fr-pot", { "aria-label": "Which pot" }, pots.map((p) => h("option", { value: p.match, selected: p === pot }, `${p.who}, ${p.pot_type}`)));
  pick.addEventListener("change", () => ctx.open("flops", { hands: true, match: pick.value, job: opt.job }));
  const box = h("div");
  fill(el, h("div.fr.hr", pick, box));

  let run = 0;
  /** Opens the flop with a hand of the kind picked, the one dealt most often. Without it where the file does not arrive: Study says why itself. */
  async function open(r, kind) {
    const id = ++run;
    let hand = {};
    try {
      const v = await (await openFlop(r.x.id)).node(r.steps);
      const w = dealt(v);
      let best = -1;
      for (const c of v.hands.keys()) if (kindOn(COMBOS[c], v.board) === kind && w[c] > (w[best] || 0)) best = c;
      if (best >= 0) hand = { k: CLASS[best], combo: best };
    } catch (e) {
      console.warn(e);
    }
    if (id === run && el.isConnected) ctx.open("flops", { id: r.x.id, steps: r.steps, ...hand });
  }

  const shut = shutPot(pot.match);
  function draw(look) {
    const job = jobs.find((j) => j.key === opt.job) || jobs[0];
    opt.job = job.key;
    const bet = job.key === "bet";
    const [who, foe] = bet || job.raised ? [names[1], names[0]] : [names[0], names[1]];
    const acts = bet ? BET : job.raised ? CALL : ANSWER;
    const mix = (o) => (bet ? [o.p, o.a] : job.raised ? [o.p, 1 - o.p] : [o.p, Math.max(0, 1 - o.p - o.a), o.a]);
    const main = bet ? "a" : "p";
    const figure = (o) => (bet ? `bets ${about(o.a)}` : `folds ${about(o.p)}`);
    const words = (o) => acts.map((a, i) => `${{ x: "check", b: "bet", f: "fold", c: job.raised ? "go on" : "call", r: "raise" }[a.t]} ${about(mix(o)[i])}`).join(", ");
    const rows = job.flops.filter((r) => fitsFacets(r.cards, opt.tex));
    const lines = table(rows);
    const said = sentences(lessons(job, rows, jobs), { who, foe, raised: job.raised, shut });
    const known = lines.filter((k) => k.n);
    // At first the kind of hand whose play depends most on the flop: there is the most to see.
    const kind = known.find((k) => k.id === opt.kind) || known.find((k) => k.id === said.find((s) => s.kind === "edge" || s.kind === "middle")?.ids[0]) || known[0];

    const jobsBar = seg(jobs.map((j) => [j.key, j.key === "bet" ? `${names[1]} bets` : j.raised ? `${j.name} raised` : j.name === "All-in" ? "vs all-in" : `vs ${j.name}`]), job.key, (v) => ((opt.job = v), (opt.all = false), draw()), "Which decision");
    const facets = h("div.facets", FACETS.map(([t, l]) => h("div.facet", h("span.soft", t), h("div.wrap", { role: "group", "aria-label": t }, l.map(([k, s, f]) => h("button.chip-btn", { type: "button", "data-k": k, "aria-pressed": String(opt.tex.includes(k)), onclick: () => { opt.tex = opt.tex.includes(k) ? opt.tex.filter((y) => y !== k) : [...opt.tex, k]; draw(`[data-k="${k}"]`); } }, s, h("small.num", ` ${job.flops.filter((r) => f(r.cards)).length}`)))))));
    const TAG = bet ? { pw: "A check is often a mistake", aw: "A bet is often a mistake", both: "Both are mostly right" } : { pw: "A fold is often a mistake", aw: "Going on is often a mistake", both: "Fold or not, mostly both right" };
    const kinds = h("div.hr-kinds", { role: "group", "aria-label": "Kinds of hands" }, lines.map((o) => (o.n
      ? h("button.hr-row", { type: "button", "data-kind": o.id, "aria-pressed": String(o === kind), "aria-label": `${o.name}: ${words(o)}${verdict(o) ? `. ${TAG[verdict(o)]}` : ""}`, onclick: () => { opt.kind = o.id; opt.all = false; draw(".hr-list"); } }, h("b", o.name), h("small", { class: verdict(o) }, TAG[verdict(o)] || "Depends on the hand"), stack(mix(o), acts, words(o)), h("span.num", figure(o)))
      : h("button.hr-row", { type: "button", disabled: true }, h("b", o.name), h("small", "Too few flops with such hands")))));
    const key = h("p.hr-key", acts.map((a) => h("span", h("i", { style: { background: actColor(a, acts) } }), { x: "Check", b: "Bet, any size", f: "Fold", c: job.raised ? "Go on" : "Call", r: "Raise" }[a.t])));
    const early = wrongFrom(pot.match) > 0;
    const basis = `${opt.tex.length ? `${rows.length} of the ${job.flops.length}` : job.flops.length} solved flops${bet ? "" : ` on which ${names[1]} really bets this size${job.raised ? ` and ${names[0]} really raises it` : ""}`}, each counted as often as such flops are dealt. How often a hand mixes is known only roughly, so shares are to the nearest 5%. ${shut ? SHUT_SAY : `A mistake is what Practice would mark as one${early ? "; in this pot a play the solver seldom makes needs a large loss for that" : ""}.`} Bet sizes are not graded.${job.raised ? ` The solution holds one size of raise, and ${raisedAgain(job) ? "after it only all-in" : "no raise after it, so going on is a call"}.` : ""}`;

    const list = () => {
      if (!kind) return null;
      const l = rows.filter((r) => r.by[kind.id]).sort((a, b) => (opt.down ? 1 : -1) * (a.by[kind.id][main] - b.by[kind.id][main]));
      const at = where(rows, kind.id, main);
      const verb = bet ? "bet" : "fold";
      const cap = listSay([kind.id]).replace(/^./, (c) => c.toUpperCase());
      const more = l.length > FIRST && !opt.all;
      return h("section.hr-list", h("div.fr-bar", h("h3", `${kind.name}, flop by flop`), seg([[false, `${bet ? "Bet" : "Fold"} most`], [true, `${bet ? "Bet" : "Fold"} least`]], !!opt.down, (v) => ((opt.down = v), draw()), "Order")),
        h("p", at ? `${cap} ${verb} ${at.more ? "more" : "less"} on ${at.key === "dry" ? "flops that are neither paired nor connected" : `${at.name.toLowerCase()} flops`} than on the others.` : opt.tex.length ? "Tap a flop to see it with such a hand." : `No kind of flop stands out clearly for ${listSay([kind.id])}. Compare a flop at the top with one at the bottom.`),
        practise(handDrill(job, { match: pot.match, kind: kind.id, tex: opt.tex }), "Other hands come in between, often with another answer. We do not say which."),
        h("div.report", h("table", h("thead", h("tr", h("th", { scope: "col" }, "Flop"), h("th", { scope: "col", "aria-label": "Mix" }), h("th", { scope: "col" }, bet ? "Bets" : "Folds"), acts === ANSWER && h("th", { scope: "col" }, "Raises"))),
          h("tbody", l.slice(0, more ? FIRST : undefined).map((r) => h("tr", { onclick: () => open(r, kind.id) },
            h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(r.cards)} with such a hand`, onclick: (e) => (e.stopPropagation(), open(r, kind.id)) }, cardRow(r.cards, { small: true }), h("span.soft.small.wideonly", flopLabel(r.cards)))),
            h("td", stack(mix(r.by[kind.id]), acts, words(r.by[kind.id]))), h("td", about(r.by[kind.id][main])), acts === ANSWER && h("td", about(r.by[kind.id].a))))))),
        more && h("button.btn.small.hr-all", { type: "button", onclick: () => ((opt.all = true), draw()) }, `Show all ${l.length}`));
    };
    const facts = () => asked({ kind: "topic", title: `${who} by kind of hand: ${pot.who}, ${pot.pot_type}`, opener: "What should I learn from this about my own hands?", facts: [
      `${pot.who}, ${pot.pot_type}, 100 bb. ${bet ? `${foe} checks the flop and ${who} bets or checks` : `${who} answers ${job.raised ? `a raise of the ${job.name} bet` : `a bet of ${job.name}`}`}. ${basis}`,
      ...known.map((k) => `${k.name}: ${words(k)}.${verdict(k) ? ` ${TAG[verdict(k)]}.` : ""}`), ...said.map((s) => `${s.head}: ${s.text}`)] }, said);

    fill(box, h("div.fr-bar", jobsBar), h("p.fr-say", job.raised ? `${names[0]} checks, ${names[1]} bets ${job.name} of the pot and ${names[0]} raises. What does ${names[1]} do with each kind of hand?` : bet ? `${foe} checks. What does ${who} do with each kind of hand?` : `${who} checks and ${foe} bets ${job.name === "All-in" ? "all-in" : `${job.name} of the pot`}. What does ${who} do with each kind of hand?`), facets,
      rows.length < FEW.kind ? h("div.load", h("h3", rows.length ? "Too few flops for an average" : "No solved flop fits all of these"), h("button.btn", { type: "button", onclick: () => ((opt.tex = []), draw()) }, "Clear the filters"))
        : [h("div.hr-top", h("div", key, kinds), h("div.hr-says", said.length > 0 && [h("h3", "What the pattern teaches"), h("ul", said.map((s) => h("li", h("h4", s.head), h("p", s.text))))], h("p.soft.small", basis))), list()],
      h("div.wrap", !shut && h("button.btn.small", { type: "button", onclick: () => go("range", { match: pot.match, from: "study" }) }, "Practise the whole range"), !bet && !job.raised && h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { facing: true, match: pot.match, side: 0, size: job.key }) }, "All hands together"), known.length > 0 && tutorLink(facts)));
    if (look === ".hr-list") {
      const to = box.querySelector(look);
      if (to && to.getBoundingClientRect().top > innerHeight - 160) to.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      box.querySelector(`[data-kind="${kind.id}"]`)?.focus({ preventScroll: true });
    } else if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return () => void run++;
}
