// Just enough of a page for the element builder, the chart and the table to run in Node.
export class Node {}
class Text extends Node {
  constructor(s) {
    super();
    this.textContent = s;
  }
}
class Element extends Node {
  constructor(tag) {
    super();
    Object.assign(this, { localName: tag, className: "", nodes: [], attrs: {}, on: {}, dataset: {} });
    const vals = {};
    this.style = { vals, setProperty: (k, v) => (vals[k] = String(v)) };
    this.classList = {
      add: (c) => this.classList.toggle(c, true),
      remove: (c) => this.classList.toggle(c, false),
      contains: (c) => this.className.split(" ").includes(c),
      toggle: (c, on) => {
        const l = this.className.split(" ").filter((x) => x && x !== c);
        this.className = (on ? [...l, c] : l).join(" ");
      },
    };
  }
  append(...xs) {
    this.nodes.push(...xs.map((x) => (x instanceof Node ? x : new Text(String(x)))));
  }
  replaceChildren(...xs) {
    this.nodes = [];
    this.append(...xs);
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k.startsWith("data-")) this.dataset[k.slice(5)] = String(v);
  }
  addEventListener(k, f) {
    (this.on[k] ??= []).push(f);
  }
  get children() {
    return this.nodes.filter((x) => x instanceof Element);
  }
  get textContent() {
    return this.nodes.map((x) => x.textContent).join("");
  }
  set textContent(s) {
    this.replaceChildren(s);
  }
  /** Every element below with this class. */
  all(cls) {
    return this.children.flatMap((x) => [...(x.className.split(" ").includes(cls) ? [x] : []), ...x.all(cls)]);
  }
}
globalThis.Node = Node;
globalThis.document = { createElement: (t) => new Element(t), getElementById: () => null, body: new Element("body"), activeElement: null };
