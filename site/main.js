'use strict';
// 畫面、操作和流程（開始、暫停、結束）。規則在 game-core.js。
// 陽春版：先用方塊代替圖案，確認手感後再畫正式點陣圖。
(function () {
  const G = window.GameCore;
  const { W, H, C } = G;
  const BEST_KEY = 'smoke-patrol-best';

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const screens = {
    title: document.getElementById('title'),
    paused: document.getElementById('paused'),
    over: document.getElementById('over'),
  };

  // ---------- 最高分（S2） ----------
  function readBest() {
    try {
      return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0);
    } catch {
      return 0; // 瀏覽器不允許存資料時，照樣可以玩
    }
  }
  function writeBest(v) {
    try {
      localStorage.setItem(BEST_KEY, String(v));
    } catch {
      /* 存不進去就算了 */
    }
  }
  let best = readBest();
  // 別的分頁破紀錄時，這一頁顯示的最高分也跟著更新
  window.addEventListener('storage', (e) => {
    if (e.key !== BEST_KEY) return;
    best = Math.max(best, readBest());
    for (const el of document.querySelectorAll('[data-best]')) el.textContent = best;
  });
  let newRecord = false;

  // ---------- 放大（G1） ----------
  function fit() {
    // 電腦用整數倍，像素最方正；手機螢幕小，用可以放到最大的倍數（R1）
    const raw = Math.min(window.innerWidth / W, window.innerHeight / H);
    const s = isTouch() ? Math.max(1, raw) : Math.max(1, Math.floor(raw));
    stage.style.width = W * s + 'px';
    stage.style.height = H * s + 'px';
    stage.style.setProperty('--s', s);
  }
  window.addEventListener('resize', fit);
  function isTouch() {
    return document.documentElement.classList.contains('touch');
  }
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
  fit();

  // ---------- 操作 ----------
  const keys = new Set();
  const input = { up: false, down: false, left: false, right: false, fire: false, aimX: W / 2, aimY: H / 2 };
  let mouseInside = false;
  let mouseDown = false;
  let needRelease = false; // 開始時按下的那一下不算射擊
  const mouse = { x: W / 2, y: H / 2 }; // 準心現在的位置
  let clicks = []; // 點了但還沒射出去的幾發，各自記住點下去時的瞄準點

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };

  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code] || e.code === 'Space') e.preventDefault();
    if (KEYMAP[e.code]) keys.add(e.code); // 記實體按鍵：同時按 W 和 ↑，放開其中一個還會繼續往上
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (mode === 'play') setMode('paused');
      else if (mode === 'paused') setMode('play');
    }
    if (e.code === 'Space') tryStart();
  });
  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) keys.delete(e.code);
  });

  function toGame(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  stage.addEventListener('mousemove', (e) => {
    const p = toGame(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouseInside = true;
  });
  stage.addEventListener('mouseleave', () => {
    mouseInside = false;
  });
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = toGame(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouseInside = true;
    mouseDown = true;
    if (mode === 'play' && !needRelease && clicks.length < 4) clicks.push({ x: p.x, y: p.y });
    tryStart();
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button !== 0) return;
    mouseDown = false;
    needRelease = false;
  });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- 手機、平板（R） ----------
  // 左下區域按下去：搖桿出現在手指的位置（R2）。其他地方按下去：往手指的位置射水，按住連射（R3）。
  // 用手指的編號分開記，一手移動、一手射水互不干擾。
  const STICK_R = 40; // 手指拖多遠算推到底（螢幕像素）
  const STICK_DEAD = 0.15; // 只動一點點不算
  const touch = { stickId: null, sx: 0, sy: 0, dx: 0, dy: 0, fireId: null, ignore: new Set() };
  let touchFiring = false;
  const stickEl = document.getElementById('stick');
  const knobEl = document.getElementById('knob');
  const pauseBtn = document.getElementById('pauseBtn');
  const inStickZone = (t) => t.clientX < window.innerWidth * 0.4 && t.clientY > window.innerHeight * 0.5;
  function showStick(on) {
    stickEl.classList.toggle('on', on);
    knobEl.classList.toggle('on', on);
    stickEl.style.left = touch.sx + 'px';
    stickEl.style.top = touch.sy + 'px';
    knobEl.style.left = touch.sx + touch.dx + 'px';
    knobEl.style.top = touch.sy + touch.dy + 'px';
  }
  function aimAt(t) {
    const p = toGame(t);
    mouse.x = Math.min(W, Math.max(0, p.x));
    mouse.y = Math.min(H, Math.max(0, p.y));
  }
  function stopTouches() {
    touch.stickId = null;
    touch.fireId = null;
    touch.dx = touch.dy = 0;
    touchFiring = false;
    showStick(false);
  }
  window.addEventListener('touchstart', (e) => {
    if (!isTouch()) {
      document.documentElement.classList.add('touch');
      fit();
    }
    if (e.target && e.target.closest && e.target.closest('#pauseBtn')) return; // 讓暫停鈕自己處理
    e.preventDefault(); // 不要再送一次滑鼠事件，也不要捲動、縮放
    for (const t of e.changedTouches) {
      if (mode === 'paused') {
        setMode('play'); // 點一下繼續
        touch.ignore.add(t.identifier);
        continue;
      }
      if (mode !== 'play') {
        tryStart();
        touch.ignore.add(t.identifier); // 開始遊戲的那一下不算射擊、不算搖桿
        continue;
      }
      if (inStickZone(t) && touch.stickId === null) {
        touch.stickId = t.identifier;
        touch.sx = t.clientX;
        touch.sy = t.clientY;
        touch.dx = touch.dy = 0;
        showStick(true);
      } else if (touch.fireId === null) {
        touch.fireId = t.identifier;
        aimAt(t);
        touchFiring = true;
        if (clicks.length < 4) clicks.push({ x: mouse.x, y: mouse.y }); // 很快點一下也射一發
      }
    }
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === touch.stickId) {
        let dx = t.clientX - touch.sx;
        let dy = t.clientY - touch.sy;
        const len = Math.hypot(dx, dy);
        if (len > STICK_R) {
          dx *= STICK_R / len;
          dy *= STICK_R / len;
        }
        touch.dx = dx;
        touch.dy = dy;
        showStick(true);
      } else if (t.identifier === touch.fireId) {
        aimAt(t); // 手指移動，瞄準的地方跟著移動
      }
    }
  }, { passive: false });
  function touchEnd(e) {
    for (const t of e.changedTouches) {
      touch.ignore.delete(t.identifier);
      if (t.identifier === touch.stickId) {
        touch.stickId = null; // 放開搖桿就停（stickInput 只看還按著的搖桿）
        showStick(false);
      } else if (t.identifier === touch.fireId) {
        touch.fireId = null;
        touchFiring = false; // 放開就不射
      }
    }
  }
  window.addEventListener('touchend', touchEnd);
  window.addEventListener('touchcancel', touchEnd);
  // 搖桿推的方向和程度（-1～1）；推一點點不算
  function stickInput() {
    if (touch.stickId === null) return [0, 0];
    const x = touch.dx / STICK_R;
    const y = touch.dy / STICK_R;
    return Math.hypot(x, y) < STICK_DEAD ? [0, 0] : [x, y];
  }
  pauseBtn.addEventListener('click', () => {
    if (mode === 'play') setMode('paused'); // 暫停鈕
  });

  // C7：切到別的分頁或視窗時自動暫停，也放開所有按鍵。
  function releaseAll() {
    keys.clear();
    mouseDown = false;
    stopTouches();
  }
  window.addEventListener('blur', () => {
    releaseAll();
    if (mode === 'play') setMode('paused');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      releaseAll();
      if (mode === 'play') setMode('paused');
    }
  });

  // ---------- 流程 ----------
  let mode = 'title'; // title / play / paused / over
  let game = G.createGame(seedFromUrl());
  let overShownAt = 0;
  let demoScroll = 0; // 開始畫面背後的背景慢慢捲動

  function seedFromUrl() {
    const v = Number(new URLSearchParams(location.search).get('seed'));
    return Number.isFinite(v) && v > 0 ? v : Date.now();
  }

  function setMode(m) {
    if (m === 'play') {
      // 開始或繼續時重新計時，暫停或切走的時間不補跑（K3、C7）
      last = performance.now();
      acc = 0;
    }
    if (m !== 'play') clicks = [];
    if (m !== 'play') stopTouches();
    stage.classList.toggle('playing', m === 'play'); // 觸控時才顯示暫停鈕（R4）
    mode = m;
    screens.title.hidden = m !== 'title';
    screens.paused.hidden = m !== 'paused';
    screens.over.hidden = m !== 'over';
    for (const el of document.querySelectorAll('[data-best]')) el.textContent = best;
    if (m === 'over') {
      document.querySelector('[data-score]').textContent = game.score;
      document.querySelector('[data-new]').hidden = !newRecord;
      overShownAt = performance.now();
    }
  }

  function tryStart() {
    if (mode === 'title' || (mode === 'over' && performance.now() - overShownAt > 600)) {
      game = G.createGame(seedFromUrl());
      newRecord = false;
      needRelease = mouseDown;
      setMode('play');
    }
  }

  // ---------- 主迴圈（K3：固定每步時間） ----------
  let acc = 0;
  let last = performance.now();
  function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    if (mode === 'play') {
      const held = (dir) => [...keys].some((code) => KEYMAP[code] === dir);
      input.up = held('up');
      input.down = held('down');
      input.left = held('left');
      input.right = held('right');
      [input.stickX, input.stickY] = stickInput();
      const r = G.advanceClock(acc, dt);
      acc = r.acc;
      for (let i = 0; i < r.steps; i++) {
        // 很快點一下（按下和放開都在兩次更新之間）也要射出一發
        // 有點了還沒射的，先照點下去時的瞄準點射；否則按住時照準心現在的位置連射
        const queued = clicks[0];
        input.fire = !!queued || (mouseDown && !needRelease) || touchFiring;
        input.aimX = queued ? queued.x : mouse.x;
        input.aimY = queued ? queued.y : mouse.y;
        const before = game.cooldown;
        G.step(game, input);
        if (queued && game.cooldown > before) clicks.shift();
      }
      handleEvents();
    } else {
      acc = 0;
      if (mode === 'title') demoScroll += 20 * Math.min(dt, 0.1);
    }
    draw();
    requestAnimationFrame(frame);
  }

  function handleEvents() {
    for (const ev of game.events) {
      if (ev === 'crash') {
        // 先讀目前存的最高分：同時開兩個分頁時，才不會用舊的數字比較，把高分蓋掉（S2）
        best = Math.max(best, readBest());
        if (game.score > best) {
          // 墜落時就先存，避免重新整理後遺失（V11）。
          best = game.score;
          newRecord = true;
          writeBest(best);
        }
      }
      if (ev === 'over') setMode('over');
    }
    game.events.length = 0;
  }

  // ---------- 繪圖（圖案在 sprites.js） ----------
  const S = window.Sprites;
  let T = S.THEMES.day; // 色調：開始畫面是白天；遊戲中照時間變黃昏、夜晚（N1、N2），每一幀在 draw() 裡更新
  const LOOKS = ['office', 'worker', 'uncle', 'youth'];
  const BIRD_TYPES = G.BIRD_TYPES;
  const PAL = {
    water: '#58c8f8', waterLight: '#e8fcff', waterDark: '#1e5aa8', smoke: '#f4f4f0', smokeEdge: '#7a7c88',
    heart: '#f04858', heartEmpty: '#503040', text: '#ffffff', textShade: '#203048',
  };

  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };

  // 3×5 點陣數字（HUD 用）
  const FONT = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111',
    4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010',
    8: '111101111101111', 9: '111101111001111', '+': '000010111010000', '-': '000000111000000',
  };
  function text(str, x, y, color) {
    let cx = Math.round(x);
    for (const ch of String(str)) {
      const g = FONT[ch];
      if (g) {
        for (let i = 0; i < 15; i++) {
          if (g[i] === '1') {
            rect(cx + (i % 3) + 1, y + Math.floor(i / 3) + 1, 1, 1, PAL.textShade);
            rect(cx + (i % 3), y + Math.floor(i / 3), 1, 1, color);
          }
        }
      }
      cx += 4;
    }
  }

  const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
  function heart(x, y, full) {
    HEART.forEach((row, j) => {
      for (let i = 0; i < 7; i++) if (row[i] === '1') rect(x + i, y + j, 1, 1, full ? PAL.heart : PAL.heartEmpty);
    });
  }

  function drawSmoker(p) {
    const fleeing = p.state === 'fleeing';
    const pose = (p.move === 'stand' || p.waiting) && !fleeing ? 'stand' : Math.floor(p.age * (fleeing ? 8 : 4)) % 2 ? 'walkA' : 'walkB';
    const flip = fleeing || p.walk > 0 || p.face > 0; // 預設面向左；往右走、面向右站、跑走時轉身
    const h = p.h || C.smokerH;
    const squat = h < C.smokerH; // 工地師傅蹲著抽（跑走時站起來）
    if (!fleeing) shadow(p.x, p.y + h);
    ctx.globalAlpha = fleeing ? 0.4 : 1; // T2、T3：打過的人半透明
    if (squat && !fleeing) S.drawSprite(ctx, S.squatter(false), p.x - 1, p.y, { flip, outline: true });
    else S.drawSprite(ctx, S.person(LOOKS[p.look], pose, fleeing), p.x - 1, p.y + h - C.smokerH, { flip, outline: !fleeing }); // 跑走時手上沒有菸
    ctx.globalAlpha = 1;
    if (!fleeing && p.phone > 0) {
      // 上班族停下來滑手機：手機貼在臉前，螢幕亮亮的
      const fx = flip ? p.x + 6 : p.x;
      rect(fx, p.y + 3, 2, 3, '#202028');
      rect(fx + (flip ? 0 : 1), p.y + 4, 1, 1, '#9ce8ff');
    }
    if (fleeing) {
      S.drawSprite(ctx, S.ANGRY, p.x + 3, p.y - 7); // 生氣的「！」
    } else {
      // 菸頭一閃一閃，冒出一串往上飄的煙（未來有不抽菸的路人時，一眼看得出誰在抽菸）
      const ex = flip ? p.x + 8 : p.x - 1;
      const ey = p.y + 9;
      if (p.puff > 0) {
        // 藍白拖阿伯剛往上吐了一個煙圈：嘴邊冒一小團煙
        rect(p.x + 2, p.y - 1, 4, 2, PAL.smokeEdge);
        rect(p.x + 3, p.y - 1, 2, 1, PAL.smoke);
      }
      if (T.glow > 0) {
        // N2：天黑時菸頭會發光，遠遠就看得到誰在抽菸
        ctx.globalAlpha = 0.25 * T.glow;
        rect(ex - 2, ey - 2, 5, 5, '#ff8030');
        ctx.globalAlpha = 0.55 * T.glow;
        rect(ex - 1, ey - 1, 3, 3, '#ffa040');
        ctx.globalAlpha = 1;
      }
      rect(ex, ey, 1, 1, Math.floor(p.age * 3) % 2 ? '#ff3818' : '#ffb030');
      for (let i = 0; i < 3; i++) {
        const ph = (p.age * 0.7 + i / 3) % 1; // 0 剛冒出、1 飄到頂
        const size = ph < 0.3 ? 2 : 3;
        const sx = ex + (flip ? 1 : -1) * Math.round(ph * 4) + Math.round(Math.sin(ph * 6 + p.age) * 1.5) - 1;
        const sy = ey - 3 - Math.round(ph * 18);
        ctx.globalAlpha = ph < 0.75 ? 1 : (1 - ph) * 4;
        rect(sx - 1, sy - 1, size + 2, size + 2, PAL.smokeEdge);
        rect(sx, sy, size, size, PAL.smoke);
        ctx.globalAlpha = 1;
      }
    }
  }

  function shadow(x, feet) {
    rect(x - 1, feet - 1, 10, 2, 'rgba(40, 20, 20, 0.35)'); // 腳下的影子
  }

  // 不抽菸的路人（P1、P3）：沒有菸、沒有煙；被噴到就變淡、停在原地滴水
  function drawWalker(p, g) {
    const wet = p.state === 'wet';
    const h = p.h || C.smokerH;
    const moving = p.walk && !wet && !p.waiting && !(p.sniff > 0);
    const legs = moving ? (Math.floor(p.age * (p.rush || p.kind === 'jogger' ? 10 : 4)) % 2 ? 'walkA' : 'walkB') : 'stand';
    const flip = p.walk ? p.walk > 0 : p.face > 0;
    let pose = legs;
    if (p.kind === 'student' && p.rush && !wet) pose = 'rush';
    if (p.kind === 'queue' && !wet && g.smokers.some((q) => q.state === 'smoking' && Math.abs(q.x - p.x) < 14)) pose = Math.floor(p.age * 6) % 2 ? 'fan' : 'stand';
    if (p.kind === 'chess') pose = !wet && Math.floor(p.age / 1.6) % 3 === 0 ? 'reach' : 'stand';
    shadow(p.x, p.y + h);
    ctx.globalAlpha = wet ? 0.55 : 1;
    S.drawSprite(ctx, S.passerby(p.kind, pose, p.look, legs), p.x - 1, p.y, { flip, outline: !wet });
    if (p.kind === 'dog') {
      // 狗走在前面，牽繩從手拉到狗的脖子
      const dir = flip ? 1 : -1;
      const dx = flip ? p.x + 12 : p.x - 12;
      const feet = p.y + h;
      const frame = p.sniff > 0 || wet ? 'sniff' : moving ? (Math.floor(p.age * 6) % 2 ? 'walkA' : 'walkB') : 'walkA';
      S.drawSprite(ctx, S.DOG[frame], dx, feet - 6, { flip, outline: !wet });
      const hx = flip ? p.x + 8 : p.x - 1;
      const nx = flip ? dx + 1 : dx + 7;
      for (let i = 0; i <= 4; i++) rect(hx + ((nx - hx) * i) / 4, p.y + 9 + ((feet - 4 - p.y - 9) * i) / 4, 1, 1, '#c03030');
      if (p.sniff > 0 && !wet) rect(dx + (dir < 0 ? -2 : 9), feet - 2, 1, 1, '#ffffff'); // 聞地上
    }
    ctx.globalAlpha = 1;
    if (p.kind === 'student' && p.rush && !wet && moving) {
      // 加快腳步：腳後跟揚起小灰塵
      const bx = flip ? p.x - 3 : p.x + 9;
      rect(bx, p.y + h - 2, 2, 1, 'rgba(255,255,255,0.7)');
    }
    if (wet) {
      // 頭上一直滴水，腳下的水漥慢慢變大
      for (let i = 0; i < 3; i++) {
        const ph = (p.wetT * 1.6 + i / 3) % 1;
        rect(p.x + 1 + i * 3, p.y + 2 + ph * (h - 3), 1, 2, PAL.water);
      }
      const pw = Math.min(12, 3 + Math.floor(p.wetT * 6));
      rect(p.x + 4 - pw / 2, p.y + h - 1, pw, 1, PAL.water);
    }
  }

  function drawProp(o) {
    if (o.type === 'chess') S.drawSprite(ctx, S.CHESS_TABLE, o.x, G.LANES[1] - 10);
    if (o.type === 'bus') S.drawSprite(ctx, S.BUS_STOP, o.x, G.LANES[1] - 24);
  }

  function drawObstacle(o, time) {
    if (o.type === 'ring') {
      // 煙圈：快飄到頂時慢慢變淡
      ctx.globalAlpha = Math.max(0, Math.min(1, (o.y - C.ring.top) / 12));
      S.drawSprite(ctx, S.RING, o.x, o.y, { outline: 'outer' }); // 只描外圍，看起來是空心的
      ctx.globalAlpha = 1;
      return;
    }
    if (o.type === 'sparrow') return S.drawSprite(ctx, S.BIRDS.sparrow.frames[Math.floor(o.age * 8) % 2], o.x, o.y, { outline: true });
    if (o.type === 'bat') return S.drawSprite(ctx, S.BAT[Math.floor(o.age * 10) % 2], o.x, o.y, { outline: true });
    if (o.type === 'dove') return S.drawSprite(ctx, S.BIRDS.dove.frames[Math.floor(o.age * 4) % 2], o.x, o.y, { outline: true });
    if (o.type === 'coo') return S.drawCoo(ctx, o.x, o.y, Math.min(1, o.life * 2), o.text);
    if (o.type === 'light') return S.drawSignal(ctx, o.x, o.top, time, T);
    if (o.type === 'tree') return S.drawTree(ctx, o.x, o.top, time, o.heron && (G.heronUp(o) ? 'up' : 'down'), T);
    if (o.type === 'crane') {
      const [beam, , ...cable] = G.obstacleRects(o); // 鋼梁、吊鉤（drawCrane 自己畫）、鋼索
      return S.drawCrane(ctx, cable, beam.x, beam.y, T);
    }
    if (o.type === 'sign') return S.drawSignColumn(ctx, o.x, o.signs, T);
  }

  // 水柱：每一發往回拖一條尾巴，長度剛好接到下一發，連起來就是一道水柱。
  // 判定還是只看最前端那一點（規則在 game-core.js）。三層顏色：深藍外框、水藍、白色亮線。
  const STREAM = C.waterSpeed * C.fireInterval + 1;
  function drawWaterStream(waters) {
    for (const [size, color] of [[4, PAL.waterDark], [2, PAL.water], [1, PAL.waterLight]]) {
      for (const w of waters) {
        const sp = Math.hypot(w.vx, w.vy);
        const ux = w.vx / sp;
        const uy = w.vy / sp;
        const len = Math.min(STREAM, Math.hypot(w.x - w.ox, w.y - w.oy)); // 剛射出的不會畫到無人機後面
        for (let i = 0; i <= len; i++) {
          const o = Math.floor(size / 2);
          rect(w.x - ux * i - o, w.y - uy * i - o, size, size, color);
        }
      }
    }
  }

  // 速度感：天空中往左掠過的風線，比地面快 2～3 倍；越快越多、越長（12-07 第三次試玩：速度感不夠）
  function drawSpeedLines(g) {
    const mul = G.speedMul(g.time);
    const n = 5 + Math.round((mul - 1) * 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    for (let i = 0; i < n; i++) {
      const fast = 2 + (i % 3) * 0.5;
      const len = Math.round(8 + mul * 6 + (i % 3) * 4);
      const span = W + len + 40;
      const x = W + 20 - ((g.scrollX * fast + i * 89) % span);
      const y = 6 + ((i * 37) % 104);
      ctx.fillRect(Math.round(x), y, len, 1);
    }
  }

  function drawDrone(g) {
    const d = g.drone;
    if (g.mode === 'play' && g.inv > 0 && Math.floor(g.inv * 10) % 2 === 0) return; // O2：閃爍
    if (g.mode === 'play') {
      // 無人機後面拖兩道風，越快越長
      const len = Math.round(3 + G.speedMul(g.time) * 3) + (Math.floor(g.time * 15) % 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.fillRect(Math.round(d.x) - len - 1, Math.round(d.y) + 3, len, 1);
      ctx.fillRect(Math.round(d.x) - len + 2, Math.round(d.y) + 6, len - 2, 1);
    }
    S.drawSprite(ctx, S.DRONE[Math.floor(g.time * 20) % 2], d.x, d.y, { outline: true });
    if (g.mode !== 'play') {
      const k = Math.floor(g.time * 6) % 3;
      rect(d.x + 4 - k, d.y - 3 - k, 3, 3, '#606068'); // H2：冒煙
    }
  }

  function drawCrosshair() {
    const x = Math.round(mouse.x);
    const y = Math.round(mouse.y);
    for (const [c, o] of [[PAL.textShade, 1], [PAL.text, 0]]) {
      rect(x - 4 + o, y + o, 3, 1, c);
      rect(x + 2 + o, y + o, 3, 1, c);
      rect(x + o, y - 4 + o, 1, 3, c);
      rect(x + o, y + 2 + o, 1, 3, c);
    }
  }

  function draw() {
    ctx.imageSmoothingEnabled = false;
    if (mode === 'title') {
      T = S.THEMES.day;
      S.setAmbient(1);
      S.drawStreet(ctx, demoScroll, T);
      stage.classList.remove('aiming');
      return;
    }
    const g = game;
    const mix = G.phaseMix(g.time);
    T = S.mixTheme(mix.from, mix.to, mix.t);
    S.setAmbient(T.people);
    S.drawStreet(ctx, g.scrollX, T);
    for (const o of g.obstacles) if (o.type === 'sign') S.drawSignBuilding(ctx, o.x, T);
    drawSpeedLines(g);
    // 行人、棋桌、站牌照前後排序（看腳的位置）：後排先畫。棋桌和站牌在中排前面一點，
    // 所以樹下看棋的人（後排）在棋桌後面，下棋的阿公在前面
    const feet = (p) => (p.type ? G.LANES[1] - 0.5 : p.y + (p.h || C.smokerH));
    const scene = [...g.props, ...g.smokers, ...g.walkers].sort((a, b) => feet(a) - feet(b));
    for (const p of scene) p.type ? drawProp(p) : p.kind === 'smoker' ? drawSmoker(p) : drawWalker(p, g);
    for (const o of g.obstacles) if (!BIRD_TYPES.includes(o.type)) drawObstacle(o, g.time);
    for (const o of g.obstacles) if (BIRD_TYPES.includes(o.type)) drawObstacle(o, g.time);
    drawWaterStream(g.waters);
    for (const s of g.splashes) {
      if (s.smoke) {
        // 煙圈被打散：一團往外散的煙
        const k = Math.round((0.3 - s.t) * 20);
        for (const [dx, dy] of [[-k, 0], [k, 0], [0, -k], [0, k]]) {
          rect(s.x + dx - 2, s.y + dy - 2, 4, 4, PAL.smokeEdge);
          rect(s.x + dx - 1, s.y + dy - 1, 2, 2, PAL.smoke);
        }
        continue;
      }
      const k = s.t > 0.15 ? 2 : 4;
      for (const [dx, dy] of [[-k, -1], [k, -1], [0, -k], [-k + 1, -k + 1], [k - 1, -k + 1]]) {
        rect(s.x + dx - 1, s.y + dy - 1, 3, 3, PAL.waterDark);
        rect(s.x + dx, s.y + dy, 1, 1, PAL.waterLight);
      }
    }
    drawDrone(g);
    for (const p of g.popups) text(p.text, p.x - 2, p.y, p.bad ? '#ff4040' : '#f8e040'); // 扣分是紅色
    for (let i = 0; i < C.hp; i++) heart(4 + i * 9, 4, i < g.hp); // H1
    const sc = String(g.score);
    text(sc, W - 4 - sc.length * 4, 4, PAL.text); // S1
    const aiming = mode === 'play' && (mouseInside || touchFiring);
    stage.classList.toggle('aiming', aiming);
    if (aiming) drawCrosshair();
  }


  setMode('title');
  // 字型載入後再開始畫（招牌和斑鳩叫聲要用）；載入失敗也照樣開始
  S.loadFont().then(() => requestAnimationFrame(frame));

  // 自動測試用：讀取目前狀態。
  window.__drone = { get mode() { return mode; }, get game() { return game; }, get best() { return best; } };
})();
