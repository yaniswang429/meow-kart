// 甩尾手感測試：用「手機按鈕」的方式開（方向只有 左 / 不按 / 右），
// 彎道一來就按住甩尾，盡量撐到彎道結束；統計每次能撐多久、集到藍/橘/紫的比例、撞牆次數
// 用法：node tools/drift.js [base gain]（不給就用 core.js 目前的值）
'use strict';
const C = require('../core.js'), { TRACKS } = require('../tracks.js');
if (process.argv[2]) { C.DRIFT.base = +process.argv[2]; C.DRIFT.gain = +process.argv[3]; }
const dt = 1 / 60, tot = { n: 0, dur: 0, t: [0, 0, 0, 0], walls: 0, lap: [], off: 0, frames: 0 };
for (const def of TRACKS) {
  const T = C.buildTrack(def);
  const R = C.createRace({ track: T, chars: ['mochi'], human: 0, humanSlot: 0, diff: 'normal', mode: 'tt', seed: 7, countdown: 0.01 });
  const k = R.karts[0]; k.stock = 0; k.item = null;
  let held = 0, maxTier = 0;
  while (!k.finished && R.t < 400) {
    const la = Math.round(5 + Math.max(k.sp, 6) * 0.42), j = (k.si + la) % T.N;
    let curv = 0; for (let o = 6; o <= 40; o += 4) curv += T.k[(k.si + o) % T.N]; curv /= 9;
    const tx = T.x[j] + T.nx[j] * T.line[j], tz = T.z[j] + T.nz[j] * T.line[j];
    let d = Math.atan2(tz - k.z, tx - k.x) - k.hd; d = Math.atan2(Math.sin(d), Math.cos(d));
    const want = -d * 4;                                     // 正 = 左
    let steer = want > 0.3 ? 1 : want < -0.3 ? -1 : 0;       // 手機按鈕：只有按或不按
    let drift = false;
    if (k.drift) drift = Math.abs(curv) > 1 / 140 && Math.abs(k.d) < T.half - 0.6 && Math.sign(curv) === k.drift;
    else drift = Math.abs(curv) > 1 / 90 && k.sp > 17 && steer !== 0 && Math.sign(steer) === Math.sign(curv);
    if (k.drift && drift) steer = want > 0.5 ? 1 : want < -0.5 ? -1 : 0;
    k.input.steer = steer; k.input.drift = drift; k.input.item = false; k.input.brake = false;
    const was = k.drift;
    C.stepRace(R, dt);
    for (const e of R.events) if (e.type === 'wall' && k.drift) tot.walls++;
    R.events.length = 0;
    if (k.drift) { held += dt; maxTier = Math.max(maxTier, k.tier); }
    if (was && !k.drift) { tot.n++; tot.dur += held; tot.t[maxTier]++; held = 0; maxTier = 0; }
    tot.frames++; if (k.offroad) tot.off++;
  }
  tot.lap.push(k.finishT / 3);
}
const pc = v => (100 * v / tot.n).toFixed(0) + '%';
console.log(`甩尾轉向 base ${C.DRIFT.base} gain ${C.DRIFT.gain}：甩尾 ${tot.n} 次｜平均撐 ${(tot.dur / tot.n).toFixed(2)} 秒｜沒集到 ${pc(tot.t[0])}・藍 ${pc(tot.t[1])}・橘 ${pc(tot.t[2])}・紫 ${pc(tot.t[3])}｜甩尾中撞牆 ${tot.walls}｜壓到草地 ${(100 * tot.off / tot.frames).toFixed(1)}%｜平均圈速 ${(tot.lap.reduce((a, b) => a + b, 0) / tot.lap.length).toFixed(1)}s`);
