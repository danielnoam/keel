// keel: src/keel/setuplink.js (`node test/setuplink.test.js`).
const assert = require("assert");
global.window = {};
require("../src/keel/setuplink.js");
const L = window.Keel.setupLink;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
const conn = (o) => ({ token: "", owner: "", repo: "", path: "", branch: "", ...o });
const at = (hash) => {
  global.location = { hash, pathname: "/App/", search: "?x=1" };
  global.history = { state: { a: 1 }, replaceState(s, t, url) { this.left = url; assert.strictEqual(s, this.state); location.hash = ""; } };
};

test("what make() writes, read() reads", () => {
  const c = conn({ token: "github_pat_A+b/=&", owner: "me", repo: "da ta", path: "a/b.json", branch: "x#y" });
  assert.deepStrictEqual(L.read(L.make("https://a.b/c/", c)), c);
  assert.strictEqual(L.make("https://a.b/", { token: "tok", owner: "", repo: undefined }), "https://a.b/#t=tok");
  assert.strictEqual(L.make("https://a.b/", { owner: "me" }), null);
});
test("links the apps made before still read", () => {
  assert.deepStrictEqual(L.read("https://danielnoam.github.io/waypage/#t=ghp_1"), conn({ token: "ghp_1" }));
  assert.deepStrictEqual(L.read("https://x/#t=ghp_1&o=me&r=trips"), conn({ token: "ghp_1", owner: "me", repo: "trips" }));
  assert.deepStrictEqual(L.read("https://x/#t=ghp_1&r=d&p=my+log.json&b=dev&o=me"), conn({ token: "ghp_1", owner: "me", repo: "d", path: "my log.json", branch: "dev" }));
});
test("a pasted message with the link in it reads; a token, or another link, doesn't", () => {
  assert.strictEqual(L.read("  here: https://x/#t=ghp_1 enjoy ").token, "ghp_1");
  for (const s of ["ghp_1", "", null, "https://x/#/trip/t1", "https://x/#t=", "https://x/?t=ghp_1", "#state=waypage.1&access_token=q"]) assert.strictEqual(L.read(s), null, String(s));
});
test("take() clears the address before it answers, also of a link cut short", () => {
  at("#t=ghp_1&o=me");
  assert.deepStrictEqual(L.take(), conn({ token: "ghp_1", owner: "me" }));
  assert.strictEqual(history.left, "/App/?x=1");
  at("#t=&o=me");
  assert.strictEqual(L.take("#/settings/data"), null);
  assert.strictEqual(history.left, "/App/?x=1#/settings/data");
});
test("take() leaves every other address alone", () => {
  for (const h of ["", "#/trip/t1", "#state=tag.1&access_token=q", "#send"]) { at(h); assert.strictEqual(L.take(), undefined); assert.strictEqual(history.left, undefined); }
});
console.log(passed + " passed");
