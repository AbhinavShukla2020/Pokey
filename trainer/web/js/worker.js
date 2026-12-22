// Runs the engine off the main thread. Messages: {id, req} in, {id, res | error} out.
let x;
let ready;
let from; // what to load again after a crash
const enc = new TextEncoder();
const dec = new TextDecoder();

const put = (b) => {
  const p = x.alloc(b.length);
  new Uint8Array(x.memory.buffer, p, b.length).set(b);
  return p;
};

function call(req) {
  if (typeof req.board === "string" && req.board.replace(/[\s,]/g, "").length > 10) throw new Error("a board has at most five cards");
  const b = enc.encode(JSON.stringify(req));
  const p = put(b);
  const r = BigInt.asUintN(64, x.call(p, b.length));
  x.free(p, b.length);
  const q = Number(r >> 32n);
  const n = Number(r & 0xffffffffn);
  const s = dec.decode(new Uint8Array(x.memory.buffer, q, n));
  x.free(q, n);
  const v = JSON.parse(s);
  if (v.error) throw new Error(v.error);
  return v;
}

async function boot(m) {
  const bytes = await (await fetch(m.wasm)).arrayBuffer();
  x = (await WebAssembly.instantiate(bytes, { env: { now_ms: () => performance.now() } })).instance.exports;
  if (m.preflop) {
    const b = new Uint8Array(await (await fetch(m.preflop)).arrayBuffer());
    if (!x.load(put(b), b.length)) throw new Error("the preflop strategy could not be read");
  }
}

let stopped = 0;
onmessage = async ({ data: m }) => {
  if (m.boot) {
    from = m;
    ready = boot(m);
    ready.then(() => postMessage({ id: 0, res: true }), (e) => postMessage({ id: 0, error: String(e.message || e) }));
    return;
  }
  if (m.stop) {
    stopped = m.stop;
    return;
  }
  try {
    // A start that failed (say, on a bad connection) is tried again for each new question.
    await ready.catch(() => (ready = boot(from)));
    if (m.req.op === "solveTo") {
      // Solve in slices so progress can be shown and a newer request can take over.
      const { target = 0.006, maxMs = 20000, ...q } = m.req;
      const t0 = performance.now();
      const info = call({ ...q, op: "solve" });
      let r = { exploit: 1, iters: 0 };
      const step = q.board.length > 8 ? 40 : 8;
      // Flop iterations can be cut anywhere, which keeps slices short on slow phones.
      const ms = q.board.length > 6 ? 1e7 : 400;
      while (r.exploit > target && performance.now() - t0 < maxMs) {
        r = call({ op: "more", iters: step, ms });
        postMessage({ id: m.id, progress: { ...r, ms: performance.now() - t0, target } });
        await new Promise((k) => setTimeout(k));
        if (stopped >= m.id) throw new Error("stopped");
      }
      postMessage({ id: m.id, res: { ...info, ...r } });
    } else postMessage({ id: m.id, res: call(m.req) });
  } catch (e) {
    // A crash leaves the engine unusable, so start a new one for the next question.
    const crash = e instanceof WebAssembly.RuntimeError;
    if (crash) (ready = boot(from)).catch(() => {});
    postMessage({ id: m.id, error: crash ? "The solver could not handle that spot." : String(e.message || e) });
  }
};
