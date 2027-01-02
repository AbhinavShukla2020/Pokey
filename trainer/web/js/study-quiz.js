// A quick quiz from the spot on screen: hands dealt from the range, answered against the solution that is open.
import { h, fill, draw as drawn, pct, sum, uid } from "./util.js";
import { CLASS, COMBOS, className, classCombos, names as cardNames } from "./cards.js";
import { unsureSay, HINT_SAY, SEATS, actColor, attempt, counts, labelOf, outOfOrder, preKey, preflopDecision, tieSay } from "./model.js";
import { gradeAnswer, sizeKept, tooWhat, wrongSize } from "./size-mark.js";
import { weigh } from "./preflop-why.js";
import { cardRow, toldActs } from "./table.js";
import * as store from "./store.js";
import { actLabel, amount, evs, num, readLine } from "./study-kit.js";
import { openOf, turnedSay } from "./close-opens.js";

/** Hands with something to decide come up more often: neither trivial nor a coin flip. gap: what the best is worth over the next, in pots. */
export const interest = (gap) => (gap < 0.003 ? 0.5 : gap < 0.07 ? 1.6 : gap < 0.2 ? 1 : 0.35);

/** Deals decisions from a solved node (NodeView). id: "library id|steps" when the spot can be found again, else "". */
export function postDealer(v, names, title, id) {
  const p = v.player;
  const pool = [];
  for (const [c, q] of v.hands) {
    const w = v.reach[p][c];
    if (w < 0.01) continue;
    const l = [...q.ev].sort((a, b) => b - a);
    pool.push([c, w * interest((l[0] - (l[1] ?? l[0])) / v.pot)]);
  }
  return () => {
    const c = pool[drawn(pool.map((x) => x[1]))][0];
    const q = v.at(c);
    const t = sum(q.freq) || 1;
    return {
      kind: "postflop", key: id, drill: drillOf(v, title), title, street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), exploit: v.exploit,
      seats: names.map((name, i) => ({ name, stack: v.stacks[i], bet: v.bets[i], hero: i === p })), hero: { seat: p, cards: [...COMBOS[c]].reverse() }, history: [],
      acts: v.acts, freq: q.freq.map((x) => x / t), ev: q.ev, view: v,
    };
  };
}
/** Deals decisions from a preflop answer. */
export function preDealer(pf, line, conf, title) {
  const reach = pf.seats[pf.seat].reach;
  const pool = pf.grid.map((q, k) => {
    if (!q || reach[k] < 0.02 || outOfOrder(pf, k) !== null) return 0;
    const [r, c] = [Math.floor(k / 13), k % 13];
    const n = reach[k] * (r === c ? 6 : r > c ? 4 : 12);
    const top = Math.max(...q);
    // Hands that always fold teach little, those near the edge of the range the most.
    return n * (top < 0.985 ? 1.6 : pf.acts[q.indexOf(top)].t === "f" ? (near(pf, reach, k) ? 0.9 : 0.08) : 0.5);
  });
  return () => {
    const k = drawn(pool);
    const cs = classCombos(k);
    const cards = [...COMBOS[cs[Math.floor(Math.random() * cs.length)]]].reverse();
    const d = preflopDecision(pf, line, cards, { title, drill: preDrill(line, conf.players), key: preKey(line, conf.stack, conf.players) });
    return d;
  };
}
/** Next to a hand that plays, on the chart. */
const near = (pf, reach, k) => [k - 1, k + 1, k - 13, k + 13].some((x) => x >= 0 && x < 169 && pf.grid[x] && reach[x] > 0.02 && pf.acts[pf.grid[x].indexOf(Math.max(...pf.grid[x]))].t !== "f");

/** The drill of Practice an answer counts for (ids from drills.js). */
export function drillOf(v, title) {
  if (/4-bet pot/.test(title)) return "4bet-pots";
  if (/3-bet pot/.test(title) && v.street < 3) return "3bet-pots";
  if (v.toCall > 0.005) return v.bets[v.player] > 0.005 && v.street < 3 ? "vs-raise" : ["vs-cbet", "turn-defence", "river-call"][v.street - 1];
  return v.street === 1 ? (v.player ? "cbet-ip" : "cbet-oop") : v.street === 2 ? "turn-barrel" : "river-bet";
}
export function preDrill(line, n) {
  const { queue, raises } = readLine(line, n);
  const who = SEATS[n][queue[0]];
  const callers = line.filter((t) => t === "c").length;
  if (raises === 0) return callers ? "limpers" : "open";
  if (raises === 1) return callers ? "squeeze" : who === "BB" ? "bb-defend" : "vs-open";
  return raises === 2 ? "vs-3bet" : "vs-4bet";
}

/**
 * The quiz. o: {deal() -> Decision, keep: whether answers count towards progress, shut: no answer here has a grade, onAsk(), onTold(decision, chosen), why(decision)}
 * Returns an element with .key(event) -> true when it used the key.
 */
export function quizPanel(o) {
  const el = h("div.stackv.quiz");
  const doc = { id: uid(), start: Date.now(), hands: [] };
  const done = [];
  let d = null;
  let told = false;
  const next = () => {
    d = o.deal();
    told = false;
    weigh(d);
    o.onAsk?.();
    draw();
  };
  const answer = async (i) => {
    if (told || !d.acts[i]) return;
    told = true;
    if (!d.street) await weigh(d); // usually long done
    const g = gradeAnswer(d, i); // play and size, as in Practice
    if (counts(g)) done.push(g);
    if (o.keep) {
      if (doc.hands.length >= 100) Object.assign(doc, { id: uid(), start: Date.now(), hands: [] }); // a full session stays as it is
      doc.hands.push(attempt(d, i, sizeKept(d, i, g)));
      store.put("sessions", doc.id, { start: doc.start, drill: d.drill, mode: "quiz", hands: [...doc.hands] });
    }
    o.onTold?.(d, i);
    draw(i, g);
    if (innerWidth <= 760) el.querySelector(".quiz-foot").scrollIntoView({ block: "nearest" }); // "Next hand" stood behind the bar at the bottom
  };
  const score = () => {
    if (!done.length) return "";
    const right = done.filter((g) => g.score === 100).length;
    const lost = done.every((g) => g.loss !== null) ? `, ${evs(sum(done.map((g) => g.loss)) / done.length)} lost a hand` : "";
    return `${right} of ${done.length} right${lost}`;
  };
  function draw(i, g) {
    const k = className(CLASS[comboOf(d)]);
    fill(el, h("div.quiz-top", h("span.quiz-hand", { role: "img", "aria-label": cardNames(d.hero.cards) }, cardRow(d.hero.cards)),
      h("div", h("h3", told ? (g.also ? "Good, the chart does both" : g.close ? "Close: more than one answer is fine" : labelOf(g)) : "What do you do?"),
        h("p.soft", told ? (wrongSize(g) ? `The play is right, but the bet is too ${tooWhat(d, i, g.size)}. Better: ${actLabel(d.acts[g.size.best], { pot: d.pot }).toLowerCase()}.` : g.size?.mark === "unsure" ? `${d.acts[i].t === "b" ? "Betting" : "Raising"} is right. The size gets no verdict here.` : g.tied ? `${tieSay(g).replace(/^./, (c) => c.toUpperCase())}. It does not count.` : g.hint ? `${HINT_SAY} It does not count.` : g.shut || g.several || g.alone || g.deep || g.led || g.thin || g.anySize || g.under ? `${unsureSay(g)} does not count.` : g.near !== undefined ? `${unsureSay(g, evs)} does not count.` : !counts(g) ? "The solver's own answer is in doubt here, so this does not count." : g.score === 100 ? (g.loss > 0.005 ? `${evs(g.loss)} behind the best, which is within reason.` : d.freq[i] < 0.01 ? "The solver hardly ever plays it, but it comes out as good as its own play." : "The solver plays it too.") : g.loss === null ? (d.freq.words ? turnedSay(openOf(d)) : `The solver does this ${pct(d.freq[i])} of the time.`) : `It costs ${evs(g.loss)}.`)
          : `${d.seats[d.hero.seat].name} with ${k}. ${d.toCall > 0.005 ? `${amount(d.toCall)} to call into ${num(d.pot)}.` : `Pot ${amount(d.pot)}.`}`))),
      told ? toldActs(d.acts, d.freq, { ev: d.ev, pot: d.street ? d.pot : undefined, chosen: i })
        : h("div.acts", d.acts.map((a, j) => h("button.act", { type: "button", style: { "--c": actColor(a, d.acts) }, onclick: () => answer(j) }, actLabel(a, { pot: d.street ? d.pot : undefined })))),
      h("div.quiz-foot", h("span.soft.num", { role: "status" }, score()), told && [o.why && h("button.btn", { type: "button", onclick: () => o.why(d) }, "Why"), h("button.btn.main", { type: "button", onclick: next }, "Next hand")]),
      h("p.soft.small", `Hands come from the range on screen, close ones more often. ${o.shut ? "None of these answers gets a grade, so none counts." : o.keep ? "Answers count towards your progress." : "Answers here are not kept, because this spot is not one Practice can deal again."}`));
  }
  el.key = (e) => {
    if (!told && /^[1-9]$/.test(e.key)) answer(+e.key - 1);
    else if (told && (e.key === " " || e.key === "Enter") && !e.target.closest?.("button,a")) next();
    else return false;
    return true;
  };
  next();
  return el;
}
export const comboOf = (d) => COMBOS.findIndex(([a, b]) => d.hero.cards.includes(a) && d.hero.cards.includes(b));
