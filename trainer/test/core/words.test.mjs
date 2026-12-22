// Words on the page: amounts in the player's unit, numbered lists, and text that was meant to be filled in.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "./dom.mjs";
import { markdown } from "../../web/js/util.js";
import { writer } from "../../web/js/table-money.js";

/** Plain strings in a script that hold "${", which only a template fills in. */
function unfilled(src) {
  const bad = [];
  const depth = []; // open templates: how many braces are open inside each
  let word = ""; // the last thing seen, to tell a division from a pattern
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    if (src.startsWith("//", i)) i = (src.indexOf("\n", i) + 1 || src.length + 1) - 1;
    else if (src.startsWith("/*", i)) i = src.indexOf("*/", i) + 2;
    else if (c === '"' || c === "'") {
      let j = i + 1;
      while (src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      if (src.slice(i, j).includes("${")) bad.push(src.slice(i, j + 1));
      i = j + 1;
      word = "x";
    } else if (c === "/" && /^(|[(,=:[!&|?{};+*%<>~^-]|return|typeof|case)$/.test(word)) {
      let j = i + 1;
      for (let set = false; set || src[j] !== "/"; j++) {
        if (src[j] === "\\") j++;
        else if (src[j] === "[") set = true;
        else if (src[j] === "]") set = false;
      }
      i = j + 1;
      word = "x";
    } else if (c === "`" || (c === "}" && depth.at(-1) === 0)) {
      if (c === "}") depth.pop();
      let j = i + 1;
      while (src[j] !== "`" && !src.startsWith("${", j)) j += src[j] === "\\" ? 2 : 1;
      if (src[j] === "`") (i = j + 1), (word = "x");
      else depth.push(0), (i = j + 2), (word = "(");
    } else {
      const w = /^[\w$]+/.exec(src.slice(i, i + 60))?.[0];
      if (!w && depth.length && c === "{") depth[depth.length - 1]++;
      if (!w && depth.length && c === "}") depth[depth.length - 1]--;
      if (!/\s/.test(c)) word = w || c;
      i += w?.length || 1;
    }
  }
  return bad;
}
test("no text shows its own code", () => {
  assert.deepEqual(unfilled('a = `x ${b ? "in ${c}" : ""}`; d = /"/; e = "f";'), ['"in ${c}"']);
  const js = new URL("../../web/js/", import.meta.url);
  for (const f of fs.readdirSync(js).filter((x) => x.endsWith(".js"))) assert.deepEqual(unfilled(fs.readFileSync(new URL(f, js), "utf8")), [], f);
});

test("a sentence is told in one unit", () => {
  const { text } = writer(2);
  assert.equal(text("Calling 6 to win 9 needs 40% equity."), "Calling $12 to win $18 needs 40% equity.");
  assert.equal(text("BB calls 5 bb, then bets 4."), "BB calls $10, then bets $8.");
  assert.equal(text("Stacks of 40-100 bb"), "Stacks of $80-$200");
  assert.equal(text("Folding costs -2.5 bb, \u22121 bb at best"), "Folding costs \u2212$5, \u2212$2 at best");
  assert.equal(text("calls 2 times in 5, calls 30%"), "calls 2 times in 5, calls 30%");
});

test("a numbered list keeps its numbers", () => {
  const starts = (t) => markdown(t).children.filter((x) => x.localName === "ol").map((x) => x.attrs.start ?? "1");
  assert.deepEqual(starts("1. One\n\n2. Two\n\n3. Three"), ["1", "2", "3"]);
  assert.deepEqual(starts("1. One\n   - more\n2. Two"), ["1", "2"]);
  assert.deepEqual(starts("1. One\n2. Two"), ["1"]);
});
