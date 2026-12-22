// The app goes to the background in the middle of a solve: the phone freezes the page and wakes it later. The clock has
// moved on by then. The solve must go on from where it was, not end there, and its helpers must not count as lost.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const here = new URL("../../web/", import.meta.url);
const code = fs.readFileSync(new URL("js/worker.js", here), "utf8");
const wasm = fs.readFileSync(new URL("data/engine.wasm", here));

/** One solving worker with its helpers, all on a clock that the test can push forward. */
function desk({ cores }) {
  const clock = { skip: 0 };
  const now = () => performance.now() + clock.skip;
  const made = [];
  const boot = (post) => {
    const g = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder, WebAssembly, URL, performance: { now }, navigator: { hardwareConcurrency: cores }, location: { href: "worker.js" }, postMessage: (m) => post(m),
      fetch: async () => ({ arrayBuffer: async () => wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) }) };
    g.self = g;
    g.Worker = class {
      constructor() {
        made.push(this);
        this.to = boot((data) => setImmediate(() => this.onmessage?.({ data })));
      }
      postMessage(m) { setImmediate(() => this.to(m)); }
      terminate() { this.ended = true; }
    };
    vm.createContext(g);
    vm.runInContext(code, g);
    return (data) => g.onmessage({ data });
  };
  let hear;
  const send = boot((m) => hear?.(m));
  send({ boot: true, wasm: "engine.wasm" });
  return { clock, made, solve: (req, onProgress) => new Promise((res, rej) => {
    hear = (m) => (m.id === 0 ? 0 : m.progress ? onProgress(m.progress) : m.error ? rej(new Error(m.error)) : res(m.res));
    send({ id: 1, req });
  }) };
}
const some = (from, n) => Array.from({ length: n }, (_, i) => [from + i * 9, 1]);
const flop = { op: "solveTo", board: "Kd8c5h", pot: 5.5, stack: [97.5, 97.5], ranges: [some(4, 130), some(1, 130)], target: 0.004, maxMs: 60000 };
const turn = { ...flop, board: "Kd8c5h2s", target: 0.002 };

for (const [name, req, cores] of [["a flop shared with helpers", flop, 3], ["a flop solved alone", flop, 1], ["a turn", turn, 1]]) {
  test(name + " goes on after an hour in the background", async () => {
    const d = desk({ cores });
    let seen = 0;
    const r = await d.solve(req, () => ++seen === 1 && (d.clock.skip += 3600e3));
    assert.ok(seen > 1, "it went on");
    assert.ok(r.exploit <= req.target, `as exact as asked for: ${r.exploit}`);
    assert.equal(d.made.length, cores === 3 ? 1 : 0);
    assert.ok(!d.made.some((w) => w.ended), "the helper is still at work");
  });
}
test("time that did pass still ends a solve", async () => {
  const d = desk({ cores: 1 });
  const t0 = performance.now();
  await d.solve({ ...flop, target: 0, maxMs: 700 }, () => {});
  assert.ok(performance.now() - t0 < 8000);
});
