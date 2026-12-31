// Study, "Every turn card" on one stored flop: all cards by what they do to the board, for the whole range or for one hand. Figures and sentences: next-card.js.
//   go("study", {mode: "flops", next: flop id, line: "0.1.1", hand: combo or undefined, card, job: "bet" the raiser after a check | "lead" the big blind first to act | "answer" the big blind against a bet})
import { fill, h, pct } from "./util.js";
import { connect } from "./menu.js";
import { CLASS, COMBOS, SUITS, className, face, name, parse, pretty, prettyAll, rank, suit, symbol } from "./cards.js";
import { seatsOf } from "./model.js";
import { openFlop } from "./tree.js";
import { equity } from "./engine.js";
import { cardRow } from "./table.js";
import { mixFill, rangeGrid } from "./grid.js";
import { drillLink, members, seg, tutorLink } from "./study-kit.js";
import { cardsText } from "./study-parts.js";
import { styles } from "./range-style.js";
import { asked } from "./hands-report.js";
import { lineSpec } from "./study-line.js";
import { about, some } from "./flop-notes.js";
import { JOBS, askedOf, betOn, bySort, handOn, load, loadBB, listed, rangeSays, suitsLike } from "./next-card.js";

/** So many changes of a hand are told at first, those on most cards. */
const MOST = 3;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
let lastJob = "bet"; // what was looked at last in this visit
export async function show(el, opt, ctx, ix) {
  await styles();
  const x = ix.find((y) => y.id === opt.next && !y.live);
  const back = () => ctx.open("flops", x ? { id: x.id } : {});
  ctx.head({ title: "Every turn card", back: x ? prettyAll(parse(x.board)) : "Solved flops", onBack: back, tools: null });
  const sorry = (t, p, ...more) => (fill(el, h("div.load", h("h2", t), h("p", p), h("div.wrap", ...more, h("button.btn", { type: "button", onclick: back }, x ? "Back to the flop" : "All solved flops")))), null);
  if (!x) return sorry("That flop is not in the library", "Choose another one from the list.");
  let gone = false;
  fill(el, h("div.load", h("p", { role: "status" }, "Opening the turn cards")));
  let d, tree;
  try {
    [d, tree] = await Promise.all([load(x), openFlop(x.id)]);
  } catch (e) {
    if (gone) return null;
    return sorry("The turn cards did not arrive", e.newer || e.away ? e.message : connect("This page"), h("button.btn.main", { type: "button", onclick: () => show(el, opt, ctx, ix) }, "Try again"));
  }
  if (!d) {
    const other = await listed().then((l) => l.pots[x.match]?.map((b) => ix.find((y) => y.match === x.match && y.board === b)).find(Boolean), () => null);
    return sorry("No turn cards for this flop yet", "The flop is solved, but not every turn card behind it with all three bet sizes. Rather than guess, this page stays empty.", other && h("button.btn", { type: "button", onclick: () => ctx.open("flops", { next: other.id }) }, `See ${prettyAll(parse(other.board))}`));
  }
  const flop = parse(x.board);
  const [bb, raiser] = x.seats.map((s) => seatsOf(x)[s]);
  if (!JOBS[opt.job]) opt.job = lastJob;
  const like = suitsLike(flop);
  if (!d.lines.some((l) => l.key === opt.line)) {
    // The way through the flop that is taken most.
    const often = (l) => (l.steps[1] ? x.reply.mix[l.steps[1]] * (x.face?.[`0.${l.steps[1]}`]?.[1] ?? 0.5) : x.reply.mix[0]);
    opt.line = [...d.lines].sort((a, b) => often(b) - often(a))[0].key;
  }
  const box = h("div.fr.hr.nc");
  fill(el, box);

  /** What a hand wins against the hands the other player has at the end of the flop, on the flop and on every card; for an answer to a bet, against the hands that bet, and `before` is its average over the cards. */
  const shares = new Map();
  function sharesOf(line, combo) {
    const key = `${line.key} ${line.job} ${combo}`;
    if (!shares.has(key)) shares.set(key, (async () => {
      const v = await tree.node(line.steps.slice(0, -1));
      const theirs = v.reachAfter(line.steps.at(-1))[line.job === "bet" ? 0 : 1];
      const answer = line.job === "answer";
      const on = async (board, bets) => { const b = []; theirs.forEach((q, i) => { const w = bets ? q * (bets(i) ?? 0) : q; w > 0.002 && !COMBOS[i].some((c) => board.includes(c) || COMBOS[combo].includes(c)) && b.push([i, w]); }); return b.length ? (await equity({ a: [[combo, 1]], b, board: board.map(name).join("") })).equity : null; };
      const cards = line.cards.filter((o) => !COMBOS[combo].includes(o.c));
      const l = await Promise.all(cards.map((o) => on([...flop, o.c], answer && o.bets)));
      const got = l.filter((s) => s !== null);
      const before = answer ? got.reduce((a, b) => a + b, 0) / (got.length || 1) : await on(flop);
      return { before, share: new Map(cards.map((o, i) => [o.c, l[i] ?? before])) };
    })().catch((e) => (shares.delete(key), Promise.reject(e))));
    return shares.get(key);
  }

  let run = 0;
  /** Whose play on the turn is looked at. */
  const picker = () => seg([["bet", `${raiser} bets?`], ["lead", `${bb} first?`], ["answer", `${bb} against a bet`]], opt.job, (v) => { opt.job = lastJob = v; opt.card = undefined; opt.every = false; draw(); }, "Whose play on the turn");
  let bbs = null; // the big blind's side, fetched when it is asked for
  async function draw(look) {
    const id = ++run;
    const job = opt.job;
    if (job !== "bet" && !bbs) {
      if (!box.firstChild) fill(box, h("p.soft", { role: "status" }, "Opening the big blind's side"));
      try { bbs = await loadBB(x); } catch (e) { console.error(e); }
      if (gone || id !== run) return;
      if (!bbs) return fill(box, picker(), h("div.load", h("h3", `${bb}'s side did not arrive`), h("p", "Check your connection and try again."), h("button.btn", { type: "button", onclick: () => draw() }, "Try again")));
    }
    const J = JOBS[job];
    const PLAY = { bet: J.does, check: J.not, both: "does both" };
    const [foe, who] = job === "bet" ? [bb, raiser] : [raiser, bb];
    const plain = d.lines.find((l) => l.key === opt.line);
    const line = askedOf(plain, bbs?.get(opt.line), job);
    // The files speak of hands whose suits do the same; which of them really get here the flop says.
    const reach = (await tree.node(line.steps.slice(0, -1))).reachAfter(line.steps.at(-1))[job === "bet" ? 1 : 0];
    if (gone || id !== run) return;
    const held = (c) => reach[c] > 0.002 && line.cards.some((o) => o.known && o.at(c) !== null);
    if (opt.hand !== undefined && !held(opt.hand)) opt.hand = members(CLASS[opt.hand]).find(held);
    let one = null;
    let failed = false;
    if (opt.hand !== undefined) {
      try {
        const s = await sharesOf(line, opt.hand);
        one = handOn(line, opt.hand, flop, { who, foe, ...s });
      } catch (e) { console.error(e); failed = true; }
      if (gone || id !== run) return;
    }
    const says = rangeSays(line, { who, foe });
    const hand = one && prettyAll([...COMBOS[opt.hand]].reverse());
    const at = new Map((one?.cards || []).map((o) => [o.x.c, o]));
    const flopped = plain.bet ? `${raiser} bets ${plain.bet}% of the pot on the flop and ${bb} calls.` : "Both check the flop.";
    const story = job === "lead" ? `${flopped} ${bb} is first to act on the turn. Does ${bb} bet, or wait?` : job === "answer" ? `${flopped} ${bb} checks the turn and ${raiser} bets ${line.size}% of the pot, the bet it takes most here. Which hands go on?` : plain.bet ? `${who} bets ${line.bet}% of the pot on the flop, ${foe} calls and then checks the turn. Does ${who} bet again?` : `Both check the flop, and ${foe} checks the turn again. Does ${who} bet now?`;

    const never = job === "answer" ? `${foe} hardly ever makes this bet` : `${foe} hardly ever checks`;
    const tile = (o, l) => {
      const v = one ? at.get(o.c)?.bets ?? null : o.known ? o.bet : null;
      const say = v === null ? (one && COMBOS[opt.hand].includes(o.c) ? "in your hand" : never) : one ? PLAY[at.get(o.c).play] : `${J.does} ${some(v)}`;
      return h("button.nc-card", { type: "button", "data-c": name(o.c), "data-play": one && v !== null ? at.get(o.c).play : undefined, "aria-pressed": String(opt.card === name(o.c)), "aria-label": `${l.map(pretty).join(" or ")}: ${say}`, onclick: () => { opt.card = opt.card === name(o.c) ? undefined : name(o.c); draw(`[data-c="${name(o.c)}"]`); } },
        h("b", face(o.c), l.map((c) => h("span", { class: `c-${SUITS[suit(c)]}` }, symbol(c)))), h("small.num", v === null ? "\u2013" : one ? (at.get(o.c).raises ? "raise" : { bet: J.do, check: J.dont, both: "both" }[at.get(o.c).play]) : about(v)), h("i", { style: { width: `${Math.round((v ?? 0) * 100)}%` } }));
    };
    /** Cards that differ only by a suit stand together, unless the hand in view has one of those suits. */
    const tiles = (cards) => {
      const by = new Map();
      for (const o of cards) {
        const v = one ? at.get(o.c)?.bets : 0;
        const key = `${rank(o.c)} ${like[suit(o.c)]} ${v}`;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(o);
      }
      return h("div.nc-cards", [...by.values()].map((l) => [l.find((o) => name(o.c) === opt.card) || l[0], l.map((o) => o.c)]).map(([o, l]) => tile(o, l)));
    };
    const groups = bySort(line).map((g) => {
      const l = g.cards.map((o) => at.get(o.c)).filter(Boolean);
      const bets = one ? l.filter((o) => o.play === "bet").length : 0;
      return h("section.nc-kind", { "data-kind": g.id }, h("div.nc-head", h("h4", g.name), h("span.num", one ? (l.length ? `${J.does}${job === "answer" ? "" : " on"} ${bets} of ${l.length}` : "") : g.bet === null ? "" : `${J.does} ${about(g.bet)}`)), tiles(g.cards));
    });

    const c = opt.card && line.cards.find((o) => name(o.c) === opt.card);
    const open = c && h("div.nc-open", { "aria-live": "polite" }, h("h4", pretty(c.c)),
      h("p", c.known ? `${who} ${J.does} ${job === "answer" ? "with " : ""}${some(c.bet)} of ${job === "lead" ? "all hands before anybody acts" : job === "answer" ? "its hands" : "all hands after a check"}.${job === "answer" && c.raise >= 0.025 ? ` It raises ${about(c.raise)}.` : ""}${one && at.has(c.c) ? ` ${hand} ${PLAY[at.get(c.c).play]}.` : ""}` : `${never} on this card, so there is nothing to say about ${who}'s play.`),
      h("p.soft.small.num", `${who}'s equity ${pct(c.eq)}, ${pct(line.eq)} before the card.${c.lead >= 0.025 ? ` ${foe} bets first ${about(c.lead)}.` : ""}`),
      h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { id: x.id, steps: [...line.steps, name(c.c), ...(job === "lead" ? [] : job === "answer" ? [0, bbs.get(opt.line).size] : [0])], ...(opt.hand !== undefined && { combo: opt.hand }) }) }, "Walk through this turn"), job !== "lead" && drillLink(lineSpec({ match: x.match, line: plain.key, street: 2, side: job, who: raiser, foe: bb, flop: x.board, card: name(c.c) }), `Practise this card as ${who}`), h("small.soft", "Solved on this device, which takes some seconds."));

    const handPart = () => {
      if (failed) return h("p.soft", "The figures of this hand could not be worked out. ", h("button.btn.small", { type: "button", onclick: () => draw() }, "Try again"));
      if (!one) return h("p.soft", `Pick a hand in the chart to see on which cards ${who} ${job === "answer" ? "goes on with it" : "bets it"}, and where that changes.`);
      const usual = one.usual === "both" ? `${hand} has no single answer on the turn: it depends on the card.` : `${hand} ${PLAY[one.usual]} on most turn cards.`;
      const all = one.cards.length;
      const word = (g) => `${cap(PLAY[g.play])} on ${prettyAll(g.cards.map((o) => o.x.c))}`;
      return [h("p.nc-lead", usual), h("p.soft.small.num", `Clearly ${J.does} on ${one.n.bet} of ${all} cards, clearly ${J.not} on ${one.n.check}, does both on ${one.n.both}.${job === "answer" && one.cards.some((o) => o.raises) ? ` Raises on ${prettyAll(one.cards.filter((o) => o.raises).slice(0, 8).map((o) => o.x.c))}${one.cards.filter((o) => o.raises).length > 8 ? " and others" : ""}.` : ""}`),
        one.changes.length ? h("ul", (opt.every ? one.changes : one.changes.slice(0, MOST)).map((g) => h("li", { "data-id": g.id, "data-play": g.play }, h("h4", word(g)), h("p", g.text), h("p.soft.small.num", g.figures))), one.changes.length > MOST && !opt.every && h("li", h("button.btn.small", { type: "button", onclick: () => { opt.every = true; draw(".nc-hand"); } }, `${one.changes.length - MOST} more`))) : h("p", one.n.both && one.usual !== "both" ? "No card turns that around. On some it does both, and there either is close." : "No card changes that clearly.")];
    };
    const suits = () => {
      if (opt.hand === undefined) return null;
      const seen = new Set();
      // Suits that cannot be told apart on this flop are shown once.
      const l = members(CLASS[opt.hand]).filter(held).filter((i) => { const k = i === opt.hand ? null : [...COMBOS[i]].reverse().map((q) => `${rank(q)}.${like[suit(q)]}`).sort().join() + (suit(COMBOS[i][0]) === suit(COMBOS[i][1])); const own = [...COMBOS[opt.hand]].reverse().map((q) => `${rank(q)}.${like[suit(q)]}`).sort().join() + (suit(COMBOS[opt.hand][0]) === suit(COMBOS[opt.hand][1])); if (k === null) return true; if (k === own || seen.has(k)) return false; seen.add(k); return true; });
      return l.length > 1 && h("div.wrap.nc-suits", { role: "group", "aria-label": `${className(CLASS[opt.hand])} by suit` }, l.map((i) => h("button.chip-btn", { type: "button", "aria-pressed": String(i === opt.hand), "aria-label": prettyAll([...COMBOS[i]].reverse()), onclick: () => { opt.hand = i; draw(".nc-suits [aria-pressed=true]"); } }, cardsText(i))));
    };
    const avg = (k) => { const l = members(k).filter(held).flatMap((i) => line.cards.map((o) => (o.known ? o.at(i) : null)).filter((v) => v !== null)); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
    const grid = rangeGrid({ picked: opt.hand === undefined ? undefined : CLASS[opt.hand], label: `${who}'s hands`, cells: (k) => { const v = avg(k); return v === null ? null : { fill: mixFill([1 - v, v], job === "answer" ? [{ t: "f" }, { t: "c" }] : [{ t: "x" }, { t: "b" }]), weight: 1, title: `${J.does} ${some(v)} over all turn cards` }; },
      onPick: (k) => { opt.hand = opt.hand !== undefined && CLASS[opt.hand] === k ? undefined : members(k).find(held); opt.every = false; draw(`.nc-chart [data-k="${k}"]`).then(() => opt.hand !== undefined && innerWidth <= 980 && box.querySelector(".nc-hand")?.scrollIntoView({ block: "start" })); } });

    const facts = () => asked({ kind: "topic", title: `The turn after ${prettyAll(flop)}: ${x.who}`, opener: one ? `What should I remember about ${hand} on the turn?` : "What should I learn about the turn cards on this flop?", facts: [`${x.who}, ${x.pot_type}, 100 bb, flop ${prettyAll(flop)}. ${story} ${who} ${J.does} ${some(betOn(line.cards))} over all turn cards.`,
      ...bySort(line).map((g) => `${g.name} (${prettyAll(g.cards.map((o) => o.c))}): ${g.bet === null ? "" : `${who} ${J.does} ${about(g.bet)}, `}equity ${pct(g.up + line.eq)}, ${pct(line.eq)} before.`), says.head, ...says.list.map((s) => `${s.head}: ${s.text} ${s.figures}`), ...(one ? [`${hand}: ${J.does} on ${one.n.bet}, ${J.not} on ${one.n.check}, both on ${one.n.both} cards.`, ...one.changes.map((g) => `${prettyAll(g.cards.map((o) => o.x.c))}: ${PLAY[g.play]}. ${g.text} ${g.figures}`)] : [])] }, [{ head: "The turn cards", text: says.head }, ...says.list]);
    fill(box, h("div.nc-top", h("span.baize", cardRow(flop)), h("div", h("h2", x.who), h("p.fr-say", story))),
      h("div.fr-bar.nc-bar", picker(), d.lines.length > 1 && seg(d.lines.map((l) => [l.key, l.bet ? `${l.bet}% called` : "Checked"]), line.key, (v) => { opt.line = v; opt.card = undefined; draw(); }, "What happened on the flop")),
      h("div.nc-main",
        h("section.nc-range.hr-says", h("h3", "Which cards are good for whom"), h("p.nc-lead", says.head)),
        says.list.length > 0 && h("section.nc-why.hr-says", h("h3", "Why, and what they do"), h("ul", says.list.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text), h("p.soft.small.num", s.figures))))),
        h("section.nc-all", { "data-job": job }, h("div.nc-head", h("h3", one ? `${hand} on every card` : `${who}'s whole range on every card`), one && h("button.btn.quiet.small", { type: "button", onclick: () => { opt.hand = undefined; draw(); } }, "Whole range")), h("p.soft.small", one ? { bet: `The bar shows how often it bets after ${foe} checks.`, lead: "The bar shows how often it bets before anybody else acts.", answer: "The bar shows how often it stays in, by a call or a raise." }[job] : `${{ bet: `How often ${who} bets after ${foe} checks; the rest is a check.`, lead: `How often ${who} bets first; the rest is a check.`, answer: `How often ${who} stays in, by a call or a raise; the rest is a fold.` }[job]} Tap a card for more.`, line.cards.some((o) => !o.known) && ` A dash: ${never} there.`), open, groups),
        h("section.nc-hand.hr-says", h("h3", "One hand"), suits(), handPart()),
        h("section.nc-chart", h("p.soft.small", job === "answer" ? "How often each hand stays in over all turn cards: green stays in, blue folds." : "How often each hand bets over all turn cards: red bets, green checks."), grid)),
      h("div.wrap", tutorLink(facts)),
      h("p.soft.small", "Every turn card here was solved in full, with three bet sizes, from the ranges the stored flop ends with. Shares are to the nearest 5%, all bet sizes count as one play, and one card alone can be off by more. How often one hand bets is known only roughly, so it is told as one play, the other or both. This page teaches; it grades nothing."));
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  await draw();
  return () => { gone = true; };
}
