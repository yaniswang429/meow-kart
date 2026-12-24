// 多人大廳：房主正常時 40 秒內不會誤關；房主手機斷網 → 其他人約 30～40 秒後看到「房主好像離線了」；房間滿 4 人時第 5 人進不去
// 用法：node tools/mp-lobby.js <puppeteer-core 路徑>
'use strict';
const path = require('path');
const puppeteer = require(process.argv[2]);
const ROOT = path.resolve(__dirname, '..'), PORT = 8797;
const fb = require('./mockfb.js').start(PORT, ROOT, { lat: 60, jit: 40 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
const URL0 = `http://localhost:${PORT}/?nosw&db=${encodeURIComponent(`http://localhost:${PORT}/fb`)}`;
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const errs = [];
  const mk = async n => { const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport({ width: 640, height: 360 }); p.on('pageerror', e => errs.push(n + ': ' + e.message));
    await p.evaluateOnNewDocument(nm => localStorage.setItem('mk-save', JSON.stringify({ set: { q: 'low', music: false, sfx: false, name: nm } })), n);
    await p.goto(URL0, { waitUntil: 'load' }); await p.waitForFunction(() => window.MK); await p.click('#title [data-a=lbGo]'); await sleep(300); return p; };
  const A = await mk('房主'), ps = [A];
  await A.click('[data-a=lbCreate]'); await A.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#lbCodeShow').textContent), { timeout: 10000 });
  const code = await A.$eval('#lbCodeShow', e => e.textContent);
  for (const n of ['二號', '三號', '四號']) { const p = await mk(n); await p.type('#lbCode', code); await p.click('[data-a=lbJoin]'); await p.waitForFunction(() => MK.Net.code, { timeout: 10000 }); ps.push(p); }
  const E = await mk('五號'); await E.type('#lbCode', code); await E.click('[data-a=lbJoin]');
  await E.waitForFunction(() => /滿/.test(document.querySelector('#lbMsg').textContent), { timeout: 10000 }).catch(() => {});
  ok(/滿/.test(await E.$eval('#lbMsg', e => e.textContent)), '第 5 個人加入 → 「房間已經滿了」');
  ok(await ps[3].$$eval('#lbPlayers .lbP:not(.empty)', e => e.length) === 4, '房間裡 4 個人');
  await sleep(40000);
  ok(await ps[1].evaluate(() => MK.App.scene === 'lobby' && !!MK.Net.code), '房主正常時，40 秒後大家都還在房間');
  await A.setOfflineMode(true);
  const t0 = Date.now();
  await ps[1].waitForFunction(() => !MK.Net.code, { timeout: 60000 }).catch(() => {});
  const msg = await ps[1].$eval('#lbMsg', e => e.textContent);
  ok(/房主好像離線/.test(msg), `房主斷網 ${((Date.now() - t0) / 1000).toFixed(0)} 秒後：「${msg}」`);
  ok(errs.length === 0, '沒有錯誤 ' + JSON.stringify(errs.slice(0, 3)));
  console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
  await b.close(); fb.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
