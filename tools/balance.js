// 難度測試：用「模擬玩家」（電腦代開、實力設成一般或很會玩的人）跟電腦比，看名次分布
// 用法：node tools/balance.js [每條賽道場數]
'use strict';
const C = require('../core.js'), { TRACKS } = require('../tracks.js');
const runs = +(process.argv[2] || 3);
const players = [{ name: '一般玩家', line: 0.55, tier: 1, noise: 0.45 }, { name: '高手玩家', line: 0.9, tier: 3, noise: 0.12 }];
for (const diff of ['easy', 'normal', 'hard']) {
  for (const pl of players) {
    const pos = []; let n = 0;
    for (const def of TRACKS) {
      const T = C.buildTrack(def);
      for (let r = 0; r < runs; r++) {
        const chars = C.CHARS.map(c => c.id);
        const R = C.createRace({ track: T, chars, human: 0, humanSlot: 7, diff, seed: 500 + r * 31 + n * 7, countdown: 0.01 });
        const H = R.karts[0];
        H.auto = true; H.ai = { skill: 1, noiseAmp: pl.noise, lane: 0, lineSkill: pl.line, noise: 0, noiseT: 0, itemT: 0, driftTier: pl.tier, mul: 1, bad: 0, cutPlan: [], cutTake: [] };
        while (R.t < 400 && !(R.phase === 'done')) { C.stepRace(R, 1 / 60); R.events.length = 0; }
        const res = C.results(R); pos.push(res.find(x => x.human).pos + 1); n++;
      }
    }
    const avg = pos.reduce((a, b) => a + b, 0) / pos.length, win = pos.filter(p => p === 1).length / pos.length, top3 = pos.filter(p => p <= 3).length / pos.length;
    console.log(`${diff.padEnd(6)} ${pl.name}：平均第 ${avg.toFixed(1)} 名｜冠軍 ${(win * 100).toFixed(0)}%｜前三 ${(top3 * 100).toFixed(0)}%｜分布 ${[1, 2, 3, 4, 5, 6, 7, 8].map(k => pos.filter(p => p === k).length).join(' ')}`);
  }
}
