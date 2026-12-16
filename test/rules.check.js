'use strict';
// 規則測試：node test/rules.check.js
// 每一項對應需求文件的編號。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const G = require(path.join(__dirname, '..', 'site', 'game-core.js'));
const { W, GROUND_Y, LANES, SKY_BOTTOM, DT, C } = G;
const DEFAULT_WEAPON = C.weapon;
// 兩種武器都要測：WEAPON=chili node test/rules.check.js 用辣椒醬跑全部的規則（沒寫就是水槍）
if (process.env.WEAPON) C.weapon = process.env.WEAPON;

const idle = () => ({ up: false, down: false, left: false, right: false, fire: false, aimX: 0, aimY: 0 });
function run(s, input, seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) G.step(s, input);
}
// 只留下要測的東西，不讓隨機出現的障礙物干擾。
function quiet(seed = 1) {
  const s = G.createGame(seed);
  s.nextSmokerAt = Infinity;
  s.nextObstacleAt = Infinity;
  s.nextBirdIn = Infinity;
  return s;
}

test('C1 斜著飛不會比較快', () => {
  const a = quiet();
  const b = quiet();
  a.drone = { x: 100, y: 50, vy: 0 };
  b.drone = { x: 100, y: 50, vy: 0 };
  run(a, { ...idle(), right: true }, 0.25);
  run(b, { ...idle(), right: true, down: true }, 0.25);
  const da = a.drone.x - 100;
  const db = Math.hypot(b.drone.x - 100, b.drone.y - 50);
  assert.ok(Math.abs(da - db) < 0.01, `直線 ${da}，斜線 ${db}`);
});

test('C2 不能飛出畫面，最低到行人頭頂上方，碰到不扣血', () => {
  const s = quiet();
  run(s, { ...idle(), left: true, up: true }, 3);
  assert.equal(s.drone.x, 0);
  assert.equal(s.drone.y, 0);
  run(s, { ...idle(), right: true, down: true }, 5);
  assert.equal(s.drone.x, W - C.droneW);
  assert.equal(s.drone.y + C.droneH, SKY_BOTTOM);
  assert.ok(SKY_BOTTOM <= Math.min(...LANES) - C.smokerH, '最低處要在最後一排行人頭頂上方');
  assert.equal(s.hp, C.hp);
});

test('12-09 沒選過武器就是原本的水槍', () => {
  assert.equal(DEFAULT_WEAPON, 'water');
});

test('C4 水槍：水彈直線飛向準心', () => {
  const s = quiet();
  const keep = C.weapon;
  C.weapon = 'water';
  s.drone = { x: 50, y: 30, vy: 0 };
  const ox = 50 + C.droneW / 2;
  const oy = 30 + C.droneH - 2;
  G.step(s, { ...idle(), fire: true, aimX: ox + 60, aimY: oy + 80 });
  const w = s.waters[0];
  const vy0 = w.vy;
  run(s, idle(), 0.1);
  assert.equal(w.vy, vy0, '速度不能變（沒有重力）');
  assert.ok(Math.abs(w.vx / w.vy - 60 / 80) < 1e-9, '方向要對準準心');
  assert.ok(Math.abs(Math.hypot(w.vx, w.vy) - C.waterSpeed) < 1e-9);
  C.weapon = keep;
});

test('12-09 辣椒醬版：辣椒醬會往下掉（不是直線），但會掉在準心上', () => {
  const keep = C.weapon;
  C.weapon = 'chili';
  for (const [ax, ay] of [[60, 80], [150, 100], [-120, 90], [180, 20], [30, 110]]) {
    const s = quiet();
    s.drone = { x: 30, y: 20, vy: 0 };
    if (ax < 0) s.drone.x = 200;
    const ox = s.drone.x + C.droneW / 2;
    const oy = s.drone.y + C.droneH - 2;
    G.step(s, { ...idle(), fire: true, aimX: ox + ax, aimY: oy + ay });
    const w = s.waters[0];
    const vy0 = w.vy;
    let near = Infinity;
    for (let i = 0; i < 120 && !w.dead; i++) {
      const [px, py] = [w.x, w.y];
      G.step(s, idle());
      // 這一步走過的線段，離準心最近多少
      const dx = w.x - px, dy = w.y - py, L = dx * dx + dy * dy || 1;
      const k = Math.max(0, Math.min(1, ((ox + ax - px) * dx + (oy + ay - py) * dy) / L));
      near = Math.min(near, Math.hypot(px + dx * k - ox - ax, py + dy * k - oy - ay));
    }
    assert.ok(w.vy > vy0 + 10, '會往下掉（越來越往下）');
    assert.ok(near < 2, `經過準心 (${ax}, ${ay})：差 ${near.toFixed(2)}`);
  }
  C.weapon = keep;
});

test('12-10 香蕉皮：不管往哪裡瞄，都從無人機正下方掉下去，越掉越快；丟下去之後跟著街道往左', () => {
  const keep = C.weapon;
  C.weapon = 'banana';
  for (const [ax, ay] of [[60, 80], [-120, 90], [180, -20], [0, 0]]) {
    const s = quiet();
    s.drone = { x: 100, y: 20, vy: 0 };
    const ox = s.drone.x + C.droneW - 3; // 無人機前端
    const oy = s.drone.y + C.droneH - 2;
    const sx0 = s.scrollX; // 丟出去的那一幀也會跟著捲
    G.step(s, { ...idle(), fire: true, aimX: ox + ax, aimY: oy + ay });
    const w = s.waters[0];
    const vy0 = w.vy;
    run(s, idle(), 0.2);
    assert.equal(w.vx, 0, '不會往瞄準的方向飛');
    assert.ok(s.scrollX - sx0 > 5, '街道有在捲');
    assert.ok(Math.abs(w.x - (ox - (s.scrollX - sx0))) < 0.01, `落在丟下去時正下方的那塊地上（跟著街道往左）：x=${w.x}`);
    assert.ok(w.vy > vy0 + 30, '越掉越快');
    assert.ok(w.y > oy, '往下掉');
  }
  // 落地後攤在地上的香蕉皮也跟著街道往左
  const s = quiet();
  s.drone = { x: 100, y: 20, vy: 0 };
  G.step(s, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  for (let i = 0; i < 200 && !s.splashes.some((p) => p.ground); i++) G.step(s, idle());
  const p = s.splashes.find((q) => q.ground);
  assert.ok(p, '有落地');
  const px = p.x, sx1 = s.scrollX;
  G.step(s, idle());
  assert.ok(s.scrollX > sx1, '街道有在捲');
  assert.ok(Math.abs(p.x - (px - (s.scrollX - sx1))) < 0.01, `地上的香蕉皮跟著街道往左：x=${p.x}`);
  C.weapon = keep;
});

test('12-10 香蕉皮局抽菸的人不會變太少（等障礙物過去時，沒抽菸的路人不能一直插隊）', (ctx) => {
  const keep = C.weapon;
  ctx.after(() => { C.weapon = keep; });
  const count = (w) => {
    C.weapon = w;
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = G.createGame(seed);
      s.hp = 1e9;
      const seen = new Set();
      while (s.time < 90) {
        G.step(s, idle());
        s.inv = 1e9;
        s.smokers.forEach((p) => seen.add(p));
      }
      n += seen.size;
    }
    return n;
  };
  const water = count('water');
  const banana = count('banana');
  assert.ok(banana > water * 0.8, `香蕉皮 ${banana} 人，水槍 ${water} 人`);
});

test('12-10 香蕉皮會被樹擋住', (ctx) => {
  const keep = C.weapon;
  ctx.after(() => { C.weapon = keep; });
  C.weapon = 'banana';
  const s = quiet();
  const tree = { ...G.makeObstacle('tree', () => 0.5), x: 100, age: 0 };
  s.obstacles.push(tree);
  const top = Math.min(...G.obstacleRects(tree).map((r) => r.y));
  const cx = Math.min(...G.obstacleRects(tree).map((r) => r.x)) + 2;
  s.drone = { x: cx - C.droneW / 2, y: Math.max(0, top - 20), vy: 0 };
  G.step(s, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  const w = s.waters[0];
  run(s, idle(), 0.25);
  assert.ok(!s.waters.includes(w), '香蕉皮在樹上被擋住');
  assert.ok(w.y < top + 20, '沒有穿過樹往下掉：y=' + w.y);
});

test('12-10 香蕉皮局：抽菸的人出現時，左邊 bananaGap 以內沒有樹、燈、吊車、招牌（從上面丟得到）', (ctx) => {
  const keep = C.weapon;
  ctx.after(() => { C.weapon = keep; });
  C.weapon = 'banana';
  const FIXED = ['light', 'tree', 'crane', 'sign'];
  let n = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    const seen = new Set();
    for (let i = 0; i < Math.round(90 / DT); i++) {
      G.step(s, idle());
      s.inv = 1e9;
      for (const p of s.smokers) {
        if (seen.has(p)) continue;
        seen.add(p);
        if (p.move === 'ride' || p.group) continue; // 飆車族往左衝、排隊和下棋的另外排
        n++;
        for (const o of s.obstacles) {
          if (!FIXED.includes(o.type)) continue;
          const rs = G.obstacleRects(o);
          const l = Math.min(...rs.map((q) => q.x));
          const r = Math.max(...rs.map((q) => q.x + q.w));
          assert.ok(!(l < p.x + 8 + 8 && r > p.x - C.bananaGap), `seed ${seed} 第 ${s.time.toFixed(1)} 秒：抽菸的人 x=${p.x.toFixed(0)}，${o.type} 在 ${l.toFixed(0)}～${r.toFixed(0)}`);
        }
      }
    }
  }
  assert.ok(n > 100, '有足夠的人可以檢查：' + n);
});

test('12-10 香蕉皮一次丟一片：按住不放，0.3 秒才丟下一片', () => {
  const keep = C.weapon;
  C.weapon = 'banana';
  const s = quiet();
  let shots = 0;
  const n = Math.round(3 / DT);
  for (let i = 0; i < n; i++) {
    const before = s.cooldown;
    G.step(s, { ...idle(), fire: true, aimX: 200, aimY: 0 });
    if (s.cooldown > before) shots++;
  }
  assert.ok(shots >= 10 && shots <= 11, `3 秒丟了 ${shots} 片`);
  C.weapon = keep;
});

test('12-11 香蕉皮在正上方丟就打得到：阿伯頭上的煙圈先被打散，下一片打到阿伯；走路的人也打得到', (ctx) => {
  const keep = C.weapon;
  ctx.after(() => { C.weapon = keep; });
  C.weapon = 'banana';
  const front = G.dropX({ x: 0 });
  // 阿伯頭上有煙圈
  const s = quiet();
  const p = smokerAt(s, 120);
  const ring = { type: 'ring', x: p.x + 1, y: p.y - 20, age: 0 };
  s.obstacles.push(ring);
  s.drone = { x: p.x + C.smokerW / 2 - front, y: 10, vy: 0 };
  G.step(s, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  for (let i = 0; i < 120 && s.waters.length; i++) G.step(s, idle()); // 等這一片落定就好（等太久阿伯會捲出畫面）
  assert.ok(ring.dead, '香蕉皮把煙圈打散（12-11：不能穿過，不然煙圈會撞到無人機）');
  assert.equal(p.state, 'smoking', '這一片被煙圈擋住');
  s.drone.x = p.x + C.smokerW / 2 - front;
  G.step(s, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  run(s, idle(), 1.5);
  assert.equal(p.state, 'fleeing', '下一片打到阿伯');
  // 往右走的人，從最高的地方在他正上方丟
  const t = quiet();
  const q = smokerAt(t, 120);
  q.move = 'walk';
  q.walk = 1;
  t.drone = { x: q.x + C.smokerW / 2 - front, y: 0, vy: 0 };
  G.step(t, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  run(t, idle(), 1.5);
  assert.equal(q.state, 'fleeing', '走路的人在正上方丟也打得到');
});

test('12-10 香蕉皮打到抽菸的人：滑倒、往右滑出畫面；打到路人：香蕉皮在頭上', (ctx) => {
  const keep = C.weapon;
  ctx.after(() => { C.weapon = keep; });
  C.weapon = 'banana';
  // 香蕉皮跟著街道往左，站著的人也跟著街道往左：在他正上方丟就打得到
  const lead = [0, 2, -2, 4, -4, 6, -6].find((ahead) => {
    const t = quiet();
    const q = smokerAt(t, 100);
    t.drone = { x: q.x + 4 - G.dropX({ x: 0 }) + ahead, y: 30, vy: 0 };
    G.step(t, { ...idle(), fire: true, aimX: 0, aimY: 0 });
    run(t, idle(), 1.5);
    return q.state === 'fleeing';
  });
  assert.ok(lead !== undefined, '在正上方丟，打得中');
  const s = quiet();
  const p = smokerAt(s, 100);
  s.drone = { x: p.x + 4 - G.dropX({ x: 0 }) + lead, y: 30, vy: 0 };
  G.step(s, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  run(s, idle(), 1.5);
  assert.equal(p.state, 'fleeing', '打中了');
  assert.equal(p.slip, true, '是滑倒');
  assert.equal(s.stats.hit, 1);
  const x0 = p.x;
  const peel0 = p.peelX;
  assert.ok(typeof peel0 === 'number', '12-14：踩到的香蕉皮留在原地');
  run(s, idle(), 0.5);
  assert.ok(p.x - x0 > C.slipSpeed * 0.4, '往右滾走');
  assert.ok(peel0 - p.peelX > 5, '香蕉皮跟著街道往左，不跟著人走');
  const s2 = quiet();
  const q = { kind: 'student', x: 100, y: GROUND_Y - C.smokerH, h: C.smokerH, walk: 0, state: 'ok', age: 0 };
  s2.walkers.push(q);
  s2.drone = { x: q.x + 4 - C.droneW / 2 + lead, y: 30, vy: 0 };
  G.step(s2, { ...idle(), fire: true, aimX: 0, aimY: 0 });
  run(s2, idle(), 1.5);
  assert.equal(q.state, 'wet', '打到路人');
  assert.equal(q.peel, true, '香蕉皮在頭上');
  assert.equal(s2.stats.oops, 1);
});

test('C5 按住左鍵連續噴出，每秒 12 發（看起來像水柱；香蕉皮除外）', { skip: C.weapon === 'banana' && '香蕉皮一次一片，另外測' }, () => {
  const s = quiet();
  let shots = 0;
  const n = Math.round(3 / DT);
  for (let i = 0; i < n; i++) {
    const before = s.cooldown;
    G.step(s, { ...idle(), fire: true, aimX: 200, aimY: 0 });
    if (s.cooldown > before) shots++;
  }
  assert.ok(shots >= 36 && shots <= 37, `3 秒射了 ${shots} 發`);
});

function smokerAt(s, x, state = 'smoking') {
  const p = { x, y: GROUND_Y - C.smokerH, walk: 0, state, age: 0 };
  s.smokers.push(p);
  return p;
}
test('12-16 圖鑑：出現在畫面上才記；噴中、撞到另外記', () => {
  const s = quiet();
  const far = { kind: 'dog', x: W + 30, y: GROUND_Y - C.smokerH, h: C.smokerH, walk: 0, state: 'ok', age: 0 };
  s.walkers.push(far);
  G.step(s, idle());
  assert.equal(s.dexSeen.dog, undefined, '還在畫面外');
  far.x = 120;
  G.step(s, idle());
  assert.equal(s.dexSeen.dog, 1, '進到畫面');
  const p = { kind: 'smoker', look: 2, x: 60, y: GROUND_Y - C.smokerH, h: C.smokerH, walk: 0, state: 'smoking', age: 0 };
  s.smokers.push(p);
  G.step(s, idle());
  assert.equal(s.dexSeen.uncle, 1, '藍白拖阿伯');
  assert.equal(s.dexHit.uncle, undefined, '還沒噴中');
  assert.equal(G.dexId(p), 'uncle');
  const s2 = quiet();
  s2.obstacles.push({ ...G.makeObstacle('tree', () => 0.1), x: s2.drone.x, age: 0 }); // 樹頂有黑冠麻鷺
  s2.drone.y = 100;
  G.step(s2, idle());
  assert.equal(s2.dexSeen.tree, 1);
  assert.equal(s2.dexSeen.heron, 1, '樹頂的黑冠麻鷺也記');
  assert.equal(s2.dexHit.tree, 1, '撞到樹');
});

function shootAt(s, x, y) {
  s.waters.push({ x, y, vx: 0, vy: C.waterSpeed });
}

test('T2 打中抽菸的人：加 100 分、變成跑走', () => {
  const s = quiet();
  const p = smokerAt(s, 120);
  shootAt(s, 124, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  assert.equal(s.score, 100);
  assert.equal(p.state, 'fleeing');
  assert.equal(s.popups.length, 1);
  assert.equal(s.waters.length, 0);
});

test('T3 已經打過的人不能再被打中，水彈會穿過去打到後面的人', () => {
  const s = quiet();
  const fleeing = smokerAt(s, 100, 'fleeing');
  fleeing.y = GROUND_Y - C.smokerH;
  const behind = smokerAt(s, 150); // 同一高度、後面還在抽菸的人
  s.waters.push({ x: 70, y: 140, vx: C.waterSpeed, vy: 0, ox: 70, oy: 140 }); // 從左邊平射，路線一定經過跑走的人
  run(s, idle(), 0.4);
  assert.equal(fleeing.state, 'fleeing');
  assert.equal(behind.state, 'fleeing', '穿過跑走的人，打中後面的人');
  assert.equal(s.score, C.hitScore, '只加一次分');
});

test('T3 跑走的人會離開畫面', () => {
  const s = quiet();
  smokerAt(s, 200, 'fleeing');
  run(s, idle(), 2);
  assert.equal(s.smokers.length, 0);
});

test('T4 水彈碰到路面消失並有水花', () => {
  const s = quiet();
  shootAt(s, 30, GROUND_Y - 5);
  run(s, idle(), 0.1);
  assert.equal(s.waters.length, 0);
  assert.ok(s.splashes.length >= 1 || s.time > 0.3);
});

// 整棵都會撞的行道樹（樹冠＋樹幹），沒有麻鷺
function treeAt(s, x, top) {
  s.obstacles.push({
    type: 'tree', x, top, heron: false, age: 0,
    parts: [{ dx: -7, dy: top, w: 18, h: 16 }, { dx: 0, dy: top + 16, w: 4, h: GROUND_Y - top - 16 }],
  });
}

test('O2 撞到扣 1 格血，1.5 秒內再撞不扣', () => {
  const s = quiet();
  s.drone = { x: 100, y: 80, vy: 0 };
  treeAt(s, 106, 60);
  G.step(s, idle());
  assert.equal(s.hp, C.hp - 1);
  // 一直卡在樹幹上：無敵時間內不扣
  const keep = () => {
    s.obstacles[0].x = 106;
  };
  for (let i = 0; i < Math.round(1.4 / DT); i++) {
    keep();
    G.step(s, idle());
  }
  assert.equal(s.hp, C.hp - 1);
  for (let i = 0; i < Math.round(0.2 / DT); i++) {
    keep();
    G.step(s, idle());
  }
  assert.equal(s.hp, C.hp - 2, '無敵結束後再撞會扣');
});

test('O2 每一種障礙物撞到都會扣血（含斑鳩的叫聲框）', () => {
  const fixed = () => 0.5; // 固定的「隨機」值，位置才能預先算好
  const cases = ['sparrow', 'dove', 'coo'].map((type) => ({ type, x: 105, y: 52, baseY: 52, age: 0, life: 2, cooIn: 9, cooCount: 0 }));
  for (const type of ['light', 'tree', 'crane', 'sign']) cases.push({ ...G.makeObstacle(type, fixed), x: 107, age: 0 });
  for (const o of cases) {
    const rects = G.obstacleRects(o);
    // 把無人機放在障礙物最大那一塊的正中間
    const big = rects.reduce((m, r) => (r.w * r.h > m.w * m.h ? r : m));
    const s = quiet();
    s.drone = { x: big.x + big.w / 2 - C.droneW / 2, y: Math.min(big.y + big.h / 2 - C.droneH / 2, SKY_BOTTOM - C.droneH), vy: 0 };
    s.obstacles.push(o);
    G.step(s, idle());
    assert.equal(s.hp, C.hp - 1, o.type);
  }
});

test('O1、P2、N4 所有障礙物都會出現（麻雀、斑鳩、咕、夜鷺、號誌、行道樹、吊車、招牌、煙圈）', () => {
  const seen = new Set();
  const s = G.createGame(3);
  s.hp = 1e9;
  for (let i = 0; i < Math.round(180 / DT); i++) {
    G.step(s, idle());
    for (const o of s.obstacles) seen.add(o.type);
  }
  assert.deepEqual([...seen].sort(), ['coo', 'crane', 'dove', 'light', 'nheron', 'ring', 'sign', 'sparrow', 'tree']);
});

test('O1 紅綠燈和行道樹從下面擋，吊車和招牌從上面擋', () => {
  for (let k = 0; k <= 10; k++) {
    const r = () => k / 10.0001;
    const tree = G.obstacleRects({ ...G.makeObstacle('tree', r), x: 100, age: 0 });
    assert.ok(Math.min(...tree.map((q) => q.y)) >= C.treeTop[0] - C.heron.up, '樹太高');
    assert.ok(Math.max(...tree.map((q) => q.y + q.h)) === GROUND_Y, '樹要接到地面');
    const light = G.obstacleRects({ ...G.makeObstacle('light', r), x: 100, age: 0 });
    assert.equal(Math.min(...light.map((q) => q.y)), C.lightTop, '紅綠燈都一樣高');
    for (const type of ['crane', 'sign']) {
      const rects = G.obstacleRects({ ...G.makeObstacle(type, r), x: 100, age: 0 });
      assert.ok(Math.min(...rects.map((q) => q.y)) <= 0, type + ' 要接到畫面頂端');
      assert.ok(Math.max(...rects.map((q) => q.y + q.h)) <= 60, type + ' 太低');
    }
  }
});

test('O1 行道樹有高有低', () => {
  const tops = [0, 0.5, 0.99].map((v) => G.makeObstacle('tree', () => v).top);
  assert.ok(tops[2] - tops[0] >= 50, '最高和最低至少差 50 像素：' + tops);
});

test('O1 紅綠燈只有燈箱會撞，柱子不會；可以從燈箱下面鑽過去', () => {
  const o = { ...G.makeObstacle('light', () => 0.5), x: 100, age: 0 };
  const s = quiet();
  s.obstacles.push(o);
  s.drone = { x: 100 + 2 - C.droneW / 2, y: SKY_BOTTOM - C.droneH, vy: 0 }; // 柱子正前方、最低處
  G.step(s, idle());
  assert.equal(s.hp, C.hp, '柱子不扣血');
  const s2 = quiet();
  s2.obstacles.push({ ...o });
  s2.drone = { x: 100 + 2 - C.droneW / 2, y: C.lightTop + 3, vy: 0 }; // 燈箱
  G.step(s2, idle());
  assert.equal(s2.hp, C.hp - 1, '燈箱扣血');
});

test('O1 吊車的鋼梁會晃動，幅度不超過 3 像素', () => {
  const o = { ...G.makeObstacle('crane', () => 0.5), x: 100, age: 0 };
  const xs = new Set();
  for (let i = 0; i < 300; i++) {
    o.age = i * DT;
    xs.add(G.obstacleRects(o)[0].x); // 第一個是鋼梁
  }
  assert.ok(xs.size > 1, '要會動');
  assert.ok(Math.max(...xs) - Math.min(...xs) <= 6);
});

test('O3 水彈打到障礙物會被擋住，不加分', () => {
  const s = quiet();
  treeAt(s, 100, 70);
  smokerAt(s, 130); // 樹幹後面站著抽菸的人
  s.waters.push({ x: 80, y: 140, vx: C.waterSpeed, vy: 0, ox: 80, oy: 140 }); // 從左邊平射過去
  run(s, idle(), 0.5);
  assert.equal(s.score, 0, '被樹幹擋住，打不到後面的人');
  assert.equal(s.waters.length, 0);
  assert.equal(s.obstacles.length, 1, '障礙物不會被打壞');
  // 對照：沒有樹時同一發會打中
  const s2 = quiet();
  smokerAt(s2, 130);
  s2.waters.push({ x: 80, y: 140, vx: C.waterSpeed, vy: 0, ox: 80, oy: 140 });
  run(s2, idle(), 0.5);
  assert.equal(s2.score, C.hitScore);
});

test('O3 高速時水彈也不會穿過細細的吊車鋼索', () => {
  for (const time of [0, 180]) {
    for (let x0 = 94; x0 <= 100; x0 += 0.5) {
      const s = quiet();
      s.time = time;
      s.obstacles.push({ ...G.makeObstacle('crane', () => 0.5), x: 100, age: 0 });
      s.waters.push({ x: x0, y: 20, vx: C.waterSpeed, vy: 0, ox: x0, oy: 20 });
      run(s, idle(), 0.1);
      assert.equal(s.waters.length, 0, `第 ${time} 秒、水彈從 x=${x0} 出發，穿過鋼索`);
    }
  }
});

test('O1 吊車畫面上的鋼索和判定是同一組方塊，從頂端接到鋼梁', () => {
  for (const age of [0, 0.5, 1, 2]) {
    const [beam, hook, ...cable] = G.obstacleRects({ ...G.makeObstacle('crane', () => 0.5), x: 100, age });
    assert.equal(hook.y + hook.h, beam.y, '吊鉤在鋼梁上面');
    assert.equal(cable[0].y, 0, '鋼索從畫面頂端開始');
    const end = cable[cable.length - 1];
    assert.equal(end.y + end.h, beam.y, '鋼索接到鋼梁');
    for (let k = 1; k < cable.length; k++) assert.equal(cable[k].y, cable[k - 1].y + cable[k - 1].h, '鋼索中間沒有缺口');
  }
});

test('O4 對話框飄到固定障礙物旁邊時提早收起來', () => {
  const s = quiet();
  const dove = { type: 'dove', x: 120, y: 40, baseY: 40, age: 0, cooIn: 9, cooCount: 0 };
  const bubble = { type: 'coo', x: 136, y: 35, life: C.coo.life, age: 0, text: '咕固菇', owner: dove };
  s.obstacles.push(dove, bubble);
  treeAt(s, 150, 90); // 樹冠在對話框正下方
  G.step(s, idle());
  assert.ok(bubble.life <= 0.25, '要提早收起來：' + bubble.life);
  run(s, idle(), 0.3);
  assert.equal(s.obstacles.filter((o) => o.type === 'coo').length, 0);
});

test('O3 斜斜擦過吊車鋼梁角落也會被擋住（GPT 第二輪的例子）', () => {
  const s = quiet();
  s.time = 180;
  s.obstacles.push({ type: 'crane', x: 100, bottom: 45, age: 0 });
  const v = C.waterSpeed / Math.SQRT2;
  s.waters.push({ x: 113, y: 38.35, vx: v, vy: v, ox: 113, oy: 38.35 });
  G.step(s, idle());
  assert.equal(s.waters.length, 0);
});

test('T2 畫面外的人打不到；水彈整顆離開畫面才消失', () => {
  const s = quiet();
  const p = smokerAt(s, 244.5);
  p.y = 132;
  p.move = 'stand';
  s.waters.push({ x: 239, y: 135, vx: 180, vy: Math.sqrt(C.waterSpeed ** 2 - 180 ** 2), ox: 239, oy: 135 });
  G.step(s, idle());
  assert.equal(s.score, 0, '畫面外的人不算');
  const s2 = quiet();
  s2.waters.push({ x: W - 3, y: 50, vx: 0, vy: 0.001, ox: W - 3, oy: 50 });
  G.step(s2, idle());
  assert.equal(s2.waters.length, 1, '還有一部分在畫面裡');
});

test('C4 準心離槍口不到 1 像素，也照準心的方向射', { skip: C.weapon === 'banana' && '香蕉皮不看準心' }, () => {
  const s = quiet();
  const ox = s.drone.x + C.droneW / 2;
  const oy = s.drone.y + C.droneH - 2;
  G.step(s, { ...idle(), fire: true, aimX: ox - 0.5, aimY: oy });
  assert.ok(s.waters[0].vx < 0, '往左');
});

test('O1 畫面和判定一致：樹冠四個角是空的、吊鉤會擋、對話框尾巴會擋、變淡的對話框不會撞', () => {
  const tree = G.obstacleRects({ ...G.makeObstacle('tree', () => 0.99), x: 100, age: 0 });
  const top = Math.min(...tree.map((r) => r.y));
  const inside = (x, y, rects) => rects.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  assert.equal(inside(93, top, tree), false, '樹冠左上角是空的');
  assert.equal(inside(95, top, tree), true);
  const crane = G.obstacleRects({ type: 'crane', x: 100, bottom: 45, age: 0 });
  assert.equal(inside(99, 38, crane), true, '吊鉤');
  const coo = { type: 'coo', x: 100, y: 40, life: 1, age: 0, text: '咕固菇' };
  assert.equal(inside(98, 54, G.obstacleRects(coo)), true, '尾巴');
  assert.deepEqual(G.obstacleRects({ ...coo, life: 0.4 }), [], '開始變淡就不會撞');
});

test('O4 斑鳩旁邊有固定障礙物時先不叫，離開後才叫', () => {
  const s = quiet();
  const dove = { type: 'dove', x: 150, y: 40, baseY: 40, age: 0, cooIn: 0, cooCount: 0 };
  s.obstacles.push(dove);
  treeAt(s, 175, 90); // 就在對話框會出現的位置下面
  for (let i = 0; i < 10; i++) G.step(s, idle());
  assert.equal(s.obstacles.filter((o) => o.type === 'coo').length, 0, '旁邊有樹，不叫');
  s.obstacles = s.obstacles.filter((o) => o.type !== 'tree');
  for (let i = 0; i < Math.round(0.5 / DT); i++) G.step(s, idle());
  assert.equal(s.obstacles.filter((o) => o.type === 'coo').length, 1, '樹不見了就叫');
});

test('H2 血量歸零會墜落，然後結束', () => {
  const s = quiet();
  s.hp = 1;
  s.drone = { x: 100, y: 80, vy: 0 };
  treeAt(s, 106, 60);
  G.step(s, idle());
  assert.equal(s.mode, 'falling');
  assert.ok(s.events.includes('crash'));
  assert.equal(s.drone.vy, -C.crashKick, '最後一撞先往上彈');
  const y0 = s.drone.y;
  G.step(s, idle());
  assert.ok(s.drone.y < y0, '彈起來');
  run(s, idle(), 3);
  assert.equal(s.mode, 'over');
  const t = s.time;
  G.step(s, idle());
  assert.equal(s.time, t, '結束後不再前進');
});

test('S1 只有打中抽菸的人才加分（飛很久分數還是 0）', () => {
  const s = G.createGame(5);
  s.hp = 1e9;
  run(s, idle(), 60);
  assert.equal(s.score, 0);
});

test('T5 紅綠燈附近：紅燈停下來等，綠燈走比較快；遠離紅綠燈照常走', () => {
  const scroll = (s) => C.baseScroll * G.speedMul(s.time);
  function moved(time, lightX, walkerX) {
    const s = quiet();
    s.time = time;
    s.obstacles.push({ ...G.makeObstacle('light', () => 0.5), x: lightX, age: 0 });
    const p = { x: walkerX, y: GROUND_Y - C.smokerH, walk: -1, move: 'walk', state: 'smoking', age: 0 };
    s.smokers.push(p);
    const sc = scroll(s);
    G.step(s, idle());
    return (p.x - walkerX) / DT + sc; // 扣掉地面捲動，剩下自己走的速度
  }
  const red = C.signalPeriod * 1.5;
  const green = C.signalPeriod * 0.5;
  assert.equal(G.signalGreen(green), true);
  assert.equal(G.signalGreen(red), false);
  assert.ok(Math.abs(moved(red, 100, 110)) < 1e-6, '紅燈要停');
  assert.ok(Math.abs(moved(green, 100, 110) + C.walkSpeed * C.greenHurry) < 1e-6, '綠燈走比較快');
  assert.ok(Math.abs(moved(red, 100, 200) + C.walkSpeed) < 1e-6, '離紅綠燈遠的人照常走');
});

test('D1 每 7.5 秒加快 10%，最多 2 倍（12-08：整局縮短一半）', () => {
  assert.equal(G.speedMul(0), 1);
  assert.equal(G.speedMul(7.4), 1);
  assert.ok(Math.abs(G.speedMul(7.5) - 1.1) < 1e-9);
  assert.ok(Math.abs(G.speedMul(37.5) - 1.5) < 1e-9);
  assert.equal(G.speedMul(75), 2);
  assert.equal(G.speedMul(9999), 2);
});

test('O1 斑鳩叫「咕固菇」，三個字一起出現在同一個對話框', () => {
  const s = quiet();
  s.obstacles.push({ type: 'dove', x: 200, y: 40, baseY: 40, age: 0, cooIn: 0.3, cooCount: 0 });
  let maxBubbles = 0;
  let text = null;
  for (let i = 0; i < Math.round(3 / DT); i++) {
    G.step(s, idle());
    const bubbles = s.obstacles.filter((o) => o.type === 'coo');
    maxBubbles = Math.max(maxBubbles, bubbles.length);
    if (bubbles.length) text = bubbles[0].text;
  }
  assert.equal(text, '咕固菇');
  assert.equal(maxBubbles, 1, '同時只有一個框');
});

test('D2 越後面，抽菸的人和障礙物各自越密（照飛過的距離算）；過了一局的長度後不再變密', () => {
  const f = C.denseAt / 180; // 原本 180 秒最密，下面的秒數照比例縮放
  // 照「每飛 1000 像素出現幾個」算，扣掉捲動變快造成的影響，才看得出 D2 本身有沒有作用
  const count = { smokers: [0, 0, 0], obstacles: [0, 0, 0] }; // 0～60 秒、180～240 秒、300～360 秒
  const birds = [0, 0, 0]; // 鳥照時間出現，所以照每分鐘算
  const dist = [0, 0, 0];
  const bucket = (t) => ((t /= f), t < 60 ? 0 : t >= 180 && t < 240 ? 1 : t >= 300 ? 2 : -1);
  const clearAt = C.clearAt;
  const phase = { ...C.phase };
  C.clearAt = Infinity; // 這裡只看變密的規則，先不要通關（E1）
  Object.assign(C.phase, { dusk: 1e9, night: 1e9 }); // 一直是白天：夜晚的夜鷺比較少，會蓋掉變密的規則
  try {
  for (let seed = 1; seed <= 5; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    for (let i = 0; i < Math.round((360 * f) / DT); i++) {
      const a = s.nextSmokerAt;
      const b = s.nextObstacleAt;
      const x = s.scrollX;
      const k = bucket(s.time);
      const nb = s.nextBirdIn;
      G.step(s, idle());
      if (k < 0) continue;
      dist[k] += s.scrollX - x;
      if (s.nextBirdIn > nb) birds[k]++;
      if (s.nextSmokerAt !== a) count.smokers[k]++;
      if (s.nextObstacleAt !== b) count.obstacles[k]++;
    }
  }
  } finally {
    C.clearAt = clearAt;
    Object.assign(C.phase, phase);
  }
  for (const [name, c] of Object.entries(count)) {
    const [early, mid, late] = c.map((n, k) => (n / dist[k]) * 1000);
    assert.ok(mid > early * 1.3, `${name}：每 1000 像素，前 60 秒 ${early.toFixed(2)}，3 分鐘後 ${mid.toFixed(2)}`);
    assert.ok(Math.abs(late - mid) <= mid * 0.15, `${name}：3 分鐘後應該差不多：${mid.toFixed(2)}、${late.toFixed(2)}`);
  }
  assert.ok(birds[1] > birds[0] * 1.3, `鳥：前 60 秒 ${birds[0]}，3 分鐘後 ${birds[1]}`);
  assert.ok(Math.abs(birds[2] - birds[1]) <= birds[1] * 0.2, `鳥：3 分鐘後應該差不多：${birds[1]}、${birds[2]}`);
});

// O4：每一刻、每一個位置，都要留出無人機飛得過去的上下空隙。
// rects：這一刻所有障礙物的方塊（先算好一次，省時間）
function freeSpan(rects, x0) {
  const x1 = x0 + C.droneW;
  const blocks = [];
  for (const r of rects) if (r.x < x1 && x0 < r.x + r.w) blocks.push([r.y, r.y + r.h]);
  blocks.sort((a, b) => a[0] - b[0]);
  let y = 0;
  let bestGap = 0;
  for (const [top, bottom] of blocks) {
    bestGap = Math.max(bestGap, Math.min(top, SKY_BOTTOM) - y);
    y = Math.max(y, bottom);
  }
  return Math.max(bestGap, SKY_BOTTOM - y);
}

// 這裡只看障礙物的規則，先不要通關（E1：90 秒就結束，後面就沒東西了）
function noClear(fn) {
  const saved = C.clearAt;
  C.clearAt = Infinity;
  try {
    fn();
  } finally {
    C.clearAt = saved;
  }
}

test('O4 每一步都有上下空隙（10 個種子，各 6 分鐘）', () => noClear(() => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    const n = Math.round(360 / DT);
    for (let i = 0; i < n; i++) {
      G.step(s, idle());
      const rects = s.obstacles.flatMap((o) => G.obstacleRects(o));
      for (let x = 0; x <= W - C.droneW; x += 2) {
        const gap = freeSpan(rects, x);
        assert.ok(gap >= C.droneH + 6, `種子 ${seed}、第 ${(i * DT).toFixed(1)} 秒、x=${x}：空隙只有 ${gap}`);
      }
    }
  }
}));

// 正常玩的時候，150 秒後就是夜晚（只有蝙蝠），麻雀、斑鳩只在前面比較慢、比較少的時候出現。
// 把時段固定住再跑一次，檢查麻雀、斑鳩在最快、最多的時候也一直有路（N1 之前的 O4 範圍）
for (const [name, phase] of [['一直是白天', { dusk: 1e9, night: 1e9 }], ['一直是黃昏', { dusk: 0, night: 1e9 }]]) {
  test(`O4 ${name}（麻雀、斑鳩、蝙蝠混著）也每一步都有上下空隙（5 個種子，各 6 分鐘）`, () => {
    const saved = { ...C.phase };
    const savedClear = C.clearAt;
    C.clearAt = Infinity; // 先不要通關
    Object.assign(C.phase, phase);
    try {
      for (let seed = 1; seed <= 5; seed++) {
        const s = G.createGame(seed);
        s.hp = 1e9;
        for (let i = 0; i < Math.round(360 / DT); i++) {
          G.step(s, idle());
          const rects = s.obstacles.flatMap((o) => G.obstacleRects(o));
          for (let x = 0; x <= W - C.droneW; x += 2) {
            const gap = freeSpan(rects, x);
            assert.ok(gap >= C.droneH + 6, `${name}、種子 ${seed}、第 ${(i * DT).toFixed(1)} 秒、x=${x}：空隙只有 ${gap}`);
          }
        }
      }
    } finally {
      Object.assign(C.phase, saved);
      C.clearAt = savedClear;
    }
  });
}

test('O4 兩個固定障礙物（紅綠燈、行道樹、吊車、招牌）至少相隔 80 像素', () => noClear(() => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    const seen = new Set(); // 用物件本身追蹤，不靠陣列長度
    let lastX = null;
    for (let i = 0; i < Math.round(360 / DT); i++) {
      G.step(s, idle());
      for (const o of s.obstacles) {
        if (!G.OBSTACLE_TYPES.includes(o.type) || seen.has(o)) continue;
        seen.add(o);
        const at = s.scrollX + o.x;
        if (lastX !== null) assert.ok(at - lastX >= 79, `種子 ${seed}：只隔 ${at - lastX}`);
        lastX = at;
      }
    }
  }
}));

test('K3 60Hz 和 144Hz 螢幕，遊戲前進的步數一樣', () => {
  const count = (hz, seconds) => {
    let acc = 0;
    let steps = 0;
    for (let i = 0; i < hz * seconds; i++) {
      const r = G.advanceClock(acc, 1 / hz);
      acc = r.acc;
      steps += r.steps;
    }
    return steps;
  };
  const a = count(60, 10);
  const b = count(144, 10);
  assert.ok(Math.abs(a - 600) <= 1 && Math.abs(b - 600) <= 1, `60Hz ${a} 步，144Hz ${b} 步`);
});

test('K3 卡頓很久時，不會一次跳太遠', () => {
  const r = G.advanceClock(0, 5);
  assert.ok(r.steps <= 8);
});

test('同一個種子，結果完全一樣', () => {
  const a = G.createGame(42);
  const b = G.createGame(42);
  a.hp = b.hp = 1e9;
  const inp = { ...idle(), fire: true, aimX: 120, aimY: 150, right: true };
  run(a, inp, 30);
  run(b, inp, 30);
  assert.equal(a.score, b.score);
  assert.equal(a.obstacles.length, b.obstacles.length);
  assert.equal(a.smokers.length, b.smokers.length);
});

test('T1 行人分成三排，也有人走 S 型在排之間移動', () => {
  const feet = new Set();
  let weaveMin = Infinity;
  let weaveMax = -Infinity;
  const s = G.createGame(11);
  s.hp = 1e9;
  for (let i = 0; i < Math.round(180 / DT); i++) { // 走 S 型的年輕人只在夜晚出現（N3）
    G.step(s, idle());
    for (const p of s.smokers) {
      if (p.move === 'weave') {
        weaveMin = Math.min(weaveMin, p.y + C.smokerH);
        weaveMax = Math.max(weaveMax, p.y + C.smokerH);
      } else feet.add(p.y + p.h); // 蹲著的人比較矮，腳的位置一樣
    }
  }
  assert.deepEqual([...feet].sort((a, b) => a - b), LANES, '站著和直走的人在三排上');
  assert.ok(weaveMin <= LANES[0] + 1 && weaveMax >= LANES[2] - 1, `S 型走的範圍 ${weaveMin}～${weaveMax}`);
});

test('T1 四種外型都會出現（12-08 加 8+9 飆車族；12-09 工地師傅拿掉）', () => {
  const looks = new Set();
  for (const seed of [12, 13, 14]) {
  const s = G.createGame(seed);
  s.hp = 1e9;
  for (let i = 0; i < Math.round(180 / DT); i++) { // 年輕人只在夜晚（N3）
    G.step(s, idle());
    for (const p of s.smokers) looks.add(p.look);
  }
  }
  assert.deepEqual([...looks].sort(), [0, 2, 3, 4]);
});

test('O1 麻雀三隻一群、飛得快；斑鳩一隻、飛得慢', () => {
  const s = G.createGame(21);
  s.hp = 1e9;
  let sparrowGroups = 0;
  let doves = 0;
  const seen = new WeakSet();
  for (let i = 0; i < Math.round(120 / DT); i++) {
    G.step(s, idle());
    const added = s.obstacles.filter((o) => !seen.has(o));
    added.forEach((o) => seen.add(o));
    const sp = added.filter((o) => o.type === 'sparrow').length;
    if (sp) {
      assert.equal(sp, 3, '麻雀一次來三隻');
      sparrowGroups++;
    }
    doves += added.filter((o) => o.type === 'dove').length;
  }
  assert.ok(sparrowGroups > 0 && doves > 0);
  assert.ok(C.sparrow.extra > C.dove.extra * 3, '麻雀要明顯比斑鳩快');
  assert.ok(C.dove.w > C.sparrow.w, '斑鳩比麻雀大');
});

test('O1 斑鳩邊飛邊叫「咕」，字塊會飄走並消失', () => {
  const s = quiet();
  s.obstacles.push({ type: 'dove', x: 200, y: 40, baseY: 40, age: 0, cooIn: 0.3, cooCount: 0 });
  let maxCoo = 0;
  let sawCoo = false;
  for (let i = 0; i < Math.round(6 / DT); i++) {
    G.step(s, idle());
    const n = s.obstacles.filter((o) => o.type === 'coo').length;
    if (n) sawCoo = true;
    maxCoo = Math.max(maxCoo, n);
  }
  assert.ok(sawCoo, '要有「咕」');
  assert.ok(maxCoo <= 4, '同時最多幾個字：' + maxCoo);
  // 斑鳩飛走後，字也要在 life 秒內消失
  s.obstacles = s.obstacles.filter((o) => o.type === 'coo');
  run(s, idle(), C.coo.life + 0.1);
  assert.equal(s.obstacles.length, 0);
});

test('O1 行道樹上站著黑冠麻鷺：平常縮脖子，無人機靠近才伸長（12-09），伸長時變高，撞到也會扣血', () => {
  let seq = [0.5, 0.1]; // 第一個決定樹高，第二個 < 0.4 代表有麻鷺
  const r = () => seq.shift();
  const o = { ...G.makeObstacle('tree', r), x: 100, age: 0 };
  assert.equal(o.heron, true);
  const topWith = (droneX) => {
    const s = quiet();
    s.drone = { x: droneX, y: 10, vy: 0 };
    const t = { ...o, x: 140 };
    s.obstacles.push(t);
    G.step(s, idle());
    return { up: G.heronUp(t), top: Math.min(...G.obstacleRects(t).map((q) => q.y)), top0: t.top };
  };
  for (const x of [10, 60, 180, 230]) {
    const r = topWith(x);
    assert.equal(r.up, false, `無人機在 x ${x}，離很遠：縮著`);
    assert.equal(r.top, r.top0 - C.heron.down, '縮脖子的高度');
  }
  for (const x of [100, 130, 150]) {
    const r = topWith(x);
    assert.equal(r.up, true, `無人機在 x ${x}，靠近：伸長`);
    assert.equal(r.top, r.top0 - C.heron.up, '伸長的高度');
  }
  assert.ok(C.heron.up - C.heron.down >= 6, '兩個樣子要差很多');
  const s = quiet();
  s.drone = { x: 100 - 6, y: o.top - C.heron.down + 2, vy: 0 };
  s.obstacles.push(o);
  G.step(s, idle());
  assert.equal(s.hp, C.hp - 1);
});

test('O1 招牌是一串疊在牆上的直立招牌，中間的縫飛不過去', () => {
  for (let k = 0; k < 20; k++) {
    let n = k;
    const r = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
    const o = G.makeObstacle('sign', r);
    assert.ok(o.signs.length >= 1);
    const ys = o.signs.map((q) => [q.y, q.y + q.h]).sort((a, b) => a[0] - b[0]);
    assert.ok(ys[0][0] <= 0, '最上面接到畫面頂端');
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i][0] - ys[i - 1][1] < 6, '縫要比無人機小');
    for (const q of o.signs) assert.ok(G.SIGN_TEXTS.includes(q.text));
  }
});

// ---------- 第二階段：路人、煙圈、每種人的行為、場景 ----------
function walkerAt(s, kind, x, opts = {}) {
  const p = { kind, x, y: GROUND_Y - (opts.h || C.smokerH), h: opts.h || C.smokerH, walk: opts.walk || 0, state: 'ok', age: 0, sniffIn: 9, sniff: 0 };
  s.walkers.push(p);
  return p;
}
const flatShot = (s, x, y) => s.waters.push({ x, y, vx: C.waterSpeed, vy: 0, ox: x, oy: y });

test('P1 噴到不抽菸的路人扣 50 分，停在原地滴水，不能再被噴到', () => {
  const s = quiet();
  s.score = 120;
  const p = walkerAt(s, 'queue', 120);
  flatShot(s, 90, 140);
  run(s, idle(), 0.3);
  assert.equal(s.score, 120 - C.penalty);
  assert.equal(p.state, 'wet');
  assert.ok(s.popups.some((q) => q.text === '-' + C.penalty && q.bad), '跳出紅色 -50');
  // 過了擋水的時間再噴一次：水穿過去，打到後面抽菸的人
  run(s, idle(), C.shield);
  const behind = smokerAt(s, p.x + 40);
  behind.move = 'stand';
  flatShot(s, p.x - 30, 140);
  run(s, idle(), 0.4);
  assert.equal(behind.state, 'fleeing', '水穿過滴水的路人');
  assert.equal(s.score, 120 - C.penalty + C.hitScore, '不會再扣分');
});

test('P1 分數最低是 0，不會變負的', () => {
  const s = quiet();
  s.score = 30;
  walkerAt(s, 'queue', 120);
  flatShot(s, 90, 140);
  run(s, idle(), 0.3);
  assert.equal(s.score, 0);
});

test('P1 滴水的路人停在原地（只跟著地面捲動）', () => {
  const s = quiet();
  const p = walkerAt(s, 'student', 150, { walk: -1 });
  p.state = 'wet';
  p.wetT = 0;
  const x = p.x;
  G.step(s, idle());
  assert.ok(Math.abs(p.x - (x - C.baseScroll * DT)) < 1e-9);
});

test('P2 藍白拖阿伯會間歇往上吐煙圈，煙圈往上飄、到半空中散掉', () => {
  const s = quiet();
  const p = smokerAt(s, 120);
  Object.assign(p, { look: 2, move: 'stand', ringIn: 0.1 });
  s.time = 0;
  let ring = null;
  for (let i = 0; i < 20 && !ring; i++) {
    p.x = 120;
    G.step(s, idle());
    ring = s.obstacles.find((o) => o.type === 'ring');
  }
  assert.ok(ring, '要吐出煙圈');
  const y = ring.y;
  G.step(s, idle());
  assert.ok(ring.y < y, '往上飄');
  assert.ok(p.ringIn >= C.ring.every[0] - 0.1, '下一個要等一陣子');
  ring.x = W - 10; // 放到右邊，飄到頂之前不會先捲出畫面
  run(s, idle(), (ring.y - C.ring.top) / C.ring.rise + 0.1);
  assert.ok(ring.x > 0, '還在畫面裡');
  assert.ok(!s.obstacles.includes(ring), '飄到半空中就散掉，不是飄出畫面才消失');
});

test('P2 煙圈不是瞄準無人機：只往正上方飄', () => {
  const s = quiet();
  s.obstacles.push({ type: 'ring', x: 100, y: 110, age: 0 });
  s.drone = { x: 20, y: 30, vy: 0 };
  const o = s.obstacles[0];
  G.step(s, idle());
  assert.ok(Math.abs(o.x - (100 - C.baseScroll * DT)) < 1e-9, '水平只跟著地面捲動');
});

test('P2 水可以打散煙圈，打散不加分；撞到煙圈扣血', () => {
  const s = quiet();
  s.obstacles.push({ type: 'ring', x: 120, y: 60, age: 0 });
  flatShot(s, 90, 63);
  run(s, idle(), 0.3);
  assert.equal(s.obstacles.length, 0, '打散了');
  assert.equal(s.score, 0, '不加分');
  const s2 = quiet();
  s2.obstacles.push({ type: 'ring', x: 100, y: 60, age: 0 });
  s2.drone = { x: 97, y: 59, vy: 0 };
  G.step(s2, idle());
  assert.equal(s2.hp, C.hp - 1);
});

test('P2 旁邊有樹時不吐煙圈（O4）', () => {
  const s = quiet();
  treeAt(s, 130, 80);
  const p = smokerAt(s, 120);
  Object.assign(p, { look: 2, move: 'stand', ringIn: 0.05 });
  for (let i = 0; i < 10; i++) G.step(s, idle());
  assert.equal(s.obstacles.filter((o) => o.type === 'ring').length, 0);
});

test('P3 上班族走一走會停下來看手機', () => {
  const s = quiet();
  const p = smokerAt(s, 150);
  Object.assign(p, { look: 0, move: 'walk', walk: -1, phoneIn: 0.05, phone: 0 });
  let stopped = 0;
  for (let i = 0; i < Math.round(1 / DT); i++) {
    const x = p.x;
    G.step(s, idle());
    if (Math.abs(p.x - x + C.baseScroll * DT) < 1e-9) stopped++;
  }
  assert.ok(stopped * DT >= C.phone.stop - 0.3 || stopped > 30, '要停下來一陣子：' + stopped);
});

test('12-09 工地師傅拿掉：白天、黃昏、夜晚、下棋和火鍋旁邊都不會出現', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    for (let i = 0; i < Math.round(C.clearAt / DT) - 10; i++) {
      G.step(s, idle());
      s.inv = 1e9;
      assert.ok(!s.smokers.some((p) => p.look === 1), '第 ' + seed + ' 局 ' + s.time.toFixed(1) + ' 秒出現工地師傅');
    }
  }
});

test('P3 學生經過抽菸的人旁邊會加快腳步，離開後恢復', () => {
  const s = quiet();
  const st = walkerAt(s, 'student', 200, { walk: -1 });
  const sm = smokerAt(s, 200 - C.smellRange * 3);
  sm.move = 'stand';
  let x = st.x;
  G.step(s, idle());
  const slow = (st.x - x) / DT + C.baseScroll;
  st.x = sm.x + 10;
  x = st.x;
  G.step(s, idle());
  const fast = (st.x - x) / DT + C.baseScroll;
  assert.ok(Math.abs(slow + C.walkSpeed) < 1e-6, '平常速度');
  assert.ok(Math.abs(fast + C.walkSpeed * C.studentRush) < 1e-6, '聞到煙味加速');
  assert.equal(st.rush, true, '摀鼻子');
});

test('P3 狗停下來聞，人也跟著停', () => {
  const s = quiet();
  const p = walkerAt(s, 'dog', 150, { walk: 1 });
  p.sniffIn = 0.02;
  run(s, idle(), 0.1);
  const x = p.x;
  G.step(s, idle());
  assert.ok(Math.abs(p.x - (x - C.baseScroll * DT)) < 1e-9, '停下來');
});

test('P3 紅燈時會走動的路人也停下來（T5）', () => {
  const s = quiet();
  s.time = C.signalPeriod * 1.5;
  s.obstacles.push({ ...G.makeObstacle('light', () => 0.5), x: 100, age: 0 });
  const p = walkerAt(s, 'student', 105, { walk: -1 });
  const x = p.x;
  G.step(s, idle());
  assert.ok(Math.abs(p.x - (x - C.baseScroll * G.speedMul(s.time) * DT)) < 1e-9);
});

test('P4 場景：樹下下象棋、放學、公車站排隊（只有一個抽菸）、遛狗都會出現', () => {
  const seen = { chess: false, student: 0, bus: false, dog: false };
  for (let seed = 1; seed <= 6; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    const counted = new Set();
    for (let i = 0; i < Math.round(90 / DT); i++) {
      G.step(s, idle());
      for (const o of s.props) {
        if (counted.has(o)) continue;
        counted.add(o);
        if (o.type === 'chess' || o.type === 'hotpot') {
          // 12-08：黃昏在樹幹左邊下棋，夜晚在右邊圍爐吃火鍋（12-09：黃昏有時也是火鍋，但還是在左邊）
          const left = G.phaseAt(s.time) === 'dusk' || C.weapon === 'banana'; // 12-10 香蕉皮局一律在左邊
          if (!left) assert.equal(o.type, 'hotpot');
          const tree = s.obstacles.find((q) => q.type === 'tree' && Math.abs((left ? q.x - 24 : q.x + 16) - o.x) < 1);
          assert.ok(tree, `棋桌在樹${left ? '左' : '右'}邊`);
          assert.ok(G.phaseAt(s.time) !== 'day', '白天沒有下棋');
          const players = s.walkers.filter((p) => p.kind === 'chess' && Math.abs(p.x - o.x) < 15);
          assert.equal(players.length, 2, '兩個阿公');
          assert.ok(players.every((p) => p.x >= W), '人不會一出來就在畫面裡');
          assert.ok(s.smokers.some((p) => p.group && Math.abs(p.x - o.x - (o.type === 'hotpot' ? (left ? -16 : 20) : 0)) < 6), '旁邊有抽菸的人在看');
          seen.chess = true;
        }
        if (o.type === 'bus' || o.type === 'stall') {
          const end = o.x + (o.type === 'stall' ? 42 : 12) + 33; // 鹹酥雞攤比站牌寬
          const queue = s.walkers.filter((p) => p.kind === 'queue' && p.group && p.x > o.x && p.x < end);
          const smokers = s.smokers.filter((p) => p.x > o.x && p.x < end && p.lane === 1);
          assert.equal(queue.length + smokers.length, 3, '排三個人');
          assert.equal(smokers.length, 1, '其中一個在抽菸');
          // 12-08：黃昏抽菸的人在最左邊；夜晚在中間或右邊
          const ahead = queue.filter((p) => p.x < smokers[0].x).length;
          if (G.phaseAt(s.time) === 'dusk') assert.equal(ahead, 0, '黃昏：抽菸的在最左邊');
          else assert.ok(ahead >= 1, '夜晚：抽菸的在中間或右邊');
          seen.bus = true;
        }
      }
      for (const p of s.walkers) {
        if (counted.has(p)) continue;
        counted.add(p);
        if (p.kind === 'student') seen.student++;
        if (p.kind === 'dog') seen.dog = true;
      }
    }
  }
  assert.ok(seen.chess && seen.bus && seen.dog && seen.student >= 4, JSON.stringify(seen));
});

// 剛被打中的人擋水一下（12-07 使用者決定：按住連射時，不會一下子掃過好幾個人）
function shieldCase(first) {
  const s = quiet();
  const front = first === 'smoker' ? smokerAt(s, 120) : walkerAt(s, 'queue', 120);
  front.move = 'stand';
  front.y = GROUND_Y - C.smokerH;
  // 後面的人放遠一點：跑走的人往右跑，半秒內不會跑過他（跑過去之後本來就擋不到）
  const behind = smokerAt(s, 235);
  behind.move = 'stand';
  behind.y = GROUND_Y - C.smokerH;
  const t0 = s.time;
  let firstHitAt = null;
  let behindAt = null;
  // 一直從左邊平射（像按住滑鼠），每 1/12 秒一發
  for (let i = 0; i < Math.round(1.5 / DT); i++) {
    if (i % 5 === 0) flatShot(s, 95, 140);
    G.step(s, idle());
    if (firstHitAt === null && front.state !== (first === 'smoker' ? 'smoking' : 'ok')) firstHitAt = s.time - t0;
    if (behindAt === null && behind.state === 'fleeing') behindAt = s.time - t0;
  }
  return { firstHitAt, behindAt, s };
}

test('T3 按住連射：剛被打中的人擋水半秒，之後水才穿過去打到後面的人', () => {
  const { firstHitAt, behindAt } = shieldCase('smoker');
  assert.ok(firstHitAt !== null && behindAt !== null, '兩個都要打到');
  assert.ok(behindAt - firstHitAt >= C.shield, '後面的人至少隔半秒：' + (behindAt - firstHitAt).toFixed(2));
  // 辣椒醬版：跑走的人辣到亂跑、會往回跑，水追上他的時間不一定，所以多留 0.1 秒
  assert.ok(behindAt - firstHitAt < C.shield + 0.3, '過了半秒就打得到：' + (behindAt - firstHitAt).toFixed(2));
});

test('P1 按住連射：噴錯的路人也擋水半秒，不會馬上連帶噴到後面的人', () => {
  const { firstHitAt, behindAt, s } = shieldCase('walker');
  assert.ok(firstHitAt !== null && behindAt !== null);
  assert.ok(behindAt - firstHitAt >= C.shield);
  assert.equal(s.score, C.hitScore, '-50 之後 +100，最低 0：0→0→100');
});

test('P2 藍白拖阿伯走進畫面後很快吐第一個煙圈，在畫面外不吐（12-07 試玩：原本常常沒吐就走掉）', () => {
  const s = quiet();
  const p = smokerAt(s, W + 40);
  Object.assign(p, { look: 2, move: 'stand', ringIn: 0.2 }); // 倒數很短：如果在畫面外就倒數，會在畫面外吐
  let ring = null;
  for (let i = 0; i < Math.round(4 / DT) && !ring; i++) {
    G.step(s, idle());
    ring = s.obstacles.find((o) => o.type === 'ring');
  }
  assert.ok(ring, '要吐出煙圈');
  assert.ok(ring.x + 3 <= W - 16, '在畫面裡才吐：' + ring.x.toFixed(1));
  const s2 = quiet();
  const p2 = smokerAt(s2, W + 4);
  Object.assign(p2, { look: 2, move: 'stand', ringIn: C.ring.first[1] }); // 最慢的情況
  let ring2 = null;
  for (let i = 0; i < Math.round(4 / DT) && !ring2; i++) {
    G.step(s2, idle());
    ring2 = s2.obstacles.find((o) => o.type === 'ring');
  }
  assert.ok(ring2 && ring2.x > W * 0.6, '走進畫面不到三分之一就吐');
});

test('P2 遊戲裡出現的藍白拖阿伯，進畫面後最多 0.9 秒就吐第一個', () => {
  const s = G.createGame(3);
  s.hp = 1e9;
  const seen = new Set();
  for (let i = 0; i < Math.round(90 / DT); i++) {
    G.step(s, idle());
    for (const p of s.smokers) {
      if (p.look !== 2 || seen.has(p)) continue;
      seen.add(p);
      assert.ok(p.ringIn <= C.ring.first[1], '剛出現時的倒數：' + p.ringIn.toFixed(2));
    }
  }
  assert.ok(seen.size >= 3);
});

// ---------- 第三階段：時段（N）、手機搖桿（R） ----------
test('N1 30 秒轉黃昏、60 秒轉夜晚，每次 5 秒慢慢變色，之後一直是夜晚（12-08：30 秒就換階段）', () => {
  assert.equal(G.phaseAt(0), 'day');
  assert.equal(G.phaseAt(29.9), 'day');
  assert.equal(G.phaseAt(30), 'dusk');
  assert.equal(G.phaseAt(59.9), 'dusk');
  assert.equal(G.phaseAt(60), 'night');
  assert.equal(G.phaseAt(9999), 'night');
  assert.deepEqual(G.phaseMix(20), { from: 'day', to: 'dusk', t: 0 });
  assert.deepEqual(G.phaseMix(32.5), { from: 'day', to: 'dusk', t: 0.5 });
  assert.deepEqual(G.phaseMix(45), { from: 'day', to: 'dusk', t: 1 });
  assert.deepEqual(G.phaseMix(62.5), { from: 'dusk', to: 'night', t: 0.5 });
  assert.deepEqual(G.phaseMix(500), { from: 'dusk', to: 'night', t: 1 });
});

// 跑幾局，記下每個人、每隻鳥第一次出現時是哪個時段
function whoAppears(seeds, seconds) {
  const out = { day: new Set(), dusk: new Set(), night: new Set() };
  for (const seed of seeds) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    const seen = new Set();
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      G.step(s, idle());
      const ph = G.phaseAt(s.time);
      for (const p of s.smokers) if (!seen.has(p)) seen.add(p), out[ph].add(['', 'worker', 'uncle', 'youth', 'biker'][p.look] || 'office');
      for (const p of s.walkers) if (!seen.has(p)) seen.add(p), out[ph].add(p.kind);
      for (const o of s.obstacles) if (!seen.has(o)) seen.add(o), out[ph].add(o.type);
      for (const o of s.props) if (!seen.has(o)) seen.add(o), out[ph].add(o.type);
    }
  }
  return out;
}

test('N3、N4 每個時段出現的人和鳥不一樣', () => {
  const a = whoAppears([1, 2, 3, 4, 5, 6, 7, 8], 100);
  const has = (ph, list) => list.forEach((k) => assert.ok(a[ph].has(k), `${ph} 要有 ${k}`));
  const not = (ph, list) => list.forEach((k) => assert.ok(!a[ph].has(k), `${ph} 不會有 ${k}`));
  // 12-08：白天只有一個一個的人（沒有排隊、下棋）；黃昏沒有蝙蝠
  has('day', ['office', 'uncle', 'dog', 'student', 'sparrow', 'dove']);
  not('day', ['worker', 'youth', 'jogger', 'nheron', 'queue', 'chess', 'bus', 'stall', 'hotpot']);
  has('dusk', ['office', 'uncle', 'student', 'dog', 'queue', 'chess', 'sparrow', 'dove']);
  not('dusk', ['worker']);
  has('night', ['youth', 'office', 'uncle', 'jogger', 'dog', 'queue', 'chess', 'stall', 'hotpot', 'nheron', 'delivery', 'biker']);
  not('day', ['biker']);
  not('night', ['student', 'sparrow', 'dove', 'bus', 'worker']); // 12-08：夜晚排鹹酥雞、圍爐吃火鍋；蝙蝠都拿掉，換成夜鷺
  has('day', ['delivery']);
  for (const ph of ['day', 'dusk', 'night']) assert.ok(!a[ph].has('bat'), `${ph} 沒有蝙蝠`);
});

test('12-09 夜晚的新東西黃昏先零散出現：每種都有，但都比黃昏原本的少；火鍋、鹹酥雞攤抽菸的人仍在好噴的位置', () => {
  const old = { ...C.phase };
  Object.assign(C.phase, { dusk: 0, night: 1e9 }); // 一直是黃昏
  const n = { youth: 0, biker: 0, jogger: 0, pair: 0, lone: 0, nheron: 0, birds: 0, stall: 0, bus: 0, hotpot: 0, chess: 0 };
  try {
    for (let seed = 1; seed <= 12; seed++) {
      const s = G.createGame(seed);
      s.hp = 1e9;
      const seen = new Set();
      for (let i = 0; i < Math.round(60 / DT); i++) {
        G.step(s, idle());
        s.inv = 1e9;
        for (const p of s.smokers) {
          if (seen.has(p)) continue;
          seen.add(p);
          if (p.group) continue;
          if (p.move === 'ride') {
            n.biker++;
            assert.ok(p.x > W - 6 && p.walk < 0, '飆車族從右邊外面出現、往左騎（12-09）：x=' + p.x);
          }
          else if (p.look === 3 && p.face === 1) n.pair++; // 兩個一起的：左邊那個面向右（對著同伴）
          else if (p.look === 3 && p.move === 'weave') n.youth++; // 自己一個人走 S 型的（兩個一起的右邊那個不算）
          else if (p.look === 3) continue;
          else n.lone++;
        }
        for (const p of s.walkers) if (!seen.has(p)) seen.add(p), p.kind === 'jogger' && n.jogger++;
        for (const o of s.obstacles) {
          if (seen.has(o)) continue;
          seen.add(o);
          if (o.type === 'nheron') n.nheron++;
          else if (o.type === 'dove') n.birds++;
          else if (o.type === 'sparrow') n.birds += 1 / 3; // 麻雀三隻一群算一次
        }
        for (const o of s.props) {
          if (seen.has(o)) continue;
          seen.add(o);
          n[o.type]++;
          if (o.type === 'hotpot') {
            // 黃昏的火鍋在樹左邊，抽菸的人蹲在最左邊（左邊沒有別人擋）
            const tree = s.obstacles.find((q) => q.type === 'tree' && Math.abs(q.x - 24 - o.x) < 1);
            assert.ok(tree, '黃昏的火鍋在樹左邊');
            const sm = s.smokers.find((p) => p.group && Math.abs(p.x - (o.x - 16)) < 2);
            assert.ok(sm, '抽菸的人在火鍋左邊');
            assert.ok(!s.walkers.some((p) => p.group === sm.group && p.x < sm.x), '他左邊沒有同桌的人');
          }
        }
      }
    }
  } finally {
    Object.assign(C.phase, old);
  }
  for (const k of ['youth', 'biker', 'jogger', 'pair', 'nheron', 'stall', 'hotpot']) assert.ok(n[k] > 0, `黃昏要有 ${k}：${JSON.stringify(n)}`);
  assert.ok(n.youth + n.biker + n.pair < n.lone / 3, `夜晚的抽菸的人只是零散出現：${JSON.stringify(n)}`);
  assert.ok(n.nheron < n.birds / 3, `夜鷺只是零散出現：${JSON.stringify(n)}`);
  assert.ok(n.stall < n.bus, `鹹酥雞攤比公車站少：${JSON.stringify(n)}`);
  assert.ok(n.hotpot < n.chess, `火鍋比下棋少：${JSON.stringify(n)}`);
});

test('N3 夜晚騎樓下兩個年輕人面對面站著抽菸', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    s.time = C.phase.night;
    for (let i = 0; i < Math.round(60 / DT); i++) {
      G.step(s, idle());
      const pair = s.smokers.filter((p) => p.look === 3 && p.move === 'stand' && p.lane === 0);
      for (const p of pair) {
        const q = pair.find((o) => o !== p && Math.abs(o.x - p.x - 10) < 0.01);
        if (q) {
          assert.equal(p.face, 1, '左邊的面向右');
          assert.equal(q.face, 0, '右邊的面向左');
          return;
        }
      }
    }
  }
  assert.fail('沒有出現兩個年輕人一起');
});

test('N3 夜跑的人跑得比走路快很多', () => {
  const s = quiet();
  const p = walkerAt(s, 'jogger', 150, { walk: -1 });
  const x = p.x;
  G.step(s, idle());
  assert.ok(Math.abs((p.x - x) / DT + C.baseScroll + C.jogSpeed) < 1e-6);
  assert.ok(C.jogSpeed >= C.walkSpeed * 3);
});

test('N4 夜鷺：站著撞不到；走到畫面中間附近，旁邊的路人喊「企鵝！」，夜鷺嚇一跳後往上飛，飛起來才會撞', () => {
  const s = quiet();
  s.time = C.phase.night;
  const o = { type: 'nheron', state: 'stand', x: 160, y: GROUND_Y - C.nheron.standH + 2, age: 0, shoutX: 140 };
  s.obstacles.push(o);
  const who = walkerAt(s, 'queue', 176);
  assert.deepEqual(G.obstacleRects(o), [], '站著的時候撞不到');
  let t = 0;
  while (o.state === 'stand' && t < 3) {
    G.step(s, idle());
    t += DT;
  }
  assert.equal(o.state, 'shout');
  assert.ok(o.x < 140 && o.x > 130, '走到 shoutX 才喊');
  assert.ok(who.shout > 0, '旁邊的路人喊');
  assert.ok(s.events.includes('penguin'));
  for (let i = 0; i < Math.round(C.nheron.takeoff / DT) + 1; i++) G.step(s, idle());
  assert.equal(o.state, 'fly');
  const y = o.y;
  G.step(s, idle());
  assert.ok(o.y < y, '往上飛');
  assert.equal(G.obstacleRects(o).length, 1, '飛起來會撞');
});

test('12-09 夜鷺看得到：最快捲動時，站著被喊至少 0.8 秒、在畫面裡飛起來、飛的樣子至少看得到 0.6 秒', () => {
  for (const shoutX of C.nheron.shoutX) {
    const s = quiet();
    s.time = 80; // 夜晚、捲動最快
    s.hp = 1e9;
    const o = { type: 'nheron', state: 'stand', x: W + 4, y: GROUND_Y - C.nheron.standH + 2, age: 0, shoutX };
    s.obstacles.push(o);
    let stand = 0;
    let fly = 0;
    let takeoffX = null;
    for (let i = 0; i < 6 / DT && !o.dead && s.mode === 'play'; i++) {
      s.inv = 1e9;
      G.step(s, idle());
      const on = o.x < W && o.x + C.nheron.w > 0 && o.y + C.nheron.h > 0;
      if (o.state === 'fly' && takeoffX === null) takeoffX = o.x;
      if (on && o.state !== 'fly') stand += DT;
      if (on && o.state === 'fly') fly += DT;
    }
    assert.ok(takeoffX !== null && takeoffX > 0, `x ${shoutX}：在畫面裡飛起來（${takeoffX}）`);
    assert.ok(stand >= 0.8, `x ${shoutX}：站著只看得到 ${stand.toFixed(2)} 秒`);
    assert.ok(fly >= 0.6, `x ${shoutX}：飛只看得到 ${fly.toFixed(2)} 秒（12-09 改垂直往上飛，跟著街道捲走，看得到的時間比較短）`);
  }
  // 旁邊有障礙物、拖到太左邊：起飛時已經捲出畫面，就不喊了
  const s = quiet();
  s.time = 80;
  const o = { type: 'nheron', state: 'stand', x: 60, y: GROUND_Y - C.nheron.standH + 2, age: 0, shoutX: 175 };
  s.obstacles.push(o);
  G.step(s, idle());
  assert.equal(o.state, 'stand', '0.6 秒後已經在畫面外，不喊');
});

test('12-09 夜鷺垂直往上飛：飛起來也跟著街道捲動（不往右飄），會從畫面左半邊、無人機會在的高度經過', () => {
  for (const time of [45, 80]) {
    const s = quiet();
    s.time = time;
    s.hp = 1e9;
    const o = { type: 'nheron', state: 'fly', x: 150, y: GROUND_Y - 10, age: 0, shoutX: 0 };
    const tree = { type: 'light', x: 150, age: 0 };
    s.obstacles.push(o, tree);
    let leftLow = false;
    for (let i = 0; i < 3 / DT && !o.dead && o.x > -C.nheron.w; i++) {
      s.inv = 1e9;
      const [x0, tx0] = [o.x, tree.x];
      G.step(s, idle());
      assert.ok(Math.abs((x0 - o.x) - (tx0 - tree.x)) < 1e-9, '和路邊的東西一起捲動');
      if (o.x < W / 2 && o.y < SKY_BOTTOM - 20) leftLow = true;
    }
    assert.ok(leftLow, `第 ${time} 秒：飛到畫面左半邊時已經在無人機會飛的高度`);
  }
});

test('12-09 晚上沒有吊車（黑黑的看不到），改成會發光的招牌', () => {
  let night = 0;
  let signs = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    while (s.mode === 'play') {
      s.inv = 1e9;
      const before = new Set(s.obstacles);
      G.step(s, idle());
      for (const o of s.obstacles) {
        if (before.has(o)) continue;
        if (s.time >= C.phase.night - C.noCraneBefore) {
          night++;
          assert.notEqual(o.type, 'crane', `seed ${seed} 第 ${s.time.toFixed(1)} 秒出現吊車`);
          if (o.type === 'sign') signs++;
        }
      }
    }
  }
  assert.ok(night > 0 && signs > 0, '晚上還是有招牌');
});

test('8+9 飆車族（夜晚）騎機車從前面（右邊）迎面衝過來、邊騎邊抽菸，可以噴；不停紅燈（12-09）', () => {
  const s = quiet();
  s.time = 200;
  s.smokers.push({ kind: 'smoker', x: 200, y: LANES[2] - 14, h: 14, w: 16, lane: 2, move: 'ride', look: 4, walk: -1, face: 0, state: 'smoking', age: 0, seen: true });
  const b = s.smokers[0];
  const x = b.x;
  G.step(s, idle());
  assert.ok(x - b.x > C.bikerSpeed * DT * 0.9 + C.baseScroll * DT, '往左衝，比路邊的東西快：' + (x - b.x));
  assert.ok(C.bikerSpeed > C.walkSpeed && C.bikerSpeed < C.jogSpeed, '比走路快、比夜跑慢，還噴得到');
});

test('外送機車從後面（左邊）騎上來，比捲動最快時還快；被噴到算誤傷', () => {
  const s = quiet();
  s.time = 200; // 捲動最快
  const p = walkerAt(s, 'delivery', -20, { walk: 1 });
  const x = p.x;
  G.step(s, idle());
  assert.ok(p.x > x, '往右前進：' + (p.x - x));
  assert.ok(C.deliverySpeed > C.baseScroll * C.maxSpeedMul);
});


test('留友看：噴中排隊或圍爐的抽菸的人，同一組還沒被噴到的路人大約一半機會喊，頭上冒讚或愛心；自己一個人的不會', () => {
  let cheers = 0;
  const icons = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const s = quiet(seed);
    const p = smokerAt(s, 120);
    p.group = 1;
    const mate = walkerAt(s, 'queue', 140);
    mate.group = 1;
    const wet = walkerAt(s, 'queue', 160);
    wet.group = 1;
    wet.state = 'wet';
    const other = walkerAt(s, 'queue', 180);
    other.group = 2;
    shootAt(s, 124, GROUND_Y - C.smokerH - 10);
    run(s, idle(), 0.2);
    assert.equal(p.state, 'fleeing');
    assert.ok(!wet.cheer && !other.cheer, '被噴濕的、別組的不喊');
    if (mate.cheer > 0) {
      cheers += 1;
      icons.add(mate.cheerIcon);
    }
  }
  assert.ok(cheers > 70 && cheers < 130, '大約一半：' + cheers);
  assert.deepEqual([...icons].sort(), ['heart', 'like']);
  // 自己一個人的抽菸的人：旁邊的路人不會喊
  const s = quiet(3);
  const p = smokerAt(s, 120);
  const w = walkerAt(s, 'queue', 140);
  s.actRandom = () => 0;
  shootAt(s, 124, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  assert.equal(p.state, 'fleeing');
  assert.ok(!w.cheer, '不是同一組');
});

test('留友看：排隊、圍爐生出來時，抽菸的人和旁邊的路人是同一組', () => {
  let queue = 0;
  let pot = 0;
  for (let seed = 1; seed <= 40; seed++) { // 每一局都查（不要找到一組就停，才抓得到抽菸的在中間的排法）
    const s = G.createGame(seed);
    s.time = 70;
    s.clearAt = Infinity;
    for (let i = 0; i < 600; i++) G.step(s, idle());
    const groups = new Set(s.smokers.filter((p) => p.group && p.x > 20 && p.x < W).map((p) => p.group)); // 還在畫面裡的（太左邊的旁邊的人可能已經捲走）
    for (const g of groups) {
      const mates = s.walkers.filter((w) => w.group === g);
      assert.equal(mates.length, 2, '排隊、圍爐都是兩個路人加一個抽菸的人（12-08：鹹酥雞攤最後一個人曾經一出生就被刪掉）');
      if (mates[0].kind === 'queue') queue += 1;
      if (mates[0].kind === 'chess') pot += 1;
    }
  }
  assert.ok(queue && pot, '排隊 ' + queue + '、圍爐 ' + pot);
});

test('R2 手機搖桿：拖越遠飛越快，最快和鍵盤一樣', () => {
  const s = quiet();
  s.drone = { x: 100, y: 50, vy: 0 };
  G.step(s, { ...idle(), stickX: 0.5, stickY: 0 });
  assert.ok(Math.abs(s.drone.x - (100 + 0.5 * C.droneSpeed * DT)) < 1e-9, '拖一半，速度一半');
  s.drone = { x: 100, y: 50, vy: 0 };
  G.step(s, { ...idle(), stickX: 3, stickY: 4 });
  assert.ok(Math.abs(Math.hypot(s.drone.x - 100, s.drone.y - 50) - C.droneSpeed * DT) < 1e-9, '拖很遠，最快和鍵盤一樣');
});

// ---------- 第四階段：遊戲會結束（E） ----------
test('E1 撐到第 90 秒就通關（12-08：原本 180）：剩下的血每格加 300 分；天色變亮時無人機停著，再往右上飛走（12-11）', () => {
  const s = quiet();
  s.hp = 2;
  s.score = 500;
  s.time = 89.5; // 90 秒是使用者定的（原本 180，12-08 縮短一半）
  run(s, idle(), 0.4);
  assert.equal(s.mode, 'play', '還沒到 90 秒');
  run(s, idle(), 0.2);
  assert.equal(s.mode, 'clearing');
  assert.deepEqual(s.ending, { kind: 'clear' });
  assert.equal(s.bonus, 600, '剩 2 格血 ×300');
  assert.equal(s.score, 1100);
  assert.ok(s.events.includes('clear'));
  const x = s.drone.x;
  const y = s.drone.y;
  run(s, idle(), C.dawn.light - 0.2);
  assert.equal(s.drone.x, x, '天色變亮時停在原地');
  assert.equal(s.drone.y, y);
  run(s, idle(), 1);
  assert.ok(s.drone.x > x && s.drone.y < y, '往右上飛走');
  assert.equal(s.mode, 'clearing');
  run(s, idle(), C.dawn.light + C.dawn.fly - (C.dawn.light - 0.2) - 1 + 0.1);
  assert.equal(s.mode, 'over');
});

test('E1 通關後撞到東西不扣血、水不算分', () => {
  const s = quiet();
  s.time = C.clearAt - 0.01;
  run(s, idle(), 0.05);
  assert.equal(s.mode, 'clearing');
  treeAt(s, s.drone.x + 4, s.drone.y - 4);
  const p = smokerAt(s, 120);
  shootAt(s, 124, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.3);
  assert.equal(s.hp, C.hp);
  assert.equal(p.state, 'smoking');
  // 12-11：天色變亮、飛走的整段都不會墜機（樹、鳥一直擺在無人機身上）
  for (let i = 0; i < Math.round((C.dawn.light + C.dawn.fly) / DT) && s.mode === 'clearing'; i++) {
    treeAt(s, s.drone.x + 4, s.drone.y - 4);
    G.step(s, idle());
    assert.equal(s.hp, C.hp, '不扣血');
    assert.notEqual(s.mode, 'falling', '不會墜機');
  }
  assert.equal(s.mode, 'over');
});

test('E2 噴錯 6 個路人：當下被抓，播完被抓動畫（C.bustScene 秒）後結束；5 個還不會', () => {
  const s = quiet();
  s.score = 1000;
  const ws = [];
  for (let i = 0; i < 6; i++) ws.push(walkerAt(s, 'queue', 60 + i * 25));
  for (let i = 0; i < 5; i++) shootAt(s, ws[i].x + 4, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  assert.equal(s.stats.oops, 5);
  assert.equal(s.mode, 'play', '5 個還不會被抓');
  shootAt(s, ws[5].x + 4, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  assert.equal(s.stats.oops, 6);
  assert.equal(s.mode, 'busted');
  assert.deepEqual(s.ending, { kind: 'busted' });
  assert.ok(s.events.includes('busted'));
  run(s, idle(), C.bustScene - 0.4);
  assert.equal(s.mode, 'busted', '動畫還在播');
  run(s, idle(), 0.3);
  assert.equal(s.mode, 'over');
});

test('E3 墜毀結局記下最後撞到的東西（樹頂的黑冠麻鷺和樹分開算）', () => {
  const crashInto = (o, at) => {
    const s = quiet();
    s.hp = 1;
    s.drone = { x: at.x, y: at.y, vy: 0 };
    s.obstacles.push(o);
    run(s, idle(), 0.05);
    return s;
  };
  const tree = { ...G.makeObstacle('tree', () => 0.5), x: 100, age: 0 };
  const s1 = crashInto(tree, { x: 96, y: tree.top + 4 });
  assert.deepEqual(s1.ending, { kind: 'crash', cause: 'tree' });
  const heronTree = { ...G.makeObstacle('tree', () => 0.1), x: 100, age: 0 };
  assert.ok(heronTree.heron, '這棵樹上有黑冠麻鷺');
  const top = G.obstacleRects(heronTree).find((r, i) => heronTree.parts[i].heron);
  const s2 = crashInto(heronTree, { x: top.x - 4, y: top.y - 2 });
  assert.deepEqual(s2.ending, { kind: 'crash', cause: 'heron' });
  const ring = { type: 'ring', x: 100, y: 60, age: 0 };
  const s3 = crashInto(ring, { x: 96, y: 58 });
  assert.deepEqual(s3.ending, { kind: 'crash', cause: 'ring' });
});

test('E4 記下出現過幾個抽菸的人（進到畫面才算）、噴中幾個', () => {
  const s = quiet();
  const p = smokerAt(s, 120);
  smokerAt(s, W + 30); // 還在畫面外
  run(s, idle(), 0.05);
  assert.equal(s.stats.seen, 1);
  shootAt(s, p.x + 4, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.3);
  assert.equal(s.stats.hit, 1);
});

// ---------- A：連擊倍率（try/combo-rank） ----------
function hitOne(s, x) {
  const p = smokerAt(s, x);
  shootAt(s, x + 4, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  return p;
}

test('A1 連續噴中：第 n 個 ×n，最多 ×5；記下最高連擊', () => {
  const s = quiet();
  s.scoring = 'combo';
  s.hp = 1e9;
  const gains = [];
  for (let i = 0; i < 6; i++) {
    const before = s.score;
    hitOne(s, 20 + i * 40); // 辣椒醬版：跑走的人會忽前忽後，間隔拉開，不會擋到下一個
    gains.push(s.score - before);
  }
  assert.deepEqual(gains, [100, 200, 300, 400, 500, 500]);
  assert.equal(s.stats.maxCombo, 6);
  assert.equal(s.popups.at(-1).text, '+500');
});

test('A1 超過 3 秒沒噴中，連擊斷掉，下一個回到 ×1', () => {
  const s = quiet();
  s.scoring = 'combo';
  s.hp = 1e9;
  hitOne(s, 60);
  hitOne(s, 100);
  run(s, idle(), C.comboWindow - 0.3);
  assert.equal(s.combo.count, 2, '還在時間內');
  run(s, idle(), 0.5);
  assert.equal(s.combo.count, 0);
  assert.ok(s.events.includes('comboBreak'));
  const before = s.score;
  hitOne(s, 140);
  assert.equal(s.score - before, C.hitScore);
});

test('A1 噴錯路人、撞到東西，連擊歸零', () => {
  const s = quiet();
  s.scoring = 'combo';
  s.hp = 1e9;
  hitOne(s, 60);
  hitOne(s, 100);
  const w = walkerAt(s, 'queue', 150);
  shootAt(s, w.x + 4, GROUND_Y - C.smokerH - 10);
  run(s, idle(), 0.2);
  assert.equal(s.combo.count, 0, '噴錯人');
  hitOne(s, 60);
  hitOne(s, 100);
  s.inv = 0;
  s.drone = { x: 100, y: 80, vy: 0 };
  treeAt(s, 106, 60);
  G.step(s, idle());
  assert.equal(s.combo.count, 0, '撞到樹');
});

// ---------- 百分比計分、固定關卡（try/modes） ----------
test('12-13 汙染條：開局先算好這一局有幾個抽菸的人；一開始全是煙，每噴到一個乾淨 1／N；跑掉的不影響分數', () => {
  const s = G.createGame(5, { scoring: 'smog', plan: true });
  assert.ok(s.total > 20, '算好人數：' + s.total);
  assert.equal(s.smog, 100, '一開始全是煙');
  assert.equal(G.percent(s), 0);
  const t = quiet();
  t.scoring = 'smog';
  t.total = 40;
  t.smokers = [];
  for (const x of [30, 60, 200]) t.smokers.push({ x, y: 130, state: 'smoking', age: 0, move: 'stand', look: 0, walk: 0 });
  G.step(t, idle());
  assert.equal(t.shownN, 3, '走進畫面的人');
  assert.equal(t.smog, 100, '還沒噴到人');
  t.stats.hit = 1;
  G.step(t, idle());
  assert.ok(Math.abs(t.smog - 100 * (1 - 1 / 40)) < 1e-9, '噴到 1 個：乾淨 1／40');
  assert.equal(G.percent(t), 2, '1／40 ＝ 2.5% → 2%');
  t.stats.hit = 29;
  G.step(t, idle());
  assert.equal(G.percent(t), 72, '29／40 ＝ 72.5%');
  // 讓沒噴到的人跑出畫面：分數不變，只有 missedN 變多（畫面變灰）
  for (const p of t.smokers) p.x = -C.smokerW - 1; // 剛走出左邊（再遠會被移掉）
  G.step(t, idle());
  assert.equal(t.missedN, 3);
  assert.equal(G.percent(t), 72, '跑掉的人不扣分');
  t.stats.hit = 40;
  G.step(t, idle());
  assert.equal(G.percent(t), 100);
  t.stats.hit = 9;
  t.total = 20;
  G.step(t, idle());
  assert.equal(G.percent(t), 45, '9／20 剛好 45%（小數誤差不會變 44）');
});

test('12-13 汙染條：開局算的人數和實際玩的時候走進畫面的人數一樣（不管怎麼玩）', () => {
  const keep = { w: C.weapon, bust: C.bustLimit };
  C.bustLimit = 1e9;
  try {
    for (const w of ['water', 'chili', 'banana']) {
      C.weapon = w;
      for (const seed of [1, 7]) {
        const s = G.createGame(seed, { scoring: 'smog', plan: true });
        s.hp = 1e9;
        let k = 0;
        while (s.mode === 'play') {
          k++;
          G.step(s, { ...idle(), fire: true, aimX: (k * 37) % W, aimY: 90 + (k * 13) % 60, up: k % 90 < 20, right: k % 70 < 30, left: k % 110 < 25 });
        }
        assert.ok(s.stats.hit > 0, '有噴到人');
        assert.equal(s.shownN, s.total, `${w} seed ${seed}：開局算 ${s.total}，實際 ${s.shownN}`);
      }
    }
  } finally {
    C.weapon = keep.w;
    C.bustLimit = keep.bust;
  }
});

test('12-13 汙染條：墜毀、被抓時，沒噴到的就算沒噴到（分數停在當下）', () => {
  const s = quiet();
  s.scoring = 'smog';
  s.total = 50;
  s.stats.hit = 10;
  G.step(s, idle());
  assert.equal(G.percent(s), 20);
  s.mode = 'falling';
  run(s, idle(), 2);
  assert.equal(G.percent(s), 20, '墜毀後不再變');
});

test('汙染條 smog：整關一個都沒噴就是 0%；全部噴熄是 100%；噴一半大約 50%', () => {
  const run = (shoot, seed) => {
    const s = G.createGame(seed, { scoring: 'smog' });
    s.hp = 1e9;
    while (s.mode === 'play') {
      G.step(s, idle());
      for (const p of s.smokers) if (p.state === 'smoking' && p.seen && !p.decided) { p.decided = true; if (shoot(p)) { p.state = 'fleeing'; p.hitT = 0; s.stats.hit += 1; } }
    }
    return G.percent(s);
  };
  for (const seed of [1, 2, 3, 20261208]) {
    assert.equal(run(() => false, seed), 0, `seed ${seed} 都沒噴`);
    assert.equal(run(() => true, seed), 100, `seed ${seed} 全部噴到`);
    let i = 0;
    const half = run(() => i++ % 2 === 0, seed);
    assert.ok(half >= 40 && half <= 60, `seed ${seed} 噴一半：${half}`);
  }
});

test('12-09 試玩：一個都沒噴，不管飛到什麼時候墜毀或被抓，空氣品質都是 0%', () => {
  for (const at of [15, 45, 75, 89]) {
    const s = G.createGame(5, { scoring: 'smog' });
    s.hp = 1e9;
    while (s.time < at) G.step(s, idle());
    assert.ok(s.missedN > 0, '有人跑掉');
    assert.equal(G.percent(s), 0, `第 ${at} 秒結束：${G.percent(s)}%`);
  }
});

test('百分比 fixed：噴熄 ÷ 這一關全部的抽菸的人；噴錯人不扣；沒通關也照算', () => {
  const s = quiet();
  s.scoring = 'fixed';
  s.total = 110;
  s.stats = { seen: 20, hit: 11, oops: 1, maxCombo: 0 };
  assert.equal(G.percent(s), 10, '11/110 = 10%，誤傷不扣');
  s.stats = { seen: 30, hit: 25, oops: 6, maxCombo: 0 };
  assert.equal(G.percent(s), 22, '被抓（誤傷 6 個）也照算：25/110');
  s.scoring = 'flat';
  assert.equal(G.percent(s), null, '一般計分沒有百分比');
});

test('固定關卡：同一個 seed，不管有沒有噴人，出現的人和障礙物都一樣', () => {
  const log = (shoot) => {
    const s = G.createGame(777);
    s.hp = 1e9;
    const seen = [];
    for (let i = 0; i < 60 * 60; i++) {
      s.stats.oops = 0; // 不要被抓（被抓就不會再出現人了）
      G.step(s, { ...idle(), fire: shoot && i % 3 === 0, aimX: 160, aimY: 140 });
      for (const p of s.smokers) if (!seen.includes(p)) seen.push(p);
    }
    // 煙圈是阿伯吐的（被噴熄就不吐了），不算關卡本身
    return { n: seen.length, obstacles: s.obstacles.filter((o) => o.type !== 'ring').map((o) => o.type + Math.round(o.x)).join(), hit: s.stats.hit };
  };
  const a = log(false);
  const b = log(true);
  assert.ok(b.hit > 0, '真的有噴中人');
  assert.equal(a.n, b.n, '出現的抽菸的人一樣多');
  assert.equal(a.obstacles, b.obstacles, '障礙物一樣');
});

test('12-09 樹下、紅綠燈下不會兩邊同時有抽菸的人（玩家要噴一個、躲過、再噴另一個來不及）', () => {
  const near = C.poleGap - 20; // 走路會慢慢偏一點，留 20 的餘裕
  let poles = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const s = G.createGame(seed);
    s.hp = 1e9;
    for (let i = 0; i < Math.round((C.clearAt - 1) / DT); i++) {
      G.step(s, idle());
      s.inv = 1e9;
      for (const o of s.obstacles) {
        if (o.type !== 'tree' && o.type !== 'light') continue;
        const px = o.x + 2;
        if (px < 0 || px > W) continue;
        poles++;
        const on = s.smokers.filter((p) => p.state === 'smoking' && p.x > -8 && p.x < W);
        const left = on.find((p) => p.x + (p.w || 8) <= px && px - (p.x + (p.w || 8)) < near);
        const right = on.find((p) => p.x >= px && p.x - px < near);
        assert.ok(!(left && right), `第 ${seed} 局 ${s.time.toFixed(1)} 秒：${o.type === 'tree' ? '樹' : '紅綠燈'}兩邊都有抽菸的人（${left && left.x.toFixed(0)}、${right && right.x.toFixed(0)}，桿子 ${px.toFixed(0)}）`);
      }
    }
  }
  assert.ok(poles > 1000, '真的有檢查到樹和紅綠燈');
});

test('12-09 樹、紅綠燈會夾在兩個抽菸的人中間時，晚一點再放（直接擺出這個情況）', () => {
  for (const pick of [0.3, 0.05]) { // 0.3 → 行道樹、0.05 → 紅綠燈
    const s = quiet();
    s.nextObstacleAt = s.scrollX; // 下一步就放障礙物
    s.random = () => pick;
    const g = s.scrollX + W + 16; // 障礙物出現時樹幹、燈桿在街上的位置（約略）
    s.marks = [{ a: g - 30, b: g - 22 }, { a: g + 22, b: g + 30 }]; // 兩邊各一個抽菸的人
    G.step(s, idle());
    assert.equal(s.obstacles.filter((o) => o.type === 'tree' || o.type === 'light').length, 0, '兩邊都有人：先不放');
    assert.ok(s.nextObstacleAt > s.scrollX, '晚一點再放');
    s.marks = [{ a: g - 30, b: g - 22 }]; // 只有一邊
    s.nextObstacleAt = s.scrollX;
    G.step(s, idle());
    assert.equal(s.obstacles.filter((o) => o.type === 'tree' || o.type === 'light').length, 1, '只有一邊：照常放');
  }
});
