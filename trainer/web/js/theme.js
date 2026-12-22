// Sets light or dark before anything is drawn. A plain script, so that it runs ahead of the first paint.
// The choice itself lives with the other settings (js/settings.js); this is only the browser's note of it.
try {
  const t = localStorage.getItem("pokey-theme");
  if (/^(light|dark|device)$/.test(t)) document.documentElement.dataset.theme = t;
} catch { /* storage is blocked: light, until the settings are read */ }
