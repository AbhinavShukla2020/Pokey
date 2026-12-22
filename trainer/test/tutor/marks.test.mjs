// The marker parser on its own: node --test trainer/test/tutor/marks.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { split, readMark, plainText, KINDS } from "../../web/js/tutor-marks.js";

const kinds = (t, live) => split(t, live).filter((x) => x.kind).map((x) => x.kind);
const words = (t, live) => split(t, live).filter((x) => x.text !== undefined).map((x) => x.text).join("|");

test("reads every kind", () => {
  for (const k of Array.isArray(KINDS) ? KINDS : Object.keys(KINDS)) assert.ok(readMark(k + ' x="1"'), k);
});
test("arguments keep commas, brackets of cards and quotes", () => {
  const m = split('[[example kind=opposite]]\n[[range hand="QQ+, AKs" who=them]]').filter((x) => x.kind)[1];
  assert.equal(m.args.hand, "QQ+, AKs");
  assert.equal(m.args.who, "them");
});
test("unknown, broken and too many", () => {
  assert.deepEqual(kinds("[[nope x=1]] [[range who="), []);
  assert.doesNotMatch(words("a [[nope x=1]] b [[range who="), /\[\[|nope|who/);
  const many = ["me", "them", "BB", "BTN", "CO", "SB"].map((w) => `[[range who=${w}]]`).join("\n\n");
  assert.equal(kinds(many).length, 4);
  assert.equal(kinds("[[range]]\n\n[[range]]").length, 1);
});
test("every prefix hides the marker", () => {
  const t = 'One [see].\n\n[[range who=them hand="A5s"]]\n\n`[[odds]]`\n\nTwo.';
  for (let i = 1; i < t.length; i++) assert.doesNotMatch(words(t.slice(0, i), true), /\[\[|\]\]|who|hand|odds|`|\[$/, t.slice(0, i));
  assert.match(words(t), /One \[see\]/);
});
test("plain text for titles", () => assert.doesNotMatch(plainText("Hi [[range]] there"), /\[/));
