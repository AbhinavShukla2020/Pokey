// Ten hands in a row without a word about the answers, and what a result is made of: for "Challenge a friend" (challenge-view.js) and the daily challenge (daily-view.js).
//   runHands({el, title, doc, save, words, open, isHard, onStop, onEnd}) -> {stop}   plays what is left of `doc` (its hands as in challenge-view.js), stores after every answer
//       open(q, {signal}) -> the decision, null where it is left out; fails where it could not be loaded
//   handRow({a, r, theirs, name, open})   one hand of the result. a: the stored answer, r: its row of compare(), theirs: are the other's answers there?
//   saver(attempts, keep)                 the button that brings missed ones back in Review
//   copyBox(text, cls, label)             a text with a button to copy it
import { h, fill, toast, troubleSay } from "./util.js";
import { icon } from "./app.js";
import { CLASS, className, combo, prettyAll } from "./cards.js";
import { STREETS, actColor, attempt, byKind } from "./model.js";
import { unit } from "./setup.js";
import { cardRow, pokerTable } from "./table.js";
import { LENGTH, worthOf } from "./challenge.js";
import { figures, kindName } from "./skill-view.js";

let css;
export const styles = () => (css ??= Promise.all(["skill", "challenge"].map((f) => new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL(`../css/${f}.css`, import.meta.url).href, onload: done, onerror: done }))))));
export const btn = (cls, text, onclick, extra = {}) => h("button.btn" + cls, { type: "button", onclick, ...extra }, text);
export const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const DID = { Fold: "folded", Check: "checked", Call: "called", Bet: "bet", Raise: "raised", "All-in": "went all-in" };
const list2 = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l.at(-1)}`);

export function copyBox(text, cls = "", label = "Text to send to your friend") {
  const box = h("textarea.cg-code", { rows: "4", readonly: true, "aria-label": label, onfocus: (e) => e.target.select() });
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

export function runHands({ el, title, doc, save, words, open, isHard, onStop, onEnd }) {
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
    fill(bar, btn(".small.quiet.pr-end", "Stop", () => (stop(), onStop())), h("b.pr-name", { role: "heading", "aria-level": "1" }, title), h("span.pr-stats.num", h("span", `${q + 1} of ${LENGTH}`)));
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
    fill(stage, h("div.pr-spot", h("b", d.title), h("span.soft", words.story(d))), pokerTable(d, { deal: true, num: unit().num }));
    fill(side, h("div.pr-wait", h("dl.bignums.pr-figs", figures(d).map(([t, v]) => h("div", h("dt", t), h("dd", v)))), h("section.pr-how", h("h3", "How you got here"), words.way(d)),
      h("p.pr-wide.pr-keys.soft", "Keys: ", h("kbd", "1"), " to ", h("kbd", String(kinds.length)), " for an action, or ", h("kbd", "f"), " ", h("kbd", "c"), " ", h("kbd", "r"))));
    const at = performance.now();
    const pick = (x, ev) => {
      // The next hand's buttons stand where these were: the second half of a double tap must not answer it.
      if (now?.d !== d || (ev?.detail > 0 && performance.now() - at < 300)) return;
      now = null;
      const ks = worthOf(d).map((k, i) => ({ kind: k.kind, name: kindName(d, kinds[i]), cost: k.cost }));
      doc.hands = [...doc.hands, attempt(d, x.i, { sm: 1, q, ks, did: kinds.indexOf(x), hard: isHard(d), ms: Math.round(performance.now() - at) })];
      save(doc);
      next();
    };
    fill(dock, h("div.acts", kinds.map((x, i) => h("button.act", { type: "button", style: { "--c": x.kind === "raise" ? "var(--bet2)" : actColor(d.acts[x.i], d.acts) }, onclick: (ev) => pick(x, ev) }, kindName(d, x), h("small", x.kind === "call" ? unit().chips(d.toCall) : "", h("kbd", String(i + 1)))))));
    now = { kinds, pick, d };
    scrollTo(0, 0);
  }
  const onKey = (ev) => {
    if (!now || ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input,select,textarea,[role=dialog],dialog")) return;
    const k = ev.key.toLowerCase();
    const x = /^[1-9]$/.test(k) ? now.kinds[+k - 1] : now.kinds.find((y) => ({ f: ["fold"], c: ["call", "check"], x: ["check"], r: ["raise"], b: ["raise"] })[k]?.includes(y.kind));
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

export function handRow({ a, r, theirs, name, open }) {
  if (!a?.ks) return h("li.cg-hand", h("span.soft", `Hand ${r.q + 1}: left out.`));
  const say = (k) => a.ks.find((y) => y.kind === k)?.name;
  const mark = (p) => h("span.ck-mark", { class: p.ok ? "ok" : "bad" }, icon(p.ok ? "check" : "cross"));
  const who = (t, p) => h("span.cg-did", mark(p), h("span", t, " ", h("b", DID[say(p.kind)]), h("span.sr", p.ok ? ", right" : ", wrong")));
  return h("li.cg-hand", h("button", { type: "button", onclick: () => open(a) },
    h("span.cg-cards", cardRow(a.c, { small: true }), a.b?.length > 0 && cardRow(a.b, { small: true })),
    h("span.cg-say", h("small", `${STREETS[a.s]}, ${a.s ? prettyAll(a.c) : className(CLASS[combo(...a.c)])}, ${a.s ? a.p : a.n}${r.hard ? ". Hard hand" : ""}`), who("You", r.mine), theirs && (r.theirs ? who(name, r.theirs) : h("span.soft", "Not compared: this hand was different for them.")),
      h("small", `Right: ${list2(r.right.map((k) => say(k).toLowerCase()))}.`)),
    icon("next")));
}
export function saver(l, keep) {
  const b = btn(".small", l.length > 1 ? `Bring the ${l.length} you missed back in Review mistakes` : "Bring the one you missed back in Review mistakes", () => {
    l.forEach(({ q, ks, did, hard, ...a }) => keep(a));
    b.disabled = true;
    b.textContent = "They come back from tomorrow";
  });
  return h("div.tz-save", b);
}
