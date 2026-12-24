// 多人連線測試：3 個獨立的瀏覽器（各自的存檔），連到本機的假 Firebase（有網路延遲＋抖動）
// A 建立房間（手機橫放）、B 用分享連結加入（手機直放）、C 輸入房號加入（電腦）
// → 大廳同步 → 單場比賽（3 圈，大家用方向鍵真的開）→ C 斷網 → 房主接手 → 成績一致 → 回大廳
// → 大獎賽（1 圈）第 1 場 → 下一場 → 房主離開，B 收到房間關閉
// 用法：node tools/mp.js <puppeteer-core 路徑> <輸出資料夾>   環境變數 LAT（毫秒，預設 80）、JIT（預設 60）
'use strict';
const path = require('path'), fs = require('fs');
const [, , pptr, outDir] = process.argv;
const puppeteer = require(pptr);
const ROOT = path.resolve(__dirname, '..'), PORT = 8795;
const fb = require('./mockfb.js').start(PORT, ROOT, { lat: +(process.env.LAT || 80), jit: +(process.env.JIT || 60) });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
const URL0 = `http://localhost:${PORT}/?nosw&db=${encodeURIComponent(`http://localhost:${PORT}/fb`)}`;
fs.mkdirSync(outDir, { recursive: true });

// 自動駕駛：只透過鍵盤（MK.Keys）開車，有道具就按 X
const BOT = () => {
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const A = MK.App, R = A.R; if (!R || A.scene !== 'race') { MK.Keys.ArrowLeft = MK.Keys.ArrowRight = MK.Keys.KeyX = false; return; }
    const k = R.karts[A.me], T = R.T; if (k.remote || k.finished) { MK.Keys.ArrowLeft = MK.Keys.ArrowRight = false; return; }
    let px, pz;
    if (k.br >= 0) { const B = T.cuts[k.br], j = Math.min(B.n - 1, k.bi + 12); px = B.x[j]; pz = B.z[j]; }
    else { const j = (k.si + Math.round(6 + Math.max(k.sp, 6) * 0.4)) % T.N; px = T.x[j] + T.nx[j] * T.line[j] * 0.7; pz = T.z[j] + T.nz[j] * T.line[j] * 0.7; }
    let d = Math.atan2(pz - k.z, px - k.x) - k.hd; d = Math.atan2(Math.sin(d), Math.cos(d));
    MK.Keys.ArrowLeft = d < -0.04; MK.Keys.ArrowRight = d > 0.04;
    window.__it = (window.__it || 0) + 1;
    if (!window.__hold) MK.Keys.KeyX = !!k.item && k.roll <= 0 && window.__it % 60 < 12;
  }, 16);
};

(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const errs = [];
  const mk = async (name, vp) => {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage(); await p.setViewport(vp);
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(name + ': ' + m.text()); });
    // 省電畫質（軟體繪圖比較快）
    await p.evaluateOnNewDocument(() => { if (!localStorage.getItem('mk-save')) localStorage.setItem('mk-save', JSON.stringify({ set: { q: 'low', music: false, sfx: false } })); });
    p.ctx = ctx; p.nm = name; return p;
  };
  const shot = (p, n) => p.screenshot({ path: path.join(outDir, n + '.png') }).catch(() => {});
  const A = await mk('A', { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const B = await mk('B', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const Cp = await mk('C', { width: 800, height: 450 });
  const all = [A, B, Cp];
  const ev = (p, f, ...a) => p.evaluate(f, ...a);
  const tap = async (p, sel) => { await p.waitForSelector(sel, { visible: true, timeout: 15000 }); await p.click(sel); };

  // ── 建立房間 ──
  await A.goto(URL0, { waitUntil: 'load' }); await A.waitForFunction(() => window.MK, { timeout: 20000 });
  await tap(A, '#title [data-a=lbGo]'); await sleep(300);
  await tap(A, '[data-a=lbCreate]'); await sleep(400);
  ok(/暱稱/.test(await A.$eval('#lbMsg', e => e.textContent)), '沒填暱稱會提醒');
  await A.type('#lbName', '房主小橘'); await tap(A, '[data-a=lbCreate]');
  await A.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#lbCodeShow').textContent), { timeout: 15000 });
  const code = await A.$eval('#lbCodeShow', e => e.textContent);
  ok(true, `建立房間 ${code}`);

  // ── 找不到房間 ──
  await Cp.goto(URL0, { waitUntil: 'load' }); await Cp.waitForFunction(() => window.MK, { timeout: 20000 });
  await tap(Cp, '#title [data-a=lbGo]'); await Cp.type('#lbName', '電腦喵');
  const bad = code === '9999' ? '9998' : '9999';
  await Cp.type('#lbCode', bad); await tap(Cp, '[data-a=lbJoin]');
  await Cp.waitForFunction(() => /找不到/.test(document.querySelector('#lbMsg').textContent), { timeout: 10000 }).catch(() => {});
  ok(/找不到/.test(await Cp.$eval('#lbMsg', e => e.textContent)), '輸入不存在的房號 → 「找不到這個房間」');

  // ── B 用分享連結加入、C 輸入房號加入 ──
  await B.goto(URL0 + '&room=' + code, { waitUntil: 'load' }); await B.waitForFunction(() => window.MK, { timeout: 20000 });
  await sleep(500);
  ok(await ev(B, () => MK.App.scene === 'lobby' && document.querySelector('#lbCode').value), '分享連結直接打開多人畫面、房號已填好');
  await shot(B, 'mp-entry-portrait');
  await B.type('#lbName', '直放阿B'); await tap(B, '[data-a=lbJoin]');
  await Cp.$eval('#lbCode', e => { e.value = ''; }); await Cp.type('#lbCode', code); await Cp.keyboard.press('Enter');
  for (const p of all) await p.waitForFunction(() => document.querySelectorAll('#lbPlayers .lbP:not(.empty)').length === 3, { timeout: 15000 }).catch(() => {});
  const counts = await Promise.all(all.map(p => p.$$eval('#lbPlayers .lbP:not(.empty)', e => e.length)));
  ok(counts.every(n => n === 3), `三個人都看到 3 位玩家 ${counts}`);
  // B 換角色、A 選賽道和難度 → 大家都看得到
  await tap(B, '#lbChars [data-c=pudding]'); await tap(Cp, '#lbChars [data-c=sesame]').catch(() => {});
  await A.waitForFunction(() => /布丁/.test(document.querySelector('#lbPlayers').textContent), { timeout: 8000 }).catch(() => {});
  ok(await ev(A, () => MK.Net.room && Object.values(MK.Net.room.pl).some(s => JSON.parse(s).c === 'pudding')), 'B 換成布丁，房主那邊同步更新');
  await A.select('#lbSel', 'kenting'); await sleep(200); await tap(A, '#lbSet [data-d=easy]');
  await B.waitForFunction(() => /墾丁/.test(document.querySelector('#lbSet').textContent) && /輕鬆/.test(document.querySelector('#lbSet').textContent), { timeout: 8000 }).catch(() => {});
  ok(/墾丁/.test(await B.$eval('#lbSet', e => e.textContent)), 'B 看到房主選的賽道（墾丁）與難度');
  ok(await ev(B, () => document.querySelector('#lbStart').classList.contains('hidden')), '只有房主有「開始比賽」鈕');
  await shot(A, 'mp-lobby-landscape'); await shot(B, 'mp-lobby-portrait'); await shot(Cp, 'mp-lobby-pc');

  // ── 開始比賽 ──
  for (const p of all) await ev(p, BOT);
  await tap(A, '#lbStart');
  for (const p of all) await p.waitForFunction(() => MK.App.scene === 'race', { timeout: 15000 }).catch(() => {});
  const st = await Promise.all(all.map(p => ev(p, () => ({ scene: MK.App.scene, me: MK.App.me, n: MK.App.R && MK.App.R.karts.length, pos: MK.App.R && MK.App.R.karts.map(k => [k.ch, +k.x.toFixed(1), +k.z.toFixed(1)]), rem: MK.App.R && MK.App.R.karts.map(k => k.remote ? 1 : 0).join('') }))));
  ok(st.every(s => s.scene === 'race' && s.n === 8), '三台都進入比賽，各 8 台車');
  ok(new Set(st.map(s => s.me)).size === 3, `每個人開不同台車 ${st.map(s => s.me)}`);
  ok(st.every(s => JSON.stringify(s.pos) === JSON.stringify(st[0].pos)), '三台的起跑格位、角色完全一樣');
  console.log('  遠端車標記（1=別人開）', st.map(s => s.rem).join(' | '));
  await sleep(3000); await shot(B, 'mp-count-portrait');
  // 倒數同步：GO 的時間差
  await Promise.all(all.map(p => p.waitForFunction(() => MK.App.R && MK.App.R.t > 0.5, { timeout: 20000 })));
  // 對時：三台在同一台電腦上，真正的時間差是 0，估出來的誤差要很小
  const offs = await Promise.all(all.map(p => ev(p, () => Math.round(MK.Net.off))));
  ok(offs.every(o => Math.abs(o) < 120), `三台的對時誤差 ${offs.join(' / ')} 毫秒`);
  // 位置同步：B 自己的位置 vs A 看到的 B
  await sleep(6000);
  const errSamples = [];
  for (let i = 0; i < 6; i++) {
    const [a, bb] = await Promise.all([ev(A, () => { const R = MK.App.R; return { t: R.t, k: R.karts.map(k => [k.x, k.z, k.sp]), d: MK.MP.delay }; }), ev(B, () => { const R = MK.App.R; return { t: R.t, me: MK.App.me, k: R.karts.map(k => [k.x, k.z, k.sp]) }; })]);
    const me = bb.me, ex = Math.hypot(a.k[me][0] - bb.k[me][0], a.k[me][1] - bb.k[me][1]);
    errSamples.push({ ex: +ex.toFixed(1), exp: +(bb.k[me][2] * (a.d + Math.abs(bb.t - a.t))).toFixed(1), d: +a.d.toFixed(2) });
    await sleep(700);
  }
  console.log('  A 看到的 B 跟 B 真正位置差（公尺）/ 預期落後距離 / 內插延遲', JSON.stringify(errSamples));
  ok(errSamples.every(s => s.ex < s.exp + 6), '遠端車位置差都在延遲造成的範圍內');
  await shot(A, 'mp-race-landscape'); await shot(B, 'mp-race-portrait'); await shot(Cp, 'mp-race-pc');
  // ── 道具同步：B 用毛線球、貓薄荷、貓爪閃電 → 房主畫面要出現 ──
  const bMe = await ev(B, () => MK.App.me);
  const useB = async item => { await ev(B, it => { const k = MK.App.R.karts[MK.App.me]; k.item = it; k.stock = 1; k.roll = 0; k.pend = null; window.__hold = true; MK.Keys.KeyX = true; }, item); await sleep(500); await ev(B, () => { MK.Keys.KeyX = false; window.__hold = false; }); };
  // 房主這邊記錄「收到事件後有沒有生出那顆毛線球」（可能下一格就撞到前面的車消失）
  await ev(A, () => { const f = MK.C.netEvent; window.__net = []; MK.C.netEvent = (R, e) => { const r = f(R, e); window.__net.push([e.type, e.item, e.id, R.proj.some(P => P.id === e.id) || R.clouds.some(c => c.id === e.id)]); return r; }; });
  await useB('yarn');
  ok(await A.waitForFunction(me => window.__net.some(n => n[1] === 'yarn' && String(n[2]).startsWith(me + '.') && n[3]), { timeout: 4000 }, bMe).then(() => true, () => false), 'B 丟出的毛線球出現在房主畫面');
  await useB('catnip');
  ok(await A.waitForFunction(me => window.__net.some(n => n[1] === 'catnip' && String(n[2]).startsWith(me + '.') && n[3]), { timeout: 4000 }, bMe).then(() => true, () => false), 'B 丟的貓薄荷煙霧出現在房主畫面');
  await sleep(13000);   // 等貓爪閃電冷卻
  const ahead = await ev(A, me => { const R = MK.App.R; return R.karts.filter(k => !k.remote && !k.finished && k.prog > R.karts[me].prog + 15).length; }, bMe);
  await useB('paw');
  const pawOk = await A.waitForFunction(() => MK.App.R.lightCD > 0 && MK.App.R.karts.some(k => !k.remote && (k.shrink > 0)), { timeout: 4000 }).then(() => true, () => false);
  ok(pawOk || ahead === 0, `B 的貓爪閃電讓房主負責的車縮小（前面有 ${ahead} 台）`);
  const tags = await ev(A, () => MK.RND().karts.filter(m => m.userData.tag).length);
  ok(tags === 2, `房主畫面上有 2 個玩家名牌（${tags}）`);

  // ── C 斷網 → 房主接手 ──
  const cId = await ev(Cp, () => MK.App.me);
  await Cp.setOfflineMode(true);
  const t0 = Date.now();
  await A.waitForFunction(id => MK.MP.tk.includes(id), { timeout: 12000 }, cId).catch(() => {});
  const took = (Date.now() - t0) / 1000;
  ok(await ev(A, id => MK.MP.tk.includes(id) && !MK.App.R.karts[id].remote && !!MK.App.R.karts[id].ai, cId), `C 斷線 ${took.toFixed(1)} 秒後房主接手（電腦代跑）`);
  await B.waitForFunction(id => MK.MP.tk.includes(id), { timeout: 8000 }, cId).catch(() => {});
  ok(await ev(B, id => MK.MP.tk.includes(id), cId), 'B 也知道 C 被接手');
  const m0 = await ev(B, id => [MK.App.R.karts[id].x, MK.App.R.karts[id].z], cId); await sleep(2000);
  const m1 = await ev(B, id => [MK.App.R.karts[id].x, MK.App.R.karts[id].z], cId);
  ok(Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) > 10, `接手後 C 的車在 B 畫面上繼續跑（2 秒 ${Math.hypot(m1[0] - m0[0], m1[1] - m0[1]).toFixed(0)} 公尺）`);
  // C 自己這邊：收不到房主 → 回多人畫面並顯示原因；或串流還連著 → 知道自己被接手，變成觀戰
  await Cp.waitForFunction(() => MK.App.scene === 'lobby' || MK.MP.tk.includes(MK.App.me), { timeout: 15000 }).catch(() => {});
  const cs = await ev(Cp, () => ({ scene: MK.App.scene, msg: document.querySelector('#lbMsg').textContent, hud: document.querySelector('#hudNet').textContent, tk: MK.MP.tk.includes(MK.App.me) }));
  console.log('  C 斷網後', JSON.stringify(cs));
  ok((cs.scene === 'lobby' && /房主|中斷/.test(cs.msg)) || (cs.scene === 'race' && cs.tk && /電腦代跑/.test(cs.hud)), 'C 自己這邊有清楚的提示（回到多人畫面，或顯示「由電腦代跑」）');
  await shot(Cp, 'mp-c-offline');

  // ── 跑完 → 成績 ──
  const evCount = await ev(A, () => Object.values(MK.MP.seen).reduce((a, b) => a + b, 0));
  for (const p of [A, B]) await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 240000 }).catch(() => {});
  const res = await Promise.all([A, B].map(p => ev(p, () => ({ scene: MK.App.scene, rows: [...document.querySelectorAll('#resBody tr')].map(r => r.children[1].textContent), me: document.querySelector('#resBody tr.me') && document.querySelector('#resBody tr.me').children[0].textContent, fish: MK.Save.d.fish }))));
  ok(res.every(r => r.scene === 'results'), '兩台都出現成績畫面');
  ok(JSON.stringify(res[0].rows) === JSON.stringify(res[1].rows), '兩台成績順序一樣：' + res[0].rows.join('、'));
  ok(res[0].rows.some(r => /房主小橘/.test(r)) && res[0].rows.some(r => /直放阿B/.test(r)) && res[0].rows.some(r => /電腦喵.*🤖/.test(r)), '成績上有玩家暱稱，被接手的標 🤖');
  const paid = await Promise.all([A, B].map(p => ev(p, () => [MK.MP.paid[MK.MP.rid], MK.Save.d.fish])));
  ok(paid.every(([g, f]) => g != null && g === f), `兩台都有算小魚乾（${JSON.stringify(paid)}）`);
  ok(evCount > 0, `房主收到別人的道具事件 ${evCount} 筆`);
  console.log(`  假伺服器：寫入 ${fb.stats.writes} 次、推送 ${fb.stats.events} 筆、下載 ${(fb.stats.bytesOut / 1024 / 1024).toFixed(2)} MB`);
  await shot(A, 'mp-result-landscape'); await shot(B, 'mp-result-portrait');
  ok(await ev(B, () => !document.querySelector('[data-a=lbAgain]') && !!document.querySelector('[data-a=lbLeave]')), 'B 的成績畫面只有「離開房間」（等房主）');

  // ── 回大廳 → 大獎賽（測試用 1 圈）──
  await tap(A, '#resBtns [data-a=lbLobby]');
  await B.waitForFunction(() => MK.App.scene === 'lobby', { timeout: 10000 }).catch(() => {});
  ok(await ev(B, () => MK.App.scene === 'lobby' && !document.querySelector('#lbRoom').classList.contains('hidden')), '房主按回大廳，B 也回到房間');
  await tap(A, '#lbSet [data-m=cup]'); await ev(A, () => { MK.MP.set.laps = 1; });
  await B.waitForFunction(() => /大獎賽/.test(document.querySelector('#lbSet').textContent), { timeout: 8000 }).catch(() => {});
  ok(/大獎賽/.test(await B.$eval('#lbSet', e => e.textContent)), 'B 看到大獎賽設定');
  await tap(A, '#lbStart');
  for (const p of [A, B]) await p.waitForFunction(() => MK.App.scene === 'race', { timeout: 15000 }).catch(() => {});
  ok(await ev(B, () => MK.App.scene === 'race' && MK.App.R.laps === 1 && /1\/4/.test(document.querySelector('#hudTrack').textContent)), '大獎賽第 1 場開始（1/4）');
  for (const p of [A, B]) await p.waitForFunction(() => MK.App.scene === 'results', { timeout: 150000 }).catch(() => {});
  const r1 = await Promise.all([A, B].map(p => ev(p, () => MK.MP.res && MK.MP.res.pts)));
  ok(r1[0] && JSON.stringify(r1[0]) === JSON.stringify(r1[1]) && r1[0].reduce((a, b) => a + b, 0) === 39, `兩台積分一樣 ${JSON.stringify(r1[0])}`);
  await shot(B, 'mp-cup1-portrait');
  await tap(A, '#resBtns [data-a=lbNext]');
  for (const p of [A, B]) await p.waitForFunction(() => MK.App.scene === 'race' && MK.MP.cfg.idx === 1, { timeout: 15000 }).catch(() => {});
  const c2 = await Promise.all([A, B].map(p => ev(p, () => ({ idx: MK.MP.cfg.idx, track: MK.MP.cfg.track, slots: MK.MP.cfg.slots, pts: MK.MP.cfg.pts }))));
  ok(c2.every(c => c.idx === 1) && c2[0].track === c2[1].track, `第 2 場開始：${c2[0].track}`);
  const best = c2[0].pts.indexOf(Math.max(...c2[0].pts));
  ok(c2[0].slots[best] === 7, '積分最高的排最後面起跑');
  await sleep(2500);
  // ── 房主離開 → B 收到房間關閉 ──
  await tap(A, '#pauseBtn'); await sleep(300);
  ok(await ev(A, () => MK.App.R.t > -10 && /選單/.test(document.querySelector('#pause h2').textContent) && document.querySelector('#pause [data-a=restart]').classList.contains('hidden')), '多人比賽的選單：沒有「重新開始」');
  const tA = await ev(A, () => MK.App.R.t); await sleep(1000);
  ok(await ev(A, t => MK.App.R.t > t + 0.5, tA), '打開選單時比賽繼續跑（不會暫停）');
  await tap(A, '#pause [data-a=title]');
  await B.waitForFunction(() => MK.App.scene === 'lobby', { timeout: 15000 }).catch(() => {});
  ok(await ev(B, () => MK.App.scene === 'lobby' && /房主離開/.test(document.querySelector('#lbMsg').textContent)), 'B 看到「房主離開了，房間已經關閉」');
  await shot(B, 'mp-closed-portrait');
  await sleep(800);
  ok(!fb.getAt('kart/rooms/' + code), '房間資料已刪除 ' + JSON.stringify(fb.getAt('kart/rooms/' + code) || '').slice(0, 120) + `（關閉後被擋下的寫入 ${fb.stats.denied || 0} 次）`);
  ok(errs.length === 0, '沒有錯誤 ' + JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `✘ ${fails} 項失敗` : '全部通過');
  await b.close(); fb.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
