// Friends: for whoever runs the server. Who plays here, their hands, leaks and tutor chats, and what the tutor costs.
// The server decides who may ask (server/src/people.js). Everything in here was written by somebody else's browser, so it is
// taken apart into numbers, cards and plain text first, and only ever put on the page as text.
import { h, fill, ago, bb, pct, toast } from "./util.js";
import * as store from "./store.js";
import { icon } from "./app.js";
import { pages } from "./pages.js";
import { cardRow } from "./table.js";
import { GRADES, actLabel, readAct, toneOf } from "./model.js";
import { noLonger } from "./guessed-answers.js";
import { gradeStored, wrongSize } from "./size-mark.js";
import { shutTurn } from "./multiway-lib.js";
import { analyse } from "./leaks.js";
import {} from "./drills.js"; // the names of drills, for the leaks
import { waitShape, notHere } from "./waiting.js";
import { styled } from "./account.js";

const call = (path, body) => store.server.call("owner/" + path, body, store.status.user?.id);
const usd = (x) => (x > 0 && x < 0.01 ? "under $0.01" : `$${x.toFixed(2)}`);
const n = (x) => x.toLocaleString("en-GB");
const text = (v, most = 300) => (typeof v === "string" ? v.slice(0, most) : "");
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const right = (p) => (p.graded ? pct(p.good / p.graded) : "–");
const nameOf = (p) => p.name || p.email;
const face = (p) => h("span.acc-mark", { "aria-hidden": "true" }, [...nameOf(p)][0]?.toUpperCase());
const seen = (p) => (p.seen ? `active ${ago(p.seen)}` : "not active yet");
const fig = (value, words) => h("span.fr-fig", h("b", value), h("small", words));

/** One stored answer, with everything of the wrong kind left out. */
function read(a) {
  const cards = (v, most) => (Array.isArray(v) ? v.filter((c) => Number.isInteger(c) && c >= 0 && c < 52).slice(0, most) : []);
  const acts = Array.isArray(a.acts) ? a.acts.slice(0, 12).filter((x) => typeof x === "string" && /^[fxcbr][\d.]*!?$/.test(x)).map(readAct) : [];
  const f = Array.isArray(a.f) && !shutTurn(a) ? a.f.slice(0, 12).map((x) => num(x) ?? 0) : [];
  // As in their own Progress: a right bet whose size is open is right, and a wrong size is called that.
  const own = Array.isArray(a.acts) && Array.isArray(a.f) ? gradeStored(a) : null;
  return { t: num(a.t), c: cards(a.c, 2), b: cards(a.b, 5), p: text(a.p, 12), n: text(a.n) || text(a.d), g: !Object.hasOwn(GRADES, a.g) ? null : noLonger(a) ? "unsure" : own ? own.grade : a.g, off: !noLonger(a) && wrongSize(own), l: noLonger(a) ? null : num(own ? own.loss : a.l), acts, a: Number.isInteger(a.a) ? a.a : -1, f };
}
/** What was chosen, how it was graded, and what the solver does. */
function handRow(raw) {
  const a = read(raw);
  const say = (i) => (a.acts[i] ? actLabel(a.acts[i]) : "?");
  const best = a.acts.map((_, i) => i).filter((i) => a.f[i] >= 1).sort((x, y) => a.f[y] - a.f[x]).slice(0, 3);
  return h("li.fr-hand", cardRow(a.c, { small: true }),
    h("div.fr-say", h("b", [a.n, !a.n.includes(a.p) && a.p].filter(Boolean).join(", ") || "A hand"), a.b.length > 0 && h("span.fr-board", cardRow(a.b, { small: true })),
      h("span", `Chose ${say(a.a).toLowerCase()}. `, h("span.soft", best.length ? `Solver: ${best.map((i) => `${say(i).toLowerCase()} (${Math.round(a.f[i])}%)`).join(", ")}.` : "No solver answer was stored.")),
      a.t > 0 && h("small", ago(a.t))),
    h("div.hand-end", a.g && h("b", { class: a.off ? "warn" : toneOf(a.g) }, a.off ? "Wrong size" : GRADES[a.g].label), a.l > 0 && h("small", `${bb(a.l)} bb lost`)));
}

/** A list that grows by a page at a time. `load(skip)` resolves to {rows, more}. */
function longList(load, empty) {
  const list = h("ul.fr-list");
  const el = h("div.fr-part", h("p.soft", { role: "status" }, "Loading."));
  let count = 0;
  const more = h("button.btn", { type: "button", onclick: () => next() }, "Show more");
  async function next() {
    more.disabled = true;
    try {
      const r = await load(count);
      count += r.rows.length;
      list.append(...r.rows);
      fill(el, count ? list : h("p.soft", empty), r.more && more);
    } catch (e) {
      count ? toast(e.message) : fill(el, h("p", { role: "alert" }, e.message), h("button.btn", { type: "button", onclick: next }, "Try again"));
    }
    more.disabled = false;
  }
  next();
  return el;
}

const PARTS = {
  hands(p) {
    const at = h("div");
    const show = (only) => fill(at, longList(async (skip) => {
      const r = await call(`hands?id=${p.id}&skip=${skip}${only ? "&only=wrong" : ""}`);
      return { rows: r.hands.map(handRow), more: r.more };
    }, only ? "No mistakes so far." : "No practice hands yet."));
    const box = h("input", { type: "checkbox", onchange: () => show(box.checked) });
    show(false);
    return h("div.fr-part", h("label.nt-agree", box, h("span", "Only mistakes")), at);
  },
  leaks(p) {
    const el = h("div.fr-part", h("p.soft", { role: "status" }, "Looking through the hands."));
    call("runs?id=" + p.id).then((r) => {
      const a = analyse(r.runs);
      const row = (l) => h("li.fr-leak", h("b", String(l.title)), h("span", String(l.detail)));
      fill(el, a.leaks.length ? h("ul.fr-list", a.leaks.map(row)) : h("p", a.hands < 250 ? `No leak to name yet. That takes about 250 graded hands, and there are ${a.hands}.` : "No kind of mistake stands out."),
        a.signs.length > 0 && [h("h3", "Early signs, not proven"), h("ul.fr-list", a.signs.map(row))],
        h("p.soft", h("small", `Worked out from ${r.more ? "the latest " : ""}${n(a.hands)} graded hands, in the same way as in their own Progress.`)));
    }).catch(() => fill(el, h("p", { role: "alert" }, "The leaks could not be worked out from these hands.")));
    return el;
  },
  chats(p, pg) {
    return h("div.fr-part", longList(async (skip) => {
      const r = await call(`chats?id=${p.id}&skip=${skip}`);
      return { rows: r.chats.map((c) => h("li", h("button.mo-tile", { type: "button", style: { width: "100%" }, onclick: () => pg.open(`chat:${p.id}:${c.id}`) }, icon("tutor"),
        h("span", h("b", c.title || "A chat"), h("small", `${n(c.n)} message${c.n === 1 ? "" : "s"} from ${nameOf(p)}, ${ago(c.at)}`))))), more: r.more };
    }, "No chats with the tutor yet."), h("p.soft", h("small", "Chats they delete disappear here too. The tutor's short explanations under an answer are not stored unless they carry on from them.")));
  },
  studied(p) {
    const list = (all) => h("ul.fr-list", all.map((x) => h("li.fr-leak", h("b", x.name || "A spot"), h("small", [x.sub, x.at > 0 && ago(x.at)].filter(Boolean).join(", ")))));
    return h("div.fr-part",
      h("h3", "Looked at lately"), p.spots.length ? list(p.spots) : h("p.soft", "Nothing in Study yet."),
      p.saved.length > 0 && [h("h3", "Saved"), list(p.saved)],
      p.own > 0 && h("p", `${n(p.own)} hand${p.own === 1 ? "" : "s"} entered from real games.`),
      h("p.soft", h("small", "The app remembers the last 12 spots somebody opened in Study and those they saved. It does not store every spot they solve, how long they looked, or custom solves they did not save.")));
  },
};
const TABS = [["hands", "Hands"], ["leaks", "Leaks"], ["chats", "Chats"], ["studied", "Studied"]];

/** A small form for one or more amounts in dollars. `null` when a field is left empty. */
function amounts(fields, save, words) {
  const inputs = fields.map(([k, label, v, hint]) => [k, h("input", { type: "number", min: "0", max: "5000", step: "0.01", inputmode: "decimal", value: v ?? "", placeholder: hint ?? "", "aria-label": label }), label]);
  const b = h("button.btn", { type: "submit" }, "Save");
  return h("form.stackv", { onsubmit: async (e) => {
    e.preventDefault();
    b.disabled = true;
    try {
      await save(Object.fromEntries(inputs.map(([k, i]) => [k, i.value === "" ? null : +i.value])));
      toast("Saved");
    } catch (x) {
      toast(x.message);
    }
    b.disabled = false;
  } }, h("div.fr-set", inputs.map(([, i, label]) => h("label", label, h("span.fr-usd", "$", i))), b), words && h("p.soft", h("small", words)));
}

async function front(el, pg, alive) {
  const r = await call("people");
  if (!alive()) return;
  const row = (p) => h("li", h("button.fr-row", { type: "button", "aria-label": nameOf(p), onclick: () => pg.open("who:" + p.id) }, face(p),
    h("span.fr-name", h("b", nameOf(p), p.owner && " (owner)"), h("small", p.off && [h("span.bad", "access is off"), ", "], p.name && p.email + ", ", seen(p))),
    fig(n(p.hands), "hands"), fig(right(p), "right"), fig(n(p.today.questions), "to the tutor today"), fig(usd(p.today.dollars), `today, ${n(p.today.tokens)} tokens`), icon("next")));
  const list = h("ul.fr-list", r.people.map(row));
  let count = r.people.length;
  const more = h("button.btn", { type: "button", onclick: async () => {
    const x = await call("people?skip=" + count).catch((e) => void toast(e.message));
    if (!x) return;
    count += x.people.length;
    list.append(...x.people.map(row));
    more.hidden = !x.more;
  } }, "Show more");
  more.hidden = !r.more;
  const share = r.limits.total ? Math.min(1, r.today / r.limits.total) : 1;
  fill(el, h("div.head", h("div", h("h1", "Friends"), h("p.soft", "What people do here. They were told that you can see it."))),
    r.tutor.trouble && h("p.gt-word", { role: "status" }, h("b", "The tutor is not working. "), r.tutor.trouble.why, r.tutor.trouble.at > 0 && ` (${ago(r.tutor.trouble.at)})`),
    h("section.fr-part", h("h2", "What the tutor costs you"),
      h("div.fr-cost",
        h("div.panel", h("b.num", usd(r.today)), h("span", `today, of ${usd(r.limits.total)}`), h("div.fr-bar", { "aria-hidden": "true" }, h("i", { style: { width: pct(share) } }))),
        h("div.panel", h("b.num", usd(r.month)), h("span", `this month, of ${usd(r.limits.month)}`))),
      h("p.soft", h("small", "An estimate from the tokens used and Claude's list prices, by UTC day. The bill in the Claude Console is what counts.")),
      h("details", h("summary", h("b", "Limits")), amounts([["person", "Each person, a day", r.limits.person], ["total", "Everybody together, a day", r.limits.total], ["month", "Everybody together, a month", r.limits.month]], async (v) => {
        if (v.person === null || v.total === null || v.month === null) throw new Error("Enter all three amounts. 0 turns the tutor off.");
        await call("limits", v);
        front(el, pg, alive);
      }, "You have no limit of your own, but what you use counts towards everybody's. When a limit is reached only the tutor stops, until midnight UTC or the 1st of the month. The limit in the Claude Console holds even if this one fails."))),
    h("section.fr-part", h("h2", `${n(count)}${r.more ? "+" : ""} ${count === 1 ? "person" : "people"}`), list, more,
      r.waiting > 0 && h("p.soft", h("small", `${n(r.waiting)} more ${r.waiting === 1 ? "has" : "have"} an account but ${r.waiting === 1 ? "has" : "have"} not agreed yet that you can see what they do. Until then they cannot use the app, and you see nothing of them.`))));
}

async function person(el, pg, id, alive, tab = "hands") {
  const p = await call("person?id=" + encodeURIComponent(id));
  if (!alive()) return;
  const part = h("div");
  const tabs = h("div.seg", { role: "group", "aria-label": "What to look at" }, TABS.map(([k, t]) => h("button", { type: "button", "data-k": k, onclick: () => show(k) }, t)));
  const show = (k) => {
    tab = k;
    [...tabs.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === k)));
    fill(part, PARTS[k](p, pg));
  };
  const access = h("button.btn", { type: "button", class: p.off ? "main" : "", onclick: async () => {
    if (!p.off && !access.dataset.sure) {
      access.dataset.sure = "1";
      access.textContent = "Tap again to switch off";
      return;
    }
    access.disabled = true;
    try {
      await call("person", { id: p.id, off: !p.off });
      toast(p.off ? "Access is on again" : "Access is off");
      await person(el, pg, id, alive, tab);
    } catch (e) {
      toast(e.message);
      access.disabled = false;
    }
  } }, p.off ? "Switch access on" : "Switch access off");
  fill(el, h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "Friends"),
    h("div.fr-who", face(p), h("div", h("h1", nameOf(p)), h("p.soft", [p.name && p.email, p.off ? "access is off" : seen(p)].filter(Boolean).join(", ")))),
    h("dl.bignums", [[n(p.hands), "practice hands"], [right(p), "right, of those graded"], [n(p.messages), "messages to the tutor"], [usd(p.today.dollars), "tutor today, about"], [usd(p.month.dollars), "this month, about"]].map(([v, t]) => h("div", h("dt", t), h("dd", v)))),
    !p.owner && h("details", h("summary", h("b", "Tutor limit and access")), h("div.stackv.wide",
      amounts([["limit", "Tutor, a day", p.limit, "usual"]], (v) => call("person", { id: p.id, limit: v.limit }), "Leave it empty for the usual limit. 0 turns the tutor off for this person."),
      h("div.stackv", h("div", access), h("p.soft", h("small", "Switched off, they cannot use the app or the tutor here. Their data stays theirs: they can still take it along or delete it."))))),
    tabs, part);
  show(tab);
}

async function chat(el, pg, id, key, alive) {
  const c = await call(`chat?id=${encodeURIComponent(id)}&chat=${encodeURIComponent(key)}`);
  if (!alive()) return;
  fill(el, h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "Back"),
    h("div.head", h("div", h("h1", { style: { "overflow-wrap": "anywhere" } }, c.title || "A chat"), h("p.soft", ago(c.at)))),
    h("div.fr-chat", c.turns.map((t) => h("div.fr-turn", { class: t.role === "user" ? "user" : "" }, h("small", t.role === "user" ? "They wrote" : "Tutor"), t.text))));
}

export async function show(root) {
  await Promise.all([styled, import("./more.js").then((m) => m.styles())]);
  const el = h("div.fr");
  root.append(el);
  let run = 0;
  const pg = pages("friends", draw);
  async function draw(id) {
    const me = ++run;
    const alive = () => me === run && el.isConnected;
    fill(el, waitShape("Friends", "Asking the server"));
    const [kind, who, key] = String(id || "").split(":");
    try {
      await (kind === "who" ? person(el, pg, who, alive) : kind === "chat" ? chat(el, pg, who, key, alive) : front(el, pg, alive));
    } catch (e) {
      if (alive()) fill(el, notHere(e.status === 404 && !id ? "Only for the person who runs this site" : "That could not be opened", e.status === 404 ? "There is nothing here for this account." : e.message, () => draw(id)));
    }
  }
  draw(pg.now());
  return () => {
    run++;
    pg.stop();
  };
}
