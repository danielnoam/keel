// keel: src/keel/lock.js (`node test/lock.test.js`). The records below were
// made by the apps' own code before keel had it (Waypage 1.79.0, LifeLog
// 0.331.0 and before 0.262.0): a passcode someone has set must keep opening.
const assert = require("assert");
global.window = { crypto: globalThis.crypto };
require("../src/keel/lock.js");
const nodeCrypto = require("crypto");

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
const make = (rec, o) => {
  const s = { rec, writes: 0 };
  s.L = window.Keel.lock.create({ read: () => s.rec, write: (c) => { s.writes++; s.rec = { ...s.rec, ...c }; }, iterations: 1000, ...o });
  return s;
};
const SALT = "000102030405060708090a0b0c0d0e0f";
// Node's own PBKDF2, so the test isn't the code checking itself.
const pb = (code, salt, iter) => nodeCrypto.pbkdf2Sync(code, salt, iter, 32, "sha256").toString("hex");
let clock = 1e12;
const realNow = Date.now;
Date.now = () => clock;

(async () => {
  await test("Waypage's record opens as it was made, and isn't made again", async () => {
    const hash = pb("4821", Buffer.from(SALT, "hex"), 210000);
    const s = make({ hash, salt: SALT, how: "pbkdf2", iter: 210000, len: 4 }, { iterations: 210000 });
    assert.strictEqual(await s.L.check("4822"), "wrong");
    assert.strictEqual(await s.L.check("4821"), "ok");
    assert.strictEqual(s.rec.hash, hash);
  });
  await test("LifeLog's record, its salt read as text, opens and isn't made again", async () => {
    const hash = pb("123456", SALT, 150000);
    const s = make({ hash, salt: SALT, how: "pbkdf2-text", iter: 150000 }, { how: "pbkdf2-text", iterations: 150000 });
    assert.strictEqual(await s.L.check("123456"), "ok");
    assert.strictEqual(s.rec.hash, hash);
    assert.strictEqual(s.rec.len, 6);
  });
  await test("the old single SHA-256 opens once and is made again, slow and with a new salt", async () => {
    const s = make({ hash: "ef53952abc7954443575c3ee91322dce7d70e261ddc310a7cc9e5475309e30df", salt: "abcd", how: "sha256-text" }, { how: "pbkdf2-text" });
    assert.strictEqual(await s.L.check("1235"), "wrong");
    assert.strictEqual(s.rec.how, "sha256-text");
    assert.strictEqual(await s.L.check("1234"), "ok");
    assert.strictEqual(s.rec.how, "pbkdf2-text");
    assert.notStrictEqual(s.rec.salt, "abcd");
    assert.strictEqual(s.rec.hash, pb("1234", s.rec.salt, 1000));
    assert.strictEqual(await s.L.check("1234"), "ok");
  });
  await test("fewer iterations are raised on the right passcode, more are never lowered", async () => {
    const s = make(null); await s.L.set("9999");
    const more = make(s.rec, { iterations: 2000 });
    assert.strictEqual(await more.L.check("9999"), "ok");
    assert.strictEqual(more.rec.iter, 2000);
    const less = make(more.rec, { iterations: 1000 });
    assert.strictEqual(await less.L.check("9999"), "ok");
    assert.strictEqual(less.rec.iter, 2000);
  });
  await test("five free tries, then 30 seconds, doubling to 15 minutes; the right one clears it", async () => {
    const s = make(null); await s.L.set("1234");
    for (let i = 0; i < 4; i++) { assert.strictEqual(await s.L.check("0000"), "wrong"); assert.strictEqual(s.L.waitLeft(), 0); }
    const waits = [];
    for (let i = 0; i < 7; i++) { assert.strictEqual(await s.L.check("0000"), "wrong"); waits.push(s.L.waitLeft() / 1000); clock += s.L.waitLeft(); }
    assert.deepStrictEqual(waits, [30, 60, 120, 240, 480, 900, 900]);
    assert.strictEqual(await s.L.check("1234"), "ok");
    assert.deepStrictEqual([s.rec.fails, s.rec.until], [0, 0]);
  });
  await test("while it waits, not even the right one is looked at, and nothing is written", async () => {
    const s = make(null); await s.L.set("1234");
    for (let i = 0; i < 5; i++) await s.L.check("0000");
    const n = s.writes;
    assert.strictEqual(await s.L.check("1234"), "wait");
    assert.strictEqual(s.writes, n);
    clock += 30000;
    assert.strictEqual(await s.L.check("1234"), "ok");
  });
  await test("tries sent all at once are still counted one by one", async () => {
    const s = make(null); await s.L.set("1234");
    const got = await Promise.all(["0", "1", "2", "3", "4", "5", "1234"].map((c) => s.L.check(c)));
    assert.deepStrictEqual(got, ["wrong", "wrong", "wrong", "wrong", "wrong", "wait", "wait"]);
  });
  await test("complete() only at its own length, and never while that isn't known", async () => {
    const s = make(null); await s.L.set("123456");
    assert.deepStrictEqual(["1234", "123456", "1234567"].map(s.L.complete), [false, true, false]);
    delete s.rec.len;
    assert.strictEqual(s.L.complete("123456"), false);
  });
  await test("a hash it doesn't know is an error, never an open door", async () => {
    await assert.rejects(make({ hash: "x", salt: SALT, how: "argon2", iter: 1 }).L.check("1234"), /unknown hash/);
  });
  Date.now = realNow;
  console.log(passed + " passed");
})();
