// A solved flop with one more bet at the first two decisions: the biggest bet is split in two. The figures are made up from real ones; only for looking at a page with three sizes.
module.exports = (buf) => {
  const src = new Uint8Array(buf[0] === 31 && buf[1] === 139 ? require("zlib").gunzipSync(buf) : buf).slice();
  const n = new DataView(src.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(src.subarray(4, 4 + n)));
  const out = [];
  let off = 0;
  for (const x of head.nodes) {
    const m = head.hands[x.p].length;
    const k = x.acts.length;
    const at = 4 + n + x.off;
    const f = [...Array(k)].map((_, a) => src.slice(at + a * m, at + a * m + m));
    const e = [...Array(k)].map((_, a) => src.slice(at + k * m + a * m * 2, at + k * m + (a + 1) * m * 2));
    const last = x.acts[k - 1];
    if (!x.s.length || x.s.join() === "0") if (last.t === "b" && !last.allin) {
      const half = f[k - 1].map((v) => v >> 1);
      f.push(half), (f[k - 1] = f[k - 1].map((v, i) => v - half[i])), e.push(e[k - 1].slice());
      x.acts.push({ ...last, to: Math.round(head.pot * 125) / 100 });
      if (x.mix) x.mix = [...x.mix.slice(0, -1), x.mix[k - 1] / 2, x.mix[k - 1] / 2];
    }
    x.off = off;
    for (const b of [...f, ...e]) out.push(b), (off += b.length);
  }
  const text = Buffer.from(JSON.stringify(head));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(text.length);
  return Buffer.concat([len, text, ...out.map((b) => Buffer.from(b))]);
};
