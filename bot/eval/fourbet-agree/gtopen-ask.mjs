// The two 4-bet spots from a saved solution of GTOpen's Preflop Lab, for the judge `gtopen`: node gtopen-ask.mjs WORK OUT.json. Solves and saves nothing.
// WORK: a folder of its own with copies of the server (gto-server), its cache/ and saves/preflop/six.gtop. The server listens on 127.0.0.1 only and may reach nothing else: macOS keeps it to that (sandbox-exec),
// and to writing in WORK. SHARE SOLVES has to say it is off. At the end the server is stopped.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [work, to] = process.argv.slice(2).map((x) => fs.realpathSync(path.dirname(path.resolve(x))) + "/" + path.basename(x));
const PORT = 3797;
const rules = `(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))(deny file-write*)(allow file-write* (subpath "${work}") (subpath "/dev"))`;
const log = fs.openSync(path.join(work, "server.log"), "w");
const server = spawn("/usr/bin/sandbox-exec", ["-p", rules, path.join(work, "gto-server")], { cwd: work, stdio: ["ignore", log, log], env: { PATH: process.env.PATH, HOME: work, PORT: String(PORT), GTOPEN_HOST: "127.0.0.1", SOLVER_THREADS: "1", SOLVER_GPU: "0" } });
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const ask = async (what, body) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/${what}`, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${what}: ${r.status} ${t.slice(0, 400)}`);
  return t ? JSON.parse(t) : null;
};
const WANT = { "btn-bb4": ["fold", "fold", "fold", 2.5, "fold", 10, 22], "co-btn4": ["fold", "fold", 2.5, 7.5, "fold", "fold", 18] };
let code = 0;
try {
  for (let k = 0; ; k++) { try { await ask("preflop/saves"); break; } catch (e) { if (k > 60 || server.exitCode !== null) throw e; await nap(500); } }
  const share = await ask("share");
  console.log("share:", JSON.stringify(share).slice(0, 300));
  if (share.on !== false) throw new Error("SHARE SOLVES is not off");
  await ask("preflop/load", { name: "six" });
  const s = await ask("preflop/status");
  const out = { iteration: s.iteration, gaps: s.gaps, pots: {} };
  for (const [pot, line] of Object.entries(WANT)) {
    const [way, nodes] = [[], []];
    for (const t of line) {
      const n = await ask("preflop/node", { path: way });
      const i = n.actions.findIndex((a) => (t === "fold" ? a.kind === "fold" : a.kind === "raise" && Math.abs(a.to - t) < 1e-6));
      if (i < 0) throw new Error(`${pot}: no ${t} among ${n.actions.map((a) => a.label)}`);
      nodes.push({ path: [...way], chosen: i, node: n });
      way.push(i);
    }
    nodes.push({ path: [...way], node: await ask("preflop/node", { path: way }) });
    out.pots[pot] = nodes;
  }
  fs.writeFileSync(to, JSON.stringify(out));
  console.log("round", s.iteration, "state", s.state, "written");
} catch (e) { console.log("failed:", e.message); code = 1; }
server.kill();
await new Promise((r) => (server.exitCode !== null || server.signalCode ? r() : server.on("exit", r)));
process.exit(code);
