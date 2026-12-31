// Every card that can come next in a pot with several players: what it does to everybody's equity, and how the next street is played on it.
// Equity is worked out here at once. Play is known for the cards that are stored; the rest is solved when the player asks for it, never by
// itself, and never on a flop. The counterpart for two players is study-runouts.js.
import { h, fill, pct, sum } from "./util.js";
import { RANKS, SUITS, deckWithout, pretty, rank, suit, symbol } from "./cards.js";
import { STREETS } from "./model.js";
import { mixFill } from "./grid.js";
import { actLabel, mixLine, plain, seg, share } from "./study-kit.js";
import { CARD_KINDS, cardKind, likeSuits } from "./study-runouts.js";
import { CROWD_OFF, crowdCards, inPieces } from "./study-multi-equity.js";
import { keptStreets, solveStreet } from "./multiway-solve.js";
import { howExact, roughest } from "./how-exact.js";

const mean = (l, f) => sum(l.map(f)) / (l.length || 1);
const LONGEST = { 3: 120000, 4: 30000 }; // ms for one card, by the cards on the board

/** How player q plays a street once those before have checked: {acts, mix, bet, pot, gain, settled}, or null where nobody checks to them. */
export function playedBy(pot, k, q) {
  let v = pot.node(k);
  while (v && v.p !== q) {
    const i = v.acts.findIndex((a) => a.t === "x");
    const to = i < 0 ? null : v.next(i);
    v = to?.node ? pot.node(k, to.node) : null;
  }
  return v && { acts: v.acts, mix: v.mix, pot: v.pot, bet: sum(v.mix.filter((_, i) => v.acts[i].t === "b")), gain: v.gain, settled: v.settled, how: howExact(v) };
}

/** The way from a decision to the next card if nobody bets any more: {path, end, says: [[place, action]]}, or null when that is not known. */
export function quietWay(pot, v) {
  const path = [...v.path];
  const says = [];
  for (let n = v; n && says.length < 9; n = pot.node(v.k, [...path])) { // a place keeps the array it is asked for
    const i = n.acts.findIndex((a) => a.t === "x" || a.t === "c");
    if (i < 0 || n.mix[i] < 0.01) return null;
    says.push([n, i]);
    path.push(i);
    const end = pot.ending(v.k, path);
    if (end) return { path, end, says };
  }
  return null;
}

const jobs = new WeakMap();
/** The cards after one line of a pot, and the solving of them, one after another. There is one for each line, however often it is drawn. */
export function cardJob(pot, k, path, end) {
  if (!jobs.has(pot)) jobs.set(pot, new Map());
  const all = jobs.get(pot);
  const key = [k, ...path].join(".");
  if (all.has(key)) return all.get(key);
  const board = pot.streets[k].cards;
  const deck = deckWithout(board);
  const suits = likeSuits(end.who.map((q) => end.reach[q]), board);
  const twin = (c) => c - suit(c) + suits[suit(c)];
  let stop = null;
  const job = {
    end, deck, now: null, at: null, error: "", ms: [], left: 0, hear: null,
    street: (c) => pot.after(k, path).find((n) => pot.streets[n].cards.at(-1) === c),
    /** The solved street that stands for this card: its own, or that of a suit that cannot be told apart from it. */
    known: (c) => [c, ...deck.filter((x) => x !== c && twin(x) === twin(c))].map(job.street).find((n) => n !== undefined),
    todo: () => [...new Set(deck.filter((c) => job.known(c) === undefined).map(twin))].sort((a, b) => b - a),
    /** One card for each kind that has none yet, from the middle of its kind. */
    samples: () => CARD_KINDS.map((_, i) => deck.filter((c) => cardKind(c, board) === i)).filter((l) => l.length && l.every((c) => job.known(c) === undefined)).map((l) => l[l.length >> 1]),
    /** What an earlier visit has solved and kept on the device. */
    recall: () => (job.asked ??= keptStreets(pot, k, path).then((n) => n && job.hear?.(true), () => {})),
    async run(list) {
      stopCards(pot);
      const mine = (stop = new AbortController());
      const wanted = [...list];
      Object.assign(job, { error: "", left: wanted.length, now: wanted[0] });
      job.hear?.(false);
      try {
        for (const c of wanted) {
          if (job.known(c) === undefined) {
            Object.assign(job, { now: c, at: null });
            const t = performance.now();
            job.hear?.(false);
            await solveStreet(pot, k, path, c, { signal: mine.signal, lane: "back", ms: LONGEST[board.length], onProgress: (p) => { if (stop === mine) (job.at = p), job.hear?.(false); } });
            job.ms.push(performance.now() - t);
          }
          job.left--;
          if (stop !== mine) return;
          job.hear?.(true);
        }
      } catch (e) {
        if (stop === mine && !e.stopped) job.error = plain(e);
      }
      if (stop !== mine) return;
      stop = null;
      Object.assign(job, { now: null, at: null, left: 0 });
      job.hear?.(true);
    },
    stop() {
      if (!stop) return;
      stop.abort();
      stop = null;
      Object.assign(job, { now: null, at: null, left: 0 });
      job.hear?.(true);
    },
  };
  all.set(key, job);
  return job;
}
/** Nothing is solved for a page that nobody looks at. */
export const stopCards = (pot) => jobs.get(pot)?.forEach((j) => j.stop());

const shifts = new WeakMap(); // by the array of ranges: {avg, cards}, once known

/**
 * The board of cards. o: {pot, v, q: whose figures, job or null, say: the line to the card in words, look, onLook(look), take(card) or null, shut: why the next street is not solved here, or nothing}
 */
export function crowdRunouts({ pot, v, q, job, say: line, look: first, onLook, take, shut }) {
  const board = v.board;
  const street = STREETS[board.length - 1].toLowerCase();
  const me = pot.names[q];
  const [reach, live] = job ? [job.end.reach, job.end.who] : [v.reach, v.live];
  const there = live.includes(q);
  const open = (c) => !!take && (!shut || job?.street(c) !== undefined);
  let look = job && there && first && !shut ? first : "eq";
  const cells = new Map();
  const el = h("div.runs", { role: "group", "aria-label": `Every ${street} card` }, [3, 2, 1, 0].flatMap((s) => Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + s;
    const b = h("button.run", { type: "button", class: `c-${SUITS[s]}`, disabled: board.includes(c) || !open(c), onclick: () => take?.(c) },
      h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c))), h("small.num"));
    cells.set(c, b);
    return b;
  })));
  const say = h("p.soft.small");
  const foot = h("div.stackv");
  const tools = h("div.run-tools");
  const status = h("span.soft.small", { role: "status" });
  const far = h("span.soft.num.small");
  const root = h("div.stackv.runouts", h("div.run-top", job && there && !shut ? seg([["eq", "Equity"], ["mix", "Strategy"]], look, (x) => { look = x; onLook?.(x); draw(); }, "What each card shows") : h("h3", "Equity by card")), tools, el, say, foot);
  const write = (c, { text = "", fill: f = "", title = "" }) => {
    const b = cells.get(c);
    b.classList.toggle("filled", !!f);
    b.classList.toggle("open", !!job && job.street(c) !== undefined);
    b.style.setProperty("--fill", f || "none");
    b.lastChild.textContent = text;
    b.setAttribute("aria-label", `${pretty(c)}${title ? ": " + title : ""}`);
    b.title = title;
  };

  function drawEquity() {
    const known = shifts.get(reach);
    if (!known) return void fill(say, `Working out what each ${street} card does`);
    const { avg, cards } = known;
    const list = [...cards].map(([c, e]) => [c, e]);
    if (!list.length) return void fill(say, "These ranges can hardly be held at the same time, so there is no equity to show.");
    for (const [c, e] of list) {
      if (!there) { write(c, {}); continue; }
      const d = e[q] - avg[q];
      const text = Math.abs(d) < 0.005 ? "0" : `${d > 0 ? "+" : "\u2212"}${Math.abs(d * 100).toFixed(0)}`;
      write(c, { text, fill: `linear-gradient(color-mix(in srgb,var(--t${d > 0 ? 0 : 1}) ${Math.round(Math.min(1, Math.abs(d) / 0.12) * 70)}%,var(--face)) 0 0)`, title: `${me} ${pct(e[q])} equity, ${text} points` });
    }
    fill(say, there ? `Change in ${me}'s equity, in points, on each ${street}${job ? ` after ${line}` : " with the ranges as they are now"}. It starts from ${pct(avg[q])}. Figures can be off by about ${pct(CROWD_OFF.card)}.` : `${me} is no longer in the hand then.`, take && job && !shut ? ` Tap a card to go there. Cards with a dot are solved already${board.length === 3 ? "; another turn can take a minute or two" : ""}.` : "", shut && ` ${shut}`);
    const rows = CARD_KINDS.map((t, k) => [t, list.filter(([c]) => cardKind(c, board) === k)]).filter(([, l]) => l.length);
    fill(foot, h("h3", "Everybody's equity by kind of card"), h("div.scroll", h("table.mw-table.run-table", { class: live.length > 5 ? "full" : "" }, h("thead", h("tr", h("th", { scope: "col" }, "Card"), live.map((p) => h("th", { scope: "col" }, pot.names[p])))),
      h("tbody", h("tr", h("th", { scope: "row" }, "Before it"), live.map((p) => h("td.num", pct(avg[p])))), rows.map(([t, l]) => h("tr", h("th", { scope: "row" }, t, h("small.soft.num", ` ${l.length}`)), live.map((p) => h("td.num", pct(mean(l, ([, e]) => e[p]))))))))));
  }

  function drawPlay() {
    const got = [];
    for (const c of job.deck) {
      const k = job.known(c);
      const x = k === undefined ? null : playedBy(pot, k, q);
      if (!x) {
        write(c, { title: k !== undefined ? `${me} is not checked to here` : job.now === c ? "being solved" : "not solved yet" });
        continue;
      }
      got.push({ c, ...x });
      write(c, { text: pct(x.bet), fill: mixFill(x.mix, x.acts), title: `${x.acts.map((a, i) => `${actLabel(a, { pot: x.pot })} ${share(x.mix[i])}`).join(", ")}${x.settled ? "" : ", not settled yet"}` });
    }
    const n = got.length;
    const worst = Math.max(...got.map((x) => x.gain));
    const rough = got.filter((x) => !x.settled).length;
    fill(say, !n ? `No ${street} is solved for ${me} after ${line}. Tap a card to solve it and go there, or solve several here.`
      : `How often ${me} bets when it is checked to them on the ${street}, after ${line}. ${roughest(got.map((x) => x.how)).tag}${n === 1 ? "" : ` on the roughest of these ${n} cards`}: one player could still gain about ${pct(worst, 1)} of the pot.${rough ? ` ${rough === 1 ? "One is" : `${rough} are`} not settled yet: take ${rough === 1 ? "it" : "them"} as a first impression.` : ""}${v.settled ? "" : ` The ranges come from this ${STREETS[board.length - 2].toLowerCase()}, which is not settled itself, so the ${street}s can be no better than that.`}`);
    const rows = CARD_KINDS.map((t, k) => [t, got.filter((x) => cardKind(x.c, board) === k)]).filter(([, l]) => l.length);
    const same = got.every((x) => x.acts.length === got[0].acts.length);
    fill(foot, n > 1 && [h("div.run-kinds", h("h3", "By kind of card"), rows.map(([t, l]) => h("div.run-kind.short", h("span", t, h("small.soft.num", ` ${l.length} of ${job.deck.filter((c) => cardKind(c, board) === CARD_KINDS.indexOf(t)).length}`)),
      same ? mixLine(got[0].acts.map((_, i) => mean(l, (x) => x.mix[i])), got[0].acts, got[0].pot) : h("span.txbar", h("i", { style: { width: pct(mean(l, (x) => x.bet), 1) } })), h("b.num", pct(mean(l, (x) => x.bet)))))),
    h("p.soft.small", `Plain averages over the ${n} cards solved. The figure is how often ${me} bets.`)]);
  }

  let shown = "";
  function drawTools() {
    if (!job || look !== "mix") return fill(tools), (shown = "");
    if (job.now !== null) {
      status.textContent = `Solving ${pretty(job.now)}${job.left > 1 ? `, ${job.left - 1} more after it` : ""}`;
      far.textContent = job.at?.gain ? `${pct(job.at.gain, 1)} of the pot from perfect play, goal ${pct(job.at.limit, 1)}` : "Starting the solver";
      if (shown !== "busy") fill(tools, status, far, h("button.btn.small", { type: "button", onclick: () => job.stop() }, "Stop"));
      shown = "busy";
      return;
    }
    shown = "";
    const [left, few] = [job.todo(), job.samples()];
    const each = job.ms.length ? mean(job.ms, (x) => x) : null;
    const wait = (n) => {
      if (each === null) return board.length === 3 ? "a minute or two each" : "a few seconds each";
      const s = (each * n) / 1000;
      return `about ${s < 90 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`}`;
    };
    fill(tools, job.error && h("p.small.warn", { role: "alert" }, job.error),
      few.length > 0 && few.length < left.length && h("button.btn.small", { type: "button", onclick: () => job.run(few) }, few.length === 1 ? `Solve ${pretty(few[0])}, a kind still missing` : `Solve one of each kind, ${few.length} cards`),
      left.length > 0 && h("button.btn.small.quiet", { type: "button", onclick: () => job.run(left) }, left.length < job.deck.length - 4 || job.deck.some((c) => job.known(c) !== undefined) ? `Solve the other ${left.length}` : `Solve all ${left.length} ${street}s`),
      left.length > 0 && h("span.soft.small", wait(few.length || left.length)));
  }

  function draw() {
    el.dataset.look = look;
    drawTools();
    if (look === "eq") fill(foot), drawEquity();
    else drawPlay();
  }
  if (job) {
    job.hear = (all) => root.isConnected && (all ? draw() : drawTools());
    job.recall();
  }
  draw();
  let begun = false;
  root.begin = () => {
    if (begun || shifts.has(reach)) return () => {};
    begun = true;
    return inPieces(crowdCards(reach, live, board), (r, done) => {
      if (done) shifts.set(reach, r), look === "eq" && draw();
      else if (look === "eq") fill(say, `Working out what each ${street} card does, ${pct(r.part)} done`);
    });
  };
  return root;
}
