// keel: the shared workflows (workflows/, for an app that asks) and the
// labels they follow (`node test/workflows.test.js`).
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { wants, flowsFor, gate } = require("../tools/test-labels.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const ROOT = path.join(__dirname, "..");
const list = require("../keel.files.json");
const flows = Object.fromEntries(fs.readdirSync(path.join(ROOT, "workflows")).map((f) => [f, fs.readFileSync(path.join(ROOT, "workflows", f), "utf8")]));

const c = { test: ["android", "desktop"], testTitle: "" };
test("labels ask for platforms; `test` is the app's own list", () => {
  assert.deepStrictEqual(wants(["test"], "", c), ["android", "desktop"]);
  assert.deepStrictEqual(wants(["test"], "", { ...c, test: ["android", "ios"] }), ["android", "ios"]);
  assert.deepStrictEqual(wants(["test-linux"], "", c), ["desktop", "linux"]);
  assert.deepStrictEqual(wants(["bug", "testing"], "Manual testing", c), []);
  assert.deepStrictEqual(wants([], "Manual testing", { ...c, testTitle: "manual testing" }), ["android"]);
  assert.deepStrictEqual(flowsFor(["test-linux", "test-ios"], "", c), ["ios.yml", "desktop.yml"]);
});

test("only a label makes a test build, which is what gets the release key", () => {
  const pull = (...labels) => ({ labels, title: "x" });
  assert.deepStrictEqual(gate("android", { main: true, pull: pull("test") }, c), { build: true, test: false });
  assert.deepStrictEqual(gate("android", { pull: pull("test") }, c), { build: true, test: true });
  assert.deepStrictEqual(gate("android", { byHand: true, pull: null }, c), { build: true, test: false });
  assert.strictEqual(gate("android", { pull: pull("test-ios") }, c).test, false);
  assert.ok(!gate("ios", { pull: pull("test") }, c).build);
  const names = (o) => JSON.parse(gate("desktop", o, c).matrix).include.map((m) => m.name);
  assert.deepStrictEqual(names({ main: true }), ["windows"]);
  assert.deepStrictEqual(names({ main: true, linux: true }), ["linux", "windows"]);
  assert.deepStrictEqual(names({ pull: pull("test-linux") }), ["linux", "windows"]);
  assert.throws(() => gate("windows", {}, c), /no such platform/);
});

test("every shared workflow is in the group, and runs only tools an app has", () => {
  assert.deepStrictEqual(Object.values(list.optional.workflows).sort(), Object.keys(flows).map((f) => "workflows/" + f).sort());
  for (const [f, y] of Object.entries(flows)) {
    for (const [, tool] of y.matchAll(/(?:node|bash) (tools\/[\w.-]+)/g)) assert.ok(list.files.includes(tool), f + " runs " + tool);
    assert.ok(!/Tripboard|LifeLog|Waypage|danielnoam/.test(y), f + " names an app");
    assert.ok(/^permissions:( \{\}|\n  contents: read)$/m.test(y), f + " starts with no write permission");
  }
});

test("a merge never cancels a build of main", () => {
  for (const k of ["android", "desktop", "ios"]) assert.ok(flows["keel-" + k + ".yml"].includes("group: " + k + "-${{ github.ref == 'refs/heads/main' && github.run_id || github.ref }}"), k);
  assert.ok(flows["keel-pages.yml"].includes("cancel-in-progress: false"));
});

test("the release key reaches only main and labelled builds, in the signing step", () => {
  const uses = flows["keel-android.yml"].split("\n").filter((l) => l.includes("secrets.ANDROID"));
  assert.strictEqual(uses.length, 2);
  for (const l of uses) assert.ok(l.includes("(github.ref == 'refs/heads/main' || needs.gate.outputs.test == 'true') && secrets.ANDROID_"), l);
});

console.log(passed + " passed");
