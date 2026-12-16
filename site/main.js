'use strict';
// 畫面、操作和流程（開始、暫停、結束）。規則在 game-core.js。
// 陽春版：先用方塊代替圖案，確認手感後再畫正式點陣圖。
(function () {
  const G = window.GameCore;
  const { W, H, C } = G;
  // ---------- 計分：空氣汙染條（12-08 使用者選定；測試設定已刪除） ----------
  // 沒噴到、走出畫面的抽菸的人讓汙染上升；成績是空氣品質 ＝ 100 － 汙染（%）
  const SCORING = 'smog';
  // 12-09：封面上可以換武器（水槍／辣椒醬），記住上次選的；沒選過就是原本的水槍
  const WEAPON_KEY = 'smoke-patrol-weapon';
  try {
    const wpn = localStorage.getItem(WEAPON_KEY);
    if (wpn === 'water' || wpn === 'chili' || wpn === 'banana') C.weapon = wpn;
  } catch {
    /* 讀不到就用預設的水槍 */
  }
  // 12-10：辣椒醬玩過一次（不管墜毀、被抓、通關）才解鎖；第三個武器香蕉皮通關一次才解鎖
  const PLAYED_KEY = 'smoke-patrol-played';
  const CLEARED_KEY = 'smoke-patrol-cleared';
  const memo = {}; // 瀏覽器不讓存資料時，這次打開的期間還是算解鎖
  function stored(k) {
    if (memo[k]) return true;
    try {
      return localStorage.getItem(k) === '1';
    } catch {
      return false;
    }
  }
  function store(k) {
    memo[k] = true;
    try {
      localStorage.setItem(k, '1');
    } catch {
      /* 存不進去，下次打開要再解鎖一次 */
    }
  }
  const unlocked = (name) => name === 'water' || (name === 'chili' && stored(PLAYED_KEY)) || (name === 'banana' && stored(CLEARED_KEY));
  const MIGRATED_KEY = 'smoke-patrol-unlock-checked';
  const SCORE_RESET_KEY = 'smoke-patrol-best-reset-1214';
  try {
    // 12-10：網址加 ?reset → 武器回到沒解鎖（最高分、看過的教學都留著），可以再看一次解鎖動畫
    if (new URLSearchParams(location.search).has('reset')) {
      for (const k of [PLAYED_KEY, CLEARED_KEY, WEAPON_KEY]) localStorage.removeItem(k);
      localStorage.setItem(MIGRATED_KEY, '1');
      C.weapon = 'water';
      if (typeof history !== 'undefined') history.replaceState(null, '', location.pathname); // 網址拿掉 ?reset，重新整理不會又重設
    }
    // 這個功能之前就玩過的人（存過最高分）：已經算玩過一次，辣椒醬直接解鎖（只看一次，重設過的不再自動解鎖）
    if (localStorage.getItem(MIGRATED_KEY) === null) {
      if (localStorage.getItem('smoke-patrol-best-smog') !== null || localStorage.getItem('smoke-patrol-best-chili') !== null) store(PLAYED_KEY);
      if (localStorage.getItem('smoke-patrol-best-banana') !== null) store(CLEARED_KEY);
      localStorage.setItem(MIGRATED_KEY, '1');
    }
    // 12-14：汙染條改成「噴到幾個／總人數」，舊公式的最高分清掉一次（上面先用舊分數判斷解鎖，再清）
    if (localStorage.getItem(SCORE_RESET_KEY) === null) {
      for (const k of ['smoke-patrol-best-smog', 'smoke-patrol-best-chili', 'smoke-patrol-best-banana']) localStorage.removeItem(k);
      localStorage.setItem(SCORE_RESET_KEY, '1');
    }
  } catch {
    /* 讀不到就照新玩家 */
  }
  if (!unlocked(C.weapon)) C.weapon = 'water'; // 選過辣椒醬、但解鎖紀錄不見了：用水槍
  const bestKey = () => (C.weapon === 'chili' ? 'smoke-patrol-best-chili' : C.weapon === 'banana' ? 'smoke-patrol-best-banana' : 'smoke-patrol-best-smog'); // 兩種武器的最高分分開存，不會互相蓋掉
  const result = (g) => G.percent(g) || 0;
  const fmt = (v) => v + '%';

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const screens = {
    title: document.getElementById('title'),
    paused: document.getElementById('paused'),
    over: document.getElementById('over'),
    tutorial: document.getElementById('tutorial'),
    unlock: document.getElementById('unlock'),
    dex: document.getElementById('dex'),
  };

  // ---------- 最高分（S2） ----------
  function readBest() {
    try {
      return Math.max(0, Number(localStorage.getItem(bestKey())) || 0);
    } catch {
      return 0; // 瀏覽器不允許存資料時，照樣可以玩
    }
  }
  function writeBest(v) {
    try {
      localStorage.setItem(bestKey(), String(v));
    } catch {
      /* 存不進去就算了 */
    }
  }
  let best = readBest();
  // 別的分頁破紀錄時，這一頁顯示的最高分也跟著更新
  window.addEventListener('storage', (e) => {
    if (e.key !== bestKey()) return;
    best = Math.max(best, readBest());
    for (const el of document.querySelectorAll('[data-best]')) el.textContent = fmt(best);
  });
  let newRecord = false;

  // ---------- 放大（G1） ----------
  let scale = 3; // 遊戲畫面放大幾倍（震動畫面時用）
  function fit() {
    // 電腦用整數倍，像素最方正；手機螢幕小，用可以放到最大的倍數（R1）
    // 手機橫拿：左右兩側各留至少 17% 寬給拇指，畫面放中間，手指才不會擋到畫面
    const side = isTouch() && window.innerWidth > window.innerHeight ? Math.max(130, window.innerWidth * 0.17) : 0;
    const raw = Math.min((window.innerWidth - 2 * side) / W, window.innerHeight / H);
    if (document.documentElement.style) document.documentElement.style.setProperty('--side', side + 'px');
    // 報紙和教學蓋住整個視窗，照視窗大小放大（手機直拿時會比遊戲畫面大）
    if (document.documentElement.style) document.documentElement.style.setProperty('--ps', Math.min(window.innerWidth / 236, window.innerHeight / 160));
    const s = isTouch() ? Math.max(1, raw) : Math.max(1, Math.floor(raw));
    stage.style.width = W * s + 'px';
    stage.style.height = H * s + 'px';
    stage.style.setProperty('--s', s);
    scale = s;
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
    if (e.code === 'Escape' && mode === 'dex') return closeDex(); // 圖鑑：Esc 回到打開前的畫面
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (mode === 'play') setMode('paused');
      else if (mode === 'paused') setMode('play');
    }
    if (mode === 'title' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) coverStep(e.code === 'ArrowLeft' ? -1 : 1); // 封面：左右鍵換無人機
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
    if (e.target && e.target.closest && e.target.closest('button')) return; // 按鈕自己處理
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
  // 兩個「哪裡按下就出現在哪裡」的搖桿，不用找固定位置（R2、R3）：
  // 螢幕左半邊按下是移動搖桿；右半邊按下是瞄準搖桿，往哪推就往那個方向射水，按住連射，放開就停。
  // 瞄準方向接近某個人時，會自動對準他（輔助瞄準，路人也會被對準，要自己判斷該不該射）。
  // 用手指的編號分開記，一手移動、一手射水互不干擾。
  const STICK_R = 40; // 手指拖多遠算推到底（螢幕像素）
  const STICK_DEAD = 0.15; // 只動一點點不算
  const AIM_DEAD = 8; // 瞄準搖桿拖超過幾個像素才換方向
  const ASSIST = 0.22; // 輔助瞄準：方向差多少（弧度，約 13 度）以內會對準那個人
  const pauseBtn = document.getElementById('pauseBtn');
  const makeStick = (base, knob) => ({ id: null, sx: 0, sy: 0, dx: 0, dy: 0, base: document.getElementById(base), knob: document.getElementById(knob) });
  const touch = { move: makeStick('stick', 'knob'), aim: makeStick('aimStick', 'aimKnob'), ignore: new Set() };
  let touchFiring = false;
  let lockOn = null;
  let aimDir = { x: 0.85, y: 0.53 }; // 還沒推過瞄準搖桿時：往右下（地上的人）
  const inMoveZone = (t) => t.clientX < window.innerWidth / 2;
  function showStick(k, on) {
    k.base.classList.toggle('on', on);
    k.knob.classList.toggle('on', on);
    k.base.style.left = k.sx + 'px';
    k.base.style.top = k.sy + 'px';
    k.knob.style.left = k.sx + k.dx + 'px';
    k.knob.style.top = k.sy + k.dy + 'px';
  }
  function grab(k, t) {
    k.id = t.identifier;
    k.sx = t.clientX;
    k.sy = t.clientY;
    k.dx = k.dy = 0;
    showStick(k, true);
  }
  function drag(k, t) {
    let dx = t.clientX - k.sx;
    let dy = t.clientY - k.sy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_R) {
      dx *= STICK_R / len;
      dy *= STICK_R / len;
    }
    k.dx = dx;
    k.dy = dy;
    showStick(k, true);
  }
  // 人往哪邊走（每秒幾像素），用上一次看到的位置算，給輔助瞄準預估提前量
  const seen = new WeakMap();
  function trackPeople() {
    for (const p of [...game.smokers, ...game.walkers]) {
      const prev = seen.get(p);
      if (prev && game.time > prev.t) p.aimVx = (p.x - prev.x) / (game.time - prev.t);
      seen.set(p, { x: p.x, t: game.time });
    }
  }
  // 照瞄準方向算出要射的點（遊戲座標）；方向接近某人現在的位置就對準他，實際射向他會走到的地方（提前量）
  function aimPoint() {
    const d = game.drone;
    const ox = G.dropX(d);
    const oy = d.y + C.droneH - 2;
    const want = Math.atan2(aimDir.y, aimDir.x);
    let pick = null;
    let bestDiff = ASSIST;
    const people = [...game.smokers.filter((p) => p.state === 'smoking'), ...game.walkers.filter((p) => p.state === 'ok')];
    for (const p of people) {
      const cx = p.x + C.smokerW / 2;
      if (cx < 0 || cx > W) continue;
      const cy = p.y + p.h / 2;
      const time = G.launch(ox, oy, cx, cy).t;
      const tx = cx + (p.aimVx || 0) * time;
      let diff = Math.abs(Math.atan2(cy - oy, cx - ox) - want); // 玩家看著他現在的位置推方向
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff < bestDiff) {
        bestDiff = diff;
        pick = { x: tx, y: cy, lock: { x: cx, y: cy } };
      }
    }
    if (pick) return pick; // 輔助瞄準
    // 沒有人：沿著方向往前 60 像素（準心畫在那裡），停在畫面裡
    return { x: Math.min(W - 1, Math.max(0, ox + aimDir.x * 60)), y: Math.min(H - 1, Math.max(0, oy + aimDir.y * 60)) };
  }
  function updateTouchAim(tap = false) {
    if (!touchFiring && !tap) return;
    const a = touch.aim;
    if (Math.hypot(a.dx, a.dy) >= AIM_DEAD) aimDir = { x: a.dx / Math.hypot(a.dx, a.dy), y: a.dy / Math.hypot(a.dx, a.dy) };
    const p = aimPoint();
    mouse.x = p.x;
    mouse.y = p.y;
    lockOn = p.lock || null; // 準心畫在對準的人身上（實際射向他會走到的地方）
  }
  function stopTouches() {
    for (const k of [touch.move, touch.aim]) {
      k.id = null;
      k.dx = k.dy = 0;
      showStick(k, false);
    }
    touchFiring = false;
  }
  window.addEventListener('touchstart', (e) => {
    if (!isTouch()) {
      document.documentElement.classList.add('touch');
      fit();
    }
    if (e.target && e.target.closest && e.target.closest('button')) return; // 讓按鈕（暫停、靜音、怎麼玩）自己處理
    if (mode === 'dex') return; // 圖鑑：手指可以上下捲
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
      if (inMoveZone(t)) {
        if (touch.move.id === null) grab(touch.move, t);
      } else if (touch.aim.id === null) {
        grab(touch.aim, t); // 推過一點點才開始射，免得照上一次的方向誤射
      }
    }
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    if (mode === 'dex') return; // 圖鑑：手指可以上下捲
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === touch.move.id) drag(touch.move, t);
      else if (t.identifier === touch.aim.id) {
        drag(touch.aim, t); // 手指移動，瞄準方向跟著改
        if (Math.hypot(touch.aim.dx, touch.aim.dy) >= AIM_DEAD) touchFiring = true;
        updateTouchAim();
      }
    }
  }, { passive: false });
  function touchEnd(e) {
    for (const t of e.changedTouches) {
      touch.ignore.delete(t.identifier);
      if (t.identifier === touch.move.id) {
        touch.move.id = null; // 放開搖桿就停（stickInput 只看還按著的搖桿）
        showStick(touch.move, false);
      } else if (t.identifier === touch.aim.id) {
        if (!touchFiring) {
          updateTouchAim(true); // 只按一下沒有推：照上一次的方向射一發
          if (clicks.length < 4) clicks.push({ x: mouse.x, y: mouse.y }); // 很快點一下也射一發
        }
        touch.aim.id = null;
        showStick(touch.aim, false);
        touchFiring = false; // 放開就不射
      }
    }
  }
  window.addEventListener('touchend', touchEnd);
  window.addEventListener('touchcancel', touchEnd);
  // 搖桿推的方向和程度（-1～1）；推一點點不算
  function stickInput() {
    const k = touch.move;
    if (k.id === null) return [0, 0];
    const x = k.dx / STICK_R;
    const y = k.dy / STICK_R;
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
  let mode = 'title'; // title / play / paused / over / tutorial / unlock / dex
  let dexFrom = 'title'; // 12-16 圖鑑是從封面、報紙還是暫停打開的（看完回那裡）
  let game = G.createGame(seedFromUrl());
  let overShownAt = 0;
  let pendingUnlock = []; // 這一局剛解鎖、還沒播動畫的武器
  let coverPick = C.weapon; // 封面上現在顯示哪一台（可能是還沒解鎖的）
  let cardTimer = 0; // 武器介紹幾秒後淡掉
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
    document.documentElement.classList.toggle('playing', m === 'play'); // 直拿時顯示下方的操作提示（R1）
    const back = mode === 'dex'; // 從圖鑑回來：報紙不重新計時
    mode = m;
    // 解鎖動畫蓋在報紙上；圖鑑蓋在打開它的畫面上（底下的報紙不收起來，免得回來時又重飛一次）
    for (const [k, el] of Object.entries(screens)) if (el) el.hidden = !(k === m || (k === 'over' && m === 'unlock') || (m === 'dex' && k === dexFrom));
    const mb = document.getElementById('muteBtn');
    if (mb) mb.hidden = m === 'tutorial' || m === 'over' || m === 'unlock' || m === 'dex'; // 教學、報紙、圖鑑上不放，免得擋到字
    for (const el of document.querySelectorAll('[data-best]')) el.textContent = fmt(best);
    if (m === 'over' && !back) {
      document.querySelector('[data-score]').textContent = fmt(result(game));
      document.querySelector('[data-new]').hidden = !newRecord;
      overShownAt = performance.now();
    }
  }

  function tryStart() {
    if (mode === 'tutorial') return nextTut(); // 教學：點一下看下一張
    if (mode === 'unlock') return unlockTap();
    if (mode === 'over' && pendingUnlock.length) {
      if (performance.now() - overShownAt > PAPER_LOCK) openUnlock(); // 有新武器：先看解鎖，不會直接再玩
      return;
    }
    if (mode === 'title' && !unlocked(coverPick)) {
      showCard(); // 這一台還沒解鎖：不能開始
      sfx('oops');
      return;
    }
    if (mode === 'title' && !tutSeen()) return openTut(true); // 第一次玩先看教學
    if (mode === 'title' || (mode === 'over' && performance.now() - overShownAt > PAPER_LOCK)) startGame(); // 報紙拍下去之後才能再玩
  }
  const PAPER_LOCK = 1300; // 報紙 0.95 秒拍下去，再等一下才能點
  function startGame() {
    game = G.createGame(seedFromUrl(), { scoring: SCORING, plan: true }); // plan：開局先算好這一局有幾個抽菸的人
    best = readBest();
    resetFx();
    bust.snap = null;
    newRecord = false;
    needRelease = mouseDown;
    setMode('play');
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
      const r = fx.stop > 0 ? { acc: 0, steps: 0 } : G.advanceClock(acc, dt); // 最後一撞：畫面停住一下（hit stop）
      acc = r.acc;
      tickFx(dt);
      for (let i = 0; i < r.steps; i++) {
        // 很快點一下（按下和放開都在兩次更新之間）也要射出一發
        // 有點了還沒射的，先照點下去時的瞄準點射；否則按住時照準心現在的位置連射
        updateTouchAim(); // 手機：照瞄準搖桿的方向和輔助瞄準，算出這一步要射的點
        const queued = clicks[0];
        input.fire = !!queued || (mouseDown && !needRelease) || touchFiring;
        input.aimX = queued ? queued.x : mouse.x;
        input.aimY = queued ? queued.y : mouse.y;
        const before = game.cooldown;
        G.step(game, input);
        if (game.cooldown > before) sfx('shoot');
        if (queued && game.cooldown > before) clicks.shift();
        trackPeople();
        if (game.mode === 'falling') fx.fallAge += G.DT || 1 / 60;
      }
      handleEvents();
    } else {
      acc = 0;
      if (mode === 'title') demoScroll += 20 * Math.min(dt, 0.1);
      if (mode === 'over' && pendingUnlock.length && now - overShownAt > PAPER_LOCK) openUnlock(); // 報紙拍下去之後，自動跳出解鎖
    }
    draw();
    if (mode === 'unlock') drawUnlock(now);
    requestAnimationFrame(frame);
  }

  function handleEvents() {
    for (const ev of game.events) {
      if (ev === 'hit') {
        hitPitch = G.comboMul(game); // A2：連擊越高，叮咚越高音
      }
      if (SOUNDS[ev]) sfx(ev);
      if (ev === 'hurt' && game.mode === 'play') shake(0.2, 2, 0.06); // 前兩下：小震、閃一下
      if (ev === 'crash') crashFx();
      if (ev === 'oops') oopsFx();
      if (ev === 'busted') bustStart();
      if (ev === 'crash' || ev === 'clear' || ev === 'busted') {
        pendingUnlock = markUnlocks(ev === 'clear');
        dexNew = saveDex(game) + pendingUnlock.length; // 12-16 圖鑑：這一局新遇到幾種（新武器也算）
        // 先讀目前存的最高分：同時開兩個分頁時，才不會用舊的數字比較，把高分蓋掉（S2）
        best = Math.max(best, readBest());
        if (result(game) > best) {
          // 墜落時就先存，避免重新整理後遺失（V11）。
          best = result(game);
          newRecord = true;
          writeBest(best);
        }
      }
      if (ev === 'over') {
        setMode('over');
        showPaper(game);
      }
    }
    game.events.length = 0;
  }

  // ---------- 繪圖（圖案在 sprites.js） ----------
  const S = window.Sprites;
  let T = S.THEMES.day; // 色調：開始畫面是白天；遊戲中照時間變黃昏、夜晚（N1、N2），每一幀在 draw() 裡更新
  const LOOKS = ['office', 'worker', 'uncle', 'youth'];
  const BIRD_TYPES = G.BIRD_TYPES;
  const PAL = {
    water: '#58c8f8', waterLight: '#e8fcff', waterDark: '#1e5aa8', sauce: '#ec4a1c', sauceLight: '#ffa050', sauceDark: '#7a1408', smoke: '#f4f4f0', smokeEdge: '#7a7c88',
    heart: '#f04858', heartEmpty: '#503040', text: '#ffffff', textShade: '#203048',
  };
  // 12-09 辣椒醬版：噴出去的、濺開的、封面上的，全部換成橘紅色的辣椒醬
  const WATER_COL = { water: PAL.water, waterLight: PAL.waterLight, waterDark: PAL.waterDark };
  const SAUCE_COL = { water: PAL.sauce, waterLight: PAL.sauceLight, waterDark: PAL.sauceDark };
  const BANANA_COL = { water: '#f8d838', waterLight: '#fff8c0', waterDark: '#8a6418' };
  const colFor = (n) => (n === 'chili' ? SAUCE_COL : n === 'banana' ? BANANA_COL : WATER_COL);
  let CHILI = C.weapon === 'chili'; // 換武器時 setLook() 會改
  let BANANA = C.weapon === 'banana';
  Object.assign(PAL, colFor(C.weapon));
  const VERB = () => (CHILI ? '噴辣椒醬' : BANANA ? '丟香蕉皮' : '噴水');
  // 小點陣圖：rows 每個字一格，'.' 是空的；shade：整張畫成同一個顏色（黑影）
  function pix(c, rows, colors, x, y, shade) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.') return;
      c.fillStyle = shade || colors[ch];
      c.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1);
    }));
  }
  // 12-10 香蕉皮：三片皮垂下來，上面一小截褐色的蒂頭
  const PEEL = ['...m...', '..kyk..', '.kyYyk.', 'kyYkYyk', 'yk.k.ky', 'k..k..k'];
  const PEEL_COL = { y: '#f8d838', Y: '#d8a820', k: '#6a4a18', m: '#4a3010' };
  const PEEL_FLAT = ['.kyyk..', 'kyYyYyk']; // 掉在地上攤開

  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };

  // 3×5 點陣數字（HUD 用）
  const FONT = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111',
    4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010',
    8: '111101111101111', 9: '111101111001111', '+': '000010111010000', '-': '000000111000000', x: '000101010101000', '%': '101001010100101',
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

  // 12-14 試玩改：踩到香蕉皮，整個人翻過來一圈一圈往右滾出畫面（點陣圖每次轉 90 度，保持像素清楚），
  // 一彈一彈；香蕉皮留在踩到的地方跟著街道走；後面揚起小灰塵
  function drawSlip(p) {
    const t = p.hitT || 0;
    const h = p.h || C.smokerH;
    const feetY = p.y + h;
    const r = h / 2; // 滾動半徑：人蜷起來差不多半個身高
    const turns = (C.slipSpeed * t) / (Math.PI * r * 1.6); // 滾一段距離轉一圈（稍微慢一點，看得清楚）
    const quarter = Math.floor(turns * 4) % 4;
    const cx = p.x + 4;
    const cy = quarter % 2 ? feetY - 5 : feetY - r; // 側躺時身體貼地，站直、倒立時高起來，看起來一彈一彈
    for (let i = 1; i <= 3; i++) {
      const ph = (t * 4 + i / 3) % 1;
      rect(Math.round(cx - r - 2 - i * 4 - ph * 3), feetY - 2 - Math.round(ph * 3), 2, 1, 'rgba(255,255,255,' + (0.7 - ph * 0.5).toFixed(2) + ')'); // 灰塵
    }
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.translate(Math.round(cx), Math.round(cy));
    ctx.rotate((quarter * Math.PI) / 2); // 往右滾：順時針
    if (p.look === 4) S.drawSprite(ctx, S.biker(true), -6, -h / 2, { flip: true });
    else S.drawSprite(ctx, S.person(LOOKS[p.look], 'walkA', true), -5, -C.smokerH / 2, { flip: true });
    ctx.restore();
    ctx.globalAlpha = 1;
    if (p.peelX !== undefined) pix(ctx, PEEL_FLAT, PEEL_COL, Math.round(p.peelX) - 3, feetY - 2); // 踩到的香蕉皮留在原地
    if (t < 0.8) for (const [dx, dy] of [[-4, -4], [3, -7], [8, -3]]) rect(Math.round(cx + dx), Math.round(cy - r + dy), 1, 1, '#ffe060'); // 眼冒金星
  }

  // 辣椒醬版：被噴到的抽菸的人辣到亂跑：忽前忽後（方向跟著換）、一跳一跳、臉紅、頭上冒火
  function chiliRun(p) {
    const t = p.hitT || 0;
    return { dir: 1 + 1.15 * Math.sin(t * 7 + (p.runSeed || 0)) >= 0 ? 1 : -1, hop: Math.round(Math.abs(Math.sin(t * 16)) * 3) };
  }
  function drawHotHead(x, y, t) {
    // 頭上一團小火（兩張輪流），旁邊噴出汗
    const f = Math.floor(t * 10) % 2;
    const rows = f ? ['..y..', '.yoy.', 'yorOy', '.rrr.'] : ['.y...', '..oy.', '.yroy', '.rrr.'];
    const col = { y: '#ffe060', o: '#ff9a30', O: '#ffd040', r: '#e83018' };
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') rect(x + i, y + j, 1, 1, col[ch]); }));
    const k = (t * 3) % 1;
    rect(x - 2 - Math.round(k * 3), y + 4 - Math.round(k * 2), 1, 1, '#bfe8ff');
    rect(x + 6 + Math.round(k * 3), y + 4 - Math.round(k * 2), 1, 1, '#bfe8ff');
  }

  function drawSmoker(p) {
    const fleeing = p.state === 'fleeing';
    if (fleeing && p.slip) return drawSlip(p);
    if (p.look === 4) return drawBiker(p, fleeing);
    const run = CHILI && fleeing ? chiliRun(p) : null;
    const pose = (p.move === 'stand' || p.waiting) && !fleeing ? 'stand' : Math.floor(p.age * (fleeing ? (run ? 12 : 8) : 4)) % 2 ? 'walkA' : 'walkB';
    const flip = run ? run.dir > 0 : fleeing || p.walk > 0 || p.face > 0; // 預設面向左；往右走、面向右站、跑走時轉身
    const h = p.h || C.smokerH;
    const hop = run ? run.hop : 0;
    if (!fleeing) shadow(p.x, p.y + h);
    ctx.globalAlpha = run ? 0.7 : fleeing ? 0.4 : 1; // T2、T3：打過的人半透明（辣椒醬版淡一點就好，看得到辣的樣子）
    S.drawSprite(ctx, S.person(LOOKS[p.look], pose, fleeing), p.x - 1, p.y + h - C.smokerH - hop, { flip, outline: !fleeing }); // 跑走時手上沒有菸
    if (run) {
      ctx.globalAlpha = 0.55;
      rect(p.x + 1, p.y + h - C.smokerH - hop + 3, 6, 3, '#ff3020'); // 辣到臉紅
    }
    ctx.globalAlpha = 1;
    if (run) return drawHotHead(p.x + 1, p.y + h - C.smokerH - hop - 6, p.hitT || 0);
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
  // 8+9 飆車族：機車往右衝（從後面上來），車底霓虹燈一閃一閃；嘴上叼著菸
  function drawBiker(p, fleeing) {
    const flip = fleeing || p.walk > 0;
    if (!fleeing) {
      shadow(p.x + 3, p.y + p.h);
      ctx.globalAlpha = 0.35 + 0.2 * (Math.floor(p.age * 8) % 2);
      rect(p.x + 1, p.y + p.h - 1, 14, 2, Math.floor(p.age * 4) % 2 ? '#40f0ff' : '#ff40e0'); // 霓虹燈照在地上
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = fleeing ? 0.4 : 1;
    S.drawSprite(ctx, S.biker(fleeing), p.x, p.y + (Math.floor(p.age * 14) % 2 ? 0 : 1), { flip, outline: !fleeing });
    ctx.globalAlpha = 1;
    if (fleeing && CHILI) return drawHotHead(p.x + 5, p.y - 6, p.hitT || 0);
    if (fleeing) return S.drawSprite(ctx, S.ANGRY, p.x + 6, p.y - 7);
    for (let i = 1; i <= 3; i++) rect(flip ? p.x - i * 4 : p.x + 16 + i * 4, p.y + 9 + (i % 2), 2, 1, 'rgba(255,255,255,0.6)'); // 速度線
    // 菸頭在嘴邊，煙往後飄
    const ex = flip ? p.x + 15 : p.x;
    const ey = p.y + 3;
    if (T.glow > 0) {
      ctx.globalAlpha = 0.5 * T.glow;
      rect(ex - 1, ey - 1, 3, 3, '#ffa040');
      ctx.globalAlpha = 1;
    }
    rect(ex, ey, 1, 1, Math.floor(p.age * 3) % 2 ? '#ff3818' : '#ffb030');
    for (let i = 0; i < 3; i++) {
      const ph = (p.age * 1.4 + i / 3) % 1;
      const sx = ex + (flip ? -1 : 1) * Math.round(ph * 14) - 1;
      const sy = ey - 2 - Math.round(ph * 6);
      ctx.globalAlpha = ph < 0.7 ? 1 : (1 - ph) * 3;
      rect(sx - 1, sy - 1, 4, 4, PAL.smokeEdge);
      rect(sx, sy, 2, 2, PAL.smoke);
      ctx.globalAlpha = 1;
    }
  }

  // 辣椒醬版：被噴錯的路人，頭上臉上一大片辣椒醬，露出一雙大眼睛一直眨（hx：頭的左邊，hy：頭頂）
  const SAUCE_SPLAT = ['..DDDD..', '.DSLSSD.', 'DSSSSSLD', 'DSSSSSSD', 'DSSSSSSD', '.DSSmSD.', '..DS.D..'];
  function drawSauced(hx, hy, t) {
    const col = { D: PAL.sauceDark, S: PAL.sauce, L: PAL.sauceLight, m: '#401008' };
    SAUCE_SPLAT.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') rect(hx + i, hy - 1 + j, 1, 1, col[ch]); }));
    // 眨眼：每 1.4 秒連眨兩下
    const ph = t % 1.4;
    const shut = (ph > 0.6 && ph < 0.7) || (ph > 0.8 && ph < 0.9);
    for (const ex of [hx + 1, hx + 5]) {
      if (shut) {
        rect(ex, hy + 3, 2, 1, '#202030');
      } else {
        rect(ex, hy + 1, 2, 3, '#ffffff');
        rect(ex + (ex === hx + 1 ? 1 : 0), hy + 2, 1, 2, '#202030');
      }
    }
    // 一滴辣椒醬慢慢從下巴滴下去
    const k = (t * 0.9) % 1;
    rect(hx + 3, hy + 6 + Math.round(k * 8), 1, 2, PAL.sauce);
  }

  function drawWalker(p, g) {
    const wet = p.state === 'wet';
    const fade = 1; // 12-10 試玩：噴錯的路人不變淡（水槍也一樣），看得清楚他被噴成什麼樣
    if (p.kind === 'delivery') {
      // 外送機車：往右騎（從後面追上來）
      shadow(p.x + 3, p.y + p.h);
      ctx.globalAlpha = fade;
      S.drawSprite(ctx, S.delivery(p.look), p.x, p.y + (!wet && Math.floor(p.age * 12) % 2 ? 0 : 1), { flip: p.walk > 0, outline: true });
      ctx.globalAlpha = 1;
      if (wet && p.peel) drawPeelHead(p.walk > 0 ? p.x + 6 : p.x, p.y + 1, p.wetT);
      else if (wet && CHILI) drawSauced(p.walk > 0 ? p.x + 7 : p.x + 1, p.y + 1, p.wetT);
      if (!wet) for (let i = 1; i <= 3; i++) rect(p.x - i * 4, p.y + 9 + (i % 2), 2, 1, 'rgba(255,255,255,0.6)'); // 速度線
      return;
    }
    const h = p.h || C.smokerH;
    const moving = p.walk && !wet && !p.waiting && !(p.sniff > 0);
    const legs = moving ? (Math.floor(p.age * (p.rush || p.kind === 'jogger' ? 10 : 4)) % 2 ? 'walkA' : 'walkB') : 'stand';
    const flip = p.walk ? p.walk > 0 : p.face > 0;
    let pose = legs;
    if (p.kind === 'student' && p.rush && !wet) pose = 'rush';
    if (p.kind === 'queue' && !wet && g.smokers.some((q) => q.state === 'smoking' && Math.abs(q.x - p.x) < 14)) pose = Math.floor(p.age * 6) % 2 ? 'fan' : 'stand';
    if (p.kind === 'chess') pose = !wet && Math.floor(p.age / 1.6) % 3 === 0 ? 'reach' : 'stand';
    shadow(p.x, p.y + h);
    ctx.globalAlpha = fade;
    S.drawSprite(ctx, S.passerby(p.kind, pose, p.look, legs), p.x - 1, p.y, { flip, outline: true });
    if (p.kind === 'dog') {
      // 狗走在前面，牽繩從手拉到狗的脖子
      const dir = flip ? 1 : -1;
      const dx = flip ? p.x + 12 : p.x - 12;
      const feet = p.y + h;
      const frame = p.sniff > 0 || wet ? 'sniff' : moving ? (Math.floor(p.age * 6) % 2 ? 'walkA' : 'walkB') : 'walkA';
      S.drawSprite(ctx, S.DOG[frame], dx, feet - 6, { flip, outline: true });
      const hx = flip ? p.x + 8 : p.x - 1;
      const nx = flip ? dx + 1 : dx + 7;
      for (let i = 0; i <= 4; i++) rect(hx + ((nx - hx) * i) / 4, p.y + 9 + ((feet - 4 - p.y - 9) * i) / 4, 1, 1, '#c03030');
      if (p.sniff > 0 && !wet) rect(dx + (dir < 0 ? -2 : 9), feet - 2, 1, 1, '#ffffff'); // 聞地上
    }
    ctx.globalAlpha = 1;
    if (p.shout > 0 && !wet) S.drawCoo(ctx, p.x - 14, p.y - 22, Math.min(1, p.shout * 3), '企鵝'); // 對夜鷺喊
    if (p.cheer > 0 && !wet) drawCheer(p);
    if (p.kind === 'student' && p.rush && !wet && moving) {
      // 加快腳步：腳後跟揚起小灰塵
      const bx = flip ? p.x - 3 : p.x + 9;
      rect(bx, p.y + h - 2, 2, 1, 'rgba(255,255,255,0.7)');
    }
    if (wet && p.peel) drawPeelHead(p.x, p.y + 1, p.wetT);
    else if (wet && CHILI) drawSauced(p.x, p.y + 1, p.wetT);
    else if (wet) {
      // 臉上有水，身上滴水，腳下的水漥慢慢變大
      drawWetFace(p.x, p.y, p.wetT);
      for (let i = 0; i < 3; i++) {
        const ph = (p.wetT * 1.6 + i / 3) % 1;
        rect(p.x + 1 + i * 3, p.y + 2 + ph * (h - 3), 1, 2, PAL.water);
      }
      const pw = Math.min(14, 4 + Math.floor(p.wetT * 6));
      rect(p.x + 4 - pw / 2, p.y + h - 1, pw, 1, PAL.water);
    }
  }

  // 12-15 試玩：被水淋濕的路人，臉上也有水：頭髮反光、兩頰水珠往下流，下巴滴下來
  function drawWetFace(x, y, t) {
    const k = t || 0;
    rect(x + 2, y + 1, 3, 1, '#d8f4ff'); // 頭髮濕了反光
    for (const [dx, off] of [[1, 0], [5, 0.5]]) {
      const ph = (k * 1.4 + off) % 1;
      rect(x + dx, y + 3 + Math.round(ph * 3), 1, 2, PAL.water); // 臉頰上的水珠往下流
    }
    const ph = (k * 1.4 + 0.25) % 1;
    rect(x + 3, y + 6 + Math.round(ph * 3), 1, 1, PAL.water); // 下巴滴下來
  }

  // 12-10 香蕉皮掉在路人頭上：皮蓋在頭頂，頭上冒一個問號（一跳一跳）
  const QMARK = ['.www.', 'w...w', '...w.', '..w..', '.....', '..w..'];
  function drawPeelHead(hx, hy, t) {
    pix(ctx, PEEL, PEEL_COL, hx, hy - 4);
    const bob = Math.floor((t || 0) * 4) % 2;
    const qx = hx + 2;
    const qy = hy - 13 - bob;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) pix(ctx, QMARK, {}, qx + dx, qy + dy, '#203048');
    pix(ctx, QMARK, {}, qx, qy, '#ffffff');
  }

  // 留友看（12-08）：同一組的路人看到抽菸的人被噴，喊「留友看」，頭上飄出一個讚或愛心
  const LIKE_ICON = ['...w...', '..ww...', '..ww...', 'wwwwww.', 'wwwwww.', 'wwwwww.', 'wwwww..'];
  const HEART_ICON = ['.ww.ww.', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..', '...w...'];
  function drawCheer(p) {
    const left = p.cheer / C.cheer.time; // 1 剛喊、0 結束
    const a = Math.min(1, p.cheer * 3);
    S.drawCoo(ctx, p.x - 18, p.y - 22, a, '留友看');
    const like = p.cheerIcon === 'like';
    const icon = like ? LIKE_ICON : HEART_ICON;
    const ix = Math.round(p.x + 28);
    const iy = Math.round(p.y - 22 - (1 - left) * 10); // 慢慢往上飄
    ctx.globalAlpha = a;
    rect(ix - 2, iy - 2, 11, icon.length + 4, like ? '#2a64d8' : '#ffffff'); // 圓圓的底（讚是藍底白手，愛心是白底紅心）
    rect(ix - 1, iy - 3, 9, 1, like ? '#2a64d8' : '#ffffff');
    rect(ix - 1, iy + icon.length + 2, 9, 1, like ? '#2a64d8' : '#ffffff');
    icon.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'w') rect(ix + i, iy + j, 1, 1, like ? '#ffffff' : '#e8304c'); }));
    ctx.globalAlpha = 1;
  }

  // 火鍋冒的蒸氣（12-08）：細細彎彎、淡藍白色的幾條線，從鍋子正上方冒出來，沒有菸頭的火光；
  // 鍋子下面有卡式爐的藍色火。和抽菸的一團一團灰煙分得出來
  function drawSteam(o, time) {
    const cx = o.x + 5;
    const top = G.LANES[1] - 14;
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.9 + i / 3) % 1;
      const x0 = cx + (i - 1) * 2;
      ctx.globalAlpha = 0.75 * (1 - ph);
      for (let k = 0; k < 4; k++) {
        const y = top - Math.round(ph * 8) - k;
        rect(x0 + Math.round(Math.sin((y + i * 3) * 0.8)), y, 1, 1, '#e8f4ff');
      }
    }
    ctx.globalAlpha = 1;
    const flick = Math.floor(time * 10) % 2;
    rect(o.x + 3, G.LANES[1] - 10, 5, 1, '#3060ff');
    rect(o.x + 4 + flick, G.LANES[1] - 10, 2, 1, '#80c8ff');
  }

  function drawProp(o) {
    if (o.type === 'chess') S.drawSprite(ctx, S.CHESS_TABLE, o.x, G.LANES[1] - 10);
    if (o.type === 'hotpot') {
      S.drawSprite(ctx, S.HOTPOT_TABLE, o.x, G.LANES[1] - 14);
      drawSteam(o, performance.now() / 1000);
    }
    if (o.type === 'bus') S.drawSprite(ctx, S.BUS_STOP, o.x, G.LANES[1] - 24);
    if (o.type === 'stall') S.drawStall(ctx, o.x, G.LANES[1] - 24);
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
    if (o.type === 'nheron') {
      // 站著：像企鵝，前排的路邊；飛起來：翅膀上下拍（飛起來才會撞，所以這時才有外框）
      if (o.state === 'fly') return S.drawSprite(ctx, S.NHERON.fly[Math.floor(o.age * 8) % 2], o.x, o.y, { outline: true, light: 1 });
      const hop = o.state === 'shout' && Math.floor(o.t * 10) % 2 ? -1 : 0; // 被喊的時候嚇一跳
      return S.drawSprite(ctx, S.NHERON.stand, o.x, o.y + hop, { outline: true, light: 1 });
    }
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
  const streamLen = () => (CHILI ? C.sauceSpeed : C.waterSpeed) * C.fireInterval + 1;
  let STREAM = streamLen();
  // 12-10 試玩：辣椒醬改細一點，像醬料廣告裡擠出來的那一道：靠近瓶口的地方細，往前越來越寬（每一坨也是前面寬、後面細），
  // 表面一條亮光；離無人機越遠越細，最遠的地方斷成一坨一坨、微微扭。扭的方向每坨不太一樣（seed 第一次畫時隨機給，只影響畫面）
  function drawSauceStream(waters) {
    const segs = [];
    for (const w of waters) {
      if (w.seed === undefined) w.seed = Math.random();
      const sp = Math.hypot(w.vx, w.vy) || 1;
      const ux = w.vx / sp;
      const uy = w.vy / sp;
      const dist = Math.hypot(w.x - w.ox, w.y - w.oy);
      const len = Math.min(sp * C.fireInterval + 1, dist); // 醬越掉越快，間距跟著變大，尾巴照現在的速度算才接得起來
      const pts = [];
      for (let i = 0; i <= len; i++) {
        const k = len ? i / len : 0; // 0 是頭、1 是尾
        const from = dist - i; // 這一點離無人機多遠
        if (from > 120 && k > 0.55) continue; // 遠的地方斷開，一坨一坨
        const wob = from > 90 ? Math.round(Math.sin(i * 0.3 + w.seed * 20) * 0.6) : 0; // 近的地方平滑，遠的才微微扭
        const base = from < 40 ? 1 : from < 90 ? 2 : 3; // 瓶口細，越遠越寬
        const n = Math.max(1, Math.min(base, 1 + Math.floor((1 - k) * 3))); // 每一坨前面寬，往瓶口那邊變細
        pts.push([w.x - ux * i - uy * wob, w.y - uy * i + ux * wob, n]);
      }
      segs.push({ pts, ux, uy });
    }
    // 三層：深紅外框、橘紅醬、上緣一條亮光（只有 2 格以上的地方）
    for (const s of segs) for (const [x, y, n] of s.pts) rect(Math.round(x - n / 2) - 1, Math.round(y - n / 2) - 1, n + 2, n + 2, PAL.sauceDark);
    for (const s of segs) for (const [x, y, n] of s.pts) rect(Math.round(x - n / 2), Math.round(y - n / 2), n, n, PAL.sauce);
    for (const s of segs) {
      s.pts.forEach(([x, y, n], i) => {
        if (n >= 2 && i % 5 < 3) rect(Math.round(x - n / 2), Math.round(y - n / 2), 1, 1, PAL.sauceLight);
      });
    }
  }
  // 12-10 試玩：水槍原本粗細一樣、中間一條白線，像雷射光 → 改得像水柱：粗細一鼓一鼓、亮光一段一段，
  // 飛遠了斷成一串水珠，偶爾甩出小水滴
  function drawPeels(waters) {
    for (const w of waters) {
      const flip = Math.floor(w.y / 7) % 2; // 一邊掉一邊翻面
      if (flip) pix(ctx, PEEL, PEEL_COL, w.x - 3, w.y - 3);
      else pix(ctx, [...PEEL].reverse(), PEEL_COL, w.x - 3, w.y - 2);
    }
  }
  function drawWaterStream(waters) {
    if (BANANA) return drawPeels(waters);
    if (CHILI) return drawSauceStream(waters);
    const segs = [];
    for (const w of waters) {
      if (w.seed === undefined) w.seed = Math.random();
      const sp = Math.hypot(w.vx, w.vy) || 1;
      const ux = w.vx / sp;
      const uy = w.vy / sp;
      const dist = Math.hypot(w.x - w.ox, w.y - w.oy);
      const len = Math.min(STREAM, dist); // 剛射出的不會畫到無人機後面
      const pts = [];
      for (let i = 0; i <= len; i++) {
        const from = dist - i;
        const ph = from * 0.3 + w.seed * 6;
        const bulge = Math.sin(ph) + 0.7 * Math.sin(ph * 2.3 + w.seed * 5); // 兩個波疊起來，鼓起來的地方不規則
        if (from > 80 && (i + Math.floor(w.seed * 7)) % 7 > (from > 120 ? 1 : 3)) continue; // 遠了斷開，越遠越像一顆顆水珠
        const jit = from > 100 ? Math.round(Math.sin(i * 1.7 + w.seed * 13)) : 0; // 水珠稍微散開
        const n = from > 120 ? 2 : i === 0 ? 3 : 2 + (bulge > 0.6 ? 1 : 0); // 前端一顆圓圓的，後面一鼓一鼓
        pts.push([w.x - ux * i - uy * jit, w.y - uy * i + ux * jit, n, bulge > -0.2]);
      }
      const drops = [];
      if (dist > 90 && w.seed % 0.5 > 0.2) {
        // 只在飛遠、開始散開的地方偶爾甩出一顆小水滴（每段都甩會像鐵絲網的刺）
        const side = w.seed > 0.5 ? 1 : -1;
        drops.push([w.x - ux * 5 - uy * 3 * side, w.y - uy * 5 + ux * 3 * side]);
      }
      segs.push({ pts, drops });
    }
    for (const s of segs) {
      for (const [x, y, n] of s.pts) rect(Math.round(x - n / 2) - 1, Math.round(y - n / 2) - 1, n + 2, n + 2, PAL.waterDark);
      for (const [x, y] of s.drops) rect(Math.round(x) - 1, Math.round(y) - 1, 3, 3, PAL.waterDark);
    }
    for (const s of segs) {
      for (const [x, y, n] of s.pts) rect(Math.round(x - n / 2), Math.round(y - n / 2), n, n, PAL.water);
      for (const [x, y] of s.drops) rect(Math.round(x), Math.round(y), 1, 1, PAL.water);
    }
    for (const s of segs) for (const [x, y, n, shine] of s.pts) if (shine && n >= 2) rect(Math.round(x - n / 2), Math.round(y - n / 2), 1, 1, PAL.waterLight);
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

  // 無人機上載的東西（畫在機身上面）：辣椒醬一小罐（灰色膠帶綁住），香蕉皮版堆兩根香蕉
  const LOADS = {
    chili: { dx: 3, dy: -3, rows: ['.kkkkkkk.', 'kRRtRRtYk', 'kRrtrrtYk', '.kktkktk.'] },
    banana: { dx: 2, dy: -4, rows: ['m......m..', 'yk....kym.', 'Yyykkyyyk.', '.kYyyyYk..', '..kkkkk...'] },
  };
  const LOAD_COL = { k: '#202030', R: '#e83020', r: '#a01810', Y: '#f8e040', t: '#d8d8d0', y: '#f8d838', m: '#4a3010' };
  function drawLoad(c, name, x, y, shade) {
    const L = LOADS[name];
    if (L) pix(c, L.rows, { ...LOAD_COL, Y: name === 'banana' ? '#d8a820' : LOAD_COL.Y }, x + L.dx, y + L.dy, shade);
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
    if (g.mode === 'falling') return drawFallingDrone(g);
    S.drawSprite(ctx, S.DRONE[Math.floor(g.time * 20) % 2], d.x, d.y, { outline: true });
    drawLoad(ctx, C.weapon, d.x, d.y);
    if (g.mode !== 'play') {
      const k = Math.floor(g.time * 6) % 3;
      rect(d.x + 4 - k, d.y - 3 - k, 3, 3, '#606068'); // H2：冒煙
    }
  }

  function drawCrosshair() {
    const at = touchFiring && lockOn ? lockOn : mouse;
    const x = Math.round(at.x);
    const y = Math.round(at.y);
    for (const [c, o] of [[PAL.textShade, 1], [PAL.text, 0]]) {
      rect(x - 4 + o, y + o, 3, 1, c);
      rect(x + 2 + o, y + o, 3, 1, c);
      rect(x + o, y - 4 + o, 1, 3, c);
      rect(x + o, y + 2 + o, 1, 3, c);
    }
  }

  // 封面的無人機：在畫面右邊中間上下飄，水滴一顆一顆往左下噴到人行道，落地濺起水花
  // 12-10：封面上用 ＜ ＞ 換無人機（換武器）。還沒解鎖的：無人機是黑影，不噴東西
  function drawCoverDrone(t) {
    const x = 178;
    const y = Math.round(78 + Math.sin(t * 2.2) * 3);
    const frame = S.DRONE[Math.floor(t * 20) % 2];
    if (!unlocked(coverPick)) {
      const c = newCanvas(C.droneW + 4, C.droneH + 8);
      if (!c) return;
      const cc = c.getContext('2d');
      S.drawSprite(cc, frame, 2, 6, { outline: true });
      drawLoad(cc, coverPick, 2, 6);
      cc.globalCompositeOperation = 'source-in';
      cc.fillStyle = '#16161e';
      cc.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(c, x - 2, y - 6);
      return;
    }
    const ox = G.dropX({ x });
    const oy = y + C.droneH - 2;
    if (BANANA) {
      // 香蕉皮：一片一片從正下方掉下去，跟著街道往左（街道每秒捲 20），落地攤著繼續往左
      const FALL = 1 / 0.9; // 一片掉多久（秒）
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.9 + i / 3) % 1;
        const py = oy + (G.LANES[1] - 4 - oy) * k * k;
        pix(ctx, Math.floor(py / 7) % 2 ? PEEL : [...PEEL].reverse(), PEEL_COL, ox - 3 - 20 * k * FALL, py);
        pix(ctx, PEEL_FLAT, PEEL_COL, ox - 3 - 20 * FALL - 20 * k * FALL, G.LANES[1] - 2); // 上一片已經落地
      }
      S.drawSprite(ctx, frame, x, y, { outline: true });
      drawLoad(ctx, coverPick, x, y);
      return;
    }
    const gx = ox - 34;
    const gy = G.LANES[1];
    for (let i = 0; i < 6; i++) {
      const k = (t * 1.6 + i / 6) % 1;
      const wx = Math.round(ox + (gx - ox) * k);
      const wy = Math.round(oy + (gy - oy) * (CHILI ? k * k : k)); // 辣椒醬：一開始慢、越掉越快
      rect(wx - 1, wy - 1, 3, 3, PAL.waterDark);
      rect(wx, wy, 1, 1, PAL.waterLight);
    }
    const sp = Math.floor(t * 8) % 2 ? 2 : 3;
    for (const [dx, dy] of [[-sp, -1], [sp, -1], [0, -sp]]) {
      rect(gx + dx - 1, gy + dy - 1, 3, 3, PAL.waterDark);
      rect(gx + dx, gy + dy, 1, 1, PAL.waterLight);
    }
    S.drawSprite(ctx, frame, x, y, { outline: true });
    drawLoad(ctx, coverPick, x, y);
  }
  // 封面左邊的武器介紹：圖示、名字、難易度。換武器後出現，幾秒後淡掉；還沒解鎖的一直在，圖示是黑影、字打馬賽克
  const CARD_SHOW = 3000;
  const DIFF = { water: 1, chili: 2, banana: 3 };
  const STAR = ['..#..', '.###.', '#####', '.###.', '.#.#.'];
  // 12-10 武器介紹卡（封面左邊、標題下面）：圖示、名字、難易度。換武器時出現，幾秒後淡掉；
  // 沒解鎖的一直在：圖示是黑影，名字和難易度蓋馬賽克
  // 馬賽克：一格一個顏色（0～2 黃＝名字、3～5 白灰＝難易度、6 暗）
  const MOSAIC = ['01201210...', '12010201...', '...........', '3453634006.', '5345436006.'];
  function showCard(fresh = true) {
    const el = document.getElementById('wcard');
    if (!el || !el.querySelector) return;
    const open = unlocked(coverPick);
    const icon = WEAPONS[coverPick].icon;
    const ic = el.querySelector('[data-wicon]');
    ic.width = icon[0].length;
    ic.height = icon.length;
    ic.style.width = `calc(var(--s) * ${icon[0].length * 2}px)`;
    ic.style.height = `calc(var(--s) * ${icon.length * 2}px)`;
    const g = ic.getContext('2d');
    g.clearRect(0, 0, ic.width, ic.height);
    drawIcon(g, coverPick, 0, 0, 1, open ? 1 : 0);
    el.querySelector('[data-wname]').textContent = open ? WEAPONS[coverPick].name : '？？？';
    const st = el.querySelector('[data-stars]');
    const sg = st.getContext('2d');
    sg.clearRect(0, 0, st.width, st.height);
    for (let i = 0; i < 3; i++) pix(sg, STAR, {}, i * 7, 0, i < DIFF[coverPick] ? '#f8c040' : '#4a5470');
    const mo = el.querySelector('[data-wmosaic]');
    const mg = mo.getContext('2d');
    const TONES = ['#f8c040', '#c89830', '#e0b048', '#f8f0d8', '#a8a49a', '#d8d0bc', '#4a5470'];
    MOSAIC.forEach((row, j) => [...row].forEach((ch, i) => { mg.fillStyle = ch === '.' ? 'rgba(0,0,0,0)' : TONES[+ch]; mg.clearRect(i, j, 1, 1); mg.fillRect(i, j, 1, 1); }));
    el.classList.toggle('locked', !open);
    el.hidden = false;
    clearTimeout(cardTimer);
    el.classList.toggle('fade', open && !fresh);
    if (open && fresh) cardTimer = setTimeout(() => el.classList.add('fade'), CARD_SHOW);
  }
  const NIGHT_RIM = '#cfc6b0';
  function draw() {
    ctx.imageSmoothingEnabled = false;
    S.setOutline(null);
    if (mode === 'title' || (mode === 'dex' && dexFrom === 'title')) {
      // 封面（12-09）：黃昏的街景慢慢捲，無人機在右邊上下飄、往下噴水
      T = S.THEMES.dusk;
      S.setAmbient(1);
      S.drawStreet(ctx, demoScroll, T);
      drawCoverDrone(performance.now() / 1000);
      stage.classList.remove('aiming');
      canvas.style.transform = '';
      return;
    }
    // 被抓：播動畫；結束後報紙後面停在動畫最後一格，不切回遊戲畫面（12-08 第三次試玩）
    if ((game.mode === 'busted' || (game.mode === 'over' && game.ending && game.ending.kind === 'busted')) && bust.snap) {
      drawBusted(game);
      stage.classList.remove('aiming');
      return;
    }
    renderGame(game);
    drawFx();
    const aiming = mode === 'play' && (mouseInside || touchFiring);
    stage.classList.toggle('aiming', aiming);
    if (aiming) drawCrosshair();
  }

  // 畫一個遊戲狀態。opts.photo：報紙照片、教學圖用，不畫無人機和血、分數；opts.theme：指定色調
  function renderGame(g, opts = {}) {
    ctx.imageSmoothingEnabled = false;
    const mix = G.phaseMix(g.time);
    // 12-11 通關：遊戲結束後天色從夜晚慢慢變成清晨
    const dawnK = g.ending && g.ending.kind === 'clear' ? Math.min(1, g.overTimer / C.dawn.light) : 0;
    T = opts.theme || (dawnK > 0 ? S.mixTheme('night', 'dawn', dawnK) : S.mixTheme(mix.from, mix.to, mix.t));
    S.setAmbient(T.people);
    S.setOutline(T.glow >= 0.6 ? NIGHT_RIM : null); // 12-08 色彩辨識：夜晚外框改淡色
    S.drawStreet(ctx, g.scrollX, T);
    for (const o of g.obstacles) if (o.type === 'sign') S.drawSignBuilding(ctx, o.x, T);
    if (!opts.photo) drawSpeedLines(g);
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
      if (BANANA) {
        pix(ctx, PEEL_FLAT, PEEL_COL, s.x - 3, s.y - 2); // 香蕉皮落地：攤在地上
        continue;
      }
      const k = s.t > 0.15 ? 2 : 4;
      for (const [dx, dy] of [[-k, -1], [k, -1], [0, -k], [-k + 1, -k + 1], [k - 1, -k + 1]]) {
        rect(s.x + dx - 1, s.y + dy - 1, 3, 3, PAL.waterDark);
        rect(s.x + dx, s.y + dy, 1, 1, PAL.waterLight);
      }
    }
    if (!opts.photo || opts.drone) drawDrone(g);
    for (const p of g.popups) text(p.text, p.x - 2, p.y, p.bad ? '#ff4040' : '#f8e040'); // 扣分是紅色
    if (opts.photo) return;
    drawSmog(g);
    for (let i = 0; i < C.hp; i++) heart(4 + i * 9, 4, i < g.hp); // H1
    drawOops(g);
    drawWeapon();

  }


  // ---------- 打擊感（12-08 試玩：最後一下要最有感覺；噴錯要看得出來） ----------
  const fx = {};
  function resetFx() {
    Object.assign(fx, { stop: 0, shake: 0, amp: 0, flash: 0, oops: 0, fallAge: 0, bits: [] });
  }
  resetFx();
  function shake(t, amp, flash = 0) {
    fx.shake = Math.max(fx.shake, t);
    fx.amp = Math.max(fx.shake > t ? fx.amp : 0, amp);
    fx.flash = Math.max(fx.flash, flash);
  }
  function crashFx() {
    fx.stop = 0.16; // 停住一下，讓人看清楚被撞
    shake(0.7, 5, 0.2);
    const d = game.drone;
    const cx = d.x + C.droneW / 2;
    const cy = d.y + C.droneH / 2;
    // 碎片：螺旋槳、零件往四面飛
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const sp = 50 + (i % 3) * 30;
      fx.bits.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, t: 0.9, c: i % 3 === 0 ? '#c8c8d0' : i % 3 === 1 ? '#f8c040' : '#303040' });
    }
  }
  function oopsFx() {
    fx.oops = 0.9;
  }
  function tickFx(dt) {
    dt = Math.min(dt, 0.1);
    if (fx.stop > 0) fx.stop -= dt;
    fx.shake = Math.max(0, fx.shake - dt);
    fx.flash = Math.max(0, fx.flash - dt);
    fx.oops = Math.max(0, fx.oops - dt);
    for (const b of fx.bits) {
      b.vy += 260 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.t -= dt;
    }
    fx.bits = fx.bits.filter((b) => b.t > 0);
  }
  function drawFx() {
    if (mode !== 'play') {
      canvas.style.transform = '';
      return;
    }
    for (const b of fx.bits) rect(b.x - 1, b.y - 1, 3, 2, b.c);
    if (fx.stop > 0) {
      // 撞擊瞬間：一圈爆開的星芒
      const d = game.drone;
      const cx = d.x + C.droneW / 2;
      const cy = d.y + C.droneH / 2;
      const k = Math.round((0.16 - fx.stop) * 60) + 4;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        rect(cx + Math.cos(a) * k - 1, cy + Math.sin(a) * k - 1, 3, 3, i % 2 ? '#ffffff' : '#f8c040');
      }
    }
    if (fx.flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.7, fx.flash * 4)})`;
      ctx.fillRect(0, 0, W, H);
    }
    const s = fx.shake > 0 ? fx.amp * Math.min(1, fx.shake * 3) : 0;
    const sx = s ? Math.round((Math.random() * 2 - 1) * s) : 0;
    const sy = s ? Math.round((Math.random() * 2 - 1) * s) : 0;
    canvas.style.transform = s ? `translate(${sx * scale}px, ${sy * scale}px)` : '';
  }
  // 汙染條：整個畫面蒙上一層灰黃的霧，上方中間一條汙染程度
  // 左邊太陽（空氣好）、右邊冒煙的菸蒂（空氣壞）（12-08：原本只有一朵煙；12-09：笑臉、口罩臉也看不出來）
  // 太陽：11×11，圓圓的橘黃色臉加 8 道光芒
  function drawSun(x, y) {
    for (let j = 0; j < 11; j++) {
      for (let i = 0; i < 11; i++) {
        const dx = i - 5;
        const dy = j - 5;
        const d = Math.hypot(dx, dy);
        const ray = (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) && d >= 4.6 && d <= 5.7; // 12-09：太陽臉加大、光芒短一點，和加粗的菸蒂看起來一樣大
        if (d <= 3.2) rect(x + i, y + j, 1, 1, d <= 1.8 && dx <= 0 && dy <= 0 ? '#fff4b0' : '#f8c830');
        else if (d <= 4.2) rect(x + i, y + j, 1, 1, '#202030');
        else if (ray) rect(x + i, y + j, 1, 1, '#f8d848');
      }
    }
  }
  // 冒煙的菸蒂（12-09 試玩：街上沒有工廠，改成菸蒂）：橘色濾嘴＋一小段白色菸紙＋紅色菸頭，上面飄一縷彎彎的灰煙。11 格高
  function drawButt(x, y) {
    // 12-09 試玩：和太陽一樣 11 格，但看起來比較小 → 菸身加粗（3 格）、煙從燒著的那端（右邊紅色）彎彎地往上飄；煙 5 格＋菸身 5 格
    const rows = [
      '.......sS..',
      '........sS.',
      '.......sS..',
      '........sS.',
      '.........s.',
      'kkkkkkkkkkk',
      'kfFfFwwwwrk',
      'kFfFfwwwwok',
      'kfFfFwwwwrk',
      'kkkkkkkkkkk',
    ];
    const col = { k: '#202030', s: '#e8e8ee', S: '#b0b0bc', f: '#e0a050', F: '#b87030', w: '#f4f0e4', r: '#f04828', o: '#f8a030' };
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') rect(x + i, y + j, 1, 1, col[ch]); }));
  }
  function drawSmog(g) {
    // 畫面變灰：看跑掉幾個人（一開始乾淨，漏掉越多越灰）
    const k = (g.missedN || 0) / G.smokerTotal(g);
    if (k > 0) {
      ctx.fillStyle = `rgba(120, 104, 72, ${(k * 0.45).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    const bw = 60;
    const bx = Math.round((W - bw) / 2) + (C.weapon === 'water' ? 4 : 16); // 上方中間（右上角有音效按鈕）；辣椒醬、香蕉皮的圖和字比較長，往右讓一點
    const by = 5;
    // 12-09 試玩：笑臉、口罩臉太小看不出來 → 改成太陽（晴天）和冒煙的菸蒂（工廠也不對：街上沒有工廠）
    drawSun(bx - 13, by - 3); // 12-09 試玩：左右的圖要一樣大：太陽、菸蒂都是 11 格高
    drawButt(bx + bw + 3, by - 4); // 12-09 試玩：菸蒂看起來比較低（by－3）、又太高（by－5）→ by－4
    rect(bx - 1, by - 1, bw + 2, 6, '#202030');
    // 12-13 使用者：一開始全是煙（右邊的菸蒂那一側），每噴到一個，左邊乾淨的綠色長 1／這一局的人數
    const smog = g.smog / 100;
    const clean = Math.round(bw * (1 - smog));
    const col = smog > 0.66 ? '#704830' : smog > 0.33 ? '#a07840' : '#c8b070';
    if (clean < bw) rect(bx + clean, by, bw - clean, 4, col);
    if (clean > 0) rect(bx, by, clean, 4, '#5a8a5a');
    rect(bx, by, bw, 1, 'rgba(255, 255, 255, 0.25)');
  }
  // 誤傷路人：血量下面一排 6 個小人，噴錯一個就變紅（E2）；剩 2 個以內一直閃（12-08：不另外跳文字提示）
  const OOPS_ICON = ['01110', '01110', '00100', '11111', '00100', '01010', '01010'];
  function drawOops(g) {
    const n = g.stats ? g.stats.oops : 0;
    const danger = C.bustLimit - n <= 2;
    for (let i = 0; i < C.bustLimit; i++) {
      const on = i < n;
      const blink = on && ((i === n - 1 && fx.oops > 0) || danger) && Math.floor(performance.now() / 160) % 2 === 0;
      const color = !on ? 'rgba(48, 32, 64, 0.55)' : blink ? '#ffffff' : '#ff4040';
      OOPS_ICON.forEach((row, j) => {
        for (let k = 0; k < 5; k++) {
          if (row[k] !== '1') continue;
          if (on) rect(4 + i * 7 + k + 1, 13 + j + 1, 1, 1, PAL.textShade);
          rect(4 + i * 7 + k, 13 + j, 1, 1, color);
        }
      });
    }
  }
  // 現在的武器（12-09 使用者要的）：血量右邊，圖示＋名字。目前只有水槍，之後加武器就加在 WEAPONS
  // k 外框、y 槍身亮面、o 槍身、b 水箱、w 水箱反光
  const WEAPONS = {
    // 12-09 試玩：圖和字都縮到和愛心差不多小（愛心 7×6）：槍 11×7（後面藍色水箱、往右的槍管、往後斜的握把）、字 7 格高（手畫的點陣字）
    water: { name: '水槍', icon: ['.kkk.......', 'kkbkkkkkkk.', 'kyyyyyyyykk', 'koooooookk.', 'kkookkkk...', 'kook.......', 'kkk........'] },
    // 12-09 辣椒醬版：照使用者給的那罐畫，橫躺（瓶底在左、瓶蓋在右）：瘦長玻璃瓶看得到深紅色的醬、長瓶頸、紅瓶蓋，
    // 標籤由瓶底往上：白邊、藍色帶、黃底紅辣椒、白邊；不放任何字
    // 12-10 第三個武器：香蕉皮（三片皮往下垂，上面褐色的蒂頭）
    banana: { name: '香蕉皮', icon: ['....kmk....', '...knnnk...', '..knNnNnk..', '.knNknkNnk.', 'knNk.n.kNnk', 'knk.knk.knk', '.k...k...k.'] },
    chili: { name: '辣椒醬', textX: 56, icon: ['.kkkkkkkkkkk....kk.', 'kSWBYYYYWSLSkkkkRRk', 'kSWBYrrYWSSSSSLSRrk', 'kSWBrrYYWSSSSSSSRRk', 'kSWBYYYYWSSSSSSSRrk', 'kSWBYYYYWSSSkkkkRRk', '.kkkkkkkkkkk....kk.'] },
  };
  const WEAPON_COL = { k: '#202030', y: '#f8c060', o: '#e07828', b: '#58a8f0', w: '#d8f4ff', R: '#e83020', S: '#a01810', L: '#e86048', W: '#f4f4ec', B: '#2a78d8', Y: '#f8e040', r: '#e02818', n: '#f8d838', N: '#d0a020', m: '#5a3a10' };
  // 武器圖示畫到別的畫布上（換武器按鈕、解鎖動畫、教學圖）。reveal：從左邊開始有幾成變成彩色，其餘是黑影
  function drawIcon(c, name, x, y, k = 1, reveal = 1) {
    const icon = WEAPONS[name].icon;
    const w = icon[0].length;
    icon.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.') return;
      c.fillStyle = (i + 0.5) / w <= reveal ? WEAPON_COL[ch] : '#16161e';
      c.fillRect(x + i * k, y + j * k, k, k);
    }));
  }
  function drawWeapon() {
    const w = WEAPONS[C.weapon] || WEAPONS.water;
    w.icon.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') rect(34 + i, 3 + j, 1, 1, WEAPON_COL[ch]); }));
    tinyText(w.name, w.textX || 47, 2, '#ffffff'); // 和愛心同一排（愛心 y 4～9，字 8 格高 y 2～9，底對齊愛心）
  }
  // 小點陣字（8 格高）：字型縮小會糊掉，常用的幾個字手畫
  const TINY = {
    // 12-09 試玩：7 格高時「槍」少了筆畫；9 格又太大 → 8 格高、方正。簡略要取捨過、不能像簡體字：
    // 「倉」一定留下面的「口」（簡體的「仓」沒有口）；戶只留上框，戶的撇往左下接到口旁邊
    水: ['....#...', '....#..#', '###.#.#.', '..#.##..', '..#.#.#.', '.#..#..#', '#...#...', '...##...'],
    槍: ['.#....#..', '###..#.#.', '.#..#####', '.##..###.', '##...#...', '.#..#.###', '.#..#.#.#', '.#....###'], // 木＋倉（人、一、戶、撇、口）
    // 辣椒醬版：辣＝辛＋束；椒＝木＋叔（尗、又）；醬＝將（爿、夕、寸）＋酉
    辣: ['.#....#..', '###.#####', '#.#..###.', '###..#.#.', '.#...###.', '###...#..', '.#...###.', '.#..#.#.#'],
    椒: ['.#...#....', '###..#####', '.#...#...#', '.##.###..#', '##...#.#.#', '.#..###.#.', '.#...#.#.#', '.#..##....'],
    // 12-10 香蕉皮：香＝禾＋日；蕉＝艹＋隹＋灬；皮＝广形＋又
    香: ['.....##..', '#########', '.##.#.##.', '..#####..', '..#...#..', '..#####..', '..#...#..', '..#####..'],
    蕉: ['..#...#..', '#########', '.#...#...', '#.#.#####', '..#..#...', '..#.#####', '.........', '.#.#.#.#.'],
    皮: ['....#....', '.########', '.#..#..##', '.#..#....', '.#######.', '.#.#..#..', '#...##...', '#.##..##.'],
    醬: ['.#.###.#.', '##.#.####', '.#..#..#.', '#.##..##.', '#########', '.#.#.#.#.', '.#.###.#.', '.#######.'],
  };
  function tinyText(str, x, y, color) {
    const px = [];
    let ox = 0;
    for (const ch of str) {
      const g = TINY[ch];
      if (!g) continue;
      g.forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') px.push([ox + i, j]); }));
      ox += g[0].length + 1;
    }
    for (const [i, j] of px) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) rect(x + i + dx, y + j + dy, 1, 1, '#203048');
    for (const [i, j] of px) rect(x + i, y + j, 1, 1, color);
  }
  // 墜落：無人機壞掉、邊轉邊掉，拖著黑煙
  function drawFallingDrone(g) {
    const d = g.drone;
    const onGround = g.overTimer > 0;
    for (let i = 1; i <= 4; i++) {
      const k = (Math.floor(fx.fallAge * 12) + i) % 4;
      rect(d.x + 5 - i * 2 + k, d.y - i * 4 - k, 3 + (i % 2), 3, i % 2 ? '#404048' : '#707078');
    }
    const spr = S.BROKEN_DRONE;
    if (onGround) return S.drawSprite(ctx, spr, d.x, d.y + 2, { outline: true });
    ctx.save();
    ctx.translate(Math.round(d.x + C.droneW / 2), Math.round(d.y + C.droneH / 2));
    ctx.rotate(fx.fallAge * 9);
    S.drawSprite(ctx, spr, -C.droneW / 2, -C.droneH / 2, { outline: true });
    ctx.restore();
  }

  // ---------- 被抓動畫（E2，12-08 使用者要的）----------
  // 遊戲畫面變成低畫素 → 拉遠：螢幕、坐在螢幕前的玩家、整個房間 → 警察破門而入 → 報紙
  const BUST_SCR = { x: 81, y: 31, w: 14, h: 10 }; // 房間裡螢幕的位置（和報紙照片同一個構圖）
  const DOOR_AT = 3.1; // 破門的時間（秒）
  const bust = { snap: null, tiny: null, room: null, mid: null };
  const SCR = BUST_SCR;
  function newCanvas(w, h) {
    if (!document.createElement) return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext ? c : null;
  }
  function bustStart() {
    bust.snap = newCanvas(W, H);
    if (!bust.snap) return;
    bust.snap.getContext('2d').drawImage(canvas, 0, 0); // 被抓那一刻的遊戲畫面
    bust.tiny = newCanvas(SCR.w, SCR.h); // 縮到螢幕那麼小：最後的低畫素樣子
    const tc = bust.tiny.getContext('2d');
    tc.imageSmoothingEnabled = true;
    tc.drawImage(bust.snap, 0, 0, SCR.w, SCR.h);
    bust.room = newCanvas(PHOTO_W, PHOTO_H);
    bust.mid = newCanvas(W, H);
    sfx('door', DOOR_AT);
    sfx('siren', DOOR_AT + 0.25);
  }
  const ease = (e) => (e < 0.5 ? 2 * e * e : 1 - 2 * (1 - e) * (1 - e));
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  function drawBusted(g) {
    const t = g.overTimer;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (t < 1) {
      // 1. 畫素越來越粗，粗到和房間裡的小螢幕一樣
      const e = clamp01(t / 0.8);
      const w = Math.max(SCR.w, Math.round(W / Math.pow(W / SCR.w, e)));
      const h = Math.round((w * H) / W);
      const mc = bust.mid.getContext('2d');
      mc.imageSmoothingEnabled = true;
      mc.clearRect(0, 0, W, H);
      mc.drawImage(bust.snap, 0, 0, w, h);
      ctx.drawImage(bust.mid, 0, 0, w, h, 0, 0, W, H);
      return;
    }
    // 2. 拉遠：從螢幕拉到整個房間（構圖和報紙照片一樣）
    const rc = bust.room.getContext('2d');
    rc.imageSmoothingEnabled = false;
    bustRoom(rc, t >= DOOR_AT ? t - DOOR_AT : null, bust.tiny);
    const e = ease(clamp01((t - 1) / 1.6));
    const k0 = W / SCR.w; // 螢幕塞滿整個畫面
    const k1 = W / PHOTO_W; // 整個房間
    const k = k0 * Math.pow(k1 / k0, e);
    // 對焦點從螢幕中間慢慢移到房間中間，一直放在畫面正中央
    const fx0 = SCR.x + SCR.w / 2 + (PHOTO_W / 2 - SCR.x - SCR.w / 2) * e;
    const fy0 = SCR.y + SCR.h / 2 + (PHOTO_H / 2 - SCR.y - SCR.h / 2) * e;
    const cx = W / 2;
    const cy = H / 2;
    // 破門那一下畫面震動
    const quake = t > DOOR_AT && t < DOOR_AT + 0.35 ? Math.round((Math.random() * 2 - 1) * 4) : 0;
    ctx.drawImage(bust.room, Math.round(cx - fx0 * k) + quake, Math.round(cy - fy0 * k) - quake, PHOTO_W * k, PHOTO_H * k);
    if (t > DOOR_AT && t < DOOR_AT + 0.08) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fillRect(0, 0, W, H);
    }
    if (t > DOOR_AT && t < DOOR_AT + 0.9) label('砰！', 8 + quake, 18, '#f8e040', 24);
  }
  // ---------- 結局報紙（E3～E5） ----------
  // 報紙標題（換行符號是標題換行的地方）、副標、照片說明。墜毀結局照最後撞到的東西，每一種都有自己的標題。
  const ENDINGS = {
    // 撐到最後（通關）：照片一樣，標題看級分（12-09 試玩：ㄅㄆㄇ的報紙文字要有差異）
    clear: {
      'ㄅ': { head: '神秘怪客\n造就無菸街道', sub: '凌晨街頭一片清新，一台無人機迎著朝陽飛去', cap: '本報記者凌晨攝於街頭' },
      'ㄆ': { head: '神秘無人機\n夜巡街頭', sub: '菸味少了一大半，民眾：不知道是誰，但謝謝你', cap: '本報記者凌晨攝於街頭' },
      'ㄇ': { head: '神秘無人機\n出沒街頭', sub: '菸味淡了一點，抽菸的阿伯：剛剛是不是有下雨？', cap: '本報記者凌晨攝於街頭' }, // 12-09：ㄇ 也有自己的；路過留給 ㄈ 以下
      low: { head: '神秘無人機\n路過？', sub: '飛行軌跡很雀躍，但沒人知道它實際做了什麼', cap: '本報記者凌晨攝於街頭' },
    },
    busted: { head: '警察逮捕\n惡作劇慣犯', sub: '路人接連被淋成落湯雞，警方循線破門', cap: '警方破門瞬間' },
    crash: {
      heron: { head: '地瓜的新朋友？！', sub: '黑冠麻鷺把墜落的無人機撿回巢裡', cap: '樹上的新成員' },
      tree: { head: '行道樹\n結出怪果實', sub: '園藝處：這個不是我們種的', cap: '卡在樹上的無人機' },
      light: { head: '無人機闖紅燈\n當場被攔', sub: '紅綠燈：我只是站在這裡', cap: '掛在燈箱上的無人機' },
      crane: { head: '吊車吊起\n神秘證物', sub: '工地主任：今天進度多了一台', cap: '吊鉤上的無人機' },
      sign: { head: '招牌又多一塊？', sub: '老闆：這個可以算廣告費嗎', cap: '卡進招牌的無人機' },
      sparrow: { head: '麻雀群起\n圍毆無人機', sub: '目擊者：牠們早有預謀', cap: '麻雀們勝利合影' },
      dove: { head: '咕咕咕！\n斑鳩勝出', sub: '斑鳩發表勝選感言：「咕、固、菇」', cap: '斑鳩站上戰利品' },
      coo: { head: '被一句「咕」\n擊落', sub: '每次都唱三個音，從來沒唱錯過', cap: '事發現場' },
      nheron: { head: '「企鵝」起飛\n撞落無人機', sub: '路人：我就說牠是企鵝', cap: '夜鷺與無人機' },
      ring: { head: '阿伯一口煙圈\n套走無人機', sub: '阿伯：這招我練了三十年', cap: '阿伯與他的戰利品' },
    },
  };
  // 12-10 辣椒醬版：被抓、通關的報紙寫辣椒醬的事，不和水槍一樣（墜毀是撞到東西，兩種武器共用）
  const ENDINGS_CHILI = {
    clear: {
      'ㄅ': { head: '辣椒醬怪客\n辣出無菸街道', sub: '凌晨街頭一片清新……除了隱約的辣味', cap: '本報記者凌晨攝於街頭' },
      'ㄆ': { head: '神秘無人機\n辣翻街頭', sub: '菸味少了一大半，民眾：但怎麼有點嗆', cap: '本報記者凌晨攝於街頭' },
      'ㄇ': { head: '神秘無人機\n灑辣椒醬', sub: '抽菸的阿伯：這根菸怎麼這麼辣？', cap: '本報記者凌晨攝於街頭' },
      low: { head: '街頭驚現\n神秘辣椒醬？', sub: '地上多了幾灘紅紅的，沒人知道是從哪來的', cap: '本報記者凌晨攝於街頭' },
    },
    busted: { head: '警察逮捕\n辣椒醬怪客', sub: '路人慘遭免費加辣，警方循線破門', cap: '警方破門瞬間' },
  };
  // 12-10 香蕉皮版的被抓、通關報紙
  const ENDINGS_BANANA = {
    clear: {
      'ㄅ': { head: '香蕉皮怪客\n滑出無菸街道', sub: '凌晨街頭一片清新……只是地上有點滑', cap: '本報記者凌晨攝於街頭' },
      'ㄆ': { head: '神秘無人機\n天降香蕉皮', sub: '菸味少了一大半，民眾：走路要看地上', cap: '本報記者凌晨攝於街頭' },
      'ㄇ': { head: '神秘無人機\n亂丟香蕉皮', sub: '抽菸的阿伯：我怎麼躺在地上？', cap: '本報記者凌晨攝於街頭' },
      low: { head: '街頭驚現\n大量香蕉皮？', sub: '清潔隊：這不在我們的工作範圍', cap: '本報記者凌晨攝於街頭' },
    },
    busted: { head: '警察逮捕\n香蕉皮怪客', sub: '路人頭上接連出現香蕉皮，警方循線破門', cap: '警方破門瞬間' },
  };
  const CRASH_OTHER = { head: '無人機墜落街頭', sub: '原因還在調查中', cap: '事發現場' };
  function endingText(ending, pct) {
    if (!ending || ending.kind === 'crash') return ENDINGS.crash[ending && ending.cause] || CRASH_OTHER;
    const book = CHILI ? ENDINGS_CHILI : BANANA ? ENDINGS_BANANA : ENDINGS;
    if (ending.kind === 'clear') return book.clear[gradeFor(pct)] || book.clear.low; // ㄈ、ㄉ 是「路過？」（辣椒醬：神秘辣椒醬？）
    return book[ending.kind];
  }

  // 照片：先在遊戲畫面上擺好一個場景畫出來，再裁一塊（可以放大 2 倍）貼到照片上
  const PHOTO_W = 104;
  const PHOTO_H = 78;
  function photoScene(g, extra = {}) {
    const s = G.createGame(1);
    s.time = g.time;
    s.scrollX = g.scrollX;
    s.mode = 'photo';
    return Object.assign(s, extra);
  }
  function snap(pctx, s, cx, cy, zoom, after, theme) {
    renderGame(s, { photo: true, theme });
    if (after) after();
    const w = PHOTO_W / zoom;
    const h = PHOTO_H / zoom;
    pctx.imageSmoothingEnabled = false;
    pctx.drawImage(canvas, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h, 0, 0, PHOTO_W, PHOTO_H);
  }
  function smokePuffs(x, y) {
    for (const [dx, dy, n] of [[0, 0, 4], [3, -4, 3], [-1, -8, 3]]) {
      rect(x + dx - 1, y + dy - 1, n + 2, n + 2, PAL.smokeEdge);
      rect(x + dx, y + dy, n, n, '#9a9ca4');
    }
  }
  function broken(x, y, flipY) {
    if (flipY) {
      ctx.save();
      ctx.translate(0, Math.round(y) * 2 + 8);
      ctx.scale(1, -1);
    }
    S.drawSprite(ctx, S.BROKEN_DRONE, x, y, { outline: true, light: 1 });
    if (flipY) ctx.restore();
    rect(x + 11, y + 1, 1, 1, '#fff070'); // 火花
    rect(x + 13, y - 1, 1, 1, '#fff070');
  }
  const person = (look, x, lane, extra = {}) => ({ kind: 'smoker', x, y: G.LANES[lane] - C.smokerH, h: C.smokerH, lane, move: 'stand', look, walk: 0, face: 0, state: 'smoking', age: 1, ...extra });

  function drawPhoto(pctx, g) {
    const e = g.ending || { kind: 'crash' };
    pctx.clearRect(0, 0, PHOTO_W, PHOTO_H);
    if (e.kind === 'clear') return photoClear(pctx, g);
    if (e.kind === 'busted') return photoBusted(pctx);
    const GY = G.GROUND_Y;
    const cause = e.cause;
    if (cause === 'heron' || cause === 'tree') {
      const t = { ...G.makeObstacle('tree', () => (cause === 'heron' ? 0.1 : 0.5)), x: 120, age: 0 };
      if (cause === 'tree') t.heron = false;
      const s = photoScene(g, { obstacles: [t] });
      return snap(pctx, s, cause === 'heron' ? 132 : 120, t.top + (cause === 'heron' ? 0 : 8), 2, () => {
        if (cause === 'heron') {
          // 黑冠麻鷺旁邊的巢（樹枝堆）裡躺著壞掉的無人機
          broken(131, t.top - 8);
          for (let i = 0; i < 20; i++) rect(128 + i, t.top - 3 + (i % 3 === 0 ? 1 : 0), 1, 4, i % 2 ? '#7c5030' : '#5a3a24');
          rect(127, t.top - 3, 22, 1, '#a87048');
          rect(129, t.top + 1, 18, 1, '#5a3a24');
        } else {
          broken(113, t.top + 3);
          for (const [dx, dy] of [[1, 2], [5, 0], [9, 3], [12, 1], [3, 6], [10, 7]]) rect(113 + dx, t.top + 3 + dy, 2, 2, '#2c8040'); // 葉子蓋住一些
          smokePuffs(118, t.top - 4);
        }
      });
    }
    if (cause === 'light') {
      const o = { ...G.makeObstacle('light', () => 0.5), x: 120, age: 0 };
      const box = G.obstacleRects(o)[0];
      return snap(pctx, photoScene(g, { obstacles: [o] }), box.x + box.w / 2, box.y + 8, 2, () => {
        broken(box.x - 4, box.y + box.h - 3);
        smokePuffs(box.x + 2, box.y - 4);
      });
    }
    if (cause === 'crane') {
      const o = { ...G.makeObstacle('crane', () => 0.5), x: 120, age: 0 };
      const hook = G.obstacleRects(o)[1];
      return snap(pctx, photoScene(g, { obstacles: [o] }), hook.x + hook.w / 2, hook.y + 8, 2, () => {
        broken(hook.x + hook.w / 2 - 7, hook.y + hook.h - 1);
        smokePuffs(hook.x + 6, hook.y);
      });
    }
    if (cause === 'sign') {
      const o = { ...G.makeObstacle('sign', () => 0.5), x: 120, age: 0 };
      const rs = G.obstacleRects(o);
      const r = rs[0]; // 最下面那塊招牌
      return snap(pctx, photoScene(g, { obstacles: [o] }), r.x + r.w / 2, r.y + r.h / 2, 2, () => {
        broken(r.x + r.w / 2 - 7, r.y + r.h / 2 - 4);
        smokePuffs(r.x + r.w / 2 - 2, r.y + r.h / 2 - 10);
      });
    }
    if (cause === 'ring') {
      const s = photoScene(g, { smokers: [person(2, 132, 1)] });
      return snap(pctx, s, 122, GY - 12, 2, () => {
        broken(108, GY - 9, true);
        // 一個放大的煙圈套在無人機上
        ctx.save();
        ctx.translate(106, GY - 13);
        ctx.scale(2.25, 2.25);
        S.drawSprite(ctx, S.RING, 0, 0, { outline: 'outer', light: 1 });
        ctx.restore();
      });
    }
    // 鳥：無人機翻倒在人行道上
    return snap(pctx, photoScene(g), 118, GY - 14, 2, () => {
      broken(108, GY - 9, true);
      smokePuffs(112, GY - 16);
      if (cause === 'sparrow') {
        S.drawSprite(ctx, S.BIRDS.sparrow.frames[0], 111, GY - 15, { outline: true, light: 1 });
        S.drawSprite(ctx, S.BIRDS.sparrow.frames[0], 100, GY - 7, { outline: true, light: 1 });
        S.drawSprite(ctx, S.BIRDS.sparrow.frames[0], 125, GY - 7, { outline: true, light: 1, flip: true });
      } else if (cause === 'dove') {
        S.drawSprite(ctx, S.BIRDS.dove.frames[0], 109, GY - 16, { outline: true, light: 1 });
        S.drawCoo(ctx, 100, GY - 37, 1, '咕固菇');
      } else if (cause === 'coo') {
        S.drawCoo(ctx, 96, GY - 32, 1, '咕');
        S.drawSprite(ctx, S.BIRDS.dove.frames[1], 124, GY - 31, { outline: true, light: 1 });
      } else if (cause === 'nheron') {
        S.drawSprite(ctx, S.NHERON.stand, 124, GY - 10, { outline: true, light: 1 });
      }
    });
  }

  // 通關：凌晨的街道，太陽剛升起，一台背光的無人機朝朝陽飛去
  function photoClear(pctx, g) {
    const dawn = { ...S.THEMES.dawn, sun: 0 }; // 照片自己畫太陽
    snap(pctx, photoScene(g, { time: 0 }), 150, 46, 1, null, dawn);
    // 太陽和光芒
    pctx.fillStyle = 'rgba(255, 230, 160, 0.35)';
    for (let i = 0; i < 6; i++) {
      pctx.beginPath();
      pctx.moveTo(78, 24);
      const a = -Math.PI + 0.25 + i * 0.5;
      pctx.lineTo(78 + Math.cos(a) * 90, 24 + Math.sin(a) * 90);
      pctx.lineTo(78 + Math.cos(a + 0.12) * 90, 24 + Math.sin(a + 0.12) * 90);
      pctx.fill();
    }
    pctx.fillStyle = '#fff4c8';
    pctx.beginPath();
    pctx.arc(78, 24, 8, 0, Math.PI * 2);
    pctx.fill();
    pctx.fillStyle = 'rgba(255, 240, 200, 0.4)';
    pctx.beginPath();
    pctx.arc(78, 24, 12, 0, Math.PI * 2);
    pctx.fill();
    // 背光的無人機：剪影加一圈亮邊
    S.drawSprite(pctx, S.DRONE[0], 44, 26, { outline: true, light: 0.18 });
    pctx.fillStyle = '#ffe8a8';
    pctx.fillRect(48, 28, 9, 1);
  }

  // 被抓：警察破門而入，玩家在電腦前嚇得轉過頭
  function photoBusted(pctx) {
    bustRoom(pctx, 10, null); // 報紙照片：破門之後的樣子
  }
  // 被抓的房間（報紙照片和被抓動畫共用同一個構圖，104×78）。
  // a：破門後過了幾秒（null＝還沒破門）；screen：螢幕上要顯示的畫面（null＝畫一台無人機）
  function bustRoom(pctx, a, screen) {
    const r = (x, y, w, h, c) => {
      pctx.fillStyle = c;
      pctx.fillRect(Math.round(x), Math.round(y), w, h);
    };
    const open = a !== null;
    r(0, 0, PHOTO_W, 58, '#b8a888'); // 牆
    r(0, 58, PHOTO_W, 20, '#7a5a40'); // 地板
    for (let x = 0; x < PHOTO_W; x += 13) r(x, 58, 1, 20, '#6a4c36');
    r(62, 8, 24, 18, '#1a2448'); // 窗外是晚上
    r(62, 8, 24, 1, '#5a4a38');
    r(73, 8, 1, 18, '#5a4a38');
    r(78, 11, 3, 3, '#f8f0c0'); // 月亮
    r(40, 10, 12, 16, '#d84838'); // 牆上的海報
    r(42, 13, 8, 2, '#f8f0e0');
    r(42, 17, 6, 1, '#f8f0e0');
    r(2, 6, 28, 52, '#2a1c14'); // 門框
    if (!open) {
      r(5, 9, 22, 49, '#8a5a30'); // 關著的門
      r(6, 10, 20, 47, '#a8743c');
      r(22, 34, 2, 2, '#e8c040');
    } else {
      r(5, 9, 22, 49, '#f8e8b0'); // 門外的光
      pctx.fillStyle = 'rgba(248, 232, 176, 0.35)';
      pctx.beginPath();
      pctx.moveTo(27, 9);
      pctx.lineTo(60, 78);
      pctx.lineTo(5, 78);
      pctx.lineTo(5, 58);
      pctx.fill();
      r(26, 14, 6, 44, '#8a5a30'); // 撞開的門板（斜開）
      r(27, 15, 4, 42, '#a8743c');
      r(29, 34, 2, 2, '#e8c040');
      // 木屑：剛破門時從門口噴出來，落到地上
      const k = Math.min(a, 0.5) / 0.5;
      for (const [x, y] of [[32, 60], [36, 64], [24, 66], [40, 62]]) r(27 + (x - 27) * k, 36 + (y - 36) * k - 14 * Math.sin(k * Math.PI), 3, 1, '#a8743c');
      // 警察衝進來（從門外跑到照片上的位置）
      for (const [delay, toX, y] of [[0.3, 8, 38], [0.1, 18, 40]]) {
        if (a < delay) continue;
        const p = clamp01((a - delay) / 0.45);
        S.drawSprite(pctx, S.POLICE, -10 + (toX + 10) * p, y - (p < 1 ? Math.floor(a * 12) % 2 : 0), { outline: true, light: 1, flip: true });
      }
    }
    // 桌子、螢幕、椅子和玩家
    r(64, 44, 36, 3, '#5a3a24');
    r(66, 47, 2, 11, '#5a3a24');
    r(96, 47, 2, 11, '#5a3a24');
    r(80, 30, 16, 12, '#202028');
    const drawScreen = () => {
      if (screen) pctx.drawImage(screen, BUST_SCR.x, BUST_SCR.y);
      else {
        r(81, 31, 14, 10, '#78c8f0');
        S.drawSprite(pctx, S.DRONE[0], 81, 33, { light: 1 });
      }
    };
    drawScreen();
    r(87, 42, 2, 2, '#202028');
    r(66, 50, 12, 3, '#303040'); // 椅子
    r(70, 53, 2, 5, '#303040');
    if (!open) {
      // 房間沒開燈，只有螢幕亮著；玩家面向螢幕，玩得很專心
      pctx.fillStyle = 'rgba(16, 16, 40, 0.5)';
      pctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
      drawScreen();
      pctx.fillStyle = 'rgba(140, 210, 250, 0.07)';
      pctx.fillRect(70, 24, 34, 36);
      const bob = Math.floor((a === null ? performance.now() / 250 : 0)) % 2;
      S.drawSprite(pctx, S.GAMER_PLAY, 66, 37 + bob, { outline: true, light: 0.8 });
      return;
    }
    // 破門：玩家嚇到轉頭、跳一下
    S.drawSprite(pctx, S.GAMER, 66, 37 - (a < 0.3 ? 3 : 0), { outline: true, light: 1 });
    if (a > 0.15) {
      r(64, 28, 2, 6, '#e83030'); // 驚嘆號
      r(64, 35, 2, 2, '#e83030');
      r(77, 39, 1, 2, '#9ce8ff'); // 冷汗
    }
  }

  // 報紙上的日期：今天
  function paperDate() {
    const d = new Date();
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${'日一二三四五六'[d.getDay()]}`;
  }
  const $ = (sel) => document.querySelector(sel);
  // B：空氣品質決定登在哪一版（門檻先猜，試玩後再調）
  const PAGES = [
    { min: 90, tier: 'extra', label: '號外！', name: '號外' },
    { min: 70, tier: 'front', label: 'A1 頭版', name: '頭版' },
    { min: 40, tier: 'society', label: 'A8 社會版', name: '社會版' },
    { min: 0, tier: 'local', label: 'B6 地方版', name: '地方版' },
  ];
  // ㄅ級分（12-08，台灣 YouTuber 的注音評分）：ㄅ 最好，接著 ㄆ、ㄇ、ㄈ、ㄉ。上面三級和報紙版面同一條線
  const GRADES = [[90, 'ㄅ'], [70, 'ㄆ'], [40, 'ㄇ'], [15, 'ㄈ'], [0, 'ㄉ']];
  const gradeFor = (pct) => GRADES.find(([min]) => pct >= min)[1]; // 12-09：印章只蓋字（ㄅ～ㄉ），不寫「級分」
  function pageFor(score) {
    const i = PAGES.findIndex((p) => score >= p.min);
    return { ...PAGES[i], next: i > 0 ? PAGES[i - 1] : null };
  }
  function showPaper(g) {
    const t = endingText(g.ending, result(g));
    const set = (sel, v) => {
      const el = $(sel);
      if (el) el.textContent = v;
    };
    set('[data-date]', paperDate());
    set('[data-headline]', t.head);
    set('[data-sub]', t.sub);
    set('[data-caption]', t.cap);
    set('[data-score]', fmt(result(g)));
    set('[data-hits]', `${g.stats.hit}／${g.scoring === 'smog' ? G.smokerTotal(g) : g.stats.seen}`); // 12-13：噴到／這一局的人數（和空氣品質一致）
    set('[data-oops]', g.stats.oops);
    set('[data-combo]', g.stats.maxCombo || 0);
    const page = pageFor(result(g));
    set('[data-page]', page.label);
    set('[data-grade]', gradeFor(result(g)));
    const goal = $('[data-goal]');
    if (goal) {
      goal.hidden = !page.next;
      const gap = page.next ? page.next.min - result(g) : 0;
      goal.textContent = page.next ? `再 ${gap}% 就能登上${page.next.name}` : '';
    }
    const dn = $('[data-dexnew]');
    if (dn) {
      dn.hidden = !(dexNew > 0);
      dn.textContent = dexNew > 0 ? `圖鑑新增 ${dexNew} 種` : '';
    }
    const pc = document.getElementById('photo');
    if (pc && pc.getContext) {
      drawPhoto(pc.getContext('2d'), g);
      draw(); // 照片是借遊戲畫面畫的，畫完把遊戲畫面畫回來
    }
    const paper = document.getElementById('paper');
    if (paper && paper.dataset) paper.dataset.tier = page.tier;
    const overEl = document.getElementById('over');
    if (overEl && overEl.dataset) overEl.dataset.tier = page.tier; // 號外背後的金光、頭版的聚光燈
    if (paper) {
      const over = document.getElementById('over');
      paper.classList.remove('fly');
      if (over) over.classList.remove('slam');
      void paper.offsetWidth; // 重新播放飛進來的動畫
      paper.classList.add('fly');
      if (over) over.classList.add('slam');
    }
    sfx('flutter');
    sfx('paper', 0.91); // 拍下去的那一下（動畫 76% ≈ 0.91 秒）
    sfx('stamp', 1.4); // 蓋章（1.3 秒開始落下，0.1 秒後壓到紙）
  }

  // ---------- 音效（B）：用程式產生的古早味電子音，沒有版權問題 ----------
  const MUTE_KEY = 'smoke-patrol-mute';
  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch (e) {
    /* 讀不到就當沒靜音 */
  }
  let actx = null;
  function audio() {
    if (muted) return null;
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    if (!actx) actx = new A();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  // 一個音：頻率、長度（秒）、波形、音量、滑音（結束時的頻率）、延遲
  function tone(a, t0, freq, dur, type = 'square', vol = 0.06, to = freq) {
    const o = a.createOscillator();
    const v = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    v.gain.setValueAtTime(vol, t0);
    v.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(v).connect(a.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  function noise(a, t0, dur, vol, freq) {
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const v = a.createGain();
    v.gain.setValueAtTime(vol, t0);
    v.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(v).connect(a.destination);
    src.start(t0);
  }
  const SOUNDS = {
    shoot: (a, t) => noise(a, t, 0.05, 0.03, 3000), // 噴水：很小聲的「噓」
    hit: (a, t) => { const k = Math.pow(2, (hitPitch - 1) / 6); tone(a, t, 988 * k, 0.07); tone(a, t + 0.07, 1319 * k, 0.12); }, // 噴中：叮咚（連擊越高越高音）
    comboBreak: (a, t) => { tone(a, t, 520, 0.08, 'square', 0.04); tone(a, t + 0.08, 330, 0.14, 'square', 0.04); }, // 連擊斷掉
    oops: (a, t) => { tone(a, t, 330, 0.12, 'sawtooth', 0.05, 220); tone(a, t + 0.12, 220, 0.2, 'sawtooth', 0.05, 150); }, // 噴錯：噗噗
    pop: (a, t) => noise(a, t, 0.12, 0.08, 1200), // 煙圈散掉
    cheer: (a, t) => { tone(a, t, 1046, 0.06, 'square', 0.03); tone(a, t + 0.07, 1318, 0.1, 'square', 0.03); }, // 留友看：叮叮
    penguin: (a, t) => { tone(a, t, 660, 0.09, 'square', 0.04); tone(a, t + 0.1, 880, 0.14, 'square', 0.04); noise(a, t + 0.6, 0.25, 0.05, 2200); }, // 「企鵝！」然後拍翅膀飛走
    hurt: (a, t) => { noise(a, t, 0.18, 0.2, 700); tone(a, t, 180, 0.18, 'square', 0.06, 80); }, // 撞到
    crash: (a, t) => { noise(a, t, 0.35, 0.5, 900); tone(a, t, 90, 0.3, 'square', 0.12, 40); tone(a, t + 0.2, 900, 0.8, 'triangle', 0.08, 60); noise(a, t + 1, 0.4, 0.3, 500); }, // 墜落：碰！咻～碰
    clear: (a, t) => [523, 659, 784, 1047].forEach((f, i) => tone(a, t + i * 0.13, f, i === 3 ? 0.4 : 0.12, 'square', 0.06)), // 通關：小號角
    busted: (a, t) => [880, 660, 440, 220].forEach((f, i) => tone(a, t + i * 0.12, f, 0.1, 'square', 0.05)), // 被抓：畫面變糊「嗶嗶嗶嗶」往下
    door: (a, t) => { noise(a, t, 0.3, 0.6, 600); tone(a, t, 70, 0.25, 'square', 0.15, 35); }, // 破門：砰！
    siren: (a, t) => { for (let i = 0; i < 4; i++) tone(a, t + i * 0.25, i % 2 ? 660 : 880, 0.24, 'square', 0.05); }, // 警笛
    flutter: (a, t) => { for (let i = 0; i < 4; i++) noise(a, t + i * 0.2, 0.12, 0.05, 1800 + (i % 2) * 900); }, // 報紙飄下來：沙沙
    paper: (a, t) => { noise(a, t, 0.18, 0.45, 2200); tone(a, t, 140, 0.16, 'square', 0.12, 60); }, // 報紙拍下去：啪！
    stamp: (a, t) => { tone(a, t, 110, 0.1, 'square', 0.14, 45); noise(a, t, 0.05, 0.3, 700); }, // 蓋章：咚
  };
  let hitPitch = 1;
  function sfx(name, delay = 0) {
    const a = audio();
    if (!a) return;
    try {
      SOUNDS[name](a, a.currentTime + delay);
    } catch (e) {
      /* 音效出錯不影響遊戲 */
    }
  }
  const muteBtn = document.getElementById('muteBtn');
  function showMute() {
    if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
  }
  if (muteBtn) {
    showMute();
    muteBtn.addEventListener('click', () => {
      muted = !muted;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch (e) {
        /* 存不進去就算了 */
      }
      showMute();
      if (!muted) sfx('hit');
    });
  }

  // ---------- 第一次玩的教學（B）：三張，上面是遊戲截圖，下面是簡單說明 ----------
  const TUT_KEY = 'smoke-patrol-tutorial';
  let tutStep = 0;
  let tutThenPlay = false;
  let tutPages = null; // 現在看的是哪一組教學
  let tutDone = null; // 看完要做什麼（換武器教學：回到報紙）
  function tutSeen() {
    try {
      return localStorage.getItem(TUT_KEY) === '1';
    } catch (e) {
      return true;
    }
  }
  function label(str, x, y, color = '#ffffff', size = 11) {
    ctx.font = `${size}px ${'GamePixelTC'}, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#203048';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) ctx.fillText(str, x + dx, y + dy);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  // 教學圖的標示：深色（或指定顏色）底的標籤，畫面縮小時也看得清楚（12-08 試玩：白字、紅字看不清楚）
  function tag(str, x, y, bg = 'rgba(16, 24, 40, 0.88)', color = '#ffffff') {
    ctx.font = '13px GamePixelTC, sans-serif';
    const w = Math.ceil((ctx.measureText && ctx.measureText(str).width) || str.length * 13);
    rect(x - 4, y - 3, w + 8, 19, '#ffffff');
    rect(x - 3, y - 2, w + 6, 17, bg);
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  function ring(x, y, r, color, width = 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  function box(r, color) {
    // 粗紅框加白色外框，縮小時也看得到
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(Math.round(r.x) - 3, Math.round(r.y) - 3, r.w + 6, r.h + 6);
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.strokeRect(Math.round(r.x) - 3, Math.round(r.y) - 3, r.w + 6, r.h + 6);
  }
  function stream(s, tx, ty) {
    const d = s.drone;
    if (C.weapon === 'banana') d.x = tx - (G.dropX({ x: 0 })); // 香蕉皮只會垂直掉：教學圖上把無人機前端擺在目標正上方
    const ox = G.dropX(d);
    const oy = d.y + C.droneH - 2;
    const len = Math.hypot(tx - ox, ty - oy);
    const v = G.launch(ox, oy, tx, ty);
    const n = Math.max(1, Math.round(len / STREAM));
    for (let i = 1; i <= n; i++) {
      const t = (v.t * i) / (n + 1); // 沿著真的路線（辣椒醬會往下掉）擺一排
      s.waters.push({ x: ox + v.vx * t, y: oy + v.vy * t + 0.5 * v.g * t * t, vx: v.vx, vy: v.vy + v.g * t, g: v.g, ox, oy });
    }
  }
  const TUTORIAL = [
    {
      title: '操作方式',
      text: () => (isTouch() ? ['左手：左半邊按住拖，無人機往那邊飛', BANANA ? '右手：右半邊按一下，香蕉皮從無人機正下方掉下去' : '右手：右半邊按住往一個方向推，就往那邊' + VERB()] : ['WASD：移動', BANANA ? '按左鍵丟香蕉皮，從無人機正下方掉下去' : '滑鼠瞄準，按左鍵' + VERB() + '（按住連射）']),
      draw() {
        const s = photoScene({ time: 5, scrollX: 400 }, { mode: 'play' });
        s.drone = { x: 70, y: 50, vy: 0 };
        const p = person(0, 150, 1);
        s.smokers = [p];
        stream(s, 154, p.y + 8);
        renderGame(s, { photo: true, drone: true });
        if (isTouch()) {
          ring(34, 124, 18, 'rgba(255,255,255,0.8)');
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillRect(42, 116, 8, 8);
          tag('移動', 20, 90);
          ring(206, 124, 18, 'rgba(160,220,255,0.9)');
          ctx.fillStyle = 'rgba(160,220,255,0.95)';
          ctx.fillRect(210, 128, 8, 8);
          tag(VERB(), VERB().length > 2 ? 184 : 192, 90);
        } else {
          // 大一點的 WASD 鍵帽
          for (const [k, x, y] of [['W', 26, 96], ['A', 8, 114], ['S', 26, 114], ['D', 44, 114]]) {
            rect(x - 1, y - 1, 18, 18, '#203048');
            rect(x, y, 16, 14, '#f8f0d8');
            rect(x, y + 14, 16, 2, '#a8a090');
            ctx.font = '13px GamePixelTC, sans-serif';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#203048';
            ctx.fillText(k, x + 4, y + 1);
          }
          tag('移動', 14, 72);
          ring(154, p.y + 8, 7, '#203048', 4);
          ring(154, p.y + 8, 7, '#ffffff', 2);
          tag('滑鼠瞄準', 150, 84);
        }
      },
    },
    {
      title: '噴熄抽菸的人，避開障礙物',
      text: () => ['漏掉抽菸的人，上面的汙染條會變髒', '撞到鳥、樹、煙圈等障礙物扣 1 格血，扣完就墜毀'],
      draw() {
        const s = photoScene({ time: 20, scrollX: 900 }, { mode: 'play' });
        s.drone = { x: 30, y: 40, vy: 0 };
        const tree = { ...G.makeObstacle('tree', () => 0.6), x: 196, age: 0 };
        const bird = { type: 'sparrow', x: 120, y: 22, age: 0, w: C.sparrow.w, h: C.sparrow.h };
        const ringO = { type: 'ring', x: 92, y: 78, age: 0 };
        const p = person(2, 86, 1);
        s.smokers = [p];
        s.obstacles = [tree, bird, ringO];
        stream(s, p.x + 4, p.y + 8);
        renderGame(s, { photo: true, drone: true });
        // 每個障礙物只畫一個框（樹的判定是好幾塊，玩家不需要知道），框住整個東西
        for (const o of [tree, bird, ringO]) {
          const rs = G.obstacleRects(o);
          const x = Math.min(...rs.map((r) => r.x));
          const y = Math.min(...rs.map((r) => r.y));
          box({ x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }, '#ff4040');
        }
        tag('撞到扣血', 150, 6, '#c02020');
      },
    },
    {
      title: '不要噴到無辜路人',
      text: () => ['沒抽菸的人不能噴，噴錯 6 個會被警察抓走', '撐到天亮（90 秒）就通關！'],
      draw() {
        const s = photoScene({ time: 70, scrollX: 1500 }, { mode: 'play' });
        s.drone = { x: 60, y: 46, vy: 0 };
        const w = { kind: 'student', x: 120, y: G.LANES[1] - C.smokerH, h: C.smokerH, lane: 1, walk: 0, face: 0, state: 'wet', wetT: 0.4, age: 1, look: 0, sniff: 0 };
        const w2 = { kind: 'dog', x: 176, y: G.LANES[2] - C.smokerH, h: C.smokerH, lane: 2, walk: -1, face: 0, state: 'ok', age: 1, look: 1, sniff: 0 };
        s.walkers = [w, w2];
        s.popups = [{ x: w.x + 12, y: w.y - 4, t: 0.8, text: '-50', bad: true }];
        stream(s, w.x + 4, w.y + 4);
        renderGame(s, { photo: true, drone: true });
        // 禁止符號：紅圈加一條斜線，圈住被噴到的路人
        const cx = w.x + 4;
        const cy = w.y + 10;
        ring(cx, cy, 15, '#ffffff', 6);
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 10);
        ctx.lineTo(cx + 10, cy + 10);
        ctx.stroke();
        ring(cx, cy, 15, '#ff3030', 3);
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 10);
        ctx.lineTo(cx + 10, cy + 10);
        ctx.stroke();
        tag('不要噴！', cx + 18, cy - 34, '#c02020');
      },
    },
  ];
  function openTut(thenPlay, pages = TUTORIAL, done = null) {
    tutStep = 0;
    tutThenPlay = thenPlay;
    tutPages = pages;
    tutDone = done;
    setMode('tutorial');
    showTut();
  }
  function showTut() {
    const step = tutPages[tutStep];
    const img = document.getElementById('tutImg');
    if (img && img.getContext) {
      step.draw();
      const c = img.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.drawImage(canvas, 0, 0);
    }
    const set = (sel, v) => {
      const el = document.querySelector(sel);
      if (el) el.textContent = v;
    };
    set('[data-tut-title]', tutPages.length > 1 ? `${tutStep + 1}／${tutPages.length}　${step.title}` : step.title);
    const lines = step.text();
    set('[data-tut-1]', lines[0]);
    set('[data-tut-2]', lines[1]);
    set('[data-tut-next]', tutStep < tutPages.length - 1 ? '點一下看下一張' : tutDone ? '點一下回到報紙' : tutThenPlay ? '點一下開始玩' : '點一下回到開始畫面');
  }
  function nextTut() {
    tutStep += 1;
    if (tutStep < tutPages.length) return showTut();
    if (tutDone) return tutDone();
    try {
      localStorage.setItem(TUT_KEY, '1');
    } catch (e) {
      /* 存不進去，下次再看一次 */
    }
    if (tutThenPlay) startGame();
    else setMode('title');
  }
  // ---------- 圖鑑（12-16）：抽菸的人／路人／障礙物（含鳥）／武器四頁 ----------
  // 出現在畫面上過：圖和名字亮起來、寫第一行；第二行：抽菸的人要噴中、障礙物要撞到才寫（路人、武器出現過就寫）
  const DEX_KEY = 'smoke-patrol-dex';
  let dexNew = 0; // 這一局新遇到幾種（報紙上寫）
  let dexTab = 'smoker';
  const DEX_TABS = [['smoker', '抽菸的人'], ['walker', '路人'], ['thing', '障礙物'], ['weapon', '武器']];
  const LANE = G.LANES[1];
  const smokerAt = (look) => ({ kind: 'smoker', look, x: 110, y: LANE - (look === 4 ? 14 : C.smokerH), h: look === 4 ? 14 : C.smokerH, w: look === 4 ? 16 : undefined,
    move: look === 4 ? 'ride' : 'walk', walk: look === 4 ? -1 : 0, face: 0, state: 'smoking', age: 0.3, phone: 0, puff: 0 });
  const walkerAt = (kind) => {
    const h = kind === 'chess' ? C.seatH : kind === 'delivery' ? 14 : C.smokerH;
    return { kind, x: 110, y: LANE - h, h, w: kind === 'delivery' ? 16 : undefined, walk: kind === 'delivery' ? 1 : 0, face: kind === 'chess' ? 1 : 0, state: 'ok', age: 0.3, look: 0, sniff: 0 };
  };
  const thingAt = (type) => {
    if (['light', 'tree', 'crane', 'sign'].includes(type)) return Object.assign(G.makeObstacle(type, () => 0.9), { x: 110, age: 0 });
    if (type === 'heron') return Object.assign(G.makeObstacle('tree', () => 0.1), { x: 110, age: 0 }); // 樹頂站著黑冠麻鷺
    if (type === 'coo') return { type, x: 90, y: 60, life: 1, text: G.COO_TEXT };
    if (type === 'nheron') return { type, x: 110, y: 60, state: 'stand', age: 0, t: 0 };
    return { type, x: 110, y: 70, age: 0 }; // 麻雀、斑鳩、煙圈
  };
  // 很高的東西（燈桿、吊車鋼索、整排招牌）只裁重點那一段，不然縮小到看不見
  const around = (rs, pad) => {
    const x0 = Math.min(...rs.map((r) => r.x)) - pad;
    const y0 = Math.min(...rs.map((r) => r.y)) - pad;
    return [x0, y0, Math.max(...rs.map((r) => r.x + r.w)) + pad - x0, Math.max(...rs.map((r) => r.y + r.h)) + pad - y0];
  };
  const SEEN_SMOKER = '噴中後才知道';
  const SEEN_THING = '撞到後才知道';
  const DEX = [
    { id: 'office', tab: 'smoker', name: '上班族', a: '邊走邊滑手機，看到訊息會停下來', b: '「我只是下樓透透氣……」', draw: () => drawSmoker(smokerAt(0)) },
    { id: 'uncle', tab: 'smoker', name: '藍白拖阿伯', a: '站著不動，會往上吐煙圈', b: '「好啦，阿伯不抽了啦」', draw: () => drawSmoker(smokerAt(2)) },
    { id: 'youth', tab: 'smoker', name: '騎樓下的年輕人', a: '晚上才出現，走路歪來歪去', b: '「我去吸菸區抽就是了」', draw: () => drawSmoker(smokerAt(3)) },
    { id: 'biker', tab: 'smoker', name: '8+9 飆車族', a: '晚上騎改裝機車，從前面衝過來', b: '連人帶車一起逃走', draw: () => drawSmoker(smokerAt(4)) },
    { id: 'student', tab: 'walker', name: '放學的小學生', a: '聞到菸味會摀住鼻子，加快腳步', b: '一隊一起走，很容易噴錯', draw: () => drawWalker(walkerAt('student'), { smokers: [] }) },
    { id: 'dog', tab: 'walker', name: '遛狗的人', a: '狗狗走在前面，常常停下來聞', b: '噴錯了，狗狗也會不開心', draw: () => drawWalker(walkerAt('dog'), { smokers: [] }) },
    { id: 'queue', tab: 'walker', name: '等公車的人', a: '站在站牌下，聞到菸會一直搧', b: '晚上換成在鹹酥雞攤排隊', draw: () => drawWalker(walkerAt('queue'), { smokers: [] }) },
    { id: 'jogger', tab: 'walker', name: '夜跑的人', a: '晚上出現，跑得很快', b: '身上有反光條，黑黑的也看得到', draw: () => drawWalker(walkerAt('jogger'), { smokers: [] }) },
    { id: 'chess', tab: 'walker', name: '下象棋的阿公', a: '坐在棋桌旁，想很久才下一步', b: '旁邊常常有人圍著看', draw: () => { drawProp({ type: 'chess', x: 119 }); drawWalker(walkerAt('chess'), { smokers: [] }); } },
    { id: 'delivery', tab: 'walker', name: '外送員', a: '騎機車從後面追上來', b: '趕著送餐，不要噴他', draw: () => drawWalker(walkerAt('delivery'), { smokers: [] }) },
    { id: 'light', tab: 'thing', name: '紅綠燈', a: '路口的燈箱，撞到會受傷', b: '綠燈亮的時候，撞到一樣會痛', draw: () => drawObstacle(thingAt('light'), 0), box: (o) => around(G.obstacleRects(o), 3) },
    { id: 'tree', tab: 'thing', name: '行道樹', a: '樹冠很大，要從上面或下面繞過', b: '樹葉軟軟的，樹枝可是很硬', draw: () => drawObstacle(thingAt('tree'), 0) },
    { id: 'heron', tab: 'thing', name: '黑冠麻鷺', a: '站在樹頂，無人機靠近會伸長脖子', b: '一緊張就伸長脖子，假裝自己是樹枝', draw: () => drawObstacle(thingAt('heron'), 0), box: (o) => [o.x - 8, o.top - 20, 22, 24] },
    { id: 'crane', tab: 'thing', name: '工地吊車', a: '鋼索會晃來晃去', b: '鋼索晃到最旁邊時，會停一下下', draw: () => drawObstacle(thingAt('crane'), 0), box: (o) => around(G.obstacleRects(o).slice(0, 2), 8) },
    { id: 'sign', tab: 'thing', name: '直立招牌', a: '一塊疊一塊，中間的縫飛不過去', b: '越上面的店，越少人找得到', draw: () => drawObstacle(thingAt('sign'), 0), box: (o) => around(G.obstacleRects(o).slice(0, 2), 3) },
    { id: 'sparrow', tab: 'thing', name: '麻雀', a: '一群一起飛，飛得很快', b: '在地上是用跳的，不會一步一步走', draw: () => { const o = thingAt('sparrow'); drawObstacle(o, 0); drawObstacle({ ...o, x: o.x + 12, y: o.y - 4 }, 0); } },
    { id: 'dove', tab: 'thing', name: '斑鳩', a: '慢慢飛，一邊叫「咕固菇」', b: '巢做得很隨便，幾根樹枝就是家', draw: () => drawObstacle(thingAt('dove'), 0) },
    { id: 'coo', tab: 'thing', name: '咕固菇', a: '斑鳩的叫聲，撞到也會受傷', b: '史上最有殺傷力的鳥叫聲', draw: () => drawObstacle(thingAt('coo'), 0) },
    { id: 'nheron', tab: 'thing', name: '夜鷺', a: '站在路邊像企鵝，被路人一喊就飛起來', b: '台語叫「暗光鳥」，越晚越有精神', draw: () => drawObstacle(thingAt('nheron'), 0) },
    { id: 'ring', tab: 'thing', name: '煙圈', a: '藍白拖阿伯吐的，會慢慢往上飄', b: '其實是二手菸，撞到等於吸了一大口', draw: () => drawObstacle(thingAt('ring'), 0) },
    { id: 'water', tab: 'weapon', name: '水槍', a: '射得又直又快，按住可以連射', b: '也能把煙圈打散', draw: () => drawIcon(ctx, 'water', 110, 70) },
    { id: 'chili', tab: 'weapon', name: '辣椒醬', a: '被噴到的人會辣到亂跑', b: '醬會往下掉，要瞄高一點', lockHint: '玩完一局就能用', draw: () => drawIcon(ctx, 'chili', 110, 70) },
    { id: 'banana', tab: 'weapon', name: '香蕉皮', a: '踩到的人會一路滾走', b: '飛到目標正上方再丟', lockHint: '撐到天亮就能用', draw: () => drawIcon(ctx, 'banana', 110, 70) },
  ];
  function readDex() {
    try {
      const v = JSON.parse(localStorage.getItem(DEX_KEY) || '{}');
      return { seen: v.seen || {}, hit: v.hit || {} };
    } catch {
      return { seen: {}, hit: {} };
    }
  }
  // 一局結束：把這一局遇到的記起來，回傳新遇到幾種
  function saveDex(g) {
    const d = readDex();
    let fresh = 0;
    for (const id of Object.keys(g.dexSeen || {})) {
      if (!d.seen[id] && DEX.some((e) => e.id === id)) fresh += 1;
      d.seen[id] = 1;
    }
    for (const id of Object.keys(g.dexHit || {})) d.hit[id] = 1;
    try {
      localStorage.setItem(DEX_KEY, JSON.stringify(d));
    } catch {
      /* 存不進去就算了 */
    }
    return fresh;
  }
  const dexKnown = (e, d) => (e.tab === 'weapon' ? unlocked(e.id) : !!d.seen[e.id]);
  const dexFull = (e, d) => (e.tab === 'weapon' || e.tab === 'walker' ? dexKnown(e, d) : !!d.hit[e.id]);
  // 小圖：先畫在遊戲畫面上（透明底），找出有畫到的範圍，縮放貼進小畫布；還沒遇到的畫成黑影
  function dexThumb(e, cv, dark) {
    const keepT = T;
    T = S.THEMES.day;
    S.setAmbient(T.people);
    S.setOutline(null);
    ctx.clearRect(0, 0, W, H);
    try {
      e.draw();
    } catch {
      /* 小圖畫不出來就空著，圖鑑照樣能看 */
    }
    T = keepT;
    let box = null;
    if (e.box) box = e.box(thingAt(e.id));
    else {
      const img = ctx.getImageData && ctx.getImageData(0, 0, W, H);
      if (!img) return;
      const px = img.data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (px[(y * W + x) * 4 + 3] < 40) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      if (x1 >= 0) box = [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    }
    const c = cv.getContext && cv.getContext('2d');
    if (!c || !box) return;
    c.clearRect(0, 0, cv.width, cv.height);
    const [bx, by, bw, bh] = box;
    const k = Math.min(cv.width >= bw * 2 && cv.height >= bh * 2 ? 2 : 1, (cv.width - 4) / bw, (cv.height - 4) / bh); // 小的放大兩倍，大的縮小塞進去
    const dw = Math.round(bw * k);
    const dh = Math.round(bh * k);
    c.imageSmoothingEnabled = false;
    c.drawImage(canvas, bx, by, bw, bh, Math.floor((cv.width - dw) / 2), Math.floor((cv.height - dh) / 2), dw, dh);
    if (dark) {
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = '#1c2436';
      c.fillRect(0, 0, cv.width, cv.height);
      c.globalCompositeOperation = 'source-over';
    }
  }
  function showDex() {
    const d = readDex();
    const list = document.querySelector('[data-dex-list]');
    const count = document.querySelector('[data-dex-count]');
    if (count) count.textContent = `${DEX.filter((e) => dexKnown(e, d)).length}／${DEX.length}`;
    for (const b of document.querySelectorAll('[data-dex-tab]')) {
      const tab = b.dataset && DEX_TABS.find((t) => t[0] === b.dataset.dexTab);
      if (!tab) continue;
      b.classList.toggle('on', tab[0] === dexTab);
      const n = DEX.filter((e) => e.tab === tab[0]);
      b.textContent = `${tab[1]} ${n.filter((e) => dexKnown(e, d)).length}／${n.length}`;
    }
    if (!list) return;
    list.replaceChildren();
    for (const e of DEX.filter((x) => x.tab === dexTab)) {
      const known = dexKnown(e, d);
      const full = dexFull(e, d);
      const card = document.createElement('div');
      card.className = 'dex-card' + (known ? '' : ' unknown');
      const cv = document.createElement('canvas');
      cv.width = 40;
      cv.height = 32;
      card.appendChild(cv);
      const text = document.createElement('div');
      text.className = 'dex-text';
      const name = document.createElement('b');
      name.textContent = known ? e.name : '？？？';
      const a = document.createElement('span');
      a.textContent = known ? e.a : e.lockHint || '還沒遇到';
      text.append(name, a);
      if (known) {
        const b = document.createElement('span');
        b.className = 'dex-b' + (full ? '' : ' locked');
        b.textContent = full ? e.b : e.tab === 'smoker' ? SEEN_SMOKER : SEEN_THING;
        text.appendChild(b);
      }
      card.appendChild(text);
      list.appendChild(card);
      dexThumb(e, cv, !known);
    }
    list.scrollTop = 0;
    draw(); // 小圖是借遊戲畫面畫的，畫完把畫面畫回來
  }
  function openDex() {
    if (mode === 'dex') return;
    dexFrom = mode === 'over' || mode === 'paused' ? mode : 'title';
    setMode('dex');
    showDex();
  }
  for (const b of document.querySelectorAll('[data-dex-tab]')) {
    b.addEventListener('click', () => {
      dexTab = b.dataset.dexTab;
      showDex();
    });
  }
  function closeDex() {
    setMode(dexFrom); // 回到打開前的畫面：封面、報紙或暫停
  }
  // 圖鑑按鈕：封面、報紙（每局結束）、暫停畫面各一個
  for (const id of ['dexBtn', 'overDexBtn', 'pauseDexBtn']) {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', openDex);
  }
  const dexClose = document.getElementById('dexClose');
  if (dexClose) dexClose.addEventListener('click', closeDex);

  // ---------- 換武器（12-10）：封面和報紙上各一排三個圖示（水槍、辣椒醬、還沒決定），沒解鎖的是黑影 ----------
  const ORDER = ['water', 'chili', 'banana'];
  function weaponButtons() {
    return [...document.querySelectorAll('[data-weapon]')].filter((b) => b && b.dataset && ORDER.includes(b.dataset.weapon));
  }
  function paintPicker() {
    for (const btn of weaponButtons()) {
      const name = btn.dataset.weapon;
      const open = unlocked(name);
      btn.classList.toggle('on', name === C.weapon);
      btn.classList.toggle('locked', !open);
      const say = open ? WEAPONS[name].name : '還沒解鎖';
      if (btn.setAttribute) {
        btn.setAttribute('aria-label', say);
        btn.setAttribute('title', say);
      }
      const cv = btn.querySelector && btn.querySelector('canvas');
      const c = cv && cv.getContext && cv.getContext('2d');
      if (!c) continue;
      c.clearRect(0, 0, cv.width, cv.height);
      const icon = WEAPONS[name].icon;
      drawIcon(c, name, Math.floor((cv.width - icon[0].length) / 2), Math.floor((cv.height - icon.length) / 2), 1, open ? 1 : 0);
    }
  }
  // 換畫面上的樣子（顏色、水柱長度），不存檔
  function setLook(name) {
    CHILI = name === 'chili';
    BANANA = name === 'banana';
    Object.assign(PAL, colFor(name));
    STREAM = streamLen();
  }
  // 教學圖示範別的武器：暫時換過去，畫完換回來
  function withWeapon(name, fn) {
    const keep = C.weapon;
    C.weapon = name;
    setLook(name);
    try {
      fn();
    } finally {
      C.weapon = keep;
      setLook(keep);
    }
  }
  function useWeapon(name) {
    C.weapon = name;
    coverPick = name;
    setLook(name);
    best = readBest();
    for (const el of document.querySelectorAll('[data-best]')) el.textContent = fmt(best);
    const say = (sel, water, chili, banana) => { for (const el of document.querySelectorAll(sel)) el.textContent = CHILI ? chili : BANANA ? banana : water; };
    say('[data-verb]', '射水', '噴辣椒醬', '丟香蕉皮');
    say('[data-verb-short]', '射水', '噴醬', '丟香蕉');
    say('[data-ad]', '會噴水', '不怕辣', '不怕滑');
    paintPicker();
    lockTitle();
  }
  useWeapon(C.weapon);
  function saveWeapon() {
    try {
      localStorage.setItem(WEAPON_KEY, C.weapon);
    } catch (e) {
      /* 存不進去，下次打開又是水槍 */
    }
  }
  function pickWeapon(btn) {
    const name = btn.dataset.weapon;
    if (!unlocked(name)) {
      // 黑影：抖一下，不換
      btn.classList.remove('nope');
      if (btn.offsetWidth !== undefined) void btn.offsetWidth; // 重播抖動
      btn.classList.add('nope');
      sfx('oops');
      return;
    }
    if (name === C.weapon) return;
    useWeapon(name);
    saveWeapon();
    sfx('shoot');
  }
  for (const btn of weaponButtons()) btn.addEventListener('click', () => pickWeapon(btn));
  // 封面：無人機兩邊的 ＜ ＞，換一台無人機（換武器）。還沒解鎖的也看得到，但是黑影、不能開始
  function lockTitle() {
    const el = screens.title;
    if (el && el.classList) el.classList.toggle('locked', !unlocked(coverPick));
  }
  function coverStep(dir) {
    const i = ORDER.indexOf(coverPick);
    coverPick = ORDER[(i + dir + ORDER.length) % ORDER.length];
    if (unlocked(coverPick)) {
      useWeapon(coverPick);
      saveWeapon();
      sfx('shoot');
    } else {
      sfx('oops');
    }
    lockTitle();
    showCard();
  }
  showCard(false); // 打開時：選的是沒解鎖的才顯示（平常不擋畫面）
  for (const [id, dir] of [['wpnPrev', -1], ['wpnNext', 1]]) {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => coverStep(dir));
  }

  // ---------- 解鎖新武器（12-10）：報紙拍下去 → 黑影慢慢變成彩色 → 點一下 → 換武器的教學 → 回到報紙 ----------
  const UNLOCK_ANIM = 1600; // 毫秒：先抖一下黑影，再從左到右變成彩色
  let unlockShown = [];
  let unlockAt = 0;
  function markUnlocks(cleared) {
    const fresh = [];
    if (!unlocked('chili')) fresh.push('chili');
    if (cleared && !unlocked('banana')) fresh.push('banana');
    store(PLAYED_KEY);
    if (cleared) store(CLEARED_KEY);
    if (fresh.length) {
      paintPicker();
      lockTitle();
    }
    return fresh;
  }
  function openUnlock() {
    unlockShown = pendingUnlock;
    pendingUnlock = [];
    unlockAt = performance.now();
    const nameEl = document.querySelector('[data-unlock-name]');
    if (nameEl) nameEl.textContent = '';
    setMode('unlock');
  }
  function unlockTap() {
    const now = performance.now();
    if (now - unlockAt < UNLOCK_ANIM) {
      unlockAt = now - UNLOCK_ANIM; // 還在播：先直接變成彩色
      return;
    }
    openTut(false, WEAPON_TUT, backToPaper);
  }
  function backToPaper() {
    // 回到報紙：不要再飛一次、蓋一次章，也不用再等報紙拍下去
    const paper = document.getElementById('paper');
    if (paper && paper.classList) paper.classList.remove('fly');
    const overEl = document.getElementById('over');
    if (overEl && overEl.classList) overEl.classList.remove('slam');
    setMode('over');
    overShownAt = performance.now() - PAPER_LOCK - 1;
  }
  let unlockRevealed = false;
  function drawUnlock(now) {
    const t = (now - unlockAt) / 1000;
    const nameEl = document.querySelector('[data-unlock-name]');
    const done = t >= UNLOCK_ANIM / 1000;
    if (nameEl) nameEl.textContent = done ? unlockShown.map((n) => WEAPONS[n].name).join('、') : '';
    if (t >= 0.5 && !unlockRevealed) {
      unlockRevealed = true;
      sfx('hit');
    }
    if (t < 0.5) unlockRevealed = false;
    const cv = document.getElementById('unlockImg');
    const c = cv && cv.getContext && cv.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, cv.width, cv.height);
    const k = 3;
    const sizes = unlockShown.map((n) => WEAPONS[n].icon[0].length * k);
    const gap = 12;
    let x = Math.round((cv.width - sizes.reduce((a, v) => a + v, 0) - gap * (sizes.length - 1)) / 2);
    unlockShown.forEach((n, idx) => {
      const icon = WEAPONS[n].icon;
      const shake = t < 0.5 ? (Math.floor(t * 30) % 2 ? 1 : -1) : 0; // 黑影抖一抖
      const bob = done ? (Math.floor(t * 3) % 2) : 0; // 變好之後輕輕跳
      const y = Math.round((cv.height - icon.length * k) / 2) - bob;
      const reveal = Math.max(0, Math.min(1, (t - 0.5) / 0.7));
      drawIcon(c, n, x + shake, y, k, reveal);
      if (reveal > 0 && reveal < 1) {
        c.fillStyle = '#ffffff'; // 變色的那一條白光
        c.fillRect(x + Math.round(reveal * icon[0].length) * k, y - 2, k, icon.length * k + 4);
      }
      if (done) {
        // 四周的小星星一閃一閃
        const w = icon[0].length * k;
        const stars = [[-6, 2], [w + 3, 0], [-3, icon.length * k - 2], [w + 5, icon.length * k - 4]];
        stars.forEach(([sx, sy], i) => {
          if ((Math.floor(t * 4) + i) % 2) return;
          c.fillStyle = '#f8e040';
          c.fillRect(x + sx, y + sy - 1, 1, 3);
          c.fillRect(x + sx - 1, y + sy, 3, 1);
        });
      }
      x += sizes[idx] + gap;
    });
  }
  // 換武器的教學：一張圖，示範剛解鎖的武器；無人機兩邊標出 ＜ ＞，左下畫報紙上那排武器圖示
  // 封面的 ＜ ＞（和 index.html #title .arrow 同一個圖、同一個位置）
  const ARROW_L = ['....kk', '...kYk', '..kyyk', '.kyyyk', 'kyyyyk', '.kyyyk', '..kyyk', '...kyk', '....kk'];
  const ARROW_R = ARROW_L.map((r) => [...r].reverse().join(''));
  const ARROW_COL = { k: '#203048', y: '#f8c040', Y: '#fff0b0' };
  const ARROW_Y = 83;
  // 教學圖上的武器介紹卡（和封面的卡同一個樣子）
  function tutCard(name, x, y) {
    const icon = WEAPONS[name].icon;
    const w = 12 + icon[0].length * 2 + 64;
    rect(x, y, w, 32, '#f8f0d8');
    rect(x + 1, y + 1, w - 2, 30, '#18223a');
    drawIcon(ctx, name, x + 6, y + Math.round((32 - icon.length * 2) / 2), 2);
    const tx = x + 12 + icon[0].length * 2;
    label(WEAPONS[name].name, tx, y + 3, '#f8c040', 11);
    label('難易度', tx, y + 17, '#ffffff', 11);
    for (let i = 0; i < 3; i++) pix(ctx, STAR, {}, tx + 37 + i * 7, y + 20, i < DIFF[name] ? '#f8c040' : '#4a5470');
  }
  const WEAPON_TUT = [
    {
      title: '可以換武器了',
      text: () => ['封面：點無人機兩邊的 ＜ ＞ 換武器', '報紙上的圖示也能換，最高分分開記'],
      // 12-10 試玩：照改過的封面重畫（黃昏街景、無人機、兩邊的黃色三角形、左邊的武器介紹卡）
      draw() {
        const demo = unlockShown[unlockShown.length - 1] || C.weapon; // 圖上示範剛解鎖的武器
        const keepPick = coverPick;
        coverPick = demo;
        try {
          withWeapon(demo, () => {
            S.setAmbient(1);
            S.drawStreet(ctx, 600, S.THEMES.dusk);
            drawCoverDrone(0.4);
          });
        } finally {
          coverPick = keepPick;
        }
        pix(ctx, ARROW_L, ARROW_COL, 168, ARROW_Y);
        pix(ctx, ARROW_R, ARROW_COL, 198, ARROW_Y);
        box({ x: 166, y: 72, w: 40, h: 22 }, '#ff4040');
        tag('點 ＜ ＞ 換武器', 122, 46, '#c02020');
        tutCard(demo, 6, 74);
        // 左下角：報紙上的三個圖示
        const bw = 25;
        const x0 = 14;
        const y0 = 138;
        ORDER.forEach((n, i) => {
          const x = x0 + i * (bw + 2);
          const on = n === C.weapon;
          rect(x, y0, bw, 13, '#203048');
          rect(x + 1, y0 + 1, bw - 2, 11, !unlocked(n) ? '#a8a49a' : on ? '#f8c048' : '#f8f0d8');
          const icon = WEAPONS[n].icon;
          drawIcon(ctx, n, x + Math.floor((bw - icon[0].length) / 2), y0 + Math.floor((13 - icon.length) / 2), 1, unlocked(n) ? 1 : 0);
        });
        box({ x: x0, y: y0, w: bw * 3 + 4, h: 13 }, '#ff4040');
        tag('報紙上也能換', x0 + bw * 3 + 14, y0 - 1, '#c02020');
      },
    },
  ];
  const howBtn = document.getElementById('howBtn');
  if (howBtn) howBtn.addEventListener('click', () => openTut(false));

  setMode('title');
  // 字型載入後再開始畫（招牌和斑鳩叫聲要用）；載入失敗也照樣開始
  S.loadFont().then(() => requestAnimationFrame(frame));

  // 自動測試用：讀取目前狀態。
  window.__drone = { get bust() { return bust; }, get mode() { return mode; }, get game() { return game; }, get best() { return best; }, paper: (ending) => showPaper({ ...game, ending }), dex: openDex, dexTab: (t) => { dexTab = t; showDex(); }, draw: (g) => renderGame(g || game) }; // draw：測試時畫一張停住的畫面
})();
