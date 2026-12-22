// node --test: the colours in css/app.css can be read, in light and in dark.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../../web/css/app.css", import.meta.url), "utf8");
const themes = { light: {}, dark: {} };
for (const [, name, both, light, dark] of css.slice(css.indexOf(":root{"), css.indexOf("--p-s:")).matchAll(/--([\w-]+):(light-dark\((#\w+),(#\w+)\)|#\w+)(?=[;}])/g)) {
  themes.light[name] = light || both;
  themes.dark[name] = dark || both;
}
const channels = (hex) => {
  const x = hex.length < 6 ? [...hex.slice(1, 4)].map((c) => c + c).join("") : hex.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255);
};
const light = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a, b, share) => a.map((v, i) => v * share + b[i] * (1 - share));

for (const [name, t] of Object.entries(themes)) {
  const c = (k) => channels(t[k] || k);
  const atLeast = (a, b, min, what) => assert.ok(contrast(a, b) >= min, `${name}: ${what} is ${contrast(a, b).toFixed(2)}, needs ${min}`);
  test(`${name}: text on every surface`, () => {
    for (const s of ["bg", "panel", "raise", "tint"]) for (const x of ["ink", "soft", "brand", "ok", "warn", "bad"]) atLeast(c(x), c(s), 4.5, `${x} on ${s}`);
    atLeast(c("onkey"), c("key"), 4.5, "text on the main button");
  });
  test(`${name}: text and drawings on the table's cloth`, () => {
    for (const s of ["t-hi", "t", "t-lo"]) {
      for (const x of ["t-ink", "t-soft"]) atLeast(c(x), c(s), 4.5, `${x} on ${s}`);
      atLeast(c("art-line"), c(s), 3, `lines on ${s}`);
      atLeast(c("key"), c(s), 3, `a main button on ${s}`);
    }
  });
  test(`${name}: borders of controls`, () => {
    for (const s of ["bg", "panel", "raise"]) atLeast(c("edge"), c(s), 3, `edge on ${s}`);
  });
  test(`${name}: actions carry white, and ink once answered`, () => {
    for (const a of ["fold", "call", "bet1", "bet2", "bet3", "jam"]) {
      atLeast(c("#ffffff"), c(a), 4.5, `white on ${a}`);
      for (const x of ["ink", "soft"]) atLeast(c(x), mix(c(a), c("panel"), name === "light" ? 0.11 : 0.26), 4.5, `${x} on an answered ${a}`);
    }
  });
  test(`${name}: cards`, () => ["ss", "sh", "sd", "sc"].forEach((s) => atLeast(c(s), c("face"), 4.5, s)));
}
