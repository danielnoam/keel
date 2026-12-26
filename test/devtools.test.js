// keel: the dev scripts (`node test/devtools.test.js`): tools/note.js writes a
// note release.js can read, and tools/cut-release.js raises the right part.
const assert = require("assert");
const { add } = require("../tools/note");
const { raise } = require("../tools/cut-release");
const { mergeNotes } = require("../tools/release");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { console.error("  FAIL - " + name); console.error("    " + e.message); process.exitCode = 1; }
}

test("note.js keeps the headings in CHANGELOG's order and a run-on line with its item", () => {
  let t = add("", "Fixed", "One.");
  t = add(t, "Added", "Two\n  continued.");
  t = add(t, "Fixed", "- Three.");
  assert.strictEqual(t, "### Added\n- Two\n  continued.\n\n### Fixed\n- One.\n- Three.\n");
  assert.strictEqual(mergeNotes([t]), t);
});

test("cut-release.js raises the part asked for", () => {
  assert.strictEqual(raise("1.72.3", "patch"), "1.72.4");
  assert.strictEqual(raise("1.72.3", "minor"), "1.73.0");
  assert.strictEqual(raise("1.72.3", "major"), "2.0.0");
});

const YML = (extra = "") => `on: x
          case "$LABEL" in test|test-android) gh workflow run android.yml --ref "$BRANCH" ;; esac
          case "$LABEL" in test-ios) gh workflow run ios.yml --ref "$BRANCH" ;; esac
          case "$LABEL" in test|test-desktop) gh workflow run desktop.yml --ref "$BRANCH" ;; esac
${extra}`;
test("rebuild-test-builds.js takes every Android test build, with what else its labels build", () => {
  const { plan } = require("../tools/rebuild-test-builds");
  const pr = (number, labels, title = "x", from = "o/r") => ({ number, title, labels: labels.map((name) => ({ name })), head: { ref: "b" + number, repo: from && { full_name: from } }, base: { repo: { full_name: "o/r" } } });
  const pulls = [pr(1, ["test-android"]), pr(2, ["test"]), pr(3, ["test-ios"]), pr(4, []), pr(5, [], "Manual Testing: y"), pr(6, ["test"], "x", "z/r"), pr(7, ["test"], "x", null), pr(8, ["test-android", "test-ios"])];
  const said = (yml) => plan(pulls, yml).map((p) => p.number + " " + p.flows.join(" "));
  const want = ["1 android.yml", "2 android.yml desktop.yml", "8 android.yml ios.yml"];
  assert.deepStrictEqual(said(YML()), want);
  assert.deepStrictEqual(said(YML("# manual testing")), [want[0], want[1], "5 android.yml", want[2]]);
  assert.throws(() => plan(pulls, "on: x"), /android\.yml/);
  const fs = require("fs"), path = require("path");
  const real = fs.readFileSync(path.join(__dirname, "../template/.github/workflows/test-builds.yml"), "utf8");
  assert.deepStrictEqual(said(real), want, "the template's own test-builds.yml is read the same");
  const shared = fs.readFileSync(path.join(__dirname, "../workflows/test-builds.yml"), "utf8");
  const c = { test: ["android", "desktop"], testTitle: "manual testing" };
  assert.deepStrictEqual(plan(pulls, shared, c).map((p) => p.number + " " + p.flows.join(" ")), [want[0], want[1], "5 android.yml", want[2]], "keel's too");
});

console.log(passed + " passed");
