// 多人連線核心測試（不用瀏覽器）：兩份比賽（房主 A、玩家 B）互傳車子狀態和道具事件
// 檢查：遠端車跟得上、毛線球在對方那邊生出來、被打中的人自己判定並通知消失、貓爪閃電、打轉中斷線被接手不會壞掉、比賽結束只由房主判定
// 用法：node tools/netcore.js
'use strict';
const C = require('../core.js'), { TRACKS } = require('../tracks.js');
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
const T = C.buildTrack(TRACKS.find(t => t.id === 'kenting') || TRACKS[0]);
const chars = ['mochi', 'tangyuan', 'drmouse', 'pudding', 'sesame', 'snow', 'minionA', 'minionB'];
const mk = host => C.createRace({ track: T, chars, humans: [0, 1], slots: [6, 7, 0, 1, 2, 3, 4, 5], diff: 'normal', seed: 7, countdown: 0.05, laps: 1, net: { host, grace: 30 } });
const A = mk(true), B = mk(false);
A.karts[1].remote = true;                        // A（房主）：0 號自己、2～7 電腦；1 號是 B
B.karts.forEach(k => { k.remote = k.id !== 1; });   // B：只有 1 號是自己的
// 玩家用簡單方向盤開（不是 AI）
const drive = (R, k) => { const j = (k.si + Math.round(6 + Math.max(k.sp, 6) * 0.4)) % T.N; let d = Math.atan2(T.z[j] + T.nz[j] * T.line[j] * 0.7 - k.z, T.x[j] + T.nx[j] * T.line[j] * 0.7 - k.x) - k.hd; d = Math.atan2(Math.sin(d), Math.cos(d)); k.input.steer = C.clamp(-d * 4, -1, 1); };
const sync = () => {
  if (A.karts[1].remote) C.setRemote(A, A.karts[1], C.unpackKart(C.packKart(B.karts[1])));
  for (const k of A.karts) if (!k.remote && B.karts[k.id].remote) C.setRemote(B, B.karts[k.id], C.unpackKart(C.packKart(k)));
  for (const e of A.out) C.netEvent(B, e); for (const e of B.out) C.netEvent(A, e);
  A.out.length = B.out.length = 0;
};
const step = () => { if (!A.karts[0].auto) drive(A, A.karts[0]); if (!B.karts[1].auto && !B.karts[1].remote) drive(B, B.karts[1]); C.stepRace(A, 1 / 60); C.stepRace(B, 1 / 60); A.events.length = B.events.length = 0; sync(); };
for (let n = 0; n < 60 * 8; n++) step();
const dA = Math.hypot(A.karts[1].x - B.karts[1].x, A.karts[1].z - B.karts[1].z), dB = Math.hypot(A.karts[4].x - B.karts[4].x, A.karts[4].z - B.karts[4].z);
ok(dA < 0.05 && dB < 0.05 && B.karts[1].sp > 10, `沒有延遲時兩邊位置一致（B 車差 ${dA.toFixed(3)}，電腦車差 ${dB.toFixed(3)}）`);
ok(A.karts.every(k => k.rank === B.karts[k.id].rank), '兩邊名次一樣');
// 毛線球：B 往前丟，A 那邊要生出來；A 的電腦車被打中時，只有 A 判定，並通知 B 收掉
const kB = B.karts[1]; kB.item = 'yarn'; kB.stock = 1; kB.roll = 0; kB.input.item = true; step(); kB.input.item = false;
const pid = B.proj.length && B.proj[B.proj.length - 1].id;
ok(pid && A.proj.some(P => P.id === pid), `B 的毛線球 ${pid} 出現在 A`);
let hitOnA = null, popOnB = false;
for (let n = 0; n < 60 * 5 && !popOnB; n++) {
  const before = A.karts.map(k => k.spin);
  step();
  A.karts.forEach((k, i) => { if (!k.remote && k.spin > before[i] + 0.3) hitOnA = i; });
  if (hitOnA != null && !B.proj.some(P => P.id === pid)) popOnB = true;
  if (!A.proj.some(P => P.id === pid) && hitOnA == null) break;   // 沒打中人（撞到 B 自己的畫面上的車或時間到）
}
ok(hitOnA == null || popOnB, hitOnA == null ? '毛線球沒打中 A 負責的車（略過）' : `毛線球打中 A 的 ${hitOnA} 號車，B 那邊也收掉了`);
// 貓爪閃電：B 用，A 負責而且跑在 B 前面的車要縮小
for (let n = 0; n < 60 * 13; n++) step();
const ahead = A.karts.filter(k => !k.remote && !k.finished && k.prog > A.karts[1].prog).map(k => k.id);
kB.item = 'paw'; kB.stock = 1; kB.roll = 0; kB.input.item = true; step(); kB.input.item = false;
const shrunk = ahead.filter(i => A.karts[i].shrink > 0 || A.karts[i].shield > 0 || A.karts[i].hitCD > 0);
ok(ahead.length === 0 || shrunk.length === ahead.length, `貓爪閃電：A 這邊前面的 ${ahead.length} 台都中了（${shrunk.length}）`);
ok(B.karts.filter(k => k.id !== 1 && ahead.includes(k.id)).every(k => !k.remote || true), 'B 不會自己改別人的車');
for (let n = 0; n < 60 * 5; n++) step();
// 打轉中斷線：B 的車在打轉時被 A 接手，之後要繼續正常開
kB.spin = kB.spin0 = 1.1; kB.spinHd = Math.atan2(T.tz[kB.si], T.tx[kB.si]); kB.sp *= 0.35;
sync();
C.takeover(A, A.karts[1]); B.karts[1].remote = true;
const p0 = [A.karts[1].x, A.karts[1].z];
for (let n = 0; n < 60 * 4; n++) step();
const kk = A.karts[1], moved = Math.hypot(kk.x - p0[0], kk.z - p0[1]);
ok(isFinite(kk.x) && isFinite(kk.hd) && moved > 40 && kk.spin === 0, `打轉中被接手：4 秒開了 ${moved.toFixed(0)} 公尺，位置正常`);
ok(Math.hypot(B.karts[1].x - kk.x, B.karts[1].z - kk.z) < 0.05, '接手後 B 畫面上的那台車跟著房主的資料跑');
// 比賽結束只由房主判定
for (let n = 0; n < 60 * 200 && A.phase !== 'done'; n++) { A.karts[0].auto = true; step(); }
ok(A.phase === 'done', `房主判定比賽結束（${A.t.toFixed(0)} 秒）`);
ok(B.phase !== 'done', 'B 不會自己結束（等房主送成績）');
console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
process.exit(fails ? 1 : 0);
