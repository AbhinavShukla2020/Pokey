// node -r ./test/run/timing.cjs SUITE   Prints where a browser suite spends its time: fixed waits, page loads, waiting for a
// state, everything else. A line "TIME {...}" on stderr at the end; the suite itself is not changed.
const pw = require("playwright");
const sum = {}, n = {}, t0 = Date.now();
let busy = 0;
const wrap = (o, k, as) => {
  const f = o[k];
  if (typeof f !== "function" || f.timed) return;
  o[k] = function (...a) {
    const outer = !busy; // calls inside calls count once
    const t = Date.now();
    busy++;
    const done = () => { busy--; if (outer) { sum[as] = (sum[as] || 0) + Date.now() - t; n[as] = (n[as] || 0) + 1; } };
    let r;
    try { r = f.apply(this, a); } catch (e) { done(); throw e; }
    if (r && r.then) return r.then((x) => (done(), x), (e) => { done(); throw e; });
    done();
    return r;
  };
  o[k].timed = true;
};
for (const e of ["chromium", "webkit", "firefox"]) {
  const L = pw[e].launch.bind(pw[e]);
  pw[e].launch = async (...a) => {
    const t = Date.now(), b = await L(...a);
    sum.launch = (sum.launch || 0) + Date.now() - t;
    const N = b.newContext.bind(b);
    b.newContext = async (...a) => {
      const c = await N(...a), P = c.newPage.bind(c);
      c.newPage = async () => {
        const p = await P(), o = Object.getPrototypeOf(p);
        wrap(o, "waitForTimeout", "sleep");
        for (const k of ["goto", "reload"]) wrap(o, k, "load");
        for (const k of ["waitForFunction", "waitForSelector", "waitForResponse", "waitForEvent"]) wrap(o, k, "state");
        wrap(o, "evaluate", "evaluate");
        wrap(o, "screenshot", "shot");
        for (const k of ["click", "tap", "innerText", "fill"]) wrap(o, k, "act");
        return p;
      };
      return c;
    };
    return b;
  };
}
process.on("exit", () => process.stderr.write("TIME " + JSON.stringify({ all: Date.now() - t0, sum, n }) + "\n"));
