// keel: the build tools in an app that has things of its own
// (`node test/buildtools.test.js`): keel.config.json's values and
// tools/app-build.js's code. test/template.test.js has the plain app.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { create } = require("../tools/keel-new.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "keel-build-"));
const dir = path.join(tmp, "app");
create("Trail Notes", dir);
const write = (f, text, opt) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text, opt); };
const setConfig = (more) => write("keel.config.json", JSON.stringify({ name: "Trail Notes", ...more }));
const { config } = require(path.join(dir, "tools/app-config.js"));

test("the settings have defaults from the name, and refuse what a shell shouldn't get", () => {
  const c = config();
  assert.deepStrictEqual([c.file, c.keyAlias, c.perCpuApks, c.test], ["TrailNotes", "trail-notes", false, ["android", "desktop"]]);
  assert.ok(c.testNote.includes("TrailNotes.apk"));
  setConfig({ keyAlias: "old", test: ["android", "ios"], testNote: "Mine." });
  assert.deepStrictEqual([config().keyAlias, config().file, config().testNote], ["old", "TrailNotes", "Mine."]);
  const ask = (k) => spawnSync(process.execPath, [path.join(dir, "tools/app-config.js"), k], { encoding: "utf8" });
  assert.deepStrictEqual([ask("test").stdout, ask("keyAlias").stdout, ask("nope").status], ["android ios\n", "old\n", 1]);
  for (const bad of [{ file: "a b" }, { keyAlias: "x;rm" }, { file: "../up" }, { test: ["windows"] }, { iconBackground: "red" }, { splashBackground: "#fff; x" },
    { phoneBackup: "pages" }, { phoneBackup: ["."] }, { phoneBackup: ["../app_webview"] }, { phoneBackup: ["a/../.."] }, { phoneBackup: ["/x"] }, { phoneBackup: ['a" />'] }]) { setConfig(bad); assert.throws(() => config()); }
  setConfig({ iconBackground: "#111111", splashBackgroundDark: "#222222" });
  assert.deepStrictEqual([config().splashBackground, config().splashBackgroundDark], ["#111111", "#222222"]);
  setConfig();
});

write("tools/app-build.js", `const fs = require("fs"), path = require("path");
module.exports = {
  page(html, { desktop, out }) {
    if (!desktop) return html;
    fs.writeFileSync(path.join(out, "extra.js"), "1");
    return html.replace("</head>", "<!-- mine --></head>");
  },
  android: {
    entries: [{ inside: "activity", xml: '<meta-data android:name="mine" />' }, { inside: "application", xml: '<meta-data android:name="also" />' }],
    attrs: [{ on: "application", attr: 'android:usesCleartextTraffic="true"' }, { on: "activity", attr: 'android:resizeableActivity="true"' }],
    minSdk: 26,
    after(main, { appId }) { fs.writeFileSync(path.join(main, "after.txt"), appId); },
  },
  ios: { plist: [["UIFileSharingEnabled", "<true/>"]], minIos: "15.5", files: { "App/AppDelegate.swift": (s) => s + "// mine\\n" } },
  desktop: { extra: (system, out) => { fs.writeFileSync(path.join(out, "TrailNotes.exe"), system); return ["TrailNotes.exe"]; }, updater: [["TrailNotes.exe", ["windows-portable"]]] },
};
`);
const run = (tool, args = [], env = {}) => {
  const r = spawnSync(process.execPath, [path.join(dir, "tools", tool), ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, GITHUB_REPOSITORY: "", ...env } });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  return r.stdout;
};
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

test("page() has the last word on the bundled index.html", () => {
  run("build-www.js", ["--desktop"]);
  run("build-www.js");
  assert.ok(read("www-desktop/index.html").includes("<!-- mine -->") && read("www-desktop/index.html").includes("ipc:"));
  assert.ok(fs.existsSync(path.join(dir, "www-desktop/extra.js")));
  assert.ok(!read("www/index.html").includes("<!-- mine -->"));
});

test("the Android project gets the app's entries, and the cloud backup is off whatever they are", () => {
  const xml = "android/app/src/main/AndroidManifest.xml";
  write(xml, '<manifest xmlns:android="x">\n    <application\n        android:allowBackup="true"\n        android:label="a">\n        <activity android:name=".MainActivity" />\n    </application>\n</manifest>\n');
  write("android/variables.gradle", "ext {\n    minSdkVersion = 24\n}\n");
  run("android-manifest.js");
  const once = read(xml);
  assert.strictEqual(once.split("allowBackup").length, 2);
  assert.ok(/<application\b[^>]*android:allowBackup="false"/.test(once) && /<application\b[^>]*usesCleartextTraffic="true"/.test(once));
  assert.ok(/<activity\b[^>]*resizeableActivity="true"[^>]*[^/]>\s*<meta-data android:name="mine" \/>\s*<\/activity>/.test(once), once);
  assert.ok(once.includes('android:name="also"') && once.includes("REQUEST_INSTALL_PACKAGES"));
  assert.ok(read("android/variables.gradle").includes("minSdkVersion = 26"));
  assert.strictEqual(read("android/app/src/main/after.txt"), "io.github.danielnoam.trailnotes");
  run("android-manifest.js");
  assert.strictEqual(read(xml), once, "a second run changes nothing");
});

test("phoneBackup names what Google's backup takes, and the WebView's storage is never in it", () => {
  const xml = "android/app/src/main/AndroidManifest.xml", res = "android/app/src/main/res/xml/";
  write(xml, '<manifest xmlns:android="x">\n    <application\n        android:allowBackup="true"\n        android:label="a">\n        <activity android:name=".MainActivity" />\n    </application>\n</manifest>\n');
  setConfig({ phoneBackup: ["library.json", "pages"] });
  run("android-manifest.js");
  const once = read(xml), app = /<application\b[^>]*>/.exec(once)[0];
  for (const a of ['android:allowBackup="true"', 'android:fullBackupContent="@xml/keel_backup"', 'android:dataExtractionRules="@xml/keel_backup_rules"']) assert.strictEqual(app.split(a).length, 2, a);
  const inc = (f) => [...read(res + f).matchAll(/<include domain="(\w+)" path="([^"]+)" \/>/g)].map((m) => m[1] + ":" + m[2]);
  const all = ["file:keel-backup", "file:library.json", "file:pages"];
  assert.deepStrictEqual([inc("keel_backup.xml"), inc("keel_backup_rules.xml")], [all, [...all, ...all]]);
  assert.ok(/^<\?xml[^>]*>\n<full-backup-content>[\s\S]*<\/full-backup-content>\n$/.test(read(res + "keel_backup.xml")));
  assert.ok(/<data-extraction-rules>\s*<cloud-backup>[\s\S]*<\/cloud-backup>\s*<device-transfer>[\s\S]*<\/device-transfer>\s*<\/data-extraction-rules>/.test(read(res + "keel_backup_rules.xml")));
  run("android-manifest.js");
  assert.strictEqual(read(xml), once, "a second run changes nothing");
  setConfig();
});

test("the iOS project gets the app's keys, its oldest iOS and its changes", () => {
  write("ios/App/App/Info.plist", '<plist version="1.0">\n<dict>\n</dict>\n</plist>\n');
  write("ios/App/App.xcodeproj/project.pbxproj", "MARKETING_VERSION = 1.0; CURRENT_PROJECT_VERSION = 1; IPHONEOS_DEPLOYMENT_TARGET = 15.0;");
  write("ios/App/Podfile", "platform :ios, '15.0'\n");
  write("ios/App/App/AppDelegate.swift", "import UIKit\n");
  run("ios-project.js");
  assert.ok(/ITSAppUsesNonExemptEncryption[\s\S]*UIFileSharingEnabled/.test(read("ios/App/App/Info.plist")));
  assert.strictEqual(read("ios/App/App.xcodeproj/project.pbxproj"), "MARKETING_VERSION = 0.1.0; CURRENT_PROJECT_VERSION = 1000; IPHONEOS_DEPLOYMENT_TARGET = 15.5;");
  assert.strictEqual(read("ios/App/Podfile"), "platform :ios, '15.5'\n");
  assert.strictEqual(read("ios/App/App/AppDelegate.swift"), "import UIKit\n// mine\n");
});

test("the desktop files gain the app's own, and the updater hears of them", () => {
  write("src-tauri/target/release/bundle/nsis/Trail Notes_0.1.0_x64-setup.exe", "exe");
  run("desktop-files.js", ["windows", "out"]);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, "out")).sort(), ["TrailNotes-setup.exe", "TrailNotes.exe"]);
  write("sigs/TrailNotes.exe.sig", "SIG");
  const m = JSON.parse(run("desktop-files.js", ["manifest", "0.1.0", "sigs"]));
  assert.strictEqual(m.platforms["windows-portable"].url, "https://github.com/danielnoam/trail-notes/releases/download/app-v0.1.0/TrailNotes.exe");
});

// test-build.sh with a stand-in for gh: what it publishes, attaches or waits for.
const bin = path.join(tmp, "bin");
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, "gh"), `#!/bin/bash
echo "$*" | head -1 >> "$D/log"
case "$1 $2" in
  "pr list") printf '7\\t%s\\t%s\\n' "$LABELS" "$TITLE" ;;
  "release view") echo "abc version: 1.0.0" ;;
esac
`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, "sleep"), "#!/bin/bash\n", { mode: 0o755 });
function testBuild(mode, files, labels, title = "x") {
  const D = fs.mkdtempSync(path.join(tmp, "run-"));
  for (const f of ["TrailNotes-arm64-v8a.apk", "TrailNotes.apk"]) fs.writeFileSync(path.join(D, f), "");
  const r = spawnSync("bash", [path.join(dir, "tools/test-build.sh"), mode, ...files], { cwd: D, encoding: "utf8", env: { ...process.env, D, PATH: bin + ":" + process.env.PATH, LABELS: labels, TITLE: title, V: "1.0.0", GITHUB_SHA: "abc", GITHUB_REF_NAME: "fix/x", GITHUB_REPOSITORY: "o/r" } });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const did = fs.readFileSync(path.join(D, "log"), "utf8").split("\n").map((l) => /^release (create|upload) (.*?) --/.exec(l)).filter(Boolean).map((m) => m[1] + " " + m[2]).join("; ");
  return { did, notes: fs.existsSync(path.join(D, "test-notes.md")) ? fs.readFileSync(path.join(D, "test-notes.md"), "utf8") : "" };
}

test("test-build.sh makes the pre-release once, whichever platforms the labels ask for", () => {
  setConfig();
  const apk = ["TrailNotes.apk"], ipa = ["TrailNotes.ipa"], win = ["out/TrailNotes-setup.exe"], linux = ["out/TrailNotes.AppImage"];
  const made = (f) => "create test-fix-x " + f, joined = (f) => "upload test-fix-x " + f;
  assert.strictEqual(testBuild("create", apk, "test").did, made(apk));
  assert.strictEqual(testBuild("create", apk, "docs").did, "");
  assert.strictEqual(testBuild("create", apk, "test-ios").did, "");
  assert.strictEqual(testBuild("desktop", win, "test").did, joined(win));
  assert.strictEqual(testBuild("attach", ipa, "test").did, "", "a plain test label doesn't build iOS here");
  assert.strictEqual(testBuild("attach", ipa, "test,test-ios").did, joined(ipa));
  assert.strictEqual(testBuild("attach", ipa, "test-ios").did, made(ipa));
  assert.strictEqual(testBuild("desktop", win, "test-desktop").did, made(win), "no Linux job is coming to make it");
  assert.strictEqual(testBuild("desktop", linux, "test-linux").did, made(linux));
  assert.strictEqual(testBuild("desktop", win, "test-linux").did, joined(win));
});

test("its notes start with what the app reads, and promise only what is built", () => {
  const { notes } = testBuild("create", ["TrailNotes.apk"], "test");
  assert.ok(notes.startsWith("version: 1.0.0\nbranch: fix/x\ncommit: abc\npr: 7\n\n"), notes);
  assert.ok(notes.includes("install TrailNotes.apk") && notes.includes("TrailNotes-setup.exe") && !notes.includes(".ipa"));
  setConfig({ test: ["android", "ios"], testNote: "Install it `$HOME` way." });
  const ios = testBuild("create", ["TrailNotes.apk"], "test").notes;
  assert.ok(ios.includes("Install it `$HOME` way.") && ios.includes("TrailNotes.ipa is added") && !ios.includes("setup.exe"), ios);
});

test("a title can ask for the APK, and test-split adds the one per CPU type", () => {
  setConfig();
  assert.strictEqual(testBuild("create", ["TrailNotes.apk"], "", "Needs Manual Testing").did, "");
  setConfig({ testTitle: "manual testing", perCpuApks: true });
  assert.strictEqual(testBuild("create", ["TrailNotes.apk"], "", "Needs Manual Testing").did, "create test-fix-x TrailNotes.apk");
  assert.strictEqual(testBuild("create", ["TrailNotes.apk"], "test,test-split").did, "create test-fix-x TrailNotes.apk TrailNotes-arm64-v8a.apk");
});

// sign-apk.sh with stand-ins for Android's tools; the key is real when Java is here.
if (spawnSync("keytool", ["-help"]).error) console.log("  skipped - sign-apk.sh (no keytool)");
else test("sign-apk.sh signs with the app's key, a throwaway without one, and stops at another app's", () => {
  const sdk = path.join(tmp, "sdk/build-tools/36.0.0"), work = path.join(tmp, "sign");
  fs.mkdirSync(sdk, { recursive: true });
  fs.mkdirSync(path.join(work, "android/app/build/outputs/apk/release"), { recursive: true });
  fs.writeFileSync(path.join(work, "android/app/build/outputs/apk/release/app-release-unsigned.apk"), "apk");
  fs.writeFileSync(path.join(sdk, "zipalign"), '#!/bin/bash\ncp "$4" "$5"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(sdk, "apksigner"), '#!/bin/bash\n[ "$1" = verify ] && exit 0\nwhile [ "$1" != --out ]; do shift; done\ncp "$3" "$2"\n', { mode: 0o755 });
  const jks = path.join(tmp, "k.jks");
  const made = spawnSync("keytool", ["-genkeypair", "-keystore", jks, "-alias", "old", "-keyalg", "RSA", "-storepass", "secret1", "-keypass", "secret1", "-dname", "CN=x"], { encoding: "utf8" });
  assert.strictEqual(made.status, 0, made.stdout + made.stderr);
  const sign = (more, key) => {
    setConfig(more);
    const out = path.join(tmp, "gh-out");
    fs.writeFileSync(out, "");
    const r = spawnSync("bash", [path.join(dir, "tools/sign-apk.sh")], { cwd: work, encoding: "utf8", env: { ...process.env, ANDROID_HOME: path.join(tmp, "sdk"), RUNNER_TEMP: tmp, GITHUB_OUTPUT: out, KEYSTORE_B64: key ? fs.readFileSync(jks).toString("base64") : "", KEYSTORE_PASSWORD: key ? "secret1" : "" } });
    assert.ok(!fs.existsSync(path.join(tmp, "app.jks")), "the key file is removed");
    return [r.status, fs.readFileSync(out, "utf8").trim(), r.stdout + r.stderr];
  };
  assert.deepStrictEqual(sign({}, false).slice(0, 2), [0, "signed=false"]);
  assert.ok(fs.existsSync(path.join(work, "TrailNotes.apk")));
  assert.deepStrictEqual(sign({ keyAlias: "old" }, true).slice(0, 2), [0, "signed=true"]);
  const [status, out, log] = sign({}, true);
  assert.deepStrictEqual([status, out], [1, ""]);
  assert.ok(/no key under the alias "trail-notes" \(it has: old\)/.test(log), log);
});

// sign-ipa.sh with a stand-in for codesign, which keeps what it's given.
test("sign-ipa.sh signs inside out, each part with its own entitlements", () => {
  const bin = path.join(tmp, "ipa-bin"), log = path.join(tmp, "codesign.log");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "codesign"), '#!/bin/bash\nif [ "$1" = -d ]; then [ -n "$LOSES" ] || echo com.apple.security.application-groups; exit; fi\necho "$*" >> "$LOG"\n', { mode: 0o755 });
  write("native/App.entitlements", "application-groups");
  write("native/W.entitlements", "application-groups");
  const sign = (more, exts, env = {}) => {
    setConfig(more);
    fs.rmSync(path.join(dir, "Payload"), { recursive: true, force: true });
    for (const d of ["Frameworks/A.framework", ...exts.map((e) => "PlugIns/" + e + ".appex")]) fs.mkdirSync(path.join(dir, "Payload/App.app", d), { recursive: true });
    fs.writeFileSync(log, "");
    const r = spawnSync("bash", ["tools/sign-ipa.sh", "Payload/App.app"], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH, LOG: log, ...env } });
    return [r.status, fs.readFileSync(log, "utf8").trim().split("\n").map((l) => l.replace("--force --sign - ", "").replace("Payload/App.app", "")), r.stdout + r.stderr];
  };
  assert.deepStrictEqual(sign({}, []).slice(0, 2), [0, ["/Frameworks/A.framework", ""]]);
  const iosEntitlements = { App: "native/App.entitlements", W: "native/W.entitlements" };
  assert.deepStrictEqual(sign({ iosEntitlements }, ["W"]).slice(0, 2), [0, ["/Frameworks/A.framework", "--entitlements native/W.entitlements /PlugIns/W.appex", "--entitlements native/App.entitlements "]]);
  for (const [more, exts, why, env] of [[{}, ["W"], /has none for W/], [{ iosEntitlements }, [], /no W\.appex/], [{ iosEntitlements }, ["W"], /W lost its App Group/, { LOSES: "1" }]]) {
    const r = sign(more, exts, env);
    assert.ok(r[0] === 1 && why.test(r[2]), r[2]);
  }
});

test("an app's own steps: a command by name, nothing when there's none, and no name that isn't a step", () => {
  const ask = (k) => spawnSync(process.execPath, [path.join(dir, "tools/app-config.js"), k], { encoding: "utf8" });
  setConfig({ steps: { androidProject: "echo a && echo b" } });
  assert.deepStrictEqual([ask("steps.androidProject").stdout, ask("steps.pages").stdout, ask("steps.pages").status], ["echo a && echo b\n", "\n", 0]);
  for (const steps of [{ android: "x" }, { pages: ["x"] }]) { setConfig({ steps }); assert.throws(() => config(), /steps takes/); assert.strictEqual(ask("steps.pages").status, 1); }
  setConfig();
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + " passed");
