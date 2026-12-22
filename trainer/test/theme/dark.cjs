// The app is light unless the player chose otherwise, so a test that wants dark has to choose it: the device's own setting
// does nothing. Give a browser context to `choose` before opening pages, and let `sees` confirm it in the end.
const assert = require("node:assert/strict");

/** Store dark as the player's choice. Also covers test pages without the app's shell, which have nobody to read it. */
exports.choose = (ctx, dark) => dark && ctx.addInitScript(() => {
  const at = "pokey:meta:settings";
  if (!localStorage.getItem(at)) localStorage.setItem(at, JSON.stringify({ theme: "dark", at: 1 }));
  localStorage.setItem("pokey-theme", "dark");
  document.addEventListener("DOMContentLoaded", () => (document.documentElement.dataset.theme ||= "dark"));
});

/** Fails unless the page's ground is as dark, or as light, as the test meant it to be. */
exports.sees = async (p, dark) => {
  const rgb = await p.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).slice(0, 3).map(Number));
  assert.equal(rgb.every((v) => v < 60), !!dark, `the page should be ${dark ? "dark" : "light"}, its ground is ${rgb}`);
};
