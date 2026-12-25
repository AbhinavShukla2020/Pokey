// Entering or correcting a hand by tapping: the table, your cards, then only what the rules allow, one action
// at a time. The next step always waits at the bottom, under the thumb, and every step can be undone. Also the page on which a pasted or described hand is shown back before it is used.
import { h, fill } from "./util.js";
import { icon } from "./app.js";
import { SEATS, STREETS, actColor } from "./model.js";
import { prettyAll } from "./cards.js";
import { cardPicker, seg } from "./tools.js";
import { settings } from "./settings.js";
import { blinds } from "./table-money.js";
import { cardRow } from "./table.js";
import { blank, fit, follow, inChipsOf, inOrder, money, moveSeat, plainSuit, problem, says, settleSuits, suitWords, unsureWords } from "./hand.js";
import { handTable } from "./hand-strip.js";
import { isHistory, describe, pasted } from "./hand-words.js";
import { aiReady } from "./ai.js";

const CLOSE = "M6 6l12 12M18 6L6 18";
const UNDO = "M8.5 5.5L4 10l4.5 4.5M4.5 10H14a5 5 0 010 10h-3";
const STAKES = [[0.05, 0.1], [0.1, 0.25], [0.5, 1], [1, 2], [1, 3], [2, 5]];
const LAST = { bb: 2, sb: 1, live: true, n: 8 }; // what the player used last, for the next hand
const SEAT = { BTN: "the dealer button", CO: "right before the button", SB: "small blind", BB: "big blind", UTG: "first to act" };
const btn = (cls, text, onclick, o = {}) => h("button.btn" + cls, { type: "button", onclick, ...o }, text);

/** A page over the page. Returns {el, close}. Escape and the back button close it. */
export function sheet(title, body, onClose) {
  const before = document.activeElement;
  const head = h("h2", { id: "hb-title" }, title);
  const el = h("div.hb-over", h("section.hb", { role: "dialog", "aria-modal": "true", "aria-labelledby": "hb-title", tabindex: -1 },
    h("header.hb-head", head, h("button.btn.quiet.ticon", { type: "button", "aria-label": "Close", onclick: () => close() }, icon(CLOSE))), body));
  const app = document.getElementById("app");
  let open = true;
  const close = (silent) => {
    if (!open) return;
    open = false;
    el.remove();
    if (app) app.inert = false;
    removeEventListener("hashchange", close);
    if (before?.isConnected) before.focus({ preventScroll: true });
    if (silent !== true) onClose?.();
  };
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault(), close();
    e.stopPropagation();
  });
  addEventListener("hashchange", close);
  document.body.append(el);
  if (app) app.inert = true;
  el.firstChild.focus({ preventScroll: true });
  return { el, close, title: (t) => (head.textContent = t) };
}

/** opts: {title, use: label of the button, notes: true to show what was assumed}. done(hand) is called once. */
export function openBuilder(start, done, { title = "Enter a hand", use = "Use this hand", read = false } = {}) {
  let hand = start ? structuredClone(start) : blank({ n: LAST.n, sb: LAST.sb, bb: LAST.bb, live: LAST.live, hero: LAST.n - 1, stakes: undefined });
  // Until the player has said how they play, a hand starts as most live ones do: $1/$2, eight players.
  const own = (settings().game || settings().stakes !== "NL10") && settings().game !== "unsure" && blinds(settings().stakes);
  if (!start && own && !LAST.used) hand = blank({ n: settings().seats, ...own, live: /^live/.test(settings().stakes) });
  const top = h("div.hb-part");
  const cards = h("div.hb-part");
  const story = h("div.hb-part");
  const pad = h("div.hb-pad"); // the next step
  const foot = h("footer.hb-foot");
  const view = h("div.hb-view"); // the hand so far on a table, where there is room beside the form
  const scroll = h("div.hb-body", top, cards, story);
  const box = sheet(title, [view, scroll, pad, foot]);
  box.el.firstChild.classList.add("two");
  const m = (x) => money(hand, x);
  let sizing = null; // the amount being typed, in the hand's money
  let tableOpen = false;

  const past = []; // hands to go back to, the latest last
  const change = (next, { keep } = {}) => {
    past.push(hand);
    if (past.length > 200) past.shift();
    next = { ...next, unsure: (next.unsure || []).filter((i) => next.acts[i] && (i >= hand.acts.length || next.acts[i] === hand.acts[i])) };
    hand = keep ? next : fit(next).hand;
    paint();
  };
  function undo() {
    if (sizing !== null) sizing = null;
    else if (past.length) {
      hand = past.pop();
      asked = "";
      Object.keys(half).forEach((s) => delete half[s]);
      mine.set(hand.cards || []);
      boards.forEach((b, i) => b.set((on[i + 1] = cut(i + 1))));
    }
    paint();
  }
  box.el.addEventListener("keydown", (e) => (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !e.target.closest("input") && (e.preventDefault(), undo()));
  const seats = () => inOrder(hand.n);

  function paintTable() {
    const field = (label, value, set, o = {}) => {
      const i = h("input", { type: "text", inputmode: "decimal", value, "aria-label": label, ...o });
      i.addEventListener("change", () => set(parseFloat(i.value.replace(",", "."))));
      return h("label.hb-field", h("span", label), i);
    };
    const each = new Set(hand.stacks).size > 1;
    const unit = hand.cur ? hand.bb : 1;
    const show = (x) => String(Math.round(x * unit * 100) / 100);
    const stake = STAKES.some(([a, b]) => a === hand.sb && b === hand.bb) ? hand.sb + "/" + hand.bb : "own";
    const sel = h("select", { "aria-label": "Blinds", onchange: (e) => {
      if (e.target.value === "own") return;
      const [a, b] = e.target.value.split("/").map(Number);
      // Stacks and bets stay the same number of blinds.
      change({ ...hand, sb: a, bb: b, cur: hand.cur || "$" });
    } }, STAKES.map(([a, b]) => h("option", { value: a + "/" + b, selected: stake === a + "/" + b }, `$${a < 1 ? a.toFixed(2) : a}/$${b < 1 ? b.toFixed(2) : b}`)), stake === "own" && h("option", { value: "own", selected: true }, `${hand.sb}/${hand.bb}`));
    const sizeOf = (n) => {
      const nm = SEATS[hand.n][hand.hero];
      const hero = Math.max(0, SEATS[n].indexOf(nm) >= 0 ? SEATS[n].indexOf(nm) : n - 1);
      const s = new Set(hand.stacks).size === 1 ? hand.stacks[0] : 100;
      change({ ...hand, n, hero, stacks: Array(n).fill(s), acts: [], board: [], shown: {} });
    };
    const seat = h("div.hb-row", h("span.hb-label", "Your seat"), h("div.wrap", seats().map((p) => h("button.chip-btn", { type: "button", "aria-pressed": String(p === hand.hero), "aria-label": `${SEATS[hand.n][p]}${SEAT[SEATS[hand.n][p]] ? `, ${SEAT[SEATS[hand.n][p]]}` : ""}`, onclick: () => change(hand.acts.length ? moveSeat(hand, p) : { ...hand, hero: p }) }, SEATS[hand.n][p]))));
    const ask = !read && !hand.acts.length; // the one thing about the table that is new in every hand
    fill(top, ask && seat, h("details.hb-table", { open: tableOpen, ontoggle: (e) => (tableOpen = e.target.open) },
      h("summary", { onclick: (e) => (tableOpen = !e.currentTarget.parentElement.open) }, h("b", "Table"), h("span.soft", ` ${hand.n} players, ${hand.cur ? `${m(hand.sb / hand.bb)}/${m(1)}, ` : ""}${each ? "different stacks" : `${m(hand.stacks[0])} each`}${ask ? "" : `, you in ${SEATS[hand.n][hand.hero]}`}`)),
      h("div.hb-set",
        h("div.hb-row", h("span.hb-label", "Players"), seg([2, 3, 4, 5, 6, 7, 8].map((x) => [x, String(x)]), hand.n, sizeOf, "Players")),
        !ask && seat,
        h("div.hb-row", h("span.hb-label", "Blinds"), h("div.hb-two", sel, seg([[true, "Live"], [false, "Online"]], hand.live, (v) => change({ ...hand, live: v }), "Kind of game"))),
        h("div.hb-row.hb-each", field(`Each starts with (${hand.cur || "bb"})`, each ? "" : show(hand.stacks[0]), (x) => x > 0 && change({ ...hand, stacks: hand.stacks.map(() => x / unit) }), { placeholder: each ? "Different" : "" })),
        h("div.hb-row", h("span.hb-label", "Straddle"), seg([[false, "No"], [true, "Yes"]], !!hand.straddle, (v) => change({ ...hand, straddle: v || undefined }), "Straddle"),
          hand.straddle && h("p.soft", "The solver's charts have no straddle: the pot is bigger and every stack is shorter against it. The hand is kept, but not graded. To see it as if nobody had straddled, leave this on No.")),
        h("details", { open: each }, h("summary", "Different stacks"), h("div.hb-stacks", seats().map((p) => field(SEATS[hand.n][p], show(hand.stacks[p]), (x) => x > 0 && change({ ...hand, stacks: hand.stacks.map((y, i) => (i === p ? x / unit : y)) }))))))));
  }

  // The pickers are kept between paints: redrawing one would close its pad.
  const taken = (own) => () => [...(own === "hero" ? [] : hand.cards || []), ...hand.board, ...Object.values(hand.shown || {}).flat()];
  // Suits the player forgot: a usual one is taken, and said wherever the hand is shown.
  const guesses = new Set(hand.suits || []);
  const forgot = { knows: (c) => guesses.delete(c), guess: (rank, gone, half) => {
    const c = plainSuit(rank, [...new Set([...(hand.cards || []), ...hand.board, ...half])], gone);
    if (c !== null) guesses.add(c);
    return c;
  } };
  const mine = cardPicker({ ...forgot, n: 2, cards: hand.cards || [], used: taken("hero"), label: "Your cards", onChange: (c) => {
    change({ ...hand, cards: c.length === 2 ? c : null }, { keep: true });
  } });
  fill(cards, h("h3", "Your cards"), mine);
  /* Cards the others showed, once the hand is over. Nobody has to remember them. */
  const showing = h("div.hb-part", { hidden: true });
  scroll.append(showing);
  let shownFor = "";
  function paintShown(f) {
    const who = f.over ? f.h.folded.flatMap((x, p) => (x || p === hand.hero ? [] : [p])) : [];
    const open = who.length > 0 && hand.board.length === 5 && !!hand.cards;
    showing.hidden = !open;
    const key = open ? `${who}|${hand.acts.length}|${JSON.stringify(hand.shown)}` : "";
    if (key === shownFor) return;
    shownFor = key;
    fill(showing, open && [h("h3", "What did they show?"), h("p.soft", "Leave it empty if you never saw it."), who.map((p) => h("div.hb-line", h("b", SEATS[hand.n][p]), cardPicker({ n: 2, cards: hand.shown?.[p] || [], label: `Cards of ${SEATS[hand.n][p]}`,
      used: () => [...hand.cards, ...hand.board, ...Object.entries(hand.shown || {}).flatMap(([q, c]) => (+q === p ? [] : c))],
      onChange: (c) => {
        const { [p]: _, ...rest } = hand.shown || {};
        if (c.length === 1) return; // half a hand counts for nothing
        const next = { ...hand, shown: c.length ? { ...rest, [p]: c } : rest };
        shownFor = `${who}|${next.acts.length}|${JSON.stringify(next.shown)}`; // the picker shows it already
        change(next, { keep: true });
      } })))]);
  }

  const half = {}; // cards of a street picked so far
  const on = {}; // what each street's picker shows
  const cut = (s) => hand.board.slice([0, 0, 3, 4][s], [0, 3, 4, 5][s]);
  /** Open a picker that waits for cards, once: closing it again is the player's choice. */
  let asked = "";
  const offer = (p, key) => {
    if (asked === key) return;
    asked = key;
    if (!p.querySelector("[aria-expanded=true]")) p.querySelector(".slot.empty")?.click();
    requestAnimationFrame(() => p.isConnected && p.closest(".hb-part>div,.hb-part").scrollIntoView({ block: "nearest" }));
  };
  const boards = [1, 2, 3].map((s) => {
    const from = [0, 0, 3, 4][s];
    const n = s === 1 ? 3 : 1;
    return cardPicker({ ...forgot, n, cards: (on[s] = cut(s)), used: () => [...(hand.cards || []), ...hand.board.filter((_, i) => i < from || i >= from + n)], label: STREETS[s], onChange: (c) => {
      if (c.length === n) {
        delete half[s];
        const b = [...hand.board];
        b.splice(from, n, ...c);
        on[s] = c;
        change({ ...hand, board: b });
      } else half[s] = true, paintFoot();
    } });
  });

  function paintStory() {
    const f = follow(hand);
    const groups = [[], [], [], []];
    f.steps.filter((s) => s.act).forEach((s) => groups[s.street].push(s));
    const act = (t, guess) => ((sizing = null), change({ ...hand, acts: [...hand.acts, t], unsure: [...(hand.unsure || []), ...(guess ? [hand.acts.length] : [])] }));
    const upTo = (k) => ((sizing = null), change({ ...hand, acts: hand.acts.slice(0, k) }));
    const quiet = (g) => {
      // A row of folds reads better as one line.
      const out = [];
      for (const s of g) {
        const p = out.at(-1);
        if (s.act.t === "f" && p?.folds) p.folds.push(s);
        else out.push(s.act.t === "f" ? { folds: [s], at: s.at } : { s, at: s.at });
      }
      return out;
    };
    const told = (x) => {
      const t = x.s.act.p === hand.hero ? says(hand, x.s.act).replace(/^(\w+)s\b/, "$1") : says(hand, x.s.act);
      return hand.unsure?.includes(x.at) ? t.replace(/^(bets?|raises? to)/, "$1 about") : t;
    };
    const reach = f.need || (f.h && !f.over ? f.h.street : Math.max(0, ...f.steps.map((s) => s.street), hand.board.length ? hand.board.length - 2 : 0));
    const l = f.legal;
    const nm = SEATS[hand.n];
    fill(story, h("h3", "The hand"), [0, 1, 2, 3].filter((s) => s <= reach).map((s) => h("div.hb-street",
      h("div.hb-line", h("b", STREETS[s]), s > 0 && boards[s - 1]),
      groups[s].length > 0 && h("div.hb-acts", quiet(groups[s]).map((x) => h("button.hb-act", { type: "button", class: x.s?.act.p === hand.hero ? "me" : "", title: "Go back to here", "aria-label": `${x.folds ? x.folds.map((y) => nm[y.act.p]).join(", ") + (x.folds.length > 1 ? " fold" : " folds") : `${nm[x.s.act.p]} ${says(hand, x.s.act)}`}. Tap to change from here.`, onclick: () => upTo(x.at) },
        x.folds ? `${x.folds.length > 3 ? `${nm[x.folds[0].act.p]} to ${nm[x.folds.at(-1).act.p]}` : x.folds.map((y) => nm[y.act.p]).join(", ")} fold${x.folds.length > 1 ? "" : "s"}` : `${x.s.act.p === hand.hero ? "You" : nm[x.s.act.p]} ${told(x)}`))),
      )));
    // Going back over a street takes its cards away, also from the picker.
    boards.forEach((b, i) => (half[i + 1] || String(on[i + 1]) === String(cut(i + 1)) ? b.querySelector("[aria-expanded=true]") || b.refresh() : b.set((on[i + 1] = cut(i + 1)))));
    if (f.over) story.append(h("p.soft", "Tap an action to go back to it."));
    const wait = (text) => h("p.hb-turn.hb-todo", h("b", text));
    fill(pad, !hand.cards ? wait("Pick your two cards") : l ? turn(l, act) : f.need ? wait(`Pick the ${STREETS[f.need].toLowerCase()}`) : wait(f.over ? "The hand is over" : ""));
    if (!hand.cards && !read) offer(mine, "mine");
    else if (hand.cards && f.need) offer(boards[f.need - 1], `${f.need}:${hand.acts.length}`);
    // The newest action stays in sight above the pad.
    else if (past.length) requestAnimationFrame(() => story.querySelector(".hb-street:last-of-type .hb-act:last-child")?.scrollIntoView({ block: "nearest" }));
    paintShown(f);
    const s = f.steps.at(-1);
    fill(view, s && handTable(hand, s));
  }

  function turn(l, act) {
    const nm = SEATS[hand.n];
    const me = l.seat === hand.hero;
    const word = l.bet ? "Raise to" : "Bet";
    const pre = hand.board.length < 3;
    const top = Math.max(...follow(hand).steps.at(-1).seats.map((s) => s.bet));
    // Live opens are 4 to 6 bb, and one more for every limper.
    const limps = pre ? hand.acts.filter((t) => t === "c").length : 0;
    // Live chips are $1 and $5: nobody bets $6.60.
    const chip = (v) => (hand.bb >= 5 || v >= 20 ? 5 : 1);
    const round = (x) => (hand.live && hand.cur && hand.bb >= 1 ? Math.max(l.minTo, Math.round((x * hand.bb) / chip(x * hand.bb)) * chip(x * hand.bb) / hand.bb) : x);
    const quick = (pre ? (top > 1 ? [3, 4] : (hand.live ? [4, 5, 6] : [2.5, 3, 5]).map((x) => x + limps)).map((x) => [m(round(x * top)), round(x * top)]) : [0.33, 0.5, 0.75, 1].map((x) => [`${Math.round(x * 100)}%`, round(top + x * (l.pot + l.toCall))]))
      .filter(([, x]) => x >= l.minTo - 0.01 && x < l.maxTo - 0.01);
    const opt = (t, text, f) => btn("", text, f, { style: { "--c": actColor({ t }) } });
    const parts = [h("p.hb-turn", h("b", me ? "Your turn" : `${nm[l.seat]} to act`), h("span.soft", ` Pot ${inChipsOf(hand, l.pot)}${l.toCall ? `, ${inChipsOf(hand, l.toCall)} to call` : ""}`))];
    if (sizing !== null) {
      const unit = hand.cur ? hand.bb : 1;
      const i = h("input", { type: "text", inputmode: "decimal", value: sizing, "aria-label": `${word}, total in ${hand.cur || "bb"}` });
      const err = h("p.bad", { role: "status" });
      const go = () => {
        const x = parseFloat(i.value.replace(",", ".")) / unit;
        const t = x >= l.maxTo - 0.011 ? "a" : (l.bet ? "r" : "b") + Math.round(x * 1000) / 1000;
        const f = x > 0 ? follow({ ...hand, acts: [...hand.acts, t] }) : null;
        if (!f || f.taken <= hand.acts.length) return void (err.textContent = `Between ${m(l.minTo)} and ${m(l.maxTo)}.`);
        act(t);
      };
      i.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), go()));
      parts.push(h("div.hb-sizes", quick.map(([t, x]) => btn("", [h("span", t), !pre && h("small", m(x))], () => ((i.value = String(Math.round(x * unit * 100) / 100)), go()))), btn("", [h("span", "All-in"), h("small", m(l.maxTo))], () => act("a"))),
        // Not remembered: a usual size, marked as a guess wherever the hand is shown.
        quick.length > 0 && btn(".hb-skip", "I don't remember, take a usual size", () => act((l.bet ? "r" : "b") + Math.round(quick[Math.min(1, quick.length - 1)][1] * 1000) / 1000, true)),
        h("div.hb-size", h("span", `${word} ${hand.cur || ""}`), i, btn(".main", "OK", go), btn(".quiet", "Back", () => ((sizing = null), paint()))), err);
      setTimeout(() => i.isConnected && matchMedia("(min-width: 761px)").matches && i.focus());
    } else {
      parts.push(h("div.hb-opts",
        l.canFold ? opt("f", "Fold", () => act("f")) : opt("x", "Check", () => act("x")),
        l.toCall > 0 && opt("c", `Call ${inChipsOf(hand, l.toCall)}`, () => act("c")),
        l.canRaise && opt("b", l.bet ? "Raise" : "Bet", () => ((sizing = ""), paint())),
      ));
      // Skipping ahead: everyone up to a seat steps aside, or everyone who is left.
      if (!me) {
        const street = follow(hand).h.street;
        const seen = [];
        let x = hand;
        let q = l;
        for (let n = 0; n < 8 && q && q.seat !== hand.hero; n++) {
          if (n) seen.push([q.seat, x]);
          x = { ...x, acts: [...x.acts, q.canFold ? "f" : "x"] };
          const f = follow(x);
          q = f.h.street === street && !f.over ? f.legal : null;
        }
        const skipped = x;
        const word = l.canFold ? "fold" : "check";
        if (seen.length) parts.push(btn(".hb-skip", q ? `Everyone ${word}s to you` : `The rest ${word}`, () => change(skipped)),
          l.canFold && h("div.hb-jump", h("span.soft", "Folds to"), seen.map(([p, to]) => h("button.chip-btn", { type: "button", "aria-label": `Everyone folds to ${nm[p]}`, onclick: () => change(to) }, nm[p]))));
      }
    }
    return h("div.hb-now", { role: "group", "aria-label": "Next action" }, parts);
  }

  /** What is handed on. Cards shown by somebody who folded after a correction are dropped. */
  function finished() {
    const out = settleSuits({ ...fit(hand).hand, suits: [...guesses] });
    const f = follow(out);
    return { ...out, notes: [...(out.notes || []).filter((t) => !/, taken as /.test(t)), ...unsureWords(out), ...suitWords(out)], shown: Object.fromEntries(Object.entries(out.shown || {}).filter(([p]) => f.over && !f.h.folded[p])) };
  }
  function paintFoot() {
    const bad = problem(hand) || (Object.keys(half).length ? "Finish picking the cards." : "");
    const f0 = follow(hand);
    const need = f0.need;
    const acted = follow(hand).steps.some((s) => s.act?.p === hand.hero);
    fill(foot, h("button.btn.quiet.ticon", { type: "button", "aria-label": "Undo", title: "Undo", disabled: !past.length && sizing === null, onclick: undo }, icon(UNDO)), h("p.soft", { role: "status" }, bad || (need ? `Pick the ${STREETS[need].toLowerCase()} to go on, or stop here.` : acted ? (f0.over ? "" : "You can stop here if you forgot the rest.") : "You have not acted yet. You can still use it to ask what to do.")),
      btn(".main", use, () => {
        Object.assign(LAST, { bb: hand.bb, sb: hand.sb, live: hand.live, n: hand.n, used: true });
        box.close(true);
        done(finished());
      }, { disabled: !!bad }));
  }
  function paint() {
    paintTable();
    mine.querySelector("[aria-expanded=true]") || mine.refresh();
    paintStory();
    paintFoot();
  }
  paint();
  if (read && hand.notes?.length) scroll.prepend(h("div.hb-notes", h("p", "Not in your text, so please check:"), h("ul", hand.notes.map((t) => h("li", t)))));
  if (read) scroll.prepend(h("p", "This is how I read it. Tap anything to correct it."));
  return box;
}

/** Paste a history or describe a hand. done(hand). `text` fills the box. */
export function openText(done, text = "") {
  const area = h("textarea", { rows: 9, maxlength: 20000, "aria-label": "Your hand", placeholder: "$1/$2 live, 8 players, $300 deep. I raise AKs on the button to $10, the big blind calls. Flop K85 with two spades, they check, I bet $15..." });
  area.value = text;
  const line = h("div", { role: "status" });
  const go = btn(".main", "Read it", () => read());
  let control = null;
  const box = sheet("Paste or describe a hand", [h("div.hb-body", h("p", "A PokerStars or GGPoker history is read here on your device. Your own words go to Claude, which turns them into a hand for you to check."), area, line), h("footer.hb-foot", go)], () => control?.abort());
  const list = h("div.hb-many");
  function pick(hands) {
    if (hands.length === 1) return finish(hands[0], false);
    fill(line, h("p", `${hands.length} hands found. Which one?`), list);
    fill(list, hands.slice(0, 40).map((x) => h("button.lesson-row", { type: "button", onclick: () => finish(x, false) }, cardRow(x.cards, { small: true }), h("span", h("b", `${SEATS[x.n][x.hero]}${x.board.length ? `, ${prettyAll(x.board)}` : ", before the flop"}`), h("span.soft", `${x.n} players, ${money(x, 1)} big blind`)))));
  }
  function finish(hand, check) {
    box.close(true);
    if (!check) return done(hand);
    openBuilder(hand, done, { title: "Check the hand", use: "Looks right", read: true });
  }
  async function read() {
    const t = area.value.trim();
    if (!t || control) return;
    if (isHistory(t)) {
      const r = pasted(t);
      return r.hands.length ? pick(r.hands) : void fill(line, h("p.bad", r.why ? `This history cannot be used: ${r.why.replace(/\.$/, "")}.` : "No complete hand was found in that text."));
    }
    control = new AbortController();
    go.disabled = true;
    fill(line, h("p.thinking", "Reading your hand"));
    try {
      const ready = await aiReady();
      if (!ready.ok) throw new Error(`${ready.why} Enter the hand by tapping instead.`);
      finish(await describe(t, { signal: control.signal }), true);
    } catch (e) {
      if (e.code !== "cancelled") fill(line, h("p.bad", e.message), h("div.wrap", btn(".small", "Enter it by tapping", () => (box.close(true), openBuilder(null, done)))));
    }
    control = null;
    go.disabled = false;
  }
  area.focus({ preventScroll: true });
  return box;
}
