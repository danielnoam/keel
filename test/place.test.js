// keel: src/keel/place.js (`node test/place.test.js`), in a fake page of
// 400 by 800 whose phone bars cover 30 px on top and 48 at the bottom.
const assert = require("assert");
const path = require("path");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
}
const FILE = path.join(__dirname, "../src/keel/place.js");
let rowCss = { overflowX: "auto", direction: "ltr" };
const on = {}, onWindow = {};
function load(dir = "") {
  const probeCss = { "padding-top": "30px", "padding-bottom": "48px", "padding-left": "0px", "padding-right": "0px" };
  const probe = { probe: true, isConnected: true, setAttribute() {}, style: { setProperty() {} } };
  for (const o of [on, onWindow]) for (const k of Object.keys(o)) delete o[k];
  global.document = { documentElement: { dir, appendChild() {} }, createElement: () => probe,
    addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t) => { delete on[t]; } };
  global.window = { addEventListener: (t, f) => { onWindow[t] = f; }, removeEventListener: (t) => { delete onWindow[t]; } };
  global.getComputedStyle = (el) => (el.probe ? { getPropertyValue: (p) => probeCss[p] } : { maxHeight: el.cssMax || "none", ...rowCss });
  global.innerWidth = 400; global.innerHeight = 800;
  delete require.cache[FILE];
  require(FILE);
  return window.Keel.place;
}
const box = (w, h) => ({ style: {}, offsetWidth: w, offsetHeight: h });
const btn = (left, top, w = 40, h = 40) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });

test("under its button, lined up with its start edge", () => {
  assert.deepStrictEqual(load().menu(box(200, 300), btn(20, 100)), { left: 20, top: 144, up: false });
  assert.strictEqual(load("rtl").menu(box(200, 300), btn(300, 100)).left, 140);
  assert.strictEqual(load().menu(box(200, 300), btn(300, 100), { end: true }).left, 140);
});
test("above it when the navigation bar would cover the end", () => {
  // 500 + 40 + 4 + 206 = 750, on screen but past 800 - 48 - 8 = 744.
  assert.deepStrictEqual(load().menu(box(200, 206), btn(20, 500)), { left: 20, top: 290, up: true });
});
test("with no room either way it stays between the bars and scrolls", () => {
  const el = box(200, 706);
  assert.strictEqual(load().menu(el, btn(20, 400)).top, 38);
  assert.strictEqual(el.style.maxHeight, "706px");
  assert.strictEqual(el.style.overflowY, "auto");
});

test("menu keeps a smaller max-height of the element's own", () => {
  const P = load();
  const el = { ...box(200, 300), cssMax: "480px" };
  P.menu(el, { left: 10, right: 60, top: 100, bottom: 140 });
  assert.strictEqual(el.style.maxHeight, "480px");
});
test("at a point, and never past the side", () => {
  assert.deepStrictEqual(load().menu(box(200, 100), { x: 390, y: 200 }), { left: 192, top: 200, up: false });
  assert.deepStrictEqual(load().menu(box(200, 100), { x: 50, y: 700 }), { left: 50, top: 600, up: true });
});

function row(scrollLeft = 0) {
  const cls = new Set();
  const s = { scrollWidth: 900, clientWidth: 300, scrollLeft, cls, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) }, scrollBy({ left }) { s.scrollLeft += left; } };
  return s;
}
const ev = (s, more) => ({ target: { closest: (q) => (q === ".row" ? s : null) }, deltaX: 0, deltaY: 0, deltaMode: 0, stopped: false, preventDefault() { this.stopped = true; }, stopPropagation() {}, ...more });

test("the wheel moves a row, and the page again at its end", () => {
  load().sideRows(".row");
  const s = row();
  let e = ev(s, { deltaY: 50 });
  on.wheel(e);
  assert.deepStrictEqual([s.scrollLeft, e.stopped], [50, true]);
  s.scrollLeft = 600;
  on.wheel(e = ev(s, { deltaY: 50 }));
  assert.deepStrictEqual([s.scrollLeft, e.stopped], [600, false]);
  on.wheel(e = ev(null, { deltaY: 50 }));
  assert.strictEqual(e.stopped, false);
  rowCss = { overflowX: "auto", direction: "rtl" };
  s.scrollLeft = 0;
  on.wheel(ev(s, { deltaY: 50 }));
  assert.strictEqual(s.scrollLeft, -50);
  rowCss = { overflowX: "visible", direction: "ltr" };
  on.wheel(e = ev(s, { deltaY: 50 }));
  assert.strictEqual(e.stopped, false, "a row that wraps here leaves the wheel alone");
  rowCss = { overflowX: "auto", direction: "ltr" };
});
test("a mouse drag pulls it, and its click presses nothing; touch and a plain click are left alone", () => {
  const off = load().sideRows(".row");
  const s = row(100);
  on.pointerdown(ev(s, { pointerType: "touch", button: 0, clientX: 200 }));
  on.pointermove(ev(s, { buttons: 1, clientX: 100 }));
  assert.strictEqual(s.scrollLeft, 100);
  on.pointerdown(ev(s, { pointerType: "mouse", button: 0, clientX: 200 }));
  on.pointermove(ev(s, { buttons: 1, clientX: 197 }));
  on.pointerup(ev(s));
  assert.ok(s.scrollLeft === 100 && !onWindow.click);
  on.pointerdown(ev(s, { pointerType: "mouse", button: 0, clientX: 200 }));
  on.pointermove(ev(s, { buttons: 1, clientX: 150 }));
  assert.deepStrictEqual([s.scrollLeft, s.cls.has("side-dragging")], [150, true]);
  on.pointerup(ev(s));
  assert.ok(!s.cls.size && onWindow.click);
  off();
  assert.deepStrictEqual(Object.keys(on), []);
});
console.log(passed + " passed");
