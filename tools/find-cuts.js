// 自動找捷徑候選位置：在彎道內側抄近路，中段要離主賽道夠遠
// 用法：node tools/find-cuts.js [賽道 id,...]
'use strict';
const C = require('../core.js'), { TRACKS } = require('../tracks.js');
const only = process.argv[2] ? process.argv[2].split(',') : null;
for (const def of TRACKS) {
  if (only && !only.includes(def.id)) continue;
  const T0 = C.buildTrack(def), N = T0.N, res = [];
  const avoid = new Set(); for (const J of T0.jumps) for (let o = -20; o < 30; o++) avoid.add((J.i + o + N) % N);
  for (const side of [1, -1]) for (let i1 = 30; i1 < N - 120; i1 += 8) for (let D = 80; D <= 260 && i1 + D < N - 20; D += 10) {
    if (avoid.has(i1) || avoid.has(i1 + D)) continue;
    for (const out of [2, 6]) {
      const cut = { f1: i1 / N, f2: (i1 + D) / N, side, out };
      const T = C.buildTrack(Object.assign({}, def, { cuts: [cut] })), Cu = T.cuts[0];
      let minD = 1e9, maxCk = 0;
      for (let j = 1; j < Cu.n - 1; j++) {
        const a1 = Math.atan2(Cu.tz[j + 1], Cu.tx[j + 1]), a0 = Math.atan2(Cu.tz[j - 1], Cu.tx[j - 1]); maxCk = Math.max(maxCk, Math.abs(C.wrapA(a1 - a0)) / (2 * Cu.step));
        const u = j * Cu.step; if (u < Cu.run + 4 || u > Cu.L - Cu.run - 4) continue;
        for (let i = 0; i < N; i += 2) { const dd = Math.hypot(Cu.x[j] - T.x[i], Cu.z[j] - T.z[i]); if (dd < minD && Math.abs(Cu.y[j] - T.y[i]) < 7) minD = dd; }
      }
      const ratio = Cu.L / (Cu.s2 - Cu.s1);
      if (minD >= T.wall + Cu.half + 1.5 && 1 / maxCk >= 14 && ratio < 0.85) res.push({ f1: +(i1 / N).toFixed(3), f2: +((i1 + D) / N).toFixed(3), side, out, ratio: +ratio.toFixed(2), save: Math.round(Cu.s2 - Cu.s1 - Cu.L), R: Math.round(1 / maxCk) });
    }
  }
  res.sort((a, b) => b.save - a.save);
  const pickd = []; for (const r of res) if (!pickd.some(p => !(r.f2 < p.f1 - 0.03 || r.f1 > p.f2 + 0.03))) pickd.push(r);
  console.log(def.id, JSON.stringify(pickd.slice(0, 4)));
}
