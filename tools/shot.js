// 用 Chrome 開遊戲截圖：標題、選角色、每條賽道（倒數中 + 比賽中）
// 用法：node tools/shot.js <puppeteer-core 路徑> <輸出資料夾> [賽道 id,逗號分隔] [寬x高]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const [, , pptr, outDir, only, size] = process.argv;
const puppeteer = require(pptr);
const ROOT = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8790);
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [W, H] = (size || '1280x720').split('x').map(Number);
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); await p.setViewport({ width: W, height: H, isMobile: !!process.env.TOUCH, hasTouch: !!process.env.TOUCH, deviceScaleFactor: process.env.TOUCH ? 2 : 1 });
  if (process.env.TOUCH) await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  fs.mkdirSync(outDir, { recursive: true });
  await p.goto('http://localhost:8790/?nosw', { waitUntil: 'load' });
  await p.waitForFunction(() => window.MK, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  await p.screenshot({ path: path.join(outDir, 'title.png') });
  if (!only) {
    await p.evaluate(() => MK.goChars('race')); await sleep(1200);
    await p.screenshot({ path: path.join(outDir, 'chars.png') });
    await p.evaluate(() => MK.goTracks()); await sleep(500);
    await p.screenshot({ path: path.join(outDir, 'tracks.png') });
  }
  const ids = only ? only.split(',') : (await p.evaluate(() => window.KartTracks.TRACKS.map(t => t.id)));
  for (const id of ids) {
    await p.evaluate(i => { MK.App.mode = 'race'; MK.startRace(i); }, id);
    await sleep(900);
    await p.screenshot({ path: path.join(outDir, `${id}-count.png`) });
    // 快轉：讓玩家車由電腦代開，跑一段時間後截圖
    await p.evaluate(() => { const R = MK.App.R; R.karts[0].auto = true; R.karts[0].ai = Object.assign({}, R.karts[R.karts.length - 1].ai, { skill: 0.97, lane: 0, lineSkill: 0.9, noise: 0, noiseT: 0, itemT: 0, driftTier: 2, mul: 1, bad: 0, cutPlan: [], cutTake: [] }); for (let n = 0; n < 60 * 14; n++) { MK.C.stepRace(R, 1 / 60); R.events.length = 0; } });
    await sleep(700);
    await p.screenshot({ path: path.join(outDir, `${id}-race.png`) });
    const st = await p.evaluate(() => MK.RND().stats());
    const bk = await p.evaluate(() => MK.RND().bake); console.log(id, 'draw calls', st.calls, 'triangles', st.tris, '合併', JSON.stringify(bk));
  }
  console.log('errors:', JSON.stringify(errs.slice(0, 8)));
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
