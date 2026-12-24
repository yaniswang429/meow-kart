// 完整流程測試：大獎賽 4 場 → 總成績、暫停/重來（積分還原）、計時賽存幽靈車 → 再跑一次有幽靈車
// 用法：node tools/flow.js <puppeteer-core 路徑> <輸出資料夾>
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const [, , pptr, outDir] = process.argv;
const puppeteer = require(pptr);
const ROOT = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8791);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, msg) => { console.log((c ? '✔ ' : '✘ ') + msg); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  fs.mkdirSync(outDir, { recursive: true });
  await p.goto('http://localhost:8791/?nosw', { waitUntil: 'load' });
  await p.evaluate(() => localStorage.removeItem('mk-save'));
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.MK, { timeout: 20000 });
  await sleep(800);
  // 快轉：玩家車交給電腦開，跑到全部結束後再多跑 4 秒（讓遊戲自己叫出結果畫面）
  const finish = () => p.evaluate(() => {
    const R = MK.App.R, k = R.karts[0];
    k.auto = true; k.ai = { skill: 0.98, lane: 0, lineSkill: 0.9, noise: 0, noiseT: 0, itemT: 0, driftTier: 2, mul: 1, bad: 0, cutPlan: [], cutTake: [] };
    let n = 0;
    while (R.phase !== 'done' && n < 60 * 400) {
      MK.C.stepRace(R, 1 / 60); n++;
      if (MK.App.mode === 'tt' && R.t >= 0 && !k.finished && R.frame % 3 === 0) MK.App.ghostRec.push([+k.x.toFixed(2), +k.y.toFixed(2), +k.z.toFixed(2), +k.hd.toFixed(3)]);
      R.events.length = 0;
    }
    R.doneT = R.t - 10;
    return { phase: R.phase, t: R.t, rank: k.rank + 1 };
  });
  const scene = () => p.evaluate(() => MK.App.scene);
  const click = async sel => { await p.click(sel); await sleep(700); };

  // ── 大獎賽 ──
  await p.evaluate(() => MK.goChars('cup')); await sleep(500);
  await p.evaluate(() => MK.goTracks()); await sleep(400);
  await click('#trackList button, .trk');
  ok(await scene() === 'race', '點盃賽 → 開始第 1 場');
  const tracksRun = [];
  for (let i = 0; i < 4; i++) {
    tracksRun.push(await p.evaluate(() => MK.App.trackId));
    const grid = await p.evaluate(() => MK.App.R.karts.map(k => ({ ch: k.ch, human: k.human, s: +k.s.toFixed(1), d: +k.d.toFixed(1) })));
    ok(new Set(grid.map(g => g.s + ',' + g.d)).size === 8, `第 ${i + 1} 場 8 台車格位不重疊`);
    if (i === 1) {
      // 第 2 場：檢查積分最高的排最後面（s 最小 = 最後面）
      const pts = await p.evaluate(() => MK.App.cupPts.map(c => ({ ch: c.ch, pts: c.pts })));
      const byS = grid.slice().sort((a, b) => b.s - a.s || a.d - b.d).map(g => pts.find(q => q.ch === g.ch).pts);
      ok(byS[byS.length - 1] === Math.max(...byS) && byS[0] === Math.min(...byS), '第 2 場格位：積分最低在最前、最高在最後 ' + JSON.stringify(byS));
      // 暫停 → 重來：積分要還原
      const before = await p.evaluate(() => MK.App.cupPts.map(c => c.pts).join(','));
      await p.keyboard.press('Escape'); await sleep(400);
      ok(await p.evaluate(() => MK.App.paused && !document.getElementById('pause').classList.contains('hidden')), 'Esc 暫停並顯示暫停選單');
      await p.screenshot({ path: path.join(outDir, 'pause.png') });
      const t0 = await p.evaluate(() => MK.App.R.t); await sleep(600);
      ok(await p.evaluate(() => MK.App.R.t) === t0, '暫停中時間不會走');
      await click('[data-a=restart]');
      ok(await p.evaluate(() => !MK.App.paused && MK.App.R.t < 0), '重來 → 回到倒數');
      ok(await p.evaluate(() => MK.App.cupPts.map(c => c.pts).join(',')) === before, '重來後積分沒有重複加');
    }
    const f = await finish();
    await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 10000 }).catch(() => {}); await sleep(300);
    ok(f.phase === 'done' && await scene() === 'results', `第 ${i + 1} 場跑完（${f.t.toFixed(1)}s，第 ${f.rank} 名）→ 結果畫面`);
    if (i === 0) await p.screenshot({ path: path.join(outDir, 'cup-result1.png') });
    if (i < 3) await click('#resBtns [data-a=cupNext]'); else await click('#resBtns [data-a=cupEnd]');
  }
  ok(new Set(tracksRun).size === 4, '4 場賽道都不同：' + tracksRun.join(','));
  ok(await scene() === 'cupEnd', '總成績畫面');
  const tot = await p.evaluate(() => MK.App.cupPts.reduce((a, c) => a + c.pts, 0));
  ok(tot === 4 * (10 + 8 + 6 + 5 + 4 + 3 + 2 + 1), '總積分 = 4 × 39 = ' + tot);
  await p.screenshot({ path: path.join(outDir, 'cup-end.png') });
  const medal = await p.evaluate(() => JSON.stringify(MK.Save.d.cups));
  console.log('  獎盃存檔：', medal);

  // ── 計時賽 ──
  await click('#resBtns [data-a=title]');
  await p.evaluate(() => MK.goChars('tt')); await sleep(400);
  await p.evaluate(() => MK.goTracks()); await sleep(400);
  await click('.trk');
  const ttTrack = await p.evaluate(() => MK.App.trackId);
  ok(await p.evaluate(() => MK.App.R.karts.length === 1 && MK.App.R.karts[0].stock === 3), '計時賽：只有自己 1 台車，手上 3 支魚乾火箭');
  ok(await p.evaluate(() => MK.App.R.boxes.length === 0), '計時賽：沒有道具箱');
  await finish(); await sleep(900);
  ok(await scene() === 'results', '計時賽結果畫面');
  const rec = await p.evaluate(id => { const r = MK.Save.d.tt[id]; return r && { time: r.time, ghost: r.gh ? MK.Board.decodeGhost(r.gh).length : 0, bytes: r.gh && r.gh.length }; }, ttTrack);
  ok(rec && rec.ghost > 100, '存下最佳時間與幽靈車 ' + JSON.stringify(rec));
  const saved = await p.evaluate(() => localStorage.getItem('mk-save').length);
  console.log('  存檔大小', saved, 'bytes');
  await p.screenshot({ path: path.join(outDir, 'tt-result.png') });
  await click('#resBtns [data-a=again]');
  ok(await p.evaluate(() => !!MK.App.ghostPlay), '再跑一次 → 載入幽靈車');
  await sleep(4500 + 3000);   // 倒數 4 秒 + 跑 3 秒，用真實畫面迴圈
  await p.screenshot({ path: path.join(outDir, 'tt-ghost.png') });
  const gd = await p.evaluate(() => { const R = MK.App.R, k = R.karts[0], G = MK.App.ghostPlay, g = G.pts[Math.min(G.pts.length - 1, Math.floor(R.t * G.hz))]; return { t: R.t, dist: Math.hypot(g[0] - k.x, g[2] - k.z) }; });
  console.log('  幽靈車與玩家距離（玩家沒按油門會停在原地附近）', gd);

  // ── 從存檔讀回 ──
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MK); await sleep(500);
  ok(await p.evaluate(id => !!MK.Save.d.tt[id], ttTrack), '重新整理後紀錄還在');
  await p.evaluate(() => MK.goChars('tt')); await sleep(300);
  await p.evaluate(() => MK.goTracks()); await sleep(400);
  await p.screenshot({ path: path.join(outDir, 'tt-tracks.png') });

  ok(errs.length === 0, '沒有錯誤訊息 ' + JSON.stringify(errs));
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await b.close(); srv.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
