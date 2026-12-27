// The styles of whole-range practice and of the report on facing a bet, loaded with the first of them that opens.
import { h } from "./util.js";

export function styles() {
  if (document.querySelector('link[href$="css/range.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/range.css", import.meta.url).href, onload: done, onerror: done })));
}
