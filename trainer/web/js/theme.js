// Sets light or dark before anything is drawn. A plain script, so that it runs ahead of the first paint.
// The choice itself lives with the other settings (js/settings.js); this is only the browser's note of it.
try {
  const t = localStorage.getItem("pokey-theme");
  if (/^(light|dark|device)$/.test(t)) document.documentElement.dataset.theme = t;
} catch { /* storage is blocked: light, until the settings are read */ }
// Every colour is written light-dark(day, night), which Safari knows from 17.5 on. The solver runs from 16.4 on, so for the
// versions between, the style sheets are read again with the one or the other colour written out.
if (!CSS.supports("color", "light-dark(#000,#fff)")) {
  const pick = (css, dark) => {
    let out = "";
    for (let at; (at = css.indexOf("light-dark(")) >= 0; ) {
      out += css.slice(0, at);
      let depth = 0;
      let comma = 0;
      let i = (at += 11);
      for (; depth || css[i] !== ")"; i++) {
        if (css[i] === "(") depth++;
        else if (css[i] === ")") depth--;
        else if (css[i] === "," && !depth) comma = i;
      }
      out += dark ? css.slice(comma + 1, i) : css.slice(at, comma);
      css = css.slice(i + 1);
    }
    return out + css;
  };
  const night = matchMedia("(prefers-color-scheme: dark)");
  const texts = new Map(); // address -> promise of the text
  let turn = 0;
  const paint = async () => {
    const me = ++turn;
    const t = document.documentElement.dataset.theme;
    const dark = t === "dark" || (t === "device" && night.matches);
    for (const l of document.querySelectorAll('link[rel="stylesheet"]')) {
      if (new URL(l.href).origin !== location.origin) continue;
      if (!texts.has(l.href)) texts.set(l.href, fetch(l.href).then((r) => r.text()));
      const css = pick(await texts.get(l.href), dark);
      if (me !== turn) return;
      const s = l.nextElementSibling?.dataset.plain ? l.nextElementSibling : document.createElement("style");
      s.dataset.plain = "1";
      if (s.textContent !== css) s.textContent = css;
      if (!s.isConnected) l.after(s);
    }
  };
  const again = () => paint().catch(() => texts.clear());
  addEventListener("DOMContentLoaded", () => {
    again();
    night.addEventListener("change", again);
    new MutationObserver(again).observe(document.documentElement, { attributeFilter: ["data-theme"] });
    new MutationObserver((l) => l.some((m) => [...m.addedNodes].some((n) => n.localName === "link")) && again()).observe(document.head, { childList: true });
  });
}
