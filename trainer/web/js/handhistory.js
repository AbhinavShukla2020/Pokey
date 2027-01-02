// Review my hands: hands tapped in from memory or pasted from a poker site, replayed on the table and compared with the solver.
// Parsing and judging are in hhparse.js. Only anonymous hands are kept: seats, cards and money.
import { importedButton } from "./tutor-review.js";
import { h, fill, bb, pct, signed, toast, uid } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { classOf, combo, face, name, parse, pretty, prettyAll } from "./cards.js";
import { OPEN_LIMP, SEATS, STREETS, actLabel, actSay, counts, grade, isAggro, labelOf, markOf, price, toneOf } from "./model.js";
import { guessed, preflop } from "./engine.js";
import { deviceFlops } from "./menu.js";
import { Tree, libraryIndex } from "./tree.js";
import { mixBars } from "./grid.js";
import { cardRow, gather, stepTable } from "./table.js";
import { flopDistance, headsUp, lineTo, nearest, readHands, shape, sizesOf, spotName, spread, states, uncalled } from "./hhparse.js";
import { drillFor } from "./learn.js";
import { OWN, actions, blank, follow as play, fromHistory, standIn, toHistory } from "./hand.js";
import { amountsOf, wholeDollars, writer } from "./table-money.js";
import { catchUp, catching, follow, forget, reason, refresh, stopCatching } from "./hand-results.js";
import { flopLine, flopPanel } from "./own-flop-view.js";
import { HandSolve, doubtSay, howSureAll, unsure, verdict } from "./hand-solve.js";
import { ownLesson } from "./hand-story.js";
import { sameRules } from "./told.js";
import { THUMB, factLines, knownOf, thumb } from "./no-verdict.js";
import { JUDGEMENT } from "./low-stakes.js";
import { thenLine } from "./leak-then.js";
import { CASES, docs, forgetJudged, judge, kept, keyOf, mine, ownLeaks, rankOf, sameThing, waiting } from "./own-hands.js";
import { actBars } from "./progress-parts.js";
import { LEAN } from "./lean.js";
import { examples, plainly } from "./finding-words.js";
import { finding } from "./patterns.js";
import { studyOpts } from "./study-hand.js";
import { openPlayed } from "./tutor-played.js";
import { changeNote, current, differs, dropNote, held, hours, lasted, noteOf, notes, sessions, tableOf, toFinish, told } from "./notes.js";
import { noteRows } from "./note-rows.js";
import { quickNote } from "./quick-note.js";
import { handList, resetList, tagEditor } from "./hand-list.js";
import { dropTags } from "./hand-tags.js";
import { lateGraded } from "./trust.js";
import { drillsOf, entryOf } from "./hand-filter.js";
import { MOST as SEATS_MOST, bigNow, bigTables } from "./seats.js";
import { openOf, turnedSay } from "./close-opens.js";
import { againCard } from "./own-again.js";

const PER_DOC = 40;
/**
 * Hands kept at most. It was 400 before the list could be searched. A hand takes about 560 letters and one worked out after the flop about 1,800
 * more, and a browser gives a site room for 5 million, practice answers included. With a fifth of them worked out, 2,000 hands take 1.9 million and 5,000 take 4.8, which would fill it for
 * somebody without an account. Every visit fetches all of them from the server, 1.1 MB for 2,000. Measured by many-hands.cjs among the tests of Home.
 */
export const MOST = 2000;
const ROOM = `Only ${MOST.toLocaleString("en")} hands are kept, and none is deleted by itself. To make room, filter for the ones you no longer need and delete those.`;
const FULL = "This browser has no room left, so not every hand could be kept. Nothing was deleted. Sign in under Account and data, or delete hands you no longer need.";
export { kept };
/** Amounts as the hand was told: dollars for one the player entered, big blinds for one from a site. */
export const unitOf = (x) => writer(x.site === OWN && x.cur === "$" ? x.bb : 0, null, wholeDollars(x) && x);
/** Keep a hand the player entered. Returns the key it opens under, or "" when there is no room. `session`: the live session it belongs to, the one running now if nothing is said, "" for none. */
export function keepOwn(hand, { when = Date.now(), session = current()?.id } = {}) {
  const x = { ...toHistory(hand, { id: uid(), when }), ...(session && { session }) };
  const k = keep([x], true);
  if (k.lost) toast("This browser has no room left, so this hand is gone when you close the app. Sign in under Account and data, or delete hands you no longer need.");
  return k.added ? keyOf(x) : (toast(ROOM), "");
}
/** The way in from More and from the list: tap a hand in, or tell it in words. open(key) shows it. */
export async function enterHand(open, { words = false } = {}) {
  const m = await import("./hand-builder.js");
  const done = (hand) => ((k) => (k ? void open(k) : false))(keepOwn(hand));
  words ? m.openText(done) : m.openBuilder(null, done, { title: "Enter a hand", use: "Review it" });
}
/** A quick note told to the end: the builder starts with what the note knows and asks for the rest. Then it is a hand like any other. */
export async function finishNote(x, open) {
  const m = await import("./hand-builder.js");
  const t = tableOf(x);
  const n = t.n || 8;
  const at = SEATS[n].indexOf(t.seat);
  const check = (hand) => {
    const f = play(hand);
    const net = toHistory(hand, { id: "" }).net;
    return differs(x, { acts: actions(hand), n: hand.n, flop: f.h.street > 0, over: f.over, won: net === null ? null : net * hand.bb });
  };
  m.openBuilder(blank({ n, hero: at < 0 ? n - 1 : at, cards: x.cards || standIn(x.hand), live: true, ...(t.bb && { sb: t.sb, bb: t.bb }) }), (hand) => {
    const key = keepOwn(hand, { when: x.when, session: x.session || "" });
    if (!key) return false;
    changeNote(x.id, { done: key }, x);
    open(key);
  }, { title: "Finish the hand", use: "Review it", note: { id: x.id, ask: t.ask, hand: x.cards ? "" : x.hand, seat: t.seat, told: told(x), check } });
}
/** Hands from elsewhere in the app, those already here left alone: {added, known, full, lost}. */
export const keepAll = (hands) => keep(hands);
/** `hold`: a hand somebody just told stays for this visit even where the browser has no room for it. */
function keep(hands, hold = false) {
  const have = new Set(kept().map(keyOf));
  const fresh = hands.filter((x) => !have.has(keyOf(x)));
  const room = Math.max(0, MOST - have.size);
  const take = fresh.slice(0, room);
  let added = 0;
  for (; added < take.length; added += PER_DOC) {
    const id = "hh-" + uid();
    store.put("meta", id, { kind: "hands", created: Date.now(), hands: take.slice(added, added + PER_DOC) });
    // Without an account in reach the browser's copy is the only one: what it has no room for is not called kept.
    if (store.unsaved("meta", id)) {
      if (store.status.blocked) continue; // nothing can be saved here at all, which the menu says; the hands last as long as the page
      if (hold) return { added: take.length, known: 0, full: false, lost: true };
      store.remove("meta", id);
      return { added, known: hands.length - fresh.length, full: false, lost: true };
    }
  }
  return { added: take.length, known: hands.length - fresh.length, full: fresh.length > room };
}

const stakes = (x) => [x.sb, x.bb].map((v) => x.cur + (x.site === OWN && Number.isInteger(v) ? v : v.toFixed(2))).join("/");
/** Deletes these hands and what belongs to them: answers, notes, tags. Other hands in the same documents stay. */
export function dropHands(keys) {
  const gone = new Set(keys);
  forget([...gone]);
  notes().forEach((x) => gone.has(x.done) && dropNote(x.id));
  dropTags([...gone]);
  for (const { id, ...d } of docs()) {
    const left = d.hands.filter((x) => !gone.has(keyOf(x)));
    if (!left.length) store.remove("meta", id);
    else if (left.length < d.hands.length) store.put("meta", id, { ...d, hands: left });
  }
  forgetJudged();
}
/** A grade as a round mark with its word. */
const badge = (g, on = "") => h("span.hh-badge", { class: toneOf(g) }, h("i", icon(markOf(g))), on ? on + labelOf(g).toLowerCase() : labelOf(g));
const gradeTop = (g, u = writer(0), { loss } = g) => h("div.hh-grade", { class: toneOf(g) }, h("i", icon(markOf(g))), h("b", labelOf(g)), !counts(g) && h("span", g.under ? `a ${g.under} is right, but this size earns less than ${g.under === "bet" ? "a check" : "not raising"}, and which size is right cannot be told well enough` : g.anySize ? "which size is best cannot be told here" : g.led ? "after this turn it is not sure enough who holds what on the river" : g.thin ? "the solver does this too seldom to call it right, and it loses too little to call it wrong" : g.lost || g.tied || g.deep || g.near !== undefined ? "it does not count for or against you" : g.several || g.alone ? "our charts are only a rough guide here" : "the solver's own answer is in doubt here"), loss >= 0.005 && h("span", `costs about ${u.say(loss)}`));
const tiny = (cs) => h("span.hh-tiny", { role: "img", "aria-label": prettyAll(cs) }, cs.map((c) => h("i", { class: "s-" + "cdhs"[c & 3], "aria-hidden": "true" }, face(c))));
/** What the hand brought, in money. The solver's small blind is half the big one; just the blinds are told as this table posts them ($2 at $2/$5). */
const cash = (u, x) => (u.whole && [0.5, 1.5].includes(Math.abs(x)) ? u.chips(x) : u.say(x));
const won = (hand) => { const u = unitOf(hand); return u.money ? `${hand.net > 0 ? "+" : ""}${cash(u, hand.net)}` : `${signed(hand.net, 1)} bb`; };
const money = (hand) => hand.net !== null && h("span.num", { class: hand.net > 0 ? "ok" : hand.net < 0 ? "bad" : "soft" }, won(hand));

let was = { key: "", at: 0 }; // the hand open last and when it was left: the way back leads to its row
/** key: the hand to open, or nothing for the list. open(key) and close() move between pages. */
export function show(root, { key, open, close, exit = close }) {
  let alive = true;
  let stop = null;

  /* ---------- paste and list ---------- */
  function list(note) {
    if (!alive) return; // a note was closed by leaving the page
    const hands = kept();
    const box = h("textarea", { rows: "5", "aria-label": "Hand history text", placeholder: "PokerStars Hand #...", spellcheck: "false" });
    const said = h("div", { role: "status" }, note);
    const seats = () => (bigNow() ? SEATS_MOST : 6); // as many as the charts were trained for
    const take = async (text) => {
      await bigTables().catch(() => false);
      const r = readHands(text, seats());
      const why = new Map();
      r.skipped.forEach((s) => why.set(s.why, (why.get(s.why) || 0) + 1));
      const left = [...why].map(([w, n]) => h("li", `${n} skipped: ${w[0].toLowerCase() + w.slice(1)}.`));
      if (!r.hands.length) {
        fill(said, h("p.bad", text.trim() ? "No hand could be read. Paste the full text of a hand, from the line with its number to the summary." : "Paste some hands first."), left.length > 0 && h("ul.soft", left));
        return;
      }
      const k = keep(r.hands);
      list([h("p.ok", `${k.added} hand${k.added === 1 ? "" : "s"} added${k.known ? `, ${k.known} already here` : ""}.`), (k.full || k.lost) && h("p.warn", k.lost ? FULL : ROOM), left.length > 0 && h("ul.soft", left)]);
    };
    const file = h("input", { type: "file", accept: ".txt,text/plain", multiple: true, class: "sr-only", id: "hh-file" });
    file.addEventListener("change", async () => take((await Promise.all([...file.files].map((f) => f.text()))).join("\n\n")));
    let narrowed = false;
    let some = hands; // the hands shown
    const talk = h("div");
    const wipe = h("div");
    const found = handList(hands, {
      back: Date.now() - was.at < 1500 ? was.key : null, kit: { open: (k) => open(k), badge, tiny, money, stakes, unitOf },
      work: (l) => (catchUp(l, heard), begun()),
      changed(l, narrow) {
        const same = l.length === some.length && narrow === narrowed && l.every((x, i) => x === some[i]);
        narrowed = narrow;
        some = l;
        habits.hidden = narrow || !habits.firstChild;
        chores.hidden = narrow || !chores.firstChild;
        if (same && talk.firstChild) return;
        ((free) => fill(talk, free.length > 1 && importedButton(free)))(l.filter((x) => !held(x)));
        fill(wipe, (l.length > 0 || !narrow) && del());
      },
    });
    const { rows } = found;
    /** What goes wrong again and again in these hands, or how far that is from being known. */
    const habits = h("section.hh-habits", { "aria-label": "Patterns in your hands", hidden: true });
    const twice = h("div"); // "Your own spots again", once there is something to deal
    const deal = () => againCard(hands, () => open("again", true)).then((c) => alive && fill(twice, c), (e) => console.warn("own again", e));
    async function look() {
      const own = await ownLeaks(hands).catch((e) => console.warn("own hands", e));
      if (!alive || !rows.isConnected || !own) return;
      habits.hidden = narrowed;
      const show = (l) => { found.pick(`${l.hands.length} ${l.early ? "to look at" : "with this mistake"}`, l.hands); found.bar.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" }); };
      const drill = (l) => {
        const slot = h("span.link-slot");
        drillFor([l.drill, ...(finding(l.id)?.drills || [])]).then((k) => k && fill(slot, h("button.btn.main", { type: "button", title: k.name, onclick: () => go("practice", { drill: k.id }) }, "Practise this")));
        return slot;
      };
      const see = (l, words = `See ${l.hands.length} hands`) => h("button.btn", { type: "button", onclick: () => show(l) }, words);
      // How often it is done, beside the solver with the same cards. Where a pattern says the same thing, the count stands with the pattern.
      const table = own.beside.lines.slice(0, 3);
      const beside = (l) => table.find((t) => sameThing(l, t));
      const bars = (t) => h("details.hh-bars", h("summary", "On a chart"), h("p.soft", "The bar is you, the line is the solver with the same cards."), actBars(t.rows, (k) => ((w) => w[0].toUpperCase() + w.slice(1))(t.rows.find((r) => r.kind === k).name)));
      const one = (l, n) => {
        const p = plainly(l.id, examples(l.id, own.all, 900));
        const t = beside(l);
        const body = [h("p", p ? `${p.what} ${p.why}` : l.detail), thenLine(l, own.all, { own: true }), t ? h("p", t.say) : p && l.figure && h("p.soft", l.figure), h("p.hh-do", h("b", "Do this instead: "), l.fix), h("div.wrap", drill(l), see(l)), t && bars(t)];
        // The costliest one is what to work on; the others are one tap away.
        return n ? h("details.hh-habit", h("summary", l.title), body) : h("article.hh-habit", h("h3", l.title), body);
      };
      const shown = own.leaks.slice(0, 3);
      const apart = table.filter((t) => !shown.some((l) => beside(l) === t));
      const { next, deep } = own.beside;
      const besides = [h("h2", "Your table beside the solver"),
        apart.map((t) => h("article.hh-habit", h("p", h("b", t.say)), t.why && h("p", t.why), t.told > 0 && h("p.soft.small", "Only imported hands are counted here. From memory one enters the hands that were played, not the ones that were folded."),
          t.hands.length > 0 && h("div.wrap", drill({ id: t.id }), see({ ...t, early: true }, t.hands.length === 1 ? "See the hand that differs most" : `See the ${t.hands.length} hands that differ most`)), bars(t))),
        !table.length && h("p", next ? `Too few hands to say how often you fold, call or raise. It takes ${LEAN.n} of one kind of spot${next.n ? `. ${next.where} you have ${next.n}, so ${next.need} more are needed` : ", and there is none yet that can be compared"}.` : "Where there are enough hands to count, no gap between you and the solver is large enough to call it a habit."), !table.length && !next && own.beside.half && h("p.soft.small", `Whether you call or raise too much cannot be said yet. It takes ${LEAN.n} imported hands of one kind of spot: from memory one enters the hands that were played, not the ones that were folded.`),
        !table.length && deep > 0 && h("p.soft.small", `${deep} ${deep === 1 ? "decision is" : "decisions are"} left out: the players in the hand were not 100 big blinds deep, and only there are our answers sure enough to count by.`)];
      const soon = own.more ? `If it goes on like this, about ${own.more} more hands would show whether there is one.` : "";
      const first = own.early[0];
      const none = first ? [h("p", h("b", `${first.title}? `), `That went wrong in ${first.hands.length} hands, which can still be chance. ${own.more ? `About ${own.more} more hands would tell.` : "More hands would tell."}`), h("div.wrap", see({ ...first, early: true }))]
        : [h("p", !own.n ? "None of your own hands is graded yet. Hands against bots are not counted here." : own.wrong ? `Nothing goes wrong again and again so far. A pattern needs at least ${CASES} hands with the same mistake, and more of them than chance explains. ${soon}` : `Nothing went wrong in ${own.graded === 1 ? "the graded hand" : `the ${own.graded} graded hands`}, so there is nothing to look for yet.${own.graded < 20 ? " So few hands do not prove that you play well." : ""}`)];
      fill(habits, h("h2", own.leaks.length ? "What goes wrong again and again" : "Patterns in your hands"), own.leaks.length ? shown.map(one) : none, own.hands > 0 && (apart.length > 0 || !table.length) && besides,
        own.n > 0 && h("p.soft.small", `From ${own.graded} graded ${own.graded === 1 ? "hand" : "hands"} of your own. Practice is counted apart.${own.guessed ? ` ${own.guessed} ${own.guessed === 1 ? "decision is" : "decisions are"} left out, because a bet size was guessed.` : ""}`));
    }
    /** Hands nobody opened yet have no answers after the flop. They can be worked out in one go, in the background. */
    const chores = h("div.hh-chores", { role: "status" });
    const begun = () => {
      const now = catching();
      if (now) {
        chores.hidden = narrowed;
        now.listen(heard);
        return fill(chores, h("p", h("b", `Working out ${now.left === 1 ? "the last hand" : `${now.left} hands`} after the flop. `), h("span.soft", "You can go on, or leave and come back.")), h("button.btn.quiet.small", { type: "button", onclick: () => (stopCatching(), begun()) }, "Stop"));
      }
      const open = waiting(hands);
      chores.hidden = narrowed || !open.length;
      fill(chores, open.length > 0 && [h("p", `${open.length} ${open.length === 1 ? "hand has" : "hands have"} no answer after the flop yet. ${open.length === 1 ? "It takes" : "Each takes"} some seconds, in the background.`), h("button.btn.small", { type: "button", onclick: () => (catchUp(open, heard), begun()) }, open.length === 1 ? "Work it out" : "Work them out")]);
    };
    const heard = () => alive && rows.isConnected && (begun(), found.again(), look());
    const ask = () => {
      const all = !narrowed;
      const l = some; // exactly these, whatever is found meanwhile
      const n = all ? hands.length : l.length;
      fill(wipe, h("p", `${all ? "Delete all" : "Delete"} ${n === 1 ? (all ? "your hands, one in all," : "this one hand") : `${n.toLocaleString("en")} hands`} from your account?${all ? "" : " The others stay."}`), h("div.wrap", h("button.btn", { type: "button", onclick: () => {
        dropHands((all ? kept() : l).map(keyOf));
        if (all) docs().forEach((d) => store.remove("meta", d.id)), stopCatching();
        resetList();
        toast("Hands deleted");
        list();
      } }, n === 1 ? "Delete it" : "Delete them"), h("button.btn.quiet", { type: "button", onclick: () => fill(wipe, del()) }, n === 1 ? "Keep it" : "Keep them")));
    };
    const del = () => h("button.btn.quiet.small", { type: "button", onclick: ask }, !narrowed ? "Delete these hands" : some.length === 1 ? "Delete this one hand" : `Delete these ${some.length.toLocaleString("en")} of your hands`);
    const back = h("button.btn.quiet.small.back", { type: "button", onclick: exit }, icon("M15 5l-7 7 7 7"), "More");
    const enter = (words) => () => enterHand(open, { words }).catch(() => toast("That could not be loaded. Check the connection."));
    const kinds = h("p.soft");
    const how = (t, x) => h("li", h("b", t), h("span", x));
    const paste = h("section.hh-paste",
      h("div.stackv", h("h2", "Paste hands from a site"), kinds, box, h("div.wrap", h("button.btn.main", { type: "button", onclick: () => take(box.value) }, "Read hands"), h("label.btn", { for: "hh-file" }, "Choose files"), file),
        !hands.length && said),
      h("ul.hh-how",
        how("PokerStars", "Open the hand history window and copy the text."),
        how("GGPoker", "Download your hands from PokerCraft, then choose the files here."),
        how("What is kept", "Seats, cards and money. Other players' names are dropped while reading.")));
    // Text files can be dropped anywhere on the box.
    const drop = (e) => (e.preventDefault(), paste.classList.toggle("over", e.type === "dragover"));
    paste.addEventListener("dragover", drop);
    paste.addEventListener("dragleave", drop);
    paste.addEventListener("drop", async (e) => {
      drop(e);
      const files = [...e.dataTransfer.files];
      take(files.length ? (await Promise.all(files.map((f) => f.text()))).join("\n\n") : e.dataTransfer.getData("text"));
    });
    // A hand from tonight comes first; pasting is for those who also play online.
    const first = h("section.hh-enter", h("h2", hands.length ? "Another hand?" : "A hand from tonight"), h("p.soft", hands.length ? "From memory, in about half a minute. Exact bets can be left out." : "Tap it in from memory, about half a minute. What they held and the exact bets can be left out."),
      h("div.wrap", h("button.btn.main", { type: "button", onclick: enter(false) }, "Enter a hand"), h("button.btn", { type: "button", onclick: () => quickNote(null, () => list()) }, "Quick note"), h("button.btn", { type: "button", onclick: enter(true) }, "Tell it in words")));
    const undone = toFinish();
    const unfinished = undone.length > 0 && h("section.nt-todo", { "aria-label": "To finish" }, h("h2", "To finish"), h("p.soft", "Tap one to tell the rest. Then it is graded like any other hand."), noteRows(undone, { finish: (x) => finishNote(x, open).catch(() => toast("That could not be loaded. Check the connection.")), changed: () => list() }));
    const now = current();
    const log = h("button.nt-log", { type: "button", onclick: () => open("live", true) }, h("span", h("b", now ? "Session running" : "Session log"), h("small", now ? `${lasted(hours(now))} so far. Its hands, and ending it` : sessions().length ? "Your live sessions, and starting one" : "Start one before you sit down to play live")), icon("next"));
    const adding = h("button.morerow", {  type: "button", "aria-expanded": "false", onclick: (e) => {
      paste.hidden = !paste.hidden;
      e.currentTarget.setAttribute("aria-expanded", String(!paste.hidden));
      if (!paste.hidden) box.focus();
    } }, h("span", h("b", "Import from a poker site"), h("small", "PokerStars or GGPoker, as many hands as you like")), icon("next"));
    const draws = () => fill(kinds, `No-limit hold'em cash hands from PokerStars or GGPoker, 2 to ${seats()} players.`);
    draws();
    bigTables().then(draws, () => {});
    paste.hidden = true;
    const solvingNow = flopLine();
    stop?.();
    stop = solvingNow.leave;
    fill(root, h("div.hh", back, h("div.head", h("div", h("h1", "My hands"))), solvingNow.el, first, unfinished, (now || !hands.length) && log, hands.length > 0 && said,
      hands.length > 0 && [twice, found.bar, found.sum, habits, chores, talk, rows, found.more, !now && log], adding, paste, hands.length > 0 && wipe));
    if (hands.length) begun(), found.start().then((ok) => ok && look().then(deal));
  }

  /* ---------- one hand ---------- */
  function one(hand) {
    const st = states(hand);
    const names = SEATS[hand.n];
    const u = unitOf(hand);
    let at = 0;
    const first = mine(hand)[0];
    if (first !== undefined) at = first;
    const table = h("div.hh-stage");
    const say = h("p.replay-say", { role: "status" });
    const jumps = h("div.seg", { role: "group", "aria-label": "Street" });
    const range = h("input", { type: "range", min: "0", max: String(st.length - 1), "aria-label": "Position in the hand" });
    const prev = h("button.btn", { type: "button", "aria-label": "Back one step", onclick: () => move(at - 1) }, icon("M15 5l-7 7 7 7"));
    const next = h("button.btn.main.grow", { type: "button", onclick: () => move(at + 1) }, "Next");
    const DID = { f: "Fold", x: "Check", c: "Call", b: "Bet", r: "Raise" };
    function move(k) {
      const from = at;
      at = Math.max(0, Math.min(st.length - 1, k));
      const s = st[at];
      const end = at === st.length - 1;
      // One step on, the table goes on from where it was: only what was done moves.
      const was = at === from + 1 ? table.querySelector(".felt") : null;
      const act = was && hand.acts[st[from].act];
      const next_ = was && s.street > st[from].street;
      const el = stepTable({ ...(end ? uncalled(hand, s) : s), did: act && !next_ ? { [act.p]: act.allin ? "All-in" : DID[act.t] } : {}, fresh: next_ ? s.board.length - st[from].board.length : 0 }, { reveal: end ? hand.shown : {}, num: u.num, was });
      const chips = next_ ? gather(was) : null;
      fill(table, el);
      chips?.(el);
      range.value = String(at);
      range.style.setProperty("--p", (at / (st.length - 1)) * 100 + "%");
      [...jumps.children].forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.s === s.street)));
      prev.disabled = at === 0;
      next.disabled = end;
      const a = hand.acts[s.act];
      fill(say, end ? hand.net === null ? "That is as far as you told it. Each decision counts by itself, not who won." : ["The hand is over. You ", hand.net === 0 ? "neither won nor lost anything" : [hand.net > 0 ? "won " : "lost ", h("b", cash(u, Math.abs(hand.net)))], ". The result says nothing about how you played, the grades do."] : [h("b", STREETS[s.street]), u.text(`. ${actSay(names[a.p], a)}.`)]);
    }
    range.addEventListener("input", () => move(+range.value));
    const keys = (e) => {
      if (e.target.closest?.("input,select,textarea,[role=dialog]")) return;
      if (e.key === "ArrowRight") move(at + 1);
      if (e.key === "ArrowLeft") move(at - 1);
    };
    // Straight to the first action of each street that was reached.
    for (let k = 0; k <= st.at(-1).street; k++) {
      const to = st.findIndex((x) => x.street === k);
      if (to >= 0) jumps.append(h("button", { type: "button", "data-s": k, onclick: () => move(to) }, STREETS[k]));
    }
    jumps.hidden = jumps.children.length < 2;
    addEventListener("keydown", keys);
    const pre = h("div.stackv", h("p.soft", "Asking the solver."));
    const waits = held(hand);
    !waits && judge(hand).then(async (v) => {
      // Why, in words, as under an answer in Practice.
      for (const x of v) if (x.grade && (counts(x.grade) || x.grade.tied) && x.said === undefined) {
        const keep = sameRules(x.decision, `${keyOf(hand)}|${x.i}`);
        x.said = await reason(x.decision, x.chosen).catch(() => null);
        keep();
      }
      return v;
    }).then((v) => ((early = v), tale(), v)).then((v) => alive && fill(pre, v.length ? v.map((x) => preBlock(hand, x, () => move(x.i))) : h("p", "You had no decision before the flop."))).catch(() => fill(pre, h("p", "The solver could not be asked.")));
    // The solver works on the flop by itself while the rest is read. A hand it cannot follow, with a straddle for one, is only compared by its ranges.
    const own = fromHistory(hand);
    const jot = noteOf(keyOf(hand));
    // The whole hand in one paragraph, once every decision has its answer.
    let early = null;
    const whole = h("section.hh-whole.stackv", { "aria-label": "The whole hand", hidden: true });
    let told_ = "";
    const tale = () => {
      if (!alive || !own.hand || !early) return;
      const l = ownLesson(own.hand, after.spots?.() || new HandSolve(own.hand).spots, { pre: early, won: hand.net ?? 0 });
      const now = JSON.stringify(l);
      if (now === told_) return;
      told_ = now;
      whole.hidden = !l;
      if (l) fill(whole, h("h2", l.head), h("p.hh-why", u.text(l.text)), l.rule && h("p.hh-rule", h("b", "Next time: "), u.text(l.rule)),
        l.low && h("p", h("b", "At low stakes. "), u.text(`${l.low.where}: ${l.low.text}`), h("span.soft", ` ${JUDGEMENT}`)),
        l.cost?.worst >= 0.005 && h("p.soft", `On average ${l.cost.all - l.cost.worst < 0.005 ? "that costs" : "the dearest decision costs"} about ${u.say(l.cost.worst)}${l.cost.all - l.cost.worst < 0.005 ? "" : `, of ${u.say(l.cost.all)} in all`}. How this one hand ended says nothing about that.`));
    };
    const after = waits ? {} : own.hand ? solved(hand, own.hand, (k) => move(k), tale) : { el: h("div.stackv", h("p", own.error), hand.site !== OWN && post(hand, st)) };
    stop = () => (removeEventListener("keydown", keys), after.leave?.(), (was = { key: keyOf(hand), at: Date.now() }));
    const back = h("button.btn.quiet.small.back", { type: "button", onclick: close }, icon("M15 5l-7 7 7 7"), "All hands");
    fill(root, h("div.hh-room.split",
      h("div.hh-main", h("div.hh-bar", back, h("h1.hand-title", cardRow(hand.cards, { small: true }), "in " + names[hand.hero])),
        table, h("div.hh-dock", say, jumps, h("div.hh-steps", prev, range, next))),
      h("div.split-side.hh-side",
        !waits && walk(hand), h("div.hh-total", jot && h("p.soft", h("b", "Your note: "), told(jot).join(" ") || "only your cards."), hand.net !== null && h("b", { class: hand.net > 0 ? "ok" : hand.net < 0 ? "bad" : "" }, won(hand)), h("p.soft", `${hand.site}, ${stakes(hand)}, ${u.money ? `${u.chips(hand.stacks[hand.hero])} in front of you` : `${bb(hand.stacks[hand.hero])} bb deep`}`),
          hand.unsure?.length > 0 && h("p.soft", `Guessed: ${hand.unsure.join("; ")}. ${hand.unsure.some((t) => /^The suit/.test(t)) ? `Suits were chosen so that they make no flush, which you would have remembered.${hand.unsure.some((t) => !/^The suit/.test(t)) ? " Another size could change the answer." : ""}` : "Another size could change the answer."}`)),
        waits ? h("section.hh-held", h("h2", "Judged after the session"), h("p", "You are still playing, so Pokey says nothing about this hand yet. It is for before and after the table, never for a hand in progress. The hand is kept."), h("button.btn", { type: "button", onclick: () => open("live", true) }, "To the session"))
          : [whole, h("section", h("h2", "Before the flop"), pre), h("section", h("h2", "After the flop"), after.el)], h("section.hh-tags", { "aria-label": "Tags" }, h("h2", "Tags"), tagEditor(keyOf(hand))))));
    move(at);
  }

  const asked = key && kept().find((x) => keyOf(x) === key);
  if (asked) one(asked);
  else list();
  return () => ((alive = false), stop?.());
}

/* ---------- comparing with the solver ---------- */

/** The same hand in the tutor, one own decision after the other. Hands the solver cannot follow have no button. */
function walk(hand) {
  const r = fromHistory(hand);
  return r.hand && h("button.btn", { type: "button", onclick: () => openPlayed(r.hand) }, "Walk me through this hand");
}

function askTutor(decision, chosen) {
  const el = h("span.link-slot");
  import("./tutor.js").then((m) => fill(el, m.tutorButton({ kind: "decision", decision, chosen }, "Ask the tutor"))).catch(() => {});
  return el;
}

/** The reason in a coach's words, before any number. Nothing where it is not proven. */
/** `l`: amountsOf() of the decision, so that the words say what was on its buttons. */
const because = (said, u, l = []) => said?.text && [h("p.hh-why", u.text(said.text, l)), said.tip && h("p.hh-rule", h("b", "Remember: "), u.text(said.tip, l))];
const often = (f) => (f >= 0.85 ? "nearly always does that" : f >= 0.55 ? "mostly does that" : f >= 0.3 ? "often does that" : f >= 0.1 ? "sometimes does that" : f >= 0.02 ? "seldom does that" : "does not do that");

/** Under a decision without a verdict: what is certain about it, and a rule of thumb that is called one. `i`: the action, as in the kept hand. */
function certain(hand, i, u) {
  const own = fromHistory(hand).hand;
  const step = own && play(own).steps[i];
  if (!step?.act) return null;
  const pre = hand.acts.slice(0, i).filter((a) => a.s === 0);
  const f = knownOf(step, hand.cards, pre.some((a) => a.t === "c") && !pre.some((a) => a.t === "r" || a.t === "b"));
  const [l, rule] = [factLines(f, u.chips), thumb(f)];
  return (l.length > 0 || rule) && h("div.hh-sure-of.stackv", l.length > 0 && [h("h4", "What is certain"), l.map((t) => h("p", t))], rule && h("p.hh-rule", h("b", "Rule of thumb: "), u.text(rule), h("span.soft", ` ${THUMB}`)));
}

function preBlock(hand, x, jump) {
  const did = hand.acts[x.i];
  const title = h("h3", spotName(hand, x.i));
  const see = h("button.btn.quiet.small", { type: "button", onclick: jump }, "Show on the table");
  const u = unitOf(hand);
  if (!x.grade) return h("div.stackv.judged", title, h("p", x.why), x.need && h("p", `Calling closed the action, so the price is exact: you needed ${pct(x.need, 1)} equity.`), certain(hand, x.i, u), see);
  const d = x.decision;
  const drill = h("span.link-slot");
  if (rankOf[x.grade.grade] > 0) drillFor(drillsOf(entryOf(hand), { at: x.i }))
    .then((k) => k && fill(drill, h("button.btn.small", { type: "button", title: k.name, onclick: () => go("practice", { drill: k.id }) }, "Practise this")));
  return h("div.stackv.judged", title,
    gradeTop(x.grade, u), h("p", u.text(`You ${{ f: "folded", c: "called", x: "checked", r: `raised to ${bb(did.to || 0)}` }[did.t]}. ${d.freq.words ? turnedSay(openOf(d)) : `The solver ${often(d.freq[x.chosen])} with this hand.`}`)), because(x.said, u, amountsOf(d)),
    d.openLimp && counts(x.grade) && h("p.soft", OPEN_LIMP),
    d.view.seats[d.view.seat].reach[classOf(...hand.cards)] < 0.02 && h("p.soft", "The solver almost never gets here with this hand, so read this as a guess."),
    mixBars(d.acts, d.freq, { own: u, chosen: x.chosen, ev: settings().showEv ? d.ev : undefined }),
    x.doubt && h("p.soft", x.doubt),
    x.size && h("p", `Your size was ${u.chips(x.size.yours)}, the closest one in the solver is ${u.whole ? "about " : ""}${u.chips(x.size.solver)}.`),
    d.toCall > 0 && did.t !== "r" && h("p.soft", `Calling cost ${u.chips(d.toCall)} to win ${u.chips(price(d).win)}: ${pct(price(d).need)} equity needed with no more betting.`),
    h("div.wrap", see, drill, askTutor(d, x.chosen)));
}

/** Every decision after the flop, answered one after the other in the background: {el, leave()}. `jump(k)` puts action k on the table. */
function solved(x, hand, jump, hear = () => {}) {
  const el = h("div.stackv.hh-after");
  const u = unitOf(x);
  if (x.board.length < 3) return (fill(el, h("p", "The hand ended before the flop.")), { el });
  if (!x.acts.some((a) => a.p === x.hero && a.s > 0)) return (fill(el, h("p", x.acts.some((a) => a.p === x.hero && a.t === "f") ? "You had folded before the flop." : "You had no decision after the flop.")), { el });
  const saw = (s) => Array.from({ length: x.n }, (_, p) => p).filter((p) => !x.acts.some((a) => a.p === p && a.t === "f" && a.s < s)).length;
  const many = saw(1);
  let going = null;
  const live = h("p.hh-busy", { role: "status" });
  const list = h("div.stackv");
  const sure = h("p.soft.small.hh-sure"); // how exact all this is, said once for the hand
  // One card a decision, drawn again only when its answer comes, so that nothing under a finger moves without need.
  const cards = new Map();
  function draw() {
    const { solve } = going;
    const spots = solve.spots.filter((y) => y.street);
    const open = spots.filter((y) => y.state === "wait");
    live.hidden = !open.length;
    if (open.length) fill(live, h("b", `${solve.busy || "Starting the solver"}.`), h("span", " You can go on: step through the hand, or leave and come back. It is kept."));
    for (const y of spots) {
      const was = cards.get(y.at);
      const state = y.thinking ? "wait" : y.state; // the reason follows the answer within a second: both come at once
      if (was?.state === state) continue;
      const card = answer(y);
      was ? was.el.replaceWith(card) : list.append(card);
      cards.set(y.at, { state, el: card });
    }
    fill(sure, !open.length && !spots.some((y) => y.thinking) && howSureAll(spots, hand));
    hear();
  }
  const didSay = (a) => ({ f: "folded", x: "checked", c: "called", b: `bet ${u.chips(a.to || 0)}`, r: `raised to ${u.chips(a.to || 0)}` })[a.t];
  function answer(y) {
    const s = y.step;
    const title = h("h3", `${STREETS[y.street]}: ${s.toCall > 0.005 ? `facing ${u.chips(s.toCall)}` : "no bet yet"}`);
    if (y.state === "wait" || y.thinking) return h("div.stackv.judged.is-wait", title, h("p.soft", "The answer comes here."));
    const see = h("button.btn.quiet.small", { type: "button", onclick: () => jump(y.at) }, "Show on the table");
    if (y.state !== "done") return h("div.stackv.judged", title, h("p", h("b", "No verdict. "), y.why), certain(x, y.at, u), see);
    const { d } = y;
    const a = x.acts[y.at];
    const rough = unsure(y);
    const v = verdict(y);
    const to = studyOpts(y, hand);
    const drill = h("span.link-slot");
    if (!rough && rankOf[y.g?.grade] > 0) drillFor(drillsOf(entryOf(x), { at: y.at })).then((k) => k && fill(drill, h("button.btn.small", { type: "button", title: k.name, onclick: () => go("practice", { drill: k.id }) }, "Practise this")));
    // With three and more players the engine only samples. That is no answer to learn from, so what is certain comes first and the estimate is folded away.
    if (y.from === "sampled") return h("div.stackv.judged", title, h("p", h("b", "No verdict. "), `You ${didSay(a)}. ${y.players > 2 ? `Nobody can solve ${y.players} players exactly.` : "This cannot be solved exactly here."}`), certain(x, y.at, u),
      h("details.hh-rough", h("summary", "A rough estimate"), Number.isFinite(y.equity) && h("p", `If nobody bet again you would win about ${pct(y.equity)} against the hands this betting suggests. Who holds what is a guess, and later bets cost more, so this alone is no reason to call.`), mixBars(d.acts, d.freq, { own: u, chosen: y.chosen ?? undefined, pot: d.toCall ? undefined : d.pot }), y.forced && h("p.soft", "The solver would rarely get here with your hand, so it was put into its range."), y.why && h("p.soft", u.text(y.why)), doubtSay(y) && h("p.soft", doubtSay(y))),
      h("div.wrap", see, !y.kept && askTutor(d, y.chosen)));
    return h("div.stackv.judged", title,
      rough ? v && h("p", h("b", `${v.text}. `), y.from !== "own" && h("span.soft", "Not graded.")) : y.g && gradeTop(y.g, u),
      h("p", `You ${didSay(a)}. ${rough && y.from !== "own" ? "The estimate" : "The solver"} ${y.chosen === null ? "has no action like it." : `${often(d.freq[y.chosen])} with this hand.`}`), !rough && because(y.said, u),
      mixBars(d.acts, d.freq, { own: u, ev: settings().showEv && !rough && d.ev ? d.ev : undefined, chosen: y.chosen ?? undefined, pot: d.toCall ? undefined : d.pot }),
      rough && Number.isFinite(y.equity) && h("p", `You have about ${pct(y.equity)} equity ${y.players > 2 ? `against ${y.players === 3 ? "both" : `all ${y.players - 1}`} of them at once` : "against the range this betting suggests"}${y.need ? `, and a call needs ${pct(y.need)}` : ""}.`),
      y.forced && h("p.soft", "The solver would rarely get here with your hand, so it was put into its range."),
      y.why && h("p.soft", u.text(y.why, amountsOf(d))), doubtSay(y) && h("p.soft", doubtSay(y)),
      h("div.wrap", see, to && h("button.btn.quiet.small", { type: "button", onclick: () => go("study", to) }, "Open in Study"), drill, !y.kept && askTutor(d, y.chosen)));
  }
  const panel = many === 2 && flopPanel(hand, keyOf(x), () => {
    if (!going) return;
    going.leave();
    cards.clear();
    fill(list);
    going = refresh(hand, keyOf(x), draw);
    draw();
  });
  going = follow(hand, keyOf(x), draw);
  fill(el, many > 2 && x.acts.some((a) => a.s === 1 && a.p === x.hero) && h("p", `${many} players saw the flop. No exact solution exists for that, so the flop is not graded. What is certain stands under each decision.${[2, 3].some((s) => saw(s) === 2 && x.acts.some((a) => a.s === s && a.p === x.hero)) ? lateGraded() ? " Once only two are left, the hand is solved and graded again." : " Once only two are left, you see what the solver does, without a grade." : ""}`), panel?.el, live, list, sure);
  draw();
  return { el, spots: () => going?.solve.spots, leave: () => (panel?.leave?.(), going.leave()) };
}

/** For hands the solver cannot follow action by action. */
function post(hand, st) {
  const el = h("div.stackv");
  const hu = headsUp(hand);
  const u = unitOf(hand);
  if (hu.why) return h("p", hu.why);
  const line = lineTo(hand);
  const flop = hand.board.slice(0, 3);
  const flopPart = h("div.stackv");
  // Any flop can be solved in Study; the pot, stacks and both ranges come along.
  const setUp = async () => {
    const pf = await preflop(line, { stacks: hand.stacks });
    if (!pf.known || (await guessed(line, { stacks: hand.stacks })).size) return toast("The charts have no good answer for the betting before the flop in this hand, so there are no ranges to solve it with.");
    const even = hand.stacks.every((x) => x === hand.stacks[0]);
    const { pot, stacks } = hu.start(1);
    const seats = [hu.oop, hu.ip];
    go("study", { mode: "solver", board: flop.map(name).join(""), pot, stacks, ranges: seats.map((p) => pf.seats[p].reach), names: seats.map((p) => SEATS[hand.n][p]), title: "Your hand", rake: true, ...(even && { line, conf: { players: hand.n, stack: hand.stacks[0] } }) });
  };
  const live = () => !deviceFlops() ? h("p.soft", "This device cannot solve a flop well enough to go by, so there is no answer for yours. Turns and rivers it can solve.") : hu.start(1) && Math.min(...hu.start(1).stacks) > 0.01 && [
    h("p.soft", "The solver in Study can work out your exact flop. That takes a minute or more, and both ranges are taken from the preflop charts."),
    h("div", h("button.btn", { type: "button", onclick: (e) => { const b = e.currentTarget; b.disabled = true; setUp().catch(() => ((b.disabled = false), toast("The ranges for this hand could not be read."))); } }, "Set it up in Study"))];
  libraryIndex().then((all) => {
    const same = all.filter((x) => shape(x.line, x.players) === shape(line, hand.n)).map((x) => [flopDistance(flop, parse(x.board)), x]).sort((a, b) => a[0] - b[0]);
    const best = same[0];
    const deep = Math.min(...(hu.start(1)?.stacks || [0]));
    if (!best) return fill(flopPart, h("p", "The library has no solved flop for this preflop line yet."), live());
    if (best[0] > 9) return fill(flopPart, h("p", `The library has this preflop line, but no flop like ${prettyAll(flop)}.`), live());
    const far = deep < best[1].stack * 0.7 || deep > best[1].stack * 1.4;
    fill(flopPart, h("p", best[0] === 0 ? "This flop is in the library, up to a change of suits." : `The closest solved flop is ${prettyAll(parse(best[1].board))}. Read it as a guide, not as the answer for your board.`),
      far && h("p.soft", `It was solved with ${bb(best[1].stack)} bb behind. You had ${bb(deep)}, so bet sizes and stack-offs will differ.`),
      h("div", h("button.btn", { type: "button", onclick: () => go("study", { mode: "flops", id: best[1].id }) }, "Open it in Study")), best[0] > 0 && live());
  }).catch(() => fill(flopPart, h("p", "The solved flops could not be read."), live()));

  const later = h("div.stackv");
  const mineOn = (s) => hand.acts.some((a) => a.s === s && a.p === hand.hero);
  const from = mineOn(2) || (mineOn(3) && hu.start(2)) ? 2 : mineOn(3) ? 3 : 0;
  const begin = from && hu.start(from);
  if (!begin || Math.min(...begin.stacks) < 0.01) fill(later, h("p.soft", hand.board.length < 4 ? "The hand ended on the flop." : "You had no decision on the turn or river."));
  else fill(later, h("p", `The ${from === 3 ? "river" : mineOn(2) ? "turn" + (mineOn(3) ? " and river" : "") : "river"} can be solved on your device with the real pot, stacks and bet sizes. It takes some seconds, longer on an older phone.`),
    h("p.soft", "Both ranges are taken from the solver's preflop play. What the flop betting told about them is not included, so weak hands are somewhat overcounted."),
    h("div", h("button.btn.main", { type: "button", onclick: () => solve().catch((e) => {
      const m = String(e.message || e);
      fill(later, h("p", /stopped/.test(m) ? "The solver was needed elsewhere. Try again." : /MB/.test(m) ? "These ranges are too wide to solve on this device." : /guessed/.test(m) ? "The charts have no good answer for the betting before the flop in this hand, so there are no ranges to solve it with." : /empty/.test(m) ? "One of the ranges is empty: the solver never gets here with this preflop line." : "This line could not be solved."), h("div", h("button.btn", { type: "button", onclick: () => solve().catch(() => {}) }, "Try again")));
      console.warn(m);
    }) }, "Solve it")));

  async function solve() {
    const bar = h("p.soft.num", { role: "status" }, "Starting the solver");
    fill(later, bar);
    const tell = (p) => (bar.textContent = `Solving, ${(p.ms / 1000).toFixed(0)} s. Still off by ${pct(p.exploit, 1)} of the pot.`);
    const pf = await preflop(line, { stacks: hand.stacks });
    if (!pf.known) throw new Error("empty");
    const loose = await guessed(line, { stacks: hand.stacks });
    if (loose.has(hu.oop) || loose.has(hu.ip)) throw new Error("guessed ranges");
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
        out.push(h("div.stackv.judged", h("h3", `${STREETS[s.street]}: ${v.toCall ? `facing ${u.say(s.toCall)}` : "no bet yet"}`),
          gradeTop(g, u), h("p", `You ${{ f: "folded", x: "checked", c: "called", b: `bet ${u.say(a.to || 0)}`, r: `raised to ${u.say(a.to || 0)}` }[a.t]}${isAggro(a) ? `, compared here with ${actLabel(v.acts[i], { pot: v.toCall ? undefined : v.pot }).toLowerCase()}` : ""}.`),
          mixBars(v.acts, q.freq, { own: u, ev: settings().showEv ? q.ev : undefined, chosen: i, pot: v.toCall ? undefined : v.pot }), h("div", askTutor(d, i))));
      }
      steps.push(i);
    }
    fill(later, out, gone && h("p", gone), !out.length && !gone && h("p", "You had no decision here."),
      h("p.soft", `Values count from each decision on${u.money ? "" : ", in bb"}.${forced ? " The solver would rarely hold your hand after this preflop line, so it was added to the range by hand." : ""} Ranges come from the preflop charts and ignore the flop betting.`));
  }
  add(el, h("h3", "Flop"), flopPart, hand.board.length > 3 && h("h3", "Turn and river"), hand.board.length > 3 && later);
  return el;
}
const add = (el, ...kids) => el.append(...kids.filter(Boolean));
