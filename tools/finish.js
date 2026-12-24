// 衝線測試：玩家用「方向盤輸入」真的開到終點（不是交給 AI），拿第 1 名後讓遊戲自己的畫面迴圈跑，確認會出現結果畫面
// 單場、大獎賽、計時賽各一次
// 用法：node tools/finish.js <puppeteer-core 路徑>
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require(process.argv[2]);
const ROOT = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => { const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html'); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(8798);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:8798/?nosw', { waitUntil: 'load' }); await p.waitForFunction(() => window.MK); await sleep(500);
  for (const [mode, track] of [['race', 'nightmarket'], ['cup', null], ['tt', 'kenting']]) {
    await p.evaluate((mode, track) => { MK.App.mode = mode; if (mode === 'cup') MK.startCup(window.KartTracks.CUPS[0]); else MK.startRace(track); }, mode, track);
    // 快轉到快到終點（玩家用方向盤開；電腦車放慢，讓玩家一定第 1）
    const r = await p.evaluate(() => {
      const R = MK.App.R, T = R.T, k = R.karts[0], C = MK.C;
      let n = 0;
      while (!(k.lap === R.laps && k.s > T.L - 60) && n < 60 * 400) {
        const la = Math.round(5 + Math.max(k.sp, 6) * 0.42), j = (k.si + la) % T.N;
        const tx = T.x[j] + T.nx[j] * T.line[j], tz = T.z[j] + T.nz[j] * T.line[j];
        let d = Math.atan2(tz - k.z, tx - k.x) - k.hd; d = Math.atan2(Math.sin(d), Math.cos(d));
        k.input.steer = C.clamp(-d * 4, -1, 1); k.input.drift = false; k.input.item = false; k.input.brake = false;
        for (const o of R.karts) if (o !== k) o.sp = Math.min(o.sp, 8);
        C.stepRace(R, 1 / 60); R.events.length = 0; n++;
      }
      return { lap: k.lap, ai: k.ai, auto: !!k.auto, rank: k.rank + 1 };
    });
    // 最後一段：用鍵盤（按住 ↑ 方向不需要，車子自動油門）交給真正的畫面迴圈跑過終點線
    await p.evaluate(() => { const R = MK.App.R; MK.__steer = setInterval(() => { const T = R.T, k = R.karts[0]; if (k.finished) return; const j = (k.si + 14) % T.N; let d = Math.atan2(T.z[j] + T.nz[j] * T.line[j] - k.z, T.x[j] + T.nx[j] * T.line[j] - k.x) - k.hd; d = Math.atan2(Math.sin(d), Math.cos(d)); MK.Keys.ArrowLeft = d < -0.05; MK.Keys.ArrowRight = d > 0.05; for (const o of R.karts) if (o !== k) o.sp = Math.min(o.sp, 8); }, 16); });
    await p.waitForFunction(() => MK.App.R.karts[0].finished, { timeout: 90000 }).catch(() => {});
    const fin = await p.evaluate(() => ({ f: MK.App.R.karts[0].finished, rank: MK.App.R.karts[0].rank + 1, ai: !!MK.App.R.karts[0].ai }));
    await p.evaluate(() => { clearInterval(MK.__steer); MK.Keys.ArrowLeft = MK.Keys.ArrowRight = false; });
    // 衝線後：其他車要跑完；讓電腦車也快轉到終點（不然要等很久）
    const p0 = await p.evaluate(() => { const k = MK.App.R.karts[0]; return [k.x, k.z]; });
    await sleep(2500);
    const p1 = await p.evaluate(() => { const k = MK.App.R.karts[0]; return [k.x, k.z]; });
    const moved = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    ok(fin.f && moved > 1, `${mode}：玩家第 ${fin.rank} 名衝線，之後車子繼續開（2.5 秒移動 ${moved.toFixed(1)} 公尺）`);
    await p.evaluate(() => { const R = MK.App.R; for (const o of R.karts) if (!o.finished) { o.auto = true; } let n = 0; while (R.phase !== 'done' && n < 60 * 300) { MK.C.stepRace(R, 1 / 60); R.events.length = 0; n++; } });
    await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 20000 }).catch(() => {});
    ok(await p.evaluate(() => MK.App.scene === 'results'), `${mode}：出現結果畫面`);
    await p.screenshot({ path: path.join(process.argv[3] || '.', `finish-${mode}.png`) }).catch(() => {});
  }
  ok(errs.length === 0, '沒有錯誤 ' + JSON.stringify(errs.slice(0, 3)));
  console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
