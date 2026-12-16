'use strict';
// 故意改壞測試：把程式一次改壞一個地方，確認對應的測試會失敗（抓得到）。
// 只在暫存資料夾裡改副本，不會動到原本的檔案。執行：node test/mutation.check.js（約 25 分鐘）；只跑某一類：node test/mutation.check.js P
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const FILES = {
  core: { src: 'site/game-core.js', test: 'test/rules.check.js' },
  main: { src: 'site/main.js', test: 'test/main.check.js' },
};

// [規則, 改哪個檔, 原本的程式, 改壞後的程式]
const ALL_MUTANTS = [
  ['C1 斜飛不會比較快', 'core', 'mx *= Math.SQRT1_2;', ''],
  ['C2 最低到行人頭頂上方', 'core', 'd.y = clamp(d.y + my * C.droneSpeed * DT, 0, SKY_BOTTOM - C.droneH);', 'd.y = clamp(d.y + my * C.droneSpeed * DT, 0, GROUND_Y - C.droneH);'],
  ['12-09 辣椒醬會往下掉', 'core', 'const g = w.g || 0; // 辣椒醬會往下掉', 'const g = 0;'],
  ['12-09 辣椒醬越掉越快', 'core', '    w.vy += g * DT;', '    w.vy += 0;'],
  ['12-09 辣椒醬角度算好、掉在準心上', 'core', 'const th = Math.atan((v * v - Math.sqrt(disc)) / (g * x));', 'const th = Math.atan2(up, x);'],
  ['12-09 沒選過武器就是水槍', 'core', "weapon: 'water',", "weapon: 'chili',"],
  ['12-09 辣到亂跑也會跑出畫面', 'core', 'C.fleeSpeed * (1 + 1.15 * Math.sin(', 'C.fleeSpeed * (0.2 + 1.15 * Math.sin('],
  ['C4 準心很近也照準心方向', 'core', 'if (len < 1e-6) return', 'if (len < 1) return'],
  ['C5 射速', 'core', 'fireInterval: 1 / 12,', 'fireInterval: 1 / 6,'],
  ['T2 打中加 100 分', 'core', 'const pts = C.hitScore * comboMul(s);', 'const pts = 10 * comboMul(s);'],
  ['T2 畫面外的人打不到', 'core', "if (p.state !== 'smoking' || p.x >= W || p.x + C.smokerW <= 0) continue;", "if (p.state !== 'smoking') continue;"],
  ['T3 打過的人不能再打', 'core', "if (p.state !== 'smoking' || p.x >= W", 'if (p.x >= W'],
  ['T4 落地有水花', 'core', "if (best.kind === 'ground') s.splashes.push({ x: w.x, y: GROUND_Y, t: 0.3 }); // T4", "if (best.kind === 'ground') {}"],
  ['T5 紅燈停下來', 'core', 'return p.waiting ? 0 :', 'return p.waiting ? 1 :'],
  ['T5 綠燈走比較快', 'core', 'return p.waiting ? 0 : near ? C.greenHurry : 1;', 'return p.waiting ? 0 : 1;'],
  ['O1 紅綠燈柱子不會撞', 'core', '{ dx: 4, dy: top + 18, w: 8, h: 10 }, // 行人燈箱（小綠人）', '{ dx: 4, dy: top + 18, w: 8, h: 10 }, { dx: 0, dy: top + 14, w: 4, h: GROUND_Y - top - 14 },'],
  ['O1 紅綠燈一樣高', 'core', 'const top = C.lightTop;', 'const top = C.lightTop + Math.round(r() * 20);'],
  ['O1 樹有高有低', 'core', 'treeTop: [50, 100],', 'treeTop: [70, 80],'],
  ['O1 樹冠判定和畫面一樣', 'core', '{ dx: -5, dy: top, w: 14, h: 16 }, // 樹冠（上下窄）', '{ dx: -7, dy: top, w: 18, h: 16 },'],
  ['O1 吊鉤會擋', 'core', '{ x: o.x + sway - 1, y: beamY - 3, w: 3, h: 3 }, // 吊鉤（鋼索和鋼梁的接頭）', '{ x: o.x + sway - 1, y: beamY - 3, w: 3, h: 0 },'],
  ['O1 鋼索畫面和判定一致', 'core', 'for (let y = 0; y < beamY; y += 4) {', 'for (let y = 0; y < beamY - 8; y += 4) {'],
  ['O1 麻鷺伸長會變高', 'core', 'return !!o.up;', 'return false;'],
  ['12-09 麻鷺無人機靠近才伸長', 'core', "if (o.type === 'tree' && o.heron) o.up = heronNear(o, s.drone);", "if (o.type === 'tree' && o.heron) o.up = Math.floor(o.age / 1.5) % 2 === 1;"],
  ['12-09 麻鷺遠的時候縮著', 'core', 'return d.x + C.droneW > hx - C.heron.near && d.x < hx + 8 + C.heron.near;', 'return d.x + C.droneW > hx - C.heron.near;'],
  ['12-09 晚上沒有吊車', 'core', "if (type === 'crane' && s.time >= C.phase.night - C.noCraneBefore) type = 'sign';", ''],
  ['O1 咕固菇一起出現', 'core', "const COO_TEXT = '咕固菇';", "const COO_TEXT = '咕';"],
  ['O1 對話框變淡就不會撞', 'core', 'if (o.life < 0.5) return [];', ''],
  ['O2 撞到扣 1 格', 'core', 's.hp -= 1;', 's.hp -= 2;'],
  ['O2 無敵時間', 'core', "if (s.mode === 'play' && s.inv <= 0) {", "if (s.mode === 'play') {"],
  ['O3 水彈被障礙物擋住', 'core', 'for (const o of s.obstacles) for (const r of obstacleRects(o)) consider(', 'for (const o of []) for (const r of obstacleRects(o)) consider('],
  ['O3 水彈用整條路線判斷（不穿過細東西）', 'core', "consider(sweepHit(x0 - move, y0, sx + move, sy, r, half), o.type", "consider(sweepHit(x0 + sx, y0 + sy, 0, 0, r, half), o.type"],
  ['O4 對話框飄到障礙物旁提早收', 'core', 'if (o.life > 0.25 && s.obstacles.some(', 'if (false && s.obstacles.some('],
  ['O4 固定障礙物至少隔 80', 'core', '(lerp(140, 80, f) + r() * lerp(70, 50, f)) * C.spacing', '(lerp(140, 40, f) + r() * lerp(70, 10, f))'],
  ['O4 鳥的高度範圍', 'core', 'const baseY = 26 + r() * 58;', 'const baseY = 2 + r() * 100;'],
  ['O4 斑鳩在障礙物旁邊先不叫', 'core', 'obstacleRects(q).some((r) => r.x < bx + C.coo.w + 8', 'obstacleRects(q).some((r) => false && r.x < bx + C.coo.w + 8'],
  ['D1 加速', 'core', 'speedStep: 0.1,', 'speedStep: 0.05,'],
  ['D1 最多 2 倍', 'core', 'return Math.min(C.maxSpeedMul, 1 + C.speedStep * Math.floor(time / C.speedEvery));', 'return 1 + C.speedStep * Math.floor(time / C.speedEvery);'],
  ['D2 越後面越多', 'core', 'return Math.min(1, time / C.denseAt);', 'return 0;'],
  ['D2 鳥越後面越多', 'core', 's.nextBirdIn = (lerp(3.5, 1.2, f) + r() * 1.5)', 's.nextBirdIn = (2.3 + r() * 1.5)'],
  ['H2 歸零墜落', 'core', "s.mode = 'falling';", "s.mode = 'play';"],
  ['K3 卡頓最多補 8 步', 'core', 'while (acc >= DT - 1e-9 && steps < 8) {', 'while (acc >= DT - 1e-9) {'],
  ['T3 剛打中的人擋水', 'core', "if (p.state === 'fleeing' && shielding(p))", 'if (false)'],
  ['T3 擋水只擋半秒', 'core', 'shield: 0.5,', 'shield: 99,'],
  ['T3 擋水的時間會過去', 'core', 'if (p.hitT !== undefined) p.hitT += DT;', ''],
  ['P1 噴錯的路人也擋水', 'core', "if (p.state === 'wet' && shielding(p))", 'if (false)'],
  // 第二階段：路人、煙圈、每種人的行為、場景
  ['P1 扣分最低到 0', 'core', 's.score = Math.max(0, s.score - C.penalty);', 's.score -= C.penalty;'],
  ['P1 滴水的人不會再被噴到', 'core', "if (p.state !== 'ok' || p.x >= W", 'if (p.x >= W'],
  ['P1 滴水的人停在原地', 'core', 'p.x -= move; // 停在原地滴水（P1）', 'p.x -= move; p.x += p.walk * C.walkSpeed * DT;'],
  ['P2 煙圈往上飄', 'core', "if (o.type === 'ring') o.y -= C.ring.rise * DT;", ''],
  ['P2 煙圈飄到半空中散掉', 'core', "!(o.type === 'ring' && o.y < C.ring.top)", 'true'],
  ['P2 水打散煙圈', 'core', "o.type === 'ring' ? 'pop' : 'block'", "'block'"],
  ['P2 打散煙圈不加分', 'core', 'best.target.dead = true;', 'best.target.dead = true; s.score += 10;'],
  ['P2 旁邊有障礙物不吐煙圈', 'core', 'obstacleRects(q).some((b) => b.x < cx + 24', 'obstacleRects(q).some((b) => false && b.x < cx + 24'],
  ['P2 在畫面裡才倒數', 'core', 'onScreen && (p.ringIn -= DT)', '(p.ringIn -= DT)'],
  ['P2 進畫面很快吐第一個', 'core', 'ringIn: between(r, C.ring.first),', 'ringIn: between(r, C.ring.every),'],
  ['P2 撞到煙圈扣血', 'core', "if (o.type === 'ring') return [{ x: o.x, y: o.y, w: C.ring.w, h: C.ring.h }];", "if (o.type === 'ring') return [];"],
  ['P3 上班族停下來看手機', 'core', 'p.phone = C.phone.stop;', 'p.phone = 0;'],
  ['12-09 白天沒有工地師傅', 'core', 'day: [0, 2], dusk:', 'day: [0, 1, 2], dusk:'],
  ['12-09 黃昏沒有工地師傅', 'core', 'dusk: [0, 0, 0, 2, 2, 2, 3]', 'dusk: [0, 0, 0, 2, 2, 2, 1, 3]'],
  ['12-09 看棋的不是工地師傅', 'core', 'addSmoker(s, 0, hotpot ? at(36, 8)', 'addSmoker(s, 1, hotpot ? at(36, 8)'],
  ['P3 學生聞到煙味加速', 'core', 'if (p.rush && pace > 0) pace *= C.studentRush;', ''],
  ['P3 狗停下來聞', 'core', 'p.sniff = C.sniff.stop;', 'p.sniff = 0;'],
  ['P3 路人也等紅燈', 'core', 'let pace = p.walk ? signalPace(p, lights, green) : 0;', 'let pace = p.walk ? 1 : 0;'],
  ['P4 樹下下象棋', 'core', "      addChessScene(s, o, side, side === 'right' || r() < C.preview);", '      {}'],
  ['P4 排隊的人有一個在抽菸', 'core', "if (i === who) addSmoker(s, 0, x, 1, { move: 'stand', group });", "if (false) addSmoker(s, 0, x, 1, { move: 'stand', group });"],
  ['P4 放學的學生', 'core', "['students', 0.24]", "['students', 0]"],
  // 第三階段：時段（N）
  ['N1 30 秒轉黃昏', 'core', 'phase: { dusk: 30, night: 60, blend: 5 }', 'phase: { dusk: 45, night: 60, blend: 5 }'],
  ['N1 慢慢變色', 'core', '(time - start) / C.phase.blend', '(time - start) / 1'],
  ['N3 白天沒有年輕人', 'core', 'day: [0, 2], dusk:', 'day: [0, 2, 3], dusk:'],
  ['12-09 黃昏年輕人零散', 'core', 'dusk: [0, 0, 0, 2, 2, 2, 3],', 'dusk: [3, 3, 3, 3, 0, 2, 3],'],
  ['12-09 黃昏有年輕人', 'core', 'dusk: [0, 0, 0, 2, 2, 2, 3],', 'dusk: [0, 0, 0, 2, 2, 2, 0],'],
  ['12-09 黃昏有時是鹹酥雞攤、火鍋', 'core', 'preview: 0.25,', 'preview: 0,'],
  ['12-09 黃昏鹹酥雞攤、火鍋只是零散', 'core', 'preview: 0.25,', 'preview: 0.8,'],
  ['12-09 黃昏的火鍋抽菸的人在最左邊', 'core', 'hotpot ? at(36, 8) : at(18, 8)', 'side === \'right\' ? at(36, 8) : at(18, 8)'],
  ['12-09 黃昏的火鍋在樹左邊', 'core', "addChessScene(s, o, side, side === 'right' || r() < C.preview);", "addChessScene(s, o, r() < 0.3 ? 'right' : side, side === 'right' || r() < C.preview);"],
  ['12-09 黃昏有飆車族', 'core', "['biker', 0.03]", "['biker', 0]"],
  ['12-09 黃昏有夜跑', 'core', "['jogger', 0.03]", "['jogger', 0]"],
  ['12-09 黃昏有騎樓兩個年輕人', 'core', "['jogger', 0.03], ['pair', 0.03]]", "['jogger', 0.06]]"], // 機率改 0 沒用：pick 抽不到時會拿最後一個
  ['12-09 黃昏夜晚的人只是零散', 'core', "['biker', 0.03], ['jogger', 0.03], ['pair', 0.03]]", "['biker', 0.2], ['jogger', 0.03], ['pair', 0.2]]"],
  ['N3 夜晚單獨抽菸的沒有工地師傅', 'core', 'night: [3, 3, 0, 2] }', 'night: [3, 3, 0, 2, 1] }'],
  ['N3 夜跑的人', 'core', "['jogger', 0.14]", "['jogger', 0]"],
  ['N3 夜跑的人跑很快', 'core', "p.kind === 'jogger' ? C.jogSpeed :", "p.kind === 'jogger' ? C.walkSpeed :"],
  ['N3 兩個年輕人面對面', 'core', "addSmoker(s, 3, W + 4, 0, { move: 'stand', face: 1 });", "addSmoker(s, 3, W + 4, 0, { move: 'stand' });"],
  ['N4 夜晚是夜鷺', 'core', "night: [['nheron', 1]],", "night: [['nheron', 0.5], ['sparrow', 0.5]],"],
  ['N4 白天沒有夜鷺', 'core', "day: [['sparrow', 0.55], ['dove', 0.45]],", "day: [['sparrow', 0.4], ['dove', 0.3], ['nheron', 0.3]],"],
  ['N4 夜鷺站著撞不到', 'core', "return o.state === 'fly' ? [{ x: o.x, y: o.y, w: C.nheron.w, h: C.nheron.h }] : [];", "return [{ x: o.x, y: o.y, w: C.nheron.w, h: C.nheron.h }];"],
  ['N4 路人喊企鵝', 'core', 'if (who) who.shout = 1.2;', ''],
  ['N4 夜鷺起飛往上', 'core', 'o.y -= N.rise * DT;', ''],
  ['N4 外送從後面追上來', 'core', 'C.deliverySpeed : C.walkSpeed;', 'C.walkSpeed : C.walkSpeed;'],
  ['N3 夜晚排鹹酥雞', 'core', "type: night ? 'stall' : 'bus'", "type: 'bus'"],
  ['N3 夜晚圍爐火鍋', 'core', "type: hotpot ? 'hotpot' : 'chess'", "type: 'chess'"],
  ['R2 搖桿推一半速度一半', 'core', 'mx /= len;', 'mx = Math.sign(mx);'],
  ['R2 搖桿最快和鍵盤一樣', 'core', 'if (len > 1) {', 'if (false) {'],
  // 操作和最高分（main.js，用 test/main.check.js 檢查）
  ['C4 很快點一下也射', 'main', 'if (mode === \'play\' && !needRelease && clicks.length < 4) clicks.push({ x: p.x, y: p.y });', ''],
  ['C4 點下去的方向', 'main', 'input.aimX = queued ? queued.x : mouse.x;', 'input.aimX = mouse.x;'],
  ['C1 雙鍵放開一個', 'main', 'if (KEYMAP[e.code]) keys.delete(e.code);', 'if (KEYMAP[e.code]) for (const c of [...keys]) if (KEYMAP[c] === KEYMAP[e.code]) keys.delete(c);'],
  ['K3 繼續時重新計時', 'main', 'last = performance.now();\n      acc = 0;', ''],
  ['S2 先讀目前存的最高分', 'main', 'best = Math.max(best, readBest());\n        if (result(game) > best) {', 'if (result(game) > best) {'],
  ['R1 點一下開始的那一下不射水', 'main', 'touch.ignore.add(t.identifier); // 開始遊戲的那一下', 'touchFiring = true; // 開始遊戲的那一下'],
  ['R3 放開就不射', 'main', 'touchFiring = false; // 放開就不射', '// 放開就不射'],
  ['R4 暫停鈕', 'main', "if (mode === 'play') setMode('paused'); // 暫停鈕", '// 暫停鈕'],
  ['R2 搖桿推到底的距離', 'main', 'const STICK_R = 40;', 'const STICK_R = 20;'],
  ['R3 很快點一下也射', 'main', 'if (clicks.length < 4) clicks.push({ x: mouse.x, y: mouse.y }); // 很快點一下也射一發', ''],
  ['R2 左半邊都是移動搖桿', 'main', 't.clientX < window.innerWidth / 2;', 't.clientX < window.innerWidth * 0.4 && t.clientY > window.innerHeight * 0.5;'],
  ['R3 推過一點點才射', 'main', 'grab(touch.aim, t); // 推過一點點', 'grab(touch.aim, t); touchFiring = true; // 推過一點點'],
  ['R3 推了就連射', 'main', 'if (Math.hypot(touch.aim.dx, touch.aim.dy) >= AIM_DEAD) touchFiring = true;', ''],
  ['R3 手指移動瞄準跟著改', 'main', 'drag(touch.aim, t); // 手指移動', '// 手指移動'],
  ['R3 只按一下照上一次的方向', 'main', 'updateTouchAim(true); // 只按一下', '// 只按一下'],
  ['R3 輔助瞄準', 'main', 'const ASSIST = 0.22;', 'const ASSIST = 0;'],
  ['R3 輔助瞄準算提前量', 'main', 'const tx = cx + (p.aimVx || 0) * time;', 'const tx = cx;'],
  ['R3 輔助瞄準差太多不對準', 'main', 'if (diff < bestDiff) {', 'if (true) {'],
  ['R4 點一下繼續', 'main', "setMode('play'); // 點一下繼續", "// 點一下繼續"],
  ['R4 暫停時放開手指', 'main', "if (m !== 'play') stopTouches();", ''],
  ['S2 別的分頁破紀錄時更新顯示', 'main', 'if (e.key !== bestKey()) return;', 'return;'],
  ['E1 90 秒通關', 'core', 'clearAt: 90,', 'clearAt: 120,'],
  ['E1 剩下的血換分數', 'core', 's.bonus = s.hp * C.hpBonus;', 's.bonus = C.hpBonus;'],
  ['E1 通關分數加上去', 'core', 's.score += s.bonus;', ''],
  ['E1 通關後水不算分', 'core', "if (s.mode === 'clearing' || s.mode === 'busted') { // E1", 'if (false) { // E1'],
  ['E2 噴錯 6 個被抓', 'core', 'bustLimit: 6,', 'bustLimit: 7,'],
  ['E2 記下噴錯幾個', 'core', 's.stats.oops += 1;', ''],
  ['E3 黑冠麻鷺分開算', 'core', 'if (o.type === \'tree\' && o.heron && o.parts[i] && o.parts[i].heron) return \'heron\';', ''],
  ['E3 記下撞到什麼', 'core', 's.ending = { kind: \'crash\', cause }; // E3', 's.ending = { kind: \'crash\' }; // E3'],
  ['E4 進到畫面才算出現過', 'core', 'if (!p.seen && p.x < W) {', 'if (!p.seen) {'],
  ['E4 記下噴中幾個', 'core', 's.stats.hit += 1;', ''],
  ['B1 第一次玩先看教學', 'main', 'if (mode === \'title\' && !tutSeen()) return openTut(true);', ''],
  ['B1 看完記下來', 'main', 'localStorage.setItem(TUT_KEY, \'1\');', ''],
  ['B1 看完開始玩', 'main', 'if (tutThenPlay) startGame();', 'if (false) startGame();'],
  ['E5 報紙標題照結局', 'main', 'if (!ending || ending.kind === \'crash\') return ENDINGS.crash[ending && ending.cause] || CRASH_OTHER;', 'if (!ending || ending.kind === \'crash\') return CRASH_OTHER;'],
  ['E5 報紙寫成功懲戒', 'main', "set('[data-hits]', `${g.stats.hit}／", "(() => {})('[data-hits]', `${g.stats.hit}／"],
  ['ㄅ級分 報紙蓋章', 'main', "set('[data-grade]', gradeFor(result(g)));", ''],
  ['12-09 印章只蓋字', 'main', "GRADES.find(([min]) => pct >= min)[1];", "GRADES.find(([min]) => pct >= min)[1] + '級分';"],
  ['12-09 通關標題看級分', 'main', "if (ending.kind === 'clear') return book.clear[gradeFor(pct)] || book.clear.low;", "if (ending.kind === 'clear') return book.clear['ㄅ'];"],
  ['12-09 ㄇ以下是路過', 'main', "book.clear[gradeFor(pct)] || book.clear.low;", "book.clear[gradeFor(pct)] || book.clear['ㄆ'];"],
  ['12-09 ㄇ有自己的標題', 'main', "      'ㄇ': { head: '神秘無人機\\n出沒街頭'", "      'ㄇx': { head: '神秘無人機\\n出沒街頭'"],
  ['12-10 辣椒醬的ㄇ有自己的標題', 'main', "      'ㄇ': { head: '神秘無人機\\n灑辣椒醬'", "      'ㄇx': { head: '神秘無人機\\n灑辣椒醬'"],
  ['ㄅ級分 門檻', 'main', "[[90, 'ㄅ'], [70, 'ㄆ'],", "[[95, 'ㄅ'], [70, 'ㄆ'],"],
  ['E5 通關、被抓也存最高分', 'main', 'if (ev === \'crash\' || ev === \'clear\' || ev === \'busted\') {', 'if (ev === \'crash\') {'],
  ['E5 報紙拍下去後才能再玩', 'main', 'performance.now() - overShownAt > PAPER_LOCK', 'performance.now() - overShownAt > 0'],
  ['H2 最後一撞往上彈', 'core', 'd.vy = -C.crashKick;', 'd.vy = 0;'],
  ['A1 連擊倍率', 'core', 'const pts = C.hitScore * comboMul(s);', 'const pts = C.hitScore;'],
  ['A1 太久沒噴中會斷', 'core', 'if (s.combo.timer === 0) breakCombo(s);', 'if (false) breakCombo(s);'],
  ['A1 噴錯人歸零', 'core', 'breakCombo(s); // A1：噴錯人', '// A1：噴錯人'],
  ['A1 撞到東西歸零', 'core', 'breakCombo(s); // A1：撞到東西', '// A1：撞到東西'],
  ['A1 最多 ×5', 'core', 'return Math.min(C.comboMax, Math.max(1, s.combo.count));', 'return Math.max(1, s.combo.count);'],
  ['B 報紙寫版面', 'main', "set('[data-page]', page.label);", ''],
  ['B 報紙寫還差幾分', 'main', 'goal.hidden = !page.next;', 'goal.hidden = true;'],
  ['B 報紙寫最高連擊', 'main', "set('[data-combo]', g.stats.maxCombo || 0);", ''],
  ['% 汙染條：進過畫面才算', 'core', "else if (p.shown && !p.missed && p.state === 'smoking') {", "else if (!p.missed && p.state === 'smoking') {"],
  ['% 汙染條：每人只算一次', 'core', "else if (p.shown && !p.missed && p.state === 'smoking') {", "else if (p.shown && p.state === 'smoking') {"],
  ['% 汙染條：噴熄的不算', 'core', "else if (p.shown && !p.missed && p.state === 'smoking') {", 'else if (p.shown && !p.missed) {'],
  ['12-13 汙染條：一開始全是煙', 'core', 'smog: 100, // ', 'smog: 0, // '],
  ['12-13 汙染條：開局算好人數', 'core', "if (opts.plan && s.scoring === 'smog') s.total = planTotal(seed);", ''],
  ['12-13 汙染條：噴到一個乾淨 1／N', 'core', 's.smog = Math.max(0, 100 * (1 - s.stats.hit / smokerTotal(s)));', 's.smog = Math.max(0, 100 * (1 - s.stats.hit / Math.max(1, s.shownN)));'],
  ['12-13 汙染條：小數誤差', 'core', 'Math.floor(100 - s.smog + 1e-9)', 'Math.floor(100 - s.smog)'],
  ['12-13 汙染條：只數走進畫面的人', 'core', 'if (!out && !p.shown) {', 'if (!p.shown) {'],
  ['% 固定關卡分母', 'core', '(s.stats.hit / Math.max(1, s.total, s.stats.seen))', '(s.stats.hit / Math.max(1, s.stats.seen))'],
  ['% 出現和小動作分開', 'core', 'const r = s.actRandom;', 'const r = s.random;'],
  ['N3 白天只有單人', 'core', "day: [['lone', 0.64], ['dog', 0.16], ['student', 0.16], ['delivery', 0.04]],", "day: [['lone', 0.64], ['dog', 0.16], ['bus', 0.16], ['delivery', 0.04]],"],
  ['N3 白天沒有下棋', 'core', "if (type === 'tree' && phase !== 'day' && r() < 0.4 && chessOk()) {", "if (type === 'tree' && r() < 0.4 && chessOk()) {"],
  ['N3 黃昏排隊抽菸的在最左邊', 'core', "const who = phase === 'dusk' ? 0 : 1 + Math.floor(r() * (n - 1));", 'const who = Math.floor(r() * n);'],
  ['N3 黃昏下棋在樹左邊', 'core', "const side = phase === 'dusk' ? 'left' : 'right';", "const side = 'right';"],
  ['N3 下棋在左邊時樹往右挪', 'core', 'o.x += shift;', ''],
  ['12-09 夜鷺站久一點', 'core', 'shoutX: [170, 200], takeoff: 0.6,', 'shoutX: [205, 230], takeoff: 0.3,'],
  ['12-09 夜鷺來得及飛起來', 'core', 'shoutX: [170, 200], takeoff: 0.6,', 'shoutX: [120, 150], takeoff: 1,'],
  ['12-09 夜鷺垂直往上飛（跟著街道捲動）', 'core', 'o.x -= scroll * DT; // 站著、飛起來都跟著街道走', "o.x -= (o.state === 'fly' ? -20 : scroll) * DT; //"],
  ['12-09 捲出畫面才起飛就不喊', 'core', 'o.x - scroll * N.takeoff > 10', 'o.x > 24'],
  ['12-09 黃昏夜鷺只是零散', 'core', "dusk: [['sparrow', 0.45], ['dove', 0.43], ['nheron', 0.12]],", "dusk: [['sparrow', 0.25], ['dove', 0.25], ['nheron', 0.5]],"],
  ['12-09 黃昏有夜鷺', 'core', "dusk: [['sparrow', 0.45], ['dove', 0.43], ['nheron', 0.12]],", "dusk: [['sparrow', 0.5], ['dove', 0.5]],"],
  ['N3 夜晚有飆車族', 'core', "['biker', 0.1]", "['biker', 0]"],
  ['N3 飆車族騎得比走路快', 'core', "p.move === 'ride' ? C.bikerSpeed : C.walkSpeed", 'C.walkSpeed'],
  ['12-09 飆車族從右邊迎面過來', 'core', "addSmoker(s, 4, W + 4, 2, { move: 'ride', walk: -1 });", "addSmoker(s, 4, -18, 2, { move: 'ride', walk: 1 });"],
  ['12-09 樹下、紅綠燈下兩邊不同時有人', 'core', 'if (span && poleClash(', 'if (false && poleClash('],
  ['12-09 兩個年輕人不跨在樹兩邊', 'core', 'if (two && a - POLE_NEAR', 'if (false && two && a - POLE_NEAR'],
  ['12-09 靠近樹幹的人算兩邊', 'core', '      else left = right = true;', '      else left = left;'],
  ['12-09 樹、燈會夾在兩個人中間就晚點放', 'core', 'if (POLES.includes(type) && poleBothSides(', 'if (false && poleBothSides('],
  ['12-09 另一邊有人就不下棋', 'core', "r() < 0.4 && chessOk()", "r() < 0.4"],
  ['留友看 噴中才喊', 'core', '        cheer(s, p);\n', ''],
  ['留友看 只有同一組', 'core', 'if (!p.group) return;', ''],
  ['留友看 只有一半機會', 'core', 'cheer: { chance: 0.5,', 'cheer: { chance: 1,'],
  ['留友看 被噴濕的不喊', 'core', "q.group === p.group && q.state === 'ok'", 'q.group === p.group'],
  ['留友看 排隊是同一組', 'core', "else addWalker(s, 'queue', x, 1, { face: -1, group });", "else addWalker(s, 'queue', x, 1, { face: -1 });"],
  ['N3 鹹酥雞攤最後一個人不會一出生就被刪', 'core', 's.walkers = s.walkers.filter((p) => p.x > -30 && p.x < W + 90);', 's.walkers = s.walkers.filter((p) => p.x > -30 && p.x < W + 60);'],
  ['12-09 換武器會記住', 'main', '    useWeapon(name);\n    saveWeapon();', '    useWeapon(name);'],
  ['12-09 打開時用上次選的武器', 'main', "if (wpn === 'water' || wpn === 'chili' || wpn === 'banana') C.weapon = wpn;", ''],
  ['12-09 兩種武器的最高分分開', 'main', "(C.weapon === 'chili' ? 'smoke-patrol-best-chili' : C.weapon === 'banana'", "(C.weapon === 'chilix' ? 'smoke-patrol-best-chili' : C.weapon === 'banana'"],
  ['12-10 香蕉皮的最高分分開', 'main', "C.weapon === 'banana' ? 'smoke-patrol-best-banana' : ", ''],
  ['12-09 換武器後顯示那個武器的最高分', 'main', '    setLook(name);\n    best = readBest();', '    setLook(name);'],
  ['12-10 辣椒醬的報紙寫辣椒醬的事', 'main', 'const book = CHILI ? ENDINGS_CHILI : BANANA ? ENDINGS_BANANA : ENDINGS;', 'const book = BANANA ? ENDINGS_BANANA : ENDINGS;'],
  ['12-10 辣椒醬的被抓報紙也不一樣', 'main', "busted: { head: '警察逮捕\\n辣椒醬怪客'", "busted: { head: '警察逮捕\\n惡作劇慣犯'"],
  ["12-10 辣椒醬要玩過一次才解鎖","main","(name === 'chili' && stored(PLAYED_KEY))","name === 'chili'"],
  ["12-10 香蕉皮要通關才解鎖","main","if (cleared) store(CLEARED_KEY);","store(CLEARED_KEY);"],
  ["12-10 報紙上點解鎖的武器會換","main","    if (!unlocked(name)) {\n      // 黑影","    if (true) {\n      // 黑影"],
  ['12-10 香蕉皮垂直掉（不看準心）', 'core', 'return { vx: 0, vy: v0, g, ground: true, t:', 'return { vx: 30, vy: v0, g, ground: true, t:'],
  ['12-10 香蕉皮落地後跟著街道往左', 'core', 'const sx = w.ground ? -move : w.vx * DT;', 'const sx = w.vx * DT;'],
  ['12-10 香蕉皮水花跟著街道', 'core', 'if (p.ground) p.x -= move;', ''],
  ['12-11 香蕉皮從無人機前端掉', 'core', "C.weapon === 'banana' ? d.x + C.droneW - 3 :", "C.weapon === 'banana' ? d.x + C.droneW / 2 :"],
  ['12-11 香蕉皮整片碰到就算', 'core', 'const half = w.ground ? 3.5 : C.waterSize / 2;', 'const half = C.waterSize / 2;'],
  ['12-11 香蕉皮掉得快一點', 'core', 'bananaGravity: 560,', 'bananaGravity: 320,'],
  ['12-11 通關時先停著等天亮', 'core', "if (s.mode === 'clearing' && s.overTimer >= C.dawn.light) {", "if (s.mode === 'clearing') {"],
  ['12-10 網址 ?reset 清掉解鎖', 'main', 'for (const k of [PLAYED_KEY, CLEARED_KEY, WEAPON_KEY]) localStorage.removeItem(k);', ''],
  ['12-10 舊玩家自動解鎖只做一次', 'main', 'if (localStorage.getItem(MIGRATED_KEY) === null) {', 'if (true) {'],
  ['12-10 香蕉皮局：抽菸的人左邊不放障礙物', 'core', "const bananaBlocked = (a, b, l, r) => C.weapon === 'banana' &&", 'const bananaBlocked = (a, b, l, r) => false &&'],
  ['12-10 香蕉皮局：先出現的人左邊不放新障礙物', 'core', ' || bananaClashObstacle(s, o)) {', ') {'],
  ['12-10 香蕉皮局：等障礙物過去不重抽', 'core', '      s.waitScene = scene;\n', ''],
  ['12-10 香蕉皮局：下棋在樹左邊', 'core', "phase === 'dusk' || C.weapon === 'banana' ? 'left'", "phase === 'dusk' ? 'left'"],
  ['12-10 香蕉皮一次丟一片', 'core', "C.weapon === 'banana' ? C.bananaInterval : C.fireInterval", 'C.fireInterval'],
  ['12-10 香蕉皮掉在路人頭上', 'core', "if (C.weapon === 'banana') p.peel = true;", ''],
  ['12-10 香蕉皮讓抽菸的人滑倒', 'core', "p.slip = true; // 香蕉皮版：踩到滑倒，滾出畫面", ''],
  ['12-14 香蕉皮留在踩到的地方', 'core', "if (p.peelX !== undefined) p.peelX -= move;", ''],
  ['12-16 圖鑑：出現在畫面上才記', 'core', 'const onScreen = (x, w) => x < W && x + w > 0;', 'const onScreen = () => true;'],
  ['12-16 圖鑑：撞到記下來', 'core', 's.dexHit[cause] = 1;', ''],
  ['12-16 圖鑑：樹頂的黑冠麻鷺', 'core', "if (o.type === 'tree' && o.heron) s.dexSeen.heron = 1;", ''],
  ['12-16 圖鑑：一局結束存起來', 'main', 'for (const id of Object.keys(g.dexSeen || {})) {', 'for (const id of []) {'],
  ['12-16 圖鑑：同樣的不算新的', 'main', 'if (!d.seen[id] && DEX.some((e) => e.id === id)) fresh += 1;', 'if (DEX.some((e) => e.id === id)) fresh += 1;'],
  ['12-16 圖鑑：抽菸的人噴中才寫第二行', 'main', "(e.tab === 'weapon' || e.tab === 'walker' ? dexKnown(e, d) : !!d.hit[e.id])", '(dexKnown(e, d))'],
  ['12-16 圖鑑：沒遇到只有問號', 'main', "name.textContent = known ? e.name : '？？？';", 'name.textContent = e.name;'],
  ['12-10 滑倒的人滑出畫面', 'core', 'p.slip ? C.slipSpeed :', 'p.slip ? 0 :'],
  ['12-10 封面黑影的無人機不能開始', 'main', "if (mode === 'title' && !unlocked(coverPick)) {", 'if (false) {'],
  ['12-10 封面 ＜ 往回換', 'main', 'coverPick = ORDER[(i + dir + ORDER.length) % ORDER.length];', 'coverPick = ORDER[(i + 1) % ORDER.length];'],
  ['12-10 封面左右鍵換無人機', 'main', "if (mode === 'title' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) coverStep(e.code === 'ArrowLeft' ? -1 : 1);", ''],
  ['12-10 香蕉皮的報紙寫香蕉皮的事', 'main', 'CHILI ? ENDINGS_CHILI : BANANA ? ENDINGS_BANANA : ENDINGS', 'CHILI ? ENDINGS_CHILI : ENDINGS'],
  ['12-10 之前通關過香蕉皮的人直接解鎖', 'main', "if (localStorage.getItem('smoke-patrol-best-banana') !== null) store(CLEARED_KEY);", ''],
  ['12-10 換武器會記住（封面）', 'main', '      useWeapon(coverPick);\n      saveWeapon();', '      useWeapon(coverPick);'],
  ["12-10 報紙拍下去之後才跳解鎖","main","if (mode === 'over' && pendingUnlock.length && now - overShownAt > PAPER_LOCK) openUnlock();","if (mode === 'over' && pendingUnlock.length) openUnlock();"],
  ["12-10 解鎖動畫還在播時點一下先變彩色","main","if (now - unlockAt < UNLOCK_ANIM) {","if (false) {"],
  ["12-10 從教學回到報紙不用再等","main","    overShownAt = performance.now() - PAPER_LOCK - 1;\n",""],
  ["12-10 解鎖時報紙還在後面","main","(k === 'over' && m === 'unlock')","false"],
  ["12-10 之前玩過的人辣椒醬直接解鎖","main","!== null) store(PLAYED_KEY);","!== null) {}"],
  ["12-10 解鎖過了不再跳","main","    if (!unlocked('chili')) fresh.push('chili');","    fresh.push('chili');"],
  ['E2 被抓動畫播完才結束', 'core', "if (s.overTimer >= (s.mode === 'busted' ? C.bustScene : 1.5)) {", 'if (s.overTimer >= 1.5) {'],
];
const only = process.argv[2];
const MUTANTS = only ? ALL_MUTANTS.filter((m) => m[0].startsWith(only)) : ALL_MUTANTS;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drone-mutation-'));
fs.mkdirSync(path.join(tmp, 'site'));
fs.mkdirSync(path.join(tmp, 'test'));
const original = {};
for (const f of Object.values(FILES)) {
  for (const name of [f.src, f.test]) {
    original[name] = fs.readFileSync(path.join(root, name), 'utf8');
    fs.writeFileSync(path.join(tmp, name), original[name]);
  }
}

// 名字有「辣」的（辣椒醬才有的規則）用辣椒醬跑測試，其他用水槍（預設）
function run(file, source, weapon) {
  const f = FILES[file];
  fs.writeFileSync(path.join(tmp, f.src), source);
  const r = spawnSync(process.execPath, ['--test', path.join(tmp, f.test)], { encoding: 'utf8', env: { ...process.env, WEAPON: weapon || '' } });
  fs.writeFileSync(path.join(tmp, f.src), original[f.src]);
  const out = r.stdout + r.stderr;
  const pass = Number((r.stdout.match(/^# pass (\d+)/m) || [])[1]);
  const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1]);
  // 「抓到」要同時成立：測試真的有跑（有通過的項目）、有項目是「檢查不符」而失敗，
  // 而且沒有程式錯誤（語法錯誤、TypeError 之類）。改壞的程式跑不起來、或在無關的地方出錯，都不算抓到。
  const crashed = /SyntaxError|TypeError|ReferenceError|RangeError/.test(out);
  const asserted = /ERR_ASSERTION/.test(out);
  return { pass, fail, ok: r.status === 0, caught: r.status !== 0 && pass > 0 && fail > 0 && asserted && !crashed, crashed };
}

let missed = 0;
try {
  for (const file of Object.keys(FILES)) {
    for (const w of ['water', 'chili']) if (!run(file, original[FILES[file].src], w).ok) throw new Error(`沒改壞時 ${FILES[file].test}（${w}）就失敗了，先修好測試`);
  }
  for (const [rule, file, from, to] of MUTANTS) {
    const src = original[FILES[file].src];
    const n = src.split(from).length - 1;
    if (n !== 1) {
      console.log(`？ ${rule}：要改的程式出現 ${n} 次，沒辦法改`);
      missed++;
      continue;
    }
    const r = run(file, src.replace(from, () => to), rule.includes('辣') ? 'chili' : rule.includes('香蕉') ? 'banana' : 'water');
    if (!r.caught) missed++;
    const why = r.caught ? `（${r.fail} 項失敗）` : r.crashed ? '（改壞的程式出錯，不算）' : '';
    console.log(`${r.caught ? '✓ 抓到' : '✗ 沒抓到'}  ${rule}${why}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n共 ${MUTANTS.length} 種改壞，${MUTANTS.length - missed} 種抓到，${missed} 種沒抓到`);
process.exitCode = missed ? 1 : 0;
