// The shell: navigation, screens and start-up. Each screen is a module with show(el, ctx).
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { engine } from "./engine.js";

const ICONS = {
  home: "M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10", practice: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z", study: "M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16",
  learn: "M3 6c3-1.6 6-1.6 9 0 3-1.6 6-1.6 9 0v13c-3-1.6-6-1.6-9 0-3-1.6-6-1.6-9 0zM12 6v13", progress: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  more: "M4 7h16M4 12h16M4 17h16",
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

const SCREENS = {
  home: ["Home", () => import("./home.js")],
  practice: ["Practice", () => import("./practice.js")],
  study: ["Study", () => import("./study.js")],
  learn: ["Learn", () => import("./learn.js")],
  progress: ["Progress", () => import("./progress.js")],
  quickfire: ["Quickfire", () => import("./quickfire.js"), "practice"], // reached from the screen named last
  play: ["Play", () => import("./play.js"), "practice"],
  more: ["More", () => import("./more.js")],
};

let leave;
let args;
/** Open a screen, handing it options: go("practice", {drill: "btn-rfi"}). */
export function go(name, opt) {
  args = opt;
  if (location.hash === "#" + name) route();
  else location.hash = name;
}

async function route() {
  const id = location.hash.slice(1);
  const name = SCREENS[id] ? id : "home";
  const opt = args;
  args = undefined;
  try {
    leave?.();
  } catch (e) {
    console.error(e);
  }
  leave = null;
  document.querySelectorAll("#rail nav a").forEach((a) => (a.hash === "#" + (SCREENS[name][2] || name) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const main = document.getElementById("main");
  const el = h("div", { class: "screen " + name });
  fill(main, el);
  main.scrollTop = 0;
  scrollTo(0, 0);
  // A slow connection should not look like an empty page.
  const slow = setTimeout(() => !el.firstChild && fill(el, h("div.load", { role: "status" }, h("p", "Opening"))), 400);
  try {
    const m = await SCREENS[name][1]();
    clearTimeout(slow);
    if (!el.isConnected) return;
    const done = await m.show(el, opt || {});
    // Left again while it was opening: nothing may keep running behind the next screen.
    if (el.isConnected) leave = done;
    else done?.();
  } catch (e) {
    clearTimeout(slow);
    console.error(e);
    if (!el.isConnected) return;
    const offline = /import|fetch|load/i.test(String(e.message));
    fill(el, h("div.load", h("h2", "This screen could not open"), h("p", offline ? "Check your connection and reload. Your history is safe." : String(e.message || e)), h("button.btn", { onclick: () => location.reload() }, "Reload")));
  }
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
  fill(document.getElementById("app"),
    h("aside", { id: "rail" },
      h("a.brand", { href: "#home" }, h("span.card.small.s-s", h("b", "P"), h("i", "\u2660")), "Pokey"),
      h("nav", { "aria-label": "Main" }, Object.entries(SCREENS).filter(([, x]) => !x[2]).map(([k, [t]]) => h("a", { href: "#" + k, onclick: (e) => again(e, k) }, icon(k), h("span", t)))),
      foot),
    h("main", { id: "main" }));
}

shell();
store.open();
engine().ready.catch(() => {});
export { SCREENS };
addEventListener("hashchange", route);
route();
