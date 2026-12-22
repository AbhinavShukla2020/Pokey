// Runs before the page's own scripts. Gives the page a storage that the phone keeps, and a way to open the app's own
// settings. Nothing here knows the player's Claude key: the page only learns whether there is one.
(() => {
  const tell = (m) => webkit.messageHandlers.pokey.postMessage(m);
  const x = new XMLHttpRequest();
  x.open("GET", "/native/start", false); // the page reads its storage at once, so this has to be there first
  x.send();
  let start;
  try {
    start = JSON.parse(x.responseText);
  } catch (e) {
    // The history could not be read, and the app says so. The page must not start a new one somewhere else.
    Object.defineProperty(window, "localStorage", { get() { throw new Error("no storage"); } });
    throw e;
  }

  // Stands in for localStorage: the same calls, without its 5 MB limit, written to a file that iOS backs up.
  const own = Object.create({
    getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; },
    setItem(k, v) { this[k = String(k)] = v = String(v); tell({ set: k, value: v }); },
    removeItem(k) { if (delete this[k]) tell({ drop: String(k) }); },
    clear() { Object.keys(this).forEach((k) => this.removeItem(k)); },
    key(i) { return Object.keys(this)[i] ?? null; },
    get length() { return Object.keys(this).length; },
  });
  Object.assign(own, start.items);
  Object.defineProperty(window, "localStorage", { value: own });
  Object.defineProperty(navigator, "standalone", { value: true }); // no advice about adding it to the home screen

  let press;
  /** feel("right" | "near" | "wrong"): the phone taps back. tutor: there is a key, so questions can be asked. server: the player's own server is set. */
  window.pokeyApp = Object.freeze({ tutor: start.tutor, server: start.server, open: () => tell({ open: true }), feel: (how) => (clearTimeout(press), tell({ feel: String(how) })) });

  // A press is felt lightly, unless its answer is felt in the same moment.
  addEventListener("click", (e) => e.target.closest?.("button.act, .playpad button, #rail nav a") && (press = setTimeout(tell, 0, { tap: true })), true);
  // A slider clicks from one amount to the next.
  let at = "";
  addEventListener("input", (e) => {
    const now = e.target.matches?.('input[type="range"]') && (e.target.getAttribute("aria-valuetext") || e.target.value);
    if (now && now !== at) tell({ feel: "step" });
    at = now;
  });
  addEventListener("DOMContentLoaded", () => {
    const v = document.querySelector('meta[name="viewport"]');
    if (v) v.content += ", maximum-scale=1, user-scalable=no";
  });
})();
