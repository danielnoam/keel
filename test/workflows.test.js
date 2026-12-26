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

test("every step an app can add has its place, and a config that can't be read stops the build", () => {
  const src = fs.readFileSync(path.join(ROOT, "tools", "app-config.js"), "utf8");
  const steps = JSON.parse(/const STEPS = (\[.*\]);/.exec(src)[1]);
  const used = Object.values(flows).flatMap((y) => [...y.matchAll(/CMD="\$\(node tools\/app-config\.js steps\.(\w+)\)"\n +eval "\$CMD"/g)].map((m) => m[1]));
  assert.deepStrictEqual(used.sort(), steps.sort());
  const at = (f, ...parts) => parts.map((p) => { const i = flows[f].indexOf(p); assert.ok(i >= 0, f + ": " + p); return i; }).reduce((a, b) => { assert.ok(a < b, f + ": " + parts); return b; });
  at("keel-android.yml", "tools/android-manifest.js", "steps.androidProject", "cap sync android", "steps.androidTest", "assembleRelease");
  at("keel-ios.yml", "steps.iosSetup", "cap add ios", "tools/ios-project.js", "steps.iosProject", "cap sync ios", "tools/sign-ipa.sh");
  at("keel-desktop.yml", "desktop-files.js ${{ matrix.name }} out", "steps.desktopFiles", "path: out/*");
  at("keel-pages.yml", "unreleased.js fetch", "steps.pages", "upload-pages-artifact");
});

test("only a test build can skip waiting for the tests", () => {
  for (const f of ["keel-android.yml", "keel-ios.yml"]) {
    assert.ok(flows[f].includes("(inputs.test-builds-wait || github.ref == 'refs/heads/main')"), f);
    assert.ok(flows[f].includes("(needs.test.result == 'success' || (needs.test.result == 'skipped' && !inputs.test-builds-wait && github.ref != 'refs/heads/main'))"), f);
  }
});

// The step itself, with a stand-in for gh.
test("the IPA goes on a release only from its own commit, or by hand", () => {
  const { spawnSync } = require("child_process");
  const step = /name: Attach to the release\n[\s\S]*?run: \|\n([\s\S]*?)\n\n/.exec(flows["keel-ios.yml"])[1].replace(/^ {10}/gm, "");
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "keel-ipa-"));
  fs.writeFileSync(path.join(dir, "gh"), '#!/bin/bash\ncase "$1 $2" in "release upload") echo UPLOADED ;; api*) [ -n "$TAG" ] && echo "$TAG" || { echo "{\\"message\\":\\"No commit\\"}"; exit 1; } ;; esac\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "sleep"), "#!/bin/bash\n", { mode: 0o755 });
  const a = "a".repeat(40), b = "b".repeat(40);
  const run = (TAG, event) => { const r = spawnSync("bash", ["-e", "-c", step], { encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH, TAG, GITHUB_SHA: a, GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: "o/r", V: "1.0.0", APP: "X" } }); return [r.status, r.stdout.includes("UPLOADED")]; };
  assert.deepStrictEqual([run(a, "push"), run(b, "push"), run(b, "workflow_dispatch"), run("", "push")], [[0, true], [0, false], [0, true], [1, false]]);
  fs.rmSync(dir, { recursive: true });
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
