// A page over the page: entering a hand, a quick note. Small, so that Home can open one without waiting for anything.
import { h } from "./util.js";
import { icon } from "./app.js";

const CLOSE = "M6 6l12 12M18 6L6 18";
/** Is one open? What lies under it need not draw itself meanwhile. */
export const covered = () => !!document.querySelector(".hb-over");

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
    document.removeEventListener("keydown", stray);
    removeEventListener("hashchange", close);
    removeEventListener("popstate", close);
    if (before?.isConnected) before.focus({ preventScroll: true });
    if (silent !== true) onClose?.();
  };
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault(), close();
    e.stopPropagation();
  });
  // A button that was redrawn after its tap has taken the focus with it: keys then go to the page, and Escape must close this all the same.
  const stray = (e) => {
    if (e.target !== document.body || document.querySelector(".hb-over:last-of-type") !== el) return;
    if (e.key === "Escape") return e.preventDefault(), close();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") el.firstChild.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, bubbles: true }));
  };
  document.addEventListener("keydown", stray);
  addEventListener("hashchange", close);
  addEventListener("popstate", close); // back to another page of the same screen (pages.js) leaves the address as it is
  document.body.append(el);
  if (app) app.inert = true;
  el.firstChild.focus({ preventScroll: true });
  return { el, close, title: (t) => (head.textContent = t) };
}
