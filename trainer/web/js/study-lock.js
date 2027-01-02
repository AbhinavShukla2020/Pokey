// A strategy set by the player, answered by the solver, and two solutions side by side.
import { h, fill, pct, signed } from "./util.js";
import { className, name } from "./cards.js";
import { actColor } from "./model.js";
import { solveSpot, solvedNode, live } from "./engine.js";
import { NOT_STORED, deviceFlops, noFlop } from "./menu.js";
import { mixFill, rangeGrid } from "./grid.js";
import { ENOUGH, FLOP, LATE, TURN, Tree } from "./tree.js";
import { actLabel, classes, families, members, mixLine, plain, seg, share } from "./study-kit.js";

/** Whether a decision can be set: not where an opponent's leanings already bend the solution, and not on a flop, whose answers would have to be solved here (menu.js). */
export const canSet = (tree, v) => !tree.lean && (v.street > 1 || deviceFlops());

/**
 * A tree in which one decision is played as the player says. Everything after it is solved against exactly the
 * ranges that this leaves, so the answers are the best ones to it. Decisions before it stay as they were: the
 * engine cannot hold a decision fixed while it solves what leads there.
 */
export class SetTree extends Tree {
  constructor(base, steps, hands) {
    super({ board: base.board, pot: base.start.pot, stacks: base.start.stacks, ranges: base.start.reach });
    const own = { cache: new Map(), busy: new Map(), newest: [], beside: undefined, start: base.start, id: "set" + Math.random(), origin: base, lock: steps };
    Object.assign(this, base, own);
    const key = steps.join(".");
    const under = key ? key + "." : "";
    this.stored = new Map([...base.stored].filter(([k]) => k !== key && !k.startsWith(under)));
    base.cache.forEach((v, k) => k !== key && !k.startsWith(under) && this.cache.set(k, v));
    const v = base.cache.get(key);
    this.set = this.keep(key, v, { player: v.player, acts: v.acts, hands: new Map([...v.hands].map(([c, q]) => [c, { freq: hands.get(c) || q.freq, ev: q.ev.map(() => 0) }])) }, { source: "set", exploit: 0, unpriced: true, bare: undefined, frame: undefined, frameSteps: undefined });
    let raises = 0;
    for (let i = steps.length - 1; i >= 0 && typeof steps[i] === "number"; i--) if ("br".includes(base.cache.get(steps.slice(0, i).join("."))?.acts[steps[i]].t)) raises++;
    this.raised = raises;
  }

  async peek(steps, onProgress) {
    const key = steps.join(".");
    const last = steps[steps.length - 1];
    if (typeof last !== "number" || this.cache.has(key) || steps.length !== this.lock.length + 1 || steps.slice(0, -1).join(".") !== this.lock.join(".")) return super.peek(steps, onProgress);
    const v = this.set;
    if (v.next(last) !== "node") throw new Error("That line ends the hand.");
    const mid = { toAct: 1 - v.player, raises: this.raised + ("br".includes(v.acts[last].t) ? 1 : 0) };
    return this.solve(key, steps, { ...v.after(last), reach: v.reachAfter(last), board: v.board, mid }, onProgress);
  }

  /** As in Tree, for a spot in the middle of a street: bets are out and it is somebody else's turn. */
  async solveNow(key, steps, from, onProgress, again) {
    if (!from.mid) return super.solveNow(key, steps, from, onProgress, again);
    const [flop, turn] = [from.board.length === 3, from.board.length === 4];
    if (flop && !deviceFlops()) throw noFlop(NOT_STORED);
    const list = (r) => {
      const top = Math.max(...r);
      return [...r].map((x, c) => [c, Math.round((x / top) * 1e4) / 1e4]).filter(([, x]) => x > 0.01);
    };
    const req = {
      board: from.board.map(name).join(""), pot: from.pot - from.bets[0] - from.bets[1], stack: from.stacks, bets: from.bets, ...from.mid, ranges: from.reach.map(list),
      rake: this.rake, sizes: (!flop && this.late?.[from.board.length - 2]) || this.sizes || (turn ? TURN : undefined), ...(turn ? LATE.turn : LATE.river), ...(this.patience && { maxMs: this.patience }), maxMb: 700,
      ...(flop && FLOP),
    };
    const id = JSON.stringify(req);
    const info = await solveSpot(id, req, onProgress);
    if (this.strict && !(info.exploit <= ENOUGH)) throw noFlop(`This device did not get the answer to your strategy solved well enough in the time it has. It came within ${Math.round(info.exploit * 1000) / 10}% of the pot, and it takes ${ENOUGH * 100}%.`);
    const read = async (st, f) => {
      if (live.key !== id) throw new Error("stopped");
      const r = await solvedNode(st.slice(steps.length));
      if (live.key !== id) throw new Error("stopped");
      const v = this.keep(st.join("."), f, { player: r.player, acts: r.acts, hands: new Map(r.hands.map(([c, , freq, ev]) => [c, { freq, ev }])) }, { source: "live", exploit: info.exploit, value: info.ev, frame: from, frameSteps: steps });
      for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node") await read([...st, i], { ...v.after(i), reach: v.reachAfter(i), board: v.board });
      return v;
    };
    return read(steps, from);
  }
}

/** Ask for a strategy at a decision. Resolves to a Map of combo -> frequencies, or null when cancelled. */
export function editStrategy(v, who, first = v) {
  return new Promise((done) => {
    const reach = v.reach[v.player];
    const start = () => new Map([...first.hands].map(([c, q]) => [c, [...q.freq]]));
    let cur = start();
    let act = 0;
    let part = 1;
    let out = null;
    const view = { acts: v.acts, at: (c) => (cur.has(c) ? { freq: cur.get(c), ev: v.acts.map(() => 0) } : null) };
    /** Give the chosen action its share; the others keep their proportions in what is left. */
    const put = (combos) => {
      for (const c of combos) {
        const f = cur.get(c);
        if (!f) continue;
        const rest = 1 - f[act];
        cur.set(c, f.map((x, i) => (i === act ? part : rest > 1e-6 ? (x / rest) * (1 - part) : (1 - part) / (f.length - 1))));
      }
      draw();
    };
    let cls = [];
    const grid = rangeGrid({ label: `${who}'s strategy`, onPick: (k) => put(members(k)), cells: (k) => (cls[k]?.freq ? { fill: mixFill(cls[k].freq, v.acts), weight: Math.max(0.15, cls[k].weight), title: v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${share(cls[k].freq[i])}`).join(", ") } : null) });
    const total = h("div");
    const rows = h("div.kinds");
    const draw = () => {
      cls = classes({ reach, board: v.board, node: view });
      grid.mark(null);
      const mix = v.acts.map(() => 0);
      let n = 0;
      cur.forEach((f, c) => ((n += reach[c]), f.forEach((x, i) => (mix[i] += x * reach[c]))));
      fill(total, h("p.small.num", v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${share(mix[i] / n)}`).join(", ")), mixLine(mix.map((x) => x / n), v.acts, v.pot));
      fill(rows, families({ reach, board: v.board, node: view }).map((f) => h("button.kind", { type: "button", "aria-label": `${f.name}: ${actLabel(v.acts[act], { pot: v.pot })} ${pct(part)}`, onclick: () => put(f.combos) }, h("span.kind-top", h("b", f.name), h("span.soft", f.about), h("b.num", share(f.share))), f.freq && mixLine(f.freq, v.acts, v.pot))));
    };
    const dlg = h("dialog.sheet", { "aria-label": `Set ${who}'s strategy` },
      h("div.spot-head", h("h2", `Set ${who}'s strategy`), h("button.btn.small", { type: "button", onclick: () => ((cur = new Map([...v.hands].map(([c, q]) => [c, [...q.freq]]))), draw()) }, "Back to GTO")),
      h("div.sheet-cols", h("div.stackv", grid, total),
        h("div.stackv", h("p.soft.small", "Choose an action and how often it is taken, then tap hands in the chart or a whole group below."),
          seg(v.acts.map((a, i) => [i, actLabel(a, { pot: v.pot })]), act, (i) => ((act = i), draw()), "Action to give"),
          seg([1, 0.75, 0.5, 0.25, 0].map((x) => [x, pct(x)]), part, (x) => ((part = x), draw()), "How often"), rows)),
      h("div.sheet-foot", h("button.btn", { type: "button", onclick: () => dlg.close() }, "Cancel"), h("button.btn.main", { type: "button", onclick: () => ((out = cur), dlg.close()) }, "Use this strategy")));
    dlg.addEventListener("close", () => (dlg.remove(), done(out)));
    dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
    document.body.append(dlg);
    draw();
    dlg.showModal();
  });
}

/** The same line in a tree with other bet sizes: the closest size stands in. null when the line does not exist there, false when it is not solved yet. */
async function mapped(from, to, st, solve) {
  const out = [];
  for (let j = 0; j <= st.length; j++) {
    if (j < st.length && typeof st[j] === "string") {
      out.push(st[j]);
      continue;
    }
    if (!solve && !to.has(out)) return false;
    if (j === st.length) break;
    const v = await from.node(st.slice(0, j));
    const u = await to.node(out);
    const a = v.acts[st[j]];
    const near = u.acts.map((x, i) => [x.t === a.t ? Math.abs((x.to ?? 0) / u.pot - (a.to ?? 0) / v.pot) : Infinity, i]).sort((x, y) => x[0] - y[0])[0];
    if (near[0] === Infinity) return null;
    out.push(near[1]);
  }
  return out;
}

/** This decision in another tree next to this one. labels: [the other, this one]; note: shown under the figures. */
export function compareWith(other, tree, v, st, { title, labels, note }) {
  const box = h("div.stackv.versus2");
  const draw = async (solve) => {
    let g;
    try {
      const at = await mapped(tree, other, st, solve);
      if (at === null) return fill(box, h("h3", title), h("p.soft", `This line does not exist in "${labels[0]}".`));
      if (at === false) return fill(box, h("h3", title), h("p.soft", `"${labels[0]}" has not been solved for this card yet.`), h("div.wrap", h("button.btn.small", { type: "button", onclick: () => { fill(box, h("p.soft", "Solving, to compare")); draw(true); } }, "Solve it to compare")));
      g = await other.node(at);
    } catch (e) {
      return fill(box, h("p.soft", String(e.message) === "stopped" ? "The comparison was stopped." : /rare/.test(e.message) ? "This line is too rare in one of them to compare." : plain(e)));
    }
    if (g.player !== v.player) return fill(box, h("p.soft", "Different players act here, so there is nothing to compare."));
    const p = v.player;
    const say = (x, n) => actLabel(x, { pot: n.pot });
    const all = [...v.acts.map((x) => [say(x, v), x]), ...g.acts.filter((x) => !v.acts.some((y) => say(y, v) === say(x, g))).map((x) => [say(x, g), x])];
    const of = (n, t) => {
      const i = n.acts.findIndex((x) => say(x, n) === t);
      return i < 0 ? null : n.mix[i];
    };
    const cell = (x) => (x === null ? h("span.soft", "no such size") : pct(x));
    const same = v.acts.length === g.acts.length && all.length === v.acts.length;
    const [a, b] = [g, v].map((n) => classes({ reach: n.reach[p], board: n.board, node: n }));
    const moved = !same ? [] : b.map((x, k) => {
      if (!x?.freq || !a[k]?.freq) return null;
      const d = x.freq.map((f, i) => f - a[k].freq[i]);
      const up = d.indexOf(Math.max(...d));
      return { k, up, gain: d[up], size: x.n * d[up] };
    }).filter((x) => x && x.gain > 0.1).sort((x, y) => y.size - x.size).slice(0, 8);
    const priced = !v.unpriced && !g.unpriced;
    const points = (x, y) => signed(Math.round(y * 100) - Math.round(x * 100), 0);
    fill(box, h("h3", title),
      h("table", h("thead", h("tr", ["Whole range", ...labels, "Change"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", all.map(([t, x]) => h("tr", h("td", h("i.key-dot", { style: { background: actColor(x, v.acts), "margin-right": "8px" } }), t), h("td", cell(of(g, t))), h("td", cell(of(v, t))), h("td", of(g, t) === null || of(v, t) === null ? "" : points(of(g, t), of(v, t))))),
          priced && h("tr", h("td", "Average EV, bb"), h("td", g.ev.toFixed(2)), h("td", v.ev.toFixed(2)), h("td", signed(+v.ev.toFixed(2) - +g.ev.toFixed(2)))))),
      note && h("p.soft.small", note),
      moved.length > 0 && [h("p.small", "Biggest changes by hand"), h("div.changes", moved.map((x) => h("span.tag.num", `${className(x.k)}: ${say(v.acts[x.up], v).toLowerCase()} +${(x.gain * 100).toFixed(0)}`)))]);
  };
  fill(box, h("p.soft", "Comparing"));
  draw(false);
  return box;
}
