// 自動比賽測試：8 台電腦車跑完每條賽道，檢查有沒有卡住、穿牆、圈速是否合理
// 用法：node tools/sim.js [難度 easy|normal|hard] [每條賽道場數]
'use strict';
const C = require('../core.js'), { TRACKS, mirrorDef } = require('../tracks.js');
// MIRROR=1 跑鏡像賽道；BUILDS=1 每台車隨機改裝
const diff = process.argv[2] || 'normal', runs = +(process.argv[3] || 3);
const dt = 1 / 60;
let bad = 0;
for (const def of TRACKS) {
  const T = C.buildTrack(process.env.MIRROR ? mirrorDef(def) : def);
  const agg = { lap: [], walls: 0, stuck: 0, maxD: 0, unfinished: 0, items: 0, hits: 0, drifts: 0, mts: [0, 0, 0, 0], offroad: 0, frames: 0, time: [], cuts: 0 };
  for (let r = 0; r < runs; r++) {
    const chars = C.CHARS.map(c => c.id);
    const rb = () => ({ body: C.BODIES[Math.floor(Math.random() * C.BODIES.length)].id, wheel: C.WHEELS[Math.floor(Math.random() * C.WHEELS.length)].id });
    const R = C.createRace({ track: T, chars, diff, seed: 1000 + r * 77, countdown: 0.01, builds: process.env.BUILDS ? chars.map(rb) : undefined });
    const last = R.karts.map(k => ({ p: k.prog, t: 0 }));
    while (R.t < 400 && !R.karts.every(k => k.finished)) {
      C.stepRace(R, dt);
      for (const e of R.events) { if (e.type === 'wall') agg.walls++; if (e.type === 'use') agg.items++; if (e.type === 'hit') agg.hits++; if (e.type === 'mt') agg.mts[e.tier]++; if (e.type === 'drift') agg.drifts++; if (e.type === 'cut') agg.cuts++; }
      R.events.length = 0;
      for (const k of R.karts) {
        agg.maxD = Math.max(agg.maxD, k.br >= 0 ? (k.bu > 2 && k.bu < T.cuts[k.br].L - 2 ? Math.abs(k.bd) - T.cuts[k.br].half - 0.5 : 0) : Math.abs(k.d) - T.wall);
        if (k.offroad) agg.offroad++; agg.frames++;
        const L = last[k.id];
        if (k.prog > L.p + 5) { L.p = k.prog; L.t = R.t; }
        else if (R.t - L.t > 6 && !k.finished) { agg.stuck++; if (process.env.DEBUG) console.log('  卡住', def.name, 'run', r, 'kart', k.ch, 't', R.t.toFixed(1), 'si', k.si, 'd', k.d.toFixed(2), 'sp', k.sp.toFixed(1), 'hd-tan', C.wrapA(k.hd - Math.atan2(T.tz[k.si], T.tx[k.si])).toFixed(2), 'drift', k.drift, 'spin', k.spin.toFixed(2), 'air', k.air.toFixed(2), 'lap', k.lap); L.t = R.t; L.p = k.prog; }
      }
    }
    for (const k of R.karts) { if (!k.finished) agg.unfinished++; else agg.time.push(k.finishT); agg.lap.push(...k.lapTimes); }
  }
  const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const ok = agg.unfinished === 0 && agg.stuck === 0 && agg.maxD < 0.05;
  if (!ok) bad++;
  const tm = agg.time.slice().sort((a, b) => a - b);
  console.log(`${ok ? '✔' : '✘'} ${def.name.padEnd(7, '　')} 平均圈速 ${avg(agg.lap).toFixed(1)}s｜完賽 ${tm[0].toFixed(1)}~${tm[tm.length - 1].toFixed(1)}s｜未完賽 ${agg.unfinished}｜卡住 ${agg.stuck}｜穿牆 ${agg.maxD > 0.05 ? agg.maxD.toFixed(2) + 'm' : '無'}｜撞牆 ${(agg.walls / runs).toFixed(0)}/場｜甩尾 ${(agg.drifts / runs).toFixed(0)}（加速 藍${agg.mts[1]} 橘${agg.mts[2]} 紫${agg.mts[3]}）｜道具 ${(agg.items / runs).toFixed(0)}｜被打中 ${(agg.hits / runs).toFixed(0)}｜草地 ${(agg.offroad / agg.frames * 100).toFixed(1)}%${T.cuts.length ? `｜走捷徑 ${(agg.cuts / runs).toFixed(1)}次/場` : ''}`);
}
console.log(bad ? `\n${bad} 條賽道有問題` : '\n全部通過');
process.exit(bad ? 1 : 0);
