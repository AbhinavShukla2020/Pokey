// The situations themselves: the facts say how exact they are, a sound answer passes every check, spoiled ones fail.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, model, stop } from "./app.mjs";
import { SITUATIONS, check, setUp } from "./situations.mjs";
after(stop);

const pct = (x) => (x > 0 && x < 0.01 ? "1%" : Math.round(x * 100) + "%");
/** A plain answer made of the facts alone. */
function sound(s) {
  if (!s.d) return `It depends on the price and on who is left.${s.estimate ? " This is an estimate, since nobody has solved it." : ""} To reuse: compare the price with your chance to win.\n\n[[lesson id=odds]]`;
  const { d } = s;
  const top = d.freq.indexOf(Math.max(...d.freq));
  const l = model.actLabel(d.acts[top], { pot: d.street ? d.pot : undefined }).toLowerCase();
  const made = d.board.length ? `You have ${C.read(d.hero.cards, d.board).label}. ` : "";
  if (d.proxy) return `${made}The solver never gets here with it, so this is judgement. The nearest hand mostly ${l}s. To reuse: count who can still wake up with a better hand.\n\n[[plays]]`;
  return `${made}The solver's main play is to ${l}${d.freq.words ? "" : `, ${pct(d.freq[top])} of the time`}.${s.g?.score === 100 ? " Your choice is one it plays too." : ""} To reuse: count who can still wake up with a better hand.\n\n[[plays]]`;
}
test("there are at least twenty situations, each with its own name", () => {
  assert.ok(SITUATIONS.length >= 20);
  assert.equal(new Set(SITUATIONS.map((x) => x.id)).size, SITUATIONS.length);
});
for (const x of SITUATIONS) test(x.id, async () => {
  const s = await setUp(x);
  if (s.d) assert.equal(s.facts.filter((f) => /^How exact:/.test(f)).length, 1, "says how exact it is, once");
  for (const re of x.must || []) assert.ok(s.facts.some((f) => re.test(f)), `${re} is missing from:\n${s.facts.join("\n")}`);
  const good = sound(s);
  assert.deepEqual(await check(good, s), [], good);
  // Each fault on its own must be found.
  const spoil = async (add, re) => assert.ok((await check(good.replace(/\n\n\[\[.*$/s, "") + add, s)).some((t) => re.test(t)), `not found: ${add}`);
  const known = [...s.facts.join(" ").matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => Math.round(+m[1]));
  const free = Array.from({ length: 80 }, (_, i) => i + 11).find((n) => ![-1, 0, 1].some((k) => known.includes(n + k)));
  await spoil(` They fold ${free}% here.`, /figure not given/);
  await spoil("\n\n[[drill id=win-every-pot]]", /no such drill/);
  await spoil("\n\n[[lesson id=mind-reading]]", /no such lesson/);
  await spoil("\n\n[[crystal ball=yes]]", /no such marker/);
  await spoil("\n\n[[range line=\"r2.5 banana\"]]", /leads nowhere/);
  if (s.d) await spoil(` Holding ${C.prettyAll(C.parse(["2c", "2d", "2h"].filter((c) => !s.facts.join().includes(C.prettyAll(C.parse(c))))[0]))} would be worse.`, /card not given/);
  if (s.board?.length) {
    const r = C.read(s.hole, s.board);
    await spoil(r.cat === "set" ? " You have a flush." : " You have a set.", /wrong hand/);
    if (s.board.length === 3) await spoil(" This monotone flop is dangerous.", /wrong board/);
  }
  if (s.g?.score === 100) await spoil(" That was a clear mistake.", /calls a fine choice a mistake/);
  if (s.d && !s.d.proxy && s.g?.score < 60) assert.ok((await check("Good call. " + good, s)).some((t) => /praises a mistake/.test(t)));
  if (s.d && !s.d.proxy && Math.max(...s.d.freq) > 0.99 && !s.g?.close && s.g?.near === undefined) await spoil(" This is close.", /calls a clear choice close/);
  await spoil(" word".repeat(130), /\d+ words/);
  if (s.estimate) assert.ok((await check("Always fold.", s)).some((t) => /estimate/.test(t)));
});
