// Pages inside a screen (a lesson, a tool), so that the browser's and the phone's back button work.

let ahead = ""; // the screen that go() has just made a step for
/** Before a screen that is open already opens again at something of its own (go() in app.js): a step, so that the back button leads to its front and not out of it. */
export function step(screen) {
  try {
    if (history.state?.page) return;
    history.pushState({ page: "run" }, "", "#" + screen);
    ahead = screen;
  } catch { /* a sandboxed page may not touch history */ }
}

/** draw(id | null) shows a page or the screen's front. Returns {open(id), close(), stop()}. */
export function pages(screen, draw) {
  let depth = ahead === screen ? 1 : 0;
  ahead = "";
  const now = () => {
    try {
      return history.state?.page ?? null;
    } catch {
      return null;
    }
  };
  const top = () => {
    document.getElementById("main")?.scrollTo?.(0, 0);
    scrollTo(0, 0);
  };
  const pop = () => {
    if (location.hash.slice(1) !== screen) return;
    depth = Math.max(0, depth - 1);
    draw(now());
    top();
  };
  addEventListener("popstate", pop);
  return {
    now,
    /** `swap` replaces the page shown instead of adding a step back. */
    open(id, swap = false) {
      try {
        history[swap ? "replaceState" : "pushState"]({ page: id }, "", "#" + screen);
        if (!swap) depth++;
      } catch { /* a sandboxed page may not touch history; the on-screen back button still works */ }
      draw(id);
      top();
    },
    close() {
      if (depth > 0) return history.back();
      try {
        history.replaceState(null, "", "#" + screen);
      } catch { /* as above */ }
      draw(null);
      top();
    },
    /** The front is drawn though the address still tells of a page, as after loading the page again: from here on it does not, or a step back would lead nowhere. */
    front() {
      try {
        if (now()) history.replaceState(null, "", "#" + screen);
      } catch { /* as above */ }
    },
    stop: () => removeEventListener("popstate", pop),
  };
}
