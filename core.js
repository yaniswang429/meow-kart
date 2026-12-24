// 喵喵卡丁車 — 遊戲核心：賽道幾何、卡丁車物理、甩尾、道具、電腦 AI、比賽規則
// 不碰畫面（沒有 DOM / Three.js），可以在 Node 裡自動測試
'use strict';
(function (root) {
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = a => { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; };
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ───────────────────────── 角色 ─────────────────────────
// spd 極速、acc 加速、hdl 操控、wt 重量（碰撞時比較不會被推開）
const CHARS = [
  { id: 'mochi', name: '麻糬', desc: '橘色虎斑貓，各方面都很平均', spd: 1.00, acc: 1.00, hdl: 1.00, wt: 1.00, kart: '#ff8a3d' },
  { id: 'tangyuan', name: '湯圓', desc: '小奶貓，起步快、轉彎靈活，但很輕', spd: 0.975, acc: 1.16, hdl: 1.08, wt: 0.78, kart: '#ff9fc4' },
  { id: 'drmouse', name: '鼠博士', desc: '發明家，極速最快，起步比較慢', spd: 1.04, acc: 0.88, hdl: 0.95, wt: 1.08, kart: '#7c8cff' },
  { id: 'pudding', name: '布丁', desc: '三花貓，操控最好', spd: 0.985, acc: 1.05, hdl: 1.13, wt: 0.92, kart: '#ffd166' },
  { id: 'sesame', name: '芝麻', desc: '黑貓，速度快、操控普通', spd: 1.025, acc: 0.96, hdl: 0.98, wt: 1.0, kart: '#6a5acd' },
  { id: 'snow', name: '雪球', desc: '大白貓，很重，撞人不怕', spd: 1.02, acc: 0.92, hdl: 0.94, wt: 1.28, kart: '#5ec8ff' },
  { id: 'minionA', name: '鼠小弟・阿灰', desc: '鼠博士的助手', spd: 0.99, acc: 1.0, hdl: 1.0, wt: 0.95, kart: '#9aa3b5', cpuOnly: true },
  { id: 'minionB', name: '鼠小弟・阿棕', desc: '鼠博士的助手', spd: 0.99, acc: 1.0, hdl: 1.0, wt: 0.95, kart: '#c08a5a', cpuOnly: true },
];
const CHAR = Object.fromEntries(CHARS.map(c => [c.id, c]));

// ───────────────────────── 改裝零件（用小魚乾買） ─────────────────────────
// 車身、輪胎會稍微改變能力（加加減減，不會差太多）；顏色、配件只改外觀
const BODIES = [
  { id: 'std', name: '標準卡丁車', icon: '🏎️', price: 0, desc: '什麼都剛剛好', spd: 0, acc: 0, hdl: 0, wt: 0 },
  { id: 'sport', name: '流線跑車', icon: '🚀', price: 120, desc: '極速比較高，起步慢一點', spd: 0.02, acc: -0.05, hdl: -0.02, wt: 0.03 },
  { id: 'tub', name: '浴缸車', icon: '🛁', price: 100, desc: '又重又穩，撞人不怕', spd: -0.005, acc: -0.025, hdl: -0.03, wt: 0.25 },
  { id: 'box', name: '紙箱車', icon: '📦', price: 80, desc: '很輕，起步快又好轉彎', spd: -0.015, acc: 0.07, hdl: 0.04, wt: -0.18 },
];
const WHEELS = [
  { id: 'std', name: '標準輪', icon: '⚫', price: 0, desc: '一般的輪胎', spd: 0, acc: 0, hdl: 0, off: 0 },
  { id: 'big', name: '越野大輪', icon: '🛞', price: 90, desc: '草地、沙地比較不會變慢', spd: -0.01, acc: 0, hdl: -0.02, off: 0.15 },
  { id: 'donut', name: '甜甜圈輪', icon: '🍩', price: 70, desc: '加速和轉彎更靈活', spd: -0.015, acc: 0.04, hdl: 0.035, off: -0.03 },
];
const COLORS = [
  { id: 'auto', name: '角色色', price: 0 }, { id: '#ff4d5e', name: '番茄紅', price: 20 }, { id: '#ff9f1c', name: '橘子橘', price: 20 },
  { id: '#ffd43b', name: '檸檬黃', price: 20 }, { id: '#51cf66', name: '抹茶綠', price: 20 }, { id: '#22b8cf', name: '海水藍', price: 20 },
  { id: '#4263eb', name: '夜空藍', price: 20 }, { id: '#9775fa', name: '葡萄紫', price: 20 }, { id: '#f783ac', name: '草莓粉', price: 20 },
  { id: '#f8f9fa', name: '牛奶白', price: 20 }, { id: '#343a40', name: '黑芝麻', price: 30 }, { id: 'gold', name: '閃亮金', price: 150 },
];
const ACCS = [
  { id: 'none', name: '不戴', icon: '➖', price: 0 }, { id: 'bow', name: '蝴蝶結', icon: '🎀', price: 40 }, { id: 'shades', name: '墨鏡', icon: '🕶️', price: 50 },
  { id: 'scarf', name: '飛行圍巾', icon: '🧣', price: 50 }, { id: 'flag', name: '車尾小旗', icon: '🚩', price: 30 }, { id: 'helmet', name: '安全帽', icon: '⛑️', price: 60 },
  { id: 'antenna', name: '外星觸角', icon: '👽', price: 80 }, { id: 'wings', name: '天使翅膀', icon: '🪽', price: 120 }, { id: 'crown', name: '皇冠', icon: '👑', price: 150 },
];
const byId = a => Object.fromEntries(a.map(p => [p.id, p]));
const BODY = byId(BODIES), WHEEL = byId(WHEELS);
// 角色 + 車身 + 輪胎 → 實際能力
// 甩尾時的轉向（弧度/秒）：放開方向鍵 = base，往內 = base+gain，往外 = base-gain
// 舊值 1.3 / 0.62：放開時就轉太急，時速 100 公里圈半徑只有 21 公尺，一甩就切到內側
const DRIFT = { base: 0.95, gain: 0.6 };
const KART_R = 0.86;   // 卡丁車碰撞半徑（公尺）
const SLIDE = 4.5;     // 追撞時後車往旁邊滑開的速度（公尺/秒）
function kartStats(charId, build) {
  const c = CHAR[charId], b = BODY[build && build.body] || BODY.std, w = WHEEL[build && build.wheel] || WHEEL.std;
  return { spd: c.spd + b.spd + w.spd, acc: c.acc + b.acc + w.acc, hdl: c.hdl + b.hdl + w.hdl, wt: Math.max(0.5, c.wt + b.wt), off: 0.55 + w.off };
}

// 難度：極速（公尺/秒）與電腦實力
const DIFFS = [
  { id: 'easy', name: '輕鬆', vmax: 26, ai: [0.885, 0.95], rubber: 0.6, drift: 1, itemSmart: 0.5 },
  { id: 'normal', name: '普通', vmax: 30, ai: [0.925, 0.975], rubber: 0.8, drift: 2, itemSmart: 0.75 },
  { id: 'hard', name: '困難', vmax: 33, ai: [0.95, 0.99], rubber: 0.9, drift: 3, itemSmart: 1.0 },
];

const ITEMS = {
  yarn: { name: '毛線球', icon: '🧶', desc: '往前滾，會追前面的對手' },
  catnip: { name: '貓薄荷煙霧', icon: '🌿', desc: '丟在後面，撞到的會暈頭轉向' },
  rocket: { name: '魚乾火箭', icon: '🐟', desc: '強力加速' },
  shield: { name: '紙箱護盾', icon: '📦', desc: '擋住一次攻擊' },
  paw: { name: '貓爪閃電', icon: '⚡', desc: '讓前面所有對手縮小變慢' },
};
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const LAPS = 3;

// ───────────────────────── 賽道 ─────────────────────────
// 向心 Catmull-Rom：不會在控制點之間打結
function crPoint(p0, p1, p2, p3, u) {
  const d = (a, b) => Math.pow(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), 0.5) || 1e-4;
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const t = lerp(t1, t2, u);
  const L = (a, b, ta, tb) => { const w = (t - ta) / (tb - ta); return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w }; };
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

function buildTrack(def) {
  const P = def.pts.map(p => ({ x: p[0], z: p[1], y: p[2] || 0 }));
  const n = P.length, raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const steps = Math.max(10, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 0.4));
    for (let k = 0; k < steps; k++) raw.push(crPoint(p0, p1, p2, p3, k / steps));
  }
  // 累積長度後，每 ~1 公尺重新取樣
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z)); }
  const total = cum[raw.length], N = Math.round(total), step = total / N;
  const X = new Float32Array(N), Z = new Float32Array(N), Y = new Float32Array(N);
  let r = 0;
  for (let i = 0; i < N; i++) {
    const s = i * step;
    while (cum[r + 1] < s) r++;
    const a = raw[r], b = raw[(r + 1) % raw.length], w = (s - cum[r]) / ((cum[r + 1] - cum[r]) || 1);
    X[i] = lerp(a.x, b.x, w); Z[i] = lerp(a.z, b.z, w); Y[i] = lerp(a.y, b.y, w);
  }
  const TX = new Float32Array(N), TZ = new Float32Array(N), NX = new Float32Array(N), NZ = new Float32Array(N), K = new Float32Array(N), G = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let tx = X[b] - X[a], tz = Z[b] - Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    TX[i] = tx; TZ[i] = tz; NX[i] = tz; NZ[i] = -tx;     // 左手邊法向量（y 朝上）
    G[i] = (Y[b] - Y[a]) / (2 * step);                    // 坡度
  }
  for (let i = 0; i < N; i++) {   // 曲率：>0 代表往左彎
    const a = (i - 2 + N) % N, b = (i + 2) % N;
    K[i] = ((TX[b] - TX[a]) * NX[i] + (TZ[b] - TZ[a]) * NZ[i]) / (4 * step);
  }
  const half = def.width / 2, wall = half + (def.shoulder == null ? 4 : def.shoulder);
  // 電腦用的行車線：彎道前段靠內側（平滑後的曲率）
  const KS = new Float32Array(N), LINE = new Float32Array(N);
  const W = 14;
  for (let i = 0; i < N; i++) { let s = 0; for (let o = -W; o <= W; o++) s += K[(i + o + N) % N]; KS[i] = s / (2 * W + 1); }
  for (let i = 0; i < N; i++) { let s = 0; for (let o = 0; o <= 24; o++) s += KS[(i + o) % N]; LINE[i] = clamp((s / 25) * 95, -(half - 1.8), half - 1.8); }
  const T = { def, N, L: total, step, x: X, z: Z, y: Y, tx: TX, tz: TZ, nx: NX, nz: NZ, k: K, ks: KS, g: G, line: LINE, half, wall };
  const at = f => Math.round(((f % 1) + 1) % 1 * N) % N;
  T.at = at;
  const F = def.feat || {};
  T.pads = (F.pads || []).map(([f, d, len]) => ({ i: at(f), d: d || 0, len: len || 8 }));
  T.jumps = (F.jumps || []).map(f => ({ i: at(f) }));
  T.boxRows = (F.boxes || []).map(f => at(f));
  T.coinRows = (F.coins || []).map(([f, d, n]) => ({ i: at(f), d: d || 0, n: n || 5 }));
  T.grav = def.grav || 1;   // 太空站：低重力
  T.cuts = (def.cuts || []).map(c => buildCut(T, c));
  return T;
}
// 捷徑：從主賽道某一側的缺口岔出去，抄近路後再接回來
// cut：{ f1, f2 起點/終點（一圈的比例，f1 < f2）, side 1=左 -1=右, w 路寬, out 離主賽道多遠, run 岔出去要幾公尺, via [[x,z]] 中間經過的點, rough 路面減速 }
function buildCut(T, c) {
  const N = T.N, side = c.side, hb = (c.w || 7) / 2, run = c.run || 16;
  const i1 = T.at(c.f1), i2 = T.at(c.f2);
  const out = T.wall + hb + (c.out == null ? 2 : c.out);
  const P = (i, d) => { i = ((i % N) + N) % N; return { x: T.x[i] + T.nx[i] * d, z: T.z[i] + T.nz[i] * d, y: 0 }; };
  const pts = [P(i1, side * (T.half - 1.5)), P(i1 + run, side * out)];
  for (const v of (c.via || [])) pts.push({ x: v[0], z: v[1], y: 0 });
  pts.push(P(i2 - run, side * out), P(i2, side * (T.half - 1.5)));
  // 開放的 Catmull-Rom（兩端外插一個點）
  const n = pts.length, ext = [{ x: 2 * pts[0].x - pts[1].x, z: 2 * pts[0].z - pts[1].z, y: 0 }, ...pts, { x: 2 * pts[n - 1].x - pts[n - 2].x, z: 2 * pts[n - 1].z - pts[n - 2].z, y: 0 }];
  const raw = [];
  for (let s = 1; s < ext.length - 2; s++) {
    const steps = Math.max(8, Math.ceil(Math.hypot(ext[s + 1].x - ext[s].x, ext[s + 1].z - ext[s].z) / 0.4));
    for (let k = 0; k < steps; k++) raw.push(crPoint(ext[s - 1], ext[s], ext[s + 1], ext[s + 2], k / steps));
  }
  raw.push(pts[n - 1]);
  const cum = [0]; for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  const L = cum[cum.length - 1], M = Math.max(2, Math.round(L)) + 1, st = L / (M - 1);
  const X = new Float32Array(M), Z = new Float32Array(M), Y = new Float32Array(M), TX = new Float32Array(M), TZ = new Float32Array(M), NX = new Float32Array(M), NZ = new Float32Array(M);
  let r = 0;
  const y1 = T.y[i1], y2 = T.y[i2];
  for (let i = 0; i < M; i++) {
    const s = Math.min(L, i * st); while (r < raw.length - 2 && cum[r + 1] < s) r++;
    const w = (s - cum[r]) / ((cum[r + 1] - cum[r]) || 1);
    X[i] = lerp(raw[r].x, raw[r + 1].x, w); Z[i] = lerp(raw[r].z, raw[r + 1].z, w);
    const u = s / L, e = u * u * (3 - 2 * u); Y[i] = lerp(y1, y2, e);
  }
  for (let i = 0; i < M; i++) {
    const a = Math.max(0, i - 1), b = Math.min(M - 1, i + 1);
    let tx = X[b] - X[a], tz = Z[b] - Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    TX[i] = tx; TZ[i] = tz; NX[i] = tz; NZ[i] = -tx;
  }
  const Cu = { i1, i2, s1: i1 * T.step, s2: i2 * T.step, side, half: hb, run, rough: c.rough || 0.8, coins: c.coins == null ? 4 : c.coins, n: M, L, step: st, x: X, z: Z, y: Y, tx: TX, tz: TZ, nx: NX, nz: NZ, entry: new Set(), gap: new Set() };
  // 護欄缺口：主賽道護欄跟捷徑路面重疊的地方
  const near = (px, pz, lim) => { for (let j = 0; j < M; j++) { const dx = px - X[j], dz = pz - Z[j]; if (dx * dx + dz * dz < lim * lim) return true; } return false; };
  for (const [a, b, isEntry] of [[i1 - 6, i1 + run + 14, true], [i2 - run - 14, i2 + 6, false]]) {
    for (let i = a; i <= b; i++) {
      const m = ((i % N) + N) % N, p = P(m, side * (T.wall + 0.15));
      if (near(p.x, p.z, hb + 0.6)) { Cu.gap.add(m); if (isEntry) Cu.entry.add(m); }
    }
  }
  return Cu;
}
function sampleAt(T, s, d) {   // s：公尺（可以超出範圍），d：往左偏移
  const N = T.N; let f = s / T.step; f = ((f % N) + N) % N;
  const i = Math.floor(f), j = (i + 1) % N, w = f - i;
  const x = lerp(T.x[i], T.x[j], w), z = lerp(T.z[i], T.z[j], w), y = lerp(T.y[i], T.y[j], w);
  const nx = lerp(T.nx[i], T.nx[j], w), nz = lerp(T.nz[i], T.nz[j], w);
  return { x: x + nx * d, z: z + nz * d, y, i, tx: lerp(T.tx[i], T.tx[j], w), tz: lerp(T.tz[i], T.tz[j], w) };
}

// ───────────────────────── 卡丁車 ─────────────────────────
function makeKart(R, id, charId, human, slot, build) {
  const T = R.T, ch = CHAR[charId];
  const row = Math.floor(slot / 2), side = slot % 2 ? -1 : 1;
  const s = T.L - 7 - row * 6.5 - (slot % 2) * 2.5, d = side * 3.2;
  const p = sampleAt(T, s, d);
  const hd = Math.atan2(p.tz, p.tx);
  const k = {
    id, ch: charId, human: !!human, auto: false,
    x: p.x, z: p.z, y: p.y, hd, mv: hd, sp: 0, air: 0, vy: 0,
    si: p.i, prevSi: p.i, s, d, prevS: s, lap: 0, prog: s - T.L, finished: false, finishT: 0, lapStart: 0, lapTimes: [],
    drift: 0, charge: 0, tier: 0, boost: 0, boostMul: 1, spin: 0, dizzy: 0, shrink: 0, shield: 0, coins: 0,
    item: null, roll: 0, pend: null, stock: 0, itemHeld: 0, hitCD: 0, wallCD: 0, rank: slot, offroad: false,
    input: { steer: 0, drift: false, item: false, brake: false }, prevItem: false, holdStart: null, stall: 0,
    ai: null, hop: 0, build: build || null, st: kartStats(charId, build), br: -1, bi: 0, bu: 0, bd: 0,
    remote: false,   // 多人連線：別台手機開的車（位置由網路資料決定，這邊不模擬）
  };
  if (!human) k.ai = makeAI(R);
  return k;
}
// 電腦駕駛參數（玩家衝線後也會交給它開，所以另外寫成函式）
function makeAI(R, skill) {
  const D = R.diff, rr = R.rand;
  return {
    skill: skill != null ? skill : lerp(D.ai[0], D.ai[1], rr()), lane: (rr() - 0.5) * 3, lineSkill: 0.7 + rr() * 0.3,
    noise: 0, noiseT: 0, itemT: 0, driftTier: Math.min(3, D.drift + (rr() < 0.3 ? 1 : 0)), mul: 1, bad: 0, cutPlan: [], cutTake: [],
  };
}
function stats(k) { return k.st; }

// ───────────────────────── 比賽 ─────────────────────────
function createRace(cfg) {
  const T = cfg.track.N ? cfg.track : buildTrack(cfg.track);
  const R = {
    T, cfg, mode: cfg.mode || 'race', diff: DIFFS.find(d => d.id === (cfg.diff || 'normal')) || DIFFS[1],
    rand: rng(cfg.seed || 12345), karts: [], proj: [], clouds: [], boxes: [], coins: [], events: [],
    t: -(cfg.countdown == null ? 3 : cfg.countdown), phase: 'count', laps: cfg.laps || LAPS, lightCD: 0, doneT: 0, frame: 0,
    // 多人連線：net = { host: 是不是房主, grace: 第一位玩家衝線後最多再等幾秒 }；out = 要廣播給別人的事件
    net: cfg.net || null, out: cfg.net ? [] : null, pseq: 0,
  };
  // 起跑格位：人類放在 humanSlot（預設最後一格），其他依序排
  const chars = cfg.chars, hs = cfg.human == null ? -1 : (cfg.humanSlot == null ? chars.length - 1 : cfg.humanSlot);
  let next = 0;
  chars.forEach((c, i) => {
    const human = cfg.humans ? cfg.humans.includes(i) : i === cfg.human; let slot;
    if (cfg.slots) slot = cfg.slots[i];
    else if (human) slot = hs; else { if (next === hs) next++; slot = next++; }
    R.karts.push(makeKart(R, i, c, human, slot, cfg.builds && cfg.builds[i]));
  });
  if (R.mode !== 'tt') {
    for (const i of T.boxRows) for (const d of [-4.2, 0, 4.2]) { const p = sampleAt(T, i * T.step, d); R.boxes.push({ x: p.x, z: p.z, y: p.y, d, respawn: 0, spin: R.rand() * TAU }); }
  } else {
    for (const k of R.karts) { k.item = 'rocket'; k.stock = 3; }
  }
  for (const c of T.coinRows) for (let j = 0; j < c.n; j++) { const p = sampleAt(T, c.i * T.step + j * 4, c.d); R.coins.push({ x: p.x, z: p.z, y: p.y, respawn: 0 }); }
  // 捷徑中間的小魚乾（獎勵走捷徑）
  for (const Cu of T.cuts) for (let j = 0; j < Cu.coins; j++) { const b = Math.round(Cu.n / 2 + (j - (Cu.coins - 1) / 2) * 4); R.coins.push({ x: Cu.x[b], z: Cu.z[b], y: Cu.y[b], respawn: 0 }); }
  return R;
}
function locate(T, k, full) {
  const N = T.N; let best = k.si, bd = 1e18;
  if (full) { for (let j = 0; j < N; j++) { const dx = k.x - T.x[j], dz = k.z - T.z[j], dd = dx * dx + dz * dz + (k.y - T.y[j]) ** 2 * 4; if (dd < bd) { bd = dd; best = j; } } }
  else for (let o = -14; o <= 14; o++) { const j = (k.si + o + N) % N; const dx = k.x - T.x[j], dz = k.z - T.z[j], dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = j; } }
  k.si = best;
  const dx = k.x - T.x[best], dz = k.z - T.z[best];
  let s = best * T.step + dx * T.tx[best] + dz * T.tz[best];
  if (s < 0) s += T.L; else if (s >= T.L) s -= T.L;
  k.s = s; k.d = dx * T.nx[best] + dz * T.nz[best];
}
// 在捷徑上：bu 沿著捷徑走了幾公尺、bd 左右偏移；進度換算回主賽道
function locateCut(T, Cu, k) {
  let best = k.bi, bd = 1e18;
  for (let o = -10; o <= 10; o++) { const j = k.bi + o; if (j < 0 || j >= Cu.n) continue; const dx = k.x - Cu.x[j], dz = k.z - Cu.z[j], dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = j; } }
  k.bi = best;
  const dx = k.x - Cu.x[best], dz = k.z - Cu.z[best];
  k.bu = best * Cu.step + dx * Cu.tx[best] + dz * Cu.tz[best];
  k.bd = dx * Cu.nx[best] + dz * Cu.nz[best];
  k.s = Cu.s1 + (Cu.s2 - Cu.s1) * clamp(k.bu / Cu.L, 0, 1);
  k.si = Math.min(T.N - 1, Math.round(k.s / T.step));
  k.d = Cu.side * (T.wall + 6);   // 不在主賽道上（毛線球、電腦閃車用）
}
function relocate(T, k) { if (k.br >= 0) locateCut(T, T.cuts[k.br], k); else locate(T, k); }
// 從主賽道開進捷徑
function tryEnterCut(R, k) {
  const T = R.T;
  for (let c = 0; c < T.cuts.length; c++) {
    const Cu = T.cuts[c], rel = (k.si - Cu.i1 + T.N) % T.N;
    if (rel > Cu.run + 14 || k.d * Cu.side < T.half + 0.2) continue;
    let best = -1, bd = 1e18;
    for (let j = 0; j < Math.min(Cu.n, Cu.run + 24); j++) { const dx = k.x - Cu.x[j], dz = k.z - Cu.z[j], dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = j; } }
    const lat = (k.x - Cu.x[best]) * Cu.nx[best] + (k.z - Cu.z[best]) * Cu.nz[best];
    if (Math.abs(lat) > Cu.half + 0.2) continue;
    k.br = c; k.bi = best; locateCut(T, Cu, k);
    R.events.push({ type: 'cut', k: k.id });
    return true;
  }
  return false;
}
// 撞到護欄：沿著護欄滑，回傳新的偏移量
function wallHit(R, k, d, lim, tx, tz, nx, nz) {
  if (Math.abs(d) <= lim) return d;
  const sg = Math.sign(d), ex = Math.abs(d) - lim;
  k.x -= nx * ex * sg; k.z -= nz * ex * sg;
  const ta = Math.atan2(tz, tx);
  const vx = Math.cos(k.mv), vz = Math.sin(k.mv), lat = vx * nx + vz * nz;
  if (lat * sg > 0) {
    const fwd = vx * tx + vz * tz >= 0;
    const base = fwd ? ta : wrapA(ta + Math.PI);
    // 行進方向改成沿著護欄，再往路面內側偏一點點
    k.mv = Math.atan2(Math.sin(base) - sg * nz * 0.12, Math.cos(base) - sg * nx * 0.12);
    const hrel = wrapA(k.hd - base);
    k.hd = wrapA(base + hrel * 0.45);
    if (k.wallCD <= 0) k.sp *= 1 - 0.5 * Math.min(1, Math.abs(lat)); else k.sp *= 1 - 0.08 * Math.min(1, Math.abs(lat));
    if (k.wallCD <= 0 && Math.abs(lat) > 0.15) { R.events.push({ type: 'wall', k: k.id, power: Math.abs(lat) }); k.wallCD = 0.4; }
  }
  return sg * lim;
}

function rollItem(R, k) {
  const n = R.karts.length; if (n <= 1) return 'rocket';
  const p = k.rank / (n - 1);
  const A = { yarn: 0.45, catnip: 0.4, shield: 0.15, rocket: 0, paw: 0 };
  const M = { yarn: 0.3, catnip: 0.15, shield: 0.15, rocket: 0.3, paw: 0.1 };
  const Z = { yarn: 0.15, catnip: 0.0, shield: 0.1, rocket: 0.45, paw: 0.3 };
  const w = {};
  for (const key in A) w[key] = p < 0.5 ? lerp(A[key], M[key], p / 0.5) : lerp(M[key], Z[key], (p - 0.5) / 0.5);
  if (R.lightCD > 0 || R.karts.some(o => o.item === 'paw' || o.pend === 'paw')) w.paw = 0;
  let sum = 0; for (const key in w) sum += w[key];
  let r = R.rand() * sum;
  for (const key in w) { r -= w[key]; if (r <= 0) return key; }
  return 'yarn';
}

function hit(R, k, kind) {
  if (k.remote) return false;   // 別人的車有沒有被打中，由那台手機自己判定
  if (k.hitCD > 0) return false;
  if (k.shield > 0) { k.shield = 0; k.hitCD = 0.5; R.events.push({ type: 'block', k: k.id }); return false; }
  k.hitCD = 1.2;
  k.drift = 0; k.charge = 0; k.tier = 0; k.boost = 0;
  if (kind === 'cloud') { k.dizzy = 1.8; k.sp *= 0.6; }
  else {
    k.spin = k.spin0 = kind === 'paw' ? 0.6 : 1.1; k.sp *= 0.35;
    // 轉完要剛好面向賽道前方（以前停下來的方向是隨機的，有時候車頭朝後要掉頭）
    const B = k.br >= 0 ? R.T.cuts[k.br] : null;
    k.spinHd = B ? Math.atan2(B.tz[k.bi], B.tx[k.bi]) : Math.atan2(R.T.tz[k.si], R.T.tx[k.si]);
  }
  const lost = Math.min(k.coins, 3); k.coins -= lost;
  R.events.push({ type: 'hit', k: k.id, kind, lost });
  return true;
}

function useItem(R, k) {
  const T = R.T, it = k.item;
  if (!it) return;
  if (k.stock > 1) k.stock--; else { k.item = null; k.stock = 0; }
  k.itemHeld = 0;
  R.events.push({ type: 'use', k: k.id, item: it });
  if (it === 'rocket') { k.boost = Math.max(k.boost, 1.8); k.boostMul = 1.42; }
  else if (it === 'shield') k.shield = 10;
  const out = R.out ? { type: 'use', k: k.id, item: it, t: R.t } : null;
  if (it === 'yarn') {
    const P = { type: 'yarn', s: k.s + 2.6, d: k.d, v: Math.max(k.sp + 17, 40), life: 5, owner: k.id, t: 0, x: k.x, z: k.z, y: k.y, roll: 0, id: k.id + '.' + (R.pseq++) };
    R.proj.push(P);
    if (out) Object.assign(out, { id: P.id, s: +P.s.toFixed(2), d: +P.d.toFixed(2), v: +P.v.toFixed(2) });
  } else if (it === 'catnip') {
    const p = sampleAt(T, k.s - 3.2, k.d);
    const Cc = { x: p.x, z: p.z, y: p.y, r: 2.4, life: 14, owner: k.id, t: 0, id: k.id + '.' + (R.pseq++) };
    R.clouds.push(Cc);
    if (out) Object.assign(out, { id: Cc.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
  } else if (it === 'paw') {
    if (out) out.prog = +k.prog.toFixed(1);
    applyPaw(R, k.id, k.prog);
  }
  if (out) R.out.push(out);
}
// 貓爪閃電：比 prog 這個進度更前面、還沒跑完的車都縮小（別人的車由它們自己的手機套用）
function applyPaw(R, from, prog) {
  R.lightCD = 12;
  const ids = [];
  for (const o of R.karts) if (o.id !== from && o.prog > prog && !o.finished) {
    if (o.remote) { ids.push(o.id); continue; }
    if (o.shield > 0) { o.shield = 0; R.events.push({ type: 'block', k: o.id }); continue; }
    o.shrink = 4.5; o.item = null; o.stock = 0; o.roll = 0; o.pend = null;
    hit(R, o, 'paw'); o.hitCD = 0; ids.push(o.id);
  }
  R.events.push({ type: 'paw', k: from, ids });
}

// ───────────────────────── 電腦 AI ─────────────────────────
function aiInput(R, k, dt) {
  if (!k.ai) k.ai = makeAI(R, 0.9);   // 保險：沒有參數就補上，不要讓整個遊戲停住
  const T = R.T, a = k.ai, N = T.N, inp = k.input;
  const la = Math.round(5 + Math.max(k.sp, 6) * 0.42);
  const j = (k.si + la) % N;
  let curv = 0; for (let o = 4; o <= 40; o += 4) curv += T.k[(k.si + o) % N]; curv /= 10;
  let td = T.line[j] * a.lineSkill + a.lane * (1 - Math.min(1, Math.abs(curv) * 40));
  // 捷徑：快到岔路口時決定要不要走（有魚乾火箭一定走）
  let cutPt = null;
  if (k.br >= 0) { const B = T.cuts[k.br], jb = Math.min(B.n - 1, k.bi + la); cutPt = [B.x[jb], B.z[jb]]; curv = 0; }
  else for (let c = 0; c < T.cuts.length; c++) {
    const B = T.cuts[c], ahead = (B.i1 - k.si + N) % N, rel = ahead > N / 2 ? ahead - N : ahead;   // rel>0：還沒到
    if (rel > 0 && rel < 90 && a.cutPlan[c] !== k.lap) {
      a.cutPlan[c] = k.lap;
      const rocket = k.item === 'rocket' && k.roll <= 0;
      a.cutTake[c] = R.mode === 'tt' ? rocket : (rocket || R.rand() < clamp(0.1 + (a.skill - 0.86) * 3, 0.05, 0.5));
    }
    if (!a.cutTake[c] || a.cutPlan[c] !== k.lap) continue;
    if (rel > 0 && rel < 40) td = B.side * (T.half - 1.4);                    // 先靠到那一側
    if (-rel + la >= 3 && -rel < B.run + 14) { const jb = Math.min(B.n - 1, -rel + la); cutPt = [B.x[jb], B.z[jb]]; }
  }
  // 閃開前面的車和煙霧
  for (const o of R.karts) {
    if (o === k) continue;
    let ds = o.s - k.s; if (ds < -T.L / 2) ds += T.L; else if (ds > T.L / 2) ds -= T.L;
    if (ds > 0 && ds < 10 && Math.abs(o.d - k.d) < 2.3) { td = k.d + (o.d > k.d ? -2.8 : 2.8); break; }
  }
  for (const c of R.clouds) {
    const dx = c.x - k.x, dz = c.z - k.z, f = dx * Math.cos(k.hd) + dz * Math.sin(k.hd);
    if (f > 0 && f < 22 && Math.hypot(dx, dz) < 24) { const lat = -dx * Math.sin(k.hd) + dz * Math.cos(k.hd); if (Math.abs(lat) < 3.5) td += lat > 0 ? 3.5 : -3.5; }
  }
  td = clamp(td, -(T.half - 1.3), T.half - 1.3);
  const px = cutPt ? cutPt[0] : T.x[j] + T.nx[j] * td, pz = cutPt ? cutPt[1] : T.z[j] + T.nz[j] * td;
  const want = Math.atan2(pz - k.z, px - k.x);
  const diff = wrapA(want - k.hd);   // >0：目標在右邊
  a.noiseT -= dt; if (a.noiseT <= 0) { a.noiseT = 0.4 + R.rand() * 0.8; a.noise = (R.rand() - 0.5) * (a.noiseAmp != null ? a.noiseAmp : 0.5 * (1.05 - a.skill)); }
  let steer = clamp(-diff * 2.6 + a.noise, -1, 1);
  // 甩尾
  let drift = false;
  if (k.drift) {
    drift = true;
    if (Math.abs(curv) < 1 / 110) drift = false;                       // 彎道結束就放開（沒集滿也放）
    if (k.tier >= a.driftTier && Math.abs(curv) < 1 / 70) drift = false;
    if (Math.sign(curv) === -k.drift && Math.abs(curv) > 1 / 200) drift = false;   // 下一個彎方向相反
    if (steer * k.drift < -0.5) { a.bad += dt; if (a.bad > 0.15) drift = false; } else a.bad = 0;
    if (Math.abs(k.d) > T.half - 0.5) drift = false;                   // 快壓到草地了
  } else if (!cutPt && Math.abs(curv) > 1 / 75 && k.sp > 17 && Math.sign(steer) === Math.sign(curv) && Math.abs(steer) > 0.3 && k.air <= 0) drift = true;
  // 道具
  let item = false;
  if (k.item && k.roll <= 0) {
    a.itemT += dt;
    const smart = R.diff.itemSmart;
    if (a.itemT > 0.6) {
      if (k.item === 'yarn') {
        for (const o of R.karts) if (o !== k) { let ds = o.s - k.s; if (ds < -T.L / 2) ds += T.L; if (ds > 4 && ds < 32 && Math.abs(o.d - k.d) < 3.5 && R.rand() < smart * 0.2) item = true; }
        if (a.itemT > 9) item = true;
      } else if (k.item === 'catnip') {
        for (const o of R.karts) if (o !== k) { let ds = k.s - o.s; if (ds < -T.L / 2) ds += T.L; if (ds > 2 && ds < 16 && R.rand() < smart * 0.15) item = true; }
        if (a.itemT > 7) item = true;
      } else if (k.item === 'rocket') { if (k.br >= 0 && k.boost < 0.3) item = true; if (Math.abs(curv) < 1 / 140 && Math.abs(k.d) < T.half - 1 && k.air <= 0) item = R.rand() < 0.08 + smart * 0.1; if (a.itemT > 8) item = true; }
      else item = a.itemT > 0.8 + R.rand() * 1.5;
    }
    if (item) a.itemT = 0;
  }
  inp.steer = steer; inp.drift = drift; inp.item = item; inp.brake = false;
  // 落後時稍微加速、遙遙領先時稍微收手（只看人類玩家）
  let mul = k.human ? 1 : a.skill;   // 玩家（包含完賽後自動駕駛）車速不打折
  let H = null; for (const o of R.karts) if (o.human && (!H || o.prog > H.prog)) H = o;   // 多人時看跑最前面的玩家
  if (H && R.mode !== 'tt') {
    const gap = H.prog - k.prog;   // >0：電腦落後
    mul *= 1 + clamp(gap / 160, -0.06, 0.085) * R.diff.rubber;
  }
  a.mul = mul;
}

// ───────────────────────── 一步模擬 ─────────────────────────
function stepKart(R, k, dt) {
  const T = R.T, st = stats(k), inp = k.input, D = R.diff;
  const racing = R.t >= 0 && !k.finishedLock;
  if (!k.human || k.auto) aiInput(R, k, dt);
  // 倒數時：起步衝刺判定
  if (R.t < 0) {
    if (k.human && !k.auto) {
      if (inp.drift && k.holdStart == null) k.holdStart = R.t;
      if (!inp.drift) k.holdStart = null;
    }
    return;
  }
  const timers = ['boost', 'spin', 'dizzy', 'shrink', 'shield', 'hitCD', 'wallCD', 'roll', 'stall', 'hop'];
  for (const t of timers) if (k[t] > 0) k[t] = Math.max(0, k[t] - dt);
  if (k.pend && k.roll <= 0) { k.item = k.pend; k.pend = null; R.events.push({ type: 'got', k: k.id, item: k.item }); }
  if (k.item) k.itemHeld += dt;
  // 道具（按下的那一刻）
  const press = inp.item && !k.prevItem; k.prevItem = inp.item;
  if (press && k.item && k.roll <= 0 && k.spin <= 0) useItem(R, k);

  const ctrl = k.spin <= 0 && k.stall <= 0 && !k.finishedLock;
  const Cu = k.br >= 0 ? T.cuts[k.br] : null;
  const onRoad = Cu ? Math.abs(k.bd) <= Cu.half + 0.35 : Math.abs(k.d) <= T.half + 0.35;
  k.offroad = !onRoad && k.air <= 0;
  // 目標速度
  let vmax = D.vmax * st.spd * (1 + 0.008 * k.coins) * (k.ai ? k.ai.mul : 1);
  if (k.shrink > 0) vmax *= 0.72;
  if (k.dizzy > 0) vmax *= 0.5;
  if (k.drift) vmax *= 0.975;
  if (!Cu) vmax *= clamp(1 - T.g[k.si] * 1.2, 0.85, 1.12);
  else if (k.air <= 0 && k.boost <= 0) vmax *= Cu.rough + (st.off - 0.55) * 0.5;   // 捷徑路面比較顛
  if (k.offroad) vmax *= k.boost > 0 ? 0.9 : st.off;
  let target = vmax;
  if (k.boost > 0) target = Math.max(target, D.vmax * k.boostMul * (k.offroad ? 0.85 : 1));
  if (!ctrl) target = k.stall > 0 ? 0 : Math.min(target, 4);
  if (inp.brake && ctrl) target = k.sp > 2 ? 0 : -7;
  const acc = 15 * st.acc * (k.boost > 0 ? 2.6 : 1);
  if (k.sp < target) k.sp = Math.min(target, k.sp + acc * (1 - 0.45 * Math.max(0, k.sp) / (D.vmax * 1.1)) * dt);
  else k.sp = Math.max(target, k.sp - (inp.brake ? 30 : k.offroad ? 26 : 12) * dt);

  // 轉向（左轉 = 角度變小）
  const sf = clamp(Math.abs(k.sp) / 9, 0, 1) * (k.air > 0 ? 0.35 : 1) * (k.sp < 0 ? -1 : 1);
  let steer = ctrl ? clamp(inp.steer, -1, 1) : 0;
  if (k.dizzy > 0) steer = clamp(steer + Math.sin(R.t * 9 + k.id) * 0.6, -1, 1);
  // 甩尾開始 / 結束
  if (!k.drift && ctrl && inp.drift && Math.abs(inp.steer) > 0.22 && k.sp > 11 && k.air <= 0 && !k.driftLock) { k.drift = Math.sign(inp.steer); k.charge = 0; k.tier = 0; k.hop = 0.18; R.events.push({ type: 'drift', k: k.id }); }
  if (!inp.drift) k.driftLock = false;
  if (k.drift && (!inp.drift || k.sp < 8 || !ctrl)) {
    if (ctrl && k.tier > 0) {
      const B = [0, [0.7, 1.22], [1.1, 1.28], [1.5, 1.34]][k.tier];
      k.boost = Math.max(k.boost, B[0]); k.boostMul = Math.max(k.boost > B[0] ? k.boostMul : 0, B[1]);
      R.events.push({ type: 'mt', k: k.id, tier: k.tier });
    }
    k.drift = 0; k.charge = 0; k.tier = 0;
  }
  let w;
  if (k.drift) {
    const sd = clamp(steer * k.drift, -1, 1);
    w = k.drift * (DRIFT.base + DRIFT.gain * sd) * st.hdl;
    if (k.offroad) k.charge += dt * 0.3; else k.charge += dt * (0.85 + 0.45 * Math.abs(steer));
    const nt = k.charge > 2.5 ? 3 : k.charge > 1.6 ? 2 : k.charge > 0.8 ? 1 : 0;
    if (nt > k.tier) { k.tier = nt; R.events.push({ type: 'tier', k: k.id, tier: nt }); }
  } else w = steer * 1.55 * st.hdl;
  k.hd = wrapA(k.hd - w * sf * dt);
  if (k.spin > 0) k.hd = wrapA(k.spinHd + TAU * (k.spin0 > 0.8 ? 2 : 1) * (1 - k.spin / k.spin0));   // 轉 1～2 整圈
  const grip = k.drift ? 5.2 : k.spin > 0 ? 0 : (k.offroad ? 9 : 14);   // 打轉時行進方向不變
  k.mv = wrapA(k.mv + wrapA(k.hd - k.mv) * Math.min(1, grip * dt));

  // 位置
  k.x += Math.cos(k.mv) * k.sp * dt; k.z += Math.sin(k.mv) * k.sp * dt;
  if (k.br >= 0) {
    const B = T.cuts[k.br];
    locateCut(T, B, k);
    if (k.bu >= B.L - 1.2) { k.br = -1; k.si = B.i2; locate(T, k); }          // 接回主賽道
    else if (k.bu < 0.3) { k.br = -1; k.si = B.i1; locate(T, k); }           // 倒車退出去
  } else { locate(T, k); if (T.cuts.length) tryEnterCut(R, k); }
  // 跳台（捷徑上沒有）
  if (k.br < 0) for (const J of T.jumps) {
    const a = (k.prevSi - J.i + T.N) % T.N, b = (k.si - J.i + T.N) % T.N;
    if (k.air <= 0 && a > T.N - 6 && b < 6 && k.sp > 12) { k.vy = (5.5 + 0.17 * k.sp) * (T.grav < 1 ? 0.8 : 1); k.air = 0.01; R.events.push({ type: 'jump', k: k.id }); }
  }
  k.prevSi = k.si;
  if (k.air > 0) { k.air += k.vy * dt; k.vy -= 25 * T.grav * dt; if (k.air <= 0) { k.air = 0; k.vy = 0; R.events.push({ type: 'land', k: k.id }); } }
  // 加速帶
  if (k.air <= 0 && k.br < 0) for (const P of T.pads) {
    const o = (k.si - P.i + T.N) % T.N;
    if (o < P.len && Math.abs(k.d - P.d) < 2.4) { if (k.boost < 0.5) R.events.push({ type: 'pad', k: k.id }); k.boost = Math.max(k.boost, 0.9); k.boostMul = Math.max(k.boost > 0.9 ? k.boostMul : 0, 1.3); }
  }
  // 護欄
  if (k.br >= 0) {
    const B = T.cuts[k.br], i = k.bi;
    if (k.bu > 2 && k.bu < B.L - 2) k.bd = wallHit(R, k, k.bd, B.half + 0.5, B.tx[i], B.tz[i], B.nx[i], B.nz[i]);
    k.y = B.y[k.bi] + k.air;
  } else {
    const i = k.si;
    k.d = wallHit(R, k, k.d, T.wall - 0.95, T.tx[i], T.tz[i], T.nx[i], T.nz[i]);
    k.y = T.y[k.si] + k.air;
  }
  // 圈數
  if (k.prevS > T.L * 0.75 && k.s < T.L * 0.25) {
    k.lap++;
    if (k.lap >= 2) { const lt = R.t - k.lapStart; k.lapTimes.push(lt); R.events.push({ type: 'lap', k: k.id, lap: k.lap, time: lt }); }
    k.lapStart = R.t;
    if (k.lap > R.laps && !k.finished) { k.finished = true; k.finishT = R.t; R.events.push({ type: 'finish', k: k.id, time: R.t }); if (k.human) { k.auto = true; if (!k.ai) k.ai = makeAI(R, 0.9); } }
  } else if (k.prevS < T.L * 0.25 && k.s > T.L * 0.75) k.lap--;
  k.prevS = k.s;
  k.prog = (k.lap - 1) * T.L + k.s;
}

function stepRace(R, dt) {
  const T = R.T;
  R.frame++;
  const wasCount = R.t < 0;
  R.t += dt;
  if (wasCount && R.t >= 0) {   // 起跑！
    R.phase = 'race';
    R.events.push({ type: 'go' });
    for (const k of R.karts) {
      if (k.remote) continue;
      if (k.human && !k.auto) {
        if (k.holdStart != null && k.holdStart > -1.0) { k.boost = 1.2; k.boostMul = 1.3; R.events.push({ type: 'rocketStart', k: k.id }); }
        else if (k.holdStart != null && k.holdStart <= -2.0) { k.stall = 0.7; R.events.push({ type: 'stall', k: k.id }); }
        k.driftLock = true;
      } else if (k.ai && R.rand() < 0.25 + 0.5 * (k.ai.skill - 0.85) / 0.15) { k.boost = 1.0; k.boostMul = 1.26; }
    }
  }
  if (R.lightCD > 0) R.lightCD -= dt;
  for (const k of R.karts) if (!k.remote) stepKart(R, k, dt);
  if (R.t < 0) return;
  // 卡丁車互撞
  const K = R.karts;
  if (!R.touch) R.touch = new Map();
  for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
    const a = K[i], b = K[j];
    const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz;
    const ra = a.shrink > 0 ? 0.55 : KART_R, rb = b.shrink > 0 ? 0.55 : KART_R, r = ra + rb;
    if (dd < r * r && dd > 1e-6 && Math.abs(a.y - b.y) < 1.8) {
      const dist = Math.sqrt(dd), ov = r - dist, nx = dx / dist, nz = dz / dist;
      const wa = stats(a).wt * (a.shrink > 0 ? 0.4 : 1) * (a.shield > 0 ? 1.5 : 1), wb = stats(b).wt * (b.shrink > 0 ? 0.4 : 1) * (b.shield > 0 ? 1.5 : 1);
      const fa = wb / (wa + wb), fb = wa / (wa + wb);
      a.x -= nx * ov * fa; a.z -= nz * ov * fa; b.x += nx * ov * fb; b.z += nz * ov * fb;
      // 被縮小的車會被大車壓扁
      if (a.shrink > 0 && b.shrink <= 0) hit(R, a, 'squash'); else if (b.shrink > 0 && a.shrink <= 0) hit(R, b, 'squash');
      const rel = (Math.cos(b.mv) * b.sp - Math.cos(a.mv) * a.sp) * nx + (Math.sin(b.mv) * b.sp - Math.sin(a.mv) * a.sp) * nz;
      // 剛撞上的那一下才掉速（以前貼著前車每一格都掉，會一直黏在後面）
      const key = i * 64 + j, fresh = R.touch.get(key) !== R.frame - 1; R.touch.set(key, R.frame);
      if (rel < -1 && fresh) { a.sp *= 1 - 0.1 * fa; b.sp *= 1 - 0.1 * fb; if (!a.bumpCD || a.bumpCD < R.t) { R.events.push({ type: 'bump', k: a.id, o: b.id }); a.bumpCD = R.t + 0.5; } }
      // 追撞時，後車往旁邊滑開，比較容易超過去
      const si = a.si, lon = dx * T.tx[si] + dz * T.tz[si], lat = dx * T.nx[si] + dz * T.nz[si];
      if (Math.abs(lon) > Math.abs(lat) * 0.6) {
        const back = lon > 0 ? a : b, front = back === a ? b : a;
        let side = back === a ? -Math.sign(lat) : Math.sign(lat);           // 往遠離前車的那一側
        if (Math.abs(lat) < 0.25) side = back.d > 0 ? -1 : 1;              // 正後方：往賽道中間閃
        const sx = T.nx[si] * side, sz = T.nz[si] * side;
        back.x += sx * SLIDE * dt; back.z += sz * SLIDE * dt; front.x -= sx * SLIDE * 0.35 * dt; front.z -= sz * SLIDE * 0.35 * dt;
      }
      relocate(T, a); relocate(T, b);
    }
  }
  // 道具箱
  for (const B of R.boxes) {
    if (B.respawn > 0) { B.respawn -= dt; continue; }
    for (const k of K) {
      if ((k.x - B.x) ** 2 + (k.z - B.z) ** 2 < 2.0 * 2.0 && Math.abs(k.y - B.y) < 2.5) {
        B.respawn = 2.5; R.events.push({ type: 'box', k: k.id, x: B.x, y: B.y, z: B.z });
        if (!k.item && !k.pend && !k.remote) { k.pend = rollItem(R, k); k.roll = 1.1; if (k.ai) k.ai.itemT = 0; }
        break;
      }
    }
  }
  // 小魚乾
  for (const C of R.coins) {
    if (C.respawn > 0) { C.respawn -= dt; continue; }
    for (const k of K) if ((k.x - C.x) ** 2 + (k.z - C.z) ** 2 < 1.6 * 1.6 && Math.abs(k.y - C.y) < 2.5) {
      C.respawn = 9; if (k.coins < 10 && !k.remote) k.coins++; R.events.push({ type: 'coin', k: k.id }); break;
    }
  }
  // 毛線球
  for (let i = R.proj.length - 1; i >= 0; i--) {
    const P = R.proj[i];
    P.t += dt; P.life -= dt; P.s += P.v * dt; P.roll += P.v * dt;
    let best = null, bd = 40;
    for (const k of K) {
      if (k.id === P.owner && P.t < 1.5) continue;
      let ds = k.s - P.s; ds = ((ds % T.L) + T.L * 1.5) % T.L - T.L / 2;
      if (ds > 0 && ds < bd && Math.abs(k.d - P.d) < 9) { bd = ds; best = k; }
    }
    if (best) P.d += clamp(best.d - P.d, -9 * dt, 9 * dt);
    P.d = clamp(P.d, -(T.wall - 0.6), T.wall - 0.6);
    const p = sampleAt(T, P.s, P.d); P.x = p.x; P.z = p.z; P.y = p.y;
    let gone = P.life <= 0;
    for (const k of K) {
      if (k.id === P.owner && P.t < 0.4) continue;
      if ((k.x - P.x) ** 2 + (k.z - P.z) ** 2 < 1.7 * 1.7 && Math.abs(k.y - P.y) < 2) { hit(R, k, 'yarn'); gone = true; if (R.out && !k.remote) R.out.push({ type: 'pop', id: P.id }); break; }
    }
    if (gone) { R.events.push({ type: 'pop', x: P.x, y: P.y, z: P.z, item: 'yarn' }); R.proj.splice(i, 1); }
  }
  // 貓薄荷
  for (let i = R.clouds.length - 1; i >= 0; i--) {
    const C = R.clouds[i]; C.t += dt; C.life -= dt;
    let gone = C.life <= 0;
    for (const k of K) {
      if (k.id === C.owner && C.t < 0.8) continue;
      if ((k.x - C.x) ** 2 + (k.z - C.z) ** 2 < (C.r + 0.8) ** 2 && Math.abs(k.y - C.y) < 2.5) { hit(R, k, 'cloud'); gone = true; if (R.out && !k.remote) R.out.push({ type: 'pop', id: C.id }); break; }
    }
    if (gone) { R.events.push({ type: 'pop', x: C.x, y: C.y, z: C.z, item: 'catnip' }); R.clouds.splice(i, 1); }
  }
  // 名次
  const order = K.slice().sort((a, b) => (a.finished && b.finished) ? a.finishT - b.finishT : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog);
  order.forEach((k, i) => { k.rank = i; });
  // 結束判定
  // 多人連線時只有房主判定比賽結束（其他人等房主送成績）
  if (R.phase === 'race' && !(R.net && !R.net.host)) {
    const humans = K.filter(k => k.human);
    let done = humans.length ? humans.every(k => k.finished) : K.every(k => k.finished);
    if (R.net && humans.some(k => k.finished)) {
      if (R.firstFin == null) R.firstFin = R.t;
      if (R.t - R.firstFin > (R.net.grace || 30)) done = true;   // 第一位玩家衝線後，最多再等 30 秒
    }
    if (done) { R.phase = 'done'; R.doneT = R.t; }
  }
}

// ───────────────────────── 多人連線 ─────────────────────────
// 車子狀態壓成一個陣列送出去（每秒 10 次）
const ITEM_IDS = Object.keys(ITEMS);
function packKart(k) {
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  return [r2(k.x), r2(k.y), r2(k.z), r3(k.hd), r1(k.sp), r1(k.prog), k.lap, k.drift, k.tier, r2(k.boost), r2(k.spin), r2(k.spin0 || 0), r2(k.shrink), r2(k.shield),
    r2(k.dizzy), r2(k.input.steer || 0), r2(k.air), k.coins, k.finished ? r3(k.finishT) : 0, k.item ? ITEM_IDS.indexOf(k.item) : -1, k.br, k.stock || 0];
}
function unpackKart(a) {
  return { x: a[0], y: a[1], z: a[2], hd: a[3], sp: a[4], prog: a[5], lap: a[6], drift: a[7], tier: a[8], boost: a[9], spin: a[10], spin0: a[11], shrink: a[12], shield: a[13],
    dizzy: a[14], steer: a[15], air: a[16], coins: a[17], fin: a[18], item: a[19] >= 0 ? ITEM_IDS[a[19]] : null, br: a[20], stock: a[21] };
}
// 兩筆之間內插（位置、方向、進度）
function lerpKart(a, b, u) {
  const o = Object.assign({}, u < 0.5 ? a : b);
  o.x = lerp(a.x, b.x, u); o.y = lerp(a.y, b.y, u); o.z = lerp(a.z, b.z, u); o.hd = wrapA(a.hd + wrapA(b.hd - a.hd) * u);
  o.sp = lerp(a.sp, b.sp, u); o.prog = lerp(a.prog, b.prog, u); o.steer = lerp(a.steer, b.steer, u); o.air = lerp(a.air, b.air, u);
  o.lap = b.lap; o.br = b.br; o.fin = b.fin;
  return o;
}
// 把網路收到的狀態套到遠端車上
function setRemote(R, k, s) {
  const T = R.T;
  if (!isFinite(s.x) || !isFinite(s.z) || !isFinite(s.hd)) return;   // 壞掉的資料不要用
  const far = !k.netInit || (k.x - s.x) ** 2 + (k.z - s.z) ** 2 > 400;
  if (s.spin > 0 && k.spin <= 0) R.events.push({ type: 'hit', k: k.id, kind: 'yarn', lost: 0, remote: true });
  if (s.dizzy > 0 && k.dizzy <= 0) R.events.push({ type: 'hit', k: k.id, kind: 'cloud', lost: 0, remote: true });
  k.x = s.x; k.y = s.y; k.z = s.z; k.hd = k.mv = s.hd; k.sp = s.sp;
  k.drift = s.drift; k.tier = s.tier; k.boost = s.boost; k.spin = s.spin; k.spin0 = s.spin0; k.shrink = s.shrink; k.shield = s.shield;
  k.dizzy = s.dizzy; k.input.steer = s.steer; k.air = s.air; k.coins = s.coins; k.item = s.item; k.stock = s.stock; k.roll = 0; k.pend = null;
  if (s.br >= 0 && T.cuts[s.br]) {
    const B = T.cuts[s.br];
    if (k.br !== s.br || far) { let best = 0, bd = 1e18; for (let j = 0; j < B.n; j++) { const dx = k.x - B.x[j], dz = k.z - B.z[j], dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = j; } } k.bi = best; }
    k.br = s.br; locateCut(T, B, k);
  } else { k.br = -1; locate(T, k, far); }
  const Cu = k.br >= 0 ? T.cuts[k.br] : null;
  k.offroad = k.air <= 0 && (Cu ? Math.abs(k.bd) > Cu.half + 0.35 : Math.abs(k.d) > T.half + 0.35);
  k.spinHd = Cu ? Math.atan2(Cu.tz[k.bi], Cu.tx[k.bi]) : Math.atan2(T.tz[k.si], T.tx[k.si]);   // 接手時如果正在打轉，轉完要面向前方
  if (k.spin > 0 && !(k.spin0 > 0)) k.spin0 = k.spin;
  k.lap = s.lap; k.prog = s.prog; k.prevS = k.s; k.prevSi = k.si;
  if (s.fin > 0 && !k.finished) { k.finished = true; k.finishT = s.fin; R.events.push({ type: 'finish', k: k.id, time: s.fin, remote: true }); }
  k.netInit = true;
}
// 收到別台手機的道具事件
function netEvent(R, e) {
  const T = R.T, lag = Math.max(0, Math.min(1.5, R.t - (e.t || R.t)));
  if (e.type === 'use') {
    R.events.push({ type: 'use', k: e.k, item: e.item, remote: true });
    if (e.item === 'yarn') {
      const P = { type: 'yarn', s: e.s + e.v * lag, d: e.d, v: e.v, life: 5 - lag, owner: e.k, t: lag, x: 0, z: 0, y: 0, roll: 0, id: e.id };
      const p = sampleAt(T, P.s, P.d); P.x = p.x; P.y = p.y; P.z = p.z; R.proj.push(P);
    } else if (e.item === 'catnip') R.clouds.push({ x: e.x, y: e.y, z: e.z, r: 2.4, life: 14 - lag, owner: e.k, t: lag, id: e.id });
    else if (e.item === 'paw') applyPaw(R, e.k, e.prog);
  } else if (e.type === 'pop') {
    for (const L of [R.proj, R.clouds]) { const i = L.findIndex(o => o.id === e.id); if (i >= 0) { const o = L[i]; R.events.push({ type: 'pop', x: o.x, y: o.y, z: o.z, item: L === R.proj ? 'yarn' : 'catnip' }); L.splice(i, 1); } }
  }
}
// 玩家斷線：房主接手，換成電腦開
function takeover(R, k, skill) {
  k.remote = false; k.human = false; k.auto = false; k.taken = true;
  if (k.spinHd == null) k.spinHd = k.hd;
  if (!(k.boostMul > 0)) k.boostMul = 1;
  k.ai = makeAI(R, skill != null ? skill : 0.9);
  k.prevS = k.s; k.prevSi = k.si; k.lapStart = R.t; k.input.item = false; k.prevItem = false;
}

// 比賽結束時還沒跑完的車：用剩下距離估算完成時間
function results(R) {
  const T = R.T, total = R.laps * T.L;
  const rows = R.karts.map(k => {
    let time = k.finishT;
    if (!k.finished) { const remain = Math.max(0, total - k.prog), v = Math.max(15, R.diff.vmax * 0.85); time = R.t + remain / v; }
    return { id: k.id, ch: k.ch, human: k.human, time, finished: k.finished, laps: k.lapTimes.slice() };
  });
  rows.sort((a, b) => a.time - b.time);
  rows.forEach((r, i) => { r.pos = i; r.pts = POINTS[i] || 0; });
  return rows;
}

const API = { CHARS, CHAR, BODIES, WHEELS, COLORS, ACCS, BODY, WHEEL, kartStats, DRIFT, DIFFS, ITEMS, POINTS, LAPS, buildTrack, sampleAt, createRace, stepRace, results, clamp, lerp, wrapA, rng,
  packKart, unpackKart, lerpKart, setRemote, netEvent, takeover, applyPaw };
root.KartCore = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
