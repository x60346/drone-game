'use strict';
// 操作和最高分的自動測試：用假的網頁環境執行 site/main.js（不開瀏覽器）。
// 畫圖的部分換成什麼都不做的假函式，只看規則：點一下射一發、雙鍵、暫停繼續、兩個分頁的最高分。
// 執行：node --test test/main.check.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const G = require(path.join(__dirname, '..', 'site', 'game-core.js'));
const MAIN = fs.readFileSync(path.join(__dirname, '..', 'site', 'main.js'), 'utf8');

function listeners() {
  const map = {};
  return {
    addEventListener: (type, fn) => (map[type] = map[type] || []).push(fn),
    emit: (type, ev = {}) => (map[type] || []).forEach((fn) => fn({ preventDefault() {}, ...ev })),
  };
}

// 開一個「分頁」。storage 可以讓兩個分頁共用，模擬同一個瀏覽器。
function boot(storage = new Map()) {
  let now = 1000;
  let rafCb = null;
  const noop = () => {};
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => ((t[k] = v), true) });
  const classes = () => {
    const set = new Set();
    return { set, add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c), toggle: (c, on) => (on ?? !set.has(c)) ? set.add(c) : set.delete(c) };
  };
  const el = (extra = {}) => ({ hidden: false, textContent: '', style: { setProperty: noop }, classList: classes(), ...listeners(), ...extra });
  const screens = { title: el(), paused: el(), over: el() };
  const bests = [el(), el()];
  const score = el();
  const isNew = el();
  const canvas = el({ getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 480 }) });
  const stage = el();
  const extras = { stick: el(), knob: el(), pauseBtn: el() };
  const doc = {
    hidden: false,
    ...listeners(),
    documentElement: { classList: classes() },
    getElementById: (id) => ({ stage, game: canvas, ...screens, ...extras })[id],
    querySelectorAll: () => bests,
    querySelector: (sel) => (sel === '[data-score]' ? score : isNew),
  };
  const Sprites = new Proxy({ THEMES: { day: {} }, mixTheme: () => ({}), loadFont: () => Promise.resolve(true) }, { get: (t, k) => (k in t ? t[k] : noop) });
  const win = {
    ...listeners(),
    innerWidth: 720,
    innerHeight: 480,
    GameCore: G,
    Sprites,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
  };
  const sandbox = {
    window: win,
    document: doc,
    location: { search: '?seed=5' },
    localStorage: win.localStorage,
    performance: { now: () => now },
    requestAnimationFrame: (cb) => (rafCb = cb),
    URLSearchParams,
    console,
  };
  vm.runInNewContext(MAIN, sandbox);
  const tab = {
    win,
    doc,
    stage,
    extras,
    bests,
    isNew,
    get api() {
      return win.__drone;
    },
    // 讓時間前進 ms 毫秒，跑一幀
    frame(ms) {
      now += ms;
      const cb = rafCb;
      rafCb = null;
      if (cb) cb(now);
    },
    wait(ms) {
      now += ms;
    },
    key: (type, code) => win.emit(type, { code, repeat: false }),
    // 手指：id 是第幾根手指，(x, y) 是螢幕座標（畫面 720×480，遊戲放大 3 倍）
    touch(type, id, x, y, target = null) {
      const t = { identifier: id, clientX: x, clientY: y };
      win.emit(type, { changedTouches: [t], target: target || { closest: () => null } });
    },
    // 在遊戲畫面座標 (x, y) 按下或放開左鍵
    mouse(type, x = 120, y = 80) {
      const ev = { button: 0, clientX: x * 3, clientY: y * 3 };
      if (type === 'mouseup') win.emit('mouseup', ev);
      else stage.emit(type, ev);
    },
  };
  return tab;
}

async function started(storage) {
  const t = boot(storage);
  await new Promise((r) => setImmediate(r)); // 等字型（假的）載入，開始跑畫面
  t.frame(16);
  t.key('keydown', 'Space'); // 開始
  t.key('keyup', 'Space');
  const g = t.api.game;
  g.nextSmokerAt = Infinity;
  g.nextObstacleAt = Infinity;
  g.nextBirdIn = Infinity;
  t.frame(16);
  t.frame(17);
  return t;
}

test('C4 很快點一下（按下和放開都在兩次更新之間）也會射出一發，方向照點下去的位置', async () => {
  const t = await started();
  const g = t.api.game;
  const d = g.drone;
  t.mouse('mousedown', 200, 20);
  t.mouse('mouseup', 200, 20);
  t.mouse('mousemove', 10, 150); // 射出去之前滑鼠移走了
  t.frame(17);
  assert.equal(g.waters.length, 1, '要射出一發');
  const w = g.waters[0];
  assert.ok(w.vx > 0 && w.vy < 0, '往右上（點下去的位置），不是往滑鼠後來的位置');
  assert.ok(200 > d.x);
});

test('C4 很快點兩下，兩發都會射出去，各自照點下去的方向', async () => {
  const t = await started();
  const g = t.api.game;
  t.mouse('mousedown', 230, 10);
  t.mouse('mouseup', 230, 10);
  t.mouse('mousedown', 0, 10);
  t.mouse('mouseup', 0, 10);
  for (let i = 0; i < 7; i++) t.frame(17); // 第二發要等射速冷卻（1/12 秒）
  const dirs = g.waters.map((w) => Math.sign(w.vx));
  assert.deepEqual(dirs, [1, -1]);
});

test('C1 同時按 W 和 ↑，放開 W 還會繼續往上', async () => {
  const t = await started();
  const g = t.api.game;
  g.drone.y = 100;
  t.key('keydown', 'KeyW');
  t.key('keydown', 'ArrowUp');
  t.key('keyup', 'KeyW');
  const y = g.drone.y;
  for (let i = 0; i < 10; i++) t.frame(17);
  assert.ok(g.drone.y < y - 10, '要繼續往上');
  t.key('keyup', 'ArrowUp');
  const y2 = g.drone.y;
  t.frame(17);
  assert.equal(g.drone.y, y2, '兩個都放開就停');
});

test('K3、C7 暫停很久再繼續，不會一下子補跑', async () => {
  const t = await started();
  const g = t.api.game;
  t.key('keydown', 'KeyP');
  t.frame(17);
  t.wait(10000); // 暫停 10 秒（分頁在背景，沒有畫面更新）
  t.key('keydown', 'KeyP'); // 繼續
  const time = g.time;
  t.frame(1);
  assert.ok(g.time - time < 0.02, '繼續後第一幀最多跑 1 步：' + (g.time - time));
});

test('S2 另一個分頁已經存了比較高的分數，這一頁低分結束不會蓋掉，也不顯示新紀錄', async () => {
  const storage = new Map();
  const t = await started(storage);
  storage.set('smoke-patrol-best', '500'); // 另一個分頁在這一頁開始後才破紀錄
  const g = t.api.game;
  g.score = 100;
  g.hp = 1;
  g.inv = 0;
  g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 });
  g.drone.y = 80;
  for (let i = 0; i < 200; i++) t.frame(17);
  assert.equal(t.api.mode, 'over');
  assert.equal(storage.get('smoke-patrol-best'), '500');
  assert.equal(t.isNew.hidden, true, '不是新紀錄');
  assert.equal(t.api.best, 500);
});

test('S2 別的分頁破紀錄時，這一頁顯示的最高分跟著更新', async () => {
  const storage = new Map();
  const t = boot(storage);
  await new Promise((r) => setImmediate(r));
  storage.set('smoke-patrol-best', '800');
  t.win.emit('storage', { key: 'smoke-patrol-best' });
  assert.equal(t.bests[0].textContent, 800);
});

test('S2 自己破紀錄會存起來', async () => {
  const storage = new Map();
  const t = await started(storage);
  const g = t.api.game;
  g.score = 300;
  g.hp = 1;
  g.inv = 0;
  g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 });
  g.drone.y = 80;
  for (let i = 0; i < 200; i++) t.frame(17);
  assert.equal(storage.get('smoke-patrol-best'), '300');
  assert.equal(t.isNew.hidden, false, '顯示新紀錄');
});

// ---------- 手機、平板（R） ----------
async function startedByTouch() {
  const t = boot();
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  t.touch('touchstart', 0, 400, 100); // 點一下開始
  t.touch('touchend', 0, 400, 100);
  assert.equal(t.api.mode, 'play', '點一下開始');
  assert.ok(t.doc.documentElement.classList.contains('touch'), '換成觸控的說明');
  const g = t.api.game;
  g.nextSmokerAt = Infinity;
  g.nextObstacleAt = Infinity;
  g.nextBirdIn = Infinity;
  t.frame(16);
  t.frame(17);
  return t;
}

test('R1、R4 點一下開始，開始的那一下不會射水', async () => {
  const t = await startedByTouch();
  assert.equal(t.api.game.waters.length, 0);
});

test('R2 左下按住往右上拖：往右上飛；拖一半速度一半；放開就停', async () => {
  const t = await startedByTouch();
  const d = t.api.game.drone;
  d.x = 60;
  d.y = 60;
  t.touch('touchstart', 1, 100, 400); // 左下區域
  assert.ok(t.extras.stick.classList.contains('on'), '搖桿出現');
  t.touch('touchmove', 1, 140, 360); // 往右上推到底
  for (let i = 0; i < 10; i++) t.frame(17);
  assert.ok(d.x > 64 && d.y < 56, '往右上飛');
  const x1 = d.x;
  t.touch('touchmove', 1, 120, 400); // 往右推一半
  t.frame(17);
  t.frame(17);
  const half = d.x - x1;
  assert.ok(Math.abs(half - 0.5 * G.C.droneSpeed * 2 * (1 / 60)) < 0.6, '一半速度：' + half.toFixed(2));
  t.touch('touchend', 1, 120, 400);
  assert.ok(!t.extras.stick.classList.contains('on'), '搖桿收起來');
  const x2 = d.x;
  t.frame(17);
  assert.equal(d.x, x2, '放開就停');
});

test('R3 搖桿以外的地方按下：往手指的位置射水，按住連射，手指移動瞄準跟著移動', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 60;
  g.drone.y = 60;
  t.touch('touchstart', 2, 600, 60); // 右上（遊戲座標 200, 20）
  t.frame(17);
  assert.equal(g.waters.length, 1, '馬上射一發');
  assert.ok(g.waters[0].vx > 0 && g.waters[0].vy < 0, '往右上');
  for (let i = 0; i < 12; i++) t.frame(17);
  assert.ok(g.waters.length >= 3, '按住連射');
  t.touch('touchmove', 2, 600, 330); // 手指移到右下（遊戲座標 200, 110）
  for (let i = 0; i < 6; i++) t.frame(17);
  const last = g.waters[g.waters.length - 1];
  assert.ok(last.vy > 0, '最新的一發往右下');
  t.touch('touchend', 2, 600, 330);
  const before = new Set(g.waters);
  for (let i = 0; i < 12; i++) t.frame(17);
  assert.ok(g.waters.every((w) => before.has(w)), '放開後不再射');
});

test('R2、R3 一手移動、一手射水可以同時', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 60;
  g.drone.y = 60;
  t.touch('touchstart', 1, 100, 400);
  t.touch('touchmove', 1, 100, 360); // 往上
  t.touch('touchstart', 2, 600, 200); // 射水
  for (let i = 0; i < 10; i++) t.frame(17);
  assert.ok(g.drone.y < 56, '一邊往上飛');
  assert.ok(g.waters.length >= 2, '一邊射水');
});

test('R4 右上暫停鈕可以暫停，點一下繼續；暫停時放開所有手指', async () => {
  const t = await startedByTouch();
  t.touch('touchstart', 1, 100, 400);
  t.touch('touchstart', 3, 700, 10, { closest: () => t.extras.pauseBtn }); // 按在暫停鈕上：交給按鈕處理
  t.extras.pauseBtn.emit('click');
  assert.equal(t.api.mode, 'paused');
  assert.ok(!t.extras.stick.classList.contains('on'), '搖桿收起來');
  t.touch('touchstart', 4, 400, 200);
  assert.equal(t.api.mode, 'play', '點一下繼續');
  t.touch('touchend', 4, 400, 200);
  t.frame(17);
  t.frame(17);
  assert.equal(t.api.game.waters.length, 0, '繼續的那一下不會射水');
});

test('R2、R3 左上不是搖桿，按下去是射水', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 120;
  g.drone.y = 60;
  t.touch('touchstart', 1, 100, 100); // 左邊、上半部
  t.frame(17);
  assert.ok(!t.extras.stick.classList.contains('on'), '沒有出現搖桿');
  assert.equal(g.waters.length, 1, '往那裡射水');
  assert.ok(g.waters[0].vx < 0, '往左');
});

test('R3 很快點一下（按下和放開都在兩次更新之間）也會射出一發', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  t.touch('touchstart', 2, 600, 60);
  t.touch('touchend', 2, 600, 60);
  t.frame(17);
  assert.equal(g.waters.length, 1);
});
