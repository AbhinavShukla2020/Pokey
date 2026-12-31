// Whole flops solved by the app's worker in a real browser, engine by engine: seconds, rounds, and the most memory the page's processes held.
//   NODE_PATH=... node trainer/test/speed/flops-browser.cjs SPOTS.json MB chromium|webkit WAY.wasm,WAY.wasm ID ...      (SPOTS.json: flops.mjs ask)
// Serves the app's files itself, on a free port. Also prints the machine's load, since the time is by the clock.
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execSync } = require("node:child_process");
const [, , file, maxMb, kind, list, ...ids] = process.argv;
const ways = list.split(",");
const web = path.join(__dirname, "../../web");
const types = { js: "text/javascript", wasm: "application/wasm" };
const server = http.createServer((q, r) => {
  const u = q.url.split("?")[0];
  if (u === "/") return r.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>flops</title>");
  const way = /^\/way(\d+)\.wasm$/.exec(u);
  const f = way ? ways[way[1]] : path.join(web, path.normalize(u));
  if (!fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": types[f.split(".").pop()] || "application/octet-stream" }).end(fs.readFileSync(f));
});
/** Memory of a process and all it started, in MB. */
const held = (pid) => {
  const all = execSync("ps -axo pid=,ppid=,rss=").toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const mine = new Set([pid]);
  for (let n = 0; n !== mine.size; ) (n = mine.size), all.forEach(([p, up]) => mine.has(up) && mine.add(p));
  return all.filter(([p]) => mine.has(p)).reduce((s, x) => s + x[2], 0) / 1000;
};
server.listen(0, "127.0.0.1", async () => {
  const pw = require("playwright");
  const spots = JSON.parse(fs.readFileSync(file)).filter((s) => !ids.length || ids.includes(s.id));
  for (const [i, { id, req }] of spots.entries()) for (const k of i % 2 ? [...ways.keys()].reverse() : ways.keys()) {
    const b = await pw[kind].launchServer(); // a browser of its own for each, so that nothing is left from the last one
    const c = await pw[kind].connect(b.wsEndpoint());
    const page = await c.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const before = held(b.process().pid);
    let most = 0;
    const t = setInterval(() => (most = Math.max(most, held(b.process().pid))), 3000);
    const r = await page.evaluate(({ req, k, maxMb }) => new Promise((res) => {
      const w = new Worker("/js/worker.js");
      let t;
      w.onmessage = ({ data: d }) => {
        if (d.id === 0 && d.res) (t = performance.now()), w.postMessage({ id: 1, req: { ...req, maxMb, op: "solveTo" } });
        else if (d.error || (d.id === 1 && !d.progress)) res({ ...d.res, no: d.error, s: (performance.now() - t) / 1000, cores: navigator.hardwareConcurrency });
      };
      w.postMessage({ boot: true, wasm: `${location.origin}/way${k}.wasm` });
    }), { req, k, maxMb: +maxMb });
    clearInterval(t);
    console.log(kind, id.padEnd(17), path.basename(ways[k]).padEnd(14), r.no || `${r.s.toFixed(0)} s, ${r.iters} rounds, ${(r.exploit * 100).toFixed(3)}%, ${r.mb} MB by the engine, ${(most - before).toFixed(0)} MB more in the browser, told of ${r.cores} cores`, `| load ${os.loadavg()[0].toFixed(1)}`);
    await c.close();
    await b.close();
  }
  server.close();
});
