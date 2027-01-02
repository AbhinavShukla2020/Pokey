// Study, before the flop: four seats on one chart. First in: from which seat on a hand is raised. In the big blind: against whose raise it is played on.
//   go("study", {mode: "preflop", seats: "open" | "bb", to: 2 | 2.5 | 3, k, only: 0..3 to light up one seat})
// Nothing in here is typed by hand and nothing is new: every play is the one Study shows for that seat alone (the charts with close-opens.js and bb-exact.js over them), and only
// spots Practice may ask (trust.js) are in it. No play of the player's is judged. Everything above `show` is pure; test/study/pre-seats.test.mjs counts each sentence again.
//
//   fourSeats(what, n, names, to) -> [{name, line, behind, does: 169 x "raise" | "call" | "fold" | "either" | "unsure", also: Set (a 3-bet as well), close: Set, share, reach, to}], the earliest seat first
//   bandOf(l, k)     -> {from: the first seat from which the hand is always played, or -1, odd: folded again further on, soft: never clearly played but "either" or "unsure" somewhere}
//   families(l)      -> [{id, name, cells: a range in words for each seat}]
//   seatSays(l, what) -> [{id, head, text}]          handSays(l, k, what, wins) -> [{id, text}]; wins: how often it wins against each raiser when all cards are dealt, once known
import { fill, h } from "./util.js";
import { CLASS, COMBOS, className, classSize } from "./cards.js";
import { SEATS, isAggro } from "./model.js";
import { equity, preflop } from "./engine.js";
import { eitherWay, unsure as notSure } from "./close-opens.js";
import { CHART_SAY, eitherAt } from "./tsolver.js";
import { rangeText } from "./rangepicker.js";
import { ROWS, runsOf } from "./opening.js";
import { CHECKED_RAISES, tsolverPre } from "./trust.js";
import { wantedSeats } from "./seats.js";
import { rangeGrid } from "./grid.js";
import { amount, bringUp, drillLink, seg, tutorLink } from "./study-kit.js";

const ALSO = 0.1; // from this share on a 3-bet is named beside the call
/** From where on a difference between two raisers may be given as a reason. */
export const LINE = { wins: 0.03, times: 1.3, better: 0.05, fewer: 0.6 };
export const goes = (x) => x === "raise" || x === "call";
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const all = Array.from({ length: 169 }, (_, k) => k);
const suited = (k) => { const n = className(k); return n[2] === "s" ? 1 : n[2] === "o" ? 0 : 2; };
const raiserOf = (what, pf) => (what === "open" ? pf.seat : pf.log.find((x) => isAggro(x.a)).seat);
const part = (f) => all.reduce((t, k) => t + f(k) * classSize(k), 0) / 1326;

export function fourSeats(what, n, names, to = 2.5, ask = preflop) {
  return Promise.all(Array.from({ length: 4 }, async (_, i) => {
    const before = Array(n - 6 + i).fill("f");
    const line = what === "open" ? before : [...before, `r${to}`, ...Array(n - 2 - before.length).fill("f")];
    const pf = await ask(line, { players: n, stack: 100 });
    const [also, close] = [new Set(), new Set()];
    const out = pf.acts.findIndex((a) => a.t === "f");
    const does = pf.grid.map((q, k) => {
      const o = pf.measured?.[k];
      const ups = pf.acts.reduce((t, a, j) => t + (isAggro(a) ? q[j] : 0), 0);
      if (eitherAt(pf, k)) return "either";
      if (what === "open") {
        if (o && eitherWay(o)) return "either";
        if (o && notSure(o)) return "unsure";
        if (o && o.how !== "clear") close.add(k);
        return ups > 0.5 ? "raise" : "fold";
      }
      const rest = 1 - ups - q[out];
      const best = o ? o.side : ups >= Math.max(rest, q[out]) ? "raise" : q[out] >= rest ? "fold" : "call"; // what was measured decides, never the 3-bet beside it
      if (best !== "raise" && ups >= ALSO) also.add(k);
      if (o && eitherWay(o)) return "either";
      if (o && notSure(o)) return "unsure";
      if (o && o.how !== "clear") close.add(k);
      return best;
    });
    const who = raiserOf(what, pf);
    const rows = pf.chart || pf.grid;
    return { name: names[who], line, behind: n - 1 - before.length, does, also, close, share: part((k) => 1 - rows[k][out]), reach: pf.seats[who].reach, to: what === "open" ? pf.acts.find((a) => isAggro(a) && !a.allin).to : to };
  }));
}

export function bandOf(l, k) {
  const d = l.map((s) => s.does[k]);
  const from = d.findIndex(goes);
  const soft = from < 0 ? d.find((x) => x === "either") || d.find((x) => x === "unsure") || null : null;
  return from >= 0 && d.slice(from).includes("fold") ? { from: -1, odd: true, soft } : { from, odd: false, soft };
}

const FAMILIES = [["pairs", "Pairs", 0], ["As", "Suited aces", 1], ["Ks", "Suited kings", 2], ["Qs", "Suited queens", 3], ["Ao", "Offsuit aces", 13], ["Ko", "Offsuit kings", 14], ["Qo", "Offsuit queens", 15]];
export const families = (l) => FAMILIES.map(([id, name, row]) => ({ id, name, row: ROWS[row], cells: l.map((s, i) => {
  const mine = ROWS[row].filter((k) => !bandOf(l, k).odd);
  // Once a seat plays it for sure, a later one where it could go either way keeps it: a list that drops A8o and takes it up again teaches nothing.
  const had = (k) => s.does[k] === "either" && l.slice(0, i).some((x) => goes(x.does[k]));
  const run = runsOf(new Set(mine.filter((k) => goes(s.does[k]) || had(k))), new Set(mine.filter((k) => s.does[k] === "either")));
  return rangeText(all.map((k) => (run.has(k) && ROWS[row].includes(k) ? 1 : 0)));
}) }));

const PARTS = [[0.1, "one hand in ten"], [1 / 8, "one hand in eight"], [1 / 6, "one hand in six"], [0.2, "one hand in five"], [0.25, "one hand in four"], [0.3, "three hands in ten"], [1 / 3, "one hand in three"], [0.4, "two hands in five"], [0.5, "half of all hands"]];
/** A share in words: "about one hand in six". */
export const inWords = (x) => `about ${PARTS.reduce((m, p) => (Math.abs(p[0] - x) < Math.abs(m[0] - x) ? p : m))[1]}`;
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven"];
const seatSay = (s) => (s.name === "BTN" ? "the button" : s.name);
const theirs = (s) => `${seatSay(s)}'s`;
const played = (s, kind) => all.reduce((t, k) => t + (suited(k) === kind && goes(s.does[k]) ? classSize(k) : 0), 0);

/** How large a part of a range has one of this hand's two cards with a better one beside it than this hand has: AQ and AA for AJ. */
export function better(reach, k) {
  const [c, d] = COMBOS[CLASS.indexOf(k)];
  const [a, b] = [c >> 2, d >> 2];
  if (a === b) return null;
  let [t, n] = [0, 0];
  COMBOS.forEach(([x, y], i) => {
    if (x === c || x === d || y === c || y === d) return;
    const w = reach[CLASS[i]];
    const [p, q] = [x >> 2, y >> 2];
    t += w;
    if ([[p, q], [q, p]].some(([same, other]) => (same === a && other > b) || (same === b && other > a))) n += w;
  });
  return t ? n / t : 0;
}

export function seatSays(l, what) {
  const [a, z] = [l[0], l[3]];
  const out = [];
  if (what === "open") out.push({ id: "why", head: "Every player behind you is one more who can have a good hand", text: `${cap(seatSay(a))} still has ${NUM[a.behind]} players to come and raises ${inWords(a.share)}. The button has only ${NUM[z.behind]} and raises ${inWords(z.share)}. It also acts last after the flop.` });
  else {
    const of = (s) => part((k) => s.reach[k]);
    out.push({ id: "why", head: "Look at who raised, then at your cards", text: `The price is the same against all four. What changes is what they raise with: ${seatSay(a)} ${inWords(of(a))}, the button ${inWords(of(z))}. More weak hands in the raise mean that more of yours are good enough.` });
    out.push({ id: "price", head: "What a call has to win", text: `You pay ${amount(a.to - 1)} for a pot of ${amount(a.to + 1.5)}. So a call has to win ${times((a.to - 1) / (2 * a.to + 0.5))}, before any later bets.` });
  }
  const grow = [2, 1, 0].map((x) => played(a, x) / (played(z, x) || 1)); // pairs, suited, offsuit: what is left of the last seat's hands in the first
  const verb = what === "open" ? "raise" : "play";
  if (grow[2] <= LINE.fewer && grow[2] < grow[0] && grow[2] < grow[1]) out.push({ id: "offsuit", head: "Offsuit hands change the most", text: `${what === "open" ? `From ${seatSay(a)}` : `Against ${seatSay(a)}`} you ${verb} ${grow[2] < 0.29 ? "about a quarter or less" : grow[2] < 0.42 ? "about a third" : "about half"} of the offsuit hands that you ${verb} ${what === "open" ? "from" : "against"} the button. They seldom make a straight or a flush. Mostly they make one pair, and against stronger hands that pair is second best more often.` });
  const odd = all.filter((k) => bandOf(l, k).odd);
  if (odd.length) out.push({ id: "odd", head: `Nothing to learn from ${odd.length === 1 ? "one hand" : `${NUM[odd.length] || odd.length} hands`}`, text: `${odd.map(className).join(", ")}: ${tsolverPre() ? "the chart's" : "our"} answers go back and forth from seat to seat. A real rule would not, so take ${odd.length === 1 ? "it" : "them"} as not settled.` });
  return out;
}
/** 0.27 -> "a little more than one time in four". */
export function times(x) {
  const [v, t] = [[0.2, "one time in five"], [0.25, "one time in four"], [1 / 3, "one time in three"]].reduce((m, p) => (Math.abs(p[0] - x) < Math.abs(m[0] - x) ? p : m));
  return `${Math.abs(x - v) < 0.008 ? "" : x > v ? "a little more than " : "a little less than "}${t}`;
}

/** The seats after its first one where a hand is not clearly played: they have to be named wherever "from there on" is said. */
export const gaps = (l, k) => { const { from } = bandOf(l, k); return from < 0 ? [] : l.flatMap((s, i) => (i > from && !goes(s.does[k]) ? [i] : [])); };

/** The seat a hand is compared with to say why it turns: the last that folds it, else the last where it is not clearly played. */
export const beside = (d, from) => { const no = d.lastIndexOf("fold", from - 1); return no < 0 ? from - 1 : no; };

export function handSays(l, k, what, wins) {
  const b = bandOf(l, k);
  const name = className(k);
  const d = l.map((s) => s.does[k]);
  const at = (i) => (what === "open" ? `from ${seatSay(l[i])}` : `against ${seatSay(l[i])}`);
  const it = what === "open" ? "a raise" : "played on";
  if (b.odd) return [{ id: "odd", text: `${tsolverPre() ? "The chart's" : "Our"} answers for ${name} go back and forth from seat to seat. A real rule would not, so there is nothing to learn from it here.` }];
  if (b.from < 0) return [{ id: "never", text: b.soft ? `${name} is never clearly ${it}. Where it is not a fold, ${b.soft === "either" ? "folding is as good" : "which is better is not known"}.` : `${name} is a fold ${what === "open" ? "from all four seats" : "against all four"}.` }];
  const gap = gaps(l, k);
  const but = gap.length ? `, though not clearly ${what === "open" ? "from" : "against"} ${gap.map((i) => seatSay(l[i])).join(" and ")}` : "";
  if (!b.from) return [{ id: "always", text: `${name} is ${it} ${what === "open" ? "from all four seats" : "against all four"}${but}.` }];
  const out = [{ id: "turn", text: `${name} is ${it} ${b.from === 3 ? `only ${at(3)}` : what === "open" ? `${at(b.from)} on` : `${at(b.from)} and anybody later`}${but}.` }];
  const last = b.from - 1;
  if (d[last] !== "fold") out.push({ id: "soft", text: `${cap(at(last))} ${d[last] === "either" ? "folding and going on come out about the same" : "it is not known which is better"}.` });
  const no = beside(d, b.from);
  const [x, y] = [l[no], l[b.from]];
  if (what === "open") return [...out, { id: "behind", text: `${cap(at(no))} ${NUM[x.behind]} players are still to come, ${at(b.from)} ${NUM[y.behind]}. So somebody holds a better hand less often.` }];
  const [m, n] = [better(x.reach, k), better(y.reach, k)];
  if (m !== null && m - n >= LINE.better && m >= n * LINE.times) out.push({ id: "better", text: `${cap(seatSay(x))} more often has one of your cards with a better one beside it. Then you can hit your pair and still be behind.`, figures: `That is ${Math.round(m * 100)} in 100 of ${theirs(x)} hands, and ${Math.round(n * 100)} of ${theirs(y)}.` });
  if (wins && wins[b.from] - wins[no] >= LINE.wins) out.push({ id: "wins", text: `${cap(seatSay(y))} raises with more weak hands, and ${name} beats those more often.`, figures: `With all cards dealt it wins ${Math.round(wins[no] * 100)} times in 100 against ${seatSay(x)}, ${Math.round(wins[b.from] * 100)} against ${seatSay(y)}.` });
  return out;
}

/* ---------- the page ---------- */

const FILL = ["var(--ps-0)", "var(--ps-1)", "var(--ps-2)", "var(--ps-3)"];
const WORD = { raise: "Raise", call: "Call", fold: "Fold", either: "Either way", unsure: "Not sure" };
const doing = (s, k, what) => (what === "bb" && s.does[k] === "raise" ? "3-bet" : s.also.has(k) && ["call", "fold"].includes(s.does[k]) ? `${WORD[s.does[k]]} or 3-bet` : WORD[s.does[k]]);

export async function show(el, opt, ctx) {
  const what = (opt.seats = opt.seats === "bb" ? "bb" : "open");
  opt.to = CHECKED_RAISES.includes(opt.to) && !tsolverPre() ? opt.to : 2.5;
  const n = wantedSeats();
  const names = SEATS[n];
  let gone = false;
  ctx.head({ title: "Every seat on one chart", back: "Preflop", onBack: () => ctx.open("preflop"), tools: null });
  const l = await fourSeats(what, n, names, opt.to);
  if (gone) return null;
  const again = (more) => ctx.open("preflop", { seats: what, to: opt.to, k: opt.k, ...more });
  const bands = all.map((k) => bandOf(l, k));
  const label = (i) => (i === 3 ? (what === "open" ? "Only the button" : "Only against BTN") : what === "open" ? `From ${l[i].name}` : `Against ${l[i].name}`);
  const says = seatSays(l, what);

  const cells = (k) => {
    const b = bands[k];
    const lit = !(opt.only >= 0) || goes(l[opt.only].does[k]);
    if (b.odd) return { fill: "repeating-linear-gradient(135deg,var(--even) 0 3px,transparent 3px 7px)", weight: 1, pale: true, dim: !lit, title: "not settled" };
    if (b.from < 0) return b.soft ? { fill: "var(--even)", weight: 1, dim: opt.only >= 0, title: "never clearly played" } : { fill: "none", weight: 1, pale: true, dim: true, title: "fold" };
    return { fill: FILL[b.from], weight: 1, dim: !lit, title: `${label(b.from).toLowerCase()}${b.from < 3 ? " on" : ""}${gaps(l, k).length ? `, not clearly ${what === "open" ? "from" : "against"} ${gaps(l, k).map((i) => l[i].name).join(" and ")}` : ""}` };
  };
  const grid = rangeGrid({ cells, picked: opt.k, label: what === "open" ? "From which seat on each hand is raised" : "Against whose raise each hand is played", onPick: (k) => { opt.k = opt.k === k ? undefined : k; grid.mark(opt.k); tell(); bringUp(read); } });
  const key = h("div.ps-key", { role: "group", "aria-label": "Light up one seat" });
  const drawKey = () => fill(key, l.map((s, i) => h("button", { type: "button", "aria-pressed": String(opt.only === i), onclick: () => { opt.only = opt.only === i ? undefined : i; drawKey(); grid.paint(); } }, h("i", { style: { background: FILL[i] } }), label(i))));
  const read = h("div.ps-hand", { "aria-live": "polite" });
  const known = new Map(); // how often a hand wins against each raiser
  function tell() {
    const k = opt.k;
    if (!(k >= 0)) return fill(read, h("p.soft", "Tap a hand to see what it does in each seat, and why it changes. Tap a seat above to light up its hands."));
    const words = h("div.ps-why");
    const say = (wins) => fill(words, handSays(l, k, what, wins).map((s) => h("p", { "data-id": s.id }, s.text, s.figures && h("small.soft.num", s.figures))));
    say(known.get(k));
    fill(read, h("h3", className(k)), h("div.ps-row", l.map((s) => h("button", { type: "button", "data-do": s.does[k], "aria-label": `${what === "open" ? "From" : "Against"} ${s.name}: ${doing(s, k, what)}. Open this chart`, onclick: () => ctx.open("preflop", { players: n, stack: 100, line: s.line, k }) },
      h("small", what === "open" ? s.name : `vs ${s.name}`), h("b", doing(s, k, what)), s.close.has(k) && h("i.ps-near", { title: "We can't call the other play wrong" })))), words,
    l.some((s) => s.close.has(k)) && h("p.soft.small", "A dot: we can't call the other play wrong there."));
    const b = bands[k];
    if (what === "bb" && b.from > 0 && !known.has(k)) {
      const one = all.map((x) => (x === k ? 1 : 0));
      const no = beside(l.map((s) => s.does[k]), b.from);
      Promise.all(l.map((s, i) => (i === no || i === b.from ? equity({ a: one, b: s.reach, board: "" }).then((x) => x.equity) : null))).then((w) => { known.set(k, w); if (!gone && opt.k === k) say(w); }, () => {});
    }
  }
  const table = h("div.ps-fam", { role: "table", "aria-label": "Where each kind of hand begins" }, h("div", { role: "row" }, h("span", { role: "columnheader" }), l.map((s) => h("b", { role: "columnheader" }, what === "open" ? s.name : `vs ${s.name}`))),
    families(l).map((f) => h("div", { role: "row", "data-family": f.id }, h("b", { role: "rowheader" }, f.name), f.cells.map((t) => h("span.num", { role: "cell" }, t ? t.split(", ").map((x, i, a) => [h("span", x + (i < a.length - 1 ? "," : "")), " "]) : "\u2013")))));
  const spec = { name: what === "open" ? "First in, four seats" : "Big blind against a raise", street: "preflop", hero: what === "open" ? l.map((s) => s.name) : ["BB"], spots: [what === "open" ? "rfi" : "vs_open"], stacks: [100], ...(what === "bb" && { villain: l.map((s) => s.name) }), ...(n !== 6 && { seats: n }) };
  const facts = () => ({ kind: "topic", title: what === "open" ? "Opening from each seat" : `Big blind against a raise to ${opt.to} bb`, opener: "What is the one rule I should take from this?", facts: [
    `No-limit hold'em before the flop, ${n} seats, 100 bb. ${what === "open" ? "Everybody before has folded; raise or fold." : `One player raised to ${opt.to} bb, the rest folded, the player is in the big blind.`}`,
    ...l.map((s, i) => `${what === "open" ? "From" : "Against"} ${s.name}: ${families(l).map((f) => `${f.name} ${f.cells[i] || "none"}`).join("; ")}.`), ...says.map((s) => `${s.head}: ${s.text}`), ...(opt.k >= 0 ? handSays(l, opt.k, what, known.get(opt.k)).map((s) => s.text) : [])] });
  drawKey();
  tell();
  fill(el, h("div.ps",
    h("div.ps-top", seg([["open", "First in"], ["bb", "In the big blind"]], what, (v) => again({ seats: v }), "Which decision"), what === "bb" && !tsolverPre() && h("label.ps-size", h("span.soft", "They raise to"), seg(CHECKED_RAISES.map((x) => [x, amount(x)]), opt.to, (v) => again({ to: v }), "Size of the raise"))),
    tsolverPre() && h("p.notice.whose", CHART_SAY),
    h("p.ps-lead", what === "open" ? "Everybody before you has folded. From which seat on is each hand a raise?" : "One player raised and everybody else folded. Against whom do you play each hand, by a call or a 3-bet?"),
    h("div.ps-main", h("section.ps-chart", key, grid, h("p.soft.small.ps-grey", h("span", h("i"), "Not clear from any seat"), says.some((s) => s.id === "odd") && h("span", h("i.odd"), "Not settled"), h("span", "Dark: fold"))),
      h("div.ps-side", read, h("ul.ps-says", says.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text)))), h("div.wrap", tutorLink(facts), drillLink(spec, "Practise this"), h("button.btn.small", { type: "button", onclick: () => ctx.open("preflop", { mine: true, what, to: opt.to }) }, "Paint your own")))),
    h("section", h("h3", "Where each kind of hand begins"), h("p.soft.small", what === "open" ? "The hands to raise from each seat. A hand that could go either way is inside where an earlier seat plays it, or where that keeps a list short. One that is too uncertain is left out, even between two others." : "The hands to play on against each raiser. A hand that could go either way is inside where an earlier seat plays it, or where that keeps a list short. One that is too uncertain is left out, even between two others."), table),
    h("p.soft.small", `For stacks of 100 bb${what === "open" ? ` and a raise to ${l[0].to} bb` : ""}.${what === "open" ? " The small blind is not here: for that seat there is no list good enough to learn from." : " Raises from the small blind are not here: the answers to those are not reliable enough."}`)));
  return () => { gone = true; };
}
