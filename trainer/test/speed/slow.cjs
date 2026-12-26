// A device whose processor is `times` slower, for browser tests: `await slow(context, 6)` before its first page.
// The browser's own throttle (Emulation.setCPUThrottlingRate) holds back the page only, not the workers where all solving is done. So
// every call into the engine is made to take that much longer here, and the engine's own clock runs as it would there: a solve that
// stops by the clock gets just the rounds it would get on such a device, however busy this computer is or is not with other things.
const prefix = (times) => `{
  const make = WebAssembly.instantiate;
  const real = performance.now.bind(performance);
  let from = null; // when the call under way began
  const clock = () => (from === null ? real() : from + (real() - from) * ${times});
  WebAssembly.instantiate = async (bytes, env) => {
    const made = await make.call(WebAssembly, bytes, { ...env, env: { ...env.env, now_ms: clock } });
    if (!made.instance) return made;
    const own = made.instance.exports;
    const wrap = (f) => (...a) => {
      from = real();
      try { return f(...a); } finally {
        const end = clock();
        from = null;
        while (real() < end);
      }
    };
    const exports = Object.fromEntries(Object.entries(own).map(([k, f]) => [k, ["call", "share", "load", "load_more"].includes(k) ? wrap(f) : f]));
    return { module: made.module, instance: { exports } };
  };
}
`;
exports.slow = async (ctx, times) => {
  await ctx.route(/\/js\/worker\.js(\?|$)/, async (r) => {
    const got = await r.fetch();
    await r.fulfill({ response: got, body: prefix(times) + (await got.text()) });
  });
  ctx.on("page", async (p) => (await ctx.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: times }).catch(() => {}));
};
exports.prefix = prefix;
