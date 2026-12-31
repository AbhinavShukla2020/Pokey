// Study, "Turn cards": on which turn cards the raiser bets again, over the solved flops of a pot. The figures and the sentences come from turns.js.
import { fill, h, pct } from "./util.js";
import { TRY } from "./menu.js";
import { RANKS, SUITS, prettyAll, rank, suit, symbol, name as cardName, pretty } from "./cards.js";
import { actColor, seatsOf } from "./model.js";
import { mixFill } from "./grid.js";
import { cardRow } from "./table.js";
import { seg, stack, tutorLink } from "./study-kit.js";
import { FEW } from "./facing.js";
import { potsOf } from "./range-spots.js";
import { styles } from "./range-style.js";
import { POTS } from "./hands.js";
import { about, asked, practiseLine } from "./hands-report.js";
import { CARDS, cardsFor, listed, load, sentences } from "./turns.js";

const BETS = [{ t: "x" }, { t: "b", to: 1 }, { t: "b", to: 2 }, { t: "b", to: 3 }];
const NAMES = ["Check", "50%", "100%", "150%"];
const ANSWER = [{ t: "f" }, { t: "c" }, { t: "r" }];
const points = (x) => { const n = Math.round(x * 100); return n ? `${n > 0 ? "+" : "\u2212"}${Math.abs(n)}` : "0"; };
const SHOWN = 10;
const flopsSay = (n) => `${n} flop${n === 1 ? "" : "s"}`;

/** opt: {turns: true, match, line, kind, flop}. `ix`: every flop on hand. */
export async function show(el, opt, ctx, ix) {
  await styles();
  ctx.head({ title: "Turn cards", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  const sorry = (t, p, ...more) => (fill(el, h("div.load", h("h2", t), h("p", p), ...more)), null);
  const pots = potsOf(ix.filter((x) => !x.live && POTS.includes(x.match)));
  let have, pot, d;
  try {
    have = (await listed()).pots;
    pot = pots.find((p) => p.match === opt.match) || pots.find((p) => have[p.match]);
    if (!pot) return sorry("No solved turns yet", "This report needs solved flops with every turn card.");
    d = have[pot.match] ? await load(pot.match, pot.flops) : null;
  } catch (e) {
    return sorry("The figures did not arrive", e.away ? e.message : TRY, h("button.btn", { type: "button", onclick: () => show(el, opt, ctx, ix) }, "Try again"));
  }
  opt.match = pot.match;
  const lines = d?.lines || [];
  const pick = h("select.match-pick.fr-pot", { "aria-label": "Which pot" }, pots.map((p) => h("option", { value: p.match, selected: p === pot }, `${p.who}, ${p.pot_type}${have[p.match] ? "" : " (no turns yet)"}`)));
  pick.addEventListener("change", () => ctx.open("flops", { turns: true, match: pick.value, line: opt.line }));
  const box = h("div");
  fill(el, h("div.fr.hr.tr", pick, box));
  if (!lines.length) {
    const other = pots.find((p) => p !== pot && have[p.match]);
    fill(box, h("div.load", h("h2", "No turns solved for this pot yet"), h("p", `${have[pot.match] ? "Its flops have been solved again since their turns were" : "Its flops are solved, but not all turn cards behind them"}. Rather than guess from another pot, this page stays empty.`), other && h("button.btn", { type: "button", onclick: () => ctx.open("flops", { turns: true, match: other.match }) }, `See ${other.who}`)));
    return null;
  }
  const [foe, who] = pot.flops[0].seats.map((s) => seatsOf(pot.flops[0])[s]);

  function draw(look) {
    const line = lines.find((l) => l.key === opt.line) || lines[0];
    opt.line = line.key;
    const again = line.bet > 0;
    const all = line.all;
    const enough = !!all;
    const rows = CARDS.map(([id, name]) => ({ id, name, o: line.kinds[id], n: line.flops.filter((r) => r.rows[id]).length }));
    const kind = rows.find((k) => k.id === opt.kind && k.o)?.id || "";
    opt.kind = kind;
    const now = kind ? rows.find((k) => k.id === kind).o : all;
    const said = sentences(line.lessons, { who, foe, again });
    const say = !again ? `${foe} checks the flop and ${who} checks back. On the turn ${foe} checks again: does ${who} bet now?` : `${who} bets ${line.bet}% of the pot on the flop and ${foe} calls. ${foe} checks the turn: does ${who} bet again?`;
    const words = (mix) => mix.map((x, i) => `${i ? `bet ${NAMES[i]}` : "check"} ${about(x)}`).join(", ");

    const bar = h("div.fr-bar", seg(lines.map((l) => [l.key, l.bet ? `${l.bet}% called` : "Checked through"]), line.key, (v) => ((opt.line = v), (opt.kind = ""), (opt.flop = undefined), draw()), "What happened on the flop"));
    const key = h("p.hr-key", BETS.map((a, i) => h("span", h("i", { style: { background: actColor(a, BETS) } }), i ? `Bet ${NAMES[i]}` : "Check")));
    const row = (id, name, o, n) => (o ? h("button.hr-row.tr-row", { type: "button", "data-kind": id, "aria-pressed": String(kind === id), "aria-label": `${name}: ${words(o.mix)}; ${who}'s equity ${points(o.up)} points`, onclick: () => { opt.kind = id; draw(`.tr-row[data-kind="${id}"]`); } },
      h("b", name), h("small", `${o.cards} cards on ${flopsSay(o.flops)}`), stack(o.mix, BETS, words(o.mix)), h("span.num", `bets ${about(o.bet)}`), h("small.num.tr-eq", `equity ${points(o.up)}`))
      : h("button.hr-row.tr-row", { type: "button", disabled: true }, h("b", name), h("small", n ? `Only on ${flopsSay(n)}: too few for an average` : "Not on these flops")));
    const kinds = h("div.hr-kinds", { role: "group", "aria-label": "Kinds of turn cards" }, row("", "All turn cards", all), rows.map((k) => row(k.id, k.name, k.o, k.n)));
    const left = line.of - line.flops.length;
    const basis = `${line.flops.length} flops, each with all 49 turn cards solved. Flops and cards count as often as they are dealt.${left ? ` On ${left === 1 ? "one other flop" : `${left} other flops`} of the ${line.of} this way to the turn is too rare.` : ""}${line.flops.length < 12 ? " So few flops are a rough guide to the others." : ""} Not every flop has every kind of card, so do not hold two rows against each other: the sentences compare cards of the same flop. Shares are to the nearest 5%; one card alone can be off by more, and which size a hand takes is the least certain. Equity is how many points the card moves ${who}'s average share, against both ranges at the end of the flop. A straight card is one that opens at least two ways to a straight; the first kind that fits a card counts.`;

    const part = () => {
      const title = kind ? CARDS.find(([k]) => k === kind)[1] : "All turn cards";
      const sizes = h("div.report", h("table", h("thead", h("tr", h("th", { scope: "col" }, "Bet"), h("th", { scope: "col" }, `${who} takes it`), h("th", { scope: "col", "aria-label": "Answer" }), h("th", { scope: "col" }, "Fold"), h("th", { scope: "col" }, "Call"), h("th", { scope: "col" }, "Raise"))),
        h("tbody", now.ans.map((a, i) => h("tr.still", h("td", h("b", NAMES[i + 1]), a && h("small", flopsSay(a.n))), h("td", about(now.mix[i + 1])), a ? [h("td", stack([a.f, a.c, a.r], ANSWER, `Fold ${about(a.f)}, call ${about(a.c)}, raise ${about(a.r)}`)), h("td", about(a.f)), h("td", about(a.c)), h("td", about(a.r))] : h("td.soft", { colspan: 4 }, "Bet on too few flops to say"))))));
      const known = now.hands.filter((k) => k.n && k.w >= 0.005);
      const hands = h("div.tr-hands", known.map((k) => h("div.hr-row", h("b", k.name), h("small", `${pct(k.w)} of ${who}'s hands, ${flopsSay(k.n)}`), stack([1 - k.a, k.a], [{ t: "x" }, { t: "b" }], `Bet ${about(k.a)}`), h("span.num", `bets ${about(k.a)}`))));
      const l = line.flops.map((r) => ({ r, o: r.rows[kind] })).filter((x) => x.o).sort((a, b) => b.o.bet - a.o.bet);
      const at = l.find((x) => x.r.board === opt.flop) || l[0];
      opt.flop = at.r.board;
      // The first ones and the one that is open; the rest on demand.
      const some = opt.every || l.length <= SHOWN + 3 ? l : l.filter((x, i) => i < SHOWN || x === at);
      const list = h(`div.report.tr-list${some.length > SHOWN + 3 ? ".tr-long" : ""}`, h("table", h("thead", h("tr", h("th", { scope: "col" }, "Flop"), h("th", { scope: "col", "aria-label": "Mix" }), h("th", { scope: "col" }, "Bets"), h("th", { scope: "col" }, "Cards"))),
        h("tbody", some.map(({ r, o }) => h("tr", { "aria-selected": String(r === at.r), onclick: () => ((opt.flop = r.board), draw(`[data-flop="${r.board}"]`)) },
          h("td", h("button.rowlink", { type: "button", "data-flop": r.board, "aria-pressed": String(r === at.r), "aria-label": `Turn cards on ${prettyAll(r.cards)}`, onclick: (e) => (e.stopPropagation(), (opt.flop = r.board), draw(`[data-flop="${r.board}"]`)) }, cardRow(r.cards, { small: true }))),
          h("td", stack(o.mix, BETS, words(o.mix))), h("td", about(o.bet)), h("td", String(o.n)))))),
        some.length < l.length && h("button.btn.tr-every", { type: "button", onclick: () => ((opt.every = true), draw(`[data-flop="${l[SHOWN].r.board}"]`)) }, `Show all ${l.length} flops`));
      return [h("h3", title), h("div.fr-top", h("div", h("h4", `What ${foe} answers`), sizes, now.lead >= 0.025 && h("p.soft.small", `Before that ${foe} bets first ${about(now.lead)} of the time, instead of checking.`), h("h4", `Which hands ${again ? "bet again" : "bet"}`), hands),
        h("div", h("h4", "Flop by flop"), list, grid(at.r, line)))];
    };
    /** All cards of one flop; they come in a file of their own. */
    const grid = (r) => {
      const el = h("section.tr-grid", h("h4", `Every turn card on ${prettyAll(r.cards)}`), h("p.soft.small", "Loading the cards"));
      const show = () => cardsFor(d, r.board).then((x) => fill(el, el.firstChild, cells(r, x[line.key])), () => fill(el, el.firstChild, h("p.soft.small", "The cards did not arrive. "), h("button.btn.small", { type: "button", onclick: show }, "Try again")));
      show();
      return el;
    };
    const cells = (r, cards) => {
      const to = new Map(cards.flatMap((x) => like(x, r.cards).map((c) => [c, x])));
      return [h("div.runs", { role: "group", "aria-label": "Every turn card", "data-look": "mix" }, [3, 2, 1, 0].flatMap((s) => Array.from({ length: 13 }, (_, i) => {
        const c = (12 - i) * 4 + s;
        const x = to.get(c);
        const b = h("button.run", { type: "button", class: `c-${SUITS[s]}${x?.known ? " filled" : ""}${x && kind && x.kind !== kind ? " tr-off" : ""}`, disabled: !x, "aria-label": x ? `${pretty(c)}: ${x.known ? words(x.mix) : `${foe} hardly ever checks`}` : pretty(c), onclick: () => ctx.open("flops", { id: r.id, steps: [...line.steps, cardName(c), 0] }) },
          h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c))), h("small.num", x?.known ? about(1 - x.mix[0]) : ""));
        if (x?.known) b.style.setProperty("--fill", mixFill(x.mix, BETS));
        return b;
      }))), h("p.soft.small", `How often ${who} bets after a check. Tap a card to walk through that turn: it is solved on this device, which takes a few seconds.`)];
    };
    const facts = () => asked({ kind: "topic", title: `${who} on the turn: ${pot.who}, ${pot.pot_type}`, opener: "What should I learn from this about betting the turn?", facts: [`${pot.who}, ${pot.pot_type}, 100 bb. ${say} ${basis}`,
      ...[["", "All turn cards", all], ...rows.map((k) => [k.id, k.name, k.o])].filter(([, , o]) => o).map(([, n, o]) => `${n}: ${words(o.mix)}; ${who}'s equity ${points(o.up)} points; ${foe} bets first ${about(o.lead)}. ${o.ans.map((a, i) => a && `Against ${NAMES[i + 1]} ${foe} folds ${about(a.f)}, calls ${about(a.c)}, raises ${about(a.r)}.`).filter(Boolean).join(" ")}`),
      ...said.map((s) => `${s.head}: ${s.text}`)] }, said);

    const down = box.querySelector(".tr-list")?.scrollTop;
    fill(box, bar, h("p.fr-say", say), !enough ? h("div.load", h("h3", "Too few flops for this"), h("p", `Only ${flopsSay(line.flops.length)} of the ${line.of} with solved turns ${line.flops.length === 1 ? "goes" : "go"} this way often enough. An average needs ${FEW.all}.`))
      : [h("div.hr-top", h("div", key, kinds), h("div.hr-says", h("h3", "What the pattern teaches"), said.length ? h("ul", said.map((s) => h("li", h("h4", s.head), h("p", s.text)))) : h("p", "No kind of card stands out clearly here. Do not learn a rule by card from this: ask what your hand wants to do."), h("p.soft.small", basis))), part(),
        practiseLine({ match: pot.match, line: line.key, kind: kind || undefined, street: 2, who, foe, lesson: said.find((s) => s.id === kind && s.kind === "bet") })],
      enough && h("div.wrap", tutorLink(facts)));
    if (down && look?.startsWith("[data-flop")) box.querySelector(".tr-list").scrollTop = down;
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return null;
}
/** The cards one record stands for: the same rank in the suits that are alike on this flop. */
function like(x, board) {
  const on = (s) => board.filter((c) => suit(c) === s).map(rank).sort().join();
  return [0, 1, 2, 3].filter((s) => on(s) === on(suit(x.c))).map((s) => rank(x.c) * 4 + s);
}
