// keel: src/keel/mcp.js (`node test/mcp.test.js`).
const assert = require("assert");
const { PassThrough } = require("stream");
const mcp = require("../src/keel/mcp.js");

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
const later = (ms) => new Promise((r) => setTimeout(r, ms));
const TOOLS = [{ name: "add", description: "Adds", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }];
const make = (o) => mcp.create({ name: "app", version: "1.2.3", instructions: "Hi", tools: TOOLS,
  call: async (name, args) => {
    if (name === "slow") { await later(40); return mcp.text("slow"); }
    if (name === "none") throw mcp.error(-32602, "Unknown tool none");
    if (name === "sys") throw Object.assign(new Error("no file"), { code: "ENOENT" });
    try { if (!args.a) throw new Error("a is needed"); return mcp.text(String(args.a + 1)); } catch (e) { return mcp.refused(e); }
  }, ...o });
const ask = (s, method, params, id = 1) => s.handle({ jsonrpc: "2.0", id, method, params });

(async () => {
  await test("initialize: the client's version when it's known, else the newest here", async () => {
    let who;
    const s = make({ onClient: (n) => { who = n; } });
    const r = (await ask(s, "initialize", { protocolVersion: "2024-11-05", clientInfo: { name: "Claude" } })).result;
    assert.deepStrictEqual(r, { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "app", title: "app", version: "1.2.3" }, instructions: "Hi" });
    assert.strictEqual(who, "Claude");
    assert.strictEqual((await ask(s, "initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, mcp.PROTOCOLS[0]);
    assert.strictEqual((await ask(s, "initialize")).result.protocolVersion, mcp.PROTOCOLS[0]);
  });
  await test("tools: listed, called, refused as a result and not an error", async () => {
    const s = make();
    assert.deepStrictEqual((await ask(s, "tools/list")).result.tools, TOOLS);
    assert.deepStrictEqual((await ask(s, "tools/call", { name: "add", arguments: { a: 1 } })).result, { content: [{ type: "text", text: "2" }], isError: false });
    assert.deepStrictEqual((await ask(s, "tools/call", { name: "add" })).result, { content: [{ type: "text", text: "a is needed" }], isError: true });
    assert.deepStrictEqual((await ask(s, "tools/call", { name: "none" })).error, { code: -32602, message: "Unknown tool none" });
    assert.strictEqual((await ask(s, "tools/call", { name: "sys" })).error.code, -32603);
  });
  await test("resources only for an app that has some", async () => {
    assert.strictEqual((await ask(make(), "resources/list")).error.code, -32601);
    const s = make({ resources: [{ uri: "app://guide", name: "Guide", mimeType: "text/markdown", read: () => "# G" }] });
    assert.deepStrictEqual((await ask(s, "initialize", {})).result.capabilities, { tools: {}, resources: {} });
    assert.deepStrictEqual((await ask(s, "resources/list")).result, { resources: [{ uri: "app://guide", name: "Guide", mimeType: "text/markdown" }] });
    assert.deepStrictEqual((await ask(s, "resources/read", { uri: "app://guide" })).result, { contents: [{ uri: "app://guide", mimeType: "text/markdown", text: "# G" }] });
    assert.strictEqual((await ask(s, "resources/read", { uri: "file:///etc/passwd" })).error.code, -32602);
  });
  await test("notifications and replies get no answer, an unknown method an error", async () => {
    const s = make();
    for (const m of [{ method: "notifications/initialized" }, { method: "nope" }, { id: 3, result: {} }, null, 7]) assert.strictEqual(await s.handle(m), null);
    assert.strictEqual((await ask(s, "nope")).error.code, -32601);
    assert.strictEqual((await ask(s, "ping", undefined, 0)).id, 0);
  });
  await test("stdio: a line each, several at once, bad JSON answered, and what's asked last still answered at the end", async () => {
    const input = new PassThrough(), output = new PassThrough();
    let out = "";
    output.on("data", (c) => { out += c; });
    const ended = new Promise((exit) => mcp.stdio(make(), { input, output, exit }));
    input.write('{"id":1,"method":"ping"}\n\n{bad\n[{"id":2,"method":"ping"},{"method":"notifications/x"}]\n');
    input.end('{"id":3,"method":"tools/call","params":{"name":"slow"}}');
    await ended;
    const got = out.trim().split("\n").map((l) => JSON.parse(l));
    assert.deepStrictEqual(got.map((m) => m.id).sort(), [1, 2, 3, null]);
    assert.strictEqual(got.find((m) => m.id === null).error.code, -32700);
    assert.strictEqual(got.find((m) => m.id === 3).result.content[0].text, "slow");
  });
  console.log(passed + " passed");
})();
