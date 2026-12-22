// Custom solver: any two ranges on any flop, turn or river, solved here, and how to beat players who stray.
import { h, fill, bb, pct, signed, pick } from "./util.js";
import { COMBOS, className, name, parse, pretty } from "./cards.js";
import { SEATS, actColor, actLabel } from "./model.js";
import { Tree, libraryIndex } from "./tree.js";
import { card, tableTop } from "./table.js";
import { classes, combosIn, postSpec, seg, spread } from "./study-kit.js";
import { MATCHUPS, editRange, parseRange, presetLine, rangePreview } from "./rangepicker.js";
import { deckPicker, walk } from "./study-walk.js";

/** How the usual opponents stray from equilibrium: shifts in log-odds (see engine.leanAgainst). */
export const FOES = {
  station: { label: "Station", lean: { fold: -1.2, bet: -0.3, raise: -0.5 }, blurb: "folds far too little and rarely bets or raises" },
  nit: { label: "Nit", lean: { fold: 0.8, bet: -0.5, raise: -0.5 }, blurb: "folds too much and bets or raises only strong hands" },
  maniac: { label: "Maniac", lean: { fold: -0.4, bet: 1.0, raise: 0.8 }, blurb: "bets and raises far too often" },
};
/** Whether tree.js can solve a flop from nothing. The form offers three-card boards once this is true. */
const FLOPS = true;
const FEWEST = FLOPS ? 3 : 4;
const TURN = [0.33, 0.5, 0.75, 1, 1.5];
const RIVER = [0.33, 0.5, 0.75, 1, 1.3, 2];
const toRange = (r) => (typeof r === "string" ? parseRange(r).range : r?.length === 169 ? spread(r) : r && Float32Array.from(r)) || null;

let kept = null; // the last spot set up, for as long as the app is open

/**
 * opt: {board, pot, stacks: [oop, ip], ranges: [oop, ip] as text, 169 or 1326 weights, names, title,
 *       rake, sizes, solve: true to start at once, steps, combo, foe, hero}
 */
export async function show(el, opt, ctx) {
  let w = null;
  const given = opt.ranges || opt.board || opt.pot;
  if (!opt.spot) {
    const base = (!given && kept) || { board: parse("Kd8c5h2s"), names: ["OOP", "IP"], title: "Custom spot", rake: true, turn: [0.5, 1], river: [0.75] };
    const s = (opt.spot = { ...base });
    if (!given && kept) { /* carry on with the last spot */ }
    else if (!opt.ranges) await preset(s, 0, MATCHUPS[0]);
    if (opt.ranges) {
      s.ranges = opt.ranges.map((r) => toRange(r) || new Float32Array(1326));
      // Slivers of range make a spot slow and teach nothing.
      if (opt.ranges[0].length === 169) s.ranges = s.ranges.map((r) => r.map((x) => (x < 0.02 ? 0 : x)));
      s.names = opt.names || base.names;
      s.title = opt.title || base.title;
      s.preset = undefined;
      s.pot = 5.5;
      s.stacks = [97.5, 97.5];
    }
    if (opt.board !== undefined) s.board = (typeof opt.board === "string" ? parse(opt.board) : opt.board) || [];
    if (opt.pot) s.pot = opt.pot;
    if (opt.stacks) s.stacks = [...opt.stacks];
    if (opt.rake !== undefined) s.rake = opt.rake !== "none" && !!opt.rake;
    if (opt.sizes?.turnBet) s.turn = opt.sizes.turnBet;
    if (opt.sizes?.riverBet) s.river = opt.sizes.riverBet;
  }
  const s = opt.spot;
  if (opt.solve || opt.steps) solve();
  else setup();
  return () => w?.stop();

  function setup() {
    w?.stop();
    w = null;
    opt.solve = false;
    kept = s;
    ctx.head(null);
    const felt = h("div.wk-felt.pick");
    const deck = h("div");
    const warn = h("div", { role: "status" });
    const btn = h("button.btn.main", { type: "button", onclick: () => { opt.steps = []; opt.at = 0; opt.k = null; opt.combo = null; opt.foe = "gto"; solve(); } });

    const check = () => {
      const n = s.board.length;
      const empty = s.ranges.findIndex((r) => combosIn(r, s.board) < 0.05);
      const money = s.pot > 0 && s.stacks.every((x) => x > 0);
      btn.disabled = n < FEWEST || empty >= 0 || !money || !s.turn.length || !s.river.length;
      btn.textContent = n === 5 ? "Solve the river" : n === 4 ? "Solve the turn" : n === 3 && FLOPS ? "Solve the flop" : "Solve";
      const say = (...x) => fill(warn, h("div.notice", ...x));
      if (n < FEWEST) {
        say(h("p", n === 3 ? "Add a turn card to solve from there. Whole flops are in the library." : `Pick ${FEWEST - n} more card${FEWEST - n === 1 ? "" : "s"}.`),
          n === 3 && h("button.btn.small", { type: "button", onclick: () => openLibrary() }, "Open solved flops"));
      } else if (empty >= 0) say(h("p", `${s.names[empty]}'s range has no hands left on this board.`));
      else if (!money) say(h("p", "The pot and both stacks must be more than zero."));
      else if (!s.turn.length || !s.river.length) say(h("p", "Choose at least one bet size for each street."));
      else fill(warn, h("p.soft.small", ["Up to a minute, since every turn and river is worked out too. You see how close it is as it goes.", "Up to 20 seconds. You see how close it is as it goes.", "A few seconds."][n - 3]));
    };
    const openLibrary = async () => {
      const ix = await libraryIndex().catch(() => []);
      const key = (b) => [...b].sort((a, c) => a - c).join();
      const hit = ix.find((x) => key(parse(x.board)) === key(s.board));
      ctx.open("flops", hit ? { id: hit.id } : {});
    };

    const typed = h("input", { type: "text", placeholder: "Or type it: Kd 8c 5h 2s", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": "Board as text" });
    typed.addEventListener("input", () => {
      const b = parse(typed.value);
      if (!b || b.length > 5) return;
      s.board = b;
      drawBoard(false);
      typed.focus();
    });
    const flip = (c) => {
      if (s.board.includes(c)) s.board = s.board.filter((x) => x !== c);
      else if (s.board.length < 5) s.board = [...s.board, c];
      else return;
      drawBoard();
    };
    const drawBoard = (write = true) => {
      if (write) typed.value = s.board.map(name).join(" ");
      fill(felt, tableTop(), h("div.wk-mid", { style: { "--n": 5 } }, h("div.board", [0, 1, 2, 3, 4].map((i) => (s.board[i] === undefined ? h("span.slot", { "aria-hidden": "true" })
        : h("button.unpick", { type: "button", "aria-label": `Take ${pretty(s.board[i])} off the board`, onclick: () => flip(s.board[i]) }, card(s.board[i])))))));
      const y = document.activeElement?.closest?.(".deck") && document.activeElement.getAttribute("aria-label");
      fill(deck, deckPicker({ on: s.board, onPick: flip }));
      if (y) deck.querySelector(`[aria-label="${y}"]`)?.focus();
      check();
    };
    const tools = h("div.tools", typed, h("button.btn", { type: "button", onclick: () => { s.board = []; drawBoard(); } }, "Clear"),
      h("button.btn", { type: "button", onclick: () => {
        const n = Math.max(FEWEST, s.board.length);
        s.board = [];
        while (s.board.length < n) s.board.push(pick(Array.from({ length: 52 }, (_, c) => c).filter((c) => !s.board.includes(c))));
        drawBoard();
      } }, "Random"));
    const ranges = h("div.ranges");

    const drawRanges = () => {
      fill(ranges, s.ranges.map((r, p) => {
        const n = combosIn(r, []);
        return h("button.range-row", { type: "button", "aria-label": `Edit ${s.names[p]}'s range`, onclick: async () => {
          const x = await editRange({ range: r, title: `${s.names[p]}'s range` });
          if (!x) return;
          s.ranges = s.ranges.map((y, i) => (i === p ? x : y));
          drawRanges();
        } }, rangePreview(r), h("span", h("b", s.names[p]), h("span.soft", p ? "Acts last" : "Acts first"), h("span.soft.num", `${pct(n / 1326, 1)} of hands`), h("span.edit", "Edit")));
      }));
      check();
    };

    const money = (label, get, put) => {
      const i = h("input", { type: "number", inputmode: "decimal", min: "0", step: "0.5", value: String(get()) });
      i.addEventListener("input", () => (put(Math.min(1000, Math.max(0, parseFloat(i.value) || 0))), check()));
      return h("label", h("span", label), i);
    };
    const cash = h("div");
    const drawCash = () => fill(cash, h("div.fields", money("Pot, bb", () => s.pot, (x) => (s.pot = x)), [0, 1].map((p) => money(`${s.names[p]} stack`, () => s.stacks[p], (x) => (s.stacks = s.stacks.map((y, i) => (i === p ? x : y)))))));

    const sizes = (title, all, key, most) => {
      const box = h("div.wrap", { role: "group", "aria-label": title });
      const draw = () => fill(box, all.map((x) => h("button.chip-btn", { type: "button", "aria-pressed": String(s[key].includes(x)), onclick: () => {
        if (s[key].includes(x)) s[key] = s[key].filter((y) => y !== x);
        else s[key] = [...s[key].slice(-(most - 1)), x].sort((a, b) => a - b);
        draw();
        check();
        drawTree();
      } }, pct(x))));
      draw();
      return h("div", h("p.small", title), box);
    };
    const tree = h("summary");
    const drawTree = () => fill(tree, h("b", "Bet sizes and rake"), h("span.soft.num", `Turn ${s.turn.map((x) => pct(x)).join(", ") || "none"}. River ${s.river.map((x) => pct(x)).join(", ") || "none"}. ${s.rake ? "Rake 5%" : "No rake"}`));

    const from = h("select", { "aria-label": "Start from a preflop spot" }, h("option", { value: "" }, "Start from a preflop spot"), MATCHUPS.map(([t], i) => h("option", { value: String(i) }, t)));
    if (s.preset !== undefined) from.value = String(s.preset);
    from.addEventListener("change", async () => {
      if (!from.value) return;
      await preset(s, +from.value, MATCHUPS[+from.value]);
      drawRanges();
      drawCash();
    });
    drawBoard();
    drawRanges();
    drawCash();
    drawTree();
    fill(el, h("div.setup",
      h("section.set-board", h("h2", "Board"), felt, deck, tools),
      h("section.set-rest", h("h2", "Who is playing"), from, ranges, cash,
        h("details.other", { open: innerWidth > 980 }, tree, h("div.stackv", sizes("Turn bets, as a share of the pot, up to three", TURN, "turn", 3), sizes("River bets, up to three", RIVER, "river", 3),
          h("p.soft.small", "Raises are 75% of the pot, plus all-in when the stacks are short enough. More sizes take longer to solve."),
          seg([[true, "Rake 5%, at most 4 bb"], [false, "No rake"]], s.rake, (v) => { s.rake = v; drawTree(); }, "Rake")))),
      h("div.solve-bar", warn, btn)));
  }

  function solve() {
    kept = s;
    opt.solve = true;
    opt.steps ??= [];
    opt.foe ??= "gto";
    opt.hero ??= 1;
    const mk = (lean) => new Tree({
      board: s.board, pot: s.pot, stacks: s.stacks, rake: s.rake ? undefined : "none", sizes: { turnBet: s.turn, riverBet: s.river },
      ranges: s.ranges.map((r) => r.map((x, c) => (s.board.includes(COMBOS[c][0]) || s.board.includes(COMBOS[c][1]) ? 0 : x))), lean,
    });
    const gto = mk();
    let bent = {};
    const tree = () => (opt.foe === "gto" ? gto : (bent[opt.foe] ??= mk({ ...FOES[opt.foe].lean, foe: 1 - opt.hero })));
    const box = h("div");
    const who = h("div");
    const about = h("p.soft.small");
    const say = () => fill(about, opt.foe === "gto" ? null : `${s.names[1 - opt.hero]} ${FOES[opt.foe].blurb}. ${s.names[opt.hero]} plays the best answer, while still allowing a 15% chance that the read is wrong.${s.board.length === 3 ? " The adjustment starts on the turn." : ""}`);
    const drawWho = () => fill(who, opt.foe === "gto" ? null : seg([0, 1].map((p) => [p, `You are ${s.names[p]}`]), opt.hero, (v) => {
      opt.hero = v;
      bent = {};
      say();
      w.swap(tree());
    }, "Which player you are"));
    const foes = h("select.foe", { "aria-label": "Opponent" }, [["gto", "vs GTO"], ...Object.entries(FOES).map(([k, f]) => [k, `vs ${f.label.toLowerCase()}`])].map(([k, t]) => h("option", { value: k, selected: k === opt.foe }, t)));
    foes.addEventListener("change", () => {
      opt.foe = foes.value;
      say();
      drawWho();
      w.swap(tree());
    });
    ctx.head({ title: s.title, back: "Change the spot", onBack: setup, tools: foes });
    fill(el, h("div.foe-row", about, who), box);
    say();
    drawWho();
    w = walk(box, { tree: tree(), names: s.names, title: s.title, pos: opt, drill: (v) => (s.preset === undefined ? null : postSpec(v, s.names, s.title.split(", ")[1])), facts: [s.rake ? "Rake 5%, at most 4 bb." : "No rake."], extra: (v, st) => (opt.foe === "gto" ? null : compare(gto, v, st)) });
  }

  /** What changes against this opponent, next to equilibrium. */
  function compare(gto, v, st) {
    const box = h("div.stackv.versus");
    const mine = v.player === opt.hero;
    const foe = FOES[opt.foe].label.toLowerCase();
    const draw = async () => {
      let g;
      try {
        g = await gto.node(st);
      } catch (e) {
        return fill(box, h("p.soft", String(e.message) === "stopped" ? "The comparison was stopped." : "This line is too rare in equilibrium to compare."));
      }
      if (g.acts.length !== v.acts.length) return fill(box, h("p.soft", "The options differ in equilibrium here, so there is nothing to compare."));
      const p = v.player;
      const a = classes({ reach: g.reach[p], board: g.board, node: g });
      const b = classes({ reach: v.reach[p], board: v.board, node: v });
      const moved = b.map((x, k) => {
        if (!x?.freq || !a[k]?.freq) return null;
        const d = x.freq.map((f, i) => f - a[k].freq[i]);
        const up = d.indexOf(Math.max(...d));
        return { k, up, gain: d[up], size: x.n * d[up] };
      }).filter((x) => x && x.gain > 0.1).sort((x, y) => y.size - x.size).slice(0, 8);
      fill(box, h("h3", mine ? `Your play against a ${foe}` : `How the ${foe} strays`),
        h("table", h("thead", h("tr", h("th", { scope: "col" }, "Whole range"), h("th", { scope: "col" }, "GTO"), h("th", { scope: "col" }, mine ? "Adjusted" : FOES[opt.foe].label), h("th", { scope: "col" }, "Change"))),
          h("tbody", v.acts.map((x, i) => h("tr", h("td", h("i.key-dot", { style: { background: actColor(x, v.acts), "margin-right": "8px" } }), actLabel(x, { pot: v.pot })), h("td", pct(g.mix[i])), h("td", pct(v.mix[i])), h("td", signed(Math.round(v.mix[i] * 100) - Math.round(g.mix[i] * 100), 0)))),
            mine && h("tr", h("td", "Average EV, bb"), h("td", g.ev.toFixed(2)), h("td", v.ev.toFixed(2)), h("td", signed(+v.ev.toFixed(2) - +g.ev.toFixed(2)))))),
        mine && h("p.soft.small", "GTO's EV is against a perfect opponent, so the change is not all yours to win by adjusting: part of it is the opponent's own mistakes."),
        moved.length > 0 && [h("p.small", "Biggest changes by hand"), h("div.changes", moved.map((x) => h("span.tag.num", `${className(x.k)}: ${actLabel(v.acts[x.up], { pot: v.pot }).toLowerCase()} +${(x.gain * 100).toFixed(0)}`)))]);
    };
    if (gto.has(st)) draw();
    else fill(box, h("p.soft", "The equilibrium for this card has not been solved yet."), h("button.btn.small", { type: "button", onclick: () => { fill(box, h("p.soft", "Solving the equilibrium to compare")); draw(); } }, "Compare with GTO"));
    return box;
  }
}

/** Fill a spot from a preflop line that ends with two players on the flop. */
async function preset(s, i, [title, line]) {
  const pf = await presetLine(line);
  const live = pf.seats.map((x, p) => p).filter((p) => !pf.seats[p].folded);
  if (!pf.over || live.length !== 2) throw new Error("That preflop line does not lead to a flop for two players.");
  Object.assign(s, {
    preset: i, title, names: live.map((p) => SEATS[6][p]), pot: pf.pot, stacks: live.map((p) => pf.seats[p].stack),
    // Slivers of range make a spot slow and teach nothing.
    ranges: live.map((p) => spread(pf.seats[p].reach.map((x) => (x < 0.02 ? 0 : x)))),
  });
}
