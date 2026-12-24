// 產生 PWA 圖示：用遊戲本身的 3D 畫面拍麻糬與卡丁車
// 用法：node tools/make-icon.js <puppeteer-core 路徑>
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require(process.argv[2]);
const ROOT = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html');
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8791);
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 });
  await p.goto('http://localhost:8791/?nosw', { waitUntil: 'load' });
  await p.waitForFunction(() => window.MK);
  const shots = {};
  for (const [name, zoom] of [['icon-512.png', 1], ['icon-maskable-512.png', 0.8]]) {
    const url = await p.evaluate(async (zoom) => {
      const THREE = await import('./vendor/three.min.js');
      MK.App.scene = 'icon';
      for (const s of document.querySelectorAll('.screen,.overlay,#rot')) s.style.display = 'none';
      const R = MK.RND(); R.showcase('mochi'); R.T = null;
      // 背景：粉紅到黃色的放射漸層 + 速度線
      const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
      const gr = g.createRadialGradient(256, 230, 20, 256, 256, 380); gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.45, '#ffb3d6'); gr.addColorStop(1, '#ff5fa2');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
      g.globalAlpha = 0.35; g.fillStyle = '#ffffff';
      for (let i = 0; i < 18; i++) { g.save(); g.translate(256, 250); g.rotate(i * Math.PI / 9); g.beginPath(); g.moveTo(0, 0); g.lineTo(520, -36); g.lineTo(520, 36); g.closePath(); g.fill(); g.restore(); }
      const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace;
      R.scene.background = bg;
      R.scene.children.filter(o => o.isMesh && !o.userData.kart).forEach(o => { if (o !== R.show) o.visible = false; });
      R.show.rotation.y = -0.05; R.show.position.set(0, -0.2, 0);
      R.cam.fov = 34 / zoom; R.cam.aspect = 1; R.cam.position.set(5.0, 2.7, 2.6); R.cam.lookAt(0.1, 0.95, 0.05); R.cam.updateProjectionMatrix();
      R.r.setPixelRatio(1); R.r.setSize(512, 512, false);
      R.r.render(R.scene, R.cam);
      return R.r.domElement.toDataURL('image/png');
    }, zoom);
    shots[name] = Buffer.from(url.split(',')[1], 'base64');
  }
  fs.writeFileSync(path.join(ROOT, 'icon-512.png'), shots['icon-512.png']);
  fs.writeFileSync(path.join(ROOT, 'icon-maskable-512.png'), shots['icon-maskable-512.png']);
  // 小尺寸：用 canvas 縮小
  for (const [n, sz] of [['icon-192.png', 192], ['icon-180.png', 180]]) {
    const url = await p.evaluate(async (src, sz) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, sz, sz); return c.toDataURL('image/png'); }, 'data:image/png;base64,' + shots['icon-512.png'].toString('base64'), sz);
    fs.writeFileSync(path.join(ROOT, n), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log('圖示完成');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
