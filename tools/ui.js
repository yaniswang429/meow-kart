// 第二階段介面測試：車庫購買、計時賽上傳、排行榜、下載幽靈車、鏡像模式、大獎賽獎金
// 排行榜用本機的假 Firebase（記憶體），不會碰到正式資料庫
// 用法：node tools/ui.js <puppeteer-core 路徑> <輸出資料夾>
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const [, , pptr, outDir] = process.argv;
const puppeteer = require(pptr);
const ROOT = path.resolve(__dirname, '..'), PORT = 8794;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const DB = {};   // 假資料庫：路徑 → 值
let seq = 0;
const getAt = p => p.split('/').filter(Boolean).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), DB);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let o = DB; ks.slice(0, -1).forEach(k => { o = o[k] = o[k] || {}; }); o[ks[ks.length - 1]] = v; };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/fb/')) {
    const p = u.pathname.slice(4).replace(/\.json$/, '');
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.method === 'GET') {
        let v = getAt(p);
        if (v && u.searchParams.get('orderBy')) { const lim = +u.searchParams.get('limitToFirst') || 1e9; v = Object.fromEntries(Object.entries(v).sort((a, b) => a[1].t - b[1].t).slice(0, lim)); }
        return res.end(JSON.stringify(v == null ? null : v));
      }
      const val = JSON.parse(body || 'null');
      if (val && val.d && val.d['.sv']) val.d = Date.now();
      if (req.method === 'POST') { const id = '-T' + String(++seq).padStart(4, '0'); setAt(p + '/' + id, val); return res.end(JSON.stringify({ name: id })); }
      setAt(p, val); res.end(JSON.stringify(val));
    });
    return;
  }
  const f = path.join(ROOT, decodeURIComponent(u.pathname).slice(1) || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(PORT);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, msg) => { console.log((c ? '✔ ' : '✘ ') + msg); if (!c) fails++; };
(async () => {
  // 先放一筆「惡意暱稱」，確認排行榜只當文字顯示
  setAt('kart/tt/kenting/-A0001', { n: '<img src=x onerror="window.__xss=1">', t: 999000, c: 'mochi', d: 1 });
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  fs.mkdirSync(outDir, { recursive: true });
  const shot = n => p.screenshot({ path: path.join(outDir, n + '.png') });
  await p.goto(`http://localhost:${PORT}/?nosw&db=${encodeURIComponent(`http://localhost:${PORT}/fb`)}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.MK, { timeout: 20000 });
  await sleep(1200); await shot('u-title');

  // ── 車庫 ──
  await p.evaluate(() => { MK.Save.d.fish = 300; MK.Save.put(); });
  await p.click('#title [data-a=garage]'); await sleep(900); await shot('u-garage');
  await p.click('#gList [data-g-part=sport]'); await sleep(700); await shot('u-garage-preview');
  ok(await p.$eval('#gInfo', e => /購買 🐟 120/.test(e.textContent)), '預覽未擁有的車身會出現購買鈕');
  await p.click('#gInfo [data-a=buy]'); await sleep(500);
  let s = await p.evaluate(() => ({ fish: MK.Save.d.fish, own: MK.Save.d.own.body, b: MK.Save.d.build.body }));
  ok(s.fish === 180 && s.own.includes('sport') && s.b === 'sport', `買流線跑車：剩 ${s.fish} 魚、車身 ${s.b}`);
  await p.click('#gTabs [data-g-tab=wheel]'); await sleep(200); await p.click('#gList [data-g-part=big]'); await p.click('#gInfo [data-a=buy]');
  await p.click('#gTabs [data-g-tab=color]'); await sleep(200); await p.click('#gList [data-g-part="#22b8cf"]'); await p.click('#gInfo [data-a=buy]');
  await p.click('#gTabs [data-g-tab=acc]'); await sleep(200); await p.click('#gList [data-g-part=crown]');
  ok(await p.$eval('#gInfo [data-a=buy]', e => e.disabled), '魚不夠時購買鈕不能按');
  await p.click('#gList [data-g-part=flag]'); await p.click('#gInfo [data-a=buy]'); await sleep(700);
  s = await p.evaluate(() => ({ fish: MK.Save.d.fish, b: MK.Save.d.build }));
  ok(s.fish === 300 - 120 - 90 - 20 - 30 && s.b.wheel === 'big' && s.b.color === '#22b8cf' && s.b.acc === 'flag', `再買三樣：剩 ${s.fish} 魚 ${JSON.stringify(s.b)}`);
  await shot('u-garage-built');
  await p.click('#garage [data-a=back]'); await sleep(300);
  ok(await p.evaluate(() => MK.App.scene === 'title'), '從標題進車庫，返回回標題');

  // ── 計時賽 → 上傳 ──
  await p.evaluate(() => { MK.App.mode = 'tt'; MK.startRace('kenting'); });
  await sleep(300);
  await p.evaluate(() => {
    const R = MK.App.R, k = R.karts[0];
    k.auto = true; k.ai = Object.assign({}, k.ai || {}, { skill: 0.99, lane: 0, lineSkill: 1, noise: 0, noiseT: 0, itemT: 0, driftTier: 2, mul: 1, bad: 0, cutPlan: [], cutTake: [] });
    for (let n = 0; n < 60 * 200 && !(R.phase === 'done'); n++) {
      MK.C.stepRace(R, 1 / 60); R.events.length = 0;
      if (R.t >= 0 && !k.finished && R.frame % 3 === 0) MK.App.ghostRec.push([+k.x.toFixed(2), +k.y.toFixed(2), +k.z.toFixed(2), +k.hd.toFixed(3)]);
    }
    R.doneT = R.t - 5;
  });
  await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 20000 }).catch(() => {});
  await sleep(500); await shot('u-tt-result');
  s = await p.evaluate(() => ({ sc: MK.App.scene, fish: MK.Save.d.fish, rec: !!MK.Save.d.tt.kenting, gh: (MK.Save.d.tt.kenting || {}).gh, t: (MK.Save.d.tt.kenting || {}).time }));
  ok(s.sc === 'results' && s.rec && s.gh && s.gh.length > 100, `計時賽完成並存下壓縮幽靈車（${s.gh ? s.gh.length : 0} 字元，時間 ${s.t && s.t.toFixed(2)}）`);
  ok(s.fish === 40 + 2, `第一筆紀錄 +2 魚（現在 ${s.fish}）`);
  await p.click('#resBtns [data-a=upload]'); await sleep(300);
  await p.type('#nameIn', '橘貓車神'); await shot('u-name');
  await p.click('#nameDlg [data-a=nameOk]');
  await p.waitForFunction(() => /上傳成功|失敗/.test(document.getElementById('upMsg').textContent), { timeout: 10000 }).catch(() => {});
  await shot('u-uploaded');
  const um = await p.$eval('#upMsg', e => e.textContent);
  ok(/上傳成功.*第 1 名/.test(um), '上傳訊息：' + um);
  const ent = Object.values(getAt('kart/tt/kenting')).find(e => e.n === '橘貓車神'), ghs = getAt('kart/gh/kenting');
  ok(ent && ent.t > 40000 && ent.c === 'mochi' && ent.b === 'sport.big.#22b8cf.flag' && typeof ent.d === 'number', '資料庫收到成績 ' + JSON.stringify(ent));
  ok(ghs && Object.values(ghs)[0].length > 100 && Object.values(ghs)[0].length < 30000, `資料庫收到幽靈車（${ghs ? Object.values(ghs)[0].length : 0} 字元，上限 30000）`);
  ok(await p.$eval('#resBtns [data-a=upload]', e => e.disabled), '上傳後按鈕不能再按');

  // ── 排行榜 + 跟第一名比賽 ──
  await p.evaluate(() => MK.goBoard('kenting'));
  await p.waitForFunction(() => document.querySelector('#bList table'), { timeout: 8000 }).catch(() => {});
  await sleep(500); await shot('u-board');
  const rows = await p.$$eval('#bList tr', t => t.map(r => r.textContent));
  ok(rows.length === 2 && /橘貓車神/.test(rows[0]) && /<img/.test(rows[1]), '排行榜兩筆，惡意暱稱顯示成文字：' + rows.join(' | '));
  ok(!(await p.evaluate(() => window.__xss)), '沒有執行暱稱裡的程式');
  ok(await p.$eval('#bList tr', r => r.classList.contains('me')), '自己的紀錄有標出來');
  await p.click('#bTop'); await p.waitForFunction(() => MK.App.scene === 'race', { timeout: 8000 }).catch(() => {});
  s = await p.evaluate(() => ({ sc: MK.App.scene, g: MK.App.ghostPlay && MK.App.ghostPlay.name, n: MK.App.ghostPlay && MK.App.ghostPlay.pts.length, hz: MK.App.ghostPlay && MK.App.ghostPlay.hz, hud: document.getElementById('hudTrack').textContent }));
  ok(s.sc === 'race' && s.g === '橘貓車神' && s.hz === 10 && s.n > 300, `下載第一名幽靈車開跑（${s.n} 筆，HUD：${s.hud}）`);
  await sleep(5200); await shot('u-vs-ghost');
  ok(await p.evaluate(() => MK.RND().ghost && MK.RND().ghost.visible), '幽靈車有出現');
  await p.evaluate(() => MK.goBoard('taipei101'));
  await p.waitForFunction(() => /還沒有人上傳/.test(document.getElementById('bList').textContent), { timeout: 8000 }).catch(() => {});
  ok(await p.evaluate(() => /還沒有人上傳/.test(document.getElementById('bList').textContent) && document.getElementById('bTop').classList.contains('hidden')), '沒有資料的賽道顯示提示');

  // ── 鏡像模式 ──
  await p.evaluate(() => { MK.goTitle && 0; MK.Save.d.mirrorOK = false; MK.goChars('race'); MK.goTracks(); });
  ok(await p.$eval('#mirBtn', e => e.disabled && /解鎖/.test(e.textContent)), '還沒解鎖時鏡像鈕鎖住');
  await p.evaluate(() => { MK.Save.d.mirrorOK = true; MK.goTracks(); });
  await p.click('#mirBtn'); await sleep(200); await shot('u-tracks-mirror');
  ok(await p.evaluate(() => MK.App.mirror === true && /開/.test(document.getElementById('mirBtn').textContent)), '鏡像模式打開');
  await p.evaluate(() => MK.startRace('taipei101')); await sleep(1200); await shot('u-mirror-101');
  s = await p.evaluate(() => ({ m: MK.App.R.T === MK.built('taipei101', true), x: MK.App.R.T.x[10], x0: MK.built('taipei101').x[10] }));
  ok(s.m && Math.abs(s.x + s.x0) < 1e-6, '鏡像賽道 x 座標相反');
  // 一般比賽結算：小魚乾
  const f0 = await p.evaluate(() => MK.Save.d.fish);
  await p.evaluate(() => { const R = MK.App.R, k = R.karts[0]; k.auto = true; k.ai = Object.assign({}, R.karts[7].ai, { cutPlan: [], cutTake: [] }); for (let n = 0; n < 60 * 240 && R.phase !== 'done'; n++) { MK.C.stepRace(R, 1 / 60); R.events.length = 0; } R.doneT = R.t - 5; });
  await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 20000 }).catch(() => {});
  await sleep(400); await shot('u-race-result');
  s = await p.evaluate(() => ({ fish: MK.Save.d.fish, coins: MK.App.R.karts[0].coins, rank: MK.App.R.karts[0].rank, txt: document.querySelector('.fishGain') && document.querySelector('.fishGain').textContent }));
  ok(s.fish - f0 === s.coins + ([5, 3, 2, 1][s.rank] || 0), `比賽結算 +${s.fish - f0} 魚（撿到 ${s.coins}、第 ${s.rank + 1} 名）：${s.txt}`);
  // 大獎賽冠軍：獎金 + 解鎖
  await p.evaluate(() => { const A = MK.App; MK.Save.d.mirrorOK = false; A.mode = 'cup'; A.mirror = false; A.cup = window.KartTracks.CUPS[2]; A.cupIdx = 3; A.cupPts = MK.C.CHARS.slice(0, 8).map((c, i) => ({ ch: c.id, pts: 40 - i * 3, human: c.id === A.ch })); });
  const f1 = await p.evaluate(() => MK.Save.d.fish);
  await p.evaluate(() => MK.showCupEnd()); await sleep(400); await shot('u-cup-end');
  s = await p.evaluate(() => ({ fish: MK.Save.d.fish, ok: MK.Save.d.mirrorOK, medal: MK.Save.d.cups.island, txt: document.getElementById('resBody').textContent.slice(0, 80) }));
  ok(s.fish - f1 === 20 && s.ok && s.medal && s.medal[MK_DIFF(s)] !== undefined, `寶島盃冠軍 +20 魚、解鎖鏡像 ${JSON.stringify(s.medal)}`);

  // 重新整理後存檔還在
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MK, { timeout: 20000 }); await sleep(600);
  s = await p.evaluate(() => ({ fish: MK.Save.d.fish, b: MK.Save.d.build, t: document.querySelector('#title .fishTag').textContent }));
  ok(s.b.body === 'sport' && s.t.includes(String(s.fish)), `重新整理後存檔還在（${s.t}）`);
  console.log('errors:', JSON.stringify(errs.slice(0, 8)));
  ok(errs.length === 0, '瀏覽器沒有錯誤');
  console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
function MK_DIFF(s) { return Object.keys(s.medal || {})[0]; }
