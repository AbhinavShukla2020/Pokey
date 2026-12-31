// Custom solver: any two ranges on any flop, turn or river, solved here, and how to beat players who stray.
import { h, fill, ago, bb, pct, pick } from "./util.js";
import { COMBOS, name, parse, pretty, prettyAll } from "./cards.js";
import { SEATS } from "./model.js";
import { ENOUGH, LATE, Tree, libraryIndex } from "./tree.js";
import { sizeNote, stopSolve } from "./engine.js";
import { RARE_SAYS } from "./model.js";
import { after, lines, openStory, storedFlop, told } from "./study-story.js";
import { BORROWED, borrowed } from "./seats.js";
import { card, tableTop } from "./table.js";
import { MENU, NOT_STORED, deviceFlops, notHere } from "./menu.js";
import { canon } from "./flop-pool.js";
import { flopDistance, shape } from "./hhparse.js";
import { combosIn, postSpec, resolve, seg, spread } from "./study-kit.js";
import { before } from "./study-columns.js";
import { compareWith } from "./study-lock.js";
import { MATCHUPS, editRange, parseRange, presetLine, rangePreview, rangeText } from "./rangepicker.js";
import { deckPicker, walk } from "./study-walk.js";
import { spotAt } from "./playbook-link.js";
import { handFinder } from "./study-saved.js";

/** How the usual opponents stray from equilibrium: shifts in log-odds (see engine.leanAgainst). `label` stands in a narrow list, `as` in a sentence. */
export const FOES = {
  station: { label: "Caller", as: "a caller", lean: { fold: -1.2, bet: -0.3, raise: -0.5 }, blurb: "folds far too little and rarely bets or raises" },
  nit: { label: "Tight", as: "a tight player", lean: { fold: 0.8, bet: -0.5, raise: -0.5 }, blurb: "folds too much and bets or raises only strong hands" },
  maniac: { label: "Wild", as: "a wild player", lean: { fold: -0.4, bet: 1.0, raise: 0.8 }, blurb: "bets and raises far too often" },
};
/** The fewest cards that can be solved: a flop only where menu.js allows it. */
const fewest = () => (deviceFlops() ? 3 : 4);
/** A turn or river may take this long in ms: three sizes on both streets reach 0.2% in 30 to 40 s on wide ranges, in under a second on narrow ones. A slow device gets the time to finish. */
const PATIENCE = 600000;
const FLOP = [0.25, 0.33, 0.5, 0.75, 1, 1.3];
const RAISE = [0.5, 0.75, 1, 1.5];
const TURN = [0.33, 0.5, 0.75, 1, 1.5];
const RIVER = [0.33, 0.5, 0.75, 1, 1.3, 2];
const toRange = (r) => (typeof r === "string" ? parseRange(r).range : r?.length === 169 ? spread(r) : r && Float32Array.from(r)) || null;

/** Fields of a spot and the engine's names for them. Both players share each list. */
const SIZES = [["flop", "flopBet"], ["flopRaise", "flopRaise"], ["turn", "turnBet"], ["turnRaise", "turnRaise"], ["river", "riverBet"], ["riverRaise", "riverRaise"]];
const START = Object.fromEntries(SIZES.map(([k, e]) => [k, MENU[e]]));
/** The usual sizes, the same for every board and stack, until the player has chosen their own. */
const suit = (s) => !s.own && Object.assign(s, START);
/** Solves of this session, newest first: {id, s, tree, t}. */
let solves = [];
const KEEP = 6;
const list = (l) => l.map((x) => pct(x)).join(", ") || "none";
const streets = (s) => ["flop", "turn", "river"].slice(Math.max(3, s.board.length) - 3);
/** The sizes of every street still to come, raises included. */
const allSizes = (s) => streets(s).map((k) => `${k[0].toUpperCase() + k.slice(1)} bets ${list(s[k])}, raises ${list(s[k + "Raise"])}`).join(". ");
const FEW = "You chose fewer sizes than usual, so this is a simplified solution.";
const few = (s) => streets(s).some((k) => s[k].length < 2 || !s[k + "Raise"].length);
/** How seldom the line was that led to these hands, or undefined where none is known. */
const least = (s) => (s.story?.rare < 1 ? s.story.rare : s.rare);
const inWords = (s) => `${prettyAll(s.board)}${s.story ? `, ${s.story.words.replace("; ", ", ")}` : ""}, pot ${bb(s.pot)}, ${streets(s).map((k) => `${k} ${list(s[k])}`).join(", ")}${s.rake ? "" : ", no rake"}`;

const LATER = { 2: Object.fromEntries(Object.entries(MENU).filter(([k]) => !k.startsWith("flop"))), 3: { riverBet: MENU.riverBet, riverRaise: MENU.riverRaise } };
let kept = null; // the last spot set up, for as long as the app is open

/**
 * opt: {board, pot, stacks: [oop, ip], ranges: [oop, ip] as text, 169 or 1326 weights, names, title,
 *       line, conf: the preflop line that led here, rake, sizes, solve: true to start at once, steps, combo, foe, hero}
 */
export async function show(el, opt, ctx) {
  let w = null;
  let leaving = false;
  let quit = null; // ends the turn that is worked out for the form
  const past = solves.find((x) => x.id === opt.again);
  if (past) Object.assign(opt, { spot: { ...past.s }, solve: true, again: undefined, tree: past.tree });
  const given = opt.ranges || opt.board || opt.pot;
  if (!opt.spot) {
    const base = (!given && kept) || { board: parse("Ks8c3dJh"), sample: !given, names: ["OOP", "IP"], title: "Custom spot", rake: true, ...START };
    const s = (opt.spot = { ...base });
    if (!given && kept) { /* carry on with the last spot */ }
    else if (!opt.ranges) await preset(s, 0, MATCHUPS[0]);
    if (opt.ranges) {
      s.ranges = opt.ranges.map((r) => toRange(r) || new Float32Array(1326));
      // Slivers of range make a spot slow and teach nothing.
      Object.assign(s, { hint: opt.hint, rare: opt.rare });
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
    for (const [k, e] of SIZES) if (opt.sizes?.[e]) (s[k] = opt.sizes[e]), (s.own = true);
    if (opt.ranges) Object.assign(s, { line: opt.line, conf: opt.conf });
  }
  const s = opt.spot;
  if (opt.story && !past) {
    // A place that was kept: the hands are read off the stored flop again, since text cannot hold them suit by suit.
    const load = h("p", { role: "status" }, "Opening the solved flop");
    fill(el, h("div.load", load));
    const i = MATCHUPS.findIndex(([t]) => t === opt.title);
    const own = { ranges: s.ranges, pot: s.pot, stacks: s.stacks, rare: s.rare };
    try {
      await preset(s, i, MATCHUPS[i]);
      const x = storedFlop(await libraryIndex(), s);
      if (!x) throw new Error("no stored flop");
      await tellOn(s, x, opt.story, () => (load.textContent = "Working out the turn"));
    } catch (e) {
      if (leaving || !el.isConnected) return;
      console.warn("the story of a kept spot:", e.message);
      Object.assign(s, own, { story: undefined, preset: undefined });
    }
    opt.story = undefined;
    if (!el.isConnected) return;
  }
  // A spot kept from when flops were solved here opens as a form, which says what can be done with it.
  if ((opt.solve || opt.steps) && s.board.length >= fewest()) solve();
  else setup();
  return () => {
    leaving = true;
    quit?.();
    w?.stop();
    // The history keeps up to 40 pages. It keeps the name of a solve, not the solve: only the newest ones stay in memory, an older one is solved again from its spot.
    opt.again = solves.find((x) => x.tree === opt.tree)?.id ?? opt.again;
    opt.tree = undefined;
  };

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

    let waits = ""; // what the story before is waiting for
    const check = () => {
      const n = s.board.length;
      if (waits) {
        btn.disabled = true;
        btn.textContent = n === 5 ? "Solve the river" : "Solve the turn";
        return fill(warn, h("p.soft.small", waits));
      }
      const empty = s.ranges.findIndex((r) => combosIn(r, s.board) < 0.05);
      const money = s.pot > 0 && s.stacks.every((x) => x > 0);
      const bets = streets(s).every((k) => s[k].length);
      btn.disabled = n < fewest() || empty >= 0 || !money || !bets;
      btn.textContent = n === 5 ? "Solve the river" : n === 4 ? "Solve the turn" : n === 3 && fewest() < 4 ? "Solve the flop" : "Solve";
      const say = (...x) => fill(warn, h("div.notice", ...x));
      if (n === 3 && n < fewest()) noFlopHere(say);
      else if (n < 3) say(h("p", `Pick ${fewest() - n} more cards.`)); else if (empty >= 0) say(h("p", `${s.names[empty]}'s range has no hands left on this board.`));
      else if (!money) say(h("p", "The pot and both stacks must be more than zero."));
      else if (!bets) say(h("p", "Choose at least one bet size for each street."));
      else fill(warn, h("p.soft.small", ["Up to three minutes, since every turn and river is worked out too. You see how close it is as it goes.", "Takes a few seconds, up to a minute when both can hold many hands, longer on a slow device.", "Takes a few seconds."][n - 3]));
    };
    /** Three cards: the stored flop for these two players if there is one, else the nearest to it, or a turn card. */
    const noFlopHere = async (say) => {
      const now = [...s.board];
      const turn = "Add a turn card and it is solved from there.";
      say(h("p", `${NOT_STORED} ${turn}`));
      const ix = await libraryIndex().catch(() => []);
      if (String(now) !== String(s.board) || !el.isConnected) return;
      const deep = s.conf?.stack ?? 100;
      const mine = s.line && deep === 100 ? ix.filter((x) => shape(x.line, x.players) === shape(s.line, s.conf?.players)).map((x) => [flopDistance(s.board, parse(x.board)), x]).sort((a, b) => a[0] - b[0]) : [];
      const own = mine.find(([, x]) => canon(x.board) === canon(s.board.map(name).join("")))?.[1];
      const go = (x, text) => h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", x ? { id: x.id } : {}) }, text);
      if (own) return say(h("p", `This flop is solved already for these two players. For your own ranges or bet sizes, add a turn card.`), go(own, "Open the solved flop"));
      const near = mine[0]?.[1];
      say(h("p", `${NOT_STORED} ${turn}`), near ? go(near, `Open the closest solved flop, ${prettyAll(parse(near.board))}`) : ix.length > 0 && go(null, "Open solved flops"));
    };

    const typed = h("input", { type: "text", placeholder: "Or type it: Kd 8c 5h 2s", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": "Board as text" });
    typed.addEventListener("input", () => {
      const b = parse(typed.value);
      if (!b || b.length > 5) return;
      s.board = b;
      s.sample = false;
      drawBoard(false);
      typed.focus();
    });
    const flip = (c) => {
      if (s.sample && !s.board.includes(c)) s.board = []; // the first card of one's own takes the example away
      s.sample = false;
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
      hint.hidden = !s.sample;
      check();
      drawSizes();
      drawNote();
      tell();
    };
    const hint = h("p.soft.small", "This is an example. Tap a card to put in your own board.");
    const tools = h("div.tools", typed, h("button.btn", { type: "button", onclick: () => { s.board = []; s.sample = false; drawBoard(); } }, "Clear"),
      h("button.btn", { type: "button", onclick: () => {
        const n = Math.max(fewest(), s.board.length);
        s.board = [];
        s.sample = false;
        while (s.board.length < n) s.board.push(pick(Array.from({ length: 52 }, (_, c) => c).filter((c) => !s.board.includes(c))));
        drawBoard();
      } }, "Random"));
    const ranges = h("div.ranges");
    /** Once a range, the pot or a stack is changed, the preflop story no longer leads here, and its name would be wrong. */
    // Hands that are only an estimate, or come from a line seldom taken, stay that until both players have others.
    const own = (p) => {
      if (p !== undefined) s.typed = [0, 1].map((i) => i === p || !!s.typed?.[i]);
      const mine = s.typed?.every(Boolean);
      Object.assign(s, { rare: mine ? undefined : least(s), hint: mine ? undefined : s.hint, preset: undefined, story: undefined, base: undefined, line: undefined, conf: undefined, title: `${s.names.join(" vs ")}, your own spot` });
      from.value = "";
      nameOwn();
      drawNote();
      tell();
    };

    const drawRanges = () => {
      fill(ranges, s.ranges.map((r, p) => {
        const n = combosIn(r, []);
        return h("button.range-row", { type: "button", "aria-label": `Edit ${s.names[p]}'s range`, onclick: async () => {
          const x = await editRange({ range: r, title: `${s.names[p]}'s range` });
          if (!x || x.every((q, i) => Math.abs(q - r[i]) < 1e-6)) return;
          own(p);
          s.ranges = s.ranges.map((y, i) => (i === p ? x : y));
          drawRanges();
        } }, rangePreview(r), h("span", h("b", s.names[p]), h("span.soft", p ? "Acts last" : "Acts first"), h("span.soft.num", `${pct(n / 1326, 1)} of hands`), h("span.edit", "Edit")));
      }));
      check();
      drawNote();
    };

    const money = (label, get, put) => {
      const i = h("input", { type: "number", inputmode: "decimal", min: "0", step: "0.5", value: String(get()) });
      i.addEventListener("input", () => {
        const x = Math.min(1000, Math.max(0, parseFloat(i.value) || 0));
        if (Math.abs(x - get()) > 1e-6) own();
        put(x);
        check();
        drawSizes();
        drawNote();
      });
      return h("label", h("span", label), i);
    };
    const cash = h("div");
    const drawCash = () => fill(cash, h("div.fields", money("Pot, bb", () => s.pot, (x) => (s.pot = x)), [0, 1].map((p) => money(`${s.names[p]} stack`, () => s.stacks[p], (x) => (s.stacks = s.stacks.map((y, i) => (i === p ? x : y)))))));

    const sizes = (title, all, key, most) => {
      const box = h("div.wrap", { role: "group", "aria-label": title });
      const own = h("input", { type: "number", inputmode: "numeric", min: "10", max: "400", placeholder: "Other %", "aria-label": `${title}: another size in percent of the pot` });
      const flip = (x) => {
        if (s[key].includes(x)) s[key] = s[key].filter((y) => y !== x);
        else s[key] = [...s[key].slice(-(most - 1)), x].sort((a, b) => a - b);
        s.own = true;
        draw();
        check();
        drawTree();
      };
      own.addEventListener("change", () => {
        const x = Math.round(Math.min(400, Math.max(10, parseFloat(own.value) || 0))) / 100;
        const has = own.value !== "" && s[key].includes(x);
        own.value = "";
        if (x >= 0.1 && !has) flip(x);
      });
      const draw = () => fill(box, [...new Set([...all, ...s[key]])].sort((a, b) => a - b).map((x) => h("button.chip-btn", { type: "button", "aria-pressed": String(s[key].includes(x)), onclick: () => flip(x) }, pct(x))), own);
      draw();
      return h("div.size-row", h("p.small", title), box);
    };
    const tree = h("summary");
    const sizeBox = h("div.stackv");
    const drawTree = () => fill(tree, h("b", "Bet sizes and rake"), h("span.soft.num", `${allSizes(s)}. ${s.rake ? "Rake 5%" : "No rake"}`));
    let shownFor = 0;
    // Only the streets still to be played have sizes to choose.
    const drawSizes = () => {
      suit(s);
      drawTree();
      const from = Math.max(fewest(), s.board.length);
      const now = JSON.stringify([from, SIZES.map(([k]) => s[k])]);
      if (shownFor === now) return;
      shownFor = now;
      fill(sizeBox, from < 4 && [sizes("Flop bets, up to three", FLOP, "flop", 3), sizes("Flop raises, up to two", RAISE, "flopRaise", 2)],
        from < 5 && [sizes("Turn bets, up to three", TURN, "turn", 3), sizes("Turn raises, up to two", RAISE, "turnRaise", 2)],
        sizes("River bets, up to three", RIVER, "river", 3), sizes("River raises, up to two", RAISE, "riverRaise", 2));
    };

    const mine = h("option", { value: "" });
    const nameOwn = () => (mine.textContent = s.preset === undefined ? s.title : "Choose who is playing");
    nameOwn();
    const from = h("select", { "aria-label": "Who is playing" }, mine, MATCHUPS.map(([t], i) => h("option", { value: String(i) }, t)));
    if (s.preset !== undefined) from.value = String(s.preset);
    from.addEventListener("change", async () => {
      if (!from.value) return;
      await preset(s, +from.value, MATCHUPS[+from.value]);
      nameOwn();
      drawRanges();
      drawCash();
      tell();
    });
    /*
     * What happened before. On a flop that is stored for these two players, pot, stacks and hands follow from what they did there. On a river the
     * turn is worked out first, as in the walk. Without a stored flop nothing is made up: the hands from before the flop stay, and it says so.
     */
    const past = h("section.set-past", { hidden: true });
    let telling = 0;
    let turning = false;
    quit = () => turning && stopSolve();
    let toldOf = "";
    const tell = async (choice) => {
      const of = `${s.preset}|${s.board.length > 3 ? s.board.map(name).join("") : ""}`;
      if (!choice && of === toldOf) return;
      toldOf = of;
      const run = ++telling;
      const gone = () => run !== telling || leaving || !past.isConnected;
      if (turning) (turning = false), stopSolve();
      const show = (...x) => fill(past, h("h2", "What happened before?"), ...x);
      const wait = (t) => ((waits = t), check());
      const back = () => {
        if (s.story) Object.assign(s, s.base, { story: undefined, rare: undefined });
        drawRanges();
        drawCash();
      };
      past.hidden = s.preset === undefined || s.board.length < 4;
      if (past.hidden) {
        if (s.preset !== undefined) back();
        return wait("");
      }
      wait("Opening the solved flop");
      let x = null;
      let ix = [];
      try {
        ix = await libraryIndex();
        x = storedFlop(ix, s);
      } catch { /* said below */ }
      if (gone()) return;
      const flop = prettyAll(s.board.slice(0, 3));
      const walkIt = (st, steps, at) => ctx.open("flops", { id: st.x.id, steps, at: at ?? steps.length });
      const without = (why) => {
        back();
        waits = "";
        const kin = ix.filter((y) => shape(y.line, y.players) === shape(s.line, s.conf?.players) && Math.abs(y.pot - s.base.pot) < 0.02).map((y) => [flopDistance(s.board, parse(y.board)), y]).sort((p, q) => p[0] - q[0])[0]?.[1];
        show(h("p", `${why} What both still hold after a bet would be a guess, so these are the hands from before the flop, as if nobody had bet since.`), h("p.soft.small", "If there was a bet, set the pot and the hands yourself under Hands, pot and stacks."),
          kin && h("button.btn.small", { type: "button", onclick: () => ctx.open("flops", { id: kin.id }) }, `Walk through the closest solved flop, ${prettyAll(parse(kin.board))}`));
        check();
      };
      if (!x) return without(ix.length ? `${flop} is not solved for these two players.` : "The solved flops could not be loaded.");
      try {
        const st = await openStory(x, s);
        const all = await lines(st.tree);
        if (gone()) return;
        const same = (l, a) => a && l.find((y) => !y.none && y.steps.join(".") === a.join("."));
        const want = choice || (s.story?.id === x.id ? s.story : {});
        const first = same(all, want.flop) || same(all, [0, 0]) || all.find((y) => !y.none);
        const pick = (label, l, on, put) => {
          const el = h("select", { "aria-label": label }, [["", l.filter((y) => !y.none && !y.rare)], ["Seldom played", l.filter((y) => !y.none && y.rare)], ["Not played here, so no hands to go by", l.filter((y) => y.none)]].filter(([, y]) => y.length).map(([t, y]) => {
            const o = y.map((z) => h("option", { value: z.steps.join("."), selected: z === on, disabled: z.none }, z.words(s.names)));
            return t ? h("optgroup", { label: t }, o) : o;
          }));
          el.addEventListener("change", () => put(l.find((z) => z.steps.join(".") === el.value).steps));
          return h("label.set-street", h("span", label), el);
        };
        const river = s.board.length === 5;
        const onFlop = pick("On the flop", all, first, (steps) => tell({ flop: steps }));
        const links = (steps) => h("button.btn.quiet.small", { type: "button", onclick: () => walkIt(st, steps) }, "Walk through this hand");
        let turns = null;
        const turn = [...first.steps, st.card(s.board[3])];
        if (river) {
          if (!st.tree.has(turn)) {
            wait("Working out the turn first, a few seconds");
            show(onFlop, h("p.soft.small", { role: "status" }, "Working out the turn, to know what both still hold on the river."));
          }
          turning = true;
          const v = await st.tree.node(turn);
          if (gone()) return;
          if (!(v.exploit <= ENOUGH)) throw new Error("the turn did not come near enough");
          turns = await lines(st.tree, turn);
          if (gone()) return;
          turning = false;
        }
        const second = turns && (same(turns, want.turn) || same(turns, [...turn, 0, 0]) || turns.find((y) => !y.none));
        await tellOn(s, x, { flop: first.steps, ...(second && { turn: second.steps }) });
        if (gone()) return;
        drawRanges();
        drawCash();
        drawNote();
        const rare = first.rare || second?.rare;
        show(onFlop, second && pick("On the turn", turns, second, (steps) => tell({ flop: first.steps, turn: steps })),
          h("p", `Pot, stacks and hands follow from this. They come from ${river ? `the solved flop ${flop} and the turn, worked out just now` : `the solved flop ${flop}`}, if both play well.`),
          rare && h("p.notice", RARE_SAYS), links(second ? second.steps : turn));
        wait("");
      } catch (e) {
        if (gone()) return;
        const onTurn = turning;
        turning = false;
        console.warn("what happened before:", e.message);
        without(onTurn ? "The turn could not be worked out well enough here." : e.away ? notHere(`The solved flop ${flop}`) : `The solved flop ${flop} could not be loaded.`);
      }
    };
    // What the choice above put in, in words.
    const note = h("p.set-note");
    const inBrief = h("span.soft.num");
    const drawNote = () => {
      const [a, b] = s.names;
      fill(note, `${bb(s.pot)} bb in the pot, ${bb(Math.min(...s.stacks))} bb behind.`,
        s.story ? [` ${s.story.words[0].toUpperCase()}${s.story.words.slice(1)}. `, h("button.link", { type: "button", onclick: () => { past.scrollIntoView({ block: "center" }); past.querySelector("select")?.focus({ preventScroll: true }); } }, "Change what happened")] : s.preset !== undefined && s.board.length > 3 && " As if nobody had bet since the flop.");
      fill(inBrief, `${a} can hold ${pct(combosIn(s.ranges[0], []) / 1326)} of all hands, ${b} ${pct(combosIn(s.ranges[1], []) / 1326)}. Pot ${bb(s.pot)} bb.`);
    };
    const wide = innerWidth > 980 && innerHeight > 940;
    drawBoard();
    drawRanges();
    drawCash();
    fill(el, h("div.setup",
      h("p.set-lead", `Works out how two players should play ${deviceFlops() ? "a hand from the flop on" : "a hand from the turn or the river on"}. Say who is in, what lies on the table and what happened before, then press Solve. The rest is filled in.`),
      h("section.set-who", h("div.wk-say", h("h2", "Who is playing"), h("button.btn.quiet", { type: "button", onclick: () => handFinder((x) => ctx.open(x.mode, x)) }, "Open a hand you played")), from, note),
      h("section.set-board", h("h2", "On the table"), felt, hint, deck, tools),
      past,
      h("section.set-rest",
        h("details.other", { open: wide || s.preset === undefined }, h("summary", h("b", "Hands, pot and stacks"), inBrief), h("div.stackv", h("p.soft.small", "The hands each player can still have at this point. They matter more than anything else you put in."), ranges, cash)),
        h("details.other", { open: wide }, tree, h("div.stackv", sizeBox,
          h("p.soft.small", "In percent of the pot, the same for both players. All-in is added when the stacks are short enough. More sizes take longer to solve."),
          seg([[true, "Rake 5%, at most 4 bb"], [false, "No rake"]], s.rake, (v) => { s.rake = v; drawTree(); }, "Rake"))),
        h("details.other.set-trust", h("summary", h("b", "How far can I trust the answer?"), h("span.soft", "Close to exact for what you put in, and only for that")), h("div.stackv",
          h("p", `On a turn it aims to come within ${pct(LATE.turn.target, 1)} of the pot of perfect play, on a river nearer still. The answer says how near it came. If it stays more than ${pct(ENOUGH, 1)} away, you get no answer.`),
          h("p", "That holds for these hands and these bet sizes. If your opponent plays other hands, the best play can be another one."),
          h("p", "Two plays that are close to each other could swap places. Go by clear differences."),
          !deviceFlops() && h("p", "Flops are not solved here: this device cannot do that well enough. Those solved beforehand are under Solved flops.")))),
      h("div.solve-bar", warn, btn),
      solves.length > 0 && h("section.set-done", h("h2", "Solved this session"), h("div.sp-list", solves.map((x) => h("div.sp-row", h("button.sp-open", { type: "button", onclick: () => ctx.open("solver", { again: x.id }) }, h("b", x.s.title), h("span.soft.num", inWords(x.s))), h("span.soft.small", ago(x.t))))))));
  }

  function solve() {
    kept = s;
    suit(s);
    opt.solve = true;
    opt.steps ??= [];
    opt.foe ??= "gto";
    opt.hero ??= 1;
    // What was solved stays as it was, whatever is changed in the form afterwards.
    const was = { ...s };
    const mk = (lean) => new Tree({
      board: s.board, pot: s.pot, stacks: s.stacks, rake: s.rake ? undefined : "none", sizes: Object.fromEntries(SIZES.map(([k, e]) => [e, s[k]])), patience: PATIENCE, strict: true, hint: s.hint, began: least(s),
      // From a flop on, a turn or river is solved afresh with what is usual there, unless the player has chosen.
      ...(!s.own && s.board.length === 3 && { late: LATER }),
      ranges: s.ranges.map((r) => r.map((x, c) => (s.board.includes(COMBOS[c][0]) || s.board.includes(COMBOS[c][1]) ? 0 : x))), lean,
    });
    // After a line the solver seldom takes, the hands it began with are uncertain, and so is everything after: the tree says so at every step (RARE_SAYS).
    const gto = opt.tree || mk();
    opt.tree = gto;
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
      w?.swap(tree());
    }, "Which player you are"));
    const foes = h("select.foe", { "aria-label": "How the opponent plays" }, h("optgroup", { label: "The opponent plays" }, [["gto", "Perfect"], ...Object.entries(FOES).map(([k, f]) => [k, f.label])].map(([k, t]) => h("option", { value: k, selected: k === opt.foe }, t))));
    foes.addEventListener("change", () => {
      opt.foe = foes.value;
      say();
      drawWho();
      w?.swap(tree());
    });
    const slot = h("div.tool-slot");
    const versus = h("select.with", { "aria-label": "Compare with another solve" });
    const others = () => solves.filter((x) => x.tree !== gto && x.s.board.length === s.board.length);
    const drawOthers = () => {
      const l = others();
      versus.hidden = !l.length;
      fill(versus, h("option", { value: "" }, "Compare with"), l.map((x) => h("option", { value: x.id, selected: x.id === opt.vs }, `${x.s.title}: ${inWords(x.s)}`)));
    };
    versus.addEventListener("change", () => {
      opt.vs = versus.value;
      w.redraw();
    });
    // A solve is worth keeping once it has an answer.
    const note = () => {
      if (!gto.has([]) || solves.some((x) => x.tree === gto)) return;
      solves = [{ id: "v" + Date.now().toString(36), s: was, tree: gto, t: Date.now() }, ...solves].slice(0, KEEP);
      drawOthers();
    };
    drawOthers();
    ctx.head({ title: s.title, back: "Change the spot", onBack: () => ((opt.tree = undefined), setup()), tools: [foes, slot] });
    fill(el, h("div.foe-row", about, who), box);
    say();
    drawWho();
    // Where the ranges come from a preflop line the solver only knows roughly.
    const doubts = [few(s) && (gto.simple ? `${FEW} Nothing in it is graded.` : FEW)].filter(Boolean);
    const start = async (cols) => {
      if (s.line && s.conf) {
        doubts.push(...[await sizeNote(s.line, s.conf).catch(() => ""), (await borrowed(s.conf.players, s.conf.stack).catch(() => false)) && BORROWED].filter(Boolean));
        if (leaving || !box.isConnected) return;
      }
      w = walk(box, {
      before: cols, tree: tree(), names: s.names, title: s.title, pos: opt, drill: (v) => (s.preset === undefined ? null : postSpec(v, s.names, s.title.split(", ")[1])),
      plan: s.line && !s.story && s.names.every((x) => SEATS[s.conf?.players || 6].includes(x)) && ((v, st) => spotAt(tree(), { line: s.line, players: s.conf?.players || 6, seats: s.names.map((x) => SEATS[s.conf?.players || 6].indexOf(x)) }, v, st)), facts: [...(s.story ? [`What happened before: ${s.story.words}. Both ranges here come from the stored solution of this flop.`] : []), s.rake ? "Rake 5%, at most 4 bb." : "No rake.", ...doubts],
      open: (x) => ctx.open(x.mode, x), onBoard: () => ((opt.tree = undefined), setup()), tools: (b) => fill(slot, b),
      opts: () => ({ mode: "solver", solve: true, board: s.board.map(name).join(""), pot: s.pot, stacks: s.stacks, ranges: s.ranges.map(rangeText), names: s.names, title: s.title, ...(s.story && { story: { flop: s.story.flop, turn: s.story.turn } }), hint: s.hint, rare: least(s), rake: s.rake, line: s.line, conf: s.conf, sizes: Object.fromEntries(SIZES.map(([k, e]) => [e, s[k]])), foe: opt.foe, hero: opt.hero }),
      shown: note,
      // `now` is the solution on the screen. The first drawing comes before walk() has returned, so `w` may not be there yet.
      extra: (v, st, _, now) => {
        const foe = FOES[opt.foe];
        const x = solves.find((y) => y.id === opt.vs && y.tree !== gto);
        return [doubts.map((t) => h("p.notice", t)), versus, foe && compareWith(gto, now, v, st, v.player === opt.hero ? { title: `Your play against ${foe.as}`, labels: ["Perfect", "Adjusted"], note: "The EV of perfect play is against a perfect opponent, so the change is not all yours to win by adjusting: part of it is the opponent's own mistakes." } : { title: `How ${foe.as} strays`, labels: ["Perfect", foe.label] }),
          x && compareWith(x.tree, now, v, st, { title: "Next to the other solve", labels: ["Other", "This one"], note: `The other solve: ${inWords(x.s)}.` })];
      },
    });
    };
    const story = async () => {
      if (!was.story) return [];
      const x = (await libraryIndex()).find((y) => y.id === was.story.id);
      return told(await openStory(x, was), was.story.turn || was.story.flop, was.names, [was.board.slice(0, 3), [was.board[3]]], (steps, at) => ctx.open("flops", { id: x.id, steps, at }));
    };
    if (!s.line) start([]);
    else Promise.all([before(s.line, s.conf, ctx.open).catch(() => []), story().catch(() => [])]).then((c) => !leaving && box.isConnected && start(c.flat()));
  }
}

/** Fill a spot from a preflop line that ends with two players on the flop. */
async function preset(s, i, [title, line]) {
  const pf = await presetLine(line);
  const live = pf.seats.map((x, p) => p).filter((p) => !pf.seats[p].folded);
  if (!pf.over || live.length !== 2) throw new Error("That preflop line does not lead to a flop for two players.");
  Object.assign(s, {
    preset: i, title, line: await resolve(line.split(" "), { players: 6, stack: 100 }), conf: { players: 6, stack: 100 }, names: live.map((p) => SEATS[6][p]), pot: pf.pot, stacks: live.map((p) => pf.seats[p].stack),
    // Slivers of range make a spot slow and teach nothing.
    ranges: live.map((p) => spread(pf.seats[p].reach.map((x) => (x < 0.02 ? 0 : x)))), story: undefined, hint: undefined, rare: undefined, typed: undefined,
  });
  s.base = { pot: s.pot, stacks: s.stacks, ranges: s.ranges };
}

/** Puts pot, stacks and hands after `story` ({flop, turn}: steps in the stored tree) into the spot. `slow()` is told when the turn has to be solved for it. */
async function tellOn(s, x, story, slow) {
  const st = await openStory(x, s);
  const steps = story.turn || story.flop;
  if (story.turn && !st.tree.has(story.turn.slice(0, story.flop.length + 1))) slow?.();
  const now = await after(st, steps);
  const words = [];
  for (const [from, want] of [[[], story.flop], story.turn && [story.turn.slice(0, story.flop.length + 1), story.turn]].filter(Boolean)) {
    const l = (await lines(st.tree, from)).find((y) => y.steps.join(".") === want.join("."));
    words.push(`${from.length ? "on the turn" : "on the flop"} ${l ? l.words(s.names).replace(/^Nobody/, "nobody") : "a line of its own"}`);
  }
  Object.assign(s, { pot: now.pot, stacks: now.stacks, ranges: now.ranges, rare: undefined, story: { id: x.id, flop: story.flop, turn: story.turn, rare: now.rare, words: words.join("; ") } });
}
