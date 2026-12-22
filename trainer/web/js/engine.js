// The solver, from the page's side. One worker answers quick questions, the other one solves.

export function start(files) {
  const url = new URL("./worker.js", import.meta.url);
  const w = new Worker(url);
  const wait = new Map();
  let id = 0;
  let up;
  const ready = new Promise((res, rej) => (up = { res, rej }));
  ready.catch(() => {});
  w.onmessage = ({ data: m }) => {
    if (m.id === 0) return m.error ? up.rej(new Error(m.error)) : up.res();
    const p = wait.get(m.id);
    if (!p) return;
    if (m.progress) return p.onProgress?.(m.progress);
    wait.delete(m.id);
    m.error ? p.rej(new Error(m.error)) : p.res(m.res);
  };
  w.onerror = (e) => up.rej(new Error(e.message || "the solver could not start"));
  const at = (f) => new URL("../data/" + f, import.meta.url).href;
  w.postMessage({ boot: true, wasm: at("engine.wasm"), preflop: files.preflop && at("preflop.bin") });
  return {
    ready,
    call: (req, onProgress) =>
      new Promise((res, rej) => {
        wait.set(++id, { res, rej, onProgress });
        w.postMessage({ id, req });
      }),
    stop: () => w.postMessage({ stop: id }),
    end: () => w.terminate(),
  };
}

let quick;
let heavy;
export const engine = () => (quick ??= start({ preflop: true }));
const solver = () => (heavy ??= start({}));

const memo = new Map();
/** Preflop decision at the end of a line. Answers are kept, since charts are asked for often. */
export function preflop(line, opt = {}) {
  const k = JSON.stringify([line, opt]);
  if (!memo.has(k)) {
    const p = engine().call({ op: "preflop", line, ...opt });
    memo.set(k, p);
    p.catch(() => memo.delete(k));
    if (memo.size > 400) memo.delete(memo.keys().next().value);
  }
  return memo.get(k);
}
export const equity = (req) => engine().call({ op: "equity", ...req });

/** Only one spot is in the solver at a time; `key` tells callers whether it is still theirs. */
export const live = { key: null, info: null };
let chain = Promise.resolve();
export function solveSpot(key, req, onProgress) {
  if (live.key === key && live.info) return Promise.resolve(live.info);
  solver().stop();
  live.key = key;
  live.info = null;
  const run = chain.then(() => solver().call({ op: "solveTo", ...req }, onProgress)).then((r) => {
    if (live.key === key) live.info = r;
    return r;
  });
  chain = run.catch(() => {});
  return run;
}
export const solvedNode = (steps) => solver().call({ op: "node", steps });
export const leanAgainst = (q) => solver().call({ op: "exploit", ...q });
