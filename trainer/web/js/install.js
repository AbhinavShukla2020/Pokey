// Installing the app on a phone or computer: starts the service worker and explains the steps.
// On claude.ai (window.claude) the page cannot be installed this way, so nothing here runs.
import { h } from "./util.js";
import * as store from "./store.js";

const hosted = () => !!window.claude;
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canWork = () => !hosted() && "serviceWorker" in navigator && isSecureContext;

let offer = null; // the browser's own install prompt, on Android and desktop Chrome
const hints = new Set();
const redraw = () => hints.forEach((f) => f());

/** Only our own server lists the files the worker needs, so wait until it has answered. */
function register() {
  const go = async () => {
    if (store.status.server !== "yes") return;
    stop();
    try {
      await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
      // Phones keep an installed app open for days. Look for a new version when it comes back.
      let last = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || Date.now() - last < 3600e3) return;
        last = Date.now();
        navigator.serviceWorker.controller?.postMessage("update");
      });
    } catch (e) {
      console.warn("The app will not open offline:", e.message);
    }
  };
  const stop = store.watch(go);
  go();
}

if (!hosted()) {
  if (canWork()) register();
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e;
    redraw();
  });
  addEventListener("appinstalled", () => {
    offer = null;
    redraw();
  });
}

/**
 * How to put the app on a home screen. Always an element; it is hidden when there is nothing to
 * say: on claude.ai, or when the app was opened from the home screen already.
 */
export function installHint() {
  const root = h("section.panel.stackv", { "aria-label": "Install" });
  const draw = () => {
    root.hidden = hosted() || installed();
    if (root.hidden) {
      root.style.display = "none"; // .stackv sets a display of its own
      return;
    }
    const steps = (title, ...li) => h("div", h("h3", title), h("ol", { style: { margin: "6px 0 0", "padding-inline-start": "1.3em" } }, li.map((t) => h("li", t))));
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const android = /Android/.test(navigator.userAgent);
    const iphone = steps("iPhone and iPad", "Open this page in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add.");
    const droid = steps("Android", "Open this page in Chrome.", "Tap the menu button with three dots.", "Choose Add to home screen or Install app, then confirm.");
    root.replaceChildren(
      h("h2", "Put Pokey on your phone"),
      h("p.soft", canWork() ? "It opens like any other app, full screen, and works without a connection." : "It opens full screen like any other app. At this address it needs a connection; opening offline needs an https address."),
      ...(offer ? [h("div.wrap", h("button.btn.main", { type: "button", onclick: async () => {
        const o = offer;
        offer = null;
        await o.prompt();
        redraw();
      } }, "Install"))] : []),
      ...(ios ? [iphone] : android ? [droid] : [iphone, droid]),
      h("p.soft", h("small", "On an iPhone the installed app keeps its own copy of your history. Sign in there to see the same hands.")),
    );
  };
  hints.add(draw);
  draw();
  return root;
}
