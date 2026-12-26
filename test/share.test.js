// keel: src/keel/share.js (`node test/share.test.js`), on a fake phone, a
// fake desktop app and a fake browser.
const assert = require("assert");
const path = require("path");
const FILE = path.join(__dirname, "../src/keel/share.js");

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
global.FileReader = class {
  readAsDataURL(b) { b.arrayBuffer().then((a) => { this.result = "data:x;base64," + Buffer.from(a).toString("base64"); this.onload(); }); }
};
function load(platform, nav = {}) {
  Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });
  global.window = { Keel: { platform: { plugin: () => null, ...platform } } };
  delete require.cache[FILE];
  require(FILE);
  return window.Keel.share;
}
function phone({ shareFails } = {}) {
  const files = {}, shared = [];
  const put = (o, add) => { const b = Buffer.from(o.data, o.encoding || "base64"); files[o.path] = add ? Buffer.concat([files[o.path], b]) : b; assert.strictEqual(o.directory, "CACHE"); return { uri: "file:///cache/" + o.path }; };
  const P = { Filesystem: { writeFile: async (o) => put(o), appendFile: async (o) => put(o, true) },
    Share: { share: async (o) => { shared.push(o); if (shareFails) throw new Error(shareFails); } } };
  return { files, shared, S: load({ native: true, plugin: (n) => P[n] || null }) };
}
function browser() {
  const clicked = [];
  global.document = { body: { append() {} }, createElement: () => ({ click() { clicked.push(this); }, remove() {} }) };
  URL.createObjectURL = (b) => { browser.blob = b; return "blob:1"; };
  URL.revokeObjectURL = () => {};
  return clicked;
}

(async () => {
  await test("a phone: text goes through the cache to the share sheet", async () => {
    const p = phone();
    assert.strictEqual(await p.S.save("log.json", "שלום", { dialogTitle: "Save or send log.json" }), "shared");
    assert.strictEqual(p.files["log.json"].toString(), "שלום");
    assert.deepStrictEqual(p.shared, [{ title: "log.json", files: ["file:///cache/log.json"], dialogTitle: "Save or send log.json" }]);
  });
  await test("a phone: a big Blob arrives whole, in pieces", async () => {
    const p = phone(), bytes = require("crypto").randomBytes(2e6 + 1);
    await p.S.save("ticket.pdf", new Blob([bytes]));
    assert.ok(p.files["ticket.pdf"].equals(bytes));
    await p.S.save("empty.bin", new Blob([]));
    assert.strictEqual(p.files["empty.bin"].length, 0);
  });
  await test("a phone: base64 is written as its bytes, and a name can't leave the folder", async () => {
    const p = phone();
    await p.S.save("../../a/b?.png", "AAEC", { base64: true });
    assert.deepStrictEqual(Object.keys(p.files), ["-..-a-b-.png"]);
    assert.deepStrictEqual([...p.files["-..-a-b-.png"]], [0, 1, 2]);
    await p.S.save("..", "x");
    assert.ok(p.files.file);
  });
  await test("putting the sheet away is fine, a real failure is thrown", async () => {
    assert.strictEqual(await phone({ shareFails: "Share canceled" }).S.save("a.txt", "x"), "shared");
    await assert.rejects(phone({ shareFails: "No space left" }).S.save("a.txt", "x"), /No space/);
  });
  await test("the desktop app: the Save dialog, and a cancelled one saves nothing", async () => {
    const wrote = [];
    let where = "C:/x/board.png", asked;
    const S = load({ desktop: true, tauri: { dialog: { save: async (o) => { asked = o; return where; } },
      fs: { writeFile: async (p, b) => wrote.push([p, [...b]]), writeTextFile: async (p, t) => wrote.push([p, t]) } } });
    assert.strictEqual(await S.save("board.png", "AAEC", { base64: true }), "saved");
    assert.deepStrictEqual(asked, { defaultPath: "board.png", filters: [{ name: "PNG", extensions: ["png"] }] });
    await S.save("b", new Blob([Buffer.from([7])]));
    await S.save("c.txt", "hi");
    assert.deepStrictEqual(wrote, [[where, [0, 1, 2]], [where, [7]], [where, "hi"]]);
    where = null;
    assert.strictEqual(await S.save("c.txt", "hi"), "cancelled");
    assert.strictEqual(wrote.length, 3);
  });
  await test("a browser, or a desktop app without the dialog plugin: a download", async () => {
    for (const platform of [{}, { desktop: true, tauri: { core: {} } }]) {
      const clicked = browser(), S = load(platform);
      assert.strictEqual(S.can, false);
      assert.strictEqual(await S.save("a.json", "{}", { type: "application/json" }), "downloaded");
      assert.strictEqual(clicked[0].download, "a.json");
      assert.strictEqual(browser.blob.type, "application/json");
    }
  });
  await test("send: a link by the browser's sheet, false where there's none or it's a file", async () => {
    const sent = [];
    const S = load({}, { share: async (o) => { sent.push(o); if (o.title === "no") throw Object.assign(new Error("x"), { name: "AbortError" }); } });
    assert.strictEqual(await S.send({ title: "Trip", url: "https://x/", dialogTitle: "d" }), true);
    assert.strictEqual(await S.send({ title: "no", text: "t" }), true);
    assert.deepStrictEqual(sent, [{ title: "Trip", url: "https://x/" }, { title: "no", text: "t" }]);
    assert.strictEqual(await S.send({ title: "f", files: ["file:///x"] }), false);
    assert.strictEqual(await load({}).send({ title: "Trip" }), false);
  });
  console.log(passed + " passed");
})();
