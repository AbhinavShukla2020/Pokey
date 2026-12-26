// The parts of a lesson the player does something with: guess, sort, order, paint, then see what the solver does.
// Answers come from the examples solved for the lessons (lesson-spots.js) or from the preflop strategy, at the
// moment they are shown. Every function takes the step from lessons.js and returns an element.
import { h, fill, pct, sum, bb } from "./util.js";
import { COMBOS, className, classSize, groupName, prettyAll, read, texture } from "./cards.js";
import { actColor, actLabel, isAggro } from "./model.js";
import { preflop } from "./engine.js";
import { mixFill, rangeGrid } from "./grid.js";
import { cardRow } from "./table.js";
import { icon } from "./app.js";
import { seg, slider } from "./tools.js";
import { CLEAR, KIND, betSize, clearHands, nearHands, lessonBook, lessonNode, mixSay, realLine, share, trailSay } from "./lesson-spots.js";

const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** Runs an async drawing and says so in words when it fails. */
function load(el, run) {
  el.setAttribute("aria-busy", "true");
  Promise.resolve().then(run).then((kids) => kids !== undefined && fill(el, kids), (e) => {
    console.warn("lesson example:", e.message || e);
    fill(el, h("p.soft", "This example could not be loaded. The rest of the lesson does not depend on it."));
  }).finally(() => el.removeAttribute("aria-busy"));
  return el;
}
/** Where the numbers come from and how exact they are. */
const source = (nodes, made) => h("p.soft.lt-src", h("small", `Our own solver, to within ${pct(Math.max(...nodes.map((n) => n.exploit)), 1)} of the pot, with ${nodes[0].board.length === 3 ? "one small and one big flop bet" : "two or three bet sizes"} allowed. Solved ${new Date(made).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`));
const boardSay = (b) => cap(texture(b).join(", "));
const actsSay = (n) => h("div.lt-key", n.acts.map((a) => h("span", h("i", { style: { background: actColor(a, n.acts) } }), actLabel(a, { pot: n.toCall ? undefined : n.pot }))));
const bar = (mix, acts, say) => h("span.lt-bar", { role: "img", "aria-label": say, style: { background: `${mixFill(mix, acts)}, var(--track,var(--tint))` } });

/* ---------- solved spots side by side ---------- */

/** One row per kind of hand: how much of the range it is and what it does. */
export function handsTable(n) {
  return h("div.lt-kinds", n.groups.map(([w, ...f], g) => [w, f.map((x) => x / 100), groupName(g, n.board)]).filter(([w]) => w > 0.004).reverse().map(([w, f, name]) =>
    h("div", h("span", name, h("small", `${pct(w)} of the range`)), bar(f, n.acts, `${name}: ${mixSay(n.acts, f, n.pot)}`))));
}
const HOPE = { "flush draw": "Flush draw", "straight draw": "Open-ended straight draw", gutshot: "Gutshot", "backdoor flush draw": "Backdoor flush draw", nothing: "No pair, no draw", "missed flush draw": "Missed flush draw", "missed straight draw": "Missed straight draw", "missed gutshot": "Missed gutshot" };
/** Hands without a pair, by the draw they have; on the river, by the draw they missed. Under them the whole range, to compare. */
export function hopesTable(n) {
  const row = (name, w, f) => h("div", h("span", name, h("small", `${pct(w)} of the range`)), bar(f, n.acts, `${name}: ${mixSay(n.acts, f, n.pot)}`));
  return h("div.lt-kinds", Object.entries(n.hopes || {}).filter(([, [w]]) => w > 0.004).map(([k, [w, ...f]]) => row(HOPE[k], w, f.map((x) => x / 100))), h("div", h("span", h("b", "Every hand")), bar(n.mix, n.acts, `Every hand: ${mixSay(n.acts, n.mix, n.pot)}`)));
}
/**
 * Solved decisions under one another, to compare; one is open and shows what each kind of hand does.
 * rows: [[label | null, spot, board, node]]. by: "draws" sorts the hands without a pair by their draw instead of all hands by kind. big: "up" bet or raise, "f" fold... names the figure on the right.
 */
export function rows({ rows: list, intro, count: kind = "up", open = 0, plain, mdf, by }) {
  const out = h("div.stackv");
  return h("div.stackv", intro && h("p.pc-say", intro), load(out, async () => {
    const [{ made }, nodes] = await Promise.all([lessonBook(), Promise.all(list.map(([, s, b, n]) => lessonNode(s, b, n)))]);
    const word = { up: nodes[0].toCall ? "raises" : "bets", f: "folds", c: "calls", x: "checks", on: "continues" }[kind];
    const detail = h("div.lt-open", { "aria-live": "polite" });
    const same = nodes.every((n) => n.acts.length === nodes[0].acts.length && n.acts.every((a, i) => KIND(a) === KIND(nodes[0].acts[i])));
    const btns = nodes.map((n, i) => {
      const v = kind === "on" ? 1 - share(n, "f") : share(n, kind);
      const size = kind === "up" && !n.toCall && betSize(n);
      return h("button.lt-row", { type: "button", onclick: () => pick(i) }, h("span.lt-who", cardRow(n.board, { small: true }), h("span", list[i][0] || boardSay(n.board))), bar(n.mix, n.acts, mixSay(n.acts, n.mix, n.pot)),
        h("span.lt-fig", h("b.num", pct(v)), h("small", word, size ? `, ${pct(size)} pot on average` : "", mdf ? `, MDF allows ${pct(n.toCall / n.pot)}` : "")));
    });
    const pick = (i) => {
      btns.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
      const n = nodes[i];
      fill(detail, h("p", h("b", `${n.who} on ${prettyAll(n.board)}. `), trailSay(n) ? cap(trailSay(n)) + ". " : "", `Pot ${bb(n.pot)} bb. ${by === "draws" ? "Hands without a pair:" : "Kind by kind:"}`), !same && actsSay(n), by === "draws" ? hopesTable(n) : handsTable(n));
    };
    if (!plain) pick(open);
    return [same && actsSay(nodes[0]), h("div.lt-rows", btns), !plain && detail, source(nodes, made)];
  }));
}

/** Of the hands that make each bet, how many are bluffs: no pair, ace high or a weak pair. [{a, share, bluffs, size}] */
export const bluffsIn = (n) => n.acts.map((a, i) => {
  const w = n.groups.map((g) => g[0] * g[i + 1] / 100);
  return { a, share: n.mix[i], bluffs: sum(w.slice(0, 3)) / (sum(w) || 1), size: a.to / n.pot };
}).filter((x) => KIND(x.a) === "up" && x.share > 0.04);
/** The bluffs inside each bet size, spot by spot; on the river with the share a balanced range has. rows: [[label, spot, board, node]] */
export function balance({ rows: list, intro }) {
  const out = h("div.stackv");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const [{ made }, nodes] = await Promise.all([lessonBook(), Promise.all(list.map(([, s, b, n]) => lessonNode(s, b, n)))]);
    return [nodes.map((n, i) => h("div.lt-bal", h("span.lt-who", cardRow(n.board, { small: true }), h("span", list[i][0])), bluffsIn(n).map((x) => {
      const even = n.board.length === 5 ? x.size / (1 + 2 * x.size) : null;
      return h("div.pc-row", h("span", `Bet ${pct(x.size)} pot`), h("span.pc-track", { role: "img", "aria-label": `${pct(x.bluffs)} bluffs${even ? `, the sum says ${pct(even)}` : ""}` }, h("i", { style: { width: pct(x.bluffs, 1) } })), h("b.num", pct(x.bluffs), even && h("small.soft", ` sum ${pct(even)}`)));
    }))), h("p.soft", "The share of each bet that is no pair, ace high or a weak pair. Sizes used less than 4% of the time are left out."), source(nodes, made)];
  }));
}
/** How both ranges stand at some moments: the share of very strong hands. rows: [[label, spot, board, node]] */
export function stands({ rows: list, intro }) {
  const out = h("div.stackv");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const [{ made }, nodes] = await Promise.all([lessonBook(), Promise.all(list.map(([, s, b, n]) => lessonNode(s, b, n)))]);
    const top = Math.max(0.2, ...nodes.flatMap((n) => n.stand.map((x) => x[1])));
    return [nodes.map((n, i) => h("div.lt-bal", h("span.lt-who", cardRow(n.board, { small: true }), h("span", list[i][0])), [1, 0].map((p) => h("div.pc-row", h("span", n.spot.who[p]), h("span.pc-track", h("i", { style: { width: pct(n.stand[p][1] / top, 1) } })), h("b.num", pct(n.stand[p][1])))))), source(nodes, made)];
  }));
}
/** What a range would win if the cards were simply dealt out, next to what it wins in play. boards of one spot; the first to act. */
export function realised({ spot, boards, intro }) {
  const out = h("div.stackv");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const [{ made }, nodes] = await Promise.all([lessonBook(), Promise.all(boards.map((b) => lessonNode(spot, b, "first")))]);
    return [nodes.map((n) => {
      const [eq, won] = [n.stand[n.p][0], n.ev / n.pot];
      return h("div.lt-bal", h("span.lt-who", cardRow(n.board, { small: true }), h("span", boardSay(n.board))), [["Equity", eq], ["Wins in play", won]].map(([t, x]) => h("div.pc-row", h("span", t), h("span.pc-track", h("i", { style: { width: pct(x, 1) } })), h("b.num", pct(x)))));
    }), h("p.soft", `Both as a share of the pot, for ${nodes[0].who}'s whole range. The house takes a little of the rest.`), source(nodes, made)];
  }));
}

/* ---------- guess, then see ---------- */

/** "How often does BTN bet here?" A slider first, the solver after, flop by flop. asks: [[spot, board, node, kind, question]] */
export function guess({ asks, intro }) {
  const out = h("div.stackv.lt-task");
  let at = 0;
  let mine = 50;
  const off = [];
  const VERB = { up: ["bet", "bets"], f: ["fold", "folds"], c: ["call", "calls"], x: ["check", "checks"] };
  const draw = async () => {
    const [s, b, name, kind, words] = asks[at];
    const n = await lessonNode(s, b, name);
    const truth = share(n, kind);
    mine = 50;
    const said = h("div.stackv", { "aria-live": "polite" });
    const s1 = slider({ label: words || `How often does ${n.who} ${n.toCall && kind === "up" ? "raise" : VERB[kind][0]}?`, min: 0, max: 100, value: 50, say: (v) => v + "%", onInput: (v) => (mine = v) });
    const go = h("button.btn.main", { type: "button", onclick: () => {
      go.remove();
      s1.querySelector("input").disabled = true;
      const miss = Math.abs(Math.round(truth * 100) - mine);
      off.push(miss);
      fill(said, h("div.lt-guess", { role: "img", "aria-label": `You said ${mine}%, the solver ${pct(truth)}` }, h("i", { style: { width: pct(truth, 1), background: kind === "up" ? "var(--bet2)" : kind === "f" ? "var(--fold)" : "var(--call)" } }), h("u", { style: { left: mine + "%" } })),
        h("p.pc-say", h("b", `${pct(truth)}. `), miss <= 10 ? "Good eye. " : `You were ${Math.round(miss)} points ${mine > truth * 100 ? "high" : "low"}. `, `Here ${n.who} will ${mixSay(n.acts, n.mix, n.pot)}.`),
        at < asks.length - 1 ? h("button.btn", { type: "button", onclick: () => (at++, load(out, draw)) }, "Next flop")
          : h("div.stackv", h("p", `On average you were ${Math.round(sum(off) / off.length)} points off over ${off.length} spots.`), h("button.btn", { type: "button", onclick: () => ((at = 0), (off.length = 0), load(out, draw)) }, "Again")));
    } }, "Show the solver");
    return [h("div.lt-spot", cardRow(n.board), h("p", h("b", boardSay(n.board)), h("span.soft", `${n.spot.who.join(" and ")}, ${n.spot.stack} bb stacks, pot ${bb(n.pot)} bb. ${trailSay(n) ? cap(trailSay(n)) + "." : `${n.who} acts first.`}`))), s1, go, said];
  };
  return h("div.stackv", intro && h("p.pc-say", intro), load(out, draw));
}

/** Put flops in order, most bet first, then see the solver's order. */
export function orderBoards({ spot, node, boards, kind = "up", by, intro }) {
  const out = h("div.stackv.lt-task", { "aria-live": "polite" });
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const nodes = await Promise.all(boards.map((b) => lessonNode(spot, b, node)));
    const start = () => {
      const chosen = [];
      const list = h("div.lt-order", nodes.map((n, i) => h("button.lt-pick", { type: "button", "aria-label": prettyAll(n.board), onclick: (e) => {
        const b = e.currentTarget;
        const j = chosen.indexOf(i);
        j >= 0 ? chosen.splice(j, 1) : chosen.push(i);
        [...list.children].forEach((x, k) => (x.querySelector(".lt-no").textContent = chosen.includes(k) ? String(chosen.indexOf(k) + 1) : ""));
        b.setAttribute("aria-pressed", String(j < 0));
        if (chosen.length === nodes.length) done();
      } }, h("span.lt-no"), cardRow(n.board, { small: true }))));
      const done = () => {
        const v = (i) => (by === "size" ? betSize(nodes[i]) || 0 : share(nodes[i], kind));
        const right = [...chosen.keys()].sort((a, b) => v(b) - v(a));
        // Flops within eight points of each other may stand either way round: that is about how far a mix can wander.
        const pairs = chosen.flatMap((a, i) => chosen.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => Math.abs(v(a) - v(b)) > 0.08);
        const good = pairs.filter(([a, b]) => v(a) > v(b)).length;
        fill(out, h("p.pc-say", h("b", good === pairs.length ? "Every pair the right way round. " : `${good} of ${pairs.length} pairs the right way round. `), by === "size" ? "The solver, biggest average bet first:" : "The solver, most often first:"),
          h("div.lt-rows", right.map((i) => h("div.lt-row", h("span.lt-who", cardRow(nodes[i].board, { small: true }), h("span", `You put it ${["1st", "2nd", "3rd", "4th", "5th", "6th"][chosen.indexOf(i)]}`)), bar(nodes[i].mix, nodes[i].acts, mixSay(nodes[i].acts, nodes[i].mix, nodes[i].pot)), h("span.lt-fig", h("b.num", pct(v(i))), h("small", by === "size" ? `of the pot, bets ${pct(share(nodes[i], kind))} of the time` : betSize(nodes[i]) ? `${pct(betSize(nodes[i]))} pot` : ""))))),
          actsSay(nodes[0]), h("div", h("button.btn", { type: "button", onclick: start }, "Try again")));
      };
      fill(out, h("p.soft", `Tap them in order, ${by === "size" ? "biggest" : "most often"} first.`), list);
    };
    start();
  }));
}

/** Six hands, one at a time: what does each do here? Close hands are left out. */
export function sortHands({ spot, board, node, intro, many = 6 }) {
  const out = h("div.stackv.lt-task");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const n = await lessonNode(spot, board, node);
    const NAME = { f: "Fold", x: "Check", c: "Call", up: n.toCall ? "Raise" : "Bet" };
    const kinds = [...new Set(n.acts.map(KIND))];
    const color = { f: "var(--fold)", x: "var(--call)", c: "var(--call)", up: "var(--bet2)" };
    const start = () => {
      // Hands the solver never mixes, but where the other play costs little, fill in when a kind has no clear ones.
      const pool = [...clearHands(n).sort(() => Math.random() - 0.5), ...nearHands(n).sort(() => Math.random() - 0.5)];
      const take = [];
      // Every kind of play is asked for, so the sorting is not over after one pile.
      while (take.length < many && pool.length) for (const k of kinds) {
        const i = pool.findIndex((x) => x.kind === k);
        if (i >= 0 && take.length < many) take.push(pool.splice(i, 1)[0]);
        else if (i < 0 && !pool.some((x) => kinds.includes(x.kind))) break;
      }
      const deck = take.sort(() => Math.random() - 0.5);
      const mine = [];
      const ask = () => {
        const x = deck[mine.length];
        if (!x) return result();
        const hole = [...COMBOS[x.c]].reverse();
        fill(out, h("p.soft", `Hand ${mine.length + 1} of ${deck.length}`), h("div.lt-hand", cardRow(hole), h("span", cap(read(hole, n.board).label))),
          h("div.acts", { role: "group", "aria-label": "Your choice" }, kinds.map((k) => h("button.act", { type: "button", style: { "--c": color[k] }, onclick: () => (mine.push(k), ask()) }, NAME[k]))));
        if (mine.length) out.querySelector(".act").focus({ preventScroll: true });
      };
      const result = () => {
        const ok = deck.filter((x, i) => x.kind === mine[i]).length;
        fill(out, h("p.pc-say", { role: "status" }, h("b", `${ok} of ${deck.length} as the solver plays them. `),deck.some((x, i) => x.kind !== mine[i] && x.gap < CLEAR) ? "Marked with a dot: close, not a mistake." : ""),
          h("div.lt-sorted", deck.map((x, i) => {
            const hole = [...COMBOS[x.c]].reverse();
            const right = x.kind === mine[i];
            return h("div", { class: right ? "yes" : x.gap < CLEAR ? "near" : "no" }, cardRow(hole, { small: true }), h("span", h("b", `${NAME[x.kind]}${right ? "" : `, you said ${NAME[mine[i]].toLowerCase()}`}`), h("small", `${cap(read(hole, n.board).label)}. The solver will ${mixSay(n.acts, x.freq, n.pot)}.${right ? "" : ` Your play gives up about ${bb(Math.max(...x.ev) - Math.max(...x.ev.filter((_, j) => KIND(n.acts[j]) === mine[i])))} bb.`}`)), h("span.lt-mark", icon(right ? "check" : x.gap < CLEAR ? "near" : "cross")));
          })), h("div", h("button.btn", { type: "button", onclick: start }, "Six more")));
      };
      ask();
    };
    const top = h("div.lt-spot", cardRow(n.board), h("p", h("b", `You are ${n.who}`), h("span.soft", `${trailSay(n) ? cap(trailSay(n)) + ". " : ""}Pot ${bb(n.pot)} bb${n.toCall ? `, ${bb(n.toCall)} to call` : ""}.`)));
    out.before(top);
    start();
  }));
}

/* ---------- paint a range ---------- */

/** Paint the hands you think raise first in from a seat, then lay the solver's chart over it. */
export function paint({ tabs, intro }) {
  let [, pattern] = tabs[0];
  const on = new Set();
  let truth = null;
  let close = new Set();
  let words = null; // the solver's share of a hand, where there is one
  const say = h("div.stackv", { "aria-live": "polite" });
  const total = () => sum([...on].map(classSize)) / 1326;
  const note = () => fill(say, h("p.pc-say", `${pct(total(), total() < 0.1 ? 1 : 0)} of all hands painted.`), h("div.wrap", h("button.btn.main", { type: "button", disabled: !on.size, onclick: reveal }, "Show the solver"), h("button.btn.quiet", { type: "button", disabled: !on.size, onclick: reset }, "Clear")));
  const grid = rangeGrid({ label: "Paint the hands that raise", tips: false, cells(k) {
    const mine = on.has(k);
    if (!truth) return mine ? { fill: "linear-gradient(var(--range),var(--range))", weight: 1, title: "painted" } : { weight: 0, title: "not painted" };
    const w = truth[k];
    if (close.has(k) && mine !== w >= 0.5) return { fill: "linear-gradient(var(--range),var(--range))", weight: 0.5, title: `close, either counts${words(k)}` };
    if (mine && w >= 0.5) return { fill: "linear-gradient(var(--range),var(--range))", weight: 1, title: `both${words(k)}` };
    if (mine) return { fill: "repeating-linear-gradient(45deg,var(--bad) 0 3px,#0000 3px 7px)", weight: 1, note: "", title: `only you${words(k)}` };
    return w >= 0.5 ? { fill: "repeating-linear-gradient(-45deg,var(--range) 0 3px,#0000 3px 7px)", weight: 1, title: `only the solver${words(k)}` } : { weight: 0, title: `neither${words(k)}` };
  } });
  grid.classList.add("lt-paint");
  let brush = null;
  const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".lt-paint button");
  const put = (b) => {
    if (!b || !grid.contains(b)) return;
    const k = +b.dataset.k;
    if (on.has(k) === brush) return;
    brush ? on.add(k) : on.delete(k);
    grid.paint();
    note();
  };
  grid.addEventListener("pointerdown", (e) => {
    const b = under(e);
    if (truth || !b) return;
    brush = !on.has(+b.dataset.k);
    put(b);
  });
  addEventListener("pointerup", () => (brush = null), { passive: true });
  grid.addEventListener("pointermove", (e) => brush !== null && !truth && put(under(e)));
  grid.addEventListener("keydown", (e) => {
    if (truth || !/^( |Enter)$/.test(e.key)) return;
    e.preventDefault();
    const b = e.target.closest("button");
    brush = !on.has(+b.dataset.k);
    put(b);
    brush = null;
  });
  function reset() {
    on.clear();
    truth = null;
    grid.paint();
    note();
  }
  async function reveal() {
    const pf = await preflop(await realLine(pattern));
    const raises = (g) => g.map((q) => (q ? sum(q.filter((_, i) => isAggro(pf.acts[i]))) : 0));
    truth = raises(pf.grid);
    // First in: hands too close to call either play wrong are neither missed nor too many.
    close = new Set(truth.map((_, k) => k).filter((k) => pf.measured?.[k] && pf.measured[k].how !== "clear"));
    words = (k) => (pf.grid[k]?.words ? "" : `, solver ${pct(truth[k])}`);
    grid.paint();
    const its = sum(raises(pf.chart || pf.grid).map((w, k) => w * classSize(k))) / 1326;
    const half = [...close].some((k) => on.has(k) !== truth[k] >= 0.5);
    const names = (l) => l.sort((a, b) => classSize(b) - classSize(a) || b - a).slice(0, 5).map(className).join(", ");
    const [extra, missed] = [[...on].filter((k) => truth[k] < 0.5 && !close.has(k)), truth.map((w, k) => k).filter((k) => truth[k] >= 0.5 && !on.has(k) && !close.has(k))];
    fill(say, h("p.pc-say", h("b", `You painted ${pct(total())}, the solver raises ${pct(its)}. `), extra.length + missed.length === 0 ? (half ? "Every clear hand is right. Where you differ it is close, so it counts neither way." : "A perfect match.") : [missed.length > 0 && `You left out ${names(missed)}${missed.length > 5 ? " and more" : ""}. `, extra.length > 0 && `You added ${names(extra)}${extra.length > 5 ? " and more" : ""}.`]),
      h("div.lt-key", h("span", h("i", { style: { background: "var(--range)" } }), "Both"), h("span", h("i.lt-miss"), "Only the solver"), h("span", h("i.lt-extra"), "Only you"), half && h("span", h("i", { style: { background: "linear-gradient(0deg,var(--range) 50%,#0000 50%)" } }), "Close, either counts")), h("div", h("button.btn", { type: "button", onclick: reset }, "Paint again")));
  }
  note();
  return h("div.stackv", h("p.pc-say", intro), tabs.length > 1 && seg(tabs.map(([t, p]) => [p, t]), pattern, (p) => ((pattern = p), reset()), "Seat"), grid, say);
}

/* ---------- small sums ---------- */

const line = (t, share, words) => h("div.pc-row", h("span", t), h("span.pc-track", h("i", { style: { width: pct(share, 1) } })), h("b.num", words));
/** A river bet in position: what each call is worth, by how many of the callers are worse. */
export function called() {
  const v = { worse: 18, better: 12 };
  const out = h("div.stackv", { "aria-live": "polite" });
  const draw = () => {
    const win = v.worse / (v.worse + v.better);
    const gain = 20 * win - 10;
    fill(out, line("You win when called", win, pct(win)), h("p.pc-say", h("b", Math.abs(gain) < 0.05 ? "Break even. " : gain > 0 ? `Each call earns ${bb(gain)}. ` : `Each call costs ${bb(-gain)}. `), Math.abs(gain) < 0.05 ? "As many worse hands call as better ones." : gain > 0 ? "A value bet, even if better hands call too." : "You may well be ahead of the whole range, but not of the part that calls."));
  };
  draw();
  return h("div.stackv", h("p.pc-say", "You bet 10 on the river, last to act. No raises."), slider({ label: "Worse hands that call", min: 1, max: 40, value: v.worse, say: (x) => `${x} combinations`, onInput: (x) => ((v.worse = x), draw()) }), slider({ label: "Better hands that call", min: 1, max: 40, value: v.better, say: (x) => `${x} combinations`, onInput: (x) => ((v.better = x), draw()) }), out);
}
/** Two stacks: which one counts, and how many pots that is. */
export function depth() {
  const v = { me: 200, foe: 40 };
  const POT = 5.5;
  const out = h("div.stackv", { "aria-live": "polite" });
  const draw = () => {
    const eff = Math.min(v.me, v.foe);
    const left = eff - 2.5;
    fill(out, line("You", v.me / 300, `${v.me} bb`), line("They", v.foe / 300, `${v.foe} bb`), line("In play", eff / 300, `${eff} bb`), h("p.pc-say", h("b", `${bb(Math.round((left / POT) * 10) / 10)} pots behind. `), `You open the button to 2.5 bb and only the big blind calls: the pot is ${bb(POT)} bb and ${bb(left)} bb can still go in.`));
  };
  draw();
  const s = (label, k) => slider({ label, min: 20, max: 300, step: 5, value: v[k], say: (x) => `${x} bb`, onInput: (x) => ((v[k] = x), draw()) });
  return h("div.stackv", s("Your stack", "me"), s("Their stack", "foe"), out);
}

export const TASKS = { called, depth, balance, realised, stands, rows, guess, order: orderBoards, sort: sortHands, paint };
