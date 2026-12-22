// The engine with less memory to be had, as on a phone that is short of it: the most its memory may grow to is
// written into the file itself, so growing further fails the way it does when a browser refuses.
exports.limited = (wasm, mb) => {
  let at = 8;
  const read = () => { let v = 0, s = 0, b; do { b = wasm[at++]; v |= (b & 127) << s; s += 7; } while (b & 128); return v >>> 0; };
  const leb = (v) => { const o = []; do { o.push((v & 127) | (v > 127 ? 128 : 0)); v >>>= 7; } while (v); return o; };
  while (at < wasm.length) {
    const from = at;
    const id = read();
    const size = read();
    const end = at + size;
    if (id === 5) {
      read(); // one memory
      read(); // flags: with or without a limit
      const body = [1, 1, ...leb(read()), ...leb(Math.round((mb * 1e6) / 65536))];
      return Buffer.concat([wasm.subarray(0, from), Buffer.from([5, ...leb(body.length), ...body]), wasm.subarray(end)]);
    }
    at = end;
  }
  throw new Error("no memory section");
};
