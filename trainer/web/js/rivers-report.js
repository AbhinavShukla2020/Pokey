// Study, "River cards": whom each kind of river helps, over the solved flops of a pot and after each way the turn went. The figures and the sentences come from rivers.js.
import { fill, h, pct } from "./util.js";
import { parse, prettyAll } from "./cards.js";
import { seatsOf } from "./model.js";
import { cardRow } from "./table.js";
import { seg, tutorLink } from "./study-kit.js";
import { FEW } from "./facing.js";
import { potsOf } from "./range-spots.js";
import { styles } from "./range-style.js";
import { CARDS } from "./turns.js";
import { PLAN } from "./card-groups.js";
import { isOff } from "./low-stakes.js";
import { about, asked, practiseLine } from "./hands-report.js";
import { earlier, linesOf, load, playOf, playSays, sentences } from "./rivers.js";
import { TRY } from "./menu.js";

const BET = { "0.0": "", "0.1.1": 33, "0.2.1": 75, "0.3.1": 130 };
const points = (x) => { const n = Math.round(x * 100); return n ? `${n > 0 ? "+" : "\u2212"}${Math.abs(n)}` : "0"; };
const FULL = 0.15; // equity won or lost that fills half of a bar
const SHOWN = 10;
const flopsSay = (n) => `${n} flop${n === 1 ? "" : "s"}`;

/** opt: {rivers: true, view, match, line, way, kind, every}; view "play": what to do there, from the solved rivers. `ix`: every flop on hand. */
export async function show(el, opt, ctx, ix) {
  await styles();
  ctx.head({ title: "River cards", back: "Solved flops", onBack: () => ctx.open("flops", { match: opt.match }), tools: null });
  let file;
  try { file = await load(); } catch (e) {
    fill(el, h("div.load", h("h2", "The figures did not arrive"), h("p", e.away ? e.message : TRY), h("button.btn", { type: "button", onclick: () => show(el, opt, ctx, ix) }, "Try again")));
    return null;
  }
  const pots = potsOf(ix.filter((x) => !x.live && file[x.match]));
  const pot = pots.find((p) => p.match === opt.match) || pots[0];
  const lines = pot ? linesOf(file, pot.match, pot.flops) : [];
  const play = playOf(lines);
  if (!lines.length) return fill(el, h("div.load", h("h2", "No rivers counted yet"), h("p", "This report needs solved flops with every turn card solved."))), null;
  opt.match = pot.match;
  const [foe, who] = pot.flops[0].seats.map((s) => seatsOf(pot.flops[0])[s]);
  const pick = h("select.match-pick.fr-pot", { "aria-label": "Which pot" }, pots.map((p) => h("option", { value: p.match, selected: p === pot }, `${p.who}, ${p.pot_type}`)));
  pick.addEventListener("change", () => ctx.open("flops", { rivers: true, view: opt.view, match: pick.value, line: opt.line, way: opt.way }));
  const box = h("div");
  fill(el, h("div.fr.hr.tr", pick, box));

  const views = () => play.length > 0 && seg([["", "Whom it helps"], ["play", "What to do"]], opt.view === "play" ? "play" : "", (v) => (Object.assign(opt, { view: v || undefined }), draw()), "What to look at");
  const before = (bet, way) => `${bet ? `${who} bets ${bet}% of the pot on the flop and ${foe} calls.` : "Both check the flop."} ${way === "x" ? "Both check the turn." : `On the turn ${foe} checks, ${who} bets${bet ? " again" : ""} and ${foe} calls.`}`;
  /** What the solved rivers say to do: the reason first, the figures after it. Nothing of single flops, and nothing behind a 130% bet. */
  function act(look) {
    const p = play.find((l) => l.flop === opt.line && l.way === opt.way) || play.find((l) => l.flop === opt.line) || play[0];
    opt.line = p.flop;
    opt.way = p.way;
    const again = (o, q) => (Object.assign(opt, o), draw(q));
    const says = playSays(p, play.find((l) => l.flop === p.flop && l.way !== p.way), { who, foe, line: lines.find((l) => l.key === p.key) });
    const first = earlier(play) && { head: "The earlier betting matters more than the river card", text: `Checking or betting before tells you which hands are left. One more card rarely changes that much. So first ask who bet the turn, and only then look at the river.` };
    const card = says.card || { head: "The river card", text: `No kind of river changes clearly how often ${who} bets here. Look at what your own hand beats.` };
    const low = !isOff() && { head: "At live 1/2", text: `Many players there call too much, so bet your good hands and give up more bluffs than the solver does. A big river bet from them is rarely a bluff: fold more of your medium hands to it. An older, careful player who folds too much is the exception: there a bluff still works.` };
    const price = `A small bet needs ${foe} to win only 1 time in 5 to call, a 75% bet 3 times in 10, a 130% bet more than 1 in 3. So the bigger the bet, the more hands ${foe} folds.`;
    const item = (s, id) => h("li", { "data-id": id }, h("h4", s.head), h("p", s.text), s.figures && h("p.soft.small", s.figures));
    const known = p.folds.filter((x) => x.f !== null);
    const ways = h("div.hr-kinds", { role: "group", "aria-label": "Ways to the river" }, play.map((l) => h("button.hr-row", { type: "button", "data-way": l.key, "aria-pressed": String(l === p), "aria-label": `${before(BET[l.flop], l.way)} ${who} bets ${about(l.bet)}`, onclick: () => again({ line: l.flop, way: l.way }, `.hr-row[data-way="${l.key}"]`) },
      h("b", BET[l.flop] ? `Flop ${BET[l.flop]}% called` : "Flop checked"), h("small", l.way === "x" ? "Turn checked" : "Turn bet called"), h("span.stackbar.rv-bar.rv-one", { "aria-hidden": "true" }, h("i", { style: { width: `${Math.round(l.bet * 20) * 5}%` } })), h("span.num", `bets ${about(l.bet)}`))));
    const basis = `Solved: ${flopsSay(p.flops)}, up to 6 turn cards on each and 8 rivers behind every one. Shares are averages to the nearest 5%, so your own hand can be an exception. Two pair or better before the river bet: ${who} ${about(p.very[0])}, ${foe} ${about(p.very[1])}.`;
    const facts = () => asked({ kind: "topic", title: `River play: ${pot.who}, ${pot.pot_type}`, opener: "What should I do on rivers like this?", facts: [`${pot.who}, ${pot.pot_type}, 100 bb. ${before(BET[p.flop], p.way)}`, basis, ...play.map((l) => `${before(BET[l.flop], l.way)} ${who} bets ${about(l.bet)} of the rivers ${foe} checks; ${foe} bets first ${about(l.lead)}.`), ...known.map((x) => `${foe} folds ${about(x.f)} to a river bet of ${x.size}%.`), ...[first, says.raiser, says.caller, says.card].filter(Boolean).map((s) => `${s.head}: ${s.text} ${s.figures || ""}`.trim()), low && `A judgement, not a solver result: ${low.text}`].filter(Boolean) }, [first, says.raiser, says.caller].filter(Boolean));
    fill(box, h("div.fr-bar", views()), h("p.fr-say", `${before(BET[p.flop], p.way)} What now?`),
      h("div.hr-top", h("div", h("h4", `How often ${who} bets the river`), ways), h("div.hr-says", h("h3", "What to take along"), h("ul", first && item(first, "first"), item(says.raiser, "raiser"), item(says.caller, "caller"), item(card, "card"), low && h("li", { "data-id": "low" }, h("h4", low.head), h("p", low.text), h("p.soft.small", "This part is a judgement, not a solver result."))))),
      h("div.fr-top", h("div", h("h4", `When ${foe} faces a river bet`), h("p", price), h("div.report", h("table", h("thead", h("tr", h("th", { scope: "col" }, "Bet"), h("th", { scope: "col" }, `${foe} folds`))), h("tbody", known.map((x) => h("tr", h("td", `${x.size}% of the pot`), h("td.num", about(x.f))))))), h("p.soft.small", basis))), practiseLine({ match: pot.match, line: p.flop, way: p.way, street: 3, who, foe }), h("div.wrap", tutorLink(facts)));
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }

  function draw(look) {
    if (opt.view === "play" && play.length) return act(look);
    const flops = [...new Set(lines.map((l) => l.flop))];
    if (!flops.includes(opt.line)) opt.line = flops[0];
    const line = lines.find((l) => l.flop === opt.line && l.way === opt.way) || lines.find((l) => l.flop === opt.line);
    opt.way = line.way;
    const bet = BET[line.flop];
    const say = `${before(bet, line.way)} Whom does the river help?`;
    const said = sentences(line.lessons, { who, foe });
    const again = (o, q) => (Object.assign(opt, o), draw(q));
    const bar = (up) => h("span.stackbar.rv-bar", { "aria-hidden": "true" }, h("i", { class: up < 0 ? "foe" : "", style: { width: `${Math.min(50, (Math.abs(up) / FULL) * 50)}%` } }));
    const rows = CARDS.map(([id, name]) => ({ id, name, g: line.kinds[id], n: line.flops.filter((x) => x.kinds[id]).length }));
    const kind = rows.find((r) => r.id === opt.kind && r.g)?.id || said[0]?.id || rows.find((r) => r.g)?.id;
    const list = h("div.hr-kinds", { role: "group", "aria-label": "Kinds of river cards" }, rows.map(({ id, name, g, n }) => (g
      ? h("button.hr-row", { type: "button", "data-kind": id, "aria-pressed": String(id === kind), "aria-label": `${name}: ${who}'s equity ${points(g.up)} points against other rivers`, onclick: () => again({ kind: id }, `.hr-row[data-kind="${id}"]`) }, h("b", name), h("small", `${pct(g.share)} of rivers`), bar(g.up), h("span.num", `${who} ${points(g.up)}`))
      : h("button.hr-row", { type: "button", disabled: true }, h("b", name), h("small", n ? `Only on ${flopsSay(n)}: too few` : "Not on these flops")))));
    // A big average that is no lesson stands in the list: say why nothing is made of it.
    const mixed = rows.filter((x) => x.g && Math.abs(x.g.up) >= PLAN.up && !said.some((y) => y.id === x.id));
    const loose = mixed.length ? `${mixed.map((x) => CARDS.find(([k]) => k === x.id)[2]).join(" and ").replace(/^./, (c) => c.toUpperCase())}: ${mixed.length > 1 ? "these move" : "it moves"} the equity too, but not the same way on enough flops to learn a rule from.` : "";
    const basis = `${flopsSay(line.flops.length)}, up to 6 turn cards on each and every river behind them. Counted from the hands both players still hold, not solved: it shows who gains, not who should bet. Points are ${who}'s equity against the other rivers after the same turns.`;
    const part = () => {
      const g = line.kinds[kind];
      if (!g) return null;
      const l = g.list.map(({ x, o }) => ({ x, up: o.eq - o.rest.eq })).sort((a, b) => (b.up - a.up) * Math.sign(g.up || 1));
      const some = opt.every ? l : l.slice(0, SHOWN);
      const share = (k, name) => h("tr", h("td", name), ...[0, 1].flatMap((i) => [h("td", pct(g[k][i])), h("td.soft", pct(g.rest[k][i]))]));
      return h("div.fr-top", h("div", h("h4", `Who is strong on it: ${rows.find((r) => r.id === kind).name.toLowerCase()}`), h("div.report", h("table", h("thead", h("tr", h("th", { scope: "col", "aria-label": "Hands" }), [who, foe].flatMap((n) => [h("th", { scope: "col" }, n), h("th", { scope: "col" }, "Others")]))), h("tbody", share("very", "Two pair or better"), share("strong", "Good top pair or better")))), h("p.soft.small", '"Others": the same player on all other rivers.')),
        h("div", h("h4", "Flop by flop"), h(`div.report.tr-list${some.length > SHOWN ? ".tr-long" : ""}`, h("table", h("thead", h("tr", h("th", { scope: "col" }, "Flop"), h("th", { scope: "col" }, `${who}'s equity`))), h("tbody", some.map(({ x, up }) => h("tr", h("td", h("button.rowlink", { type: "button", "aria-label": `Open ${prettyAll(parse(x.board))}`, onclick: () => ctx.open("flops", { id: x.id, steps: line.flop.split(".").map(Number) }) }, cardRow(parse(x.board), { small: true }))), h("td.num", points(up)))))),
          some.length < l.length && h("button.btn.tr-every", { type: "button", onclick: () => again({ every: true }) }, `Show all ${l.length} flops`))));
    };
    const facts = () => asked({ kind: "topic", title: `River cards: ${pot.who}, ${pot.pot_type}`, opener: "What should I learn from this about river cards?", facts: [`${pot.who}, ${pot.pot_type}, 100 bb. ${say} ${basis}`, ...rows.filter((r) => r.g).map(({ name, g }) => `${name}: ${pct(g.share)} of rivers, ${who}'s equity ${points(g.up)} points; two pair or better ${who} ${pct(g.very[0])}, ${foe} ${pct(g.very[1])} (other rivers ${pct(g.rest.very[0])}, ${pct(g.rest.very[1])}).`), ...said.map((s) => `${s.head}: ${s.text} ${s.figures}`), "Nothing here says how often anybody bets or what is right to do."] }, said);
    fill(box, h("div.fr-bar", views()), h("div.fr-bar", seg(flops.map((f) => [f, BET[f] ? `${BET[f]}% called` : "Checked"]), opt.line, (v) => again({ line: v, every: false }), "What happened on the flop"), seg(lines.filter((l) => l.flop === opt.line).map((l) => [l.way, l.way === "x" ? "Turn checked" : "Turn bet called"]), opt.way, (v) => again({ way: v, every: false }), "What happened on the turn")),
      h("p.fr-say", say), !line.enough ? h("div.load", h("h3", "Too few flops for this"), h("p", `Only ${flopsSay(line.flops.length)} of ${line.of} go this way often enough. An average needs ${FEW.all}.`))
        : [h("div.hr-top", list, h("div.hr-says", h("h3", "What to take along"), said.length ? h("ul", said.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text), h("p.soft.small", s.figures)))) : h("p", "No kind of river clearly helps the same side on nearly all flops here. Your own hand decides more than the card."), loose && h("p", loose), h("p.soft.small", basis))), part(), practiseLine({ match: pot.match, line: line.flop, way: line.way, kind, street: 3, who, foe, lesson: said.find((s) => s.id === kind) }), h("div.wrap", tutorLink(facts))]);
    if (look) box.querySelector(look)?.focus({ preventScroll: true });
  }
  draw();
  return null;
}
