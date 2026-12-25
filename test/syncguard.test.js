// keel: src/keel/syncguard.js (`node test/syncguard.test.js`).
const assert = require("assert");
const G = require("../src/keel/syncguard.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
const ids = (n, from = 0) => Array.from({ length: n }, (_, i) => "i" + (from + i));

test("an emptied device stops, and says what's missing", () => {
  assert.throws(() => G.guardMissing({ base: ids(40), here: [], there: ids(40) }), (e) => e.kind === "missing" && e.ids.length === 40 && e.of === 40);
  assert.throws(() => G.guardMissing({ base: ids(40), here: [] }), { kind: "missing" }, "with no `there`, the other side has it all");
});
test("an ordinary clear-out goes through", () => {
  G.guardMissing({ base: ids(9), here: [] });
  G.guardMissing({ base: ids(200), here: ids(160, 40) });
  G.guardMissing({ base: [], here: [], there: ids(500) });
  assert.throws(() => G.guardMissing({ base: ids(1000), here: ids(900, 100) }), { kind: "missing" }, "100 is a lot in any size");
  assert.throws(() => G.guardMissing({ base: ids(40), here: ids(30, 10) }), { kind: "missing" }, "ten that are a quarter");
});
test("what the other side dropped too isn't missing", () => {
  assert.deepStrictEqual(G.missing({ base: ids(3), here: ["i0"], there: ["i0", "i2"] }), ["i2"]);
  G.guardMissing({ base: ids(40), here: [], there: ids(5) });
});
test("`allow` lets through as many as were agreed to, and no more", () => {
  G.guardMissing({ base: ids(40), here: [], allow: 40 });
  assert.throws(() => G.guardMissing({ base: ids(40), here: [], allow: 39 }), { kind: "missing" });
});
test("data of a newer format stops, and one with none is 1", () => {
  for (const v of [undefined, null, "x", 0, 1, 2]) G.guardFormat(v, 2);
  assert.throws(() => G.guardFormat(3, 2, "1.9.0"), (e) => e.kind === "tooold" && e.need === 3 && e.app === "1.9.0");
  assert.throws(() => G.guardFormat(3, 2, { bad: 1 }), { app: "" });
});
test("in a browser it's on window.Keel", () => {
  const vm = require("vm"), fs = require("fs"), w = {};
  w.window = w;
  vm.runInNewContext(fs.readFileSync(require.resolve("../src/keel/syncguard.js"), "utf8"), w);
  assert.strictEqual(typeof w.Keel.syncguard.guardMissing, "function");
});
console.log(passed + " passed");
