// 手機畫面測試：直放（390×844）和橫放（844×390）兩種方向，每個畫面都截圖，並檢查按鈕有沒有重疊、跑出畫面
// 用法：node tools/phone.js <puppeteer-core 路徑> <輸出資料夾> [portrait|landscape|both]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const [, , pptr, outDir, which] = process.argv;
const puppeteer = require(pptr);
const ROOT = path.resolve(__dirname, '..');
// 靜態檔案＋假 Firebase（多人連線大廳要用；不會碰到正式資料庫）
const fb = require('./mockfb.js').start(8799, ROOT, {}), srv = fb;
void http; void fs;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
// 檢查：看得到的按鈕不能互相重疊、不能超出畫面
const layoutCheck = sel => `(() => {
  const vw = innerWidth, vh = innerHeight, out = [], els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; });
  const R = els.map(e => [e, e.getBoundingClientRect()]);
  for (const [e, r] of R) if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push('超出畫面：' + (e.id || e.textContent.trim().slice(0, 8)));
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i][1], b = R[j][1]; const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (ox > 2 && oy > 2 && !R[i][0].contains(R[j][0]) && !R[j][0].contains(R[i][0])) out.push('重疊：' + (R[i][0].id || R[i][0].textContent.trim().slice(0, 8)) + ' × ' + (R[j][0].id || R[j][0].textContent.trim().slice(0, 8))); }
  return out;
})()`;
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const modes = which === 'portrait' ? [['portrait', 390, 844]] : which === 'landscape' ? [['landscape', 844, 390]] : [['portrait', 390, 844], ['landscape', 844, 390]];
  for (const [tag, W, H] of modes) {
    const p = await b.newPage();
    await p.setViewport({ width: W, height: H, isMobile: true, hasTouch: true, deviceScaleFactor: 2, isLandscape: W > H });
    await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://localhost:8799/?nosw&db=${encodeURIComponent('http://localhost:8799/fb')}`, { waitUntil: 'load' }); await p.waitForFunction(() => window.MK); await sleep(900);
    const shot = async (name, sel) => {
      await p.screenshot({ path: path.join(outDir, `${tag}-${name}.png`) });
      if (sel) { const bad = await p.evaluate(layoutCheck(sel)); ok(!bad.length, `${tag} ${name}：按鈕沒有重疊或超出畫面 ${bad.length ? JSON.stringify(bad.slice(0, 4)) : ''}`); }
    };
    await shot('title', '#title .btn');
    // 多人連線大廳（輸入畫面 → 建立房間後的房主畫面）
    await p.click('#title [data-a=lbGo]'); await sleep(400); await shot('lobby-entry', '#lobby .btn, #lobby .lbIn');
    await p.type('#lbName', '測試喵'); await p.click('[data-a=lbCreate]');
    await p.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#lbCodeShow').textContent), { timeout: 10000 }).catch(() => {}); await sleep(500);
    await shot('lobby-room', '#lobby .btn, #lobby .chip, #lbSel');
    await p.click('#lbSet [data-m=cup]'); await sleep(300); await shot('lobby-cup', '#lobby .btn, #lobby .chip, #lbSel');
    await p.click('[data-a=lbExit]'); await sleep(400);
    await p.evaluate(() => MK.goChars('cup')); await sleep(700); await shot('chars', '#chars .btn, #chars .char, #diffRow button');
    await p.evaluate(() => MK.goTracks()); await sleep(400); await shot('cups', '#tracks .btn, #tracks .cup');
    await p.evaluate(() => { MK.App.mode = 'race'; MK.goTracks(); }); await sleep(400); await shot('tracks', '#tracks .btn.small, #mirBtn');
    await p.evaluate(() => { MK.Save.d.fish = 200; MK.goGarage(); }); await sleep(700); await shot('garage', '#garage .btn, .gtab, #gInfo');
    await p.evaluate(() => MK.goBoard('kenting')); await sleep(1500); await shot('board', '#board .btn, #bList');
    await p.evaluate(() => { MK.App.mode = 'race'; MK.startRace('taipei101'); }); await sleep(1200);
    await shot('race-count', '.tb, #pauseBtn, #hudItem, #mini');
    // 比賽中（快轉）
    await p.evaluate(() => { const R = MK.App.R; for (let n = 0; n < 60 * 12; n++) { MK.C.stepRace(R, 1 / 60); R.events.length = 0; } }); await sleep(1500);
    await shot('race', '.tb, #pauseBtn, #hudItem, #mini');
    // 觸控按鈕真的按得到：按住右下的甩尾鍵
    const hit = await p.evaluate(() => { const out = {}; for (const id of ['tL', 'tR', 'tDrift', 'tItem', 'tBrake', 'pauseBtn']) { const r = document.getElementById(id).getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); out[id] = !!e && (e.id === id || document.getElementById(id).contains(e)); } return out; });
    ok(Object.values(hit).every(Boolean), `${tag} 觸控按鈕都點得到 ${JSON.stringify(hit)}`);
    const sz = await p.evaluate(() => ['tL', 'tR', 'tDrift', 'tItem'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().width)));
    ok(sz.every(s => s >= 60), `${tag} 主要按鈕夠大（寬 ${sz.join('/')} px，至少 60）`);
    await p.evaluate(() => MK.App && document.querySelector('[data-a=pause]').click()); await sleep(300); await shot('pause', '#pause .btn');
    await p.evaluate(() => document.querySelector('#pause [data-a=resume]').click());
    await p.evaluate(() => { const R = MK.App.R; R.karts[0].auto = true; let n = 0; while (R.phase !== 'done' && n < 60 * 300) { MK.C.stepRace(R, 1 / 60); R.events.length = 0; n++; } R.doneT = R.t - 5; });
    await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 15000 }).catch(() => {}); await sleep(400);
    await shot('results', '#resBtns .btn');
    await p.evaluate(() => document.querySelector('[data-a=help]').click()); await sleep(300); await shot('help', '#help .btn');
    await p.evaluate(() => document.querySelector('[data-a=closeHelp]').click());
    ok(errs.length === 0, `${tag} 沒有錯誤 ${JSON.stringify(errs.slice(0, 3))}`);
    await p.close();
  }
  console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
