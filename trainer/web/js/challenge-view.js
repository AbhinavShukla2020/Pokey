// "Challenge a friend" on the screen: choosing a kind of hand, sending ten of them, playing them without a word about the answers, and both results side by side.
// challenge.js has the rules and the codes, challenge-deal.js the hands, challenge-card.js the talk with the server. practice.js opens it (mode "challenge") and lends its words.
//
// Two ways to a friend. With an account on the same server: by name; the server gives out a friend's answers once one's own are in (server/src/challenges.js), and they are
// never stored on this side. Without: a code to copy, which the friend pastes or opens as a link, and a short one that comes back.
//
// One document for each ten hands, whoever dealt them: meta/challenge-<id>, {id, kind: "challenge", v: 1, code, what, start, end?, made?: true, hands: [attempt + {q, ks: [{kind, name,
// cost}], did, hard, ms}] or {q, out: true}, theirs?: the friend's letters, only from a code}. In `meta` and not in `sessions`, as the skill test: they count in no average and no streak.
import { h, fill, toast, troubleSay } from "./util.js";
import { icon } from "./app.js";
import { CLASS, className, combo, prettyAll } from "./cards.js";
import { GRADES, STREETS, actColor, attempt, byKind, counts, isAggro, readAct } from "./model.js";
import { byChart } from "./tsolver.js";
import { gradeAnswer, keptSize, sizeKept } from "./size-mark.js";
import { unit } from "./setup.js";
import * as store from "./store.js";
import { cardRow, pokerTable } from "./table.js";
import { act, ask, online } from "./challenge-card.js";
import { LEAST, LENGTH, WHATS, compare, nameOfWhat, pack, packResult, picksOf, unpack, worthOf } from "./challenge.js";
import { dealTen, hasLate, isHardHand, openHand } from "./challenge-deal.js";
import { figures, kindName } from "./skill-view.js";

/* ---------- what the daily challenge (daily-view.js) uses too: ten hands in a row without a word about the answers, and the parts of a result ---------- */
//   runHands({el, title, doc, save, words, open, isHard, sizes, onStop, onEnd}) -> {stop}   plays what is left of `doc` (its hands as in challenge-view.js), stores after every answer
//       sizes: a button for every size of a bet. `did` is still the kind of play, which is what two people are compared by; the size is kept as in Practice (sizeKept), and `dc`
//       is what the answer costs where the kind is right and this one play of it is a mistake whatever its size mark says, such as an all-in
//       open(q, {signal}) -> the decision, null where it is left out; fails where it could not be loaded
//   handRow({a, r, theirs, name, open})   one hand of the result. a: the stored answer, r: its row of compare(), theirs: are the other's answers there?
//   saver(attempts, keep)                 the button that brings missed ones back in Review
//   copyBox(text, cls, label)             a text with a button to copy it

let css;
export const styles = () => (css ??= Promise.all(["skill", "challenge"].map((f) => new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL(`../css/${f}.css`, import.meta.url).href, onload: done, onerror: done }))))));
export const btn = (cls, text, onclick, extra = {}) => h("button.btn" + cls, { type: "button", onclick, ...extra }, text);
export const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const DID = { Fold: "folded", Check: "checked", Call: "called", Bet: "bet", Raise: "raised", "All-in": "went all-in" };
const list2 = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l.at(-1)}`);

export function copyBox(text, cls = "", label = "Text to send to your friend") {
  const box = h("textarea.cg-code", { rows: String(Math.max(4, text.split("\n").length)), readonly: true, "aria-label": label, onfocus: (e) => e.target.select() });
  box.value = text;
  const b = btn(cls, "Copy", async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch { // not allowed in a frame: by the old way, or by hand
      box.focus();
      box.select();
      ok = document.execCommand?.("copy");
    }
    b.textContent = ok ? "Copied" : "Copy it by hand";
    setTimeout(() => (b.textContent = "Copy"), 2500);
  });
  return h("div.cg-copy", box, h("div.tz-go", b));
}

export function runHands({ el, title, doc, save, words, open, isHard, sizes = false, onStop, onEnd }) {
  const work = new AbortController();
  const { signal } = work;
  let now = null; // the hand on the table
  const left = () => Array.from({ length: LENGTH }, (_, q) => q).filter((q) => !doc.hands.some((x) => x.q === q));
  const bar = h("div.pr-bar");
  const stage = h("div.pr-stage");
  const side = h("div.pr-side.split-side");
  const dock = h("div.pr-dock");
  fill(el, h("div.pr.split.tz-run", bar, stage, side, dock));
  scrollTo(0, 0);
  const ahead = new Map();
  /** One after another: a turn or river takes the solver for itself. */
  let line = Promise.resolve();
  const have = (q) => {
    if (!ahead.has(q)) {
      const p = (line = line.catch(() => {}).then(() => (signal.aborted ? null : open(q, { signal }))));
      p.catch(() => {});
      ahead.set(q, p);
    }
    return ahead.get(q);
  };
  const skip = (q) => {
    doc.hands = [...doc.hands, { q, out: true }];
    save(doc);
    next();
  };
  async function next() {
    now = null;
    const [q, ...more] = left();
    if (q === undefined) return stop(), onEnd();
    fill(bar, btn(".small.quiet.pr-end", "Stop", () => (stop(), onStop())), h("b.pr-name", { role: "heading", "aria-level": "1" }, title), h("span.pr-stats.num", h("span", ((out) => `${doc.hands.length - out + 1} of ${LENGTH - out}`)(doc.hands.filter((x) => x.out).length))));
    fill(dock);
    const t = setTimeout(() => !signal.aborted && !now && (fill(side), fill(stage, h("div.load", { role: "status" }, h("p", "Dealing the next hand"), h("div.bar", h("i", { style: { width: "12%" } }))))), 250);
    let d;
    try {
      d = await have(q);
    } catch (e) {
      clearTimeout(t);
      if (signal.aborted) return;
      ahead.delete(q);
      fill(side);
      fill(stage, h("div.load", { role: "alert" }, h("h2", "This hand did not open"), h("p", troubleSay(e))));
      fill(dock, e?.newer ? btn(".main", "Load the page again", () => (window.pokeyLoad || (() => location.reload()))((x) => toast(x))) : [btn(".main", "Try again", next), btn("", "Leave this hand out", () => skip(q))]);
      return;
    }
    clearTimeout(t);
    if (signal.aborted) return;
    if (!d) return skip(q);
    put(q, d);
    more.slice(0, 2).forEach(have);
  }
  function put(q, d) {
    const kinds = byKind(d);
    const sized = sizes && kinds.length < d.acts.length && !byChart(d); // the chart before the flop judges the kind of play and no size: one button for a raise
    const list = sized ? d.acts.map((a, i) => ({ i, kind: kinds.find((k) => k.all.includes(i)).kind, text: unit().full(a, { pot: d.street ? d.pot : undefined }) })) : kinds;
    fill(stage, h("div.pr-spot", h("b", d.title), h("span.soft", words.story(d))), pokerTable(d, { deal: true, num: unit().num }));
    fill(side, h("div.pr-wait", h("dl.bignums.pr-figs", figures(d).map(([t, v]) => h("div", h("dt", t), h("dd", v)))), h("section.pr-how", h("h3", "How you got here"), words.way(d)),
      h("p.pr-wide.pr-keys.soft", "Keys: ", h("kbd", "1"), " to ", h("kbd", String(list.length)), " for an action, or ", h("kbd", "f"), " ", h("kbd", "c"), " ", h("kbd", "r"))));
    const at = performance.now();
    const pick = (x, ev) => {
      // The next hand's buttons stand where these were: the second half of a double tap must not answer it.
      if (now?.d !== d || (ev?.detail > 0 && performance.now() - at < 300)) return;
      now = null;
      const ks = worthOf(d).map((k, i) => ({ kind: k.kind, name: kindName(d, kinds[i]), cost: k.cost }));
      const did = kinds.findIndex((k) => k.all.includes(x.i));
      const g = sized && gradeAnswer(d, x.i);
      const lost = g && !g.size && counts(g) && g.score < 100 && ks[did].cost === 0;
      doc.hands = [...doc.hands, attempt(d, x.i, { ...(sized ? sizeKept(d, x.i, g) : { sm: 1 }), ...(lost && { dc: Math.max(0.0001, Math.round(1e4 * (g.share ?? 0)) / 1e4) }), q, ks, did, hard: isHard(d), ms: Math.round(performance.now() - at) })];
      save(doc);
      next();
    };
    const color = (x) => (x.kind === "raise" && !sized ? "var(--bet2)" : actColor(d.acts[x.i], d.acts));
    const sub = ({ i, kind }) => (kind === "call" ? unit().chips(d.toCall) : sized && d.acts[i].t === "b" && !d.acts[i].allin ? unit().chips(d.acts[i].to) : "");
    fill(dock, h("div.acts", list.map((x, i) => h("button.act", { type: "button", class: i > 0 && color(x) === "var(--bet1)" ? "pale" : "", style: { "--c": color(x) }, onclick: (ev) => pick(x, ev) }, x.text || kindName(d, x), h("small", sub(x), h("kbd", String(i + 1)))))));
    now = { list, pick, d };
    scrollTo(0, 0);
  }
  const onKey = (ev) => {
    if (!now || ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input,select,textarea,[role=dialog],dialog")) return;
    const k = ev.key.toLowerCase();
    const x = /^[1-9]$/.test(k) ? now.list[+k - 1] : now.list.find((y) => ({ f: ["fold"], c: ["call", "check"], x: ["check"], r: ["raise"], b: ["raise"] })[k]?.includes(y.kind));
    if (x) ev.preventDefault(), now.pick(x);
  };
  document.addEventListener("keydown", onKey);
  const stop = () => {
    work.abort();
    now = null;
    document.removeEventListener("keydown", onKey);
  };
  next();
  return { stop };
}

/** What a stored answer was, with its size where one was picked. */
const didSay = (a) => {
  const x = readAct(a.acts[a.a]);
  if (a.sm || !isAggro(x)) return DID[a.ks[a.did].name];
  return x.allin ? "went all-in" : `${x.t === "b" ? "bet" : "raised to"} ${unit().chips(x.to)}`;
};
/** The verdict on the size of a stored answer: {ok, text}, `ok` null where it has none. Null where no size was picked, or the play itself was wrong. */
export function sizeSay(a) {
  const mark = keptSize(a);
  if (!mark) return null;
  if (mark === "u") return { ok: null, text: a.s === 2 ? "Size: no clear mistake" : "Size: not graded" };
  if (mark === "f") return { ok: true, text: a.s === 1 ? "Size: fine" : "Size: right" };
  const [own, best] = [a.a, a.sb].map((i) => readAct(a.acts[i]));
  return { ok: false, text: `Size: too ${own.to > best.to ? "big" : "small"}. Better: ${best.allin ? "all-in" : unit().chips(best.to)}` };
}
/** Was the play wrong, or its size? */
export const missed = (a) => !!a.ks && (a.ks[a.did].cost > 0 || a.dc > 0 || keptSize(a) === "w");
const scoreOf = (a) => GRADES[keptSize(a) === "w" ? a.pg : a.g].score;

export function handRow({ a, r, theirs, name, open }) {
  if (!a?.ks) return h("li.cg-hand", h("span.soft", `Hand ${r.q + 1}: left out.`));
  const say = (k) => a.ks.find((y) => y.kind === k)?.name;
  const mark = (p) => h("span.ck-mark", { class: p.ok ? "ok" : "bad" }, icon(p.ok ? "check" : "cross"));
  const who = (t, p, did = DID[say(p.kind)]) => h("span.cg-did", mark(p), h("span", t, " ", h("b", did), h("span.sr", p.ok ? ", right" : ", wrong")));
  const size = sizeSay(a);
  return h("li.cg-hand", h("button", { type: "button", onclick: () => open(a) },
    h("span.cg-cards", cardRow(a.c, { small: true }), a.b?.length > 0 && cardRow(a.b, { small: true })),
    h("span.cg-say", h("small", `${STREETS[a.s]}, ${a.s ? prettyAll(a.c) : className(CLASS[combo(...a.c)])}, ${a.s ? a.p : a.n}${r.hard ? ". Hard hand" : ""}`), who("You", r.mine, didSay(a)), size && (size.ok === null ? h("small", size.text + ".") : h("span.cg-did.cg-size", mark(size), h("span", size.text + "."))), theirs && (r.theirs ? who(name, r.theirs) : h("span.soft", "Not compared: this hand was different for them.")),
      h("small", `Right: ${list2(r.right.map((k) => say(k).toLowerCase()))}${a.dc > 0 ? `, but not ${readAct(a.acts[a.a]).allin ? "all-in" : "this much"}` : ""}.`)),
    icon("next")));
}
export function saver(l, keep) {
  const b = btn(".small", l.length > 1 ? `Bring the ${l.length} you missed back in Review mistakes` : "Bring the one you missed back in Review mistakes", () => {
    l.forEach(({ q, ks, did, hard, dc, ...a }) => keep(a, scoreOf(a)));
    b.disabled = true;
    b.textContent = "They come back from tomorrow";
  });
  return h("div.tz-save", b);
}

/* ---------- a challenge ---------- */

const date = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const docs = () => store.all("meta").filter((d) => d.kind === "challenge" && Array.isArray(d.hands) && typeof d.code === "string").sort((a, b) => b.start - a.start);
const docOf = (id) => docs().find((d) => d.id === "challenge-" + id);
const save = (doc) => store.put("meta", doc.id, doc);
const idOf = (doc) => doc.id.slice(10);
/** The document for ten hands out of a code; there is only one, so nobody gets a second go at the same hands. */
function docFor(x, more = {}) {
  const doc = docOf(x.id) || { id: "challenge-" + x.id, kind: "challenge", v: 1, code: x.code, what: x.what, start: Date.now(), hands: [], ...more };
  if (x.picks && !doc.made) doc.theirs = x.picks;
  save(doc);
  return doc;
}
/** A code from the server is a stranger's text like any other. */
const read = (code) => {
  try {
    const x = unpack(code);
    return x.type === "hands" ? x : null;
  } catch {
    return null;
  }
};
/** A page of our own can be opened by a link. On claude.ai, in the phone app and behind a sign-in the code is pasted. */
const linkTo = (code) => (/^https?:$/.test(location.protocol) && !window.claude && !window.pokeyApp && !store.server.info?.required ? `${location.origin}${location.pathname}#challenge=${code}` : null);

/** Runs in `el`. words: {way, story} of practice.js, `review(el, attempt, exit, back)`, `keep(attempt)`; `code` from a link. Returns {place, stop}. */
export function startChallenge(el, { words, review, keep, exit, code }) {
  let gone = false;
  let work = new AbortController(); // hands being dealt or opened
  let table = null; // the hands being played
  let got = null; // what the server said: {on, people, list}
  let kind = "all";
  const fresh = new Map(); // decisions dealt here a moment ago, so that they need not be opened again: code -> [d]
  const halt = () => (work.abort(), (work = new AbortController()), table?.stop(), (table = null));
  const quit = () => (halt(), exit());

  const page = (title, back, ...kids) => {
    halt();
    fill(el, h("div.tz.cg", h("div.tz-top", h("button.btn.small.quiet", { type: "button", onclick: back }, "Back"), h("h1", { tabindex: "-1" }, title)), kids));
    scrollTo(0, 0);
    el.querySelector("h1").focus({ preventScroll: true });
  };
  /** A button that waits for the server and says what went wrong. */
  const doing = (cls, text, f) => {
    const b = btn(cls, text, async () => {
      b.disabled = true;
      try {
        await f();
      } catch (e) {
        toast(e.message);
      }
      b.disabled = false;
    });
    return b;
  };
  async function tell(body) {
    const list = await act(body);
    got = { ...got, list };
    return list;
  }
  /** The challenges of the server that are about these ten hands. */
  const rowsOf = (doc) => (got?.list || []).filter((c) => c.code && read(c.code)?.id === idOf(doc));
  /** Answers that are finished here and not yet with the server. */
  async function settle() {
    for (const c of got?.list || []) {
      const x = c.code && c.mine === null && c.state !== "no" && read(c.code);
      const doc = x && docOf(x.id);
      if (doc?.end) await tell({ do: "answer", id: c.id, picks: picksOf(doc.hands) }).catch((e) => console.warn("challenge", e.message));
    }
  }

  /* ---------- the front ---------- */

  function front() {
    const news = h("div.cg-part");
    const own = h("div.cg-part");
    const kinds = h("div.cg-kinds", { role: "group", "aria-label": "What kind of hands?" }, WHATS.filter(([id]) => id !== "late" || hasLate()).map(([id, name, line]) => (id === "all" && !hasLate() ? [id, "Mixed", "Before the flop and on it"] : [id, name, line])).map(([id, name, line]) => h("button", { type: "button", "aria-pressed": String(id === kind), onclick: (e) => {
      kind = id;
      kinds.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    } }, h("b", name), h("small", line))));
    const paste = h("textarea", { rows: "3", maxlength: "20000", spellcheck: "false", autocapitalize: "none", autocomplete: "off", "aria-label": "The code from your friend", placeholder: "pokey1.…" });
    const err = h("p.bad", { role: "alert", hidden: true });
    const take = () => {
      err.hidden = true;
      try {
        opened(paste.value);
      } catch (e) {
        err.textContent = e.message;
        err.hidden = false;
      }
    };
    const paint = () => {
      fill(news, (got?.list || []).filter((c) => !c.sent && c.state === "asked").map(invited));
      const rows = past();
      fill(own, rows.length > 0 && [h("h2", "Your challenges"), h("ul.tz-hands", rows)]);
    };
    page("Challenge a friend", quit, h("div.tz-body",
      news,
      h("p.tz-lead", "The same ten hands for both of you. Afterwards you see who played them better, and which hand decided it."),
      h("section", h("h2", "What kind of hands?"), kinds, h("div.tz-go", btn(".main", "Deal ten hands", deal))),
      h("section", h("h2", "Got a code from a friend?"), paste, err, h("div.tz-go", btn("", "Open it", take))),
      own));
    paint();
    ask(true).then(async (x) => {
      if (!x || gone) return;
      got = x;
      if (own.isConnected) paint();
      await settle();
      if (own.isConnected) paint();
    }).catch((e) => console.warn("challenges", e.message));
  }
  const invited = (c) => h("section.cg-in", h("h2", `${c.friend.name} challenges you`), h("p", "Ten hands, the same for both of you. When you have both finished, each of you sees what the other answered in these ten. They see nothing else of yours."),
    h("div.tz-go", doing(".main", "Accept", async () => {
      const at = (await tell({ do: "accept", id: c.id })).find((x) => x.id === c.id);
      const x = at?.code && read(at.code);
      if (!x) throw new Error("These hands come from another version of Pokey, so they cannot be opened here.");
      ready(docFor(x));
    }), doing("", "No, thanks", async () => {
      await tell({ do: "decline", id: c.id });
      front();
    })));
  /** Every challenge once: those of the server by the friend's name, and those that went by code. */
  function past() {
    const line = (title, small, onclick, end) => h("li", h("button.cg-line", { type: "button", onclick }, h("span", h("b", title), h("small", small)), end || icon("next")));
    const seen = new Set();
    const rows = (got?.list || []).filter((c) => c.sent || c.state !== "asked").map((c) => {
      const x = c.code && read(c.code);
      if (x) seen.add(x.id);
      const doc = x && docOf(x.id);
      const name = `${c.friend.name}${x ? `, ${nameOfWhat(x.what).toLowerCase()}` : ""}`;
      const left = doc?.end ? 0 : LENGTH - (doc?.hands.length || 0);
      const say = c.state === "no" ? (c.sent ? "Declined." : "You declined.") : !x ? "From another version of Pokey." : left ? `Your turn, ${many(left, "hand")} to go.${c.done ? " They are done." : ""}` : c.state === "asked" ? "Not accepted yet." : !c.done ? "Waiting for them to finish." : verdictOf(compare(doc.hands, c.theirs), c.friend.name);
      return line(name, `${date(c.created)}. ${say}`, () => (!x || c.state === "no" ? drop(c) : left ? ready(docFor(x)) : result(doc, c)));
    });
    return [...rows, ...docs().filter((d) => !seen.has(idOf(d))).map((d) => {
      const left = d.end ? 0 : LENGTH - d.hands.length;
      return line(nameOfWhat(d.what), `${date(d.start)}. ${left ? `Your turn, ${many(left, "hand")} to go.` : d.theirs ? verdictOf(compare(d.hands, d.theirs), "Your friend") : "No answers from a friend yet."}`, () => (left ? ready(d) : result(d)));
    })];
  }
  const drop = (c) => page("Challenge a friend", front, h("div.tz-body", h("p.tz-lead", c.state !== "no" ? "These hands come from another version of Pokey, so they cannot be compared here." : c.sent ? `${c.friend.name} did not take this one.` : `You declined this one from ${c.friend.name}.`), h("div.tz-go", remover(c))));
  const remover = (c) => {
    let sure = false;
    const b = btn(".quiet", "Remove this challenge", async () => {
      if (!sure) return (sure = true), (b.textContent = "Tap again: it goes for both of you");
      b.disabled = true;
      await tell({ do: "remove", id: c.id }).then(front, (e) => (toast(e.message), (b.disabled = false)));
    });
    return b;
  };

  /** Whatever a friend sent. Throws with a sentence. */
  function opened(text) {
    const x = unpack(text);
    if (x.type === "hands") {
      const doc = docFor(x);
      return doc.end ? result(doc) : ready(doc);
    }
    const doc = docOf(x.id);
    if (!doc) throw new Error("These answers belong to ten hands that are not on this device. Open the challenge where you made it.");
    if (!doc.made && doc.end && x.picks === picksOf(doc.hands)) throw new Error("These are your own answers. Send them to your friend.");
    doc.theirs = x.picks;
    save(doc);
    doc.end ? result(doc) : (ready(doc), toast("Your friend's answers are in. You see them once you have played."));
  }

  async function deal() {
    const what = kind;
    const bar = h("i", { style: { width: "4%" } });
    const line = h("p.tz-lead", { role: "status" }, "Dealing ten hands");
    page("Challenge a friend", front, h("div.tz-body", line, h("div.load", h("div.bar", bar)), hasLate() && (what === "late" || what === "all") ? h("p.soft", "Turns and rivers are solved first, which can take a minute.") : null));
    const { signal } = work;
    try {
      const ten = await dealTen(what, { signal, on: (n) => ((bar.style.width = `${4 + (96 * n) / LENGTH}%`), (line.textContent = `Dealing hand ${Math.min(LENGTH, n + 1)} of ${LENGTH}`)) });
      if (gone || signal.aborted) return;
      const x = unpack(pack({ what, hands: ten.map((y) => y.hand) }));
      fresh.set(x.id, ten.map((y) => y.d));
      ready(docFor(x, { made: true }));
    } catch (e) {
      if (gone || signal.aborted) return;
      page("Challenge a friend", front, h("div.tz-body", h("h2", "No hands this time"), h("p", { role: "alert" }, troubleSay(e)), h("div.tz-go", btn(".main", "Try again", deal))));
    }
  }

  /* ---------- before the hands, and sending them ---------- */

  function ready(doc) {
    const begun = doc.hands.length;
    const send = h("div.cg-part");
    page("Challenge a friend", front, h("div.tz-body",
      h("p.tz-lead", begun ? `${nameOfWhat(doc.what)}: ${many(LENGTH - begun, "hand")} to go.` : doc.made ? `Your ten hands are ready: ${nameOfWhat(doc.what).toLowerCase()}.` : `Ten hands from your friend: ${nameOfWhat(doc.what).toLowerCase()}.`),
      h("ul.tz-facts", h("li", h("b", "No hints."), " You see what was right after the tenth hand."), h("li", h("b", "One go."), " What you answer stands."), h("li", h("b", "Not in your averages."), " It counts for this challenge only."),
        doc.theirs && h("li", h("b", "Your friend has played them."), " You see their answers when you are done.")),
      h("div.tz-go", btn(".main", begun ? "Go on" : "Play the ten hands", () => run(doc))),
      doc.made && send));
    if (doc.made) sendBox(doc, send);
  }
  /** Where the hands go: by name to somebody with an account here, or as a code to copy. */
  async function sendBox(doc, at) {
    const paint = () => {
      const sent = rowsOf(doc);
      const has = new Set(sent.map((c) => c.friend.id));
      const people = got?.on ? got.people : [];
      const left = people.filter((p) => !has.has(p.id));
      fill(at,
        got?.on && h("section", h("h2", "Send them to"),
          sent.length > 0 && h("p", `Sent to ${sent.map((c) => c.friend.name).join(", ")}.`),
          left.length > 0 ? h("div.wrap", left.map((p) => doing("", p.name, async () => {
            await tell({ do: "new", to: p.id, code: doc.code });
            await settle();
            toast(`Sent to ${p.name}`);
            paint();
          }))) : !people.length && h("p.soft", "Nobody else has an account here yet.")),
        got?.on ? h("details.tz-more", h("summary", "To somebody without an account here"), codeBox(doc)) : h("section", h("h2", "Send them to a friend"), codeBox(doc)));
    };
    paint();
    if (!online() || got) return;
    got = await ask().catch(() => null);
    if (at.isConnected) paint();
  }
  /** The text to send. After the last hand the sender's answers travel with it, so that the friend sees both results at once. */
  function codeBox(doc) {
    const answers = !!doc.end;
    const sent = answers ? pack({ what: doc.what, hands: unpack(doc.code).hands, picks: picksOf(doc.hands) }) : doc.code;
    const link = linkTo(sent);
    return [h("p", answers ? "Your answers go with the hands. Pokey shows them to your friend after their tenth hand." : "Best play them first: then your answers go along, and your friend sees both results at the end."),
      copyBox(`Ten poker hands, ${nameOfWhat(doc.what).toLowerCase()}. ${answers ? "I have played them, now you. " : "Let us both play them. "}${link ? `Open this:\n${link}` : `Open Pokey, Practice, Challenge a friend, and paste this:\n${sent}`}`, ""),
      h("p.soft", "Only the hands and answers are in it, nothing about you.")];
  }
  /* ---------- the hands ---------- */

  function run(doc) {
    halt();
    const { hands } = unpack(doc.code);
    const kept = fresh.get(idOf(doc)) || [];
    table = runHands({ el, title: "Challenge a friend", doc, save, words, open: (q, how) => (kept[q] ? Promise.resolve(kept[q]) : openHand(hands[q], how)), isHard: (d) => isHardHand(d, doc.what), onStop: () => ready(doc), onEnd: () => finish(doc) });
  }

  /* ---------- both results ---------- */

  async function finish(doc) {
    halt();
    fresh.delete(idOf(doc));
    doc.end ||= Date.now();
    save(doc);
    result(doc, rowsOf(doc)[0]);
    if (!online()) return;
    const { signal } = work;
    got = (await ask(true).catch(() => null)) || got;
    await settle();
    if (!gone && !signal.aborted && rowsOf(doc).length) result(doc, rowsOf(doc)[0]);
  }
  const verdictOf = (c, name) => (c.left < LEAST ? "Too few hands to compare." : c.winner === "me" ? "You won." : c.winner === "them" ? `${name} won.` : "Level.");

  /** c: the challenge as the server has it, if these hands went to somebody there. */
  function result(doc, c) {
    const name = c?.friend.name || "Your friend";
    const theirs = c ? c.theirs : doc.theirs || null;
    const x = compare(doc.hands, theirs);
    const again = () => result(doc, c);
    const out = LENGTH - x.left;
    const wrong = doc.hands.filter((a) => a.ks && a.ks[a.did].cost > 0);
    const others = c ? rowsOf(doc).filter((y) => y.id !== c.id) : [];
    const score = (t, s, small) => s.n > 0 && h("tr", h("th", { scope: "row" }, t, h("small", small)), h("td.num", h("b", String(s.mine)), ` of ${s.n}`), theirs && h("td.num", h("b", String(s.theirs)), ` of ${s.n}`));
    const send = h("div.cg-part");
    page("Challenge a friend", front, h("div.tz-body.tz-result",
      h("section.tz-head",
        h("h2", !x.left ? "Nothing to compare" : theirs ? verdictOf(x, name) : `You got ${x.plain.mine + x.hard.mine} of ${x.left} right.`),
        !theirs && h("p", c?.state === "asked" ? `${name} has not accepted yet.` : c ? `${name} is not done yet. Come back later to see both.` : doc.made ? "Send the hands to your friend. When their answers come back, paste them on the page before this one." : "Send your answers back. You see your friend's when they send you theirs."),
        x.left > 0 && h("table.cg-score", h("thead", h("tr", h("td"), h("th", { scope: "col" }, "You"), theirs && h("th", { scope: "col" }, name))), h("tbody",
          score("Plain hands", x.plain, "They are what they look like."), score("Hard hands", x.hard, "Common habits get them wrong."))),
        theirs && x.winner && h("p.soft", x.by === "hard" && x.plain.n ? "Level on the plain hands, so the hard ones decide." : x.by === "plain" && x.hard.n ? "The plain hands decide. The hard ones count only when those are level." : x.winner === "level" ? "The same number right on both sides." : null),
        out > 0 && h("p", { role: "note" }, h("b", `${many(out, "hand")} left out. `), "Pokey was updated between the two of you and asks or grades ", out === 1 ? "it" : "them", " differently now, or it could not be opened. It counts for neither of you.", x.left < LEAST ? ` With fewer than ${LEAST} hands we name no winner.` : "")),
      x.key && h("section", h("h2", "The hand that decided it"), h("p", x.key.q !== undefined && because(x.key, x.winner, name)), h("ul.tz-hands", row(doc, x.key, theirs, name, again))),
      !c && theirs === null && !doc.made && h("section", h("h2", "Send your answers back"), resultBox(doc, x)),
      !c && theirs && !doc.made && h("section", h("h2", "Send your answers back"), h("p", "Then your friend sees both results too."), resultBox(doc, x)),
      x.left > 0 && h("section", h("h2", "Hand by hand"), h("p.soft", "Tap one to see why."), h("ul.tz-hands", x.rows.map((r) => row(doc, r, theirs, name, again)))),
      wrong.length > 0 && saver(wrong, keep),
      others.length > 0 && h("section", h("h2", "The same hands with others"), h("div.wrap", others.map((y) => btn("", y.friend.name, () => result(doc, y))))),
      doc.made && send,
      h("div.tz-go", btn(".main", "New challenge", front), c && remover(c))));
    if (doc.made) sendBox(doc, send);
  }
  const resultBox = (doc, x) => copyBox(`Our ten poker hands: I got ${x.plain.mine + x.hard.mine} of ${x.left} right. Paste this in Pokey, under Challenge a friend, to compare:\n${packResult({ id: idOf(doc), picks: picksOf(doc.hands) })}`);
  const because = (r, winner, name) => `${winner === "me" ? "You" : name} got it right, and it was the costliest one ${winner === "me" ? `${name === "Your friend" ? "your friend" : name}` : "you"} missed.`;
  const row = (doc, r, theirs, name, again) => handRow({ a: doc.hands.find((y) => y.q === r.q), r, theirs: !!theirs, name, open: (a) => {
    const at = scrollY;
    halt();
    review(el, a, () => (again(), scrollTo(0, at)), "Back to the challenge");
  } });

  styles().then(() => {
    if (gone) return;
    front();
    if (!code) return;
    try {
      opened(code);
    } catch (e) {
      toast(e.message);
    }
  });
  return {
    place: () => ({ mode: "challenge" }),
    stop() {
      gone = true;
      halt();
    },
  };
}
