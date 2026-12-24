// 喵喵卡丁車 — 16 條賽道（台灣盃、貓咪盃、寶島盃、喵星盃 各 4 條）
// pts：控制點 [x, z, 高度]（公尺），會連成封閉曲線；起跑線在第一個點
// feat：位置用 0~1 表示在一圈中的比例
//   boxes 道具箱排、pads [位置, 左右偏移, 長度] 加速帶、jumps 跳台、coins [位置, 偏移, 數量] 小魚乾
'use strict';
(function (root) {
const lemniscate = (a, b, n, y0, dy) => {   // 8 字形（雲上貓跳台），交叉處一上一下
  const pts = [];
  // 起跑線放在環圈的直線上，不在交叉點
  for (let i = 0; i < n; i++) { const t = ((i + 2.5) / n) * Math.PI * 2; pts.push([a * Math.sin(t), b * Math.sin(t) * Math.cos(t), y0 + dy * Math.cos(t)]); }
  return pts;
};
const TRACKS = [
  // ───────────── 台灣盃 ─────────────
  {
    id: 'nightmarket', cup: 0, name: '夜市大街', sub: '燈籠、攤販、香雞排的味道', emoji: '🏮',
    width: 16.5, shoulder: 3.5,
    pts: [[0, 0], [90, 0], [150, -5], [195, 15], [215, 55], [205, 100], [170, 120], [130, 110], [95, 125], [80, 165], [50, 200], [0, 210], [-55, 200], [-90, 165], [-95, 115], [-75, 75], [-80, 35], [-55, 5]],
    feat: { boxes: [0.13, 0.46, 0.76], pads: [[0.06, 0, 10], [0.6, 3, 8]], jumps: [], coins: [[0.2, -3, 5], [0.38, 3, 5], [0.68, 0, 6], [0.9, -3, 5]] },
    look: { cut: 'plank', scene: 'nightmarket', night: true, sky: ['#0b0b2e', '#3a1f5c'], fog: ['#2a1840', 60, 260], ground: '#3b3346', road: '#3d3b45', curb: ['#ff4757', '#fff3e0'], sun: ['#9fb6ff', 0.55], hemi: ['#8a7cff', '#3b2a1a', 0.75] },
  },
  {
    id: 'tamsui', cup: 0, name: '淡水河堤夕陽', sub: '沿著河岸追夕陽', emoji: '🌅',
    width: 16.5, shoulder: 5,
    pts: [[0, 0], [120, -10], [230, 0], [310, 30], [350, 90], [330, 150], [270, 175], [200, 160], [140, 175], [90, 215], [20, 230], [-60, 215], [-120, 170], [-130, 100], [-100, 45], [-55, 12]],
    feat: { boxes: [0.12, 0.42, 0.72], pads: [[0.05, -3, 10], [0.33, 3, 8], [0.85, 0, 10]], jumps: [0.6], coins: [[0.18, 0, 6], [0.5, -3, 5], [0.66, 3, 5], [0.93, 0, 6]] },
    look: { scene: 'tamsui', sky: ['#4a5bbf', '#ffb36b'], fog: ['#f7a072', 120, 520], ground: '#7bbf5e', road: '#5a5866', curb: ['#ff6b4a', '#ffffff'], sun: ['#ffc78a', 1.25], hemi: ['#ffd6b0', '#4a6b3a', 0.7], sunDir: [-1, 0.35, -0.4] },
  },
  {
    id: 'yangming', cup: 0, name: '陽明山花季', sub: '櫻花、杜鵑和上上下下的山路', emoji: '🌸',
    width: 15.5, shoulder: 4,
    pts: [[0, 0, 0], [100, -15, 4], [180, 10, 9], [215, 70, 14], [190, 130, 18], [130, 140, 20], [85, 115, 20], [45, 140, 19], [40, 200, 16], [85, 250, 13], [60, 300, 10], [-10, 305, 8], [-70, 270, 6], [-95, 200, 5], [-80, 130, 4], [-100, 70, 2], [-70, 20, 0]],
    feat: { boxes: [0.14, 0.43, 0.74], pads: [[0.08, 0, 8], [0.56, -2.5, 8]], jumps: [0.66], coins: [[0.22, 0, 5], [0.35, -3, 5], [0.6, 3, 5], [0.86, 0, 6]] },
    look: { cut: 'dirt', scene: 'yangming', sky: ['#6fb7ff', '#e8f4ff'], fog: ['#dfeefc', 90, 420], ground: '#69b35a', road: '#56545e', curb: ['#ff7aa8', '#ffffff'], sun: ['#fff4dc', 1.35], hemi: ['#d8ecff', '#4c7a3c', 0.75] },
  },
  {
    id: 'jiufen', cup: 0, name: '九份山城', sub: '紅燈籠、窄巷、遠方的海', emoji: '🍵',
    width: 15, shoulder: 2.5,
    pts: [[0, 0, 0], [70, -5, 3], [120, 20, 7], [130, 70, 11], [100, 105, 14], [55, 95, 15], [30, 120, 15], [45, 165, 13], [95, 180, 11], [130, 215, 9], [110, 260, 8], [50, 270, 7], [0, 240, 6], [-30, 190, 5], [-70, 170, 4], [-95, 120, 3], [-80, 60, 2], [-50, 15, 1]],
    feat: { boxes: [0.15, 0.45, 0.75], pads: [[0.04, 0, 8], [0.52, 2.5, 8]], jumps: [0.88], coins: [[0.25, 0, 5], [0.4, 2.5, 4], [0.63, -2.5, 5], [0.8, 0, 5]] },
    look: { scene: 'jiufen', night: true, sky: ['#1b1f4d', '#c86b6b'], fog: ['#5a3d5c', 70, 300], ground: '#4a4a3f', road: '#4d4a50', curb: ['#d63031', '#ffeaa7'], sun: ['#ffb38a', 0.6], hemi: ['#b38aff', '#3a2a20', 0.8] },
  },
  // ───────────── 貓咪盃 ─────────────
  {
    id: 'rooftop', cup: 1, name: '貓咪公寓屋頂', sub: '從這棟跳到那棟！', emoji: '🏠',
    width: 16.5, shoulder: 1.5,
    pts: [[0, 0, 14], [110, 0, 14], [170, 10, 14], [200, 50, 14], [200, 130, 15], [170, 170, 15], [110, 180, 15], [60, 160, 14], [20, 175, 14], [-30, 200, 14], [-90, 190, 15], [-120, 150, 15], [-115, 80, 14], [-90, 30, 14], [-50, 5, 14]],
    feat: { boxes: [0.12, 0.44, 0.74], pads: [[0.18, 0, 8], [0.51, 0, 8], [0.81, 0, 8]], jumps: [0.22, 0.55, 0.85], coins: [[0.3, 0, 5], [0.4, -3, 4], [0.65, 3, 5], [0.95, 0, 5]] },
    look: { scene: 'rooftop', sky: ['#5aa9ff', '#cfe8ff'], fog: ['#cfe3f5', 120, 480], ground: '#8a8f9c', road: '#6b6f7a', curb: ['#ffb142', '#ffffff'], sun: ['#fff6e0', 1.3], hemi: ['#dbeeff', '#5a5a6a', 0.75], floor: 0 },
  },
  {
    id: 'fishmarket', cup: 1, name: '魚市場', sub: '漁獲、冰塊、海鷗搶魚', emoji: '🐟',
    width: 16, shoulder: 3.5,
    pts: [[0, 0], [100, 0], [160, 25], [175, 80], [140, 120], [150, 170], [200, 200], [210, 250], [160, 290], [90, 280], [50, 240], [0, 250], [-60, 240], [-100, 190], [-90, 130], [-110, 70], [-70, 20]],
    feat: { boxes: [0.14, 0.44, 0.73], pads: [[0.07, 0, 10], [0.62, -3, 8]], jumps: [0.36], coins: [[0.2, 3, 5], [0.5, 0, 6], [0.82, -3, 5], [0.92, 3, 4]] },
    look: { cut: 'plank', scene: 'fishmarket', sky: ['#7cc6ff', '#fff1d6'], fog: ['#e6f2f7', 110, 460], ground: '#b9c3c9', road: '#5d6670', curb: ['#1e90ff', '#ffffff'], sun: ['#fff3d6', 1.3], hemi: ['#e0f3ff', '#5a6a70', 0.75] },
  },
  {
    id: 'yarnfactory', cup: 1, name: '毛線工廠', sub: '巨大毛線球和輸送帶', emoji: '🧶',
    width: 15.5, shoulder: 3,
    pts: [[0, 0], [80, 0], [130, 20], [140, 70], [110, 100], [60, 95], [40, 125], [60, 160], [110, 170], [150, 200], [140, 250], [80, 265], [20, 250], [-20, 210], [-60, 200], [-90, 160], [-85, 100], [-60, 60], [-55, 20]],
    feat: { boxes: [0.13, 0.43, 0.75], pads: [[0.05, 0, 10], [0.28, 2.5, 8], [0.5, -2.5, 8], [0.7, 0, 8], [0.9, 2.5, 8]], jumps: [0.6], coins: [[0.2, 0, 5], [0.36, -3, 4], [0.56, 3, 5], [0.84, 0, 5]] },
    look: { scene: 'yarnfactory', indoor: true, sky: ['#ffd6e7', '#fff4e6'], fog: ['#ffe9f0', 80, 330], ground: '#e8c9a8', road: '#8c7a8f', curb: ['#ff6fa8', '#fff7a8'], sun: ['#fff0f5', 1.0], hemi: ['#fff0fa', '#b08070', 0.95] },
  },
  {
    id: 'cloudtower', cup: 1, name: '雲上貓跳台', sub: '8 字形空中賽道，別往下看', emoji: '☁️',
    width: 15.5, shoulder: 1.2,
    pts: lemniscate(175, 125, 18, 26, 9),
    feat: { boxes: [0.12, 0.38, 0.62, 0.88], pads: [[0.0, 0, 10], [0.25, 0, 8], [0.5, 0, 10], [0.75, 0, 8]], jumps: [0.32, 0.82], coins: [[0.18, 0, 5], [0.44, 3, 4], [0.68, 0, 5], [0.94, -3, 4]] },
    look: { scene: 'cloudtower', sky: ['#7a6cff', '#ffd1f0'], fog: ['#f3d9ff', 150, 600], ground: null, road: '#b4a6e8', curb: ['#ff8fd1', '#ffffff'], sun: ['#fff6ff', 1.25], hemi: ['#ffe6ff', '#8a7ad0', 0.95] },
  },
  // ───────────── 寶島盃 ─────────────
  {
    id: 'taipei101', cup: 2, name: '台北 101 跨年夜', sub: '煙火、高架橋，倒數一起衝', emoji: '🎆',
    width: 16.5, shoulder: 3,
    pts: [[0, 0, 0], [80, 0, 0], [150, -5, 0], [195, -35, 1], [205, -90, 3], [165, -125, 5], [105, -115, 7], [78, -60, 8.5], [68, 0, 9], [55, 55, 8], [25, 100, 6], [-30, 112, 4], [-75, 75, 2], [-85, 20, 1], [-50, -5, 0]],
    feat: { boxes: [0.12, 0.45, 0.75], pads: [[0.05, 0, 10], [0.5, 0, 8]], jumps: [], coins: [[0.22, 0, 5], [0.36, -3, 5], [0.62, 3, 5], [0.88, 0, 5]] },
    look: { cut: 'metal', cutLine: '#ffd43b', scene: 'taipei101', night: true, sky: ['#0a0a2a', '#33215a'], fog: ['#261a45', 70, 320], ground: '#2e2b3a', road: '#3a3944', curb: ['#ffd43b', '#ff5fa2'], sun: ['#a8b8ff', 0.55], hemi: ['#9a8cff', '#2a2030', 0.8], spots: { tower: [140, -62] } },
  },
  {
    id: 'kenting', cup: 2, name: '墾丁海灘', sub: '陽光、沙灘、衝浪板跳台', emoji: '🏖️',
    width: 16.5, shoulder: 5,
    pts: [[0, 0], [110, 0], [200, -15], [270, 10], [300, 70], [270, 130], [200, 150], [150, 120], [100, 140], [60, 190], [0, 210], [-70, 190], [-110, 140], [-112, 85], [-122, 35], [-80, -3]],
    feat: { boxes: [0.12, 0.44, 0.74], pads: [[0.06, 0, 10], [0.56, 3, 8]], jumps: [0.3, 0.83], coins: [[0.2, 0, 5], [0.4, -3, 5], [0.65, 3, 5], [0.92, 0, 5]] },
    look: { cut: 'sand', cutPost: '#e9ecef', scene: 'kenting', sky: ['#3fa9ff', '#bfeaff'], fog: ['#cdeeff', 140, 560], ground: '#f3dca2', road: '#6b6872', curb: ['#ff6b6b', '#ffffff'], sun: ['#fff4d6', 1.4], hemi: ['#e0f6ff', '#c9a86a', 0.8], sunDir: [0.4, 1, -0.5] },
  },
  {
    id: 'sunmoon', cup: 2, name: '日月潭', sub: '繞著湖跑，走木棧道抄近路', emoji: '🚣',
    width: 16, shoulder: 3.5,
    pts: [[0, 0, 0], [90, -10, 1], [170, 10, 3], [230, 60, 5], [240, 130, 6], [200, 190, 5], [130, 215, 3], [60, 200, 2], [0, 230, 2], [-70, 220, 3], [-130, 170, 4], [-150, 100, 3], [-120, 40, 1], [-60, 5, 0]],
    feat: { boxes: [0.13, 0.45, 0.75], pads: [[0.07, 0, 10], [0.6, -3, 8]], jumps: [], coins: [[0.22, 0, 5], [0.38, 3, 5], [0.68, -3, 5], [0.9, 0, 5]] },
    look: { cut: 'plank', cutPier: true, scene: 'sunmoon', tufts: false, sky: ['#6bb8ff', '#e6f5ff'], fog: ['#d6ecf5', 100, 460], ground: '#5fae5a', road: '#5b5964', curb: ['#2fbf71', '#ffffff'], sun: ['#fff3dc', 1.3], hemi: ['#d8f0ff', '#3f6e3a', 0.75] },
  },
  {
    id: 'alishan', cup: 2, name: '阿里山森林鐵道', sub: '神木、雲海，小火車從橋下經過', emoji: '🚂',
    width: 15, shoulder: 3,
    pts: [[0, 0, 0], [80, -10, 3], [150, 10, 7], [185, 65, 11], [160, 120, 15], [100, 130, 18], [60, 100, 19], [20, 130, 19], [10, 190, 17], [60, 240, 14], [130, 250, 12], [180, 290, 10], [150, 340, 8], [80, 345, 6], [10, 320, 5], [-50, 280, 4], [-90, 210, 3], [-80, 140, 2], [-100, 70, 1], [-60, 15, 0]],
    feat: { boxes: [0.13, 0.45, 0.76], pads: [[0.05, 0, 8], [0.58, 2.5, 8]], jumps: [0.69], coins: [[0.22, 0, 5], [0.36, -2.5, 4], [0.62, 2.5, 5], [0.86, 0, 5]] },
    look: { cut: 'dirt', scene: 'alishan', sky: ['#8fb8d8', '#eef6f8'], fog: ['#e4eef0', 60, 280], ground: '#4f7a44', road: '#55535c', curb: ['#c0392b', '#ffffff'], sun: ['#fff6e6', 1.1], hemi: ['#e6f2ff', '#3a5a30', 0.9] },
  },
  // ───────────── 喵星盃 ─────────────
  {
    id: 'dessert', cup: 3, name: '貓咪甜點城', sub: '巧克力路、杯子蛋糕和棒棒糖', emoji: '🍰',
    width: 16.5, shoulder: 3.5,
    pts: [[0, 0], [90, 0], [150, 20], [170, 75], [140, 115], [85, 110], [50, 140], [60, 195], [115, 215], [165, 250], [150, 305], [85, 320], [20, 295], [-20, 245], [-75, 230], [-110, 180], [-95, 115], [-60, 70], [-60, 20]],
    feat: { boxes: [0.13, 0.44, 0.75], pads: [[0.05, 0, 10], [0.33, 2.5, 8], [0.64, -2.5, 8]], jumps: [0.55], coins: [[0.2, 0, 5], [0.4, 3, 4], [0.7, -3, 5], [0.9, 0, 5]] },
    look: { cut: 'candy', cutPost: '#ffffff', scene: 'dessert', sky: ['#ffb3d9', '#fff0f8'], fog: ['#ffe6f2', 100, 420], ground: '#ffd1e3', road: '#7a4a3a', curb: ['#ff6fa8', '#ffffff'], sun: ['#fff4f8', 1.25], hemi: ['#fff0fa', '#d08aa0', 0.95] },
  },
  {
    id: 'desert', cup: 3, name: '貓抓板沙漠', sub: '紙箱金字塔和滾來滾去的毛線團', emoji: '🏜️',
    width: 17.5, shoulder: 5,
    pts: [[0, 0], [120, -10], [220, 10], [285, 60], [290, 135], [235, 180], [165, 170], [115, 200], [70, 255], [-5, 270], [-80, 245], [-125, 180], [-115, 110], [-140, 50], [-90, 0]],
    feat: { boxes: [0.12, 0.44, 0.74], pads: [[0.06, 0, 10], [0.6, 0, 10]], jumps: [0.2, 0.52, 0.86], coins: [[0.25, 0, 5], [0.4, 3, 5], [0.66, -3, 5], [0.94, 0, 5]] },
    look: { cut: 'sand', scene: 'desert', sky: ['#ffb347', '#ffe9b8'], fog: ['#ffe2b0', 140, 560], ground: '#e8c07a', road: '#8a7a6a', curb: ['#d9480f', '#fff3bf'], sun: ['#fff0c8', 1.45], hemi: ['#ffeccc', '#b08040', 0.8], sunDir: [-0.6, 0.8, 0.4] },
  },
  {
    id: 'aquarium', cup: 3, name: '水族館海底隧道', sub: '玻璃隧道外面有大魚游過去', emoji: '🐠',
    width: 15.5, shoulder: 1.5,
    pts: [[0, 0, 0], [80, 0, 0], [140, 15, -2], [170, 65, -4], [150, 115, -6], [100, 125, -6], [60, 155, -5], [70, 205, -3], [120, 230, -2], [150, 280, -2], [110, 325, -3], [40, 320, -4], [-10, 280, -4], [-60, 270, -3], [-100, 220, -2], [-90, 150, -1], [-60, 90, 0], [-70, 40, 0], [-40, 5, 0]],
    feat: { boxes: [0.13, 0.45, 0.75], pads: [[0.05, 0, 10], [0.4, 0, 8], [0.72, 0, 8]], jumps: [], coins: [[0.2, 0, 5], [0.34, 2.5, 4], [0.6, -2.5, 5], [0.86, 0, 5]] },
    look: { cut: 'metal', scene: 'aquarium', indoor: true, sky: ['#0b3d6e', '#1e88c8'], fog: ['#1a6fa8', 50, 240], ground: '#d8c89a', road: '#4a5a7a', curb: ['#22b8cf', '#ffffff'], sun: ['#bfe8ff', 0.9], hemi: ['#9fdcff', '#2a4a6a', 1.0] },
  },
  {
    id: 'spacestation', cup: 3, name: '貓咪太空站', sub: '低重力！跳很高、飛很遠', emoji: '🚀',
    width: 15.5, shoulder: 1.5, grav: 0.5,
    pts: [[0, 0, 20], [90, 0, 20], [160, 20, 21], [190, 80, 23], [160, 140, 26], [90, 150, 29], [30, 110, 31], [0, 50, 31], [-20, -40, 30], [-30, -110, 27], [-90, -150, 24], [-160, -120, 22], [-180, -50, 21], [-140, 0, 20], [-70, 8, 20]],
    feat: { boxes: [0.12, 0.42, 0.72], pads: [[0.04, 0, 10], [0.36, 0, 8], [0.66, 0, 8]], jumps: [0.17, 0.48, 0.78], coins: [[0.25, 0, 5], [0.55, 0, 5], [0.85, 0, 5], [0.95, 3, 4]] },
    look: { cut: 'metal', wallCol: '#2a2a50', rail: '#00e5ff', glowRail: '#7df9ff', skirt: '#2a2a48', cutPost: '#7df9ff', scene: 'spacestation', night: true, sky: ['#05051a', '#1a1040'], fog: ['#120a30', 200, 720], ground: null, road: '#5a5a78', curb: ['#00e5ff', '#ff4dd2'], sun: ['#ffffff', 1.1], hemi: ['#b8c0ff', '#40305a', 0.9] },
  },
];
// 捷徑（用 tools/find-cuts.js 找位置）：rough 越小越顛，沒加速時差不多，有加速才明顯比較快
const CUTS = {
  nightmarket: [{ f1: 0.552, f2: 0.842, side: -1, out: 6, rough: 0.76 }],
  yangming: [{ f1: 0.046, f2: 0.27, side: -1, out: 6, rough: 0.8 }],
  fishmarket: [{ f1: 0.59, f2: 0.821, side: -1, out: 6, rough: 0.8 }],
  taipei101: [{ f1: 0.604, f2: 0.898, side: -1, out: 6, rough: 0.64 }],
  kenting: [{ f1: 0.22, f2: 0.453, side: -1, out: 6, rough: 0.68 }],
  sunmoon: [{ f1: 0.176, f2: 0.426, side: -1, out: 6, rough: 0.8, w: 6.5 }],
  alishan: [{ f1: 0.105, f2: 0.289, side: -1, out: 6, rough: 0.62, w: 6.5 }],
  dessert: [{ f1: 0.681, f2: 0.903, side: -1, out: 6, rough: 0.8 }],
  desert: [{ f1: 0.179, f2: 0.396, side: -1, out: 6, rough: 0.72 }],
  aquarium: [{ f1: 0.632, f2: 0.864, side: -1, out: 6, rough: 0.82 }],
  spacestation: [{ f1: 0.688, f2: 0.922, side: 1, out: 6, rough: 0.7 }],
};
for (const t of TRACKS) if (CUTS[t.id]) t.cuts = CUTS[t.id];
const CUPS = [
  { id: 'taiwan', name: '台灣盃', emoji: '🧋', tracks: TRACKS.filter(t => t.cup === 0).map(t => t.id) },
  { id: 'cat', name: '貓咪盃', emoji: '🐾', tracks: TRACKS.filter(t => t.cup === 1).map(t => t.id) },
  { id: 'island', name: '寶島盃', emoji: '🏝️', tracks: TRACKS.filter(t => t.cup === 2).map(t => t.id) },
  { id: 'meowstar', name: '喵星盃', emoji: '🌟', tracks: TRACKS.filter(t => t.cup === 3).map(t => t.id) },
];
// 鏡像賽道：左右翻轉（x 取負號），左右偏移也跟著翻
function mirrorDef(def) {
  const flipD = a => (a || []).map(v => [v[0], -(v[1] || 0), v[2]]);
  const look = Object.assign({}, def.look);
  if (look.sunDir) look.sunDir = [-look.sunDir[0], look.sunDir[1], look.sunDir[2]];
  if (look.spots) { look.spots = {}; for (const k in def.look.spots) { const v = def.look.spots[k]; look.spots[k] = [-v[0], v[1]]; } }
  return Object.assign({}, def, {
    mirror: true, look,
    pts: def.pts.map(p => [-p[0], p[1], p[2] || 0]),
    feat: Object.assign({}, def.feat, { pads: flipD(def.feat.pads), coins: flipD(def.feat.coins) }),
    cuts: (def.cuts || []).map(c => Object.assign({}, c, { side: -c.side, via: c.via && c.via.map(v => [-v[0], v[1]]) })),
  });
}
root.KartTracks = { TRACKS, CUPS, mirrorDef };
if (typeof module !== 'undefined' && module.exports) module.exports = { TRACKS, CUPS, mirrorDef };
})(typeof window !== 'undefined' ? window : globalThis);
