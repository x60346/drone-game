'use strict';
// 遊戲規則（不碰畫面）。瀏覽器和 node 測試共用這一份。
// 座標單位是遊戲畫面的像素：240×160，左上角是 (0, 0)。
(function (root) {
  const W = 240;
  const H = 160;
  const GROUND_Y = 152; // 人行道最前面（路緣）。水彈到這裡會落地
  const LANES = [136, 144, 152]; // 三排行人的腳的位置（後、中、前），T1
  const WALK_TOP = 122; // 人行道最後面（接騎樓）
  const SKY_BOTTOM = 116; // 無人機最低只能到這裡（最後一排行人頭頂上方），C2
  const DT = 1 / 60; // 固定每一步的時間，不同螢幕更新頻率速度都一樣，K3

  // 第一版的數值，試玩後可以調整。
  const C = {
    // 12-07 第三次試玩：東西變多了，但往前飛的速度感不夠。
    // 所以畫面捲得更快（52 → 72），東西之間的距離拉開，出現的頻率差不多。
    baseScroll: 72, // 捲動速度（像素／秒）
    speedStep: 0.1, // D1：每 7.5 秒加快 10%（12-08：整局縮短一半）
    speedEvery: 7.5,
    maxSpeedMul: 2, // D1：最多 2 倍（75 秒到，每秒 144 像素）
    spacing: 1.35, // 抽菸的人、障礙物之間的距離放大幾倍（跟著捲動變快）
    droneSpeed: 110, // 捲動變快，無人機也要跟得上
    droneW: 14,
    droneH: 8,
    waterSpeed: 260,
    fireInterval: 1 / 12, // C5：每秒 12 發，前後接起來看起來像一道水柱
    waterSize: 3,
    // 武器：'water' 原本的水槍（直直飛）；'chili' 辣椒醬（12-09，會往下掉，拋物線）；
    // 'banana' 香蕉皮（12-10，不管往哪裡瞄，都從無人機正下方垂直掉下去）。封面上可以換
    weapon: 'water',
    sauceSpeed: 210, // 辣椒醬射出去的速度（像素／秒）
    sauceGravity: 260, // 往下掉的加速度（像素／秒²）
    bananaInterval: 0.3, // 香蕉皮一次丟一片，不能像水一樣連射
    bananaDrop: 30, // 剛放開時往下掉的速度（像素／秒）
    bananaGravity: 560, // 越掉越快（12-11：320→560，掉得快一點，走路的人在正上方丟也打得到）
    slipSpeed: 95, // 踩到香蕉皮的人滾出畫面的速度
    hp: 3, // H1
    invincible: 1.5, // O2
    smokerW: 8,
    smokerH: 20,
    walkSpeed: 12,
    fleeSpeed: 70,
    shield: 0.5, // 剛被打中的人擋住後面的水多久（秒），按住連射時不會一下子掃過好幾個人
    hitScore: 100, // T2
    comboWindow: 3, // A1：上一個噴中後幾秒內再噴中，連擊才接得上
    comboMax: 5, // A1：倍率最高 ×5
    // 汙染條計分（'smog'，12-08 選定）。12-13 使用者：一開始就算好這局有幾個抽菸的人（N），一開始全是煙，
    // 每噴到一個，左邊乾淨的部分長 1／N；空氣品質 ＝ 噴到 ÷ N。墜毀、被抓時沒噴到的就算沒噴到
    weaveAmp: 8, // S 型走的人在三排之間來回
    // 鳥：麻雀小、快、三隻一群；珠頸斑鳩大、慢、會叫「咕、固、菇」（對話框）
    sparrow: { w: 8, h: 6, extra: 55, wave: 3, waveSpeed: 6 },
    dove: { w: 14, h: 7, extra: 8, wave: 4, waveSpeed: 2 },
    coo: { w: 42, h: 16, extra: 0, life: 1.6, every: 1.4 }, // 「咕固菇」三個字一起出現在一個對話框，跟在斑鳩後面；講完停 every 秒再叫
    // 黑冠麻鷺：縮脖子 9 高、伸長 17 高。12-09 試玩：改成無人機靠近（前後 near 像素內）才伸長，平常縮著
    heron: { down: 9, up: 17, near: 30 },
    lightTop: 70, // 紅綠燈都一樣高；只有燈箱會撞，柱子不會
    treeTop: [50, 100], // 行道樹有高有低（再高會和鳥群一起把路堵住，O4）
    // T5：紅綠燈附近的抽菸的人，紅燈停下來等，綠燈走比較快
    signalPeriod: 3, // 綠燈 3 秒、紅燈 3 秒輪流
    signalNear: 40, // 紅綠燈左右多遠算「附近」
    greenHurry: 2.5, // 綠燈時走路速度變幾倍
    // 第二階段（P1～P4）
    penalty: 50, // P1：噴到不抽菸的路人扣幾分（最低 0 分）
    ring: { w: 8, h: 6, rise: 30, first: [0.3, 0.9], every: [1.6, 2.4], retry: 0.3, top: 40 }, // P2：煙圈大小、往上飄的速度、進畫面後多久吐第一個、之後多久吐一次、被擋住時多久再試、飄到多高散掉
    seatH: 14, // 坐著下棋的阿公
    phone: { every: [3, 5], stop: 1.2 }, // 上班族走一走停下來看手機
    sniff: { every: [3, 5], stop: 1.5 }, // 狗走一走停下來聞
    cheer: { chance: 0.5, time: 1.4 }, // 留友看：噴中排隊、圍爐的抽菸的人，同一組的路人有一半機會喊「留友看」
    smellRange: 50, // 學生離抽菸的人多近會聞到煙味
    studentRush: 3, // 學生聞到煙味時走路速度變幾倍
    // 第三階段（N、R）
    phase: { dusk: 30, night: 60, blend: 5 },
    noCraneBefore: 3, // 天黑前幾秒開始就不放吊車（放出來的會一路捲到天黑） // N1：幾秒開始轉黃昏、夜晚，用幾秒慢慢變色（12-08：30 秒就換階段）
    // N4（12-08）：夜鷺。站在路邊像企鵝，路人喊「企鵝！」之後起飛，飛起來才會撞到無人機
    // 12-09 試玩：原本站不到半秒就飛走；改成 x 90～140、1 秒後，又變成還沒飛就捲出畫面。
    // 第二版：x 130～175 喊、0.6 秒後飛，往右上飛。12-09 試玩：往右飛和畫面捲動差不多快，無人機在左邊根本撞不到
    // 第三版：垂直往上飛（跟著街道一起往左捲），會從無人機前面升起來；喊的位置往右移，飛起來時還在畫面中間
    nheron: { w: 14, h: 6, standW: 12, standH: 13, shoutX: [170, 200], takeoff: 0.6, rise: 70, clear: 4 },
    deliverySpeed: 200, // 外送機車（12-08）：從後面（左邊）騎上來，比捲動最快時還快
    preview: 0.25, // 12-09：黃昏有時先出現夜晚的鹹酥雞攤、火鍋（抽菸的人仍在好噴的位置），晚上才不會突然看不懂
    bikerSpeed: 30, // 8+9 飆車族：12-09 試玩改成從前面（右邊）迎面騎過來；再加上捲動，衝得比路人快很多，但還來得及噴
    bananaGap: 30, // 12-10：香蕉皮局，抽菸的人左邊 30 以內不放樹、燈、吊車、招牌（香蕉皮從無人機正下方掉，落地前地面還會往左捲一點，那裡有障礙物會被擋住；20 以下會有人噴不到）
    poleGap: 60, // 12-09：樹幹、燈桿左右各 60 以內只能有一邊有抽菸的人（噴一個、躲過、再噴另一個來不及）
    jogSpeed: 45, // 夜跑的人跑步速度（走路是 12）
    // 第四階段（E）：遊戲會結束
    clearAt: 90, // E1：撐到第 90 秒（夜晚結束）就通關（12-08：原本 180，縮短一半）
    denseAt: 90, // D2：第幾秒人和障礙物最密（跟著一局的長度）
    crashKick: 110, // H2：最後一撞往上彈的速度（像素／秒）
    dawn: { light: 2.2, fly: 1.8 }, // 12-11 通關：天色先慢慢變亮（light 秒，無人機停在原地），再迎著太陽飛走（fly 秒）
    bustScene: 5, // E2：被抓後播「拉遠到房間、警察破門」動畫的秒數，播完才出現報紙
    bustLimit: 6, // E2：噴錯幾個路人會被警察抓
    hpBonus: 300, // E1：通關時每剩一格血加幾分
  };
  const BIRD_TYPES = ['sparrow', 'dove', 'coo', 'nheron'];
  const COO_TEXT = '咕固菇'; // 斑鳩一組三聲，一起出現
  // 招牌店名：虛構，不用真實品牌
  const SIGN_TEXTS = ['牙醫', '當舖', '小吃', '按摩', '刻印', '診所', '自助餐', '補習班', '鹹酥雞', '夾娃娃', '眼鏡', '藥局'];
  const SIGN_W = 14;
  const signH = (text) => [...text].length * 12 + 3;

  function makeRandom(seed) {
    let a = seed >>> 0;
    return function random() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, f) => a + (b - a) * f;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // 紅綠燈：開局先綠燈，之後每 3 秒換一次（所有紅綠燈同步）
  function signalGreen(time) {
    return Math.floor(time / C.signalPeriod) % 2 === 0;
  }

  function speedMul(time) {
    return Math.min(C.maxSpeedMul, 1 + C.speedStep * Math.floor(time / C.speedEvery));
  }
  // N1：現在是哪個時段。開始轉換的那一刻就算新的時段（出現的人、鳥跟著換），顏色再用 blend 秒慢慢變
  function phaseAt(time) {
    return time < C.phase.dusk ? 'day' : time < C.phase.night ? 'dusk' : 'night';
  }
  // 畫面用：從哪個時段的顏色變到哪個，變了多少（0～1）
  function phaseMix(time) {
    const t = (start) => Math.min(1, Math.max(0, (time - start) / C.phase.blend));
    if (time < C.phase.night) return { from: 'day', to: 'dusk', t: t(C.phase.dusk) };
    return { from: 'dusk', to: 'night', t: t(C.phase.night) };
  }

  // 0 到 1：越後面東西越多，D2。3 分鐘到最密。
  function density(time) {
    return Math.min(1, time / C.denseAt);
  }

  // A1：連擊倍率
  function comboMul(s) {
    if (s.scoring !== 'combo') return 1;
    return Math.min(C.comboMax, Math.max(1, s.combo.count));
  }
  // 百分比計分：0～100 的整數
  // 'smog'：空氣品質 ＝ 100 － 汙染
  // 'fixed'：每局出現同一批人，噴熄 ÷ 這一關全部的抽菸的人（12-08：噴錯人不扣，6 個就被抓）
  function percent(s) {
    if (s.scoring === 'smog') return Math.max(0, Math.min(100, Math.floor(100 - s.smog + 1e-9))); // 空氣品質 ＝ 噴到 ÷ 這一局的人數（1e-9：小數誤差）
    if (s.scoring !== 'fixed') return null;
    return Math.max(0, Math.min(100, Math.floor((s.stats.hit / Math.max(1, s.total, s.stats.seen)) * 100)));
  }
  // 汙染條：每一步更新
  // 這一局抽菸的人總數 N（還沒算好的話，用目前走進畫面的人數）
  function smokerTotal(s) {
    return Math.max(1, s.total, s.shownN || 0);
  }
  // 12-13：開局先算這一局會有幾個抽菸的人走進畫面：同一個 seed、不操作，跑到通關。
  // 出現什麼人只看 s.random 和捲動，和玩家怎麼玩無關（測試有比對），所以這就是這一局的人數
  function planTotal(seed) {
    const t = createGame(seed, { scoring: 'smog' });
    t.hp = Infinity;
    const none = { up: false, down: false, left: false, right: false, fire: false, aimX: 0, aimY: 0 };
    while (t.mode === 'play') step(t, none);
    return t.shownN;
  }
  function stepSmog(s) {
    if (s.scoring !== 'smog') return;
    if (s.mode === 'play') {
      // 跑掉的人（沒噴到、離開畫面）只用來讓畫面變灰，不影響分數
      for (const p of s.smokers) {
        const out = p.x >= W || p.x + (p.w || C.smokerW) <= 0;
        if (!out && !p.shown) {
          p.shown = true; // 進過畫面
          s.shownN += 1;
        } else if (out && p.shown && !p.missed && p.state === 'smoking') {
          p.missed = true; // 跑掉了
          s.missedN += 1;
          s.events.push('missed');
        }
      }
      s.smog = Math.max(0, 100 * (1 - s.stats.hit / smokerTotal(s)));
    }
  }
  // 留友看（12-08）：同一組還站在原地、沒被噴到的路人，有機會喊一聲，頭上冒出讚或愛心
  function cheer(s, p) {
    if (!p.group) return;
    const mates = s.walkers.filter((q) => q.group === p.group && q.state === 'ok' && q.x > 0 && q.x < W);
    if (!mates.length || s.actRandom() >= C.cheer.chance) return;
    const q = mates[Math.floor(s.actRandom() * mates.length)];
    q.cheer = C.cheer.time;
    q.cheerIcon = s.actRandom() < 0.5 ? 'like' : 'heart';
    s.events.push('cheer');
  }
  function breakCombo(s) {
    if (s.combo.count >= 2) s.events.push('comboBreak');
    s.combo.count = 0;
    s.combo.timer = 0;
  }

  // opts.scoring：計分方式（測試用，之後選定一種）'flat' 每個 100｜'combo' 連擊倍率｜'pct' 淨化率×完成度｜'fixed' 固定關卡百分比
  function createGame(seed = Date.now(), opts = {}) {
    const s = {
      random: makeRandom(seed), // 出現什麼人、什麼障礙物（只用在出現的時候，所以同一個 seed 每局出現的東西一樣）
      actRandom: makeRandom((seed ^ 0x5bd1e995) >>> 0), // 人的小動作（看手機、吐煙圈、狗停下來聞），和出現的東西分開
      scoring: opts.scoring || 'flat',
      total: opts.total || 0, // 'fixed'、'smog'：這一局總共會出現幾個抽菸的人（smog 用 opts.plan 先算好）
      smog: 100, // 'smog'：空氣汙染 0～100，一開始全是煙
      shownN: 0, // 'smog'：已經走進畫面的抽菸的人
      missedN: 0, // 'smog'：沒噴到、跑出畫面的抽菸的人
      mode: 'play', // play → falling → over
      time: 0,
      score: 0,
      hp: C.hp,
      inv: 0,
      drone: { x: 40, y: 50, vy: 0 },
      cooldown: 0,
      waters: [],
      smokers: [],
      walkers: [], // 不抽菸的路人（P1）
      groups: 0, // 已經出現過幾組人（排隊、圍爐）
      props: [], // 場景裡不會撞的東西：棋桌、公車站牌（P4）
      obstacles: [],
      splashes: [],
      popups: [],
      scrollX: 0,
      nextSmokerAt: 60, // 用捲動距離決定下一個出現的位置
      nextObstacleAt: 200,
      nextBirdIn: 3, // 鳥用時間決定
      overTimer: 0,
      stats: { seen: 0, hit: 0, oops: 0, maxCombo: 0 }, // E4：出現過幾個抽菸的人、噴中幾個、噴錯幾個；A3：最高連擊
      dexSeen: {}, // 12-16 圖鑑：這一局出現在畫面上過的（人、鳥、障礙物），名字見 dexId
      dexHit: {}, // 12-16 圖鑑：這一局噴中的抽菸的人、撞到的鳥和障礙物
      combo: { count: 0, timer: 0 }, // A1：連擊數、還剩幾秒接得上
      ending: null, // E3：怎麼結束的 { kind: 'clear' | 'busted' | 'crash', cause }
      bonus: 0, // 通關時剩下的血換成的分數
      lastHit: null, // 最後一次撞到什麼（墜毀結局用）
      events: [], // 給畫面用（例如 'hit'、'hurt'、'crash'），畫面讀完自己清掉
    };
    if (opts.plan && s.scoring === 'smog') s.total = planTotal(seed); // 12-13：開局先算好這一局有幾個抽菸的人
    return s;
  }

  function droneBox(d) {
    // 判定範圍比外觀小一點，擦邊不算撞到。
    return { x: d.x + 2, y: d.y + 1, w: C.droneW - 4, h: C.droneH - 2 };
  }

  // 人的判定範圍（抽菸的人和路人都一樣）；蹲著、坐著的人比較矮
  function smokerBox(p) {
    return { x: p.x, y: p.y, w: p.w || C.smokerW, h: p.h || C.smokerH };
  }

  // 黑冠麻鷺現在是不是伸長脖子
  function heronUp(o) {
    return !!o.up;
  }
  // 無人機在麻鷺前後 near 像素內 → 伸長脖子（每一步更新）
  function heronNear(o, d) {
    const hx = o.x - 2; // 麻鷺左邊（寬 8）
    return d.x + C.droneW > hx - C.heron.near && d.x < hx + 8 + C.heron.near;
  }

  // 障礙物由幾個方塊組成，回傳畫面上的實際位置。
  function obstacleRects(o) {
    if (o.type === 'ring') return [{ x: o.x, y: o.y, w: C.ring.w, h: C.ring.h }];
    if (o.type === 'coo') {
      // 對話框開始變淡（剩 0.5 秒）就不會撞；尾巴也算（畫面上看得到的都會撞）
      if (o.life < 0.5) return [];
      return [{ x: o.x, y: o.y, w: C.coo.w, h: C.coo.h }, { x: o.x - 2, y: o.y + 13, w: 5, h: 3 }];
    }
    if (o.type === 'nheron') return o.state === 'fly' ? [{ x: o.x, y: o.y, w: C.nheron.w, h: C.nheron.h }] : []; // 站著的時候在地上，撞不到
    if (BIRD_TYPES.includes(o.type)) return [{ x: o.x, y: o.y, w: C[o.type].w, h: C[o.type].h }];
    if (o.type === 'tree' && o.heron) {
      // 麻鷺伸長脖子時變高，判定跟著變
      const h = heronUp(o) ? C.heron.up : C.heron.down;
      return o.parts.map((p) => (p.heron ? { x: o.x + p.dx, y: o.top - h, w: p.w, h } : { x: o.x + p.dx, y: p.dy, w: p.w, h: p.h }));
    }
    if (o.type === 'crane') {
      // 鋼梁左右晃；鋼索從畫面頂端（不動）斜斜接到鋼梁中間。
      // 鋼索切成每 4 像素一段；畫面直接照這些方塊畫（sprites.js 的 drawCrane），看到的就是會撞的。
      const sway = Math.round(Math.sin(o.age * 1.6) * 3);
      const beamY = o.bottom - 5;
      const rects = [
        { x: o.x - 10 + sway, y: beamY, w: 22, h: 5 }, // 第一個一定是鋼梁
        { x: o.x + sway - 1, y: beamY - 3, w: 3, h: 3 }, // 吊鉤（鋼索和鋼梁的接頭）
      ];
      for (let y = 0; y < beamY; y += 4) {
        const h = Math.min(4, beamY - y);
        rects.push({ x: o.x + Math.round((sway * (y + h / 2)) / beamY), y, w: 2, h });
      }
      return rects;
    }
    return o.parts.map((p) => ({ x: o.x + p.dx, y: p.dy, w: p.w, h: p.h }));
  }

  // 下面擋：紅綠燈（只有燈箱，可以從燈箱下面鑽過去）、行道樹（整棵，頂端 42～96）。
  // 上面擋：吊車、招牌（最低 30～60）。
  function makeObstacle(type, r) {
    if (type === 'light') {
      const top = C.lightTop;
      return { type, top, parts: [
        { dx: -2, dy: top, w: 8, h: 14 }, // 車用燈箱
        { dx: 4, dy: top + 18, w: 8, h: 10 }, // 行人燈箱（小綠人）
      ] };
    }
    if (type === 'tree') {
      const [lo, hi] = C.treeTop;
      const top = Math.round(lo + r() * (hi - lo));
      const heron = r() < 0.4; // 有時候樹頂站著黑冠麻鷺
      const parts = [
        { dx: -5, dy: top, w: 14, h: 16 }, // 樹冠（上下窄）
        { dx: -7, dy: top + 3, w: 18, h: 10 }, // 樹冠（中間寬），和畫出來的形狀一樣
        { dx: 0, dy: top + 16, w: 4, h: GROUND_Y - top - 16 }, // 樹幹
      ];
      if (heron) parts.push({ dx: -2, dy: top - C.heron.down, w: 8, h: C.heron.down, heron: true });
      return { type, top, heron, parts };
    }
    const bottom = Math.round(30 + r() * 30);
    if (type === 'crane') {
      return { type, bottom }; // 鋼梁和鋼索的位置會晃，在 obstacleRects 裡算
    }
    // sign：大樓外牆上一串疊起來的直立招牌，從最低那塊往上排到畫面頂端。
    // 大樓本身是背景，不會撞；只有招牌會撞。招牌之間只留 2 像素，飛不過去。
    const signs = [];
    let y = bottom;
    for (;;) {
      const text = SIGN_TEXTS[Math.floor(r() * SIGN_TEXTS.length)];
      const h = signH(text);
      signs.push({ text, style: Math.floor(r() * 5), y: y - h, h });
      if (y - h <= 0) break; // 最上面那塊要頂到畫面外
      y -= h + 2;
    }
    return { type, bottom, signs, parts: signs.map((s) => ({ dx: 0, dy: s.y, w: SIGN_W, h: s.h })) };
  }
  const OBSTACLE_TYPES = ['light', 'tree', 'crane', 'sign'];

  const between = (r, [lo, hi]) => lo + r() * (hi - lo);

  // 抽菸的人。每一種外型有自己的動作（P3）：
  // 0 上班族：邊走邊滑手機，會停下來看；1 工地師傅（12-09 拿掉，不再出現）；2 藍白拖阿伯：站著吐煙圈；3 騎樓下的年輕人：走 S 型
  const SMOKER_MOVES = ['walk', 'stand', 'stand', 'weave', 'ride']; // 4：8+9 飆車族（夜晚，騎改裝機車從前面迎面衝過來）
  function addSmoker(s, look, x, lane, opts = {}) {
    const r = s.random;
    const move = opts.move || SMOKER_MOVES[look];
    const h = look === 4 ? 14 : C.smokerH;
    const p = {
      kind: 'smoker', x, y: LANES[lane] - h, h, lane, move, look,
      w: look === 4 ? 16 : undefined,
      walk: move === 'stand' ? 0 : opts.walk || (r() < 0.5 ? -1 : 1),
      face: opts.face || 0, // 站著的人面向哪邊（1 右；預設面向左）
      group: opts.group || 0, // 同一組（排隊、圍爐）的人同一個號碼；0 是自己一個
      state: 'smoking', // smoking → fleeing（半透明，不能再被打中，T3）
      age: r() * 10,
      phoneIn: between(r, C.phone.every), phone: 0,
      ringIn: between(r, C.ring.first), // 進到畫面裡才開始倒數
    };
    s.smokers.push(p);
    // 12-09：記下出現的位置（飆車族往左衝，往前多算一段），給樹、紅綠燈兩邊不同時有人的規則用
    const g = s.scrollX + x;
    (s.marks || (s.marks = [])).push({ a: g - (move === 'ride' ? 60 : 0), b: g + (p.w || 8) });
    s.marks = s.marks.filter((m) => m.b > s.scrollX - 120);
    return p;
  }

  // 不抽菸的路人（P1、P3）：student 放學的學生、dog 遛狗的人、queue 等公車的人、chess 下象棋的阿公
  function addWalker(s, kind, x, lane, opts = {}) {
    const r = s.random;
    const h = kind === 'chess' ? C.seatH : kind === 'delivery' ? 14 : C.smokerH;
    const p = {
      kind, x, y: LANES[lane] - h, h, lane,
      w: kind === 'delivery' ? 16 : undefined, // 外送機車比人寬
      walk: opts.walk || 0,
      face: opts.face || 0, // 坐著、站著的人面向哪邊（1 右、-1 左）
      group: opts.group || 0,
      state: 'ok', // ok → wet（被噴到，停在原地滴水，不能再被噴到）
      age: r() * 10,
      sniffIn: between(r, C.sniff.every), sniff: 0,
      look: Math.floor(r() * 3), // 同一種人有幾種配色
    };
    s.walkers.push(p);
    return p;
  }

  // N3：每個時段出現的人不一樣。[場景, 機率]；lone 是一個抽菸的人，從 LONE_LOOKS 挑樣子
  // 12-08 試玩：時段要有難度差異。白天只有一個一個出現的人；黃昏開始有站在一起的（抽菸的人在最左邊，比較好噴）；
  // 夜晚抽菸的人可能在中間或右邊（要先飛過左邊的人才噴得到）
  const SCENES = {
    // 外送機車 12-08 試玩：太多了，降到 4%
    day: [['lone', 0.64], ['dog', 0.16], ['student', 0.16], ['delivery', 0.04]],
    // 12-09：黃昏零散先出現夜晚的人（飆車族、夜跑、騎樓兩個年輕人），各 3%，從 lone 和 dog 扣
    dusk: [['lone', 0.39], ['students', 0.24], ['dog', 0.08], ['bus', 0.16], ['delivery', 0.04], ['biker', 0.03], ['jogger', 0.03], ['pair', 0.03]],
    night: [['lone', 0.36], ['pair', 0.12], ['biker', 0.1], ['jogger', 0.14], ['dog', 0.06], ['bus', 0.14], ['delivery', 0.04]], // 夜晚的 bus 是鹹酥雞攤
  };
  // 樣子：0 上班族、1（工地師傅，已拿掉）、2 藍白拖阿伯、3 騎樓下的年輕人（只在夜晚）
  // 12-09 試玩：工地師傅拿掉（原本為了難度做的，但實際沒什麼差別），1 號不再出現
  const LONE_LOOKS = { day: [0, 2], dusk: [0, 0, 0, 2, 2, 2, 3], night: [3, 3, 0, 2] };
  function pick(r, table) {
    let k = r();
    for (const [name, w] of table) {
      if (k < w) return name;
      k -= w;
    }
    return table[table.length - 1][0];
  }

  // 12-09 試玩：樹下、紅綠燈下不要兩邊同時有抽菸的人——玩家要噴一個、躲過樹或燈、再噴另一個，來不及。
  // 樹幹、燈桿（x＋2）左右各 C.poleGap 以內，只能有一邊有還在抽菸的人。
  const POLES = ['tree', 'light'];
  const POLE_NEAR = 12; // 離樹幹、燈桿這麼近就算兩邊都有（人會邊走邊偏）
  // 用「抽菸的人出現時在街上的位置」（s.marks，街道座標＝捲動距離＋畫面 x）來看，不看現在有沒有被噴到：
  // 同一個 seed 不管玩家怎麼玩，出現的人和障礙物都一樣（固定關卡）
  const smokingSides = (s, px) => {
    const g = s.scrollX + px;
    let left = false;
    let right = false;
    for (const m of s.marks || []) {
      if (m.b < g - POLE_NEAR) left = left || g - m.b < C.poleGap;
      else if (m.a > g + POLE_NEAR) right = right || m.a - g < C.poleGap;
      else left = right = true; // 就在樹幹、燈桿旁邊（走一走就會到另一邊；往左衝的飆車族也算）
    }
    return { left, right };
  };
  const poleBothSides = (s, px) => {
    const k = smokingSides(s, px);
    return k.left && k.right;
  };
  // 新的抽菸的人會站在 a～b：會不會和某根樹幹／燈桿另一邊的人撞在一起
  // two：新出現的是兩個抽菸的人站在一起（騎樓的兩個年輕人），不能一個在樹幹、燈桿這邊、一個在那邊
  function poleClash(s, a, b, two) {
    for (const o of s.obstacles) {
      if (!POLES.includes(o.type)) continue;
      const px = o.x + 2;
      if (b < px - C.poleGap || a > px + C.poleGap) continue;
      if (two && a - POLE_NEAR < px && b + POLE_NEAR > px) return true;
      const k = smokingSides(s, px);
      if ((b + POLE_NEAR > px && k.left) || (a - POLE_NEAR < px && k.right)) return true;
    }
    return false;
  }
  // 12-10 香蕉皮局：抽菸的人（a～b，畫面 x）和固定障礙物不能太近。
  // 香蕉皮從無人機正下方垂直掉，掉的時候地面往左捲，所以要在他「左上方」丟；那一帶有障礙物就丟不到
  const FIXED = ['light', 'tree', 'crane', 'sign'];
  const obstacleSpan = (o) => {
    const rs = obstacleRects(o);
    return [Math.min(...rs.map((q) => q.x)), Math.max(...rs.map((q) => q.x + q.w))];
  };
  const bananaBlocked = (a, b, l, r) => C.weapon === 'banana' && l < b + 8 && r > a - C.bananaGap;
  function bananaClash(s, a, b) {
    return s.obstacles.some((o) => FIXED.includes(o.type) && bananaBlocked(a, b, ...obstacleSpan(o)));
  }
  function bananaClashObstacle(s, o) {
    const [l, r] = obstacleSpan(o);
    return (s.marks || []).some((m) => bananaBlocked(m.a - s.scrollX, m.b - s.scrollX, l, r));
  }
  // 每一種場景裡抽菸的人會在哪裡（相對於生出來的位置 W＋4）；飆車族往左衝得快，往前多算一段
  const SMOKER_SPAN = { lone: [0, 8], biker: [-60, 16], pair: [0, 20, true], bus: [0, 80] };

  // 下一批人：一個抽菸的人，或一個場景（P4）
  function spawnSmoker(s) {
    const r = s.random;
    const phase = phaseAt(s.time);
    const scene = s.waitScene || pick(r, SCENES[phase]);
    s.waitScene = null;
    const span = SMOKER_SPAN[scene];
    if (span && bananaClash(s, W + 4 + span[0], W + 4 + span[1])) {
      // 12-10 香蕉皮局：等障礙物過去，同一批人晚一點出現（不重抽，不然沒抽菸的路人一直插隊）
      s.waitScene = scene;
      s.nextSmokerAt = s.scrollX + 16;
      return;
    }
    if (span && poleClash(s, W + 4 + span[0], W + 4 + span[1], span[2])) {
      s.nextSmokerAt = s.scrollX + 16; // 等樹、紅綠燈另一邊的人過去再放
      return;
    }
    let width = 0;
    if (scene === 'lone') {
      const looks = LONE_LOOKS[phase];
      addSmoker(s, looks[Math.floor(r() * looks.length)], W + 4, Math.floor(r() * 3));
    } else if (scene === 'students') {
      // 放學：學生兩三個一起走
      const n = r() < 0.5 ? 2 : 3;
      const walk = r() < 0.6 ? -1 : 1;
      const lane = 1 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) addWalker(s, 'student', W + 4 + i * 11, i % 2 ? lane - 1 : lane, { walk });
      width = n * 11;
    } else if (scene === 'biker') {
      // 夜晚：8+9 飆車族騎改裝機車，邊騎邊抽菸，從前面（右邊）迎面衝過來（12-09，原本從後面）
      addSmoker(s, 4, W + 4, 2, { move: 'ride', walk: -1 });
    } else if (scene === 'delivery') {
      // 外送機車：從後面（畫面左邊外面）騎上來，穿過人群。綠色或粉紅色，不畫品牌（12-08）
      addWalker(s, 'delivery', -22, 2, { walk: 1 }).look = r() < 0.5 ? 0 : 1;
    } else if (scene === 'student') {
      // 白天：一個學生自己走
      addWalker(s, 'student', W + 4, Math.floor(r() * 3), { walk: r() < 0.6 ? -1 : 1 });
      width = 10;
    } else if (scene === 'dog') {
      // 遛狗
      addWalker(s, 'dog', W + 4, Math.floor(r() * 3), { walk: r() < 0.5 ? -1 : 1 });
      width = 16;
    } else if (scene === 'pair') {
      // 夜晚：騎樓下兩個年輕人站在一起抽菸聊天
      addSmoker(s, 3, W + 4, 0, { move: 'stand', face: 1 }); // 面對面
      addSmoker(s, 3, W + 14, 0, { move: 'stand' });
      width = 20;
    } else if (scene === 'jogger') {
      // 夜晚：夜跑的人跑很快，會從人群中穿過去
      addWalker(s, 'jogger', W + 4, Math.floor(r() * 3), { walk: r() < 0.5 ? -1 : 1 });
      width = 10;
    } else {
      // 公車站排隊（夜晚是鹹酥雞攤排隊）：其中一個在抽菸
      const night = phase === 'night' || r() < C.preview; // 黃昏有時也是鹹酥雞攤（抽菸的仍在最左邊）
      s.props.push({ type: night ? 'stall' : 'bus', x: W + 4 });
      const start = night ? 42 : 12; // 鹹酥雞攤比站牌寬
      const n = 3;
      const who = phase === 'dusk' ? 0 : 1 + Math.floor(r() * (n - 1)); // 黃昏抽菸的人在最左邊；夜晚在中間或右邊
      const group = ++s.groups;
      for (let i = 0; i < n; i++) {
        const x = W + start + i * 11;
        if (i === who) addSmoker(s, 0, x, 1, { move: 'stand', group });
        else addWalker(s, 'queue', x, 1, { face: -1, group });
      }
      width = start + n * 11;
    }
    const f = density(s.time);
    s.nextSmokerAt = s.scrollX + width + (lerp(110, 45, f) + r() * lerp(70, 40, f)) * C.spacing;
  }

  // 樹下下象棋（P4）：兩個阿公下棋，後面蹲著一個抽菸的人在看
  // 黃昏在樹幹左邊（比較好噴）；夜晚在樹幹右邊（要先飛過樹再往回噴，最難，12-08 試玩）
  const CHESS_LEFT_SHIFT = 36; // 在左邊時，整棵樹往右挪，人才不會一出來就在畫面裡
  function addChessScene(s, tree, side, hotpot) {
    // 右邊的位置；左邊時以樹幹為中心左右對稱：x' = 樹幹 + 4 －（x － 樹幹）－ 寬
    const at = (dx, w) => (side === 'left' ? tree.x + 4 - dx - w : tree.x + dx);
    const face = (f) => (side === 'left' ? -f : f);
    s.props.push({ type: hotpot ? 'hotpot' : 'chess', x: at(16, 12) }); // 夜晚改成圍著火鍋（裡面有高麗菜煮蛋）
    const group = ++s.groups;
    addWalker(s, 'chess', at(7, 8), 1, { face: face(1), group });
    addWalker(s, 'chess', at(28, 8), 1, { face: face(-1), group });
    // 看棋的人是站著的上班族（12-09 工地師傅拿掉）：藍白拖阿伯在樹旁邊不能吐煙圈（O4），放他在這裡會一直不吐（12-07 試玩）
    // 火鍋（夜晚）：抽菸的人蹲在最右邊，才不會擋住鍋子（也是最難噴的位置）
    // 黃昏的火鍋在樹左邊：抽菸的人蹲在最左邊（離樹最遠，好噴）
    addSmoker(s, 0, hotpot ? at(36, 8) : at(18, 8), 0, { move: 'stand', group });
  }

  function spawnObstacle(s) {
    const r = s.random;
    let type = OBSTACLE_TYPES[Math.min(3, Math.floor(r() * 4))];
    // 12-09 試玩：晚上吊車黑黑的完全看不到 → 快天黑時就不放吊車，改放會發光的招牌
    if (type === 'crane' && s.time >= C.phase.night - C.noCraneBefore) type = 'sign';
    const o = { ...makeObstacle(type, r), x: W + 14, age: r() * 6 };
    if ((POLES.includes(type) && poleBothSides(s, o.x + 2)) || bananaClashObstacle(s, o)) {
      // 12-09：樹、紅綠燈會落在兩個抽菸的人中間 → 晚一點再放
      s.nextObstacleAt = s.scrollX + 16;
      return;
    }
    s.obstacles.push(o);
    const phase = phaseAt(s.time);
    let shift = 0;
    // 12-10 香蕉皮局：一律在樹的左邊（右邊的人要從樹上方丟，會被樹擋住）
    const side = phase === 'dusk' || C.weapon === 'banana' ? 'left' : 'right';
    // 12-09：另一邊已經有抽菸的人時不下棋（看棋的人也是目標）
    const chessOk = () => !poleClash(s, side === 'left' ? o.x + CHESS_LEFT_SHIFT - 22 : o.x + 18, side === 'left' ? o.x + CHESS_LEFT_SHIFT - 14 : o.x + 44); // 看棋的人站的地方
    if (type === 'tree' && phase !== 'day' && r() < 0.4 && chessOk()) {
      // 白天沒有；黃昏在樹的左邊下棋、夜晚在右邊圍爐吃火鍋
      if (side === 'left') {
        shift = CHESS_LEFT_SHIFT;
        o.x += shift;
      }
      addChessScene(s, o, side, side === 'right' || r() < C.preview);
    }
    // O4：兩個固定障礙物之間至少 80 像素，一定有時間上下閃。
    const f = density(s.time);
    s.nextObstacleAt = s.scrollX + shift + (lerp(140, 80, f) + r() * lerp(70, 50, f)) * C.spacing;
  }

  const BIRDS_BY_PHASE = {
    day: [['sparrow', 0.55], ['dove', 0.45]],
    dusk: [['sparrow', 0.45], ['dove', 0.43], ['nheron', 0.12]], // 12-08：黃昏不要蝙蝠；12-09：夜鷺零散先出現
    night: [['nheron', 1]], // 12-08：蝙蝠都拿掉，夜晚是夜鷺
  };
  function spawnBird(s) {
    const r = s.random;
    const f = density(s.time);
    s.nextBirdIn = (lerp(3.5, 1.2, f) + r() * 1.5) * (phaseAt(s.time) === 'night' ? 2 : 1); // 夜鷺帶著一個路人，少一點
    // 右邊剛出現的鳥還很近時先不放，避免疊在一起擋住路。
    if (s.obstacles.some((o) => BIRD_TYPES.includes(o.type) && o.x > W - 60)) return;
    // N4：白天、黃昏麻雀和斑鳩；夜晚是夜鷺
    const kind = pick(r, BIRDS_BY_PHASE[phaseAt(s.time)]);
    if (kind === 'nheron') {
      // 夜鷺站在路邊（前排前面），旁邊一個路人；夜鷺走到畫面中間附近時，路人喊「企鵝！」，夜鷺被嚇飛
      const N = C.nheron;
      s.obstacles.push({ type: 'nheron', state: 'stand', x: W + 4, y: GROUND_Y - N.standH + 2, age: r() * 6,
        shoutX: between(r, N.shoutX) });
      addWalker(s, 'queue', W + 4 + 16, 2, { face: 0 }); // 喊的人站在夜鷺右邊，面向左
    } else if (kind === 'sparrow') {
      // 麻雀：三隻一群，排成斜斜的一列
      // 高度範圍：鳥群上面或下面一定留得出空隙，不會和樹、招牌一起把路堵住（O4）
      const baseY = 26 + r() * 58;
      for (let i = 0; i < 3; i++) {
        const y = baseY + (i - 1) * 9;
        s.obstacles.push({ type: 'sparrow', x: W + 4 + i * 12, y, baseY: y, age: i * 0.7 });
      }
    } else {
      const baseY = 23 + r() * 64; // 連同對話框的高度，理由同麻雀
      s.obstacles.push({ type: 'dove', x: W + 4, y: baseY, baseY, age: r() * 6, cooIn: 0.3, cooCount: 0 });
    }
  }

  function updateBird(s, o, scroll) {
    if (o.type === 'nheron') return updateNightHeron(s, o, scroll);
    const B = C[o.type];
    o.age += DT;
    o.x -= (scroll + B.extra) * DT;
    if (o.type === 'coo') {
      o.life -= DT;
      // 跟著斑鳩走，在斑鳩後面同一高度（不疊在上面，免得和斑鳩一起把路堵住，O4）
      if (o.owner && s.obstacles.includes(o.owner)) {
        o.x = o.owner.x + C.dove.w + 2;
        o.y = o.owner.y - 5;
      }
      // 對話框飄到紅綠燈、樹、吊車、招牌旁邊時提早收起來（O4）
      if (o.life > 0.25 && s.obstacles.some((q) => OBSTACLE_TYPES.includes(q.type) &&
        obstacleRects(q).some((r) => r.x < o.x + C.coo.w && o.x < r.x + r.w))) o.life = 0.25;
      return;
    }
    o.y = o.baseY + Math.sin(o.age * B.waveSpeed) * B.wave;
    if (o.type === 'dove' && o.x < W - 10 && o.x > 20) {
      // 珠頸斑鳩邊飛邊叫「咕固菇」，三個字一起出現在對話框裡；對話框會擋住無人機
      o.cooIn -= DT;
      if (o.cooIn <= 0) {
        // 對話框很寬，旁邊有紅綠燈、樹、吊車、招牌時先不叫，免得一起把路堵住（O4），等一下再試
        const bx = o.x + C.dove.w + 2;
        const crowded = s.obstacles.some((q) => OBSTACLE_TYPES.includes(q.type) &&
          obstacleRects(q).some((r) => r.x < bx + C.coo.w + 8 && bx - 24 < r.x + r.w));
        if (crowded) {
          o.cooIn = 0.2;
        } else {
          s.obstacles.push({ type: 'coo', x: bx, y: o.y - 5, life: C.coo.life, age: 0, text: COO_TEXT, owner: o });
          o.cooCount += 1;
          o.cooIn = C.coo.life + C.coo.every;
        }
      }
    }
  }

  // 從哪裡射出去：水槍、辣椒醬在無人機中間；香蕉皮在無人機前端（右邊）掉下去（12-11）
  function dropX(d) {
    return C.weapon === 'banana' ? d.x + C.droneW - 3 : d.x + C.droneW / 2;
  }

  function fire(s, input) {
    const d = s.drone;
    const ox = dropX(d);
    const oy = d.y + C.droneH - 2;
    // 水槍：直線（C4）。辣椒醬：會往下掉，射出去的角度自動算好，讓它剛好掉在準心上
    const v = launch(ox, oy, input.aimX, input.aimY);
    s.waters.push({ x: ox, y: oy, vx: v.vx, vy: v.vy, g: v.g, ground: v.ground, ox, oy }); // ox、oy：發射點，畫水柱用
    s.cooldown = C.weapon === 'banana' ? C.bananaInterval : C.fireInterval;
  }

  // 從 (ox, oy) 射向 (tx, ty)：回傳速度 vx、vy、重力 g、大約幾秒到 t。
  // 辣椒醬會往下掉：用拋物線公式算出比較平的那個角度，剛好經過準心；太遠搆不到就直接朝準心的方向射
  function launch(ox, oy, tx, ty) {
    if (C.weapon === 'banana') {
      // 香蕉皮：不看準心，從無人機正下方垂直掉。t：掉到準心那個高度大約幾秒
      const v0 = C.bananaDrop;
      const g = C.bananaGravity;
      const dy = Math.max(0, ty - oy);
      return { vx: 0, vy: v0, g, ground: true, t: (-v0 + Math.sqrt(v0 * v0 + 2 * g * dy)) / g };
    }
    const sauce = C.weapon === 'chili';
    const v = sauce ? C.sauceSpeed : C.waterSpeed;
    const g = sauce ? C.sauceGravity : 0;
    const dx = tx - ox;
    const dy = ty - oy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { vx: v, vy: 0, g, t: 0 }; // 準心剛好在槍口上才用預設方向（往右）；差半個像素也照準心的方向
    if (g > 0 && Math.abs(dx) > 1) {
      const x = Math.abs(dx);
      const up = -dy; // 公式用「往上是正」
      const disc = v ** 4 - g * (g * x * x + 2 * up * v * v);
      if (disc >= 0) {
        const th = Math.atan((v * v - Math.sqrt(disc)) / (g * x));
        const vx = Math.sign(dx) * v * Math.cos(th);
        return { vx, vy: -v * Math.sin(th), g, t: x / Math.abs(vx) };
      }
    }
    return { vx: (dx / len) * v, vy: (dy / len) * v, g, t: len / v };
  }

  // 一個點從 (px, py) 移動 (dx, dy)，什麼時候（0～1）第一次碰到方塊 r（往外擴大 half）？碰不到回傳 null。
  // 用「進入時間、離開時間」的算法，再快也不會跳過去。
  function sweepHit(px, py, dx, dy, r, half) {
    let tIn = 0;
    let tOut = 1;
    for (const [p, d, lo, hi] of [[px, dx, r.x - half, r.x + r.w + half], [py, dy, r.y - half, r.y + r.h + half]]) {
      if (Math.abs(d) < 1e-12) {
        if (p <= lo || p >= hi) return null;
        continue;
      }
      let t1 = (lo - p) / d;
      let t2 = (hi - p) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tIn = Math.max(tIn, t1);
      tOut = Math.min(tOut, t2);
      if (tIn >= tOut) return null;
    }
    return tIn;
  }

  // 水彈這一步：找出最早發生的事（打到障礙物、打中人、落地），只處理那一件（O3、T2、T4）。
  // 障礙物和人這一步已經往左移了 move，所以用「相對於它們現在的位置」來算水彈的路線。
  function stepWater(s, w, move) {
    if (s.mode === 'clearing' || s.mode === 'busted') { // E1、E2：結束後的水
      w.dead = true; // 結束了，還在空中的水不算分
      return;
    }
    // 12-11 試玩：香蕉皮整片（7 像素寬）碰到人就算，不是只看中間一點；在正上方丟才會剛好打到
    const half = w.ground ? 3.5 : C.waterSize / 2;
    const x0 = w.x;
    const y0 = w.y;
    const g = w.g || 0; // 辣椒醬會往下掉
    // 12-10 試玩：香蕉皮丟下去之後跟著街道往左（落在丟下去時正下方的那個地方），不是停在畫面上同一個位置
    const sx = w.ground ? -move : w.vx * DT;
    const sy = w.vy * DT + 0.5 * g * DT * DT;
    w.vy += g * DT;
    let best = { t: Infinity };
    const consider = (t, kind, target) => {
      if (t !== null && t < best.t) best = { t, kind, target };
    };
    // 煙圈會被水打散（P2），其他障礙物只會擋住水（O3）
    for (const o of s.obstacles) for (const r of obstacleRects(o)) consider(sweepHit(x0 - move, y0, sx + move, sy, r, half), o.type === 'ring' ? 'pop' : 'block', o);
    // 剛被打中的人（跑走的、滴水的）擋住水一下（T3、P1）：擋住的水在他身上濺開，不加分也不扣分
    const shielding = (p) => (p.state === 'fleeing' ? p.hitT : p.wetT) < C.shield;
    for (const p of s.smokers) {
      if (p.state === 'fleeing' && shielding(p)) consider(sweepHit(x0 - move, y0, sx + move, sy, smokerBox(p), half), 'block', p);
      // 只有還在抽菸、而且在畫面裡的人會被打中（T3；畫面外看不到的人不算）
      if (p.state !== 'smoking' || p.x >= W || p.x + C.smokerW <= 0) continue;
      consider(sweepHit(x0 - move, y0, sx + move, sy, smokerBox(p), half), 'hit', p);
    }
    for (const p of s.walkers) {
      if (p.state === 'wet' && shielding(p)) consider(sweepHit(x0 - move, y0, sx + move, sy, smokerBox(p), half), 'block', p);
      // 不抽菸的路人：被噴過（滴水中）的不會再被噴到，水會穿過去（P1）
      if (p.state !== 'ok' || p.x >= W || p.x + C.smokerW <= 0) continue;
      consider(sweepHit(x0 - move, y0, sx + move, sy, smokerBox(p), half), 'oops', p);
    }
    if (sy > 0 && y0 + sy >= GROUND_Y) consider(Math.max(0, (GROUND_Y - y0) / sy), 'ground');
    if (best.t <= 1) {
      w.x = x0 + sx * best.t;
      w.y = y0 + sy * best.t;
      w.dead = true;
      if (best.kind === 'ground') s.splashes.push({ x: w.x, y: GROUND_Y, t: 0.3, ground: w.ground }); // T4；香蕉皮攤在地上跟著街道走
      else if (best.kind === 'block') s.splashes.push({ x: w.x, y: w.y, t: 0.2 });
      else if (best.kind === 'pop') {
        best.target.dead = true; // 煙圈散掉，不加分（P2）
        s.splashes.push({ x: w.x, y: w.y, t: 0.3, smoke: true }); // 散成一團煙
        s.events.push('pop');
      } else if (best.kind === 'oops') {
        const p = best.target;
        p.state = 'wet';
        p.wetT = 0;
        if (C.weapon === 'banana') p.peel = true; // 香蕉皮掉在頭上
        s.score = Math.max(0, s.score - C.penalty); // P1：最低 0 分
        breakCombo(s); // A1：噴錯人，連擊歸零
        if (s.scoring !== 'smog') s.popups.push({ x: p.x, y: p.y - 6, t: 0.8, text: '-' + C.penalty, bad: true }); // 汙染條模式沒有分數，不跳數字
        s.stats.oops += 1;
        s.events.push('oops');
        if (s.stats.oops >= C.bustLimit) {
          s.mode = 'busted'; // E2：噴錯太多路人，警察來了
          s.ending = { kind: 'busted' };
          s.events.push('busted');
        }
      } else {
        const p = best.target;
        p.state = 'fleeing';
        p.runSeed = (p.x * 0.37) % 6.28; // 辣椒醬版：每個人亂跑的節奏不一樣
        if (C.weapon === 'banana') {
          p.slip = true; // 香蕉皮版：踩到滑倒，滾出畫面
          p.peelX = p.x + 4; // 12-14：香蕉皮留在踩到的地方
        }
        p.hitT = 0;
        // A1：連擊倍率：連續噴中第 n 個是 ×n（最多 ×5）
        s.combo.count += 1;
        s.combo.timer = C.comboWindow;
        s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo.count);
        const pts = C.hitScore * comboMul(s);
        s.score += pts;
        if (s.scoring !== 'smog') s.popups.push({ x: p.x, y: p.y - 6, t: 0.8, text: '+' + pts });
        s.stats.hit += 1;
        s.dexHit[dexId(p)] = 1; // 圖鑑：噴中過
        s.events.push('hit');
        cheer(s, p);
      }
      return;
    }
    w.x = x0 + sx;
    w.y = y0 + sy;
    // 整顆都離開畫面才消失
    if (w.x - half > W || w.x + half < 0 || w.y + half < 0) w.dead = true;
  }


  // 夜鷺：站著跟著地面走 → 被喊「企鵝！」 → 停一下 → 往上飛（飛起來才會撞）
  function updateNightHeron(s, o, scroll) {
    const N = C.nheron;
    o.age += DT;
    o.x -= scroll * DT; // 站著、飛起來都跟著街道走（飛起來是垂直往上）
    if (o.state === 'stand') {
      if (o.x < o.shoutX && o.x - scroll * N.takeoff > 10) { // 起飛時已經捲出畫面就不喊了（玩家看不到）
        // 旁邊有紅綠燈、樹、吊車、招牌時先不飛，免得一起把路堵住（O4）
        const crowded = s.obstacles.some((q) => OBSTACLE_TYPES.includes(q.type) &&
          obstacleRects(q).some((r) => r.x < o.x + N.w + N.clear && o.x - N.clear < r.x + r.w));
        if (!crowded) {
          o.state = 'shout';
          o.t = 0;
          const who = s.walkers.find((p) => p.state === 'ok' && Math.abs(p.x - o.x) < 40);
          if (who) who.shout = 1.2;
          s.events.push('penguin');
        }
      }
    } else if (o.state === 'shout') {
      o.t += DT;
      if (o.t >= N.takeoff) {
        o.state = 'fly';
        o.y -= 4;
      }
    } else {
      o.y -= N.rise * DT;
      if (o.y < -N.h - 2) o.dead = true;
    }
  }

  // T5：在紅綠燈附近，紅燈停下來等，綠燈加快腳步。回傳走路速度的倍數。
  function signalPace(p, lights, green) {
    const near = lights.some((o) => Math.abs(p.x + C.smokerW / 2 - (o.x + 2)) < C.signalNear);
    p.waiting = near && !green;
    return p.waiting ? 0 : near ? C.greenHurry : 1;
  }

  function updatePeople(s, scroll, move) {
    const r = s.actRandom;
    const green = signalGreen(s.time);
    const lights = s.obstacles.filter((o) => o.type === 'light');
    for (const p of s.smokers) {
      p.age += DT;
      if (!p.seen && p.x < W) {
        p.seen = true; // E4：進到畫面裡才算出現過
        s.stats.seen += 1;
      }
      if (p.weaveT === undefined) p.weaveT = p.age;
      if (p.state !== 'smoking') {
        // 辣椒醬版：辣到亂跑，忽前忽後，但整體還是往右跑掉（平均和水槍版一樣快，一下子會往回跑）
        const t = p.hitT || 0;
        p.x += (p.slip ? C.slipSpeed : C.weapon === 'chili' ? C.fleeSpeed * (1 + 1.15 * Math.sin(t * 7 + (p.runSeed || 0))) : C.fleeSpeed) * DT;
        if (p.hitT !== undefined) p.hitT += DT;
        if (p.peelX !== undefined) p.peelX -= move; // 香蕉皮跟著街道走
        continue;
      }
      let pace = p.move === 'stand' || p.move === 'ride' ? 1 : signalPace(p, lights, green); // 飆車族不停紅燈
      if (p.move === 'stand') p.waiting = false;
      // 上班族：走一走停下來看手機（P3）
      if (p.look === 0 && p.move === 'walk' && p.phoneIn !== undefined) {
        if (p.phone > 0) {
          p.phone -= DT;
          pace = 0;
        } else if ((p.phoneIn -= DT) <= 0) {
          p.phone = C.phone.stop;
          p.phoneIn = between(r, C.phone.every);
        }
      }
      p.x += (-scroll + p.walk * (p.move === 'ride' ? C.bikerSpeed : C.walkSpeed) * pace) * DT;
      if (p.move === 'weave') {
        // S 型：腳在 136～152 之間來回（等紅燈時停在原地）
        p.weaveT += DT * pace;
        const feet = LANES[1] + Math.sin(p.weaveT * 1.2) * C.weaveAmp;
        p.y = feet - C.smokerH;
      }
      if (p.puff > 0) p.puff -= DT;
      // 藍白拖阿伯：每隔一陣子往上吐一個煙圈，不是瞄準無人機（P2）
      // 只在畫面裡倒數（12-07 試玩：原本在畫面外就開始倒數，常常還沒吐就走出畫面）
      const cx = p.x + 1;
      const onScreen = cx > 8 && cx < W - 16;
      if (p.look === 2 && p.ringIn !== undefined && onScreen && (p.ringIn -= DT) <= 0) {
        const crowded = s.obstacles.some((q) => OBSTACLE_TYPES.includes(q.type) &&
          obstacleRects(q).some((b) => b.x < cx + 24 && cx - 24 < b.x + b.w));
        if (crowded) {
          p.ringIn = C.ring.retry; // 旁邊有障礙物：等一下再試，不要整輪跳過
        } else {
          s.obstacles.push({ type: 'ring', x: cx - 3, y: p.y - 4, age: 0 });
          p.puff = 0.4; // 抬頭吐煙的動作（只影響畫面）
          p.ringIn = between(r, C.ring.every);
        }
      }
    }
    for (const p of s.walkers) {
      p.age += DT;
      if (p.state === 'wet') {
        p.wetT += DT;
        p.x -= move; // 停在原地滴水（P1）
        continue;
      }
      let pace = p.walk ? signalPace(p, lights, green) : 0;
      if (p.kind === 'student') {
        // 經過抽菸的人旁邊，摀住鼻子加快腳步（P3）
        p.rush = s.smokers.some((q) => q.state === 'smoking' && Math.abs(q.x - p.x) < C.smellRange);
        if (p.rush && pace > 0) pace *= C.studentRush;
      } else if (p.kind === 'dog') {
        // 狗停下來聞，人也跟著停（P3）
        if (p.sniff > 0) {
          p.sniff -= DT;
          pace = 0;
        } else if ((p.sniffIn -= DT) <= 0) {
          p.sniff = C.sniff.stop;
          p.sniffIn = between(r, C.sniff.every);
        }
      }
      if (p.shout > 0) p.shout -= DT;
      if (p.cheer > 0) p.cheer -= DT;
      if (p.kind === 'delivery') pace = 1; // 外送不停紅燈（很趕）
      const speed = p.kind === 'jogger' ? C.jogSpeed : p.kind === 'delivery' ? C.deliverySpeed : C.walkSpeed;
      p.x += (-scroll + p.walk * speed * pace) * DT;
    }
    s.smokers = s.smokers.filter((p) => p.x > -20 && p.x < W + 90); // 右邊留寬一點：夜晚鹹酥雞攤排隊的最後一個人生在 W + 64（12-08 修：原本 W + 60 會一出生就被刪掉）
    s.walkers = s.walkers.filter((p) => p.x > -30 && p.x < W + 90);
    for (const o of s.props) o.x -= move;
    s.props = s.props.filter((o) => o.x > -40);
  }

  // 無人機撞到什麼？回傳種類（樹頂的黑冠麻鷺算 'heron'），沒撞到回傳 null
  // 12-16 圖鑑：每一種人、鳥、障礙物的名字（抽菸的人照樣子分；樹頂有黑冠麻鷺的樹，另外記 heron）
  const SMOKER_DEX = ['office', 'worker', 'uncle', 'youth', 'biker'];
  const dexId = (p) => (p.kind === 'smoker' ? SMOKER_DEX[p.look] : p.kind || p.type);
  function noteDex(s) {
    const onScreen = (x, w) => x < W && x + w > 0;
    for (const p of s.smokers) if (onScreen(p.x, p.w || C.smokerW)) s.dexSeen[dexId(p)] = 1;
    for (const p of s.walkers) if (onScreen(p.x, p.w || C.smokerW)) s.dexSeen[dexId(p)] = 1;
    for (const o of s.obstacles) {
      if (!onScreen(o.x - 12, 50)) continue; // 用位置大概算（吊車的鋼梁會往左伸一點）
      s.dexSeen[o.type] = 1;
      if (o.type === 'tree' && o.heron) s.dexSeen.heron = 1;
    }
  }

  function hitCause(s, box) {
    for (const o of s.obstacles) {
      const rects = obstacleRects(o);
      const i = rects.findIndex((r) => overlap(box, r));
      if (i < 0) continue;
      if (o.type === 'tree' && o.heron && o.parts[i] && o.parts[i].heron) return 'heron';
      return o.type;
    }
    return null;
  }

  function step(s, input) {
    if (s.mode === 'over') return;
    const scroll = C.baseScroll * speedMul(s.time);
    const move = scroll * DT;
    s.time += DT;
    if (s.combo.timer > 0) {
      s.combo.timer = Math.max(0, s.combo.timer - DT);
      if (s.combo.timer === 0) breakCombo(s); // A1：太久沒噴中，連擊斷掉
    }
    s.scrollX += move;
    const d = s.drone;

    if (s.mode === 'play') {
      let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (mx && my) {
        // 斜著飛不會比較快（C1）。
        mx *= Math.SQRT1_2;
        my *= Math.SQRT1_2;
      }
      if (input.stickX || input.stickY) {
        // R2 手機搖桿：拖越遠飛越快，最快和鍵盤一樣
        mx = input.stickX || 0;
        my = input.stickY || 0;
        const len = Math.hypot(mx, my);
        if (len > 1) {
          mx /= len;
          my /= len;
        }
      }
      d.x = clamp(d.x + mx * C.droneSpeed * DT, 0, W - C.droneW);
      d.y = clamp(d.y + my * C.droneSpeed * DT, 0, SKY_BOTTOM - C.droneH);
      s.cooldown = Math.max(0, s.cooldown - DT);
      // 小數相減會留下極小的誤差，用 1e-9 當作 0，射速才會剛好每秒 5 發。
      if (input.fire && s.cooldown <= 1e-9) fire(s, input);
      s.inv = Math.max(0, s.inv - DT);

      if (s.scrollX >= s.nextSmokerAt) spawnSmoker(s);
      if (s.scrollX >= s.nextObstacleAt) spawnObstacle(s);
      s.nextBirdIn -= DT;
      if (s.nextBirdIn <= 0) spawnBird(s);
      if (s.time >= C.clearAt - 1e-9) {
        // E1：撐過夜晚就通關，剩下的血換成分數
        s.mode = 'clearing';
        s.ending = { kind: 'clear' };
        s.bonus = s.hp * C.hpBonus;
        s.score += s.bonus;
        s.events.push('clear');
      }
    } else if (s.mode === 'clearing' || s.mode === 'busted') {
      // 通關：天色先變亮、無人機停在原地，再越飛越快往右上方的太陽飛走；被抓：停在原地。
      // 這時候遊戲已經結束，撞到東西不會扣血（碰撞只在 play 裡算）
      if (s.mode === 'clearing' && s.overTimer >= C.dawn.light) {
        const f = s.overTimer - C.dawn.light;
        d.x += (40 + 150 * f) * DT;
        d.y -= (20 + 60 * f) * DT;
      }
      s.overTimer += DT;
      if (s.overTimer >= (s.mode === 'busted' ? C.bustScene : C.dawn.light + C.dawn.fly)) {
        s.mode = 'over';
        s.events.push('over');
      }
    } else {
      // 墜落（H2）：往下掉到地面，停一下再結束。
      d.vy += 300 * DT;
      d.y = Math.min(GROUND_Y - C.droneH, d.y + d.vy * DT);
      d.x = Math.max(-C.droneW, d.x - move * 0.5);
      if (d.y >= GROUND_Y - C.droneH) {
        s.overTimer += DT;
        if (s.overTimer >= 1) {
          s.mode = 'over';
          s.events.push('over');
        }
      }
    }

    for (const o of [...s.obstacles]) {
      if (BIRD_TYPES.includes(o.type)) {
        updateBird(s, o, scroll);
      } else {
        o.age += DT;
        o.x -= move;
        if (o.type === 'tree' && o.heron) o.up = heronNear(o, s.drone);
        if (o.type === 'ring') o.y -= C.ring.rise * DT; // 煙圈慢慢往上飄
      }
    }
    // 整個離開畫面左邊才移除（對話框比較寬，照它的寬度算）；煙圈飄到半空中就散掉
    s.obstacles = s.obstacles.filter((o) => o.x > (o.type === 'coo' ? -C.coo.w - 4 : -30) && !(o.type === 'coo' && o.life <= 0) &&
      !(o.type === 'ring' && o.y < C.ring.top));

    updatePeople(s, scroll, move);
    if (s.mode === 'play') noteDex(s);
    stepSmog(s);

    for (const w of s.waters) stepWater(s, w, move);
    s.waters = s.waters.filter((w) => !w.dead);
    s.obstacles = s.obstacles.filter((o) => !o.dead); // 被打散的煙圈

    if (s.mode === 'play' && s.inv <= 0) {
      const box = droneBox(d);
      const cause = hitCause(s, box);
      if (cause) {
        s.lastHit = cause;
        s.dexHit[cause] = 1; // 圖鑑：撞到過
        s.hp -= 1;
        s.inv = C.invincible;
        s.events.push('hurt');
        breakCombo(s); // A1：撞到東西，連擊歸零
        if (s.hp <= 0) {
          s.mode = 'falling';
          s.ending = { kind: 'crash', cause }; // E3：照撞到的東西決定墜毀結局
          d.vy = -C.crashKick; // H2：最後一撞把無人機彈起來，再翻滾掉下去（12-08 試玩：要有被撞到的感覺）
          s.waters = [];
          s.events.push('crash');
        }
      }
    }

    for (const p of s.splashes) {
      p.t -= DT;
      if (p.ground) p.x -= move;
    }
    s.splashes = s.splashes.filter((p) => p.t > 0);
    for (const p of s.popups) {
      p.t -= DT;
      p.y -= 12 * DT;
    }
    s.popups = s.popups.filter((p) => p.t > 0);
  }

  // 把每一幀經過的時間換成要跑幾步。卡頓太久時最多補 8 步，避免一次跳太遠。
  function advanceClock(acc, frameDt) {
    acc += Math.min(Math.max(frameDt, 0), 0.25);
    let steps = 0;
    while (acc >= DT - 1e-9 && steps < 8) {
      acc -= DT;
      steps += 1;
    }
    if (steps === 8) acc = 0;
    return { steps, acc };
  }

  const api = {
    W, H, GROUND_Y, LANES, WALK_TOP, SKY_BOTTOM, DT, C, BIRD_TYPES, phaseAt, phaseMix, OBSTACLE_TYPES, COO_TEXT, SIGN_TEXTS, SIGN_W,
    createGame, step, dexId, launch, dropX, comboMul, percent, smokerTotal, planTotal, speedMul, signalGreen, heronUp, density, overlap, droneBox, smokerBox, obstacleRects, makeObstacle, advanceClock,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GameCore = api;
})(this);
