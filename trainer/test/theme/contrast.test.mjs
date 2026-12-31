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

/* ---------- colour-blind players ---------- */

// How a colour looks without one kind of cone (Machado, Oliveira and Fernandes 2009, complete loss), and how far apart two of them are in Lab.
const EYES = {
  "red-blind": [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  "green-blind": [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  "blue-blind": [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
const lab = (rgb, m) => {
  const v = rgb.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = [0, 1, 2].map((i) => Math.max(0, m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2]));
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
for (const look of ["light", "dark"]) for (const [who, m] of Object.entries({ ...EYES, everybody: [1, 0, 0, 0, 1, 0, 0, 0, 1] })) test(`${look}, ${who}: actions look different`, () => {
  const c = (k) => channels(themes[look][k]);
  const pairs = [["fold", "call"], ["fold", "bet1"], ["call", "bet1"], ["call", "bet2"], ["call", "bet3"], ["bet1", "bet2"], ["bet2", "bet3"], ["bet3", "jam"], ...(look === "dark" ? [["fold", "bet2"], ["fold", "bet3"], ["fold", "jam"], ["call", "jam"], ["bet1", "jam"], ["bet2", "jam"]] : [])];
  for (const [a, b] of pairs) {
    const d = Math.hypot(...lab(c(a), m).map((x, i) => x - lab(c(b), m)[i]));
    // Folding and calling lie side by side in a chart, and so do sizes of one bet; a call taken for a bet would be the worst mistake.
    const min = a === "call" ? 20 : 14;
    assert.ok(d >= min, `${a} and ${b} are ${d.toFixed(1)} apart, need ${min}`);
  }
});

const chart = {};
for (const [, name, light, dark] of css.slice(css.indexOf(".grid13{")).split("}")[0].matchAll(/--([\w-]+):light-dark\((#\w+),(#\w+)\)/g)) chart[name] = [light, dark];
test("dark is black: neutral greys, and every action stands out from the ground", () => {
  const t = themes.dark;
  assert.match(t.bg, /^#0{3,6}$/);
  for (const k of ["panel", "raise", "tint", "line", "track", "t", "floor", "plate"]) {
    const [r, g, b] = channels(t[k]);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 0.012, `${k} ${t[k]} has a tint`);
  }
  for (const a of ["fold", "call", "bet1", "bet2", "bet3", "jam"]) assert.ok(contrast(channels(t[a]), channels(t.bg)) >= 1.9, `${a} sinks into the ground`);
});

test("chart: every label can be read", () => {
  for (const i of [0, 1]) {
    const on = (a, b, min) => assert.ok(contrast(channels(a), channels(b)) >= min, `${["light", "dark"][i]}: ${a} on ${b} is ${contrast(channels(a), channels(b)).toFixed(2)}, needs ${min}`);
    on("#ffffff", chart.panel[i], 4.5);
    on(chart["out-ink"][i], chart.out[i], 4.5);
    on(chart["part-ink"][i], chart.part[i], 4.5);
    on(chart["pale-ink"][i], chart.pale[i], 4.5);
  }
});

test("the range view: labels on what a hand has made can be read", () => {
  const study = fs.readFileSync(new URL("../../web/css/study.css", import.meta.url), "utf8");
  const l = [...study.matchAll(/--k-(value|mid|draw|air):(light-dark\((#\w+),(#\w+)\)|#\w+)/g)];
  assert.equal(l.length, 5);
  for (const [, name, both, a, b] of l.slice(0, 4)) for (const c of [a || both, b || both]) assert.ok(contrast([1, 1, 1], channels(c)) >= 4.5, `white on ${name} ${c}`);
  const ink = /\.pale\{--k-air:[^;]+;color:light-dark\((#\w+),(#\w+)\)/.exec(study);
  [3, 4].forEach((i) => assert.ok(contrast(channels(ink[i - 2]), channels(l[4][i])) >= 4.5, "the label of a pale square"));
  const steps = [...study.matchAll(/--e(\d):light-dark\((#\w+),(#\w+)\)/g)];
  assert.equal(steps.length, 5);
  for (const [, n, ...both] of steps) both.forEach((c, i) => assert.ok(contrast(+n < 2 ? [1, 1, 1] : channels(ink[i + 1]), channels(c)) >= 4.5, `equity step ${n} ${c}`));
});

test("every seat on one chart: its four colours carry white, and look different to everybody", () => {
  const study = fs.readFileSync(new URL("../../web/css/study.css", import.meta.url), "utf8");
  const l = [...study.matchAll(/--ps-(\d):(#\w+)/g)].map((m) => m[2]);
  assert.equal(l.length, 4);
  l.forEach((c, i) => {
    assert.ok(contrast([1, 1, 1], channels(c)) >= 4.5, `white on seat ${i} ${c}`);
    assert.ok(contrast(channels(c), channels(themes.dark.bg)) >= 1.9, `seat ${i} sinks into the ground`);
  });
  for (const [who, m] of Object.entries({ ...EYES, everybody: [1, 0, 0, 0, 1, 0, 0, 0, 1] })) for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) {
    const d = Math.hypot(...lab(channels(l[i]), m).map((x, n) => x - lab(channels(l[j]), m)[n]));
    assert.ok(d >= 14, `${who}: seats ${j} and ${i} are ${d.toFixed(1)} apart, need 14`);
  }
});
