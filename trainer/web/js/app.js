// The shell: navigation, screens and start-up. Each screen is a module with show(el, ctx).
import { tsolverPre } from "./trust.js";
import { h, fill, toast } from "./util.js";
import * as store from "./store.js";
import { engine } from "./engine.js";
import { applyTheme } from "./settings.js";
import { back, entered } from "./place.js";
import { NEWER } from "./menu.js";
import { waitShape } from "./waiting.js";
import { step } from "./pages.js";

// One set: 24 px, 1.7 px round strokes, closed shapes so the current page can be filled in.
const ICONS = {
  home: "M4 10.5L12 4l8 6.5V19a1 1 0 01-1 1h-4.5v-5.5h-5V20H5a1 1 0 01-1-1z",
  practice: "M13.5 8.2l4.7 1.2a1.5 1.5 0 011.1 1.8l-2 8a1.5 1.5 0 01-1.8 1.1l-6.2-1.5M5 3.8h7a1.5 1.5 0 011.5 1.5v11a1.5 1.5 0 01-1.5 1.5H5a1.5 1.5 0 01-1.5-1.5v-11A1.5 1.5 0 015 3.8z",
  study: "M5.5 4h13A1.5 1.5 0 0120 5.5v13a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 18.5v-13A1.5 1.5 0 015.5 4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16",
  learn: "M3.5 5.5c3-1.3 5.8-1.2 8.5.6 2.7-1.8 5.5-1.9 8.5-.6v13c-3-1.3-5.8-1.2-8.5.6-2.7-1.8-5.5-1.9-8.5-.6zM12 6.1v13",
  progress: "M4 20h16M5 15.5l4.5-5 3.5 3L20 6M20 10V6h-4",
  more: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.8v4.4M8 14.8v4.4",
  review: "M4.5 12a7.5 7.5 0 102.3-5.4L4.5 8.8M4.5 4.5v4.3h4.3M12 8v4.3l2.8 1.7",
  leak: "M12 3.5c3 3.9 5.7 6.9 5.7 10.4a5.7 5.7 0 01-11.4 0C6.3 10.4 9 7.4 12 3.5zM9.3 14.3a2.7 2.7 0 002.3 2.5",
  tutor: "M5.5 4.5h13A1.5 1.5 0 0120 6v9a1.5 1.5 0 01-1.5 1.5H12L7.5 20v-3.5h-2A1.5 1.5 0 014 15V6a1.5 1.5 0 011.5-1.5zM8 9h8M8 12.3h5",
  goal: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 8.6a3.4 3.4 0 100 6.8 3.4 3.4 0 000-6.8z",
  next: "M9.5 5.5l6.5 6.5-6.5 6.5",
  friends: "M9 5a3.3 3.3 0 100 6.6A3.3 3.3 0 009 5zM3 19c.4-3.2 2.7-4.9 6-4.9s5.6 1.7 6 4.9M15.5 5.3a3.2 3.2 0 010 6M17.6 14.6c2 .6 3.1 2.1 3.4 4.4",
  play: "M8 5.2v13.6l10.5-6.8z", again: "M4.5 12a7.5 7.5 0 102.3-5.4L4.5 8.8M4.5 4.5v4.3h4.3",
  paste: "M8.5 5h-2A1.5 1.5 0 005 6.5v12A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5v-12A1.5 1.5 0 0017.5 5h-2M9 3.5h6v3H9zM8.5 11h7M8.5 15h5",
  tutor: "M5.5 4.5h13A1.5 1.5 0 0120 6v9a1.5 1.5 0 01-1.5 1.5H12L7.5 20v-3.5h-2A1.5 1.5 0 014 15V6a1.5 1.5 0 011.5-1.5zM8.5 9h7M8.5 12.3h4.5", send: "M12 20V5M6 11l6-6 6 6",
  bolt: "M13 3L5.5 13.5H11L10 21l8-11h-5.5z", check: "M5 12.5l4.5 4.5L19 7.5", cross: "M6.5 6.5l11 11M17.5 6.5l-11 11", near: "M12 5v9M12 18.5v.2",
};
export const icon = (k) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "ico");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", ICONS[k] || k);
  s.append(p);
  return s;
};

// name: [tab text, module, the tab it belongs to if it has none of its own, {fold}]. A phone has room for six tabs:
// `fold: "more"` keeps a tab on the computer and leaves it out on a phone, where the screen named lights up instead.
const SCREENS = {
  home: ["Home", () => import("./home.js")],
  practice: ["Practice", () => import("./practice.js")],
  study: ["Study", () => import("./study.js")],
  learn: ["Learn", () => import("./learn.js")],
  tutor: ["Tutor", () => import("./tutor-screen.js")],
  progress: ["Progress", () => import("./progress.js"), undefined, { fold: "more" }],
  quickfire: ["Quickfire", () => import("./quickfire.js"), "practice"], // reached from the screen named last
  play: ["Play", () => import("./play.js"), "practice"],
  playbook: ["My playbook", () => import("./playbook-view.js"), "study"],
  opening: ["Opening hands", () => import("./opening-page.js"), "study"],
  range: ["Play the whole range", () => import("./range-practice.js"), "practice"],
  friends: ["Friends", () => import("./friends.js"), undefined, { fold: "more", owner: true }], // only for whoever runs the server (server/src/people.js)
  more: ["More", () => import("./more.js")],
};

let leave;
let closed = false; // the locked door is up (gate.js)
let opened = 0;
let args;
/** Open a screen, handing it options: go("practice", {drill: "btn-rfi"}). */
export function go(name, opt) {
  args = opt;
  if (location.hash === "#" + name) {
    if (name === "practice" && opt) step(name);
    route();
  }
  else location.hash = name;
}

const shown = new Set();
/** Would this be the first script of a newer version on this page? The host has only the newest one, and scripts of two versions must not run together. Asked beside loading it, and never waited for long. */
const overtaken = (key) => opened > 0 && !shown.has(key) && Promise.race([window.pokeyNewer?.(), new Promise((r) => setTimeout(r, 1500, false))]);
/** The module of a screen, or of a part of one that is loaded when it is opened. `key` names it. Fails with `newer: true` on a page that a new version has overtaken. */
export async function part(key, load) {
  const [m, newer] = await Promise.all([load().catch(async (e) => {
    // Two versions behind, the host has let go of this page's scripts: that is a new version, not a bad connection.
    if (await window.pokeyNewer?.()) throw Object.assign(new Error(NEWER), { newer: true });
    throw e;
  }), overtaken(key)]);
  if (newer) throw Object.assign(new Error(NEWER), { newer });
  shown.add(key);
  return m;
}
/** Says in `el` why a screen did not open, with a button that helps. A page of mixed versions loads itself again first, once. `again`: what to do where loading the page is not needed. */
export async function unopened(el, e, title, again) {
  const say = String(e.message || e);
  // A module that lacks what another one asks for: an old one is still in the browser's store (js/start.js fetches them afresh).
  const mixed = e instanceof SyntaxError || /does not provide an export|Importing binding|import .* not found/i.test(say);
  if (mixed && (await window.pokeyRenew?.())) return;
  const offline = !mixed && !e.newer && !e.unsolved && /import|fetch|load/i.test(say);
  const p = h("p", { role: "alert" }, mixed ? "Its files do not fit together, which happens while a new version arrives. Your history is safe." : offline ? "Part of it did not arrive. Check your connection. Your history is safe." : say);
  const fresh = () => (e.newer && window.pokeyLoad ? window.pokeyLoad((x) => (p.textContent = x)) : window.pokeyRetry ? window.pokeyRetry(mixed, (x) => (p.textContent = x)) : location.reload());
  fill(el, h("div.load", h("h2", title), p, h("button.btn.main", { type: "button", onclick: again && !mixed && !offline && !e.newer ? again : fresh }, e.newer ? "Load the page again" : "Try again")));
}

/** While TSolver's chart is the standard before the flop (trust.js), which old answers count depends on it: a page waits for it, but not for long. */
const chart = () => tsolverPre() && Promise.race([Promise.all([import("./tsolver.js").then((m) => m.loadTsolver()), import("./close-opens.js").then((m) => m.closeOpens())]).catch(() => {}), new Promise((done) => setTimeout(done, 2500))]);
async function route() {
  if (closed) return;
  // A friend's link with ten hands in it (challenge.js). Behind the #, so that no server ever sees it; taken out of the address at once.
  const sent = /^#challenge=([\w.-]{1,1400})$/.exec(location.hash);
  if (sent) {
    history.replaceState(null, "", "#practice");
    args = { mode: "challenge", code: sent[1] };
  }
  const id = location.hash.slice(1);
  const name = SCREENS[id] ? id : "home";
  const opt = args;
  const from = Date.now();
  args = undefined;
  try {
    leave?.();
  } catch (e) {
    console.error(e);
  }
  leave = null;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close()); // the back button leaves a dialog too, with its screen
  const tab = SCREENS[name][2] || name;
  document.querySelectorAll("#rail nav a").forEach((a) => {
    a.hash === "#" + tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    a.classList.toggle("for-folded", a.hash === "#" + SCREENS[tab][3]?.fold);
  });
  const main = document.getElementById("main");
  const el = h("div", { class: "screen " + name });
  fill(main, el);
  main.scrollTop = 0;
  scrollTo(0, 0);
  // A slow connection should not look like an empty page: the screen's name and its shape are there at once.
  window.pokeyFetch?.(name);
  let wait;
  const shape = () => !el.firstChild && fill(el, wait = name !== "home" ? waitShape(SCREENS[name][0], `Opening ${SCREENS[name][0]}`) : store.get("meta", "settings")?.game || store.all("sessions").length ? waitShape("Today", "Opening your day") : waitShape("Pokey", "Opening your trainer")); // a first visit has no day yet
  const slow = opened ? setTimeout(shape, 200) : shape();
  try {
    const [m] = await Promise.all([part(name, SCREENS[name][1]), chart()]);
    clearTimeout(slow);
    if (!el.isConnected) return;
    const done = await m.show(el, opt || {});
    wait?.remove(); // a screen may add to its place instead of filling it, as the tutor does
    // Left again while it was opening: nothing may keep running behind the next screen.
    if (el.isConnected) leave = done;
    else return done?.();
    entered(name, m, from, opt);
    later();
    document.title = name === "home" ? "Pokey" : `${SCREENS[name][0]}, Pokey`;
    // Opened from a button that is gone now: carry on from the top of the new screen.
    if (opened++ && lost()) stand(el.querySelector("h1,h2") || el);
  } catch (e) {
    clearTimeout(slow);
    console.error(e);
    if (!el.isConnected) return;
    await unopened(el, e, "This screen could not open");
  }
}

/**
 * While nobody waits: the modules of the other screens, so that they open at once, and then a look whether any script on the page was an
 * old one. If so the page has to be loaded again: at once if nothing has been touched, otherwise when the player says so.
 */
let looked = false;
let touched = false;
for (const k of ["pointerdown", "keydown"]) addEventListener(k, () => (touched = true), { capture: true, once: true });
function later() {
  if (looked) return;
  looked = true;
  import("./word-notes.js").then((m) => m.watch(document.getElementById("main")), () => {});
  const quiet = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 600));
  const after = async () => {
    const old = await window.pokeyFresh?.().catch(() => false);
    // Only once in a while: a host whose list and page do not fit together would have it load itself for ever.
    if (old && !touched) return window.pokeyMended?.() === false ? location.reload() : undefined;
    if (old) return toast("There is a new version. It opens the next time you load the page.");
    if (!navigator.connection?.saveData) ["practice", "study", "learn"].forEach((s) => window.pokeyFetch?.(s));
  };
  // Practice is where most go next, and on a slow line the engine takes longer than anybody stays on Home: so it does not wait for that.
  if (!navigator.connection?.saveData) window.pokeyFetch?.("practice");
  engine().ready.catch(() => {}).then(() => quiet(after));
}

/* Keyboard and screen reader */

/** Put the focus on something that is not a control, without a ring around it. */
function stand(x) {
  if (!x) return;
  if (!x.hasAttribute("tabindex")) x.tabIndex = -1;
  x.style.outline = "none";
  x.focus({ preventScroll: true });
}
const lost = () => !document.activeElement || document.activeElement === document.body;
const called = (b) => (b.getAttribute("aria-label") || b.textContent).trim();
/**
 * A button pressed from the keyboard often goes away with whatever it changed, and the focus with it, so the next Tab
 * would start at the top of the page. The focus goes to the same button drawn again, else to the next step, else to
 * the place where the button was. It never lands on a poker action: a second press of the key would choose it.
 */
function follow(e) {
  const b = e.detail > 0 ? null : e.target.closest?.("button,a");
  if (!b || b !== document.activeElement) return;
  const up = [];
  for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) up.push(p);
  const name = called(b);
  const end = Date.now() + 8000; // the next hand can take a while to arrive, with the button there until then
  const look = (n) => {
    if (b.isConnected) return void (document.activeElement === b && Date.now() < end && setTimeout(look, 80, n));
    if (!lost()) return;
    const at = up.find((x) => x.isConnected);
    const all = at ? [...at.querySelectorAll("button:not([disabled]):not(.act)")].filter((x) => x.offsetParent) : [];
    const to = all.find((x) => called(x) === name) || all.find((x) => x.matches(".btn.main"));
    if (to) to.focus({ preventScroll: true });
    else if (n) setTimeout(look, 60, n - 1);
    else stand(at);
  };
  setTimeout(look, 0, 6);
}

/** The tab of the screen already open leads back to its front page; the address alone would not change. */
function again(e, name) {
  if (location.hash !== "#" + name || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  try {
    history.replaceState(null, "", "#" + name);
  } catch { /* a sandboxed page may not touch history */ }
  go(name);
}

function shell() {
  const foot = h("div.foot");
  const draw = () => {
    fill(foot, h("span", store.statusText()));
  };
  draw();
  store.watch(draw);
  // A phone has no room for that line, and hands that are not being saved must not come as a surprise.
  let told = "";
  store.watch(() => {
    const p = store.status.problem;
    if (p && p !== told) toast(p);
    told = p;
  });
  fill(document.getElementById("app"),
    h("aside", { id: "rail" },
      h("a.brand", { href: "#home" }, h("span.logo", { "aria-hidden": "true" }, h("i"), h("i")), "Pokey"),
      h("nav", { "aria-label": "Main" }, Object.entries(SCREENS).filter(([, x]) => !x[2]).map(([k, [t, , , o]]) => h("a", { href: "#" + k, class: o?.fold ? "folds" : "", hidden: !!o?.owner, onclick: (e) => again(e, k) }, icon(k), h("span", t)))),
      foot),
    h("main", { id: "main" }));
  const owners = () => document.querySelectorAll("#rail nav a").forEach((a) => SCREENS[a.hash.slice(1)][3]?.owner && (a.hidden = !store.server.info?.user?.owner));
  store.watch(owners);
  owners();
}

/**
 * On a server that asks for an account there is nothing but the door until somebody is in, and again when that ends. A device that knows whose it is
 * opens at once, with or without a connection; any other waits for the server's answer first.
 */
async function door() {
  if (closed || !store.gate()) return;
  closed = true;
  try {
    leave?.();
  } catch (e) {
    console.error(e);
  }
  leave = null;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  const app = document.getElementById("app");
  const m = await import("./gate.js").catch((e) => console.warn("sign-in screen:", e.message));
  // The connection broke just then, or this page is on its way out. A module that failed is not asked for again, so only a fresh page helps.
  if (m) await m.gate(app);
  else fill(app, h("div.load", { role: "alert" }, h("h2", "The sign-in screen could not open"), h("p", "Check your connection, then try again."), h("button.btn.main", { type: "button", onclick: () => location.reload() }, "Try again")));
  window.pokeyUp?.();
}

const atOnce = store.known();
if (atOnce) {
  shell();
  window.pokeyUp?.();
}
async function start() {
  const opening = store.open();
  opening.then(() => import("./guessed-answers.js")).then((m) => m.riversKept(store)).catch((e) => console.warn("rivers", e)); // a file is asked for only where old answers need it
  store.watch(applyTheme);
  applyTheme();
  const solver = () => engine().ready.catch(() => {});
  if (atOnce) solver();
  store.watch(door);
  addEventListener("click", follow, true);
  addEventListener("hashchange", route);
  if (!atOnce) {
    await opening;
    if (store.gate()) return door(); // the solver's files are behind it too, and the page loads afresh once somebody is in
    solver();
    shell();
    window.pokeyUp?.();
  }
  const before = back();
  args = SCREENS[before?.name] && before.opt;
  // Back from Google while signed in: it was to confirm who this is, or it did not work.
  const how = new URLSearchParams(location.search).get("signin");
  if (how !== null) import("./account.js").then(async (m) => {
    m.cameBack();
    if (how === "join" || how === "link") { // the iPhone app: there is no door that would ask
      const p = await store.server.call("google/pending").catch(() => null);
      if (!p?.kind) return toast(m.BACK.expired);
      m.pend(p);
      return go("more", { page: "account", sub: "google" });
    }
    if (how !== "proved") return m.BACK[how] && toast(m.BACK[how]);
    m.proved();
    go("more", { page: "account", sub: "delete" });
  });
  route();
}
start();
export { SCREENS };
