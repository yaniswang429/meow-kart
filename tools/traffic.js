// 塞車測試：8 台車跑完比賽，統計互撞、被前車擋住（貼著前車、速度掉很多）的時間
// 玩家用「照賽車線開、不會閃車」的機器人代替（最容易被擋住的情況）；DODGE=1 改成會閃車超車的玩家
// 用法：node tools/traffic.js [core.js 路徑] [tracks.js 路徑] [每條賽道場數]
'use strict';
const path = require('path');
const C = require(path.resolve(process.argv[2] || path.join(__dirname, '../core.js')));
const { TRACKS } = require(path.resolve(process.argv[3] || path.join(__dirname, '../tracks.js')));
const runs = +(process.argv[4] || 3), dt = 1 / 60;
const tot = { contact: 0, blocked: 0, frames: 0, hp: [], hpBlk: 0, hpFrames: 0, lap: [] };
for (const def of TRACKS) {
  const T = C.buildTrack(def);
  let contact = 0, blocked = 0, frames = 0, hpBlk = 0, hpFrames = 0, hpRank = [], laps = [];
  for (let r = 0; r < runs; r++) {
    const chars = C.CHARS.map(c => c.id);
    const R = C.createRace({ track: T, chars, human: 0, humanSlot: 7, diff: 'normal', mode: 'race', seed: 300 + r * 31, countdown: 0.01 });
    const H = R.karts[0];
    const blk = R.karts.map(() => 0);
    while (R.t < 300 && !R.karts.every(k => k.finished)) {
      // 玩家機器人：照賽車線，不閃車，會甩尾
      if (!H.auto) {
        const la = Math.round(5 + Math.max(H.sp, 6) * 0.42), j = (H.si + la) % T.N;
        let tx, tz;
        if (H.br >= 0) { const B = T.cuts[H.br], jb = Math.min(B.n - 1, H.bi + la); tx = B.x[jb]; tz = B.z[jb]; }
        else {
          let td = T.line[j];
          // DODGE=1：像真人一樣，前面有車就往旁邊切出去超車
          if (process.env.DODGE) for (const o of R.karts) { if (o === H) continue; let ds = o.s - H.s; if (ds < -T.L / 2) ds += T.L; else if (ds > T.L / 2) ds -= T.L; if (ds > 0 && ds < 12 && Math.abs(o.d - H.d) < 2.2) { td = o.d + (o.d > 0 ? -3 : 3); break; } }
          td = C.clamp(td, -(T.half - 1.2), T.half - 1.2);
          tx = T.x[j] + T.nx[j] * td; tz = T.z[j] + T.nz[j] * td;
        }
        let d = Math.atan2(tz - H.z, tx - H.x) - H.hd; d = Math.atan2(Math.sin(d), Math.cos(d));
        H.input.steer = C.clamp(-d * 4, -1, 1); H.input.drift = Math.abs(d) > 0.18 && H.sp > 14; H.input.item = !!H.item && R.rand() < 0.02; H.input.brake = false;
      }
      if (H.auto && !H.ai) H.ai = Object.assign({}, R.karts[1].ai, { cutPlan: [], cutTake: [] });   // 舊版沒有補 AI，測試時先補
      C.stepRace(R, dt); R.events.length = 0;
      if (R.t < 2) continue;
      for (const k of R.karts) {
        if (k.finished) continue;
        frames++; if (k === H) hpFrames++;
        // 前方 3.2 公尺內有車、橫向重疊 → 貼著前車
        let touching = false, behind = false;
        for (const o of R.karts) {
          if (o === k) continue;
          const dx = o.x - k.x, dz = o.z - k.z, dist = Math.hypot(dx, dz);
          if (dist < 2.4 && Math.abs(o.y - k.y) < 1.8) touching = true;
          const f = dx * Math.cos(k.hd) + dz * Math.sin(k.hd), lat = -dx * Math.sin(k.hd) + dz * Math.cos(k.hd);
          if (f > 0 && f < 3.2 && Math.abs(lat) < 2.0 && Math.abs(o.y - k.y) < 1.8) behind = true;
        }
        if (touching) contact++;
        const i = k.id;
        blk[i] = behind && k.sp < 0.8 * 30 ? blk[i] + dt : 0;   // 貼著前車而且速度低於 108 km/h 的 80%
        if (blk[i] > 0.5) { blocked++; if (k === H) hpBlk++; }
      }
    }
    hpRank.push(H.rank + 1);
    laps.push(...H.lapTimes);
  }
  const pc = (a, b) => (100 * a / b).toFixed(1) + '%';
  console.log(`${def.name.padEnd(8, '　')} 互撞 ${pc(contact, frames).padStart(6)}｜被擋住 ${pc(blocked, frames).padStart(6)}｜玩家被擋 ${pc(hpBlk, hpFrames).padStart(6)}｜玩家名次 ${hpRank.join(',')}｜玩家圈速 ${(laps.reduce((a, b) => a + b, 0) / laps.length).toFixed(1)}s`);
  tot.contact += contact; tot.blocked += blocked; tot.frames += frames; tot.hpBlk += hpBlk; tot.hpFrames += hpFrames; tot.hp.push(...hpRank);
}
console.log(`\n合計：互撞 ${(100 * tot.contact / tot.frames).toFixed(2)}%｜被擋住 ${(100 * tot.blocked / tot.frames).toFixed(2)}%｜玩家被擋 ${(100 * tot.hpBlk / tot.hpFrames).toFixed(2)}%｜玩家平均名次 ${(tot.hp.reduce((a, b) => a + b, 0) / tot.hp.length).toFixed(2)}`);
