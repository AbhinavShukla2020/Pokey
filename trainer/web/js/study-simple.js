// The same street with one bet size instead of several: what it would cost, and what would change.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS } from "./cards.js";
import { STREETS } from "./model.js";
import { Tree } from "./tree.js";
import { deviceFlops } from "./menu.js"; // a flop is not solved here
import { evs, mixLine, plain, sizesFor } from "./study-kit.js";
import { everyCombo, totals } from "./study-view.js";

const KEYS = ["flopBet", "turnBet", "riverBet"];
/** Bet sizes at a decision as shares of the pot, all-in left out. Empty where nobody can make a first bet. */
export const sizesAt = (v) => (v.toCall > 0.005 || v.bets.some((b) => b > 0.005) ? [] : v.acts.filter((a) => a.t === "b" && !a.allin).map((a) => Math.round((a.to / v.pot) * 100) / 100));
/** Whether there is anything to simplify: an equilibrium with two sizes or more to choose from. */
export const canSimplify = (tree, v) => (v.street > 1 || deviceFlops()) && !tree.lean && !tree.lock && !v.unpriced && sizesAt(v).length > 1;

/** What is lost by always taking each hand's favourite action, against the same opponent, in bb per hand. */
export function neverMixing(v) {
  let [loss, n] = [0, 0];
  for (const [c, q] of v.hands) {
    const w = v.reach[v.player][c];
    if (!w) continue;
    const top = q.freq.indexOf(Math.max(...q.freq));
    loss += w * (sum(q.freq.map((f, i) => f * q.ev[i])) - q.ev[top]);
    n += w;
  }
  return n ? Math.max(0, loss / n) : 0;
}

/** Whether a difference between two solutions is more than both could be wrong by. */
export const measurable = (cost, a, b, pot) => Math.abs(cost) > (a + b) * pot;

const kept = new WeakMap();
/**
 * Solve the street again, once for each size and once with all of them where no value for both players is stored.
 * Returns the job of this street: {rows: [{size, tree, ev, cost, exploit, mix, acts}], base, state, run()}
 */
export function simpleJob(tree, v, st) {
  let from = st.length;
  while (from > 0 && typeof st[from - 1] === "number") from--;
  const root = st.slice(0, from);
  const id = root.join(".") + "/" + v.player;
  if (!kept.has(tree)) kept.set(tree, new Map());
  if (kept.get(tree).has(id)) return kept.get(tree).get(id);
  const p = v.player;
  const key = KEYS[v.street - 1];
  const all = sizesAt(v);
  const job = { state: "new", rows: [], base: null, note: "", street: v.street, all };
  const fine = [null, { target: 0.002, maxMs: 25000 }, { target: 0.0008, maxMs: 6000 }][v.street - 1] || undefined;
  job.redraw = () => {};
  const tell = () => job.redraw();
  job.run = async () => {
    if (job.state === "busy") return;
    job.state = "busy";
    job.error = "";
    try {
      const r = await tree.node(root);
      const make = (sizes) => new Tree({
        board: r.board, pot: r.pot, stacks: r.stacks, rake: tree.rake, fine, hint: tree.hint, began: r.rare, sizes: { ...sizesFor(v.street, r.pot, r.stacks), ...tree.sizes, ...sizes },
        ranges: r.reach.map((x) => x.map((w, c) => (r.board.includes(COMBOS[c][0]) || r.board.includes(COMBOS[c][1]) ? 0 : w))),
      });
      const solve = async (t, words) => {
        job.note = words;
        tell();
        return t.node([], (q) => { job.note = `${words}${q.ms ? `, ${Math.round(q.ms / 1000)} s` : ""}`; tell(); });
      };
      if (!job.base) {
        // Flops from the library come with the value of the hand for both players.
        if (!root.length && Array.isArray(tree.ev)) job.base = { ev: tree.ev[p], exploit: tree.exploit };
        else {
          const n = await solve(make({ [key]: all }), "Solving with every size, more exactly than usual");
          job.base = { ev: n.value[p], exploit: n.exploit };
        }
      }
      for (const size of all) {
        if (job.rows.some((x) => x.size === size)) continue;
        const t = make({ [key]: [size] });
        const n = await solve(t, `Solving with ${pct(size)} only`);
        let mine = n;
        if (n.player !== p) mine = await t.node([n.acts.findIndex((a) => a.t === "x")]);
        job.rows.push({ size, tree: t, ev: n.value[p], cost: job.base.ev - n.value[p], exploit: n.exploit, mix: mine.mix, acts: mine.acts, pot: mine.pot, rootPot: r.pot });
        tell();
      }
      job.state = "done";
    } catch (e) {
      job.state = "new";
      job.error = /stopped/.test(e.message) ? "Paused, because the solver was needed for another spot." : plain(e);
    }
    tell();
  };
  kept.get(tree).set(id, job);
  return job;
}

/** The tab. open(row) shows a simplified strategy in the custom solver. */
export function simplePanel({ tree, v, st, names, open }) {
  const me = names[v.player];
  const job = simpleJob(tree, v, st);
  const el = h("div.stackv.simple");
  const street = STREETS[v.street].toLowerCase();
  const loss = neverMixing(v);
  const draw = () => {
    const done = job.state === "done";
    const best = done && [...job.rows].sort((a, b) => a.cost - b.cost)[0];
    const tell = (x) => measurable(x.cost, x.exploit, job.base.exploit, x.rootPot);
    const least = (x) => (x.exploit + job.base.exploit) * x.rootPot;
    const same = done ? job.rows.filter((x) => !tell(x) || x.cost <= 0) : [];
    const plays = totals(v, v.reach[v.player], everyCombo);
    fill(el, h("h3", done ? (tell(best) && best.cost > 0 ? `One size, ${pct(best.size)}, costs ${me} ${evs(best.cost)}` : `${me} can play this ${street} with one size, ${same.map((x) => pct(x.size)).join(" or ")}`) : `How much are ${job.all.length} bet sizes worth here?`),
      h("p", done ? (tell(best) && best.cost > 0 ? `That is ${pct(best.cost / best.rootPot, 1)} of the pot each time this ${street} comes up.` : `The difference to playing every size is under ${evs(Math.max(0.01, least(best)))}, less than these solutions can tell apart.`)
        : `Fewer sizes are easier to play well. This solves the ${street} again with one size at a time and compares what the hand is worth to ${me}.`),
      job.rows.length > 0 && h("div.simple-rows", [{ size: null, mix: plays.freq, acts: v.acts, pot: v.pot }, ...job.rows].map((x) => h("div.simple-row", { class: same.includes(x) || (best && x === best) ? "best" : "" },
        h("b", x.size === null ? "Every size" : `Only ${pct(x.size)}`), mixLine(x.mix, x.acts, x.pot),
        h("span.num", x.size === null ? h("span.soft", job.base ? `worth ${evs(job.base.ev)}` : "") : tell(x) ? `${x.cost > 0 ? "costs" : "gains"} ${evs(Math.abs(x.cost))}` : h("span.soft", `under ${evs(Math.max(0.01, least(x)))}`)),
        x.size !== null && h("button.btn.small", { type: "button", onclick: () => open(x) }, "See it")))),
      job.state === "busy" ? h("p.soft.num", { role: "status" }, job.note)
        : job.state === "new" && h("div.wrap", h("button.btn", { type: "button", onclick: () => job.run() }, job.rows.length ? "Go on" : "Work it out"), h("span.soft.small", v.street === 1 ? "Up to a minute for each size." : v.street === 2 ? "Up to 25 seconds for each size." : "A few seconds.")),
      job.error && h("p.notice", job.error),
      h("p.soft.small", `${loss < 0.005 ? "Always choosing each hand's favourite action, instead of mixing, costs nothing that can be measured" : `Always choosing each hand's favourite action, instead of mixing, costs ${evs(loss)} a hand`}, as long as ${names[1 - v.player]} does not adjust to it.`),
      job.rows.length > 0 && h("p.soft.small", `Both players are held to the one size on the ${street}; all-in stays where stacks allow it. Solved within ${pct(Math.max(job.base?.exploit || 0, ...job.rows.map((x) => x.exploit)), 2)} of the pot.`));
  };
  job.redraw = draw;
  draw();
  return el;
}

/** The custom solver's description of a simplified spot, so that it opens there without solving again. */
export function spotOf(row, title, names) {
  const t = row.tree;
  return {
    board: t.board, names, title: `${title.split(", ").slice(0, 2).join(", ")}, one size`, pot: t.start.pot, stacks: t.start.stacks, ranges: t.start.reach, rake: t.rake !== "none", own: true, hint: t.hint, rare: t.began,
    ...Object.fromEntries([["flop", "flopBet"], ["flopRaise", "flopRaise"], ["turn", "turnBet"], ["turnRaise", "turnRaise"], ["river", "riverBet"], ["riverRaise", "riverRaise"]].map(([k, e]) => [k, t.sizes[e] || []])),
  };
}
