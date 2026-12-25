// The app is black unless the player chose otherwise, so a test that wants light has to choose it: the device's own setting
// does nothing. Give a browser context, or a page after its other start scripts, to `choose`, and let `sees` confirm it in the end.
const assert = require("node:assert/strict");

/** Store the theme as the player's choice. Also covers test pages without the app's shell, which have nobody to read it. */
exports.choose = (ctx, dark) => ctx.addInitScript((theme) => {
  const at = "pokey:meta:settings";
  const had = JSON.parse(localStorage.getItem(at) || "{}");
  if (!had.theme) localStorage.setItem(at, JSON.stringify({ at: 1, ...had, theme }));
  localStorage.setItem("pokey-theme", theme);
  document.addEventListener("DOMContentLoaded", () => (document.documentElement.dataset.theme ||= theme));
}, dark ? "dark" : "light");

/** Fails unless the page's ground is as dark, or as light, as the test meant it to be. */
exports.sees = async (p, dark) => {
  const rgb = await p.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).slice(0, 3).map(Number));
  assert.equal(rgb.every((v) => v < 60), !!dark, `the page should be ${dark ? "dark" : "light"}, its ground is ${rgb}`);
};
