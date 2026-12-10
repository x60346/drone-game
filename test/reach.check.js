'use strict';
// 每個抽菸的人都噴得到嗎？（12-08 使用者要求：不能有打不掉的目標）
// 做法：整局照常跑（無人機不會死、不射水）。每 0.25 秒，對每個在畫面裡還在抽菸、還沒證明噴得到的人：
//   複製當下的整個遊戲，把無人機放在天空的各個位置（不能卡在障礙物裡），往他身上（含幾個提前量）射一發，
//   接著照規則跑下去，看那一發是不是先打中他（沒有先被障礙物擋住、沒有先噴到路人）。
// 只要有一個時間點、一個位置、一個角度打得中，就算「噴得到」。
// 沒算到的：無人機來不來得及飛到那個位置（只檢查「存在」這樣的機會）。
// 用法：node test/reach.check.js [局數，預設 40] [第一個 seed，預設 1]
const G = require('../site/game-core.js');
const { W, C, SKY_BOTTOM } = G;
if (process.env.WEAPON) C.weapon = process.env.WEAPON; // WEAPON=chili 測辣椒醬（沒寫就是水槍）

const games = Number(process.argv[2]) || 40;
const first = Number(process.argv[3]) || 1;
const idle = { up: false, down: false, left: false, right: false, fire: false, aimX: 0, aimY: 0 };
// 無人機位置每 6 像素試一個；香蕉皮只掉在無人機正下方 8 像素寬的那一條，跑很快的人要試細一點（每 2 像素）
const STEP = C.weapon === 'banana' ? 2 : 6;
const SAMPLE = 15; // 每 15 幀（0.25 秒）試一次

function clone(s) {
  const c = JSON.parse(JSON.stringify(s));
  c.random = () => 0.5;
  c.actRandom = () => 0.5;
  c.nextSmokerAt = Infinity;
  c.nextObstacleAt = Infinity;
  c.nextBirdIn = Infinity;
  c.hp = 1e9;
  c.inv = 1e9;
  c.events = [];
  c.waters = [];
  return c;
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// 從 (dx, dy) 這個無人機位置，往 aim 射一發：會不會先打中第 i 個抽菸的人？
function tryShot(base, i, dx, dy, aimX, aimY) {
  const s = clone(base);
  s.drone.x = dx;
  s.drone.y = dy;
  const oops = s.stats.oops;
  const ox = dx + C.droneW / 2;
  const oy = dy + C.droneH - 2;
  const v = G.launch(ox, oy, aimX, aimY); // 和遊戲一樣：辣椒醬會往下掉，角度照準心算
  s.waters.push({ x: ox, y: oy, vx: v.vx, vy: v.vy, g: v.g, ground: v.ground, ox, oy });
  const id = base.smokers[i].id; // 用 id 找人：掉下去的這段時間前面有人走出畫面，陣列的位置會變（香蕉皮掉得慢才會遇到）
  for (let k = 0; k < 90 && s.waters.length && s.mode === 'play'; k++) G.step(s, idle);
  const p = s.smokers.find((q) => q.id === id);
  return !!p && p.state === 'fleeing' && s.stats.oops === oops;
}

function hittableNow(s, i) {
  const p = s.smokers[i];
  const w = p.w || C.smokerW;
  const h = p.h || C.smokerH;
  const cx = p.x + w / 2;
  const cy = p.y + h / 2;
  const blocks = [];
  for (const o of s.obstacles) for (const r of G.obstacleRects(o)) blocks.push(r);
  const spots = [];
  for (let y = 0; y <= SKY_BOTTOM - C.droneH; y += STEP) {
    for (let x = 0; x <= W - C.droneW; x += STEP) {
      const box = { x: x + 2, y: y + 1, w: C.droneW - 4, h: C.droneH - 2 };
      if (blocks.some((r) => overlap(box, r))) continue; // 無人機不能卡在障礙物裡
      spots.push([x, y, Math.hypot(x + C.droneW / 2 - cx, (y - cy) * 0.5)]);
    }
  }
  spots.sort((a, b) => a[2] - b[2]); // 先試離他近的位置，通常一下就找到
  // 他在畫面上實際移動多快（地面往左捲＋自己走）：先空跑一幀量出來，射的時候要算提前量
  const probe = clone(s);
  G.step(probe, idle);
  const vx = probe.smokers[i] ? (probe.smokers[i].x - p.x) / G.DT : 0;
  for (const [x, y] of spots) {
    const t = Math.hypot(x + C.droneW / 2 - cx, y + C.droneH - 2 - cy) / C.waterSpeed;
    for (const lead of [1, 0, 1.3, 0.7]) {
      for (const yy of [cy, p.y + 2, p.y + h - 2]) {
        if (tryShot(s, i, x, y, cx + lead * vx * t, yy)) return true;
      }
    }
  }
  return false;
}

const problems = [];
let total = 0;
for (let seed = first; seed < first + games; seed++) {
  const s = G.createGame(seed, { scoring: 'smog' });
  s.hp = 1e9;
  const ok = new Set();
  const info = new Map();
  let frame = 0;
  while (s.mode === 'play' && s.time < C.clearAt) {
    G.step(s, idle);
    s.inv = 1e9;
    frame += 1;
    for (const p of s.smokers) {
      if (!p.id) p.id = `${seed}-${++total}`;
      const on = p.x < W && p.x + C.smokerW > 0;
      if (on && !info.has(p.id)) info.set(p.id, { seed, time: +s.time.toFixed(2), look: p.look, move: p.move, lane: p.lane, group: p.group || 0 });
    }
    if (frame % SAMPLE) continue;
    s.smokers.forEach((p, i) => {
      if (ok.has(p.id) || p.state !== 'smoking' || p.x >= W || p.x + C.smokerW <= 0) return;
      if (hittableNow(s, i)) ok.add(p.id);
    });
  }
  for (const [id, v] of info) if (v.time > C.clearAt - 1.5) ok.add(id); // 最後 1.5 秒才出現的人：一局已經結束，不算
  for (const [id, v] of info) if (!ok.has(id)) problems.push({ id, ...v });
  process.stdout.write(`seed ${seed}：${info.size} 人，噴不到 ${[...info.keys()].filter((id) => !ok.has(id)).length}\n`);
}
console.log(problems.length ? '噴不到的人：' : '每個抽菸的人都噴得到');
for (const p of problems) console.log(JSON.stringify(p));
process.exitCode = problems.length ? 1 : 0;
