'use strict';
// 點陣圖和背景（台北街景）。美術樣張和遊戲共用。
// 每張圖是一行一行的字串，一個字元是一個像素，'.' 是透明，其他字元查 KEYS 換成顏色名稱，再查色調表。
// 角色都面向左邊（玩家從左邊飛過來）。
(function (root) {
  // ---------- 三種色調（N2：白天 → 黃昏 → 夜晚，換的時候慢慢混色） ----------
  const THEMES = {
    day: {
      name: '白天',
      sky: ['#5ea8e8', '#7cbcf0', '#a4d4f8'],
      far: '#7f9fc8', farDark: '#6a8ab6', farWin: '#a8c4e4', tower: '#6f8fbc', towerLine: '#93b0d6',
      wallA: '#e3cfa6', wallB: '#d9b8b0', wallC: '#c4c8c4', wallD: '#e6dcc4', wallLine: '#b49e7c',
      win: '#5a6e86', winLight: '#8aa2bc', iron: '#3c4652', ac: '#e8e8e0', acDark: '#9a9c98',
      roofTin: '#5f86a8', roofTinLight: '#7ea4c4', tank: '#d8d8d0', tankDark: '#9aa0a0',
      arcade: '#3a3640', pillar: '#c8b494', shutter: '#9aa0a8', shutterLine: '#7a808a',
      walk: '#c89a86', walkLine: '#a87a68', curb: '#8c8478', road: '#56566a', roadLine: '#ecdfb4',
      fence: '#4c9a5c', fenceLight: '#7cc07c', scaffold: '#b07c3c',
      haze: 'rgba(196, 222, 244, 0.5)', farHaze: 'rgba(180, 215, 245, 0.35)',
      light: 1,
    },
    dusk: {
      name: '黃昏',
      sky: ['#5a4e8c', '#c86c6c', '#f4a868'],
      far: '#6c5a86', farDark: '#584872', farWin: '#f4c870', tower: '#5c4c7a', towerLine: '#8a74a4',
      wallA: '#c8a08a', wallB: '#b88a8a', wallC: '#9c9aa6', wallD: '#c8b09a', wallLine: '#8c6c62',
      win: '#f4c870', winLight: '#fce4a0', iron: '#3a3040', ac: '#c8bcb8', acDark: '#887c80',
      roofTin: '#566c96', roofTinLight: '#7488b0', tank: '#c4b8b4', tankDark: '#847c84',
      arcade: '#2c2632', pillar: '#a8907c', shutter: '#8a8090', shutterLine: '#6a6274',
      walk: '#b0947c', walkLine: '#8e7462', curb: '#746a6a', road: '#463e58', roadLine: '#e8c894',
      fence: '#3e8050', fenceLight: '#68a86c', scaffold: '#9c6a3a',
      haze: 'rgba(200, 140, 150, 0.45)', farHaze: 'rgba(240, 160, 120, 0.3)',
      light: 0.85, signLight: 0.95, people: 0.92, stars: 0, glow: 0.3, wallLight: 0.88, lit: 0.85, winDark: '#6a5a78',
    },
    // 夜晚：天空深藍、窗戶和招牌亮著；背景暗，前景的東西保留深色外框
    night: {
      name: '夜晚',
      sky: ['#0a1230', '#16204a', '#26305c'],
      far: '#1c2646', farDark: '#151c38', farWin: '#f4d878', tower: '#1e2850', towerLine: '#7aa0f0',
      wallA: '#4c4658', wallB: '#4c3e4e', wallC: '#404454', wallD: '#524c5a', wallLine: '#2e2a3a',
      win: '#f0cc68', winLight: '#fff0b0', iron: '#1a1a24', ac: '#5c5c6a', acDark: '#3c3c48',
      roofTin: '#2c3c5c', roofTinLight: '#3c5072', tank: '#575a6c', tankDark: '#3c3e4e',
      arcade: '#4a3428', pillar: '#5c5262', shutter: '#4c4c5a', shutterLine: '#3a3a48',
      walk: '#6c5c60', walkLine: '#56484c', curb: '#4c4852', road: '#282838', roadLine: '#b8a878',
      fence: '#2c5238', fenceLight: '#406c4c', scaffold: '#5c4632',
      haze: 'rgba(16, 24, 64, 0.32)', farHaze: 'rgba(24, 32, 80, 0.3)',
      light: 0.72, signLight: 1, people: 0.95, stars: 1, glow: 1, wallLight: 0.42, lit: 0.55, winDark: '#1a2036', sun: 0,
    },
  };
  THEMES.day.signLight = 1;
  THEMES.day.people = 1;
  THEMES.day.stars = 0;
  THEMES.day.glow = 0;
  THEMES.day.wallLight = 1; // 街屋外牆的明暗（外牆顏色每棟固定，天黑時壓暗）
  THEMES.day.lit = 1; // 幾成窗戶亮著（白天的窗戶都一樣）
  THEMES.day.winDark = THEMES.day.win;
  THEMES.day.sun = 0;
  THEMES.dusk.sun = 0;

  // 兩個色調混色（t：0～1）。每 1/32 存一份，不用每一幀重算
  function mixColor(a, b, t) {
    const parse = (c) => (c[0] === '#' ? [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 1] : c.match(/[0-9.]+/g).map(Number));
    const pa = parse(a);
    const pb = parse(b);
    const m = pa.map((v, i) => v + ((pb[i] ?? 1) - v) * t);
    if (a[0] === '#' && b[0] === '#') return '#' + m.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    return `rgba(${Math.round(m[0])}, ${Math.round(m[1])}, ${Math.round(m[2])}, ${m[3].toFixed(3)})`;
  }
  const mixCache = {};
  function mixTheme(from, to, t) {
    const k = Math.round(Math.min(1, Math.max(0, t)) * 32);
    if (k === 0) return THEMES[from];
    if (k === 32) return THEMES[to];
    const key = from + to + k;
    if (mixCache[key]) return mixCache[key];
    const a = THEMES[from];
    const b = THEMES[to];
    const f = k / 32;
    const out = { name: f < 0.5 ? a.name : b.name };
    for (const key2 of Object.keys(a)) {
      const va = a[key2];
      const vb = b[key2];
      if (typeof va === 'number') out[key2] = Math.round((va + (vb - va) * f) * 100) / 100;
      else if (Array.isArray(va)) out[key2] = va.map((c, i) => mixColor(c, vb[i], f));
      else if (typeof va === 'string' && key2 !== 'name') out[key2] = mixColor(va, vb, f);
    }
    return (mixCache[key] = out);
  }
  // 12-11 通關的清晨：夜晚和白天中間，天空粉橘、太陽升起（報紙通關照片也用這個）
  THEMES.dawn = { ...mixTheme('night', 'day', 0.55), name: '清晨', sky: ['#4c4c8c', '#e8909a', '#fcd09c'], stars: 0, glow: 0, sun: 1,
    haze: 'rgba(252, 196, 160, 0.3)', farHaze: 'rgba(252, 180, 150, 0.32)' };

  // 角色、鳥的明暗（天黑時整體壓暗一點；外框不變）。只用幾個固定的值，圖案才不會一直重畫
  let ambient = 1;
  function setAmbient(f) {
    ambient = Math.round(f * 10) / 10;
  }

  // 角色的顏色（兩種色調共用，黃昏時整體壓暗一點）
  const COLORS = {
    k: '#202028', K: '#3a3a46', w: '#f8f8f4', W: '#d0d4dc', g: '#8a8c94', G: '#b4b8c0',
    s: '#f2c49c', S: '#d49a74', e: '#2a2028',
    r: '#e04838', R: '#a02c2c', o: '#f89838', O: '#c86020', y: '#f8d040', Y: '#c8a020',
    b: '#3c64b4', B: '#5c8ce0', n: '#2a3a68', c: '#7c5030', C: '#a87048', t: '#5a3a24',
    l: '#48b858', L: '#2c8040', p: '#e8a0b0', a: '#7c88a8', A: '#98a4c0', v: '#f86c28', V: '#f8f070',
    m: '#986c50', M: '#c09474', d: '#5c4434', u: '#ececdc', q: '#c8b480', h: '#34405c', j: '#4c6ca0',
    x: '#c83040', i: '#f8f8f8', f: '#c89890',
    D: '#22b462', E: '#e2307c', // 外送：綠色、粉紅色（不畫品牌，懂的就懂）
    H: '#aab6c6', // 夜鷺的淺灰翅膀（成鳥）
  };

  function sprite(rows) {
    return { w: rows[0].length, h: rows.length, rows };
  }

  // ---------- 無人機（14×8） ----------
  const DRONE = [
    sprite([
      'GGGG......GGGG',
      '...K......K...',
      '..kkkkkkkkkk..',
      '.kwwwwwwwwwwk.',
      'kwwBwwwwwwrwwk',
      '.kwwwwwwwwwwk.',
      '..kkkKkkKkkk..',
      '.....kbbk.....',
    ]),
    sprite([
      '.GGGG....GGGG.',
      '...K......K...',
      '..kkkkkkkkkk..',
      '.kwwwwwwwwwwk.',
      'kwwBwwwwwwrwwk',
      '.kwwwwwwwwwwk.',
      '..kkkKkkKkkk..',
      '.....kbbk.....',
    ]),
  ];

  // ---------- 抽菸的人（10×20，判定範圍是中間 8 格） ----------
  // 上半身各自畫，腳共用三種姿勢。'z' 是菸（白）、'Z' 是菸頭（橘）。
  const LEGS = {
    stand: ['..PP..PP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '.FFF.FFF..'],
    walkA: ['..PP..PP..', '..PP..PP..', '.PP....PP.', '.PP....PP.', 'PP......PP', 'FF.....FFF'],
    walkB: ['...PPPP...', '...PPPP...', '...PP.PP..', '..PP..PP..', '..PP...PP.', '.FFF..FFF.'],
  };
  const PEOPLE = {
    office: {
      name: '上班族',
      top: [
        '...kkkk...',
        '..kkkkkk..',
        '..kssssk..',
        '..sesess..',
        '..ssssss..',
        '...ssss...',
        '..wwrrww..',
        '.wwwrwwww.',
        '.wwwrwwww.',
        'Zzswrwwww.',
        '...wwwwws.',
        '...wwwwws.',
        '..nnnnnn..',
        '..nnnnnn..',
      ],
      P: 'n', F: 'k',
    },
    worker: {
      name: '工地師傅',
      top: [
        '...yyyy...',
        '..yyyyyy..',
        '.yyyyyyyy.',
        '..sesess..',
        '..ssssss..',
        '...SSSS...',
        '..vvvvvv..',
        '.vVvvvvVv.',
        '.vVvvvvVv.',
        'ZzsVvvvVv.',
        '...vvvvvS.',
        '...vvvvvS.',
        '..jjjjjj..',
        '..jjjjjj..',
      ],
      P: 'j', F: 'c',
    },
    uncle: {
      name: '藍白拖阿伯',
      top: [
        '..........',
        '...GGGG...',
        '..Gsssss..',
        '..sesess..',
        '..ssssss..',
        '...sSss...',
        '..uussuu..',
        '.suuuuuus.',
        '.suuuuuus.',
        'Zzsuuuuuus',
        '..uuuuuuu.',
        '..uuuuuuu.',
        '..qqqqqq..',
        '..qqqqqq..',
      ],
      P: 's', F: 'B', // 小腿是皮膚，腳是藍白拖
    },
    youth: {
      name: '騎樓下的年輕人',
      top: [
        '..........',
        '..xxxxx...',
        '.xxxxxxx..',
        '..sesess..',
        '..ssssss..',
        '...ssss...',
        '..hhhhhh..',
        '.hhhhhhhh.',
        '.hhhhwhhh.',
        'Zzshhhhhh.',
        '...hhhhhs.',
        '...hhhhhs.',
        '..bbbbbb..',
        '..bbbbbb..',
      ],
      P: 'b', F: 'w',
    },
  };

  // 跑走時的表情（生氣的「！」）
  const ANGRY = sprite(['rr', 'rr', 'rr', '..', 'rr']);

  // ---------- 不抽菸的路人（P1、P3；10×20，坐著的阿公 10×14） ----------
  // 'Q' 是每種人的幾種配色（書包、上衣）。預設面向左，和抽菸的人一樣。手上沒有菸、沒有冒煙，一看就知道不能噴。
  const PASSERBY = {
    student: { // 放學的小學生：小黃帽、白制服、書包
      top: [
        '..........', '...yyyy...', '.yyyyyyy..', '..sesess..', '..ssssss..', '...ssss...',
        '..wwwwwQQ.', '.swwwwwQQ.', '.swwwwwQQ.', '..wwwwwQQ.', '..wwwwwQQ.', '...nnnn...', '..nnnnnn..', '..nnnnnn..',
      ],
      // 聞到煙味：一手摀住鼻子
      rush: { 3: '.Ssesess..', 4: '.SSsssss..', 7: '..wwwwwQQ.', 8: '..wwwwwQQ.' },
      P: 's', F: 'w', Q: ['r', 'b', 'l'],
    },
    dog: { // 遛狗的人：綁馬尾，手往前拉著牽繩
      top: [
        '..........', '...cccc...', '..ccccccc.', '..sesescc.', '..sssssc..', '...ssss...',
        '..QQQQQQ..', '.QQQQQQQQ.', '.QQQQQQQQ.', 'ssQQQQQQ..', '..QQQQQQ..', '..QQQQQQ..', '..bbbbbb..', '..bbbbbb..',
      ],
      P: 'b', F: 'w', Q: ['p', 'B', 'y'],
    },
    queue: { // 等公車的人：燙捲髮、背包包
      top: [
        '..........', '..kkkkk...', '.kkkkkkk..', '.ksesesk..', '..ssssss..', '...ssss...',
        '..QQQQQQ..', '.QQQQQQQQ.', '.QQQQQQQs.', '.sQQQQQQrr', '..QQQQQQrr', '..cccccc..', '..cccccc..', '..cccccc..',
      ],
      // 旁邊有人抽菸：抬手搧煙
      fan: { 1: 's.kkkkk...', 2: 'skkkkkkk..', 3: 'sksesesk..', 4: '.sssssss..', 9: '..QQQQQQrr' },
      P: 's', F: 'k', Q: ['l', 'a', 'o'],
    },
    jogger: { // 夜跑的人：頭帶、無袖運動衣、短褲、反光條
      top: [
        '..........', '...kkkk...', '..QQQQQQ..', '..sesess..', '..ssssss..', '...ssss...',
        '..QQQQQQ..', '.sQQQQQQs.', 'ss.QQQQ.ss', '...QyyQ...', '...QQQQ...', '..kkkkkk..', '..kkkkkk..', '..s....s..',
      ],
      P: 's', F: 'w', Q: ['x', 'l', 'B'],
    },
    chess: { // 下象棋的阿公：坐在矮凳上，膝蓋朝向棋盤
      top: [
        '..........', '...GGGG...', '..GGGGGG..', '..sesesG..', '..ssssss..', '...sSss...',
        '..QQQQQQ..', '.sQQQQQQs.', '.sQQQQQQs.', '..QQQQQQ..', 'qqqqqqqq..', 'qqqqqqqq..', 's.s...tt..', 'BBB..tttt.',
      ],
      // 伸手下一步棋
      reach: { 7: 'ssQQQQQQs.', 8: '..QQQQQQs.' },
      Q: ['u', 'w', 'A'],
    },
  };
  const passerbyCache = {};
  // pose：stand、walkA、walkB，或各自的特別動作（rush 摀鼻、fan 搧煙、reach 下棋）；特別動作時腳的姿勢用 legs 指定
  function passerby(kind, pose, look = 0, legs = 'stand') {
    const key = kind + pose + look + legs;
    if (passerbyCache[key]) return passerbyCache[key];
    const p = PASSERBY[kind];
    const special = p[pose] || {};
    const top = p.top.map((r, j) => special[j] || r);
    const feet = kind === 'chess' ? [] : LEGS[pose in LEGS ? pose : legs].map((r) => r.replace(/P/g, p.P).replace(/F/g, p.F));
    const q = p.Q[look % p.Q.length];
    return (passerbyCache[key] = sprite(top.concat(feet).map((r) => r.replace(/Q/g, q))));
  }


  // 狗（9×6）：走路兩張、低頭聞一張
  const DOG = {
    walkA: sprite(['.o.o.....', '.oeo....o', 'kooooooo.', '..oooooo.', '..ouuuuo.', '..o.o..o.']),
    walkB: sprite(['.o.o.....', '.oeo....o', 'kooooooo.', '..oooooo.', '..ouuuuo.', '...o.oo..']),
    sniff: sprite(['.........', '.o.o....o', '.oooooooo', 'oeoooooo.', 'k.ouuuuo.', '..o.o..o.']),
  };

  // 樹下的棋桌（12×8）和公車站牌（10×26），都在地面上、不會擋無人機，所以沒有外框
  // 棋桌比後排的人的腳高一點，在旁邊看棋的人站在桌子後面
  const CHESS_TABLE = sprite([
    '.r..k.r..k..', 'qqqqqqqqqqqq', 'qYqYqYqYqYqq', 'CCCCCCCCCCCC', '.t........t.', '.t........t.', '.t........t.', '.t........t.', '.t........t.', 'tt........tt',
  ]);
  const BUS_STOP = sprite([
    'bbbbbbbbbb', 'bwwwwwwwwb', 'bwkkkkkkwb', 'bwkBBBBkwb', 'bwkkkkkkwb', 'bwwkwwkwwb', 'bwwwwwwwwb', 'bbbbbbbbbb',
    '....gG....', '....gG....', '....gG....', '....gG....', '....gG....', '....gG....', '....gG....', '....gG....',
    '....gG....', '....gG....', '....gG....', '....gG....', '....gG....', '....gG....', '...gggG...', '..KKKKKK..',
  ]);

  // 夜鷺（N4，12-08 第二版：照台灣常見的成鳥）：黑頂黑背、頭後兩根白色長飾羽、白臉白肚、紅眼、黑嘴、
  // 淺灰翅膀、黃腳；縮著脖子站，胖胖的像企鵝（12×13）。飛起來翅膀寬、腳拖在後面（14×6）
  const NHERON = {
    stand: sprite([
      '....kkkk....', '...kkkkkkww.', 'KKkwrkkkk.ww', '...wwwkkk...', '..wwwwkkkk..', '..wwwwHHHHH.', '..wwwwHHHHHH',
      '..wwwwHHHHHH', '...wwwHHHHH.', '....wwHHHH..', '.....yy.....', '.....y.y....', '....yy.yy...',
    ]),
    fly: [
      sprite(['HHHH......HHHH', '.HHHH....HHHH.', '..HHHHkkHHHH..', 'KKwrkkwwwwkyy.', '...wwwwwwww...', '..............']),
      sprite(['..............', '....kkk.......', 'KKwrkkwwwwwkyy', '..HHwwwwwwHH..', '.HHHH....HHHH.', 'HHHH......HHHH']),
    ],
  };

  // 8+9 飆車族（12-08，16×14，夜晚，會抽菸）：刺蝟頭、白背心、改裝機車紅色車殼、車底霓虹燈。預設面向左
  const BIKER_ROWS = [
    '...kkkk.........', '..kkkkkk........', '..kseskk........', 'Zzssssk.........', '...ssss.........', '..wwwwww........',
    '.swwwwwws.......', 'ss.wwwww.s......', 'Kk.nnnnnn.......', '.kxxxxxxxxxxxk..', 'kxxxxxxxxxxxxxkk', '.kk.VVVVVVV.kk..',
    'kKKk.......kKKk.', '.kk.........kk..',
  ];
  const bikerCache = {};
  function biker(noCig) {
    const k = noCig ? 'n' : 'c';
    return bikerCache[k] || (bikerCache[k] = sprite(BIKER_ROWS.map((r) => (noCig ? r.replace(/[zZ]/g, '.') : r.replace(/z/g, 'i').replace(/Z/g, 'o')))));
  }

  // 外送機車（12-08，16×14）：安全帽和外送箱是同一個顏色（Q：綠或粉紅），預設面向左
  const DELIVERY_ROWS = [
    '...kkkk.........', '..kQQQQk.kkkkkk.', '..kssQQk.kQQQQk.', '...ssss..kQQQQk.', '...QQQQ..kQQQQk.', '..sQQQQQ.kkkkkk.',
    '.ss.QQQQQQQQ....', '....nnnnnnn.....', '...nn....nn.....', '.kkkkkkkkkkkkk..', 'kkGGGGGGGGGGGkk.', '.kk.......kk....',
    'kKKk.....kKKk...', '.kk.......kk....',
  ];
  const deliveryCache = {};
  function delivery(look) {
    const q = look ? 'E' : 'D';
    return deliveryCache[q] || (deliveryCache[q] = sprite(DELIVERY_ROWS.map((r) => r.replace(/Q/g, q))));
  }

  // 鹹酥雞攤（12-08，38×24）：紅色招牌（字另外寫）、遮雨棚、玻璃櫃裡炸好的東西、輪子
  const STALL = sprite([
    'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
    ...Array(11).fill('RrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrR'),
    'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
    'yyyywwwwyyyywwwwyyyywwwwyyyywwwwyyyyww',
    '.g..................................g.',
    '.g..................................g.',
    'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
    'CWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWC',
    'CWoOoWoOoWoyoWOoOWoOoWOyoWoOoWoOOWoOWC',
    'CWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWC',
    'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
    '.C..................................C.',
    'kKk................................kKk',
    '.k..................................k.',
  ]);
  function drawStall(ctx, x, y) {
    drawSprite(ctx, STALL, x, y, { light: 1 });
    [...'鹹酥雞'].forEach((ch, i) => ctx.drawImage(glyph(ch, '#f8e040'), Math.round(x) + 1 + i * 12, Math.round(y) + 1));
  }

  // 圍爐吃火鍋的桌子（12-08，12×12）：鍋子裡一片高麗菜托著一顆蛋；蒸氣和爐火在 main.js 畫（會動）
  const HOTPOT_TABLE = sprite([
    '............', '.KkkkkkkkK..', '.KlLlwylkK..', '..KKKKKKK...', '............', 'qqqqqqqqqqqq',
    'CCCCCCCCCCCC', '.t........t.', '.t........t.', '.t........t.', '.t........t.', 'tt........tt', // 第 5 行空著，畫卡式爐的火；蒸氣另外畫（main.js drawSteam）
  ]);

  // 往上飄的煙圈（P2，8×6）：會擋無人機，所以畫外框
  const RING = sprite(['..WWWW..', '.WwwwwW.', 'Ww....wW', 'Ww....wW', '.WwwwwW.', '..WWWW..']);

  // ---------- 鳥 ----------
  const BIRDS = {
    sparrow: {
      name: '麻雀',
      frames: [
        sprite([
          '....dd..',
          '...dmd..',
          '.cc.mm..',
          'kcwkmmmd',
          '.wwmmmd.',
          '..ww....',
        ]),
        sprite([
          '........',
          '.cc.....',
          'kcwkmmmd',
          '.wwmmmmd',
          '...mdmd.',
          '....d...',
        ]),
      ],
    },
    dove: {
      name: '珠頸斑鳩',
      frames: [
        // 14×7：藍灰頭、脖子一圈黑底白點（珠頸）、粉褐胸、長尾巴白尾端
        sprite([
          '......MmMM....',
          '.....MMmMMM...',
          '.aa...MMMM....',
          'kaAwkwMMMMMddw',
          '.ffkwkMMMMdddw',
          '..fff.........',
          '..............',
        ]),
        sprite([
          '..............',
          '.aa...........',
          'kaAwkwMMMMMddw',
          '.ffkwkMMMMdddw',
          '..fffMMmMMM...',
          '.....MMmMM....',
          '......MM......',
        ]),
      ],
    },
    // 黑冠麻鷺：站在樹頂，縮成一團（9 高）和伸長脖子（17 高）輪流，兩個樣子差很多
    heron: {
      name: '黑冠麻鷺',
      frames: [
        sprite([
          '...kkk....',
          '..kkkkkM..',
          'YYkCCCMmM.',
          '..CCmmmmMM',
          '..CmmdmdmM',
          '..mmdmdmMM',
          '...mmmmmM.',
          '....mmmM..',
          '.....Y.Y..',
        ]),
        sprite([
          '...kkk....',
          '..kkkkk...',
          'YYYkCCC...',
          '...CCCw...',
          '...CCC....',
          '...CCC....',
          '...CCw....',
          '...CCC....',
          '...CCC....',
          '...CCCC...',
          '..CCmmmM..',
          '..mmdmdmM.',
          '..mmmdmmMM',
          '...mmmmmMM',
          '....mmmmM.',
          '.....Y.Y..',
          '.....Y.Y..',
        ]),
      ],
    },
  };

  // ---------- 小綠人（號誌燈箱裡，5×7） ----------
  const WALKER = [
    sprite(['.ll..', '.ll..', 'llll.', '.ll.l', '.ll..', 'l..l.', 'l...l']),
    sprite(['.ll..', '.ll..', '.lll.', 'l.ll.', '.ll..', '.ll..', '.l.l.']),
  ];
  const STOPPER = sprite(['.rr..', '.rr..', 'rrrr.', 'rrrr.', '.rr..', '.rr..', '.rr..']);

  // ---------- 繪圖工具 ----------
  function shade(hex, f) {
    if (f >= 1) return hex;
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.round(v * f).toString(16).padStart(2, '0');
    return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255);
  }

  // 每張圖第一次畫時先畫到小畫布存起來，之後直接貼上，比較省力。
  const spriteCache = new Map();
  // 前景的角色和障礙物加一圈深色外框（掌機點陣遊戲的做法），在熱鬧的街景前面也看得清楚。
  const OUTLINE = '#181828';
  // 12-08 色彩辨識：夜晚深色外框在夜空（對比 1.1）和騎樓（1.5）上看不見，改成淡色的輪廓光（像被路燈照到）
  let rim = OUTLINE;
  function setOutline(color) {
    rim = color || OUTLINE;
  }
  function spriteCanvas(spr, flip, f, outline) {
    let byKey = spriteCache.get(spr);
    if (!byKey) spriteCache.set(spr, (byKey = {}));
    const key = (flip ? 'f' : 'n') + f + (outline ? 'o' + outline + rim : '');
    if (byKey[key]) return byKey[key];
    const pad = outline ? 1 : 0;
    const c = document.createElement('canvas');
    c.width = spr.w + pad * 2;
    c.height = spr.h + pad * 2;
    const g = c.getContext('2d');
    const solid = (i, j) => j >= 0 && j < spr.h && i >= 0 && i < spr.w && spr.rows[j][i] !== '.';
    // outline 'outer'：只描外圍，中間的洞（例如煙圈）不描，看起來才是空心的
    let outside = null;
    if (outline === 'outer') {
      outside = new Set();
      const todo = [[-1, -1]];
      while (todo.length) {
        const [i, j] = todo.pop();
        const k = i + ',' + j;
        if (i < -1 || j < -1 || i > spr.w || j > spr.h || outside.has(k) || solid(i, j)) continue;
        outside.add(k);
        todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
    }
    if (outline) {
      g.fillStyle = rim;
      for (let j = -1; j <= spr.h; j++) {
        for (let i = -1; i <= spr.w; i++) {
          if (solid(i, j) || (outside && !outside.has(i + ',' + j))) continue;
          if (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1)) g.fillRect((flip ? spr.w - 1 - i : i) + pad, j + pad, 1, 1);
        }
      }
    }
    for (let j = 0; j < spr.h; j++) {
      for (let i = 0; i < spr.w; i++) {
        const ch = spr.rows[j][i];
        if (ch === '.') continue;
        g.fillStyle = shade(COLORS[ch] || ch, f);
        g.fillRect((flip ? spr.w - 1 - i : i) + pad, j + pad, 1, 1);
      }
    }
    return (byKey[key] = c);
  }
  function drawSprite(ctx, spr, x, y, opts = {}) {
    const pad = opts.outline ? 1 : 0;
    ctx.drawImage(spriteCanvas(spr, !!opts.flip, opts.light ?? ambient, opts.outline || false), Math.round(x) - pad, Math.round(y) - pad);
  }

  // noCig：菸被澆熄後，手上的菸拿掉（T2）
  function personSprite(kind, pose, noCig) {
    const p = PEOPLE[kind];
    const legs = LEGS[pose].map((r) => r.replace(/P/g, p.P).replace(/F/g, p.F));
    // 藍白拖：腳底那一排換成藍白相間
    if (kind === 'uncle') legs[5] = legs[5].replace(/BBB/g, 'BwB');
    return sprite(p.top.map((r) => (noCig ? r.replace(/[zZ]/g, '.') : r.replace(/z/g, 'i').replace(/Z/g, 'o'))).concat(legs));
  }
  const personCache = {};
  function person(kind, pose, noCig = false) {
    const key = kind + pose + (noCig ? '-' : '');
    return personCache[key] || (personCache[key] = personSprite(kind, pose, noCig));
  }

  // ---------- 招牌文字（俐方體 11 號） ----------
  const FONT_NAME = 'GamePixelTC';
  let fontReady = false;
  function loadFont(url = 'fonts/Cubic_11.woff2') {
    if (typeof FontFace === 'undefined') return Promise.resolve(false);
    const face = new FontFace(FONT_NAME, `url(${url})`);
    return face.load().then((f) => {
      document.fonts.add(f);
      fontReady = true;
      return true;
    }, () => false);
  }
  // 把字畫到小畫布，再把半透明的邊去掉，只留純色像素，放大後才不會糊。
  const glyphCache = {};
  function glyph(ch, color) {
    const key = ch + color;
    if (glyphCache[key]) return glyphCache[key];
    const c = document.createElement('canvas');
    c.width = 12;
    c.height = 12;
    const g = c.getContext('2d');
    g.font = `12px ${FONT_NAME}`;
    g.textBaseline = 'top';
    g.fillStyle = color;
    g.fillText(ch, 0, 0);
    const img = g.getImageData(0, 0, 12, 12);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] >= 110 ? 255 : 0;
    g.putImageData(img, 0, 0);
    if (fontReady) glyphCache[key] = c;
    return c;
  }
  function drawVerticalText(ctx, text, x, y, color) {
    [...text].forEach((ch, i) => ctx.drawImage(glyph(ch, color), Math.round(x), Math.round(y + i * 12)));
  }

  // 招牌（障礙物）：虛構店名，避開真實品牌
  const SIGN_TEXTS = ['牙醫', '當舖', '小吃', '按摩', '刻印', '診所', '自助餐', '補習班', '鹹酥雞', '夾娃娃'];
  const SIGN_STYLES = [
    { bg: '#e04838', edge: '#8c2020', fg: '#ffffff' },
    { bg: '#f8d040', edge: '#a07818', fg: '#c02828' },
    { bg: '#ffffff', edge: '#8a8c94', fg: '#d02830' },
    { bg: '#2c5cb0', edge: '#183468', fg: '#ffffff' },
    { bg: '#38a050', edge: '#1c5a2c', fg: '#ffffff' },
  ];
  function signSize(text) {
    return { w: 14, h: [...text].length * 12 + 3 };
  }
  function drawSignBoard(ctx, text, styleIndex, x, y, light = 1) {
    const st = SIGN_STYLES[styleIndex % SIGN_STYLES.length];
    const { w, h } = signSize(text);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, w + 2, h + 2);
    ctx.fillStyle = shade(st.edge, light);
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
    ctx.fillStyle = shade(st.bg, light);
    ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, w - 2, h - 2);
    drawVerticalText(ctx, text, x + 1, y + 2, shade(st.fg, light));
  }

  // ---------- 背景：台北街景 ----------
  // 依調查（美術調查.md）：街屋寬窄高低參差、磁磚外牆每棟不同、每間店都有正面橫招牌、
  // 直招牌疊成一柱、外推鐵窗每戶不同、頂樓鐵皮加蓋＋水塔、騎樓擠滿機車。不畫架空電線。
  const CORE = root.GameCore || {};
  const W = 240;
  const GROUND_Y = CORE.GROUND_Y || 152; // 路緣
  const WALK_TOP = CORE.WALK_TOP || 122; // 人行道最後面，騎樓地面
  const ARCADE_H = 15; // 騎樓高度
  const FLOOR_H = 11;

  function hash(n) {
    let h = (n * 374761393) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function rect(ctx, x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // 101：每隔一段距離經過一次（只是遠景，台灣感主要靠前景）
  function draw101(ctx, x, base, T) {
    const c = T.tower;
    const l = T.towerLine;
    rect(ctx, x + 7, base - 96, 2, 10, c);
    rect(ctx, x + 5, base - 86, 6, 6, c);
    for (let k = 0; k < 8; k++) {
      const y = base - 80 + k * 8;
      rect(ctx, x + 1, y, 14, 2, c);
      rect(ctx, x + 2, y + 2, 12, 6, c);
      rect(ctx, x + 2, y + 1, 12, 1, l);
    }
    rect(ctx, x + 3, base - 16, 10, 16, c);
    rect(ctx, x - 2, base - 8, 20, 8, c);
  }

  function drawFar(ctx, scrollX, T) {
    const off = Math.floor(scrollX * 0.25);
    const base = WALK_TOP - 30;
    const step = 22;
    const i0 = Math.floor(off / step) - 1;
    for (let i = i0; i < i0 + 13; i++) {
      const x = i * step - off;
      if (((i % 40) + 40) % 40 === 5) {
        draw101(ctx, x, WALK_TOP - 20, T);
        continue;
      }
      const h = 20 + Math.floor(hash(i) * 34);
      const w = 16 + Math.floor(hash(i + 99) * 6);
      rect(ctx, x, base - h, w, h + 30, hash(i + 7) > 0.5 ? T.far : T.farDark);
      for (let wy = base - h + 4; wy < base; wy += 6) {
        for (let wx = 3; wx < w - 3; wx += 5) if (hash(i * 31 + wy * 7 + wx) > 0.5) rect(ctx, x + wx, wy, 2, 2, T.farWin);
      }
    }
  }

  // 外牆：二丁掛磚紅、米色馬賽克、淺藍馬賽克、白磁磚、磨石子
  const FACADES = [
    { base: '#a8664a', line: '#8c4a32', kind: 'brick' },
    { base: '#b87458', line: '#985a42', kind: 'brick' },
    { base: '#e2d6b8', line: '#ccbe9c', kind: 'mosaic' },
    { base: '#bccfda', line: '#a2b6c4', kind: 'mosaic' },
    { base: '#ecebe2', line: '#d2d0c6', kind: 'tile' },
    { base: '#d6b4a4', line: '#c09888', kind: 'speckle' },
  ];
  function drawFacade(ctx, x, y, w, h, fc, seed) {
    rect(ctx, x, y, w, h, fc.base);
    ctx.fillStyle = fc.line;
    if (fc.kind === 'brick') {
      for (let yy = 1; yy < h; yy += 2) for (let xx = (yy % 4 === 1 ? 0 : 2); xx < w; xx += 4) ctx.fillRect(x + xx, y + yy, 1, 1);
    } else if (fc.kind === 'mosaic') {
      for (let yy = 0; yy < h; yy += 2) for (let xx = (yy % 4 ? 1 : 0); xx < w; xx += 2) if (hash(seed + xx * 7 + yy * 13) < 0.5) ctx.fillRect(x + xx, y + yy, 1, 1);
    } else if (fc.kind === 'tile') {
      for (let yy = 3; yy < h; yy += 4) ctx.fillRect(x, y + yy, w, 1);
      for (let xx = 3; xx < w; xx += 4) ctx.fillRect(x + xx, y, 1, h);
    } else {
      for (let k = 0; k < (w * h) / 6; k++) ctx.fillRect(x + Math.floor(hash(seed + k) * w), y + Math.floor(hash(seed + k + 500) * h), 1, 1);
    }
  }

  const SIGN_COLORS = ['#e8262b', '#ffd400', '#1f5fbf', '#12a150', '#f4f4f0', '#f07818'];
  const SIGN_INK = { '#e8262b': '#ffffff', '#ffd400': '#d01818', '#1f5fbf': '#ffffff', '#12a150': '#ffffff', '#f4f4f0': '#d01818', '#f07818': '#ffffff' };
  const CAGE_COLORS = ['#e8e8e4', '#a04a32', '#a8b0b8', '#4a7a5a', '#e8e8e4'];
  const AWNING_COLORS = ['#3a9a6a', '#3a6aa8', '#c8a040'];
  const TIN_COLORS = [['#3a78b5', '#5a98d0'], ['#4e9a5b', '#6cb878'], ['#b5483a', '#d0685a']];

  // 招牌上的「字」用色塊示意（太小放不下真的字），塞滿不留白
  function signMarks(ctx, x, y, w, h, ink, seed, vertical) {
    // 每個「字」是一格 3×3（直招牌）或 4×4（橫招牌）的密集點，遠看像筆畫多的中文字，不像英文字母
    ctx.fillStyle = ink;
    const size = vertical ? 3 : 4;
    const cells = [];
    if (vertical) for (let yy = 1; yy + size <= h - 1; yy += size + 1) cells.push([x + Math.floor((w - size) / 2), y + yy]);
    else for (let xx = 2; xx + size <= w - 1; xx += size + 2) cells.push([x + xx, y + Math.floor((h - size) / 2)]);
    cells.forEach(([cx, cy], n) => {
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
          const edge = j === 0 || i === 0 || j === size - 1; // 外框多半有筆畫
          if (hash(seed * 31 + n * 17 + j * 5 + i) < (edge ? 0.8 : 0.45)) ctx.fillRect(cx + i, cy + j, 1, 1);
        }
      }
    });
  }

  // 一塊地上的一棟街屋
  function drawLot(ctx, id, x, w, T) {
    const r = (k) => hash(id * 17 + k);
    const groundY = WALK_TOP - (r(30) < 0.3 ? 1 : 0); // 相鄰店家地坪差一點
    if (r(9) < 0.08 && w >= 28) {
      // 都更工地：鷹架＋綠色圍籬
      for (let sx = 1; sx < w; sx += 6) rect(ctx, x + sx, WALK_TOP - 58, 1, 44, T.scaffold);
      for (let sy = WALK_TOP - 58; sy < WALK_TOP - 14; sy += 8) rect(ctx, x, sy, w, 1, T.scaffold);
      rect(ctx, x, WALK_TOP - 14, w, 14, T.fence);
      for (let sx = 0; sx < w; sx += 8) rect(ctx, x + sx + 2, WALK_TOP - 10, 4, 3, T.fenceLight);
      return;
    }
    const floors = 2 + Math.floor(r(1) * 4); // 2～5 樓（騎樓上面）
    const top = groundY - ARCADE_H - floors * FLOOR_H - 2;
    const d = (c) => shade(c, T.wallLight ?? 1); // 天黑時外牆、鐵皮、鐵窗跟著變暗，亮著的窗戶不變
    const f0 = FACADES[Math.floor(r(2) * FACADES.length)];
    const fc = { ...f0, base: d(f0.base), line: d(f0.line) };
    drawFacade(ctx, x, top, w, groundY - ARCADE_H - top, fc, id * 101);
    rect(ctx, x, top, w, 1, fc.line); // 女兒牆
    // 頂樓鐵皮加蓋：蓋滿屋頂
    if (r(3) < 0.75) {
      const [tin, tinL] = TIN_COLORS[Math.floor(r(4) * 3)].map(d);
      const th = 6 + Math.floor(r(5) * 3);
      rect(ctx, x + 1, top - th, w - 2, th, tin);
      for (let sx = 2; sx < w - 2; sx += 2) rect(ctx, x + sx, top - th, 1, th, tinL);
      rect(ctx, x, top - th - 1, w, 1, tinL);
    }
    if (r(6) < 0.7) {
      // 不鏽鋼水塔
      const tx = x + 2 + Math.floor(r(7) * (w - 9));
      const ty = top - (r(3) < 0.75 ? 16 : 8);
      rect(ctx, tx, ty, 6, 7, d('#c8ccd0'));
      rect(ctx, tx + 1, ty, 1, 7, d('#eef0f2'));
      rect(ctx, tx, ty + 7, 1, 2, '#808890');
      rect(ctx, tx + 5, ty + 7, 1, 2, '#808890');
    }
    // 樓層：窗戶、外推鐵窗（每戶不同）、雨棚、冷氣
    const perRow = w >= 24 ? 2 : 1;
    const ww = perRow === 2 ? Math.floor((w - 6) / 2) - 2 : w - 8;
    for (let f = 0; f < floors; f++) {
      const fy = top + 3 + f * FLOOR_H;
      for (let k = 0; k < perRow; k++) {
        const wx = x + 3 + k * (ww + 4);
        const u = r(40 + f * 7 + k);
        const lit = r(200 + f * 7 + k) < (T.lit ?? 1); // 晚上有些人家沒開燈
        rect(ctx, wx, fy + 1, ww, 6, lit ? T.win : T.winDark);
        if (lit) rect(ctx, wx, fy + 1, ww, 1, T.winLight);
        if (u < 0.65) {
          const cage = d(CAGE_COLORS[Math.floor(r(60 + f * 7 + k) * CAGE_COLORS.length)]);
          rect(ctx, wx - 1, fy, ww + 2, 1, cage);
          rect(ctx, wx - 1, fy + 7, ww + 2, 1, cage);
          for (let bx = 0; bx <= ww + 1; bx += 2) rect(ctx, wx - 1 + bx, fy, 1, 8, cage);
          rect(ctx, wx - 1, fy + 8, ww + 2, 1, 'rgba(0,0,0,0.25)'); // 外推的影子
          if (u < 0.35) for (let px = 1; px < ww; px += 3) rect(ctx, wx + px, fy + 5, 2, 2, '#4a9a40'); // 盆栽
        } else if (u < 0.85) {
          const aw = d(AWNING_COLORS[Math.floor(r(80 + f) * 3)]);
          rect(ctx, wx - 1, fy - 1, ww + 2, 2, aw);
          rect(ctx, wx - 1, fy + 1, ww + 2, 1, 'rgba(0,0,0,0.2)');
        }
        if (r(90 + f * 3 + k) < 0.4) {
          rect(ctx, wx + ww - 5, fy + 8, 5, 2, T.ac);
          rect(ctx, wx + ww - 4, fy + 8, 2, 1, T.acDark);
        }
      }
    }
    // 外牆管線
    if (r(12) < 0.4) rect(ctx, x + w - 2, top + 2, 1, groundY - ARCADE_H - top - 2, '#8a8c90');
    // 二、三樓的診所／補習班招牌
    if (floors >= 3 && r(13) < 0.5) {
      const col = SIGN_COLORS[Math.floor(r(14) * SIGN_COLORS.length)];
      const by = top + 3 + (floors - 2) * FLOOR_H + 7;
      rect(ctx, x + 2, by, w - 4, 5, col);
      signMarks(ctx, x + 2, by - 1, w - 4, 7, SIGN_INK[col], id, false);
    }
    // 騎樓：暗處、柱子、店內或鐵捲門、機車
    const ay = groundY - ARCADE_H;
    rect(ctx, x, ay, w, groundY - ay, T.arcade);
    if (r(15) < 0.3) {
      rect(ctx, x + 3, ay + 9, w - 6, groundY - ay - 9, T.shutter);
      for (let yy = ay + 10; yy < groundY; yy += 2) rect(ctx, x + 3, yy, w - 6, 1, T.shutterLine);
    } else {
      rect(ctx, x + 3, ay + 9, w - 6, 3, '#f0d890'); // 店裡的燈
    }
    rect(ctx, x, ay, 2, groundY - ay, T.pillar);
    // 正面橫招牌：每間店一塊，寬度跟店面一樣，高低錯開
    const col = SIGN_COLORS[Math.floor(r(16) * SIGN_COLORS.length)];
    const sy = ay - 1 + (r(17) < 0.5 ? 0 : 1);
    rect(ctx, x, sy, w, 9, '#303038');
    rect(ctx, x + 1, sy + 1, w - 2, 7, col);
    signMarks(ctx, x + 1, sy + 1, w - 2, 7, SIGN_INK[col], id * 3, false);
    // 騎樓裡的機車，擠滿
    const n = Math.floor((w - 3) / 9);
    for (let k = 0; k < n; k++) if (r(20 + k) < 0.85) drawScooter(ctx, x + 2 + k * 9, groundY - 7, Math.floor(r(25 + k) * SCOOTER_COLORS.length), T);
  }

  // 建築物交界處的直招牌（2～3 塊疊成一柱）
  function drawVerticalSigns(ctx, id, x, T) {
    const r = (k) => hash(id * 23 + k);
    if (r(1) > 0.3) return;
    let y = WALK_TOP - ARCADE_H - 4;
    const n = 2 + Math.floor(r(2) * 2);
    for (let k = 0; k < n; k++) {
      const h = 14 + Math.floor(r(3 + k) * 3) * 4;
      y -= h + 1;
      const col = SIGN_COLORS[Math.floor(r(10 + k) * SIGN_COLORS.length)];
      rect(ctx, x - 3, y, 7, h, '#303038');
      rect(ctx, x - 2, y + 1, 5, h - 2, col);
      signMarks(ctx, x - 2, y + 1, 5, h - 2, SIGN_INK[col], id + k, true);
      rect(ctx, x + 4, y + 2, 1, 1, '#505058'); // 固定在牆上的鐵架
      rect(ctx, x + 4, y + h - 3, 1, 1, '#505058');
    }
  }

  // 每 96 像素是一段，切成寬窄不同的幾塊地
  const LOT_PATTERNS = [[28, 20, 16, 32], [36, 28, 32], [20, 20, 28, 28], [16, 28, 24, 28], [32, 16, 48], [24, 40, 32]];
  const CHUNK = 96;
  function lotsInChunk(c) {
    const pat = LOT_PATTERNS[Math.floor(hash(c * 7 + 1) * LOT_PATTERNS.length)];
    let x = 0;
    return pat.map((w, k) => {
      const lot = { id: c * 8 + k, x, w };
      x += w;
      return lot;
    });
  }

  const SCOOTER_COLORS = ['#e8e8e8', '#d04040', '#3c6cc0', '#f0c040', '#40a060', '#303038', '#f0a0b0'];
  function drawScooter(ctx, x, y, color, T) {
    const body = shade(SCOOTER_COLORS[color % SCOOTER_COLORS.length], T.light);
    rect(ctx, x + 1, y + 4, 3, 3, '#202028');
    rect(ctx, x + 6, y + 4, 3, 3, '#202028');
    rect(ctx, x + 2, y + 2, 7, 3, body);
    rect(ctx, x + 1, y, 2, 3, body);
    rect(ctx, x + 4, y + 1, 4, 1, '#303038');
  }

  // 人行道上的郵筒（綠色一般、紅色限時）
  function drawMailbox(ctx, x, T) {
    const y = WALK_TOP + 2;
    for (const [dx, c, d] of [[0, '#2c9a48', '#1c6a30'], [7, '#d83c30', '#982820']]) {
      rect(ctx, x + dx, y, 6, 9, shade(c, T.light));
      rect(ctx, x + dx, y, 6, 2, shade(d, T.light));
      rect(ctx, x + dx + 1, y + 3, 4, 1, '#202028');
      rect(ctx, x + dx + 2, y + 9, 2, 3, shade(d, T.light));
    }
  }

  // 12-11 通關的清晨：太陽從右邊的大樓後面慢慢升起（k：0～1），點陣的圓和一圈圈光暈
  const SUN_X = 196;
  // 點陣的實心圓（一排一排畫，邊緣是方格）
  function pixDisc(ctx, cx, cy, r, c, a) {
    ctx.globalAlpha = a;
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.round(Math.sqrt(r * r - dy * dy));
      rect(ctx, cx - w, cy + dy, w * 2 + 1, 1, c);
    }
    ctx.globalAlpha = 1;
  }
  const sunY = (k) => Math.round(72 - 46 * k); // 升到屋頂上面
  function drawSun(ctx, k) {
    const cy = sunY(k);
    pixDisc(ctx, SUN_X, cy, 26, '#f8d8a0', 0.18 * k);
    pixDisc(ctx, SUN_X, cy, 18, '#fce4b0', 0.28 * k);
    pixDisc(ctx, SUN_X, cy, 11, '#fff0c8', 0.5 * k);
    pixDisc(ctx, SUN_X, cy, 7, '#fff8e0', k);
  }

  function drawStreet(ctx, scrollX, T) {
    rect(ctx, 0, 0, W, 50, T.sky[0]);
    rect(ctx, 0, 50, W, 30, T.sky[1]);
    rect(ctx, 0, 80, W, WALK_TOP - 80, T.sky[2]);
    if (T.stars > 0) {
      // 夜晚的星星和月亮（不跟著捲動，很遠）
      ctx.globalAlpha = T.stars;
      for (let i = 0; i < 28; i++) rect(ctx, Math.floor(hash(i + 500) * W), Math.floor(hash(i + 900) * 70), 1, 1, i % 5 ? '#c8d4f8' : '#ffffff');
      rect(ctx, 200, 14, 8, 8, '#f8f0c8');
      rect(ctx, 199, 16, 10, 4, '#f8f0c8');
      rect(ctx, 202, 13, 4, 10, '#f8f0c8');
      rect(ctx, 204, 15, 3, 3, '#e0d4a0');
      ctx.globalAlpha = 1;
    }
    if (T.sun > 0) drawSun(ctx, T.sun);
    drawFar(ctx, scrollX, T);
    ctx.fillStyle = T.farHaze;
    ctx.fillRect(0, 0, W, WALK_TOP);
    // 街屋跟著地面一起捲
    const off = Math.floor(scrollX);
    const c0 = Math.floor(off / CHUNK) - 1;
    const edges = [];
    for (let c = c0; c <= c0 + 3; c++) {
      for (const lot of lotsInChunk(c)) {
        const x = c * CHUNK + lot.x - off;
        if (x > W || x + lot.w < -40) continue;
        drawLot(ctx, lot.id, x, lot.w, T);
        edges.push([lot.id, x]);
      }
    }
    for (const [id, x] of edges) drawVerticalSigns(ctx, id, x, T);
    // 霧：背景調淡、對比壓低，前景的障礙物和抽菸的人才跳得出來（12-07 試玩：畫面太花）
    ctx.fillStyle = T.haze;
    ctx.fillRect(0, 0, W, WALK_TOP);
    if (T.sun > 0) {
      // 清晨的陽光灑在街上：右上方暖暖的一大圈光
      for (const r of [150, 110, 70]) pixDisc(ctx, SUN_X, sunY(T.sun), r, '#ffd8a0', 0.16 * T.sun);
    }
    // 人行道（紅磚和灰磚交錯）
    rect(ctx, 0, WALK_TOP, W, GROUND_Y - WALK_TOP, T.walk);
    for (let y = WALK_TOP + 3; y < GROUND_Y; y += 4) {
      const shift = ((y - WALK_TOP) / 4) % 2 ? 4 : 0;
      for (let x = -(off % 8) - 8 + shift; x < W; x += 8) rect(ctx, x, y, 1, 4, T.walkLine);
      rect(ctx, 0, y, W, 1, T.walkLine);
    }
    for (let c = c0; c <= c0 + 3; c++) if (hash(c * 5 + 3) < 0.35) drawMailbox(ctx, c * CHUNK + 50 - off, T);
    // 路緣和馬路（只露出一點）
    rect(ctx, 0, GROUND_Y, W, 2, T.curb);
    rect(ctx, 0, GROUND_Y + 2, W, 160 - GROUND_Y - 2, T.road);
    for (let x = -(off % 24); x < W; x += 24) rect(ctx, x, GROUND_Y + 5, 12, 1, T.roadLine);
  }

  // ---------- 障礙物 ----------
  // 號誌：上面車用燈、下面小綠人
  function drawSignal(ctx, x, top, time, T) {
    const f = T.light;
    // 柱子不會撞：不加外框、顏色淡一點，看起來像背景；有外框的燈箱才會撞
    rect(ctx, x + 1, top + 14, 2, GROUND_Y - top - 14, shade('#8a909a', f));
    rect(ctx, x + 1, top + 14, 1, GROUND_Y - top - 14, shade('#a8aeb6', f));
    rect(ctx, x - 3, top - 1, 10, 16, OUTLINE);
    rect(ctx, x + 3, top + 17, 10, 12, OUTLINE);
    rect(ctx, x - 2, top, 8, 14, shade('#2a3038', f));
    const green = CORE.signalGreen ? CORE.signalGreen(time) : Math.floor(time / 3) % 2 === 0; // 和規則用同一個燈號
    rect(ctx, x, top + 2, 4, 4, green ? '#4a2424' : '#f04838');
    rect(ctx, x, top + 8, 4, 4, green ? '#48e070' : '#1c3a24');
    rect(ctx, x + 4, top + 18, 8, 10, shade('#2a3038', f));
    if (green) drawSprite(ctx, WALKER[Math.floor(time * 4) % 2], x + 5, top + 19);
    else drawSprite(ctx, STOPPER, x + 5, top + 19);
  }

  // 行道樹（台灣欒樹）；可以有黑冠麻鷺站在上面
  // heron：false（沒有麻鷺）、'down'（縮脖子）、'up'（伸長）
  function drawTree(ctx, x, top, time, heron, T) {
    const f = T.light;
    const trunk = shade('#7a5434', f);
    const leaf = shade('#3a8c40', f);
    const leafDark = shade('#2a6a32', f);
    const leafLight = shade('#6cb44c', f);
    const flower = shade('#e8c040', f);
    rect(ctx, x - 1, top + 15, 6, GROUND_Y - top - 15, OUTLINE);
    rect(ctx, x - 6, top - 1, 16, 18, OUTLINE);
    rect(ctx, x - 8, top + 2, 20, 12, OUTLINE);
    rect(ctx, x, top + 16, 4, GROUND_Y - top - 16, trunk);
    rect(ctx, x + 1, top + 16, 1, GROUND_Y - top - 16, shade('#946a44', f));
    rect(ctx, x - 5, top, 14, 16, leaf);
    rect(ctx, x - 7, top + 3, 18, 10, leaf);
    rect(ctx, x - 7, top + 11, 18, 2, leafDark);
    for (const [dx, dy] of [[-4, 2], [3, 1], [6, 6], [-5, 8], [1, 9]]) rect(ctx, x + dx, top + dy, 3, 2, leafLight);
    for (const [dx, dy] of [[-2, 4], [7, 9], [0, 12]]) rect(ctx, x + dx, top + dy, 1, 1, flower);
    // 樹穴
    rect(ctx, x - 4, GROUND_Y - 2, 12, 2, shade('#6a5a48', f));
    if (heron) {
      const spr = BIRDS.heron.frames[heron === 'up' ? 1 : 0];
      drawSprite(ctx, spr, x - 4, top - spr.h, { light: f, outline: true });
    }
  }

  // 吊車：鋼索＋H 型鋼梁
  // cable：鋼索一段一段的位置（和判定範圍相同，由 game-core.js 的 obstacleRects 算好）
  function drawCrane(ctx, cable, beamX, beamY, T) {
    const f = T.light;
    const endX = beamX + 10;
    for (const c of cable) {
      rect(ctx, c.x, c.y, 2, c.h, shade('#2c3038', f));
      rect(ctx, c.x + 1, c.y, 1, c.h, shade('#4a505a', f));
    }
    // 12-09 試玩：原本是一塊橘色板子 → 吊鉤掛著一捆鋼筋（判定範圍和以前一樣：鉤子 3×3、鋼筋 22×5）
    // 吊鉤：灰色的鉤子
    rect(ctx, endX - 2, beamY - 4, 5, 4, OUTLINE);
    rect(ctx, endX - 1, beamY - 3, 3, 1, shade('#b8bcc4', f));
    rect(ctx, endX - 1, beamY - 2, 1, 2, shade('#9098a4', f));
    rect(ctx, endX + 1, beamY - 2, 1, 1, shade('#9098a4', f));
    // 一捆鋼筋：三根長短不齊的生鏽鐵條（每根自己描邊，兩端參差），上面有一節一節的螺紋；兩條黃色吊帶綁住
    const bars = [[0, 0, 20], [2, 2, 22], [1, 4, 21]]; // [從第幾格開始, 第幾行, 到第幾格]
    for (const [x0, row, x1] of bars) rect(ctx, beamX + x0 - 1, beamY + row - 1, x1 - x0 + 2, 3, OUTLINE);
    for (const [x0, row, x1] of bars) {
      rect(ctx, beamX + x0, beamY + row, x1 - x0, 1, shade('#b06c3c', f));
      for (let x = x0 + 1; x < x1; x += 2) rect(ctx, beamX + x, beamY + row, 1, 1, shade('#6a3c20', f)); // 螺紋
      rect(ctx, beamX + x0, beamY + row, 1, 1, shade('#e8b080', f)); // 左邊的切口
      rect(ctx, beamX + x1 - 1, beamY + row, 1, 1, shade('#e8b080', f)); // 右邊的切口
    }
    for (const x of [5, 15]) {
      rect(ctx, beamX + x - 1, beamY - 1, 4, 7, OUTLINE);
      rect(ctx, beamX + x, beamY - 1, 2, 7, shade('#f0c030', f));
    }
  }

  // 招牌障礙物的背景：一棟比較高的大樓（不會撞），畫在行人後面。素色、淡，免得搶走招牌的注意力。
  function drawSignBuilding(ctx, x, T) {
    const bx = x - 10;
    const bottom = WALK_TOP - ARCADE_H;
    const d = (c) => shade(c, T.wallLight ?? 1);
    rect(ctx, bx, 0, 30, bottom, d('#c9b8a4'));
    rect(ctx, bx + 29, 0, 1, bottom, d('#b09c88'));
    for (let fy = 4; fy < bottom - 8; fy += FLOOR_H) {
      const lit = (k) => (T.lit ?? 1) < 1 && hash(fy * 7 + k) < (T.lit ?? 1); // 不用 x：跟著捲動會一直閃
      rect(ctx, bx + 3, fy, 6, 6, lit(1) ? T.win : d('#8a98a8'));
      rect(ctx, bx + 21, fy, 6, 6, lit(2) ? T.win : d('#8a98a8'));
    }
    ctx.fillStyle = T.haze;
    ctx.fillRect(bx, 0, 30, bottom);
  }
  // 招牌本體：一串直立招牌，用鐵架釘在牆上
  function drawSignColumn(ctx, x, signs, T) {
    const f = T.signLight ?? T.light; // 招牌晚上亮燈，不跟著變暗
    for (const s of signs) {
      rect(ctx, x - 2, s.y + 2, 2, 1, shade('#505058', f));
      rect(ctx, x - 2, s.y + s.h - 3, 2, 1, shade('#505058', f));
      drawSignBoard(ctx, s.text, s.style, x, s.y, f);
    }
  }

  // 珠頸斑鳩的叫聲：點陣對話框，尾巴指向後面的斑鳩，「咕固菇」三個字一起出現。
  // 每個字 12×12，四周留白，字才不會壓到外框。框寬 = 字數 × 12 + 6。
  function bubbleRows(n) {
    const w = n * 12 + 6;
    const fill = (a, m, b) => a + m.repeat(w - a.length - b.length) + b;
    return [fill('..', 'k', '..'), fill('.k', 'w', 'k.'), ...Array(12).fill(fill('k', 'w', 'k')), fill('.kW', 'W', 'Wk.'), fill('..', 'k', '..')];
  }
  const bubbleSprites = {};
  const BUBBLE_TAIL = ['kk...', 'kwkk.', '.kwwk'];
  function drawCoo(ctx, x, y, alpha, text = '咕固菇') {
    const chars = [...text];
    const spr = bubbleSprites[chars.length] || (bubbleSprites[chars.length] = sprite(bubbleRows(chars.length)));
    ctx.globalAlpha = alpha;
    const bx = Math.round(x);
    const by = Math.round(y);
    // 尾巴在左下，指向斑鳩
    BUBBLE_TAIL.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '.') rect(ctx, bx - 2 + i, by + 13 + j, 1, 1, ch === 'k' ? OUTLINE : '#f8f8f4');
    }));
    ctx.drawImage(spriteCanvas(spr, false, 1, false), bx, by);
    chars.forEach((ch, i) => ctx.drawImage(glyph(ch, '#6a3c2c'), bx + 3 + i * 12, by + 2));
    ctx.globalAlpha = 1;
  }

  // ---------- 報紙照片用（E） ----------
  // 撞壞的無人機：右邊螺旋槳斷掉歪一邊，機身有裂痕
  const BROKEN_DRONE = sprite([
    'GGGG..........',
    '...K.......G..',
    '..kkkkkkkkk.G.',
    '.kwwwwkwwwwwk.',
    'kwwBwwwkwwrwwk',
    '.kwwwwwwkwwwk.',
    '..kkkKkkKkkk..',
    '.....kbbk.....',
  ]);
  // 警察（面向左，和路人一樣 10×20）：深藍帽子、淺藍制服、手往前指
  const POLICE = sprite([
    '...nnnn...',
    '..nnynnn..',
    '.kkkkkkk..',
    '..ssssss..',
    '..sesess..',
    '..ssssss..',
    '...ssss...',
    '..BBBBBB..',
    '.BBByBBBB.',
    'ssBBBBBBB.',
    '...BBBBBs.',
    '...BBBBBs.',
    '..kkkkkk..',
    '..nnnnnn..',
    '..nn..nn..',
    '..nn..nn..',
    '..nn..nn..',
    '..nn..nn..',
    '..nn..nn..',
    '.kkk.kkk..',
  ]);
  // 玩家：坐在電腦前，嚇到轉過頭（面向左），手上拿著遙控器
  // 12-09 試玩：原本刺刺短髮像男生；黃色連帽衣怪怪的 → 改成蓬蓬的香菇頭（齊瀏海、到耳朵），不像典型男生、也不像長髮女生
  const GAMER = sprite([
    '..kkkkkk..',
    '.kkkkkkkk.',
    'kkkkkkkkkk',
    '.kkwswskk.',
    '.kssssssk.',
    '...srrs...',
    '...srrs...',
    '....ss....',
    '..oooooo..',
    '.ooooooo..',
    'KKsooooo..',
    'KK.ooooo..',
    '...oooooo.',
  ]);

  // 玩家側面：面向右邊的螢幕，專心在玩（被抓動畫破門前，E2）
  const GAMER_PLAY = sprite([
    '.kkkkkk...',
    'kkkkkkkk..',
    'kkkkkkkkk.',
    'kkkkkkkss.',
    'kkkkksses.',
    'kkkkssss..',
    '.kkssss...',
    '....ss....',
    '..oooooo..',
    '.oooooooo.',
    '.ooooooss.',
    '.oooooo.ss',
    '..oooooo..',
  ]);

  const api = {
    THEMES, COLORS, DRONE, PEOPLE, BIRDS, WALKER, STOPPER, ANGRY, SIGN_TEXTS, SIGN_STYLES,
    drawSprite, person, passerby, DOG, CHESS_TABLE, BUS_STOP, RING, NHERON, delivery, biker, drawStall, HOTPOT_TABLE, setOutline, mixTheme, setAmbient, loadFont, drawVerticalText, signSize, drawSignBoard,
    drawStreet, drawSignal, drawTree, drawCrane, drawSignBuilding, drawSignColumn, drawCoo, drawScooter, drawMailbox, draw101, shade, BROKEN_DRONE, POLICE, GAMER, GAMER_PLAY,
  };
  root.Sprites = api;
})(this);
