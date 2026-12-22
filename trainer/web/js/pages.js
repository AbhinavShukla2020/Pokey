// Pages inside a screen (a lesson, a tool), so that the browser's and the phone's back button work.

/** draw(id | null) shows a page or the screen's front. Returns {open(id), close(), stop()}. */
export function pages(screen, draw) {
  let depth = 0;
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
    stop: () => removeEventListener("popstate", pop),
  };
}
