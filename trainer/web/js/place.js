// Where the player was. A phone ends an app in the background whenever it needs the room, and coming back a minute later
// should not mean starting over at Home. Only for the app on a phone: a browser tab keeps its address by itself.
import * as store from "./store.js";

const KEY = "pokey-place"; // beside the history, not part of it: never copied out or sent to a server
const LASTS = 30 * 60000; // after that, today's Home is the better place to begin

export const inApp = () => !!window.pokeyApp || navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

let since = Date.now();
let screen = null; // {name, module}
/** Called for every screen that has opened, with the time it was asked for and the options. A screen may export place(): what show() needs to come back to where it is. */
export function entered(name, module, from, opt) {
  since = from;
  screen = { name, module, opt };
  write();
}
function options() {
  if (screen.name !== "study") return screen.module.place?.();
  const [last] = store.get("meta", "study")?.recent || []; // what Study lists under "Recent"
  return last?.t >= since ? last.opts : screen.opt;
}
let was = "";
function write() {
  if (!screen || !inApp()) return;
  try {
    const at = { name: screen.name, opt: options() || undefined, page: history.state?.page };
    const now = JSON.stringify(at);
    if (now === was && !document.hidden) return;
    was = now;
    localStorage.setItem(KEY, JSON.stringify({ ...at, t: Date.now() }));
  } catch { /* no storage, or a page without history: the app begins at Home then */ }
}
document.addEventListener("visibilitychange", () => document.hidden && write());
addEventListener("pagehide", write);
// The page can also end in front of the player, when the solver needs more memory than the phone gives.
addEventListener("click", () => setTimeout(write, 300), true);

/** At the start: {name, opt} to open, or null. Learn and More find their page in the history, as after a reload. */
export function back() {
  if (!inApp()) return null;
  try {
    const x = JSON.parse(localStorage.getItem(KEY));
    const asked = location.hash.slice(1);
    if (!x || !(Date.now() - x.t < LASTS) || (asked && asked !== x.name)) return null;
    history.replaceState(x.page && !x.opt ? { page: x.page } : null, "", "#" + x.name);
    return x;
  } catch {
    return null;
  }
}
