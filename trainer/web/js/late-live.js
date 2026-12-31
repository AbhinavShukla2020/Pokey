// The pictures of the lessons in late-lessons.js. What a rule is worth is drawn from data/late-rules.json (trainer/late-measure.mjs);
// the bluffs are worked out on a river that is solved when it is shown. Nothing is typed in.
import { h, fill, pct } from "./util.js";
import { COMBOS, combo, parse, prettyAll } from "./cards.js";
import { cardRow } from "./table.js";
import { seg } from "./tools.js";
import { KIND, lessonNode, trailSay } from "./lesson-spots.js";
import { airOn, decision, riverOf } from "./late.js";
import { ask } from "./files.js";

let book;
export const lateRules = () => (book ??= ask(new URL("../data/late-rules.json", import.meta.url)).then((r) => {
  if (!r.ok) throw new Error("The measured rules could not be loaded.");
  return r.json();
}).catch((e) => ((book = null), Promise.reject(e))));

function load(out, run) {
  out.setAttribute("aria-busy", "true");
  Promise.resolve().then(run).then((kids) => fill(out, kids), (e) => (console.warn("lesson example:", e.message || e), fill(out, h("p.soft", "This example could not be loaded. The rest of the lesson does not depend on it.")))).finally(() => out.removeAttribute("aria-busy"));
  return out;
}

/**
 * What each kind of hand does on average over many solved spots, one column at a time: rule names one in late-rules.json, part a table inside it.
 * does: "bets", "folds" or "sizes" (then the figures are shares of the pot, drawn against one and a half pots); held: [[sentence, its name under `held`]] with how often it was so.
 * `short`: names for the columns; those after the last name are not shown.
 */
export function measured({ rule, part, does = "bets", held = [], intro, short }) {
  const out = h("div.stackv");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const all = (await lateRules()).rules[rule];
    const t = part ? all[part] : all;
    const say = h("p.soft");
    const rows = t.rows.map(([name]) => {
      const [bar, mark, no] = [h("i"), h("u"), h("b.num")];
      return { bar, mark, no, el: h("div.pc-row", h("span", name), h("span.pc-track", bar, mark), no) };
    });
    const far = does === "sizes" ? 1.5 : 1; // what fills the track
    let last = null;
    const show = (k) => {
      t.rows.forEach(([, ...x], i) => {
        const { bar, mark, no } = rows[i];
        bar.style.width = pct(Math.min(1, (x[k] ?? 0) / far), 1);
        bar.style.background = does === "folds" ? "var(--fold)" : "var(--bet1)";
        mark.hidden = last === null || last === k || x[last] === null;
        if (!mark.hidden) mark.style.left = pct(Math.min(1, x[last] / far), 1);
        no.textContent = x[k] === null ? "rare" : pct(x[k]);
      });
      fill(say, `${does === "sizes" ? "The bets of each kind as a share of the pot" : `How often each kind ${does}`}, averaged over ${t.columns[k][1]} spots.${last !== null && last !== k ? ` The thin line: ${short ? short[last].toLowerCase() : t.columns[last][0].toLowerCase()}.` : ""}`);
      last = k;
    };
    const el = [seg((short ? t.columns.slice(0, short.length) : t.columns).map(([n], i) => [i, short ? short[i] : n]), 0, show, "Situation"), h("div.lm-rows", rows.map((r) => r.el)), say,
      held.length > 0 && h("ul.lm-held", held.map(([words, k]) => h("li", h("b.num", `${all.held[k][0]} of ${all.held[k][1]}`), h("span", words))))];
    show(0);
    return el;
  }));
}

/** A few real hands on one stored board (lesson-spots.json), next to each other in several situations. nodes: [[name, node]], hands: [[cards, what it is]], does: "bets" | "folds". */
export function holds({ spot, board, nodes, hands, does, intro }) {
  const out = h("div.stackv");
  return h("div.stackv", h("p.pc-say", intro), load(out, async () => {
    const list = await Promise.all(nodes.map(([, n]) => lessonNode(spot, board, n)));
    const kind = does === "folds" ? "f" : "up";
    const often = (n, c) => n.hands.find((x) => x.c === c)?.freq.reduce((a, f, i) => a + (KIND(n.acts[i]) === kind ? f : 0), 0);
    let seldom = false;
    const rows = hands.map(([text, what]) => {
      const cards = parse(text);
      const v = list.map((n) => often(n, combo(...cards)));
      seldom ||= v.includes(undefined);
      return h("tr", h("th", { scope: "row" }, h("div.lm-hand", cardRow(cards, { small: true }), h("span", what))), v.map((x) => h("td", h("b.num", x === undefined ? "rare" : pct(x)), h("span.pc-track", h("i", { style: { width: pct(x ?? 0, 1), background: does === "folds" ? "var(--fold)" : "var(--bet1)" } })))));
    });
    return [h("div.lt-spot", cardRow(list[0].board)), h("table.lm-holds", h("thead", h("tr", h("th", { scope: "col" }, "Hand"), nodes.map(([n]) => h("th", { scope: "col" }, n)))), h("tbody", rows)),
      seldom && h("p.soft", "Rare: this hand seldom comes to the river that way.")];
  }));
}

/** Hands with nothing on one river, from the one that takes most calling hands away to the one that takes fewest. first: [raiser, flop and turn, how it was played, river]. */
export function airs({ first, intro }) {
  const out = h("div.stackv");
  const draw = async (get) => {
    let got;
    let list = [];
    for (let go = 0; go < 25 && list.length < 5; go++) {
      got = await get(go);
      const air = got ? await airOn(got) : [];
      if (air.length >= 12) list = [0, 0.25, 0.5, 0.75, 1].map((q) => air[Math.round(q * (air.length - 1))]);
    }
    if (list.length < 5) throw new Error("no such river");
    const { n } = got;
    return [h("div.lt-spot", cardRow(n.board), h("p", h("b", `${n.who} with nothing`), h("span.soft", `${trailSay(n).replace(/^./, (c) => c.toUpperCase())}.`))),
      h("div.lm-airs", h("div.lm-head", h("span", "Hand"), h("span", "BB goes on"), h("span", `${n.who} bluffs`)), list.map((x) => {
        const hole = [...COMBOS[x.c]].reverse();
        return h("div", { role: "group", "aria-label": `${prettyAll(hole)}: BB goes on ${pct(x.on, 1)}, ${n.who} bluffs ${pct(x.up)}` }, cardRow(hole, { small: true }), h("b.num", pct(x.on, 1)), h("span.pc-track", h("i", { style: { width: pct(x.up, 1), background: "var(--bet1)" } })), h("b.num", pct(x.up)));
      })),
      h("div", h("button.btn", { type: "button", onclick: () => load(out, () => draw(() => decision({ from: Math.random() < 0.6 ? "bet bet" : "bet quiet", at: "two" }, Math.random))) }, "Another river"))];
  };
  return h("div.stackv", h("p.pc-say", intro), load(out, () => draw((go) => (go ? decision({ from: "bet bet", at: "two" }, Math.random) : riverOf(...first)))));
}

export const LATE_LIVE = { measured, airs, holds };
