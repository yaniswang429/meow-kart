// 檢查賽道：長度、最急的彎、路段有沒有太靠近或重疊；並畫出賽道圖（需要 @napi-rs/canvas）
// 用法：node tools/check-tracks.js [輸出圖檔.png] [canvas 模組路徑]
'use strict';
const path = require('path');
const C = require('../core.js'), { TRACKS } = require('../tracks.js');
const out = process.argv[2], canvasMod = process.argv[3];
let bad = 0;
const built = TRACKS.map(def => {
  const T = C.buildTrack(def);
  let maxK = 0, at = 0;
  for (let i = 0; i < T.N; i++) if (Math.abs(T.k[i]) > maxK) { maxK = Math.abs(T.k[i]); at = i; }
  // 不相鄰的路段要分開：水平距離至少 2×護欄寬 + 4 公尺，除非高度差 ≥ 7（立體交叉）
  let minGap = 1e9, gapAt = null;
  const need = 2 * T.wall + 4;
  for (let i = 0; i < T.N; i += 2) for (let j = i + 2; j < T.N; j += 2) {
    const sep = Math.min(j - i, T.N - (j - i));
    if (sep < need * 2.2) continue;
    const dx = T.x[i] - T.x[j], dz = T.z[i] - T.z[j], dist = Math.hypot(dx, dz);
    if (Math.abs(T.y[i] - T.y[j]) >= 7) continue;
    if (dist < minGap) { minGap = dist; gapAt = [i, j]; }
  }
  let maxG = 0; for (let i = 0; i < T.N; i++) maxG = Math.max(maxG, Math.abs(T.g[i]));
  // 捷徑：中段要離主賽道夠遠（兩邊護欄不重疊）、要真的比較近、兩端都有護欄缺口
  const cutTxt = [];
  let cutOk = true;
  for (const Cu of T.cuts) {
    let minD = 1e9, maxCk = 0;
    for (let j = 0; j < Cu.n; j++) {
      const u = j * Cu.step;
      if (j > 1 && j < Cu.n - 2) { const a1 = Math.atan2(Cu.tz[j + 1], Cu.tx[j + 1]), a0 = Math.atan2(Cu.tz[j - 1], Cu.tx[j - 1]); maxCk = Math.max(maxCk, Math.abs(C.wrapA(a1 - a0)) / (2 * Cu.step)); }
      if (u < Cu.run + 4 || u > Cu.L - Cu.run - 4) continue;
      for (let i = 0; i < T.N; i++) { const dd = Math.hypot(Cu.x[j] - T.x[i], Cu.z[j] - T.z[i]); if (dd < minD && Math.abs(Cu.y[j] - T.y[i]) < 7) minD = dd; }
    }
    const needC = T.wall + Cu.half + 1, ratio = Cu.L / (Cu.s2 - Cu.s1);
    const entryN = [...Cu.gap].filter(i => Cu.entry.has(i)).length, exitN = Cu.gap.size - entryN;
    const ok1 = minD >= needC && ratio < 0.92 && entryN > 0 && exitN > 0 && 1 / (maxCk || 1e-9) >= 12;
    if (!ok1) cutOk = false;
    cutTxt.push(`${ok1 ? '' : '✘'}捷徑 ${Cu.L.toFixed(0)}/${(Cu.s2 - Cu.s1).toFixed(0)}m=${(ratio * 100).toFixed(0)}% 離主路 ${minD.toFixed(1)}(需${needC.toFixed(1)}) 彎R${(1 / (maxCk || 1e-9)).toFixed(0)} 缺口${entryN}/${exitN}`);
  }
  const ok = minGap >= need && 1 / maxK >= 11 && T.L >= 700 && T.L <= 1500 && maxG < 0.2 && cutOk;
  if (!ok) bad++;
  console.log(`${ok ? '✔' : '✘'} ${def.name.padEnd(8, '　')} 長 ${T.L.toFixed(0)} m｜最急彎半徑 ${(1 / maxK).toFixed(1)} m（第 ${at} m）｜最近路段 ${minGap.toFixed(1)} m（需要 ${need.toFixed(1)}）${gapAt ? ' @' + gapAt.join('/') : ''}｜最大坡度 ${(maxG * 100).toFixed(1)}%${cutTxt.length ? '\n    ' + cutTxt.join('\n    ') : ''}`);
  return T;
});
if (out && canvasMod) {
  const { createCanvas } = require(canvasMod);
  const W = 420, cv = createCanvas(W * 4, W * Math.ceil(built.length / 4)), g = cv.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height);
  built.forEach((T, n) => {
    const ox = (n % 4) * W, oy = Math.floor(n / 4) * W;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    const sc = (W - 60) / Math.max(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const P = (x, z) => [ox + W / 2 + (x - mx) * sc, oy + W / 2 + 10 + (z - mz) * sc];
    let y0 = 1e9, y1 = -1e9; for (let i = 0; i < T.N; i++) { y0 = Math.min(y0, T.y[i]); y1 = Math.max(y1, T.y[i]); }
    for (const [w, col] of [[T.wall * 2, '#444'], [T.half * 2, null]]) {
      g.lineWidth = w * sc; g.lineCap = 'round';
      for (let i = 0; i < T.N; i++) {
        const j = (i + 1) % T.N, h = (T.y[i] - y0) / ((y1 - y0) || 1);
        g.strokeStyle = col || `hsl(${200 - h * 160},70%,${45 + h * 15}%)`;
        g.beginPath(); g.moveTo(...P(T.x[i], T.z[i])); g.lineTo(...P(T.x[j], T.z[j])); g.stroke();
      }
    }
    for (const Cu of T.cuts) { g.strokeStyle = '#ffa94d'; g.lineWidth = Cu.half * 2 * sc; g.beginPath(); for (let j = 0; j < Cu.n; j++) { const p = P(Cu.x[j], Cu.z[j]); j ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); }
    const dot = (i, d, col, r) => { const p = C.sampleAt(T, i * T.step, d); g.fillStyle = col; g.beginPath(); g.arc(...P(p.x, p.z), r, 0, 7); g.fill(); };
    for (const i of T.boxRows) for (const d of [-4.2, 0, 4.2]) dot(i, d, '#ffd23f', 3);
    for (const p of T.pads) for (let o = 0; o < p.len; o += 2) dot(p.i + o, p.d, '#ff3df5', 2.5);
    for (const j of T.jumps) for (let d = -T.half; d <= T.half; d += 2) dot(j.i, d, '#fff', 2);
    for (const c of T.coinRows) for (let k = 0; k < c.n; k++) dot(c.i + k * 4, c.d, '#5ef', 1.8);
    // 起跑線與方向
    const s0 = C.sampleAt(T, 0, 0), s1 = C.sampleAt(T, 25, 0);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(...P(s0.x, s0.z)); g.lineTo(...P(s1.x, s1.z)); g.stroke();
    g.fillStyle = '#fff'; g.font = '20px "Microsoft JhengHei"'; g.fillText(`${T.def.name}  ${T.L.toFixed(0)}m  高差 ${(y1 - y0).toFixed(0)}m`, ox + 10, oy + 26);
  });
  require('fs').writeFileSync(out, cv.toBuffer('image/png'));
  console.log('賽道圖：' + out);
}
console.log(bad ? `\n${bad} 條賽道有問題` : '\n全部賽道通過');
process.exit(bad ? 1 : 0);
