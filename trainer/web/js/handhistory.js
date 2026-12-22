// Review my hands: pasted hand histories, replayed on the table and compared with the solver.
// Parsing and judging are in hhparse.js. Only anonymous hands are kept: seats, cards and money.
import { h, fill, bb, day, pct, signed, toast, uid } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { classOf, combo, name, parse, pretty, prettyAll } from "./cards.js";
import { GRADES, SEATS, STREETS, actLabel, actSay, grade, isAggro } from "./model.js";
import { preflop } from "./engine.js";
import { Tree, libraryIndex } from "./tree.js";
import { mixBars } from "./grid.js";
import { cardRow, pokerTable } from "./table.js";
import { flopDistance, headsUp, judgePreflop, lineTo, nearest, readHands, shape, spotName, spread, states } from "./hhparse.js";
import { drillFor } from "./learn.js";

const PER_DOC = 40;
const MOST = 400;
const docs = () => store.all("meta").filter((d) => d.kind === "hands" && Array.isArray(d.hands));
const keyOf = (x) => x.site + x.id;
/** Every kept hand, newest first. */
const kept = () => {
  const seen = new Set();
  return docs().flatMap((d) => d.hands).filter((x) => !seen.has(keyOf(x)) && seen.add(keyOf(x))).sort((a, b) => (b.when || 0) - (a.when || 0));
};
function keep(hands) {
  const have = new Set(kept().map(keyOf));
  const fresh = hands.filter((x) => !have.has(keyOf(x)));
  const room = Math.max(0, MOST - have.size);
  for (let i = 0; i < Math.min(fresh.length, room); i += PER_DOC) store.put("meta", "hh-" + uid(), { kind: "hands", created: Date.now(), hands: fresh.slice(i, Math.min(i + PER_DOC, room)) });
  return { added: Math.min(fresh.length, room), known: hands.length - fresh.length, full: fresh.length > room };
}

const mine = (hand) => hand.acts.map((a, i) => (a.p === hand.hero && a.s === 0 ? i : -1)).filter((i) => i >= 0);
const verdicts = new Map();
/** All preflop decisions of a hand with the solver's view: [{i, ...judgePreflop}]. */
const judge = (hand) => {
  const k = keyOf(hand);
  if (!verdicts.has(k)) verdicts.set(k, Promise.all(mine(hand).map(async (i) => ({ i, ...(await judgePreflop(hand, i, preflop)) }))));
  return verdicts.get(k);
};
const TONE = { best: "ok", good: "ok", inaccuracy: "warn", mistake: "bad", blunder: "bad" };
const rankOf = { best: 0, good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };
const worstOf = (v) => v.filter((x) => x.grade).sort((a, b) => rankOf[b.grade.grade] - rankOf[a.grade.grade])[0];

const stakes = (x) => `${x.cur}${x.sb.toFixed(2)}/${x.cur}${x.bb.toFixed(2)}`;
const money = (x) => h("span.num", { class: x > 0 ? "ok" : x < 0 ? "bad" : "soft" }, `${signed(x, 1)} bb`);

/** key: the hand to open, or nothing for the list. open(key) and close() move between pages. */
export function show(root, { key, open, close }) {
  let alive = true;
  let stop = null;

  /* ---------- paste and list ---------- */
  function list(note) {
    const hands = kept();
    const box = h("textarea", { rows: "5", "aria-label": "Hand history text", placeholder: "PokerStars Hand #...", spellcheck: "false" });
    const said = h("div", { role: "status" }, note);
    const take = (text) => {
      const r = readHands(text);
      const why = new Map();
      r.skipped.forEach((s) => why.set(s.why, (why.get(s.why) || 0) + 1));
      const left = [...why].map(([w, n]) => h("li", `${n} skipped: ${w[0].toLowerCase() + w.slice(1)}.`));
      if (!r.hands.length) {
        fill(said, h("p.bad", text.trim() ? "No hand could be read. Paste the full text of a hand, from the line with its number to the summary." : "Paste some hands first."), left.length > 0 && h("ul.soft", left));
        return;
      }
      const k = keep(r.hands);
      list([h("p.ok", `${k.added} hand${k.added === 1 ? "" : "s"} added${k.known ? `, ${k.known} already here` : ""}.`), k.full && h("p.warn", `Only ${MOST} hands are kept. Delete the old ones to make room.`), left.length > 0 && h("ul.soft", left)]);
    };
    const file = h("input", { type: "file", accept: ".txt,text/plain", multiple: true, class: "sr-only", id: "hh-file" });
    file.addEventListener("change", async () => take((await Promise.all([...file.files].map((f) => f.text()))).join("\n\n")));
    const rows = h("ul.hands");
    let only = "all";
    const sum = h("p.soft", { role: "status" });
    let shown = 40;
    async function draw() {
      const all = [];
      for (const x of hands) {
        const v = await judge(x).catch(() => []);
        if (!alive || !rows.isConnected) return;
        all.push([x, v, worstOf(v)]);
      }
      const judged = all.filter((x) => x[2]);
      const off = judged.filter((x) => rankOf[x[2].grade.grade] > 0);
      fill(sum, `${hands.length} hand${hands.length === 1 ? "" : "s"}, ${judged.length} judged before the flop, ${off.length} differ${off.length === 1 ? "s" : ""} from the solver.`);
      const use = only === "all" ? all : off;
      fill(rows, use.slice(0, shown).map(([x, v, w]) => {
        const at = mine(x)[0];
        const spot = w ? spotName(x, w.i) : at === undefined ? "No decision" : spotName(x, at);
        return h("li", h("button.hand-row", { type: "button", onclick: () => open(keyOf(x)) }, cardRow(x.cards, { small: true }),
          h("span.grow", h("b", spot), h("span.soft", `${x.when ? day(x.when) + ", " : ""}${x.n} players, ${stakes(x)}`)),
          h("span.hand-end", money(x.net), h("span", { class: w ? TONE[w.grade.grade] : "soft" }, w ? GRADES[w.grade.grade].label : v.length ? "Not judged" : ""))));
      }), use.length > shown && h("li", h("button.btn", { type: "button", onclick: () => ((shown += 40), draw()) }, "Show more")), !use.length && h("li.soft", "Every judged hand matches the solver before the flop."));
    }
    const filter = h("div.wrap");
    const paint = () => fill(filter, [["all", "All hands"], ["off", "Differs from the solver"]].map(([k, t]) => h("button.chip-btn", { type: "button", "aria-pressed": String(only === k), onclick: () => ((only = k), paint(), draw()) }, t)));
    paint();
    const wipe = h("div");
    const ask = () => fill(wipe, h("p", `Delete all ${hands.length} hands from your account?`), h("div.wrap", h("button.btn", { type: "button", onclick: () => (docs().forEach((d) => store.remove("meta", d.id)), verdicts.clear(), toast("Hands deleted"), list()) }, "Delete them"), h("button.btn.quiet", { type: "button", onclick: () => fill(wipe, del) }, "Keep them")));
    const del = h("button.btn.quiet.small", { type: "button", onclick: ask }, "Delete these hands");
    fill(wipe, del);
    fill(root, h("div.head", h("div", h("h1", "Review my hands"), h("p.soft", "No-limit hold'em cash hands from PokerStars or GGPoker, 2 to 6 players."))),
      h("section.stackv.paste", box, h("div.wrap", h("button.btn.main", { type: "button", onclick: () => take(box.value) }, "Read hands"), h("label.btn", { for: "hh-file" }, "Choose files"), file), said,
        !hands.length && h("p.soft", "On PokerStars, open the hand history window and copy the text. On GGPoker, download hands from PokerCraft and choose the files here. Other players' names are dropped while reading and never saved.")),
      hands.length > 0 && h("section.stackv", filter, sum, rows, wipe));
    if (hands.length) fill(sum, "Comparing with the solver."), draw();
  }

  /* ---------- one hand ---------- */
  function one(hand) {
    const st = states(hand);
    const names = SEATS[hand.n];
    let at = 0;
    const first = mine(hand)[0];
    if (first !== undefined) at = first;
    const table = h("div");
    const say = h("p.replay-say", { role: "status" });
    const range = h("input", { type: "range", min: "0", max: String(st.length - 1), "aria-label": "Position in the hand" });
    const prev = h("button.btn", { type: "button", "aria-label": "Back one step", onclick: () => move(at - 1) }, icon("M15 5l-7 7 7 7"));
    const next = h("button.btn.main.grow", { type: "button", onclick: () => move(at + 1) }, "Next");
    function move(k) {
      at = Math.max(0, Math.min(st.length - 1, k));
      const s = st[at];
      const end = at === st.length - 1;
      fill(table, pokerTable(s, { reveal: end ? hand.shown : {} }));
      range.value = String(at);
      prev.disabled = at === 0;
      next.disabled = end;
      const a = hand.acts[s.act];
      fill(say, end ? ["The hand is over. You ", hand.net >= 0 ? "won " : "lost ", h("b", `${bb(Math.abs(hand.net))} bb`), "."] : [h("b", STREETS[s.street]), `. ${actSay(names[a.p], a)}.`]);
    }
    range.addEventListener("input", () => move(+range.value));
    const keys = (e) => {
      if (e.target.closest?.("input,select,textarea,[role=dialog]")) return;
      if (e.key === "ArrowRight") move(at + 1);
      if (e.key === "ArrowLeft") move(at - 1);
    };
    addEventListener("keydown", keys);
    stop = () => removeEventListener("keydown", keys);
    const pre = h("div.stackv", h("p.soft", "Asking the solver."));
    judge(hand).then((v) => alive && fill(pre, v.length ? v.map((x) => preBlock(hand, x, () => move(x.i))) : h("p", "You had no decision before the flop."))).catch(() => fill(pre, h("p", "The solver could not be asked.")));
    const back = h("button.btn.quiet.small.back", { type: "button", onclick: close }, icon("M15 5l-7 7 7 7"), "All hands");
    fill(root, back, h("div.head", h("div", h("h1.hand-title", cardRow(hand.cards, { small: true }), "in " + names[hand.hero]), h("p.soft", `${hand.site}, ${stakes(hand)}, ${bb(hand.stacks[hand.hero])} bb deep`))),
      h("div.cols", h("div", table, say, h("div.wrap.replay", prev, range, next)), h("div.stackv.wide", h("section", h("h2", "Before the flop"), pre), h("section", h("h2", "After the flop"), post(hand, st)))));
    move(at);
  }

  const asked = key && kept().find((x) => keyOf(x) === key);
  if (asked) one(asked);
  else list();
  return () => ((alive = false), stop?.());
}

/* ---------- comparing with the solver ---------- */

function askTutor(decision, chosen) {
  const el = h("span.link-slot");
  import("./tutor.js").then((m) => fill(el, m.tutorButton({ kind: "decision", decision, chosen }, "Ask the tutor"))).catch(() => {});
  return el;
}

function preBlock(hand, x, jump) {
  const did = hand.acts[x.i];
  const title = h("h3", spotName(hand, x.i));
  const see = h("button.btn.quiet.small", { type: "button", onclick: jump }, "Show on the table");
  if (!x.grade) return h("div.stackv.judged", title, h("p", x.why), x.need && h("p", `Calling closed the action, so the price is exact: you needed ${pct(x.need, 1)} equity.`), see);
  const d = x.decision;
  const drill = h("span.link-slot");
  const raises = lineTo(hand, x.i).filter((t) => t[0] !== "f" && t[0] !== "c" && t[0] !== "x").length;
  if (rankOf[x.grade.grade] > 0) drillFor([raises === 0 ? (lineTo(hand, x.i).some((t) => t === "c") ? "limpers" : "open") : raises === 1 ? (hand.hero === (hand.n === 2 ? 0 : 1) ? "bb-defend" : "vs-open") : raises === 2 ? "vs-3bet" : "vs-4bet"])
    .then((k) => k && fill(drill, h("button.btn.small", { type: "button", title: k.name, onclick: () => go("practice", { drill: k.id }) }, "Practise this")));
  return h("div.stackv.judged", title,
    h("p", h("b", { class: TONE[x.grade.grade] }, GRADES[x.grade.grade].label + ". "), `You ${{ f: "folded", c: "called", x: "checked", r: `raised to ${bb(did.to || 0)}` }[did.t]}. The solver does that ${pct(d.freq[x.chosen])} of the time with this hand.${x.grade.loss >= 0.005 ? ` That costs about ${x.grade.loss.toFixed(2)} bb.` : ""}`),
    d.openLimp && h("p.soft", "Our solver can only raise or fold first in from this seat, so a limp counts as never. It has no value for limping, so the label does not say how much it costs."),
    d.view.seats[d.view.seat].reach[classOf(...hand.cards)] < 0.02 && h("p.soft", "The solver almost never gets here with this hand, so read this as a guess."),
    mixBars(d.acts, d.freq, { chosen: x.chosen, ev: settings().showEv ? d.ev : undefined }),
    x.size && h("p", `Your size was ${bb(x.size.yours)} bb, the closest one in the solver is ${bb(x.size.solver)} bb.`),
    d.toCall > 0 && did.t !== "r" && h("p.soft", `Calling cost ${bb(d.toCall)} bb into ${bb(d.pot)}: ${pct(d.toCall / (d.pot + d.toCall))} equity needed with no more betting.`),
    h("div.wrap", see, drill, askTutor(d, x.chosen)));
}

/** Real bet sizes as shares of the pot, so the solver's tree contains the bets that were made. */
function sizesOf(hand, st, from) {
  const out = { turnBet: [], riverBet: [], turnRaise: [], riverRaise: [] };
  const key = { 2: "turn", 3: "river" };
  st.forEach((s) => {
    const a = hand.acts[s.act];
    if (!a || a.s < from || !isAggro(a) || a.allin) return;
    const f = a.t === "b" ? a.to / s.pot : (a.to - Math.max(...s.seats.map((x) => x.bet))) / (s.pot + s.toCall);
    out[key[a.s] + (a.t === "b" ? "Bet" : "Raise")].push(Math.round(Math.max(0.1, Math.min(3, f)) * 100) / 100);
  });
  const mix = (real, usual) => [...real.slice(0, 2), ...usual.filter((u) => real.every((r) => Math.abs(Math.log(r / u)) > 0.3))].sort((a, b) => a - b).filter((x, i, l) => l.indexOf(x) === i).slice(0, 3);
  return { turnBet: mix(out.turnBet, [0.5, 1]), riverBet: mix(out.riverBet, from === 3 ? [0.33, 0.75, 1.3] : [0.75]), turnRaise: mix(out.turnRaise, [0.75]).slice(0, 1), riverRaise: mix(out.riverRaise, [0.75]).slice(0, 1) };
}

function post(hand, st) {
  const el = h("div.stackv");
  const hu = headsUp(hand);
  if (hu.why) return h("p", hu.why);
  const line = lineTo(hand);
  const flop = hand.board.slice(0, 3);
  const flopPart = h("div.stackv");
  libraryIndex().then((all) => {
    const same = all.filter((x) => shape(x.line) === shape(line, hand.n)).map((x) => [flopDistance(flop, parse(x.board)), x]).sort((a, b) => a[0] - b[0]);
    const best = same[0];
    const deep = Math.min(...(hu.start(1)?.stacks || [0]));
    if (!best) return fill(flopPart, h("p", "Flops cannot be solved here, and the library has none for this preflop line yet."));
    if (best[0] > 9) return fill(flopPart, h("p", `The library has this preflop line, but no flop like ${prettyAll(flop)}.`));
    const far = deep < best[1].stack * 0.7 || deep > best[1].stack * 1.4;
    fill(flopPart, h("p", best[0] === 0 ? "This flop is in the library, up to a change of suits." : `The closest solved flop is ${prettyAll(parse(best[1].board))}. Read it as a guide, not as the answer for your board.`),
      far && h("p.soft", `It was solved with ${bb(best[1].stack)} bb behind. You had ${bb(deep)}, so bet sizes and stack-offs will differ.`),
      h("div", h("button.btn", { type: "button", onclick: () => go("study", { mode: "flops", id: best[1].id }) }, "Open it in Study")));
  }).catch(() => fill(flopPart, h("p", "The solved flops could not be read.")));

  const later = h("div.stackv");
  const mineOn = (s) => hand.acts.some((a) => a.s === s && a.p === hand.hero);
  const from = mineOn(2) || (mineOn(3) && hu.start(2)) ? 2 : mineOn(3) ? 3 : 0;
  const begin = from && hu.start(from);
  if (!begin || Math.min(...begin.stacks) < 0.01) fill(later, h("p.soft", hand.board.length < 4 ? "The hand ended on the flop." : "You had no decision on the turn or river."));
  else fill(later, h("p", `The ${from === 3 ? "river" : mineOn(2) ? "turn" + (mineOn(3) ? " and river" : "") : "river"} can be solved on your device with the real pot, stacks and bet sizes. It takes some seconds, longer on an older phone.`),
    h("p.soft", "Both ranges are taken from the solver's preflop play. What the flop betting told about them is not included, so weak hands are somewhat overcounted."),
    h("div", h("button.btn.main", { type: "button", onclick: () => solve().catch((e) => {
      const m = String(e.message || e);
      fill(later, h("p", /stopped/.test(m) ? "The solver was needed elsewhere. Try again." : /MB/.test(m) ? "These ranges are too wide to solve on this device." : /empty/.test(m) ? "One of the ranges is empty: the solver never gets here with this preflop line." : "This line could not be solved."), h("div", h("button.btn", { type: "button", onclick: () => solve().catch(() => {}) }, "Try again")));
      console.warn(m);
    }) }, "Solve it")));

  async function solve() {
    const bar = h("p.soft.num", { role: "status" }, "Starting the solver");
    fill(later, bar);
    const tell = (p) => (bar.textContent = `Within ${pct(p.exploit, 1)} of the pot of perfect play, ${(p.ms / 1000).toFixed(0)} s`);
    const pf = await preflop(line, { stacks: hand.stacks });
    if (!pf.known) throw new Error("empty");
    const board = hand.board.slice(0, from + 2);
    const ranges = [hu.oop, hu.ip].map((p) => spread(pf.seats[p].reach.map((x) => (x < 0.02 ? 0 : x)), board));
    const me = combo(...hand.cards);
    // The player did get here with this hand, whatever the chart says about it.
    const forced = ranges[hu.me][me] < 0.05;
    if (forced) ranges[hu.me][me] = 0.05;
    const tree = new Tree({ ranges, board, pot: begin.pot, stacks: begin.stacks, sizes: sizesOf(hand, st, from) });
    const steps = [];
    const out = [];
    let street = from;
    let gone = "";
    for (let k = 0; k < st.length - 1; k++) {
      const a = hand.acts[st[k].act];
      if (a.s < from) continue;
      if (a.s > street) steps.push(name(hand.board[4])), (street = a.s);
      const v = await tree.node([...steps], tell);
      const i = nearest(v.acts, a);
      if (i < 0) {
        gone = "The solver has no action like the next one, so it stops here.";
        break;
      }
      if (a.p === hand.hero) {
        const q = v.at(me);
        if (!q) {
          gone = "From here on the solver would not hold this hand, so it has no opinion.";
          break;
        }
        const s = st[k];
        const d = { kind: "postflop", key: "hh", drill: "review", title: `${SEATS[hand.n][hu.oop]} vs ${SEATS[hand.n][hu.ip]}, your hand`, street: s.street, board: s.board, pot: v.pot, toCall: v.toCall, seats: s.seats, hero: s.hero, history: s.history.map((x) => x.text || `${STREETS[x.street]} ${(x.street === 1 ? hand.board.slice(0, 3) : [hand.board[x.street + 1]]).map(pretty).join(" ")}`), acts: v.acts, freq: q.freq, ev: q.ev, view: v };
        const g = grade(d, i);
        out.push(h("div.stackv.judged", h("h3", `${STREETS[s.street]}: ${v.toCall ? `facing ${bb(s.toCall)} bb` : "no bet yet"}`),
          h("p", h("b", { class: TONE[g.grade] }, GRADES[g.grade].label + ". "), `You ${{ f: "folded", x: "checked", c: "called", b: `bet ${bb(a.to || 0)} bb`, r: `raised to ${bb(a.to || 0)} bb` }[a.t]}${isAggro(a) ? `, compared here with ${actLabel(v.acts[i], { pot: v.toCall ? undefined : v.pot }).toLowerCase()}` : ""}.${g.loss >= 0.005 ? ` It gives up ${g.loss.toFixed(2)} bb against the best action.` : ""}`),
          mixBars(v.acts, q.freq, { ev: settings().showEv ? q.ev : undefined, chosen: i, pot: v.toCall ? undefined : v.pot }), h("div", askTutor(d, i))));
      }
      steps.push(i);
    }
    fill(later, out, gone && h("p", gone), !out.length && !gone && h("p", "You had no decision here."),
      h("p.soft", `Values count from each decision on, in bb.${forced ? " The solver would rarely hold your hand after this preflop line, so it was added to the range by hand." : ""} Ranges come from the preflop charts and ignore the flop betting.`));
  }
  add(el, h("h3", "Flop"), flopPart, hand.board.length > 3 && h("h3", "Turn and river"), hand.board.length > 3 && later);
  return el;
}
const add = (el, ...kids) => el.append(...kids.filter(Boolean));
