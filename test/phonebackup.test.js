// keel: src/keel/phonebackup.js (`node test/phonebackup.test.js`), with a
// phone's files and localStorage stood in for.
const assert = require("assert");
const path = require("path");

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e && e.stack || e)); }
}
const FILE = path.join(__dirname, "../src/keel/phonebackup.js");
const COPY = "keel-backup/copy.json", NEXT = "keel-backup/next.json", KEY = "app.phoneBackup";
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

function phone({ files = {}, kept = {}, os = "android", broken = null } = {}) {
  const gone = (p) => Object.assign(new Error("'x' failed because file at '" + p + "' does not exist."), { code: "OS-PLUG-FILE-0008" });
  const has = (p) => { if (broken) throw broken; if (!(p in files)) throw gone(p); };
  const log = [];
  const FS = {
    readFile: async ({ path: p }) => { has(p); return { data: files[p] }; },
    writeFile: async ({ path: p, data }) => { log.push("write " + p); files[p] = data; },
    deleteFile: async ({ path: p }) => { has(p); log.push("delete " + p); delete files[p]; },
    rename: async ({ from, to }) => { has(from); log.push("move " + to); files[to] = files[from]; delete files[from]; },
  };
  global.localStorage = { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } };
  global.window = { Keel: { platform: { os, plugin: (n) => (os !== "web" && n === "Filesystem" ? FS : null) } } };
  delete require.cache[FILE];
  require(FILE);
  return { files, kept, log, make: (read) => window.Keel.phoneBackup.create({ key: KEY, read }) };
}

(async () => {
  await test("only on Android: nothing is read or written elsewhere", async () => {
    for (const os of ["web", "ios"]) {
      const { files, kept, make } = phone({ os });
      const B = make(() => ({ a: 1 }));
      assert.deepStrictEqual([B.on, await B.find(), await B.save(), files, kept], [false, null, false, {}, {}]);
      await B.forget();
    }
  });

  await test("a new install with no copy is settled, and saves only what changed", async () => {
    const { files, kept, log, make } = phone();
    let doc = { a: 1 };
    const B = make(async () => doc);
    assert.strictEqual(await B.find(), null);
    assert.ok(KEY in kept);
    assert.deepStrictEqual([await B.save(), await B.save()], [true, false]);
    doc = { a: 2 };
    assert.strictEqual(await B.save(), true);
    assert.deepStrictEqual(files, { [COPY]: '{"a":2}' });
    assert.strictEqual(log.filter((l) => l.startsWith("write")).length, 2);
    doc = null;
    assert.strictEqual(await B.save(), false);
    assert.strictEqual(files[COPY], '{"a":2}');
  });

  await test("a new phone gets the copy, and nothing is written over it until it's taken", async () => {
    const { files, kept, make } = phone({ files: { [COPY]: '{"a":1}' } });
    const B = make(() => ({ empty: true }));
    assert.strictEqual(await B.save(), false);
    assert.deepStrictEqual(await B.find(), { a: 1 });
    assert.strictEqual(await B.save(), false);
    assert.deepStrictEqual([files[COPY], KEY in kept], ['{"a":1}', false]);
    B.done();
    assert.deepStrictEqual([await B.find(), await B.save()], [null, true]);
  });

  await test("a copy cut short falls back to the one beside it", async () => {
    assert.deepStrictEqual(await phone({ files: { [COPY]: '{"a":', [NEXT]: '{"a":2}' } }).make(() => 0).find(), { a: 2 });
    assert.deepStrictEqual(await phone({ files: { [NEXT]: '{"a":3}' } }).make(() => 0).find(), { a: 3 });
    const both = phone({ files: { [COPY]: "{", [NEXT]: "" } });
    assert.strictEqual(await both.make(() => 0).find(), null);
    assert.ok(KEY in both.kept);
  });

  await test("a copy that can't be read now is left for the next start", () => quiet(async () => {
    const { kept, log, make } = phone({ files: { [COPY]: '{"a":1}' }, broken: new Error("EIO") });
    const B = make(() => ({ b: 1 }));
    assert.deepStrictEqual([await B.find(), await B.save(), kept, log], [null, false, {}, []]);
  }));

  await test("Erase takes the copy with it, a save under way included, and none comes after", async () => {
    const { files, make } = phone({ kept: { [KEY]: "1" }, files: { [NEXT]: "{" } });
    const B = make(async () => ({ a: 1 }));
    const under = B.save();
    await B.forget();
    await under;
    assert.deepStrictEqual([files, await B.save(), files], [{}, false, {}]);
  });

  console.log("\n" + passed + " passed");
})();
