import { execFileSync } from "node:child_process";
import assert from "node:assert";
const APP = process.env.APP, API = +process.env.API;
const PKG = { waypage: "io.github.danielnoam.waypage", lifelog: "io.github.danielnoam.lifelog", tripboard: "com.danielnoam.trips" }[APP];
const DATA = "/data/data/" + PKG, TOKEN = "SECRETtoken123";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
const sh = (c) => { try { return adb("shell", c); } catch (e) { return (e.stdout || "") + (e.stderr || ""); } };

async function page() {
  for (let i = 0; i < 60; i++) {
    try {
      const pid = sh("pidof " + PKG).trim().split(" ")[0];
      if (pid) {
        adb("forward", "tcp:9333", "localabstract:webview_devtools_remote_" + pid);
        const t = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((x) => x.type === "page" && /localhost/.test(x.url));
        if (t) {
          const ws = new WebSocket(t.webSocketDebuggerUrl);
          await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
          return ws;
        }
      }
    } catch (e) { /* not up yet */ }
    await sleep(1000);
  }
  throw new Error("no page to talk to: " + sh("cat /proc/net/unix | grep devtools"));
}
let n = 0;
// A fresh connection each time, since a reload can drop the old one.
async function js(fn, ...args) {
  const ws = await page();
  try {
    return await new Promise((ok, no) => {
      const id = ++n;
      setTimeout(() => no(new Error("no answer")), 20000);
      ws.onclose = () => no(new Error("closed"));
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id !== id) return;
        const r = d.result; if (d.error || r.exceptionDetails) no(new Error(JSON.stringify(d.error || r.exceptionDetails.exception || r.exceptionDetails))); else ok(r.result.value); };
      ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: "(" + fn + ")(..." + JSON.stringify(args) + ")", awaitPromise: true, returnByValue: true } }));
    });
  } finally { ws.close(); }
}
async function until(what, fn, ...args) {
  let last;
  for (let i = 0; i < 40; i++) { try { last = await js(fn, ...args); if (last) return last; } catch (e) { last = e.message; } await sleep(1000); }
  throw new Error("never: " + what + " (" + JSON.stringify(last) + ")");
}
const start = () => sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
const home = async () => { sh("input keyevent KEYCODE_HOME"); await sleep(4000); };
const stop = async () => { await home(); sh("am force-stop " + PKG); await sleep(1000); };
const install = (f, ...o) => console.log("install", f, adb("install", ...o, f).trim());

const SEED = {
  waypage: async (T) => {
    const C = window.Waypage; await C.store.ready;
    const meta = { id: "emu1", url: "https://example.com/a", title: "Kept clip", savedAt: Date.now(), bytes: 40, images: 0 };
    await C.store.writePage("emu1", "<html><body><p>Kept text</p></body></html>", meta);
    await C.store.writeIndex([meta]);
    localStorage.setItem("waypage.theme", '"night"');
    localStorage.setItem("waypage.sync", JSON.stringify({ owner: "me", repo: "waypage-data", branch: "main", token: T, paused: true }));
    localStorage.setItem("waypage.catalogs", JSON.stringify([{ id: "c1", title: "Home", url: "http://192.168.1.5", user: "me", pass: T, at: 1 }]));
  },
  lifelog: async (T) => {
    localStorage.setItem("lifelog-github-v1", JSON.stringify({ owner: "me", repo: "lifelog-data", path: "lifelog.json", branch: "main", token: T, sha: "x" }));
  },
  tripboard: async (T) => {
    const B = window.Tripboard;
    B.settings.setTheme("dark");
    B.settings.setProvider("google", { key: T });
    B.settings.setSync({ token: T, owner: "me", repo: "tripboard-data", branch: "main" });
    B.views.adopt({ trips: [{ id: "t1", name: "Kept trip" }], places: [{ id: "p1", trip: "t1", name: "Kept place", category: "sights", importance: "must" }], expenses: [], files: [], deleted: {} });
    await B.store.save(B.views.doc);
  },
};
// What a person would see: { content, look, token }.
const LOOK = {
  waypage: async () => {
    const C = window.Waypage; if (!C || !C.store) return null; await C.store.ready;
    const list = await C.store.readIndex(); const p = list.find((x) => x.id === "emu1");
    const cat = JSON.parse(localStorage.getItem("waypage.catalogs") || "[]")[0];
    return { content: !!p && (await C.store.readPage("emu1")).includes("Kept text"), shown: document.body.innerText.includes("Kept clip"), look: document.documentElement.dataset.theme === "night",
      token: !!(C.sync && C.sync.on) && (localStorage.getItem("waypage.sync") || "").includes("SECRET"), server: cat ? cat.url + "|" + cat.pass : "" };
  },
  lifelog: async () => {
    const S = window.LifeLogStorage; if (!S || !S.cachedCopy) return null; const d = S.cachedCopy();
    return { content: !!d && (d.notes || []).some((x) => x.text === "Kept note"), key: (d && d.settings && d.settings.steam && d.settings.steam.apiKey) || "", token: !!S.githubConnected };
  },
  tripboard: async () => {
    const B = window.Tripboard; if (!B || !B.views || !B.views.doc) return null; const g = B.settings.get();
    return { content: B.views.doc.trips.some((t) => t.name === "Kept trip") && B.views.doc.places.length === 1, shown: document.body.innerText.includes("Kept trip"), look: g.appearance.theme === "dark", token: !!g.sync.token, key: g.providers.google.key };
  },
};
// Until the page shows it (and sync, where it should be on), then a little longer, as a person would stay.
const see = async (what, token = true) => { let s; for (let i = 0; i < 25; i++) { try { s = await js(LOOK[APP]); if (s && s.content && s.shown !== false && (!token || s.token)) break; } catch (e) { s = { error: e.message }; } await sleep(1000); }
  await sleep(4000); console.log(what, JSON.stringify(s)); return s; };

async function seed() {
  start();
  await until("the app is up", LOOK[APP]);
  if (APP === "lifelog") {
    // As the browser tests do: this device's copy, read at the next start.
    await js(async () => {
      const d = { categories: [], entries: [], backlog: [], todos: [], todoCategories: [], projects: [], habits: [], financeEntries: [], recurringExpenses: [], financeCategories: [], accomplishments: {},
        settings: { steam: { apiKey: "SECRETtoken123", steamId: "7656" } }, notes: [{ id: "n1", text: "Kept note", createdAt: "2026-09-01T09:00:00.000Z", updatedAt: "2026-09-01T09:00:00.000Z" }] };
      localStorage.setItem("lifelog-cache-v1", JSON.stringify(d));
      await new Promise((ok) => { const r = indexedDB.open("lifelog"); r.onerror = ok; r.onsuccess = () => {
        const db = r.result; if (!db.objectStoreNames.contains("handles")) { db.close(); ok(); return; }
        const tx = db.transaction("handles", "readwrite"); tx.objectStore("handles").delete("cache"); tx.objectStore("handles").delete("syncBase"); tx.oncomplete = tx.onerror = () => { db.close(); ok(); }; }; });
    }).catch((e) => console.log(e.message));
    console.log("dbs", await js(async () => JSON.stringify(await indexedDB.databases())));
  }
  await js(SEED[APP], TOKEN);
  await sleep(6000); // the WebView writes localStorage to disk a little later
  await stop();
  start();
  const s = await see("seeded, opened again");
  assert.ok(s.content && s.token, "the seed didn't take");
  return s;
}
const backup = (params) => {
  sh("bmgr enable true");
  sh("settings put secure backup_enable_android_studio_mode 1");
  sh("bmgr transport com.android.localtransport/.LocalTransport");
  sh(`settings put secure backup_local_transport_parameters '${params}'`);
  const out = sh("bmgr backupnow " + PKG); console.log(out.trim());
  assert.ok(new RegExp(PKG + " with result: Success").test(out), "backup failed");
};
const inBackup = () => sh(`for f in $(find /data/data/com.android.localtransport /data/user_de/0/com.android.localtransport /data/cache /cache -type f -name '${PKG}' 2>/dev/null); do echo "FILE $f"; tar tf $f 2>&1; echo "TOKENS $(grep -ac SECRETtoken $f)"; done`);
const wipeBackup = () => sh(`bmgr wipe com.android.localtransport/.LocalTransport ${PKG}`);
async function newPhone() {
  console.log("uninstall", adb("uninstall", PKG).trim());
  install("new.apk");
  const ours = sh("bmgr list sets").trim(); console.log("sets", ours);
  const token = (/^\s*(\w+)\s*:/m.exec(ours) || [])[1] || "1";
  console.log(sh(`bmgr restore ${token} ${PKG}`).trim());
  await sleep(2000);
  console.log("files after restore:\n" + sh(`cd ${DATA} && find . -type f | grep -v '/code_cache/' | head -40`));
}

let failed = 0;
async function test(name, fn) {
  console.log("\n=== " + name);
  try { await fn(); console.log("PASS " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n" + (e.stack || e)); }
}

console.log(sh("getprop ro.build.type").trim(), sh("dumpsys webviewupdate | grep -i current").trim());
sh("svc wifi disable; svc data disable"); // the made-up token goes nowhere
// Android 11's image has a WebView from 2020 that LifeLog and Tripboard don't
// run on, so there only Android's part is tried: which files go and come back.
if (API < 31) {
  if (APP === "waypage") await test("why the app stops here", async () => {
    install("old.apk"); start(); await js(async () => { await window.Waypage.store.ready; return 1; });
    console.log("webview", await js(() => navigator.userAgent.match(/Chrome\/\S+/)[0] + " replaceChildren: " + typeof Element.prototype.replaceChildren));
    adb("uninstall", PKG);
  });
  await test("Google's backup takes the app's copy and nothing else", async () => {
    install("new.apk"); start(); await sleep(8000); await home();
    const own = sh(`stat -c %u:%g ${DATA}`).trim();
    sh(`mkdir -p ${DATA}/files/keel-backup ${DATA}/app_webview ${DATA}/shared_prefs; echo '{"kept":1}' > ${DATA}/files/keel-backup/copy.json; ${APP === "waypage" ? `mkdir -p ${DATA}/files/pages/a; echo page > ${DATA}/files/pages/a/page.html; echo '[]' > ${DATA}/files/library.json;` : ""} for f in app_webview/planted shared_prefs/planted.xml files/planted; do echo ${TOKEN} > ${DATA}/$f; done; chown -R ${own} ${DATA}/files ${DATA}/app_webview ${DATA}/shared_prefs; restorecon -R ${DATA}`);
    backup("is_encrypted=true");
    const what = inBackup(); console.log(what);
    assert.ok(what.includes("keel-backup/copy.json") && !/app_webview|shared_prefs|\/sp\/|planted|TOKENS [1-9]/.test(what));
    await newPhone();
    assert.strictEqual(sh(`cat ${DATA}/files/keel-backup/copy.json`).trim(), '{"kept":1}');
    if (APP === "waypage") assert.strictEqual(sh(`cat ${DATA}/files/pages/a/page.html ${DATA}/files/library.json`).replace(/\s/g, ""), "page[]");
    assert.ok(!sh(`grep -rl SECRETtoken ${DATA} 2>/dev/null`).trim());
  });
  process.exit(failed ? 1 : 0);
}
install("old.apk");
let before;
await test("today's release has data and sync connected", async () => { before = await seed(); });

if (APP === "waypage") await test("a backup made by today's release, restored into the new one: the token stays out", async () => {
  await home();
  backup("");
  const what = inBackup(); console.log(what.split("\n").slice(0, 25).join("\n"));
  assert.ok(what.includes("app_webview"), "expected today's backup to hold the WebView's storage");
  await newPhone();
  start();
  const s = await see("new phone, old backup", false);
  assert.ok(s.content && !s.token);
  wipeBackup();
  adb("uninstall", PKG); install("old.apk"); before = await seed();
});

await test("updating keeps everything, sync connected included", async () => {
  await stop();
  install("new.apk", "-r");
  start();
  const s = await see("after the update");
  assert.deepStrictEqual(s, before);
  await stop(); start();
  assert.deepStrictEqual(await see("and opened again"), before);
});

for (const [name, params] of [["Google's backup", "is_encrypted=true"], ...(API >= 31 ? [["a phone-to-phone move", "is_device_transfer=true"]] : [])]) {
  await test(name + " carries the data and no token", async () => {
    await home();
    const copy = sh(`cat ${DATA}/files/keel-backup/copy.json`);
    console.log("copy", copy.length, copy.slice(0, 300));
    assert.ok(copy.startsWith("{") && !copy.includes("SECRET"), "the copy");
    backup(params);
    const what = inBackup(); console.log(what);
    assert.ok(what.includes("keel-backup/copy.json"), "the copy isn't in the backup");
    assert.ok(!/app_webview|shared_prefs|\/sp\/|TOKENS [1-9]/.test(what), "something that shouldn't be in it is");
    await newPhone();
    assert.ok(!sh(`ls ${DATA}`).includes("app_webview"), "the WebView's storage came along");
    start();
    const s = await see("new phone", false);
    assert.ok(s.content && s.look !== false && !s.token && !s.key, "the new phone");
    if (APP === "waypage") assert.strictEqual(s.server, "http://192.168.1.5|");
    assert.ok(!sh(`grep -rl SECRETtoken ${DATA} 2>/dev/null`).trim(), "the token is on the new phone");
    await stop(); start();
    assert.ok((await see("opened again", false)).content);
  });
}
console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
