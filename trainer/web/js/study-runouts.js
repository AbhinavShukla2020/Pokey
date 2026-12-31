// Every card that can come next, as a board of 13 by 4: how it moves the equity, and how the next street is played on it.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS, RANKS, SUITS, combo, name, pretty, rank, suit, symbol } from "./cards.js";
import { STREETS } from "./model.js";
import { stopSolve } from "./engine.js";
import { mixFill } from "./grid.js";
import { actLabel, ev2, evIn, plain, seg, share } from "./study-kit.js";
import { cardShifts, reachAfter } from "./study-parts.js";

const mean = (l, f) => sum(l.map(f)) / (l.length || 1);
const swapped = (c, s, t) => (suit(c) === s ? c - s + t : suit(c) === t ? c - t + s : c);

/** Suits that cannot be told apart here: swapping them changes neither the board nor either range. Returns 4 numbers, equal for alike suits. */
export function likeSuits(reach, board) {
  const on = [0, 1, 2, 3].map((s) => board.filter((c) => suit(c) === s).map(rank).sort().join());
  const out = [0, 1, 2, 3];
  for (let t = 1; t < 4; t++) for (let s = 0; s < t; s++) {
    if (out[t] !== t || out[s] !== s || on[s] !== on[t]) continue;
    if (reach.every((r) => r.every((x, c) => Math.abs(x - r[combo(swapped(COMBOS[c][0], s, t), swapped(COMBOS[c][1], s, t))]) < 0.004))) out[t] = s;
  }
  return out;
}

export const CARD_KINDS = ["Third card of a suit", "Pairs the board", "Overcard", "Lower card"];
/** What a card does to a board, by the first thing that fits: 0 to 3, see CARD_KINDS. */
export function cardKind(c, board) {
  if (board.filter((x) => suit(x) === suit(c)).length === 2) return 0;
  if (board.some((x) => rank(x) === rank(c))) return 1;
  return board.every((x) => rank(x) < rank(c)) ? 2 : 3;
}

/** How player p plays the street after a card: {acts, mix, bet, ev, exploit, facing: false}, or null where p has no choice. */
export async function playedOn(tree, steps, p) {
  if (!tree.has(steps)) return null;
  let v = await tree.node(steps);
  let gets = 1; // how often the other player leaves it to p
  if (v.player !== p) {
    const x = v.acts.findIndex((a) => a.t === "x");
    if (x < 0 || v.next(x) !== "node" || !tree.has([...steps, x])) return null;
    gets = v.mix[x];
    v = await tree.node([...steps, x]);
  }
  return { acts: v.acts, mix: v.mix, pot: v.pot, bet: sum(v.mix.filter((_, i) => v.acts[i].t === "b")), ev: v.ev, exploit: v.exploit, gets, rare: v.rare };
}

const jobs = new WeakMap();
const KEEP = 14; // cards whose whole street stays in memory
/** Solves card after card in the background. One job for each tree and line; it goes on while the player looks elsewhere. */
export function runoutJob(tree, steps, board, reach) {
  if (!jobs.has(tree)) jobs.set(tree, new Map());
  const all = jobs.get(tree);
  const key = steps.join(".");
  if (all.has(key)) return all.get(key);
  const suits = likeSuits(reach, board);
  const deck = tree.deck(board);
  const at = (c) => [...steps, name(c)];
  const twin = (c) => c - suit(c) + suits[suit(c)];
  const job = {
    running: false, error: "", now: null, ms: [], hear: null, deck,
    /** The card whose solution stands for this one, or null when neither is solved. */
    known: (c) => [c, ...deck.filter((x) => rank(x) === rank(c) && x !== c && twin(x) === twin(c))].find((x) => tree.has(at(x))) ?? null,
    todo: () => [...new Set(deck.filter((c) => job.known(c) === null).map(twin))].sort((a, b) => b - a),
    figures: async (c, p) => { const k = job.known(c); return k === null ? null : playedOn(tree, at(k), p); },
    async run() {
      if (job.running) return;
      Object.assign(job, { running: true, error: "" });
      const mine = [];
      try {
        for (const c of job.todo()) {
          if (!job.running) break;
          if (job.known(c) !== null) continue;
          job.now = c;
          const t = performance.now();
          job.hear?.();
          await tree.node(at(c), () => {});
          job.ms.push(performance.now() - t);
          // The first decisions of a street are enough for this board; the rest of old cards is let go.
          mine.push(at(c).join("."));
          if (mine.length > KEEP) {
            const old = mine.shift() + ".";
            for (const k of [...tree.cache.keys()]) if (k.startsWith(old) && k.slice(old.length).includes(".")) tree.cache.delete(k);
          }
        }
      } catch (e) {
        if (!/stopped/.test(e.message)) job.error = plain(e);
        else if (job.running) job.error = "Paused, because the solver was needed for another spot.";
      }
      Object.assign(job, { running: false, now: null });
      job.hear?.();
    },
    stop() {
      if (!job.running) return;
      job.running = false;
      stopSolve();
    },
  };
  all.set(key, job);
  return job;
}

const LOOKS = [["eq", "Equity"], ["mix", "Strategy"], ["ev", "EV"]];

/**
 * The board of cards. o: {tree, v, reach, names, p (whose figures), way: {steps, say} or null, now: the card taken, look, onLook, take(card)}
 */
export function runouts(o) {
  const { tree, reach, names, p } = o;
  const board = o.board;
  const street = STREETS[board.length - 1].toLowerCase();
  const job = o.way ? runoutJob(tree, o.way.steps, board, reach) : null;
  let look = o.look && job ? o.look : job && job.deck.some((c) => tree.has([...o.way.steps, name(c)])) ? "mix" : "eq";
  const shift = new Map();
  let avg = 0;
  const cells = new Map();
  const el = h("div.runs", { role: "group", "aria-label": `Every ${street} card` }, [3, 2, 1, 0].flatMap((s) => Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + s;
    const b = h("button.run", { type: "button", class: `c-${SUITS[s]}`, disabled: board.includes(c), "aria-pressed": String(o.now === c), onclick: () => o.take?.(c) },
      h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c))), h("small.num"));
    cells.set(c, b);
    return b;
  })));
  const say = h("p.soft.small");
  const foot = h("div.stackv");
  const tools = h("div.run-tools");
  const root = h("div.stackv.runouts", h("div.run-top", job ? seg(LOOKS, look, (x) => { look = x; o.onLook?.(x); draw(); }, "What each card shows") : h("h3", "Equity by card"), tools), el, say, foot);
  const write = (c, { text = "", fill: f = "", title, on = false }) => {
    const b = cells.get(c);
    b.classList.toggle("filled", !!f);
    b.classList.toggle("open", on);
    b.style.setProperty("--fill", f || "none");
    b.lastChild.textContent = text;
    b.setAttribute("aria-label", `${pretty(c)}${title ? ": " + title : ""}`);
    b.title = title || "";
  };
  let run = 0;
  async function draw() {
    const id = ++run;
    el.dataset.look = look;
    drawTools();
    if (look === "eq") return drawEquity();
    const got = [];
    for (const c of tree.deck(board)) {
      const x = await job.figures(c, p);
      if (id !== run) return;
      if (!x) {
        write(c, { title: job.now === c ? "being solved" : "not solved yet" });
        continue;
      }
      got.push({ c, ...x });
    }
    const evs = got.map((x) => x.ev);
    const [lo, hi] = [Math.min(...evs), Math.max(...evs)];
    for (const x of got) {
      const words = `${x.acts.map((a, i) => `${actLabel(a, { pot: x.pot })} ${share(x.mix[i])}`).join(", ")}, EV ${ev2(x.ev)}`;
      write(x.c, look === "mix" ? { text: pct(x.bet), fill: mixFill(x.mix, x.acts), title: words, on: true }
        : { text: x.ev.toFixed(Math.abs(x.ev) < 9.95 ? 1 : 0).replace("-0.0", "0.0"), fill: tint((x.ev - lo) / (hi - lo || 1)), title: words, on: true });
    }
    const worst = Math.max(...got.map((x) => x.exploit));
    fill(say, !got.length ? `No ${street} is solved for this line yet. ${o.way.say[0].toUpperCase() + o.way.say.slice(1)}, then each ${street} card gets its own solution.`
      : `${look === "mix" ? `How often ${names[p]} bets` : `What the spot is worth to ${names[p]}, in ${evIn()},`} ${p ? "after a check" : "first to act"} on each ${street}, after ${o.way.say}. Each within ${worst < 0.0005 ? "less than 0.1%" : pct(worst, 1)} of the pot of perfect play.`);
    got.length > 3 ? groups(got, id) : fill(foot);
  }
  const tint = (x) => `linear-gradient(color-mix(in oklab,var(--shade) ${Math.round(12 + 76 * x)}%,var(--face)) 0 0)`;
  /** The cards of one kind, picked in the table: the others step back. */
  let kind = null;
  const showKind = (groups) => {
    const on = kind && groups.find((g) => g.id === kind);
    for (const [c, b] of cells) b.classList.toggle("aside", !!on && !board.includes(c) && !on.cards.some((x) => x.c === c));
    foot.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind && !!on)));
  };
  const lines = { who: names[p], foe: names[1 - p], street };
  let kit = null;
  /** The cards by what they do to the board, with one sentence on what matters most. got: how the next street is played on the cards solved so far, or null for the equity alone. */
  async function groups(got, id) {
    const live = () => id === run && (el.isConnected || !root.parentNode);
    const box = h("section.run-groups", h("p.soft", "Sorting the cards"));
    if (!foot.querySelector(".run-groups")) fill(foot, box); // else what stands there stays until the new one is ready
    try {
      kit ??= await import("./card-groups.js");
      let r = reach;
      if (got) { // the next street is played with what is left after the bet and call, or the checks
        const last = await tree.node(o.way.steps.slice(0, -1));
        r = reachAfter(last, o.way.steps.at(-1));
      }
      const shifts = await cardShifts(r, board, () => live());
      if (!shifts || !live()) return;
      const d = await kit.cardFigures({ reach: r, board, shifts, p, plays: got && new Map(got.map((x) => [x.c, x])), live });
      if (!d || !live()) return;
      const list = kit.groupCards(d);
      const left = got && !d.solved ? d.cards.length - got.length : 0;
      const says = !left && kit.groupSays(d, lines);
      const points = (x) => { const n = Math.round(x * 100); return n ? `${n > 0 ? "+" : "\u2212"}${Math.abs(n)}` : "0"; };
      const row = (g) => {
        const ev = got && got.filter((x) => g.cards.some((y) => y.c === x.c));
        return h("button.run-kind.pick", { type: "button", "data-kind": g.id, "aria-pressed": "false", onclick: () => { kind = kind === g.id ? null : g.id; showKind(list); } },
          h("span", g.name, h("small.soft.num", ` ${g.cards.length} cards, comes ${pct(g.share)}`)),
          got ? h("span.txbar", h("i", { style: { width: pct(g.bet ?? 0, 1) } })) : h("span.soft.small", g.side ? `good for ${g.side > 0 ? lines.who : lines.foe}` : "helps neither clearly"),
          h("b.num", got ? (g.bet === null ? "\u2013" : pct(Math.round(g.bet * 20) / 20)) : points(g.up)), h("small.soft.num", got ? (ev.length ? `EV ${ev2(mean(ev, (x) => x.ev))}` : "") : `${pct(g.eq)} equity`));
      };
      fill(box, h("h3", "What the next card changes"), left ? h("p.soft", `Once all ${street} cards are solved, it says here which kind of card changes the plan most. ${left} to go.`)
        : h("div.run-say", h("p", says.text), says.why && h("p", says.why), says.figures && h("p.soft.small.num", says.figures)),
      h("div.run-kinds", list.map(row)), h("p.soft.small", got ? `The figure is how often ${names[p]} bets, to the nearest 5%. A gap under 10 points between kinds of cards is no clear difference, and one card alone says little.` : `The figure is what ${names[p]}'s equity gains or loses, in points. Tap a kind to see its cards.`));
      if (!box.isConnected) fill(foot, box);
      showKind(list);
    } catch (e) {
      if (live()) fill(foot, h("p.soft", plain(e)));
    }
  }
  function drawEquity() {
    fill(foot, h("p.soft", `Working out every ${street} card`));
    const paint = (c, e) => {
      const d = (e - avg) * (p ? -1 : 1);
      const text = Math.abs(d) < 0.005 ? "0" : `${d > 0 ? "+" : "\u2212"}${Math.abs(d * 100).toFixed(0)}`;
      // Tinted towards the player the card helps.
      const to = d > 0 ? p : 1 - p;
      write(c, { text, fill: `linear-gradient(color-mix(in srgb,var(--t${to}) ${Math.round(Math.min(1, Math.abs(d) / 0.12) * 70)}%,var(--face)) 0 0)`, on: !!o.way && tree.has([...o.way.steps, name(c)]), title: `${names[p]} ${pct(p ? 1 - e : e)} equity, ${text} points` });
    };
    fill(say, `Change in ${names[p]}'s equity, in points, if the ${street} came with both ranges as they are now.${o.take && o.way ? ` Tap a card to see it after ${o.way.say}.` : ""} Cards with a dot open at once, others are solved here.`);
    const id = run;
    cardShifts(reach, board, (c, e, a) => {
      if (id !== run || (shift.size && !el.isConnected)) return false;
      avg = a;
      shift.set(c, e);
      paint(c, e);
      return true;
    }).then((l) => {
      if (!l || id !== run) return;
      const mine = l.list.map(([c, e]) => [c, (e - l.avg) * (p ? -1 : 1)]).sort((a, b) => b[1] - a[1]);
      const few = (t, x) => h("div", h("p.small", t), h("p.run-few", x.map(([c]) => h("b", { class: "c-" + SUITS[suit(c)] }, pretty(c)))));
      groups(null, id).then(() => id === run && foot.append(h("div.best-two.best", few(`Best for ${names[p]}`, mine.slice(0, 6)), few(`Worst for ${names[p]}`, mine.slice(-6).reverse()))));
    }, () => id === run && fill(foot, h("p.soft", "Equity could not be worked out here.")));
  }
  function drawTools() {
    if (!job || look === "eq") return fill(tools);
    const left = job.todo().length;
    const each = job.ms.length ? mean(job.ms, (x) => x) : null;
    const time = each && left ? Math.round((each * left) / 1000) : null;
    const wait = time === null ? (board.length === 3 ? "a few seconds each" : "about a second each") : time < 1 ? "" : `about ${time < 90 ? `${time} s` : `${Math.round(time / 60)} min`}`;
    fill(tools, job.error && h("p.small.warn", job.error),
      job.running ? [h("span.soft.num.small", { role: "status" }, `Solving ${job.now === null ? "" : pretty(job.now)}, ${left} left${time ? `, ${wait}` : ""}`), h("button.btn.small", { type: "button", onclick: () => job.stop() }, "Stop")]
        : left > 0 && h("button.btn.small", { type: "button", onclick: () => job.run() }, job.deck.some((c) => job.known(c) !== null) ? `Solve the other ${left}` : `Solve all ${street}s`, wait && h("span.soft.num", wait)));
  }
  if (job) job.hear = () => el.isConnected && draw();
  draw();
  return root;
}
