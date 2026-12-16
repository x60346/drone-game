'use strict';
// 操作和最高分的自動測試：用假的網頁環境執行 site/main.js（不開瀏覽器）。
// 畫圖的部分換成什麼都不做的假函式，只看規則：點一下射一發、雙鍵、暫停繼續、兩個分頁的最高分。
// 執行：node --test test/main.check.js
const test = require('node:test');
test.afterEach(() => { G.C.weapon = START_WEAPON; }); // 第一次玩（辣椒醬還沒解鎖）會換回水槍，每個測試完都換回來
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const G = require(path.join(__dirname, '..', 'site', 'game-core.js'));
// 兩種武器都要測：WEAPON=chili node --test test/main.check.js（沒寫就是水槍）
if (process.env.WEAPON) G.C.weapon = process.env.WEAPON;
const START_WEAPON = G.C.weapon;
// 12-10：被抓、通關的報紙標題兩種武器不同
const HEAD = START_WEAPON === 'banana'
  ? { 'ㄅ': '香蕉皮怪客滑出無菸街道', 'ㄆ': '神秘無人機天降香蕉皮', 'ㄇ': '神秘無人機亂丟香蕉皮', low: '街頭驚現大量香蕉皮？', busted: '警察逮捕香蕉皮怪客', lowSub: /清潔隊/ }
  : START_WEAPON === 'chili'
  ? { 'ㄅ': '辣椒醬怪客辣出無菸街道', 'ㄆ': '神秘無人機辣翻街頭', 'ㄇ': '神秘無人機灑辣椒醬', low: '街頭驚現神秘辣椒醬？', busted: '警察逮捕辣椒醬怪客', lowSub: /紅紅的/ }
  : { 'ㄅ': '神秘怪客造就無菸街道', 'ㄆ': '神秘無人機夜巡街頭', 'ㄇ': '神秘無人機出沒街頭', low: '神秘無人機路過？', busted: '警察逮捕惡作劇慣犯', lowSub: /雀躍/ };
const BEST = START_WEAPON === 'chili' ? 'smoke-patrol-best-chili' : START_WEAPON === 'banana' ? 'smoke-patrol-best-banana' : 'smoke-patrol-best-smog'; // 兩種武器的最高分分開存
const MAIN = fs.readFileSync(path.join(__dirname, '..', 'site', 'main.js'), 'utf8');

function listeners() {
  const map = {};
  return {
    addEventListener: (type, fn) => (map[type] = map[type] || []).push(fn),
    emit: (type, ev = {}) => (map[type] || []).forEach((fn) => fn({ preventDefault() {}, ...ev })),
  };
}

// 開一個「分頁」。storage 可以讓兩個分頁共用，模擬同一個瀏覽器。
// fresh：第一次玩（還沒看過教學、辣椒醬還沒解鎖）。其他測試預設已經看過教學、玩過一次（辣椒醬解鎖了）。
function boot(storage = new Map(), fresh = false, search = '?seed=5') {
  if (!fresh && !storage.has('smoke-patrol-tutorial')) storage.set('smoke-patrol-tutorial', '1');
  if (!fresh && !storage.has('smoke-patrol-played')) storage.set('smoke-patrol-played', '1');
  if (!fresh && !storage.has('smoke-patrol-cleared')) storage.set('smoke-patrol-cleared', '1'); // 預設三種武器都解鎖了
  if (!fresh && !storage.has('smoke-patrol-best-reset-1214')) storage.set('smoke-patrol-best-reset-1214', '1'); // 舊最高分已清過
  let now = 1000;
  let rafCb = null;
  const noop = () => {};
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => ((t[k] = v), true) });
  const classes = () => {
    const set = new Set();
    return { set, add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c), toggle: (c, on) => (on ?? !set.has(c)) ? set.add(c) : set.delete(c) };
  };
  const el = (extra = {}) => ({ hidden: false, textContent: '', style: { setProperty: noop }, classList: classes(), ...listeners(), kids: [],
    append(...c) { this.kids.push(...c); }, appendChild(c) { this.kids.push(c); }, replaceChildren() { this.kids = []; }, ...extra });
  const screens = { title: el(), paused: el(), over: el(), tutorial: el(), unlock: el() };
  // 換武器（12-10）：封面是無人機兩邊的 ＜ ＞，報紙上一排三個圖示
  const wpns = ['water', 'chili', 'banana'].map((weapon) => el({ dataset: { weapon } }));
  const bests = [el(), el()];
  const score = el();
  const isNew = el();
  const others = {}; // 報紙、教學上的其他文字
  const canvas = el({ getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 480 }) });
  const stage = el();
  const extras = { stick: el(), knob: el(), aimStick: el(), aimKnob: el(), pauseBtn: el(), howBtn: el(), muteBtn: el(), wpnPrev: el(), wpnNext: el(), dexBtn: el(), overDexBtn: el(), pauseDexBtn: el(), dexClose: el() };
  const doc = {
    hidden: false,
    ...listeners(),
    documentElement: { classList: classes() },
    getElementById: (id) => ({ stage, game: canvas, ...screens, ...extras })[id],
    createElement: () => el(),
    querySelectorAll: (sel) => (sel === '[data-best]' ? bests : sel === '[data-weapon]' ? wpns : [(others[sel] = others[sel] || el())]),
    querySelector: (sel) => (sel === '[data-score]' ? score : sel === '[data-new]' ? isNew : (others[sel] = others[sel] || el())),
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
      removeItem: (k) => storage.delete(k),
    },
  };
  const urlBox = {}; // 網址被換成什麼（?reset 之後）
  const sandbox = {
    window: win,
    document: doc,
    location: { search, pathname: '/site/' },
    history: { replaceState: (a, b, url) => (urlBox.url = url) },
    localStorage: win.localStorage,
    performance: { now: () => now },
    requestAnimationFrame: (cb) => (rafCb = cb),
    URLSearchParams,
    console,
  };
  vm.runInNewContext(MAIN, sandbox);
  const tab = {
    urlBox,
    win,
    doc,
    stage,
    extras,
    screens,
    wpns,
    // 點報紙上的武器圖示
    pick(weapon) {
      wpns.find((b) => b.dataset.weapon === weapon).emit('click');
    },
    btn: (weapon) => wpns.find((b) => b.dataset.weapon === weapon),
    // 封面無人機兩邊的 ＜ ＞
    next: () => extras.wpnNext.emit('click'),
    prev: () => extras.wpnPrev.emit('click'),
    bests,
    isNew,
    score,
    others,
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

test('C4 很快點一下（按下和放開都在兩次更新之間）也會射出一發，方向照點下去的位置', { skip: START_WEAPON === 'banana' && '香蕉皮只往正下方掉，不看方向' }, async () => {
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

test('C4 很快點兩下，兩發都會射出去，各自照點下去的方向', { skip: START_WEAPON === 'banana' && '香蕉皮只往正下方掉，不看方向' }, async () => {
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
  storage.set(BEST, '80'); // 另一個分頁在這一頁開始後才破紀錄
  const g = t.api.game;
  g.time = G.C.clearAt / 2; // 撐了一半、沒漏人：墜毀後空氣品質 50%
  g.hp = 1;
  g.inv = 0;
  g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 });
  g.drone.y = 80;
  for (let i = 0; i < 200; i++) t.frame(17);
  assert.equal(t.api.mode, 'over');
  assert.equal(storage.get(BEST), '80');
  assert.equal(t.isNew.hidden, true, '不是新紀錄');
  assert.equal(t.api.best, 80);
});

test('S2 別的分頁破紀錄時，這一頁顯示的最高分跟著更新', async () => {
  const storage = new Map();
  const t = boot(storage);
  await new Promise((r) => setImmediate(r));
  storage.set(BEST, '80');
  t.win.emit('storage', { key: BEST });
  assert.equal(String(t.bests[0].textContent), '80%');
});

test('S2 自己破紀錄會存起來', async () => {
  const storage = new Map();
  const t = await started(storage);
  const g = t.api.game;
  assert.ok(g.total > 20, '開局算好這一局的人數');
  g.total = 10;
  g.stats.hit = 5;
  g.hp = 1;
  g.inv = 0;
  g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 });
  g.drone.y = 80;
  for (let i = 0; i < 200; i++) t.frame(17);
  assert.equal(storage.get(BEST), '50', '噴到 5／10');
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

// 推瞄準搖桿：從 (x, y) 按下，往 deg 度的方向推到底（0 度是右，90 度是下）
function pushAim(t, id, x, y, deg) {
  t.touch('touchstart', id, x, y);
  const r = (deg * Math.PI) / 180;
  t.touch('touchmove', id, x + 40 * Math.cos(r), y + 40 * Math.sin(r));
}
const angle = (w) => (assert.ok(w, '有射出水'), (Math.atan2(w.vy, w.vx) * 180) / Math.PI);

test('R3 右半邊按住拖是瞄準搖桿：往哪推就往那個方向射，按住連射，放開就停', async (ctx) => {
  G.C.weapon = 'water'; // 搖桿方向的規則用水槍測（辣椒醬會往下掉，射出的角度另外算，見 rules.check.js）
  ctx.after(() => { G.C.weapon = START_WEAPON; });
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 60;
  g.drone.y = 60;
  pushAim(t, 2, 600, 240, -45); // 往右上推
  assert.ok(t.extras.aimStick.classList.contains('on'), '瞄準搖桿出現');
  for (let i = 0; i < 2; i++) t.frame(17);
  const first = g.waters[g.waters.length - 1];
  assert.ok(Math.abs(angle(first) + 45) < 3, '往右上射：' + angle(first).toFixed(1));
  for (let i = 0; i < 12; i++) t.frame(17);
  assert.ok(g.waters.length >= 3, '按住連射');
  t.touch('touchmove', 2, 600, 280); // 改成往下推
  for (let i = 0; i < 6; i++) t.frame(17);
  const last = g.waters[g.waters.length - 1];
  assert.ok(Math.abs(angle(last) - 90) < 3, '最新的一發往下：' + angle(last).toFixed(1));
  t.touch('touchend', 2, 600, 280);
  assert.ok(!t.extras.aimStick.classList.contains('on'), '瞄準搖桿收起來');
  const before = new Set(g.waters);
  for (let i = 0; i < 12; i++) t.frame(17);
  assert.ok(g.waters.every((w) => before.has(w)), '放開後不再射');
});

test('R3 只按一下沒有推：照上一次的方向射一發（還沒推過是往右下）；按著還沒推不會射', async (ctx) => {
  G.C.weapon = 'water'; // 搖桿方向的規則用水槍測（辣椒醬會往下掉，射出的角度另外算，見 rules.check.js）
  ctx.after(() => { G.C.weapon = START_WEAPON; });
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 60;
  g.drone.y = 60;
  t.touch('touchstart', 2, 600, 240);
  for (let i = 0; i < 6; i++) t.frame(17);
  assert.equal(g.waters.length, 0, '按著還沒推，不射');
  t.touch('touchend', 2, 600, 240);
  t.frame(17);
  const a = angle(g.waters[0]);
  assert.ok(a > 20 && a < 45, '往右下：' + a.toFixed(1));
  t.touch('touchstart', 2, 600, 240);
  t.touch('touchmove', 2, 560, 240); // 往左推
  t.touch('touchend', 2, 560, 240);
  for (let i = 0; i < 6; i++) t.frame(17);
  const n = g.waters.length;
  t.touch('touchstart', 3, 650, 100); // 只按一下，沒有推
  t.touch('touchend', 3, 650, 100);
  t.frame(17);
  assert.equal(g.waters.length, n + 1, '射出一發');
  assert.ok(Math.abs(Math.abs(angle(g.waters[n])) - 180) < 3, '照上一次的方向（往左）');
});

test('R3 輔助瞄準：方向差一點點會自動對準那個人（連他走的方向一起算），差太多就不會', async (ctx) => {
  G.C.weapon = 'water'; // 搖桿方向的規則用水槍測（辣椒醬會往下掉，射出的角度另外算，見 rules.check.js）
  ctx.after(() => { G.C.weapon = START_WEAPON; });
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 40;
  g.drone.y = 60;
  const p = { kind: 'smoker', x: 150, y: G.LANES[1] - 20, h: 20, lane: 1, move: 'stand', walk: 0, state: 'smoking', age: 0, ringIn: Infinity };
  g.smokers.push(p);
  t.frame(17);
  t.frame(17); // 先看他怎麼移動
  // 往他現在的位置偏 9 度推：沒有輔助會射到別的地方；他還會往左走，所以還要算提前量
  const d = g.drone;
  const now = (Math.atan2(p.y + p.h / 2 - (d.y + G.C.droneH - 2), p.x + 4 - (d.x + G.C.droneW / 2)) * 180) / Math.PI;
  pushAim(t, 2, 600, 240, now - 9);
  t.frame(17);
  t.touch('touchend', 2, 600, 240);
  for (let i = 0; i < 40; i++) t.frame(17);
  assert.equal(g.score, 100, '自動對準，噴中');
  // 差太多（往 70 度推）：照推的方向射，不會對準
  g.smokers.push({ ...p, x: 150, state: 'smoking' });
  t.frame(17);
  t.frame(17);
  pushAim(t, 3, 600, 240, 70);
  t.frame(17);
  t.touch('touchend', 3, 600, 240);
  const w = g.waters[g.waters.length - 1];
  assert.ok(Math.abs(angle(w) - 70) < 1, '照推的方向：' + angle(w).toFixed(1));
});

test('R2、R3 一手移動、一手射水可以同時', { skip: START_WEAPON === 'banana' && '香蕉皮只往正下方掉，不看方向' }, async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 60;
  g.drone.y = 60;
  t.touch('touchstart', 1, 100, 400);
  t.touch('touchmove', 1, 100, 360); // 往上
  pushAim(t, 2, 600, 200, 0); // 往右射水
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

test('R2、R3 左半邊哪裡按都是移動搖桿（上面也可以），右半邊哪裡按都是瞄準搖桿', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  g.drone.x = 120;
  g.drone.y = 60;
  t.touch('touchstart', 1, 300, 60); // 左半邊、最上面
  t.frame(17);
  assert.ok(t.extras.stick.classList.contains('on'), '出現移動搖桿');
  assert.equal(g.waters.length, 0, '不會射水');
  pushAim(t, 2, 400, 440, 0); // 右半邊、最下面
  t.frame(17);
  assert.ok(t.extras.aimStick.classList.contains('on'), '出現瞄準搖桿');
  assert.equal(g.waters.length, 1, '射水');
});

test('R3 很快點一下（按下和放開都在兩次更新之間）也會射出一發', async () => {
  const t = await startedByTouch();
  const g = t.api.game;
  t.touch('touchstart', 2, 600, 60);
  t.touch('touchend', 2, 600, 60);
  t.frame(17);
  assert.equal(g.waters.length, 1);
});

// ---------- 教學（B）和報紙結算（E） ----------
test('B1 第一次開始先看三張教學，看完才開始玩；看過之後直接開始', async () => {
  const storage = new Map();
  const t = boot(storage, true);
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'tutorial');
  assert.equal(t.others['[data-tut-title]'].textContent, '1／3　操作方式');
  t.key('keydown', 'Space');
  t.touch('touchstart', 5, 400, 200); // 手機點一下也可以翻頁
  t.touch('touchend', 5, 400, 200);
  assert.equal(t.api.mode, 'tutorial');
  assert.equal(t.others['[data-tut-next]'].textContent, '點一下開始玩');
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'play');
  assert.equal(storage.get('smoke-patrol-tutorial'), '1');
  const t2 = boot(storage, true);
  await new Promise((r) => setImmediate(r));
  t2.frame(16);
  t2.key('keydown', 'Space');
  assert.equal(t2.api.mode, 'play', '看過就直接開始');
});

test('B1 開始畫面的「怎麼玩」可以再看一次教學，看完回到開始畫面', async () => {
  const t = boot();
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  t.extras.howBtn.emit('click');
  assert.equal(t.api.mode, 'tutorial');
  for (let i = 0; i < 3; i++) t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'title');
});

async function endGame(t, setup) {
  const g = t.api.game;
  setup(g);
  for (let i = 0; i < 400 && t.api.mode !== 'over'; i++) t.frame(17);
  assert.equal(t.api.mode, 'over');
  return g;
}

test('E5 撞樹墜毀：報紙標題照撞到的東西，寫出分數、成功懲戒／總數、誤傷數', async () => {
  const storage = new Map();
  const t = await started(storage);
  const g = await endGame(t, (g) => {
    g.time = G.C.clearAt / 2;
    g.missedN = 2;
    g.total = 10;
    g.stats = { seen: 5, hit: 3, oops: 1 };
    g.hp = 1;
    g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 });
    g.drone.y = 80;
  });
  assert.deepEqual(g.ending, { kind: 'crash', cause: 'tree' });
  assert.equal(t.others['[data-headline]'].textContent.replace(/\n/g, ''), '行道樹結出怪果實');
  assert.equal((t.others['[data-hits]'] || {}).textContent, '3／10', '噴到／這一局的人數');
  assert.equal(t.others['[data-oops]'].textContent, 1);
  assert.equal(t.isNew.hidden, false, '新高分');
  assert.equal(t.score.textContent, '30%', '噴到 3／10（12-13）');
  assert.equal((t.others['[data-grade]'] || {}).textContent, 'ㄈ', '15～39 是 ㄈ');
});

test('E5 通關：報紙寫通關標題；全部噴到是空氣品質 100%、ㄅ級分、號外；破紀錄會存起來', async () => {
  const storage = new Map();
  const t = await started(storage);
  await endGame(t, (g) => {
    g.time = G.C.clearAt - 0.1;
    g.hp = 3;
    g.stats.hit = g.total; // 全部噴到
  });
  assert.equal(storage.get(BEST), '100');
  assert.equal(t.others['[data-headline]'].textContent.replace(/\n/g, ''), HEAD['ㄅ']);
  assert.equal(t.score.textContent, '100%');
  assert.equal((t.others['[data-grade]'] || {}).textContent, 'ㄅ');
  assert.equal((t.others['[data-page]'] || {}).textContent, '號外！');
});

test('E5 被抓：報紙寫被抓的標題；報紙拍下去（1.3 秒）之前點了不會馬上重來', async () => {
  const t = await started();
  await endGame(t, (g) => {
    g.mode = 'busted';
    g.ending = { kind: 'busted' };
  });
  assert.equal(t.others['[data-headline]'].textContent.replace(/\n/g, ''), HEAD.busted);
  t.wait(1200);
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'over', '還在看報紙');
  t.wait(200);
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'play');
});

test('ㄅ級分：空氣品質 90% 以上是 ㄅ級分、登號外；89% 是 ㄆ級分、頭版', async () => {
  const t = await started();
  const g = t.api.game;
  g.smog = 10;
  t.api.paper({ kind: 'clear' });
  assert.equal((t.others['[data-grade]'] || {}).textContent, 'ㄅ');
  assert.equal((t.others['[data-page]'] || {}).textContent, '號外！');
  g.smog = 11;
  t.api.paper({ kind: 'clear' });
  assert.equal((t.others['[data-grade]'] || {}).textContent, 'ㄆ');
  assert.equal((t.others['[data-page]'] || {}).textContent, 'A1 頭版');
});

test('12-09 通關的報紙標題看級分：ㄅ造就無菸街道、ㄆ夜巡街頭、ㄇ出沒街頭、ㄈ以下路過？', async () => {
  const t = await started();
  const g = t.api.game;
  const head = () => t.others['[data-headline]'].textContent.replace(/\n/g, '');
  const sub = () => (t.others['[data-sub]'] || {}).textContent;
  for (const [smog, want] of [[10, HEAD['ㄅ']], [11, HEAD['ㄆ']], [30, HEAD['ㄆ']], [31, HEAD['ㄇ']], [60, HEAD['ㄇ']], [61, HEAD.low], [95, HEAD.low]]) {
    g.smog = smog;
    t.api.paper({ kind: 'clear' });
    assert.equal(head(), want, `空氣品質 ${100 - smog}%`);
  }
  assert.match(sub(), HEAD.lowSub);
  g.smog = 50;
  t.api.paper({ kind: 'crash', cause: 'tree' });
  assert.equal(head(), '行道樹結出怪果實', '墜毀不看級分');
});

test('B 報紙版面看空氣品質：寫出登在哪一版、還差幾 % 上更大的版、最高連擊', async () => {
  const t = await started();
  await endGame(t, (g) => {
    g.smog = 50;
    g.stats = { seen: 20, hit: 12, oops: 6, maxCombo: 7 };
    g.mode = 'busted';
    g.ending = { kind: 'busted' };
  });
  assert.equal((t.others['[data-page]'] || {}).textContent, 'A8 社會版');
  assert.equal(t.others['[data-goal]'].hidden, false);
  assert.equal(t.others['[data-goal]'].textContent, '再 20% 就能登上頭版');
  assert.equal((t.others['[data-combo]'] || {}).textContent, 7);
});

test('12-10 封面無人機兩邊的 ＜ ＞ 換武器：記住上次選的，最高分分開記', async () => {
  const storage = new Map([['smoke-patrol-best-smog', '74'], ['smoke-patrol-best-chili', '30'], ['smoke-patrol-best-banana', '12']]);
  G.C.weapon = 'water';
  const t = boot(storage);
  assert.ok(t.btn('water').classList.contains('on'), '沒選過就是水槍');
  assert.equal(t.bests[0].textContent, '74%');
  assert.equal(t.others['[data-verb]'].textContent, '射水');
  t.next();
  assert.equal(G.C.weapon, 'chili', '＞：下一台是辣椒醬');
  assert.ok(t.btn('chili').classList.contains('on') && !t.btn('water').classList.contains('on'), '報紙上的圖示也一起換');
  assert.equal(storage.get('smoke-patrol-weapon'), 'chili', '記住選了辣椒醬');
  assert.equal(t.bests[0].textContent, '30%', '顯示辣椒醬自己的最高分');
  assert.equal(t.others['[data-verb]'].textContent, '噴辣椒醬');
  assert.equal(t.others['[data-ad]'].textContent, '不怕辣');
  assert.equal(t.api.mode, 'title', '按 ＜ ＞ 不會開始遊戲');
  t.next();
  assert.equal(G.C.weapon, 'banana', '再下一台是香蕉皮');
  assert.equal(t.bests[0].textContent, '12%');
  assert.equal(t.others['[data-verb]'].textContent, '丟香蕉皮');
  assert.equal(t.others['[data-ad]'].textContent, '不怕滑');
  t.next();
  assert.equal(G.C.weapon, 'water', '最後一台再按 ＞ 回到水槍');
  t.prev();
  assert.equal(G.C.weapon, 'banana', '＜ 往回');
  t.key('keydown', 'ArrowLeft');
  assert.equal(G.C.weapon, 'chili', '鍵盤左右鍵也能換');
  G.C.weapon = 'water';
  const t2 = boot(storage); // 下次打開
  assert.equal(G.C.weapon, 'chili', '下次打開還是辣椒醬');
  t2.prev();
  assert.equal(G.C.weapon, 'water');
  assert.equal(t2.bests[0].textContent, '74%', '換回水槍，水槍的 74% 還在');
  assert.equal(storage.get('smoke-patrol-best-smog'), '74');
});

test('12-10 辣椒醬、香蕉皮的被抓、通關報紙和水槍不一樣；墜毀的報紙都一樣', async () => {
  G.C.weapon = 'water';
  const t = boot(new Map());
  const g = t.api.game;
  const read = (ending, smog) => {
    g.smog = smog;
    t.api.paper(ending);
    return t.others['[data-headline]'].textContent.replace(/\n/g, '') + '／' + t.others['[data-sub]'].textContent;
  };
  const cases = [[{ kind: 'busted' }, 50], [{ kind: 'clear' }, 5], [{ kind: 'clear' }, 20], [{ kind: 'clear' }, 50], [{ kind: 'clear' }, 80], [{ kind: 'crash', cause: 'tree' }, 50]];
  const water = cases.map(([e, s]) => read(e, s));
  t.pick('chili'); // 報紙上的圖示也能換
  assert.equal(G.C.weapon, 'chili');
  const chili = cases.map(([e, s]) => read(e, s));
  t.pick('banana');
  assert.equal(G.C.weapon, 'banana');
  const banana = cases.map(([e, s]) => read(e, s));
  for (let i = 0; i < 5; i++) {
    assert.notEqual(chili[i], water[i], `第 ${i + 1} 種結局要不一樣`);
    assert.match(chili[i], /辣/, `辣椒醬的報紙要寫到辣：${chili[i]}`);
    assert.doesNotMatch(chili[i], /淋|落湯雞|下雨/, `辣椒醬的報紙不寫水：${chili[i]}`);
    assert.match(banana[i], /香蕉|滑|地上/, `香蕉皮的報紙要寫到香蕉皮：${banana[i]}`);
    assert.doesNotMatch(banana[i], /淋|落湯雞|下雨|辣/, `香蕉皮的報紙不寫水、辣：${banana[i]}`);
  }
  assert.match(chili[0], /^警察逮捕辣椒醬怪客／/);
  assert.match(banana[0], /^警察逮捕香蕉皮怪客／/);
  assert.equal(chili[5], water[5], '墜毀一樣');
  assert.equal(banana[5], water[5], '墜毀一樣');
});

// 12-10：解鎖。辣椒醬玩過一次（墜毀、被抓、通關都算）才解鎖，香蕉皮通關一次才解鎖
// 圖鑑卡片上的字：[名字, 第一行, 第二行]
const dexCards = (t) => t.others['[data-dex-list]'].kids.map((c) => c.kids[1].kids.map((k) => k.textContent));

test('12-16 圖鑑：一局結束記下遇到的，報紙寫新增幾種；同樣的再遇到不算新的', async () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-played', '1']]);
  G.C.weapon = 'water';
  const t = await playOnce(storage, 'crash'); // 撞到行道樹
  const d = JSON.parse(storage.get('smoke-patrol-dex'));
  assert.equal(d.seen.tree, 1, '看過行道樹');
  assert.equal(d.hit.tree, 1, '撞過行道樹');
  const n = Object.keys(d.seen).length;
  assert.equal(t.others['[data-dexnew]'].hidden, false);
  assert.equal(t.others['[data-dexnew]'].textContent, `圖鑑新增 ${n} 種`);
  const t2 = await playOnce(storage, 'crash');
  assert.equal(t2.others['[data-dexnew]'].hidden, true, '都看過了，報紙不寫');
});

test('12-16 圖鑑：遇到過才寫名字；抽菸的人噴中、障礙物撞到才寫第二行；路人、武器遇到就寫', async () => {
  const storage = new Map([['smoke-patrol-dex', JSON.stringify({ seen: { office: 1, uncle: 1, student: 1, tree: 1, light: 1 }, hit: { uncle: 1, tree: 1 } })]]);
  G.C.weapon = 'water';
  const t = boot(storage);
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  storage.delete('smoke-patrol-played'); // 辣椒醬還沒解鎖
  storage.delete('smoke-patrol-cleared');
  t.api.dex();
  assert.equal(t.api.mode, 'dex');
  assert.equal(t.others['[data-dex-count]'].textContent, '6／23', '5 種＋水槍');
  let cards = dexCards(t);
  assert.deepEqual(cards[0], ['上班族', '邊走邊滑手機，看到訊息會停下來', '噴中後才知道']);
  assert.equal(cards[1][0], '藍白拖阿伯');
  assert.match(cards[1][2], /阿伯不抽了/, '噴中過：第二行打開');
  assert.deepEqual(cards[2], ['？？？', '還沒遇到'], '沒遇到：只有問號');
  t.api.dexTab('walker');
  cards = dexCards(t);
  assert.equal(cards[0][0], '放學的小學生');
  assert.equal(cards[0].length, 3, '路人出現過，兩行都寫');
  t.api.dexTab('thing');
  cards = dexCards(t);
  assert.equal(cards[0][2], '撞到後才知道', '紅綠燈看過沒撞過');
  assert.equal(cards[1][2], '樹葉軟軟的，樹枝可是很硬', '行道樹撞過');
  t.api.dexTab('weapon');
  cards = dexCards(t);
  assert.equal(cards[0][0], '水槍');
  assert.deepEqual(cards[1], ['？？？', '玩完一局就能用'], '辣椒醬還沒解鎖');
  t.key('keydown', 'Escape');
  assert.equal(t.api.mode, 'title', 'Esc 回封面');
});

test('12-16 圖鑑：報紙、暫停也能打開，「回去」回到原本那頁', async () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-played', '1']]);
  G.C.weapon = 'water';
  const t = await playOnce(storage, 'crash');
  assert.equal(t.api.mode, 'over');
  t.frame(2000); // 報紙拍下去
  t.extras.overDexBtn.emit('click');
  assert.equal(t.api.mode, 'dex');
  assert.equal(t.screens.over.hidden, false, '報紙留在底下，不重飛');
  t.extras.dexClose.emit('click');
  assert.equal(t.api.mode, 'over', '回到報紙');
  t.key('keydown', 'Space');
  t.key('keyup', 'Space');
  assert.equal(t.api.mode, 'play', '回來馬上能再玩，不用再等報紙');
  t.extras.pauseBtn.emit('click');
  assert.equal(t.api.mode, 'paused');
  t.extras.pauseDexBtn.emit('click');
  assert.equal(t.api.mode, 'dex');
  t.key('keydown', 'Escape');
  assert.equal(t.api.mode, 'paused', 'Esc 回暫停，不是直接繼續');
  t.extras.dexBtn.emit('click');
  t.extras.dexClose.emit('click');
  assert.equal(t.api.mode, 'paused');
});

async function playOnce(storage, kind) {
  const t = boot(storage, true); // 照 storage 裡的解鎖紀錄，不自動補「玩過」
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  t.key('keydown', 'Space');
  t.key('keyup', 'Space');
  const g = t.api.game;
  g.nextSmokerAt = Infinity;
  g.nextObstacleAt = Infinity;
  g.nextBirdIn = Infinity;
  if (kind === 'clear') { g.time = G.C.clearAt - 0.1; g.hp = 3; }
  if (kind === 'busted') { g.mode = 'busted'; g.ending = { kind: 'busted' }; g.events.push('busted'); }
  if (kind === 'crash') { g.hp = 1; g.obstacles.push({ ...G.makeObstacle('tree', () => 0.5), x: g.drone.x + 7, age: 0 }); g.drone.y = 80; }
  for (let i = 0; i < 400 && t.api.mode !== 'over'; i++) t.frame(17);
  assert.equal(t.api.mode, 'over');
  return t;
}

test('12-10 第一次玩：封面換到辣椒醬、香蕉皮是黑影，不能開始；報紙上點黑影不會換；存的是辣椒醬也先用水槍', async () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-weapon', 'chili']]);
  G.C.weapon = 'water';
  const t = boot(storage, true);
  await new Promise((r) => setImmediate(r));
  t.frame(16);
  assert.equal(G.C.weapon, 'water', '還沒解鎖，不能用辣椒醬');
  assert.ok(!t.screens.title.classList.contains('locked'));
  t.next();
  assert.equal(G.C.weapon, 'water', '封面換到辣椒醬（黑影），武器不變');
  assert.ok(t.screens.title.classList.contains('locked'), '封面寫「這台還沒解鎖」');
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'title', '黑影的無人機不能開始');
  t.next();
  assert.ok(t.screens.title.classList.contains('locked'), '香蕉皮也是黑影');
  t.next();
  assert.equal(G.C.weapon, 'water');
  assert.ok(!t.screens.title.classList.contains('locked'), '回到水槍');
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'play', '水槍可以開始');
  assert.ok(t.btn('chili').classList.contains('locked'), '報紙上的辣椒醬是黑影');
  assert.ok(t.btn('banana').classList.contains('locked'), '香蕉皮是黑影');
  assert.ok(!t.btn('water').classList.contains('locked'));
  t.pick('chili');
  assert.equal(G.C.weapon, 'water', '點黑影不會換');
  assert.ok(t.btn('chili').classList.contains('nope'), '抖一下');
});

for (const kind of ['crash', 'busted', 'clear']) {
  test(`12-10 玩完一次（${kind}）：報紙拍下去 → 解鎖動畫 → 點一下 → 換武器教學 → 回到報紙`, async () => {
    G.C.weapon = 'water';
    const storage = new Map([['smoke-patrol-tutorial', '1']]);
    const t = await playOnce(storage, kind);
    assert.equal(storage.get('smoke-patrol-played'), '1');
    assert.equal(storage.get('smoke-patrol-cleared'), kind === 'clear' ? '1' : undefined, '只有通關才解鎖香蕉皮');
    assert.ok(!t.btn('chili').classList.contains('locked'), '報紙上的辣椒醬變成彩色');
    assert.equal(t.btn('banana').classList.contains('locked'), kind !== 'clear');
    t.key('keydown', 'Space'); // 報紙還沒拍下去
    assert.equal(t.api.mode, 'over');
    t.frame(500);
    assert.equal(t.api.mode, 'over', '報紙還在飛，先不跳解鎖');
    t.frame(900);
    assert.equal(t.api.mode, 'unlock', '報紙拍下去之後跳出解鎖');
    assert.equal(t.screens.over.hidden, false, '報紙還在後面');
    assert.equal(t.screens.unlock.hidden, false);
    t.key('keydown', 'Space'); // 動畫還沒播完：先直接變彩色
    assert.equal(t.api.mode, 'unlock');
    t.frame(16);
    assert.equal(t.others['[data-unlock-name]'].textContent, kind === 'clear' ? '辣椒醬、香蕉皮' : '辣椒醬');
    t.key('keydown', 'Space');
    assert.equal(t.api.mode, 'tutorial', '換武器的教學');
    assert.match(t.others['[data-tut-1]'].textContent, /＜ ＞ 換武器/);
    assert.equal(t.others['[data-tut-next]'].textContent, '點一下回到報紙');
    t.key('keydown', 'Space');
    assert.equal(t.api.mode, 'over', '回到報紙');
    assert.equal(t.screens.unlock.hidden, true);
    t.pick('chili');
    assert.equal(G.C.weapon, 'chili', '報紙上可以換成辣椒醬');
    t.key('keydown', 'Space');
    assert.equal(t.api.mode, 'play', '再點一下就再玩一次，不用再等');
  });
}

test('12-10 解鎖過了，下一局不會再跳解鎖；香蕉皮解鎖了就能選', async () => {
  G.C.weapon = 'water';
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-played', '1'], ['smoke-patrol-cleared', '1']]);
  const t = await playOnce(storage, 'crash');
  t.frame(1400);
  assert.equal(t.api.mode, 'over', '沒有新武器，不跳解鎖');
  assert.ok(!t.btn('banana').classList.contains('locked'), '香蕉皮是彩色的');
  t.pick('banana');
  assert.equal(G.C.weapon, 'banana', '可以選香蕉皮');
  assert.equal(storage.get('smoke-patrol-weapon'), 'banana');
  t.key('keydown', 'Space');
  assert.equal(t.api.mode, 'play');
});

test('12-10 已經解鎖辣椒醬，通關一次只解鎖香蕉皮', async () => {
  G.C.weapon = 'water';
  const t = await playOnce(new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-played', '1']]), 'clear');
  t.frame(1400);
  assert.equal(t.api.mode, 'unlock');
  t.frame(2000);
  assert.equal(t.others['[data-unlock-name]'].textContent, '香蕉皮');
});

test('12-10 之前玩過（存過最高分）的人，辣椒醬直接解鎖，不用再玩一次', async () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-best-smog', '74'], ['smoke-patrol-weapon', 'chili']]);
  const t = boot(storage, true);
  assert.equal(G.C.weapon, 'chili', '上次選的辣椒醬還在');
  assert.ok(!t.btn('chili').classList.contains('locked'));
  assert.ok(t.btn('banana').classList.contains('locked'), '香蕉皮要通關才解鎖');
  assert.equal(storage.get('smoke-patrol-played'), '1');
});

test('12-10 之前存過香蕉皮最高分的人，香蕉皮直接解鎖', async () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-best-banana', '20'], ['smoke-patrol-weapon', 'banana']]);
  const t = boot(storage, true);
  assert.equal(G.C.weapon, 'banana');
  assert.ok(!t.btn('banana').classList.contains('locked'));
});

test('12-14 舊公式的最高分清掉一次：解鎖留著，之後的新最高分不會再被清', () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-best-smog', '74'], ['smoke-patrol-best-chili', '30'], ['smoke-patrol-best-banana', '20'], ['smoke-patrol-weapon', 'water']]);
  const t = boot(storage, true);
  assert.equal(t.bests[0].textContent, '0%', '水槍舊最高分清掉');
  for (const k of ['smoke-patrol-best-smog', 'smoke-patrol-best-chili', 'smoke-patrol-best-banana']) assert.equal(storage.has(k), false, k);
  assert.ok(!t.btn('chili').classList.contains('locked') && !t.btn('banana').classList.contains('locked'), '用舊分數判斷的解鎖還在');
  storage.set('smoke-patrol-best-smog', '40'); // 新公式玩出來的分數
  const again = boot(storage, true);
  assert.equal(again.bests[0].textContent, '40%', '下次打開不會再清');
});

test('12-10 網址加 ?reset：武器回到沒解鎖，最高分留著，網址拿掉 ?reset', () => {
  const storage = new Map([['smoke-patrol-tutorial', '1'], ['smoke-patrol-played', '1'], ['smoke-patrol-cleared', '1'], ['smoke-patrol-weapon', 'banana'], ['smoke-patrol-best-smog', '74'], ['smoke-patrol-best-banana', '20'], ['smoke-patrol-best-reset-1214', '1']]);
  const t = boot(storage, true, '?reset');
  assert.equal(G.C.weapon, 'water');
  assert.ok(t.btn('chili').classList.contains('locked'), '辣椒醬鎖起來');
  assert.ok(t.btn('banana').classList.contains('locked'), '香蕉皮鎖起來（有香蕉皮最高分也不會自動解鎖）');
  assert.equal(storage.get('smoke-patrol-best-smog'), '74');
  assert.equal(storage.get('smoke-patrol-best-banana'), '20');
  assert.equal(t.urlBox.url, '/site/');
  const again = boot(storage, true); // 重新整理（沒有 ?reset）：還是沒解鎖
  assert.ok(again.btn('chili').classList.contains('locked'), '重新整理後不會又自動解鎖');
});
