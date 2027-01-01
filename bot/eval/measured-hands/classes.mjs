// Names of the 169 classes and the class of each of the 1326 combos, in the app's order: node classes.mjs > FILE. For count.py.
import { CLASS, className } from "../../../trainer/web/js/cards.js";
console.log(JSON.stringify({ names: Array.from({ length: 169 }, (_, k) => className(k)), of: Array.from(CLASS) }));
