// 喵喵卡丁車 — 3D 畫面（Three.js）：角色、卡丁車、8 條賽道場景、特效、鏡頭
import * as THREE from './vendor/three.min.js';

const C = window.KartCore;
const TAU = Math.PI * 2;
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","Heiti TC",sans-serif';

// ───────────────────────── 材質 ─────────────────────────
const toonGrad = (() => {
  const t = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
})();
const matCache = new Map();
function toon(color, opt) {
  const key = color + JSON.stringify(opt || {});
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: toonGrad }, opt || {})));
  return matCache.get(key);
}
function basic(color, opt) {
  const key = 'b' + color + JSON.stringify(opt || {});
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshBasicMaterial(Object.assign({ color }, opt || {})));
  return matCache.get(key);
}
// 描邊：沿法線往外推的背面
const outlineMat = new THREE.ShaderMaterial({
  uniforms: { thick: { value: 0.035 }, color: { value: new THREE.Color('#2a1a12') } },
  vertexShader: 'uniform float thick; void main(){ vec3 p = position + normal * thick;\n#ifdef USE_INSTANCING\n gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);\n#else\n gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);\n#endif\n}',
  fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }',
  side: THREE.BackSide,
});
function mesh(geo, mat, outline) {
  const m = new THREE.Mesh(geo, mat);
  if (outline) { const o = new THREE.Mesh(geo, outlineMat); m.add(o); }
  return m;
}
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const rnd = C.rng(4242);
const pick = a => a[Math.floor(rnd() * a.length)];

// ───────────────────────── 角色與卡丁車 ─────────────────────────
const LOOKS = {
  mochi: { fur: '#ffa94d', dark: '#e8590c', belly: '#fff4e2', ear: '#ffc2cf', iris: '#3a2414', stripes: true },
  tangyuan: { fur: '#fff3dc', dark: '#ffc78a', belly: '#ffffff', ear: '#ffc2cf', iris: '#4a2c1a', spots: true, kitten: true },
  drmouse: { fur: '#a8a8be', dark: '#8e8ea6', belly: '#ffffff', ear: '#ffb3c2', iris: '#1a1a24', mouse: true, glasses: true, coat: true },
  pudding: { fur: '#fffaf2', dark: '#ff922b', dark2: '#3b3b45', belly: '#ffffff', ear: '#ffc2cf', iris: '#6ab04c', calico: true },
  sesame: { fur: '#383846', dark: '#22222c', belly: '#55556a', ear: '#ff8fab', iris: '#ffd43b' },
  snow: { fur: '#ffffff', dark: '#e6ecf7', belly: '#ffffff', ear: '#ffc2cf', iris: '#74c0fc', fluffy: true },
  minionA: { fur: '#9aa3b5', dark: '#7d8596', belly: '#e8ecf2', ear: '#ffb3c2', iris: '#1a1a24', mouse: true, cap: '#ff6b6b' },
  minionB: { fur: '#c08a5a', dark: '#9a6a40', belly: '#f2e2cc', ear: '#ffb3c2', iris: '#1a1a24', mouse: true, cap: '#51cf66' },
};
const G = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  sphereLo: new THREE.SphereGeometry(1, 10, 8),
  cone3: new THREE.ConeGeometry(1, 1, 3, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  capsule: new THREE.CapsuleGeometry(1, 1, 6, 12),
  torus: new THREE.TorusGeometry(1, 0.12, 8, 24),
};
const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.34, 18).rotateX(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 12).rotateX(Math.PI / 2);

function part(geo, color, sx, sy, sz, x, y, z, outline, mat) {
  const m = mesh(geo, mat || toon(color), outline);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  return m;
}

function buildCharacter(id) {
  const L = LOOKS[id], g = new THREE.Group();
  const head = new THREE.Group(); head.position.set(0.05, 1.42, 0); g.add(head);
  const hs = L.kitten ? 1.08 : 1;
  head.scale.setScalar(hs);
  // 身體
  const body = part(G.sphere, L.coat ? '#f8f9fa' : L.fur, 0.52, 0.55, 0.5, -0.05, 0.92, 0, true);
  g.add(body);
  g.add(part(G.sphere, L.belly, 0.36, 0.4, 0.34, 0.18, 0.88, 0));
  if (L.coat) { g.add(part(G.box, '#4dabf7', 0.08, 0.3, 0.06, 0.42, 1.0, 0.12)); }
  // 頭
  const furSx = L.fluffy ? 1.08 : 1;
  head.add(part(G.sphere, L.fur, 0.5 * furSx, 0.44 * furSx, 0.52 * furSx, 0, 0, 0, true));
  if (L.fluffy) for (const s of [-1, 1]) head.add(part(G.sphere, L.fur, 0.22, 0.2, 0.2, -0.02, -0.18, s * 0.45, true));
  // 耳朵
  for (const s of [-1, 1]) {
    if (L.mouse) {
      head.add(part(G.sphere, L.fur, 0.08, 0.26, 0.26, -0.08, 0.36, s * 0.36, true));
      head.add(part(G.sphere, L.ear, 0.05, 0.18, 0.18, -0.02, 0.36, s * 0.36));
    } else {
      const earCol = L.calico ? (s < 0 ? L.dark : L.dark2) : L.fur;
      const e = part(G.cone3, earCol, 0.2, 0.34, 0.2, -0.04, 0.42, s * 0.28, true); e.rotation.x = s * 0.28; e.rotation.y = Math.PI / 6; head.add(e);
      const ei = part(G.cone3, L.ear, 0.12, 0.22, 0.12, 0.04, 0.4, s * 0.27); ei.rotation.x = s * 0.28; ei.rotation.y = Math.PI / 6; head.add(ei);
    }
  }
  // 花紋
  if (L.stripes) for (const [y, z, r] of [[0.33, 0, 0], [0.3, 0.14, 0.4], [0.3, -0.14, -0.4]]) { const st = part(G.box, L.dark, 0.18, 0.05, 0.05, 0.2, y, z); st.rotation.x = r; st.rotation.z = -0.5; head.add(st); }
  if (L.calico) { head.add(part(G.sphere, L.dark, 0.3, 0.26, 0.28, 0.04, 0.2, -0.26)); head.add(part(G.sphere, L.dark2, 0.26, 0.22, 0.26, -0.1, 0.18, 0.28)); }
  if (L.spots) { head.add(part(G.sphere, L.dark, 0.2, 0.16, 0.2, 0.1, 0.3, 0.2)); g.add(part(G.sphere, L.dark, 0.25, 0.2, 0.2, -0.2, 1.1, -0.3)); }
  // 臉：口鼻、鼻子、眼睛、腮紅、鬍鬚
  if (L.mouse) {
    const sn = part(G.sphere, L.fur, 0.26, 0.18, 0.2, 0.42, -0.08, 0, true); head.add(sn);
    head.add(part(G.sphere, '#ff7a95', 0.07, 0.07, 0.07, 0.68, -0.06, 0));
  } else {
    head.add(part(G.sphere, L.belly === '#55556a' ? '#4a4a5c' : '#fffaf0', 0.16, 0.13, 0.26, 0.42, -0.14, 0));
    head.add(part(G.sphere, '#ff7a95', 0.05, 0.04, 0.06, 0.56, -0.06, 0));
  }
  const eyeBig = L.kitten ? 1.18 : 1;
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(0.4, 0.06, s * 0.2); head.add(eg);
    eg.add(part(G.sphere, '#ffffff', 0.06, 0.13 * eyeBig, 0.1 * eyeBig, 0, 0, 0));
    eg.add(part(G.sphere, L.iris, 0.05, 0.1 * eyeBig, 0.08 * eyeBig, 0.03, -0.01, 0));
    eg.add(part(G.sphere, '#111111', 0.04, 0.065 * eyeBig, 0.05 * eyeBig, 0.05, -0.01, 0));
    eg.add(part(G.sphereLo, '#ffffff', 0.025, 0.03, 0.03, 0.08, 0.04, -s * 0.02));
    head.add(part(G.sphereLo, '#ffaabd', 0.03, 0.05, 0.08, 0.38, -0.12, s * 0.34));
  }
  if (L.glasses) for (const s of [-1, 1]) { const r = part(G.torus, '#333333', 0.14, 0.14, 0.14, 0.47, 0.06, s * 0.2); r.rotation.y = Math.PI / 2; head.add(r); }
  if (L.cap) { head.add(part(G.sphere, L.cap, 0.42, 0.2, 0.44, -0.02, 0.3, 0, true)); head.add(part(G.box, L.cap, 0.3, 0.04, 0.4, 0.35, 0.28, 0)); }
  const wh = new THREE.Group(); head.add(wh);
  const whMat = basic(L.belly === '#55556a' ? '#d0d0e0' : '#5a3a2a');
  for (const s of [-1, 1]) for (const a of [-0.12, 0.06]) { const w = new THREE.Mesh(G.box, whMat); w.scale.set(0.01, 0.01, 0.3); w.position.set(0.5, -0.12 + a * 0.4, s * 0.3); w.rotation.x = s * a; wh.add(w); }
  // 手臂握方向盤
  for (const s of [-1, 1]) {
    const arm = part(G.capsule, L.coat ? '#f8f9fa' : L.fur, 0.1, 0.2, 0.1, 0.38, 1.02, s * 0.3, true); arm.rotation.z = -1.1; arm.rotation.x = s * 0.25; g.add(arm);
    g.add(part(G.sphere, L.belly === '#55556a' ? L.fur : '#ffffff', 0.11, 0.1, 0.11, 0.66, 0.9, s * 0.22, true));
  }
  // 尾巴
  const tail = new THREE.Group(); tail.position.set(-0.5, 0.75, 0); g.add(tail);
  const segs = [];
  for (let i = 0; i < 5; i++) {
    const t = part(G.sphere, i === 4 && L.stripes ? L.dark : (L.mouse ? '#ffb3c2' : L.fur), 0.1 - i * 0.008, 0.1 - i * 0.008, 0.1 - i * 0.008, -i * 0.15, i * 0.12, 0, i % 2 === 0 && !L.mouse);
    tail.add(t); segs.push(t);
  }
  g.userData = { head, tail, segs, body };
  return g;
}


// 把一個群組裡「純顏色的卡通材質」合併成一個網格（用頂點顏色），描邊也合併成一個
const toonVC = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: toonGrad });
function bakeVC(root, skip) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), skipSet = new Set(skip || []);
  const col = [], out = [];
  const walk = o => { for (const c of o.children.slice()) { if (skipSet.has(c)) continue; if (c.isMesh && !c.isInstancedMesh) { const m = c.material; if (m === outlineMat) out.push(c); else if (m && m.isMeshToonMaterial && !m.map && !m.transparent && !Array.isArray(m)) col.push(c); } walk(c); } };
  walk(root);
  const merge = (list, withColor) => {
    if (list.length < 2) return null;
    let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), Cc = withColor ? new Float32Array(nv * 3) : null, I = new Uint32Array(ni);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(), M = new THREE.Matrix4();
    let vo = 0, io = 0;
    for (const o of list) {
      const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal;
      M.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(M);
      const c = withColor ? o.material.color : null;
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(M); P.set([v.x, v.y, v.z], (vo + i) * 3);
        v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], (vo + i) * 3);
        if (c) Cc.set([c.r, c.g, c.b], (vo + i) * 3);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) I[io++] = g.index.getX(i) + vo; else for (let i = 0; i < pa.count; i++) I[io++] = i + vo;
      vo += pa.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    if (Cc) geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.computeBoundingSphere();
    for (const o of list) { // 移除原本的零件（但保留它底下沒合併的子物件）
      for (const ch of o.children.slice()) if (!list.includes(ch) && !out.includes(ch) && !col.includes(ch)) { o.parent.attach(ch); }
      if (o.parent) o.parent.remove(o);
    }
    return geo;
  };
  const gc = merge(col, true), go = merge(out, false);
  if (gc) root.add(new THREE.Mesh(gc, toonVC));
  if (go) root.add(new THREE.Mesh(go, outlineMat));
}

function buildKart(charId) {
  const ch = C.CHAR[charId], col = ch.kart, root = new THREE.Group();
  const kart = new THREE.Group(); root.add(kart);
  const dark = '#2b2d3a';
  // 車身：膠囊壓扁
  const body = part(G.capsule, col, 0.42, 0.85, 0.72, 0, 0.62, 0, true); body.rotation.z = Math.PI / 2; kart.add(body);
  const nose = part(G.capsule, new THREE.Color(col).offsetHSL(0, 0, -0.12).getStyle(), 0.3, 0.6, 0.4, 0.95, 0.42, 0, true); nose.rotation.z = Math.PI / 2; kart.add(nose);
  kart.add(part(G.box, '#ffffff', 0.5, 0.06, 1.25, 0.55, 0.78, 0));       // 白色飾條
  kart.add(part(G.box, dark, 0.18, 0.22, 1.9, -1.0, 0.46, 0, true));     // 後保險桿
  kart.add(part(G.box, dark, 0.14, 0.12, 1.7, 1.33, 0.32, 0, true));     // 前保險桿
  // 座椅
  kart.add(part(G.box, dark, 0.5, 0.18, 0.8, -0.2, 0.78, 0));
  kart.add(part(G.box, dark, 0.14, 0.6, 0.8, -0.48, 1.05, 0, true));
  // 方向盤
  const sw = part(G.torus, '#222222', 0.2, 0.2, 0.2, 0.62, 1.0, 0); sw.rotation.y = Math.PI / 2; sw.rotation.x = 0; sw.rotation.z = 0.5; kart.add(sw);
  // 排氣管
  for (const s of [-1, 1]) { const e = part(G.cylLo, '#c0c4cc', 0.08, 0.35, 0.08, -1.12, 0.62, s * 0.32, true); e.rotation.z = Math.PI / 2 - 0.4; kart.add(e); }
  // 前面的貓掌貼紙
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: pawTex(), transparent: true }));
  decal.position.set(1.36, 0.58, 0); decal.rotation.y = Math.PI / 2; kart.add(decal);
  // 輪子
  const wheels = [];
  for (const [x, z, front] of [[0.82, 0.78, 1], [0.82, -0.78, 1], [-0.72, 0.8, 0], [-0.72, -0.8, 0]]) {
    const piv = new THREE.Group(); piv.position.set(x, 0.4, z); kart.add(piv);
    const w = mesh(wheelGeo, toon('#26262e'), true); piv.add(w);
    w.add(new THREE.Mesh(hubGeo, toon(col)));
    wheels.push({ piv, w, front });
  }
  const chr = buildCharacter(charId); chr.position.set(-0.22, 0.05, 0); kart.add(chr);
  // 圓形影子
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  sh.position.y = 0.04; sh.scale.set(1.3, 1, 0.85); root.add(sh);
  // 紙箱護盾
  const shield = new THREE.Group(); shield.visible = false; root.add(shield);
  const boxMat = toon('#c8955a');
  for (let i = 0; i < 3; i++) { const b = mesh(G.box, boxMat, true); b.scale.set(0.5, 0.4, 0.5); b.userData.a = i * TAU / 3; shield.add(b); const tape = part(G.box, '#e9d8a6', 0.52, 0.08, 0.52, 0, 0.02, 0); b.add(tape); tape.scale.set(1.02, 0.2, 1.02); }
  // 合併零件（每台車從幾十個網格變成十幾個，手機比較跑得動）
  const cu = chr.userData, fronts = wheels.filter(w => w.front).map(w => w.piv);
  bakeVC(cu.head); bakeVC(cu.tail); bakeVC(chr, [cu.head, cu.tail]);
  for (const f of fronts) bakeVC(f);
  bakeVC(kart, [chr, ...fronts]);
  root.userData = { kart, wheels, chr, shadow: sh, shield, spinVis: 0 };
  return root;
}
let _paw;
function pawTex() {
  if (_paw) return _paw;
  _paw = canvasTex(128, 128, (g) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(64, 80, 30, 26, 0, 0, TAU); g.fill();
    for (const [x, y] of [[30, 44], [52, 28], [76, 28], [98, 44]]) { g.beginPath(); g.ellipse(x, y, 13, 16, 0, 0, TAU); g.fill(); }
    g.fillStyle = '#ff8fb8'; g.beginPath(); g.ellipse(64, 82, 18, 15, 0, 0, TAU); g.fill();
  });
  return _paw;
}

// ───────────────────────── 賽道網格 ─────────────────────────
function stripGeo(T, fn, closed = true, step = 1) {
  // fn(i) => [[x,y,z,u,v] 左, [x,y,z,u,v] 右]
  const N = T.N, pos = [], uv = [], idx = [];
  const count = Math.ceil(N / step) + (closed ? 1 : 0);
  for (let n = 0; n < count; n++) {
    const i = (n * step) % N, [a, b] = fn(i, n * step);
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); uv.push(a[3], a[4], b[3], b[4]);
    if (n > 0) { const o = (n - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function edge(T, i, d, dy) { return [T.x[i] + T.nx[i] * d, T.y[i] + (dy || 0), T.z[i] + T.nz[i] * d]; }

function roadTex(color, lines) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const v = Math.random() * 30 - 15; g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 200})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h);
    if (lines) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(w / 2 - 3, 0, 6, h * 0.45); }
  }, true);
}
function stripeTex(c1, c2) { return canvasTex(32, 64, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h / 2); g.fillStyle = c2; g.fillRect(0, h / 2, w, h / 2); }, true); }
function noiseTex(color, amt) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { const l = Math.random() < 0.5; g.fillStyle = l ? `rgba(255,255,255,${amt * Math.random()})` : `rgba(0,0,0,${amt * Math.random()})`; const s = 2 + Math.random() * 5; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  }, true);
}

function buildTrackMesh(T, look, grp) {
  const half = T.half, wall = T.wall, sk = look.ground === null ? 4 : null;
  const plankAt = new Set();
  if (look.scene === 'rooftop') for (const J of T.jumps) for (let o = 1; o < 22; o++) plankAt.add((J.i + o) % T.N);
  // 路面
  const road = new THREE.Mesh(stripGeo(T, (i, s) => [[...edge(T, i, half, 0.03), 0, s / 10], [...edge(T, i, -half, 0.03), 1, s / 10]]),
    new THREE.MeshLambertMaterial({ map: roadTex(look.road, !look.indoor) }));
  road.material.map.repeat.set(1, 1); grp.add(road);
  // 木板橋（屋頂之間）
  if (plankAt.size) {
    const pt = canvasTex(128, 128, (g, w, h) => { for (let y = 0; y < h; y += 16) { g.fillStyle = (y / 16) % 2 ? '#b07a45' : '#c48a50'; g.fillRect(0, y, w, 15); g.fillStyle = '#5a3a1e'; g.fillRect(0, y + 15, w, 1); } }, true);
    for (const J of T.jumps) {
      const g = new THREE.BufferGeometry(), seg = [];
      for (let o = 1; o < 22; o++) seg.push((J.i + o) % T.N);
      const pos = [], uv = [], idx = [];
      seg.forEach((i, n) => { pos.push(...edge(T, i, wall, 0.05), ...edge(T, i, -wall, 0.05)); uv.push(0, n / 3, 3, n / 3); if (n) { const o = (n - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } });
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      grp.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: pt, side: THREE.DoubleSide })));
    }
  }
  // 路緣（紅白）
  const curbT = stripeTex(look.curb[0], look.curb[1]);
  for (const s of [1, -1]) {
    grp.add(new THREE.Mesh(stripGeo(T, (i, n) => s > 0 ? [[...edge(T, i, half + 1.0, 0.06), 0, n / 4], [...edge(T, i, half, 0.06), 1, n / 4]] : [[...edge(T, i, -half, 0.06), 0, n / 4], [...edge(T, i, -half - 1.0, 0.06), 1, n / 4]]),
      new THREE.MeshLambertMaterial({ map: curbT })));
  }
  // 路肩
  const shCol = look.shoulder || (look.ground || '#9a90c0');
  if (wall - half > 1.05) {
    const shT = noiseTex(shCol, 0.12);
    for (const s of [1, -1]) grp.add(new THREE.Mesh(stripGeo(T, (i, n) => s > 0 ? [[...edge(T, i, wall, 0.02), 0, n / 12], [...edge(T, i, half + 1, 0.02), (wall - half - 1) / 12, n / 12]] : [[...edge(T, i, -half - 1, 0.02), 0, n / 12], [...edge(T, i, -wall, 0.02), (wall - half - 1) / 12, n / 12]]), new THREE.MeshLambertMaterial({ map: shT })));
  }
  // 護欄
  const wallH = look.scene === 'cloudtower' ? 0.7 : 1.0;
  const wallMat = look.scene === 'cloudtower' ? new THREE.MeshBasicMaterial({ color: '#ffd6f5' })
    : new THREE.MeshLambertMaterial({ map: wallTex(look), side: THREE.DoubleSide });
  for (const s of [1, -1]) {
    const dd = s * (wall + 0.15);
    grp.add(new THREE.Mesh(stripGeo(T, (i, n) => [[...edge(T, i, dd, wallH), n / 3, 1], [...edge(T, i, dd, 0), n / 3, 0]]), wallMat));
    grp.add(new THREE.Mesh(stripGeo(T, (i, n) => [[...edge(T, i, dd + s * 0.35, wallH), 0, n], [...edge(T, i, dd, wallH), 1, n]]), toon(look.scene === 'cloudtower' ? '#ff8fd1' : '#f1f3f5')));
  }
  if (look.scene === 'cloudtower') {   // 發光扶手
    for (const s of [1, -1]) grp.add(new THREE.Mesh(stripGeo(T, (i, n) => [[...edge(T, i, s * (wall + 0.3), wallH + 0.25), 0, n], [...edge(T, i, s * (wall + 0.15), wallH + 0.25), 1, n]]), basic('#ffffff')));
  }
  // 下方側壁（路堤或浮空路段的厚度）
  const floor = look.floor == null ? -0.5 : look.floor;
  const skirtCol = look.skirt || (look.ground ? new THREE.Color(look.ground).offsetHSL(0, -0.1, -0.15).getStyle() : '#a89ad8');
  for (const s of [1, -1]) {
    const dd = s * (wall + 0.5);
    grp.add(new THREE.Mesh(stripGeo(T, (i) => [[...edge(T, i, dd, 0), 0, 0], [T.x[i] + T.nx[i] * dd, sk ? T.y[i] - sk : floor, T.z[i] + T.nz[i] * dd, 0, 1]]), toon(skirtCol, { side: THREE.DoubleSide })));
  }
  if (sk) grp.add(new THREE.Mesh(stripGeo(T, (i) => [[...edge(T, i, wall + 0.5, -sk), 0, 0], [...edge(T, i, -wall - 0.5, -sk), 1, 0]]), toon(skirtCol, { side: THREE.DoubleSide })));
  // 起跑線（黑白格）
  const chk = canvasTex(128, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
  grp.add(new THREE.Mesh(lineGeo(T, 0, 3, half), new THREE.MeshBasicMaterial({ map: chk })));
  buildGate(T, look, grp);
}
function lineGeo(T, i0, len, half) {
  const pos = [], uv = [], idx = [];
  for (let n = 0; n <= len; n++) { const i = (i0 + n) % T.N; pos.push(...edge(T, i, half, 0.05), ...edge(T, i, -half, 0.05)); uv.push(0, n / len, 1, n / len); if (n) { const o = (n - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function wallTex(look) {
  const sc = look.scene;
  return canvasTex(128, 64, (g, w, h) => {
    if (sc === 'nightmarket' || sc === 'jiufen') { g.fillStyle = '#d63031'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffeaa7'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); for (let x = 8; x < w; x += 32) { g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x + 8, h / 2, 9, 0, TAU); g.fill(); } }
    else if (sc === 'tamsui' || sc === 'fishmarket') { g.fillStyle = '#f1f3f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e6fd9'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 16, h); }
    else if (sc === 'rooftop') { g.fillStyle = '#c9ccd3'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.15)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); g.fillRect(0, h / 2, w, 2); }
    else if (sc === 'yarnfactory') { const cs = ['#ff6fa8', '#ffd166', '#6ad1ff', '#8ce99a']; for (let x = 0; x < w; x += 32) { g.fillStyle = cs[(x / 32) % 4]; g.fillRect(x, 0, 32, h); } g.fillStyle = 'rgba(255,255,255,.4)'; for (let y = 4; y < h; y += 12) g.fillRect(0, y, w, 3); }
    else { // 輪胎牆（陽明山）
      g.fillStyle = '#2f2f36'; g.fillRect(0, 0, w, h);
      for (let x = 16; x < w; x += 32) for (const y of [16, 48]) { g.fillStyle = '#1b1b20'; g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill(); g.fillStyle = (x / 32 + y / 32) % 2 < 1 ? '#ff6b6b' : '#ffffff'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); }
    }
  }, true);
}
function textTex(lines, opt) {
  opt = opt || {};
  const w = opt.w || 512, h = opt.h || 128;
  return canvasTex(w, h, (g) => {
    g.fillStyle = opt.bg || '#ff5fa2'; g.fillRect(0, 0, w, h);
    if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = opt.color || '#fff';
    g.font = `900 ${opt.size || 72}px ${FONT}`;
    if (opt.stroke) { g.strokeStyle = opt.stroke; g.lineWidth = 8; g.lineJoin = 'round'; g.strokeText(lines, w / 2, h / 2 + 4); }
    g.fillText(lines, w / 2, h / 2 + 4);
  });
}
function buildGate(T, look, grp) {
  const i = 2, span = T.wall + 1.2;
  const a = edge(T, i, span), b = edge(T, i, -span);
  const ang = Math.atan2(T.tz[i], T.tx[i]);
  const gate = new THREE.Group();
  gate.position.set(T.x[i], T.y[i], T.z[i]); gate.rotation.y = -ang + Math.PI / 2; grp.add(gate);
  for (const s of [-1, 1]) { gate.add(part(G.cyl, '#ff5fa2', 0.5, 7.5, 0.5, s * span, 3.75, 0, true)); gate.add(part(G.sphere, '#ffd166', 0.8, 0.8, 0.8, s * span, 7.6, 0, true)); }
  const ban = new THREE.Mesh(new THREE.BoxGeometry(span * 2, 1.8, 0.4), [toon('#ff5fa2'), toon('#ff5fa2'), toon('#ff5fa2'), toon('#ff5fa2'),
    new THREE.MeshBasicMaterial({ map: textTex('🐾 喵喵卡丁車 🐾', { bg: '#ff5fa2', border: '#ffd166', size: 66, stroke: '#a0285a' }) }),
    new THREE.MeshBasicMaterial({ map: textTex('加油！衝啊！', { bg: '#ff5fa2', border: '#ffd166', size: 70, stroke: '#a0285a' }) })]);
  ban.position.y = 6.6; gate.add(ban);
  // 氣球
  const cols = ['#ff6b6b', '#ffd166', '#6ad1ff', '#8ce99a', '#c9a8ff'];
  for (let k = 0; k < 10; k++) { const s = k < 5 ? -1 : 1; gate.add(part(G.sphere, cols[k % 5], 0.45, 0.55, 0.45, s * (span + 0.2) + (k % 2 - 0.5) * 0.9, 8.2 + (k % 5) * 0.5, (k % 3 - 1) * 0.6)); }
  void a; void b;
}

// ───────────────────────── 場景小工具 ─────────────────────────
function farFromTrack(T, x, z, margin) {
  const m2 = (T.wall + margin) ** 2;
  for (let i = 0; i < T.N; i += 3) { const dx = x - T.x[i], dz = z - T.z[i]; if (dx * dx + dz * dz < m2) return false; }
  return true;
}
function bounds(T) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); } return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2 }; }
// 沿著賽道兩側擺放
function along(T, every, dist, fn, sides = [1, -1], jitter = 0) {
  for (let i = 0; i < T.N; i += every) for (const s of sides) {
    const d = s * (T.wall + dist + rnd() * jitter);
    const x = T.x[i] + T.nx[i] * d, z = T.z[i] + T.nz[i] * d;
    if (!farFromTrack(T, x, z, dist * 0.8)) continue;
    fn(x, T.y[i], z, Math.atan2(T.tz[i], T.tx[i]), s, i);
  }
}
function scatter(T, n, B, margin, fn, ext = 80) {
  let tries = 0, placed = 0;
  while (placed < n && tries < n * 12) {
    tries++;
    const x = B.x0 - ext + rnd() * (B.x1 - B.x0 + ext * 2), z = B.z0 - ext + rnd() * (B.z1 - B.z0 + ext * 2);
    if (!farFromTrack(T, x, z, margin)) continue;
    fn(x, z, placed++);
  }
}
// 很多一樣的東西用 InstancedMesh（手機才跑得動）
class Inst {
  constructor(geo, mat, max) { this.m = new THREE.InstancedMesh(geo, mat, max); this.n = 0; this.o = new THREE.Object3D(); this.m.count = 0; }
  add(x, y, z, sx, sy, sz, ry, color) {
    if (this.n >= this.m.instanceMatrix.count) return;
    const o = this.o; o.position.set(x, y, z); o.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz); o.rotation.set(0, ry || 0, 0); o.updateMatrix();
    this.m.setMatrixAt(this.n, o.matrix); if (color) this.m.setColorAt(this.n, new THREE.Color(color));
    this.n++; this.m.count = this.n;
  }
  done(grp) { this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; grp.add(this.m); return this.m; }
}
function addGround(grp, B, look, y) {
  if (!look.ground) return;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: noiseTex(look.ground, 0.1) }));
  const S = B.r * 2 + 700; g.scale.set(S, 1, S); g.position.set(B.cx, y == null ? -0.5 : y, B.cz);
  g.material.map.repeat.set(S / 30, S / 30); grp.add(g);
}
function windowsTex(lit, base) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 10; y < h - 10; y += 24) for (let x = 10; x < w - 10; x += 24) { const on = Math.random() < lit; g.fillStyle = on ? (Math.random() < 0.5 ? '#ffe08a' : '#ffd0a0') : 'rgba(0,0,0,.35)'; g.fillRect(x, y, 14, 16); }
  }, true);
}
const bldMats = new Map();
function building(grp, x, y, z, w, h, d, base, lit, ry) {
  const key = base + (lit > 0.3 ? 'L' : 'D');
  if (!bldMats.has(key)) {
    const t = windowsTex(lit, base);
    bldMats.set(key, new THREE.MeshLambertMaterial({ map: t, emissive: lit > 0.3 ? '#4a3510' : '#000000', emissiveMap: lit > 0.3 ? t : null }));
  }
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {   // 窗戶大小固定：依牆面尺寸放大 UV
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    const su = ny > 0.5 ? 0 : (nx > 0.5 ? d : w) / 6, sv = ny > 0.5 ? 0 : h / 10;
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  const m = new THREE.Mesh(g, bldMats.get(key));
  m.position.set(x, y + h / 2, z); m.rotation.y = ry || 0; grp.add(m); return m;
}
function treeInst(max, trunk, leaf) { return { t: new Inst(G.cylLo, toon(trunk), max), l: new Inst(G.sphereLo, toon(leaf), max * 3) }; }
function addTree(TI, x, y, z, s, leafCol) {
  TI.t.add(x, y + 1.5 * s, z, 0.35 * s, 3 * s, 0.35 * s);
  TI.l.add(x, y + 4 * s, z, 2.2 * s, 1.9 * s, 2.2 * s, 0, leafCol);
  TI.l.add(x + 0.9 * s, y + 3.2 * s, z + 0.5 * s, 1.4 * s, 1.2 * s, 1.4 * s, 0, leafCol);
  TI.l.add(x - 0.8 * s, y + 3.4 * s, z - 0.6 * s, 1.5 * s, 1.3 * s, 1.5 * s, 0, leafCol);
}
function lanternInst(max) { return new Inst(G.sphereLo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), max); }
function stars(grp, n, r) {
  const pos = [];
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, e = 0.15 + rnd() * 1.2; pos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff8e0', size: 2.2, sizeAttenuation: false, fog: false })); grp.add(p); return p;
}
function mountains(grp, B, n, col, h, dist) {
  const I = new Inst(new THREE.ConeGeometry(1, 1, 7), toon(col), n);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rnd() * 0.3, r = B.r + dist + rnd() * 120, s = 60 + rnd() * 80; I.add(B.cx + Math.cos(a) * r, h * (0.4 + rnd() * 0.6) / 2 - 2, B.cz + Math.sin(a) * r, s, h * (0.4 + rnd() * 0.6), s, rnd() * 3, new THREE.Color(col).offsetHSL(0, 0, (rnd() - 0.5) * 0.08).getStyle()); }
  I.done(grp);
}

// ───────────────────────── 8 個主題場景 ─────────────────────────
const SCENES = {
  nightmarket(T, B, grp) {
    addGround(grp, B, { ground: '#3b3346' });
    stars(grp, 400, 900);
    const foods = ['香雞排', '珍珠奶茶', '蚵仔煎', '臭豆腐', '大腸包小腸', '烤玉米', '地瓜球', '滷味', '胡椒餅', '雞蛋糕', '魯肉飯', '豆花'];
    const roofCols = ['#ff6b6b', '#ffd166', '#4dabf7', '#ff922b', '#69db7c', '#f783ac'];
    const signTex = foods.map((f, i) => textTex(f, { bg: ['#d63031', '#e17055', '#0984e3', '#6c5ce7', '#00b894', '#fd79a8'][i % 6], border: '#ffeaa7', size: 60, w: 384, h: 112 }));
    const roofMats = roofCols.map(c => { const t = stripeTex(c, '#ffffff'); t.repeat.set(6, 1); return new THREE.MeshLambertMaterial({ map: t }); });   // 6 種顏色共用材質
    const lan = lanternInst(900);
    along(T, 16, 3.5, (x, y, z, ang, s) => {
      const st = new THREE.Group(); st.position.set(x, y, z); st.rotation.y = -ang + (s > 0 ? 0 : Math.PI); grp.add(st);
      st.add(part(G.box, '#7a5a40', 5, 1.1, 2.4, 0, 0.55, 0));
      st.add(part(G.box, '#f1f3f5', 5.2, 0.12, 2.6, 0, 1.15, 0));
      for (const px of [-2.4, 2.4]) st.add(part(G.cylLo, '#888', 0.08, 2.6, 0.08, px, 2.3, 1.1));
      const roof = new THREE.Mesh(G.box, pick(roofMats)); roof.scale.set(5.6, 0.25, 3); roof.position.set(0, 3.6, 0.3); roof.rotation.x = 0.18; st.add(roof);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.05), new THREE.MeshBasicMaterial({ map: pick(signTex) })); sign.position.set(0, 4.3, 1.6); st.add(sign);
      // 攤位上的燈泡
      for (let k = -2; k <= 2; k++) lan.add(x + Math.cos(ang) * k * 1.1 - Math.sin(ang) * s * 1.4, y + 3.25, z + Math.sin(ang) * k * 1.1 + Math.cos(ang) * s * 1.4, 0.12, 0.12, 0.12, 0, '#fff3b0');
      // 小貓客人
      if (rnd() < 0.6) { const c = part(G.sphere, pick(['#ffa94d', '#383846', '#ffffff', '#c08a5a']), 0.4, 0.5, 0.4, (rnd() - 0.5) * 3, 0.5, 1.9, true); st.add(c); st.add(part(G.sphere, c.material.color.getStyle(), 0.33, 0.3, 0.33, c.position.x, 1.15, 1.9, true)); }
    }, [1, -1]);
    // 燈籠串（橫跨賽道）
    for (let i = 8; i < T.N; i += 40) {
      const a = edge(T, i, T.wall + 2), b = edge(T, i, -T.wall - 2);
      for (const p of [a, b]) grp.add(part(G.cylLo, '#5a4a3a', 0.15, 8, 0.15, p[0], p[1] + 4, p[2]));
      for (let k = 0; k <= 10; k++) { const t = k / 10, sag = Math.sin(t * Math.PI) * 1.2; lan.add(lerp(a[0], b[0], t), lerp(a[1], b[1], t) + 7.6 - sag, lerp(a[2], b[2], t), 0.24, 0.3, 0.24, 0, k % 2 ? '#ff4d4d' : '#ffb03b'); }
    }
    lan.done(grp);
    // 後面的大樓（亮燈）
    along(T, 26, 14, (x, y, z, ang) => { building(grp, x, y - 0.5, z, 10 + rnd() * 6, 14 + rnd() * 22, 8, pick(['#4a3f6b', '#3d3a5c', '#5a4a6e']), 0.55, -ang); }, [1, -1], 8);
  },
  tamsui(T, B, grp) {
    addGround(grp, B, { ground: '#7bbf5e' });
    // 河（賽道外側一大片水）
    const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#f29e6b', emissive: '#40305a', shininess: 80, specular: '#ffd2a0' }));
    water.position.set(B.cx, -0.35, B.z0 - 470); grp.add(water);
    grp.userData.water = water;
    // 夕陽
    const sun = new THREE.Mesh(new THREE.CircleGeometry(60, 40), new THREE.MeshBasicMaterial({ color: '#ffdf80', fog: false }));
    sun.position.set(B.cx - 200, 70, B.z0 - 900); sun.lookAt(B.cx, 0, B.cz); grp.add(sun);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(110, 40), new THREE.MeshBasicMaterial({ color: '#ffb060', transparent: true, opacity: 0.35, fog: false }));
    glow.position.copy(sun.position).add(new THREE.Vector3(0, 0, 1)); glow.lookAt(B.cx, 0, B.cz); grp.add(glow);
    // 對岸的山
    const mt = new Inst(new THREE.ConeGeometry(1, 1, 6), toon('#5a4a7a'), 8);
    for (let i = 0; i < 8; i++) mt.add(B.cx - 500 + i * 140, 45, B.z0 - 760 - rnd() * 80, 120 + rnd() * 60, 90 + rnd() * 60, 90, rnd(), '#6b5a8a');
    mt.done(grp);
    // 白色拱橋
    const br = new THREE.Group(); br.position.set(B.cx + 160, 0, B.z0 - 260); grp.add(br);
    for (let k = 0; k <= 16; k++) { const t = k / 16, a = t * Math.PI; br.add(part(G.box, '#ffffff', 10, 1.2, 8, (t - 0.5) * 160, Math.sin(a) * 26 + 4, 0)); }
    br.add(part(G.box, '#f1f3f5', 170, 1.5, 9, 0, 6, 0, true));
    // 帆船
    for (let k = 0; k < 7; k++) {
      const b = new THREE.Group(); b.position.set(B.cx - 300 + k * 110 + rnd() * 40, -0.3, B.z0 - 90 - rnd() * 300); grp.add(b);
      const hull = part(G.capsule, '#ffffff', 1.4, 5, 1.4, 0, 0.6, 0, true); hull.rotation.z = Math.PI / 2; b.add(hull);
      b.add(part(G.cylLo, '#6b4a2a', 0.12, 8, 0.12, 0, 4.6, 0));
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6.5, 3, 1), toon(pick(['#ff922b', '#ffffff', '#ff6b6b']))); sail.position.set(0.9, 5, 0); sail.scale.z = 0.1; b.add(sail);
      b.userData.dyn = true; grp.userData.boats = (grp.userData.boats || []).concat(b);
    }
    // 椰子樹與路燈
    const TI = treeInst(60, '#8a5a3a', '#4c9a3c');
    along(T, 24, 4, (x, y, z) => { addTree(TI, x, y, z, 0.9 + rnd() * 0.4, rnd() < 0.5 ? '#4c9a3c' : '#5cb04a'); }, [1, -1], 6);
    TI.t.done(grp); TI.l.done(grp);
    const lamp = lanternInst(80);
    along(T, 30, 1.5, (x, y, z) => { grp.add(part(G.cylLo, '#334', 0.12, 5, 0.12, x, y + 2.5, z)); lamp.add(x, y + 5.2, z, 0.4, 0.4, 0.4, 0, '#fff1c0'); }, [-1]);
    lamp.done(grp);
    // 老街屋（紅磚）
    along(T, 34, 20, (x, y, z, ang) => { building(grp, x, y - 0.5, z, 12, 7 + rnd() * 6, 9, pick(['#b5523b', '#c46a4a', '#a8462e']), 0.25, -ang); }, [1], 10);
  },
  yangming(T, B, grp) {
    addGround(grp, B, { ground: '#69b35a' });
    mountains(grp, B, 18, '#4f8f49', 160, 140);
    const TI = treeInst(220, '#7a4a32', '#ff9fc4');
    const bush = new Inst(G.sphereLo, toon('#ffffff'), 600);
    along(T, 10, 3, (x, y, z) => {
      if (rnd() < 0.55) addTree(TI, x, y - 0.5, z, 0.8 + rnd() * 0.5, pick(['#ffb3d1', '#ff9fc4', '#ffc9de', '#ffffff']));
      else for (let k = 0; k < 3; k++) bush.add(x + (rnd() - 0.5) * 3, y - 0.2, z + (rnd() - 0.5) * 3, 0.9 + rnd() * 0.6, 0.7, 0.9 + rnd() * 0.6, 0, pick(['#ff4d8d', '#ff7aa8', '#ffffff', '#e64980', '#ffc9de']));
    }, [1, -1], 10);
    scatter(T, 90, B, 18, (x, z) => addTree(TI, x, -0.5, z, 1 + rnd() * 0.8, pick(['#3f8f3f', '#4c9a3c', '#ffb3d1', '#2f7a3a'])), 140);
    TI.t.done(grp); TI.l.done(grp); bush.done(grp);
    // 花鐘
    const fc = new THREE.Group(); fc.position.set(B.cx, -0.4, B.cz); grp.add(fc);
    if (farFromTrack(T, B.cx, B.cz, 20)) {
      const ft = canvasTex(256, 256, (g) => { const cs = ['#ff4d8d', '#ffd43b', '#ffffff', '#ff922b', '#be4bdb', '#ff6b6b']; for (let k = 0; k < 12; k++) { g.fillStyle = cs[k % 6]; g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 126, k * TAU / 12, (k + 1) * TAU / 12); g.fill(); } g.fillStyle = '#69b35a'; g.beginPath(); g.arc(128, 128, 40, 0, TAU); g.fill(); });
      const face = new THREE.Mesh(new THREE.CylinderGeometry(14, 15, 1.4, 40), [toon('#e0e0e0'), new THREE.MeshLambertMaterial({ map: ft }), toon('#e0e0e0')]); face.position.y = 0.6; face.rotation.x = 0.25; fc.add(face);
      const h1 = part(G.box, '#222', 9, 0.3, 0.5, 3.5, 1.6, 0); h1.rotation.x = 0.25; fc.add(h1);
      const h2 = part(G.box, '#222', 0.5, 0.3, 11, 0, 1.6, 4); h2.rotation.x = 0.25; fc.add(h2);
    }
    // 霧氣中的涼亭
    along(T, 120, 9, (x, y, z, ang) => {
      const p = new THREE.Group(); p.position.set(x, y - 0.5, z); p.rotation.y = -ang; grp.add(p);
      for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) p.add(part(G.cylLo, '#b03a2e', 0.2, 3.5, 0.2, a, 1.75, b));
      const r = part(new THREE.ConeGeometry(4.2, 2, 4), '#2f6b3a', 1, 1, 1, 0, 4.4, 0, true); r.rotation.y = Math.PI / 4; p.add(r);
    }, [1, -1]);
  },
  jiufen(T, B, grp) {
    addGround(grp, B, { ground: '#4a4a3f' });
    stars(grp, 250, 900);
    // 遠方的海
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1200).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#3a3f7a', emissive: '#1a1a40', shininess: 60 }));
    sea.position.set(B.cx, -14, B.z1 + 700); grp.add(sea);
    for (let k = 0; k < 14; k++) { const l = part(G.sphereLo, '#ffe08a', 0.8, 0.8, 0.8, B.cx - 500 + rnd() * 1000, -13, B.z1 + 300 + rnd() * 500, false, basic('#ffe08a')); grp.add(l); }
    // 山坡上一層一層的老屋
    const lan = lanternInst(700);
    along(T, 12, 3, (x, y, z, ang, s) => {
      const h = 3.5 + rnd() * 3.5, w = 7 + rnd() * 3;
      const hs = new THREE.Group(); hs.position.set(x, y - 0.5, z); hs.rotation.y = -ang; grp.add(hs);
      const wall = pick(['#6b4a3a', '#7a5a48', '#5a3e30', '#8a6a50']);
      hs.add(part(G.box, wall, w, h, 6, 0, h / 2, -s * 3.5, true));
      const roof = part(G.box, '#2b2b33', w + 1, 0.5, 7, 0, h + 0.25, -s * 3.5, true); hs.add(roof);
      for (const wx of [-w * 0.25, w * 0.25]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.3, h * 0.32), basic('#ffcf7a')); win.position.set(wx, h * 0.55, -s * 0.48); win.rotation.y = s > 0 ? 0 : Math.PI; hs.add(win); }
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), basic('#3a2418')); door.position.set(0, 1.2, -s * 0.47); door.rotation.y = s > 0 ? 0 : Math.PI; hs.add(door);
      // 紅燈籠
      for (let k = -1; k <= 1; k++) lan.add(x + Math.cos(ang) * k * 2.4 - Math.sin(ang) * s * 0.3, y + h - 0.9, z + Math.sin(ang) * k * 2.4 + Math.cos(ang) * s * 0.3, 0.42, 0.52, 0.42, 0, '#ff3b3b');
    }, [1, -1], 1);
    // 茶樓（多層屋簷）
    along(T, 160, 16, (x, y, z, ang) => {
      const tb = new THREE.Group(); tb.position.set(x, y - 0.5, z); tb.rotation.y = -ang; grp.add(tb);
      for (let f = 0; f < 4; f++) {
        tb.add(part(G.box, '#7a2e24', 12 - f * 1.5, 3.4, 9 - f, 0, f * 3.8 + 1.7, 0, true));
        tb.add(part(G.box, '#262630', 14 - f * 1.5, 0.5, 11 - f, 0, f * 3.8 + 3.6, 0, true));
        for (let k = -2; k <= 2; k++) lan.add(x + Math.cos(ang) * k * 2.5, y + f * 3.8 + 3.0, z + Math.sin(ang) * k * 2.5, 0.5, 0.6, 0.5, 0, '#ff2d2d');
      }
    }, [1, -1]);
    lan.done(grp);
    mountains(grp, B, 12, '#2d2a40', 140, 160);
  },
  rooftop(T, B, grp) {
    addGround(grp, B, { ground: '#8a8f9c' }, -0.2);
    // 賽道下面的大樓：每段一棟，跳台後面是木板橋（下面是空的）
    const gap = new Set(); for (const J of T.jumps) for (let o = 0; o < 23; o++) gap.add((J.i + o) % T.N);
    const cols = ['#f1c27d', '#e0a96d', '#c9d6df', '#f6d6ad', '#d4a5a5', '#a5c4d4'];
    for (let i = 0; i < T.N; i += 18) {
      if (gap.has(i) || gap.has((i + 9) % T.N)) continue;
      const w = 22, h = T.y[i] - 0.05;
      building(grp, T.x[i], -0.2, T.z[i], w, h + 0.1, T.wall * 2 + 16, pick(cols), 0.15, -Math.atan2(T.tz[i], T.tx[i]));
      const rf = part(G.box, '#b8b2a8', w + 0.4, 0.3, T.wall * 2 + 16.4, T.x[i], h - 0.05, T.z[i]); rf.rotation.y = -Math.atan2(T.tz[i], T.tx[i]); grp.add(rf);
    }
    // 屋頂上的水塔、晾衣繩、天線（護欄外面）
    along(T, 20, 3.5, (x, y, z, ang, s, i) => {
      if (gap.has(i)) return;
      const r = rnd();
      if (r < 0.35) { grp.add(part(G.cyl, '#d0d4dc', 1.4, 2.4, 1.4, x, y + 1.6, z, true)); for (const [a, b] of [[-1, -1], [1, 1]]) grp.add(part(G.cylLo, '#666', 0.1, 1.2, 0.1, x + a, y + 0.3, z + b)); }
      else if (r < 0.6) { const cl = ['#ff6b6b', '#4dabf7', '#ffd43b', '#ffffff', '#69db7c']; for (let k = 0; k < 4; k++) { const c = part(G.box, pick(cl), 0.8, 1.0, 0.05, x + Math.cos(ang) * (k - 1.5) * 1.1, y + 1.8, z + Math.sin(ang) * (k - 1.5) * 1.1); c.rotation.y = -ang; grp.add(c); } }
      else if (r < 0.8) grp.add(part(G.box, '#b5b9c2', 1.6, 1.2, 1.2, x, y + 0.6, z, true));
      else { const c = part(G.sphere, pick(['#ffa94d', '#383846', '#ffffff']), 0.45, 0.4, 0.45, x, y + 0.4, z, true); grp.add(c); }
    }, [1, -1]);
    // 周圍的城市
    scatter(T, 70, B, 16, (x, z) => building(grp, x, -0.2, z, 14 + rnd() * 14, 8 + rnd() * 34, 14 + rnd() * 10, pick(cols), 0.2, rnd() * 3), 160);
    // 街上的車道線
    const st = new THREE.Mesh(new THREE.PlaneGeometry(2000, 12).rotateX(-Math.PI / 2), toon('#555a66')); st.position.set(B.cx, -0.15, B.cz); grp.add(st);
  },
  fishmarket(T, B, grp) {
    addGround(grp, B, { ground: '#b9c3c9' });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1200).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#3a9ad9', emissive: '#0a2a50', shininess: 90 }));
    sea.position.set(B.x1 + 640, -0.6, B.cz); grp.add(sea); grp.userData.water = sea;
    // 碼頭邊的船
    for (let k = 0; k < 6; k++) {
      const b = new THREE.Group(); b.position.set(B.x1 + 60 + rnd() * 160, -0.4, B.z0 + k * 60 + rnd() * 20); grp.add(b);
      const hull = part(G.capsule, pick(['#ff6b6b', '#4dabf7', '#ffffff']), 2.5, 9, 2.5, 0, 0.8, 0, true); hull.rotation.z = Math.PI / 2; b.add(hull);
      b.add(part(G.box, '#ffffff', 3, 2.4, 3, -1, 3, 0, true));
      b.userData.dyn = true; grp.userData.boats = (grp.userData.boats || []).concat(b);
    }
    // 魚箱、冰塊箱、木桶
    const crate = new Inst(G.box, toon('#c08a5a'), 400), ice = new Inst(G.box, new THREE.MeshLambertMaterial({ color: '#d0f4ff', transparent: true, opacity: 0.8 }), 200), fish = new Inst(G.sphereLo, toon('#ffffff'), 600);
    along(T, 7, 2, (x, y, z, ang) => {
      const r = rnd();
      if (r < 0.55) for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) { crate.add(x, y + 0.4 + k * 0.8, z, 1.4, 0.8, 1.0, ang); for (let f = 0; f < 3; f++) fish.add(x + (f - 1) * 0.4 * Math.cos(ang), y + 0.85 + k * 0.8, z + (f - 1) * 0.4 * Math.sin(ang), 0.45, 0.12, 0.18, -ang + 1.2, pick(['#9fb4c7', '#ff8a5c', '#c0c9d4'])); }
      else if (r < 0.8) ice.add(x, y + 0.5, z, 1.6, 1.0, 1.2, ang);
      else grp.add(part(G.cyl, '#8a5a3a', 0.6, 1.2, 0.6, x, y + 0.6, z, true));
    }, [1, -1], 1.5);
    crate.done(grp); ice.done(grp); fish.done(grp);
    // 市場長棚
    along(T, 60, 9, (x, y, z, ang) => {
      const sh = new THREE.Group(); sh.position.set(x, y, z); sh.rotation.y = -ang; grp.add(sh);
      for (const a of [-9, 9]) for (const b of [-3, 3]) sh.add(part(G.cylLo, '#4a5560', 0.15, 5, 0.15, a, 2.5, b));
      const roof = new THREE.Mesh(G.box, new THREE.MeshLambertMaterial({ map: stripeTex('#1e90ff', '#ffffff') })); roof.material.map.repeat.set(1, 10); roof.scale.set(20, 0.3, 8); roof.position.y = 5.2; sh.add(roof);
    }, [1, -1]);
    // 大魚招牌
    along(T, 240, 12, (x, y, z, ang) => {
      const fg = new THREE.Group(); fg.position.set(x, y + 9, z); fg.rotation.y = -ang; grp.add(fg);
      fg.add(part(G.sphere, '#4dabf7', 5, 2.2, 0.8, 0, 0, 0, true));
      const tl = part(G.cone3, '#4dabf7', 2.4, 3, 0.6, -5.5, 0, 0, true); tl.rotation.z = Math.PI / 2; fg.add(tl);
      fg.add(part(G.sphere, '#ffffff', 0.6, 0.6, 0.9, 3.2, 0.6, 0));
      fg.add(part(G.cylLo, '#666', 0.2, 9, 0.2, 0, -4.5, 0));
    }, [1, -1]);
    // 海鷗
    grp.userData.gulls = [];
    for (let k = 0; k < 10; k++) { const gl = new THREE.Group(); gl.add(part(G.sphere, '#ffffff', 0.5, 0.35, 0.35, 0, 0, 0)); for (const s of [-1, 1]) { const w = part(G.box, '#dfe6ee', 0.5, 0.05, 1.4, 0, 0, s * 0.8); gl.add(w); } gl.userData = { dyn: true, a: rnd() * TAU, r: 40 + rnd() * 120, h: 14 + rnd() * 12, sp: 0.2 + rnd() * 0.2 }; grp.add(gl); grp.userData.gulls.push(gl); }
    // 倉庫
    scatter(T, 30, B, 20, (x, z) => building(grp, x, -0.5, z, 20 + rnd() * 10, 8 + rnd() * 6, 14, pick(['#d9e2ec', '#a5c4d4', '#e8d5b7']), 0.1, rnd() * 3), 90);
  },
  yarnfactory(T, B, grp) {
    addGround(grp, B, { ground: '#e8c9a8' });
    // 室內：大廠房的牆和天花板
    const S = B.r * 2 + 120, H = 45;
    const wt = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#ffe3ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd0df'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 14); }, true); wt.repeat.set(20, 3);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(S, H, S), new THREE.MeshLambertMaterial({ map: wt, side: THREE.BackSide }));
    hall.position.set(B.cx, H / 2 - 0.5, B.cz); grp.add(hall);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) grp.add(part(G.box, '#fffbe6', 12, 0.4, 4, B.cx - S / 2 + (i + 0.5) * S / 6, H - 1, B.cz - S / 2 + (j + 0.5) * S / 6, false, basic('#fffbe6')));
    // 巨大毛線球
    const yarnTex = (c) => canvasTex(128, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; for (let k = -8; k < 16; k++) { g.beginPath(); g.moveTo(k * 12, 0); g.lineTo(k * 12 + 60, h); g.stroke(); } g.strokeStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < 16; k++) { g.beginPath(); g.moveTo(0, k * 10); g.lineTo(w, k * 10 + 30); g.stroke(); } }, true);
    const yCols = ['#ff6fa8', '#ffd166', '#6ad1ff', '#8ce99a', '#c9a8ff', '#ff8a5c'];
    const ym = yCols.map(c => new THREE.MeshToonMaterial({ map: yarnTex(c), gradientMap: toonGrad }));
    grp.userData.yarns = [];
    scatter(T, 26, B, 14, (x, z, n) => { const r = 4 + rnd() * 7, m = mesh(G.sphere, ym[n % ym.length], true); m.scale.setScalar(r); m.position.set(x, r - 0.5, z); m.userData.dyn = true; grp.add(m); grp.userData.yarns.push(m); }, 30);
    // 線軸與棒針
    along(T, 40, 4, (x, y, z, ang) => {
      if (rnd() < 0.5) { const sp = new THREE.Group(); sp.position.set(x, y, z); grp.add(sp); sp.add(part(G.cyl, '#c08a5a', 1.6, 0.4, 1.6, 0, 0.2, 0, true)); sp.add(part(G.cyl, pick(yCols), 1.2, 2.6, 1.2, 0, 1.7, 0, true)); sp.add(part(G.cyl, '#c08a5a', 1.6, 0.4, 1.6, 0, 3.2, 0, true)); }
      else { const ng = new THREE.Group(); ng.position.set(x, y, z); ng.rotation.set(0, rnd() * 3, 0.55); grp.add(ng); ng.add(part(G.cylLo, '#dee2e6', 0.25, 12, 0.25, 0, 6, 0, true)); ng.add(part(G.sphere, pick(yCols), 0.6, 0.6, 0.6, 0, 12.2, 0, true)); }
    }, [1, -1], 4);
    // 機器
    scatter(T, 16, B, 16, (x, z) => { const m = new THREE.Group(); m.position.set(x, -0.5, z); grp.add(m); m.add(part(G.box, '#8ecae6', 8, 6, 6, 0, 3, 0, true)); const gear = part(G.cyl, '#ffd166', 2.2, 0.6, 2.2, 0, 4, 3.3, true); gear.rotation.x = Math.PI / 2; gear.userData.dyn = true; m.add(gear); (grp.userData.gears = grp.userData.gears || []).push(gear); }, 30);
  },
  cloudtower(T, B, grp) {
    // 沒有地面：下面是雲海
    const puff = new Inst(G.sphereLo, toon('#ffffff'), 900);
    for (let k = 0; k < 260; k++) {
      const a = rnd() * TAU, r = rnd() * (B.r + 420), x = B.cx + Math.cos(a) * r, z = B.cz + Math.sin(a) * r;
      for (let j = 0; j < 3; j++) puff.add(x + (rnd() - 0.5) * 20, -10 + rnd() * 6, z + (rnd() - 0.5) * 20, 10 + rnd() * 12, 5 + rnd() * 5, 10 + rnd() * 12, 0, pick(['#ffffff', '#fff0fb', '#f3e8ff']));
    }
    // 空中的雲朵
    for (let k = 0; k < 40; k++) { const x = B.cx + (rnd() - 0.5) * (B.r * 2 + 300), z = B.cz + (rnd() - 0.5) * (B.r * 2 + 300); if (!farFromTrack(T, x, z, 14)) continue; for (let j = 0; j < 4; j++) puff.add(x + (rnd() - 0.5) * 12, 20 + rnd() * 40, z + (rnd() - 0.5) * 12, 4 + rnd() * 5, 3 + rnd() * 2, 4 + rnd() * 5, 0, '#ffffff'); }
    puff.done(grp);
    // 支柱
    for (let i = 0; i < T.N; i += 45) {
      let under = false;   // 正下方有別段賽道（8 字交叉處）就不放
      for (let j = 0; j < T.N; j += 2) if (T.y[j] < T.y[i] - 3 && Math.hypot(T.x[j] - T.x[i], T.z[j] - T.z[i]) < T.wall + 4) { under = true; break; }
      if (!under) grp.add(part(G.cyl, '#d6c8ff', 1.4, T.y[i] + 8, 1.4, T.x[i], (T.y[i] - 4) / 2 - 2, T.z[i], true));
    }
    // 巨大貓跳台
    const sisal = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#e2c290'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b8935a'; g.lineWidth = 3; for (let y = 2; y < h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 2); g.stroke(); } }, true);
    sisal.repeat.set(2, 8);
    scatter(T, 12, B, 26, (x, z) => {
      const tw = new THREE.Group(); tw.position.set(x, -6, z); grp.add(tw);
      const h = 40 + rnd() * 30;
      const pole = mesh(new THREE.CylinderGeometry(2.2, 2.2, h, 16), new THREE.MeshToonMaterial({ map: sisal, gradientMap: toonGrad }), true); pole.position.y = h / 2; tw.add(pole);
      for (let f = 1; f <= 3; f++) { const pl = part(G.cyl, pick(['#ff8fd1', '#c9a8ff', '#8fd3ff', '#ffd166']), 7, 1.2, 7, (f % 2 ? 2 : -2), h * f / 3.2, 0, true); tw.add(pl); }
      tw.add(part(G.sphere, '#ffa94d', 1.8, 1.6, 1.8, 2, h * 3 / 3.2 + 1.8, 0, true));
    }, 80);
    // 彩虹
    for (let k = 0; k < 6; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(160 - k * 5, 2.6, 6, 48, Math.PI), basic(['#ff6b6b', '#ff922b', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa'][k], { transparent: true, opacity: 0.55, fog: false })); r.position.set(B.cx, -10, B.z0 - 320); grp.add(r); }
  },
};
function lerp(a, b, t) { return a + (b - a) * t; }


// ───────────────────────── 靜態場景合併（減少 draw call，手機才跑得順） ─────────────────────────
const outlineBake = outlineMat.clone(); outlineBake.uniforms = { thick: { value: 0.07 }, color: { value: new THREE.Color('#2a1a12') } };
function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const isDyn = o => { for (let p = o; p && p !== root; p = p.parent) if (p.userData && p.userData.dyn) return true; return false; };
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || isDyn(o)) return;
    const g = o.geometry; if (!g.attributes.position || !g.attributes.normal) return;
    const m = o.material; if (!groups.has(m)) groups.set(m, []); groups.get(m).push(o);
  });
  let before = 0, after = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [mat, list] of groups) {
    before += list.length;
    if (list.length < 2) { after += list.length; continue; }
    let nv = 0, ni = 0;
    for (const o of list) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const o of list) {
      const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
      nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
        if (ua) { U[(vo + i) * 2] = ua.getX(i); U[(vo + i) * 2 + 1] = ua.getY(i); }
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) I[io++] = g.index.getX(i) + vo;
      else for (let i = 0; i < pa.count; i++) I[io++] = i + vo;
      vo += pa.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(new THREE.BufferAttribute(I, 1));
    geo.computeBoundingSphere();
    for (const o of list) if (o.parent) o.parent.remove(o);
    const merged = new THREE.Mesh(geo, mat === outlineMat ? outlineBake : mat);
    root.add(merged); after++;
  }
  // 清掉變空的群組
  const empty = []; root.traverse(o => { if (o !== root && !o.isMesh && !o.isPoints && o.children.length === 0 && !(o.userData && o.userData.dyn)) empty.push(o); });
  for (const o of empty) if (o.parent) o.parent.remove(o);
  return { before, after };
}

// ───────────────────────── 道具箱、加速帶、跳台、小魚乾 ─────────────────────────
let _boxTex;
function itemBoxTex() {
  if (_boxTex) return _boxTex;
  _boxTex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff8fd1'); gr.addColorStop(0.5, '#ffd166'); gr.addColorStop(1, '#6ad1ff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(56, 0, 16, h); g.fillRect(0, 56, w, 16);
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64, 72, 20, 17, 0, 0, TAU); g.fill();
    for (const [x, y] of [[40, 46], [56, 36], [72, 36], [88, 46]]) { g.beginPath(); g.ellipse(x, y, 8, 10, 0, 0, TAU); g.fill(); }
    g.fillStyle = '#ff5fa2'; g.beginPath(); g.ellipse(64, 74, 12, 10, 0, 0, TAU); g.fill();
  });
  return _boxTex;
}
function buildPads(T, grp) {
  const tex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#ff3d8b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff36b'; g.lineWidth = 10; g.lineJoin = 'round'; for (const y of [24, 80]) { g.beginPath(); g.moveTo(8, y + 26); g.lineTo(32, y); g.lineTo(56, y + 26); g.stroke(); } }, true);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92 });
  const pads = [];
  for (const P of T.pads) {
    const pos = [], uv = [], idx = [];
    for (let n = 0; n <= P.len; n++) { const i = (P.i + n) % T.N; pos.push(...edge(T, i, P.d + 2.2, 0.08), ...edge(T, i, P.d - 2.2, 0.08)); uv.push(0, n / 4, 1, n / 4); if (n) { const o = (n - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, mat));
  }
  pads.tex = tex; return pads;
}
function buildJumps(T, grp) {
  const tex = canvasTex(128, 32, (g, w, h) => { for (let x = -h; x < w + h; x += 24) { g.fillStyle = (x / 24) % 2 ? '#222' : '#ffd43b'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, 0); g.lineTo(x + 12 - h, h); g.lineTo(x - h, h); g.fill(); } g.fillStyle = '#ffd43b'; g.fillRect(0, 0, w, 2); }, true);
  for (const J of T.jumps) {
    const pos = [], uv = [], idx = [];
    for (let n = 0; n <= 6; n++) { const i = (J.i - 6 + n + T.N) % T.N, hgt = 0.9 * n / 6; pos.push(...edge(T, i, T.half, 0.05 + hgt), ...edge(T, i, -T.half, 0.05 + hgt)); uv.push(0, n / 6, 4, n / 6); if (n) { const o = (n - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })));
    // 前緣的立面
    const a = edge(T, J.i, T.half, 0.05), b = edge(T, J.i, -T.half, 0.05);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, a[0], a[1] + 0.9, a[2], b[0], b[1] + 0.9, b[2]], 3)); fg.setIndex([0, 1, 2, 1, 3, 2]); fg.computeVertexNormals();
    grp.add(new THREE.Mesh(fg, toon('#222', { side: THREE.DoubleSide })));
  }
}
const fishGeo = (() => {   // 小魚乾：身體 + 尾巴
  const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.quadraticCurveTo(0, 0.32, 0.5, 0.05); s.lineTo(0.5, -0.05); s.quadraticCurveTo(0, -0.32, -0.5, 0);
  s.moveTo(-0.45, 0); s.lineTo(-0.8, 0.25); s.lineTo(-0.72, 0); s.lineTo(-0.8, -0.25); s.lineTo(-0.45, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }).center();
})();

// ───────────────────────── 粒子 ─────────────────────────
let _dot;
function dotTex() {
  if (_dot) return _dot;
  _dot = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  return _dot;
}
class Particles {
  constructor(max, size, additive) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3); this.c0 = new Float32Array(max * 3); this.life = new Float32Array(max); this.l0 = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size, map: dotTex(), vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: additive ? 1 : 0.75 }));
    this.pts.frustumCulled = false; this.additive = additive;
  }
  emit(x, y, z, vx, vy, vz, col, life, grav) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    col = col.isColor ? col : new THREE.Color(col);
    this.c0[i * 3] = col.r; this.c0[i * 3 + 1] = col.g; this.c0[i * 3 + 2] = col.b; this.life[i] = this.l0[i] = life; this.grav[i] = grav || 0;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.l0[i]);
      for (let a = 0; a < 3; a++) this.p[i * 3 + a] += this.v[i * 3 + a] * dt;
      this.v[i * 3 + 1] -= this.grav[i] * dt;
      const f = this.additive ? k : 1;
      this.c[i * 3] = this.c0[i * 3] * f; this.c[i * 3 + 1] = this.c0[i * 3 + 1] * f; this.c[i * 3 + 2] = this.c0[i * 3 + 2] * f;
      if (this.life[i] <= 0) this.p[i * 3 + 1] = -9999;
    }
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true;
    this.pts.geometry.setDrawRange(0, this.n);
  }
}

// ───────────────────────── 主要的 Renderer ─────────────────────────
export class KartRenderer {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: !isMobile || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 2));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 1600);
    this.clock = 0; this.shake = 0;
    this.resize();
  }
  resize() {
    const c = this.r.domElement, w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  clear() {
    this.scene.traverse(o => { if (o.geometry && !Object.values(G).includes(o.geometry) && o.geometry !== wheelGeo && o.geometry !== hubGeo && o.geometry !== fishGeo) o.geometry.dispose(); });
    this.scene = new THREE.Scene(); this.karts = []; this.R = null;
  }
  // 比賽場景
  setTrack(def, T) {
    this.clear();
    const look = def.look, S = this.scene, B = bounds(T);
    this.look = look; this.T = T; this.B = B;
    // 天空（漸層球）
    const skyTex = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, look.sky[0]); gr.addColorStop(0.62, look.sky[1]); gr.addColorStop(1, look.sky[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.position.set(B.cx, 0, B.cz); S.add(sky); this.sky = sky;
    S.fog = new THREE.Fog(look.fog[0], look.fog[1], look.fog[2]);
    S.background = new THREE.Color(look.sky[1]);
    const hemi = new THREE.HemisphereLight(look.hemi[0], look.hemi[1], look.hemi[2] * 2.2); S.add(hemi);
    const sun = new THREE.DirectionalLight(look.sun[0], look.sun[1] * 2.2);
    const sd = look.sunDir || [0.5, 1, 0.3]; sun.position.set(sd[0] * 100, sd[1] * 100, sd[2] * 100); S.add(sun);
    S.add(new THREE.AmbientLight('#ffffff', look.night ? 0.25 : 0.35));
    const grp = new THREE.Group(); S.add(grp); this.world = grp;
    buildTrackMesh(T, look, grp);
    this.padTex = buildPads(T, grp).tex;
    buildJumps(T, grp);
    (SCENES[look.scene] || (() => {}))(T, B, grp);
    this.bake = bakeStatic(grp);
    // 道具箱 / 小魚乾（數量跟 race 一致，update 時對應）
    this.boxGroup = new THREE.Group(); S.add(this.boxGroup);
    this.coinGroup = new THREE.Group(); S.add(this.coinGroup);
    this.fx = new THREE.Group(); S.add(this.fx);
    this.sparks = new Particles(isMobile ? 500 : 900, 0.45, true); S.add(this.sparks.pts);
    this.dust = new Particles(isMobile ? 300 : 600, 1.4, false); S.add(this.dust.pts);
    this.projMeshes = []; this.cloudMeshes = []; this.bolts = [];
  }
  attachRace(R) {
    this.R = R; this.karts = [];
    for (const k of R.karts) { const m = buildKart(k.ch); this.scene.add(m); this.karts.push(m); }
    this.boxGroup.clear(); this.coinGroup.clear();
    // 道具箱、小魚乾：同一種東西用 InstancedMesh 一次畫完
    const bm = new THREE.MeshToonMaterial({ map: itemBoxTex(), gradientMap: toonGrad, emissive: '#553355' });
    const boxGeo = new THREE.BoxGeometry(1.3, 1.3, 1.3), nb = Math.max(1, R.boxes.length), nc = Math.max(1, R.coins.length);
    this.boxInst = [new THREE.InstancedMesh(boxGeo, bm, nb), new THREE.InstancedMesh(boxGeo, outlineMat, nb)];
    const fm = toon('#ffb84d', { emissive: '#5a3000' });
    this.coinInst = [new THREE.InstancedMesh(fishGeo, fm, nc), new THREE.InstancedMesh(fishGeo, outlineMat, nc)];
    for (const m of [...this.boxInst, ...this.coinInst]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.boxInst.forEach(m => this.boxGroup.add(m)); this.coinInst.forEach(m => this.coinGroup.add(m));
    this.boxScale = R.boxes.map(() => 1);
    this.camInit = false;
    this.ghost = null;
  }
  setGhost(charId) { if (this.ghost) this.scene.remove(this.ghost); this.ghost = buildKart(charId); this.ghost.traverse(o => { if (o.material && o.material !== outlineMat) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.38; o.material.depthWrite = false; } if (o.material === outlineMat) o.visible = false; }); this.scene.add(this.ghost); }
  moveGhost(g) { if (!this.ghost) return; if (!g) { this.ghost.visible = false; return; } this.ghost.visible = true; this.ghost.position.set(g[0], g[1], g[2]); this.ghost.rotation.y = -g[3]; }

  // 每一格：同步位置、特效、鏡頭
  update(dt, focusId) {
    const R = this.R, T = this.T; if (!R) return;
    this.clock += dt;
    for (const e of R.events) this.onEvent(e);
    // 卡丁車
    R.karts.forEach((k, i) => {
      const m = this.karts[i], u = m.userData;
      let y = k.y;
      for (const J of T.jumps) { const o = (J.i - k.si + T.N) % T.N; if (o <= 6 && k.air <= 0) y += 0.9 * (6 - o) / 6; }
      m.position.set(k.x, y, k.z);
      m.rotation.order = 'YZX';
      const vis = k.spin > 0 ? k.hd : k.hd + (k.drift ? -k.drift * 0.32 : 0);
      u.spinVis = vis;
      m.rotation.y = -vis;
      m.rotation.z = Math.atan(T.g[k.si]) + (k.air > 0 ? -k.vy * 0.015 : 0);
      u.kart.rotation.x = -(k.input.steer || 0) * 0.07 * (k.drift ? 2 : 1);
      u.kart.position.y = k.hop > 0 ? Math.sin((0.18 - k.hop) / 0.18 * Math.PI) * 0.35 : 0;
      const sc = k.shrink > 0 ? 0.55 : 1; m.scale.lerp(new THREE.Vector3(sc, sc, sc), Math.min(1, dt * 8));
      for (const w of u.wheels) if (w.front) w.piv.rotation.y = (k.input.steer || 0) * 0.4;
      u.shadow.position.y = 0.04 - k.air; u.shadow.material.opacity = 0.32 / (1 + k.air * 0.4);
      const cd = u.chr.userData;
      cd.head.rotation.x = -(k.input.steer || 0) * 0.18 + (k.dizzy > 0 ? Math.sin(this.clock * 12) * 0.3 : 0);
      cd.head.position.y = 1.42 + Math.sin(this.clock * 8 + i) * 0.02 * Math.min(1, k.sp / 10);
      cd.tail.rotation.x = Math.sin(this.clock * 6 + i) * 0.4; cd.tail.rotation.z = -0.3 - Math.min(0.6, k.sp / 50);
      u.shield.visible = k.shield > 0;
      if (k.shield > 0) u.shield.children.forEach((b, n) => { const a = this.clock * 3 + b.userData.a; b.position.set(Math.cos(a) * 1.9, 1.1 + Math.sin(this.clock * 4 + n) * 0.2, Math.sin(a) * 1.9); b.rotation.y = -a; });
      // 甩尾火花
      if (k.drift && k.air <= 0) {
        const col = ['#ffffff', '#4dc3ff', '#ff9a2e', '#d36bff'][k.tier];
        for (const s of [1, -1]) {
          const wx = k.x - Math.cos(k.hd) * 0.9 + Math.sin(k.hd) * 0.8 * s, wz = k.z - Math.sin(k.hd) * 0.9 - Math.cos(k.hd) * 0.8 * s;
          if (k.tier > 0 || Math.random() < 0.4) for (let n = 0; n < (k.tier ? 2 : 1); n++) this.sparks.emit(wx, y + 0.15, wz, (Math.random() - 0.5) * 4 - Math.cos(k.hd) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 4 - Math.sin(k.hd) * 3, col, 0.25 + Math.random() * 0.2, 12);
          if (Math.random() < 0.35) this.dust.emit(wx, y + 0.3, wz, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), this.look.night ? '#8a80a0' : '#e8e0d8', 0.6, -0.5);
        }
      }
      // 加速火焰
      if (k.boost > 0) for (const s of [1, -1]) {
        const ex = k.x - Math.cos(k.hd) * 1.25 + Math.sin(k.hd) * 0.32 * s, ez = k.z - Math.sin(k.hd) * 1.25 - Math.cos(k.hd) * 0.32 * s;
        for (let n = 0; n < 2; n++) this.sparks.emit(ex, y + 0.7, ez, -Math.cos(k.hd) * 8 + (Math.random() - 0.5) * 2, Math.random() * 1.5, -Math.sin(k.hd) * 8 + (Math.random() - 0.5) * 2, Math.random() < 0.5 ? '#ffb02e' : '#ff5a3c', 0.18 + Math.random() * 0.12, 0);
      }
      if (k.offroad && k.sp > 8 && Math.random() < 0.5) this.dust.emit(k.x - Math.cos(k.hd) * 1.2, y + 0.3, k.z - Math.sin(k.hd) * 1.2, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, this.look.ground || '#ffffff', 0.7, -0.5);
      if (k.dizzy > 0 && Math.random() < 0.4) this.sparks.emit(k.x, y + 2.6, k.z, Math.cos(this.clock * 8) * 1.5, 0.3, Math.sin(this.clock * 8) * 1.5, '#7dff8a', 0.5, 0);
    });
    // 道具箱
    const o = this._tmp || (this._tmp = new THREE.Object3D());
    R.boxes.forEach((b, i) => {
      const s = b.respawn > 0 ? 0.001 : (this.boxScale[i] = Math.min(1, (this.boxScale[i] < 0.01 ? 0.01 : this.boxScale[i]) + dt * 3));
      if (b.respawn > 0) this.boxScale[i] = 0;
      o.position.set(b.x, b.y + 1.3 + Math.sin(this.clock * 2 + i) * 0.15, b.z); o.rotation.set(Math.sin(this.clock + i) * 0.3, this.clock * 1.6 + i, 0); o.scale.setScalar(Math.max(0.001, s)); o.updateMatrix();
      for (const m of this.boxInst) m.setMatrixAt(i, o.matrix);
    });
    R.coins.forEach((c, i) => {
      o.position.set(c.x, c.y + 1 + Math.sin(this.clock * 3 + i) * 0.12, c.z); o.rotation.set(0, this.clock * 3 + i, 0); o.scale.setScalar(c.respawn > 0 ? 0.001 : 0.9); o.updateMatrix();
      for (const m of this.coinInst) m.setMatrixAt(i, o.matrix);
    });
    for (const m of [...this.boxInst, ...this.coinInst]) m.instanceMatrix.needsUpdate = true;
    // 毛線球
    while (this.projMeshes.length < R.proj.length) { const m = mesh(G.sphere, new THREE.MeshToonMaterial({ map: yarnBallTex(), gradientMap: toonGrad }), true); m.scale.setScalar(0.7); this.fx.add(m); this.projMeshes.push(m); }
    this.projMeshes.forEach((m, i) => { const P = R.proj[i]; m.visible = !!P; if (P) { m.position.set(P.x, P.y + 0.7, P.z); m.rotation.z = -P.roll / 0.7; m.rotation.y = -Math.atan2(T.tz[Math.floor(P.s / T.step) % T.N], T.tx[Math.floor(P.s / T.step) % T.N] || 1); } });
    // 貓薄荷煙霧
    while (this.cloudMeshes.length < R.clouds.length) {
      const g = new THREE.Group();
      for (let n = 0; n < 6; n++) g.add(part(G.sphereLo, '#7be38a', 0.9 + Math.random() * 0.5, 0.8, 0.9 + Math.random() * 0.5, Math.cos(n) * 1.1, 0.6 + (n % 2) * 0.6, Math.sin(n) * 1.1, false, new THREE.MeshToonMaterial({ color: '#8cf09a', gradientMap: toonGrad, transparent: true, opacity: 0.72 })));
      for (let n = 0; n < 3; n++) { const lf = part(G.sphereLo, '#2f9e44', 0.35, 0.08, 0.18, Math.cos(n * 2) * 0.8, 1.7, Math.sin(n * 2) * 0.8); g.add(lf); }
      this.fx.add(g); this.cloudMeshes.push(g);
    }
    this.cloudMeshes.forEach((g, i) => { const Cc = R.clouds[i]; g.visible = !!Cc; if (Cc) { g.position.set(Cc.x, Cc.y, Cc.z); g.rotation.y += dt; const s = 1 + Math.sin(this.clock * 3 + i) * 0.06; g.scale.setScalar(s); } });
    // 閃電
    for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.t -= dt; b.m.material.opacity = Math.max(0, b.t / 0.5); if (b.t <= 0) { this.fx.remove(b.m); this.bolts.splice(i, 1); } }
    this.sparks.update(dt); this.dust.update(dt);
    if (this.padTex) this.padTex.offset.y -= dt * 1.5;
    // 場景動畫
    const W = this.world.userData;
    if (W.boats) W.boats.forEach((b, n) => { b.position.y = -0.3 + Math.sin(this.clock * 1.2 + n) * 0.15; b.rotation.x = Math.sin(this.clock + n) * 0.04; });
    if (W.gulls) W.gulls.forEach(g => { const d = g.userData; d.a += dt * d.sp; g.position.set(this.B.cx + Math.cos(d.a) * d.r, d.h + Math.sin(d.a * 3) * 2, this.B.cz + Math.sin(d.a) * d.r); g.rotation.y = -d.a; g.children[1].rotation.x = Math.sin(this.clock * 8) * 0.5; g.children[2].rotation.x = -Math.sin(this.clock * 8) * 0.5; });
    if (W.gears) W.gears.forEach(g => { g.rotation.y += dt * 2; });
    if (W.yarns) W.yarns.forEach((y, n) => { y.rotation.y += dt * 0.1 * (n % 2 ? 1 : -1); });
    this.updateCamera(dt, focusId);
    this.r.render(this.scene, this.cam);
  }
  onEvent(e) {
    const R = this.R, k = e.k != null ? R.karts[e.k] : null;
    if (e.type === 'wall' && k && k.human) this.shake = Math.max(this.shake, 0.25 * e.power + 0.1);
    if (e.type === 'hit' && k) { for (let n = 0; n < 24; n++) this.sparks.emit(k.x, k.y + 1, k.z, (Math.random() - 0.5) * 10, Math.random() * 7, (Math.random() - 0.5) * 10, e.kind === 'cloud' ? '#7dff8a' : '#ffe066', 0.6, 14); if (k.human) this.shake = 0.4; }
    if (e.type === 'box') for (let n = 0; n < 18; n++) this.sparks.emit(e.x, e.y + 1.3, e.z, (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, ['#ff8fd1', '#ffd166', '#6ad1ff'][n % 3], 0.5, 10);
    if (e.type === 'coin' && k) for (let n = 0; n < 8; n++) this.sparks.emit(k.x, k.y + 1.2, k.z, (Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4, '#ffd166', 0.4, 10);
    if (e.type === 'pop') for (let n = 0; n < 20; n++) this.dust.emit(e.x, e.y + 1, e.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, e.item === 'catnip' ? '#8cf09a' : '#ff8fd1', 0.7, 3);
    if (e.type === 'mt' && k) for (let n = 0; n < 14; n++) this.sparks.emit(k.x, k.y + 0.4, k.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, ['#4dc3ff', '#ff9a2e', '#d36bff'][e.tier - 1], 0.4, 8);
    if (e.type === 'land' && k) for (let n = 0; n < 10; n++) this.dust.emit(k.x, k.y + 0.3, k.z, (Math.random() - 0.5) * 5, 1, (Math.random() - 0.5) * 5, '#ffffff', 0.6, 0);
    if (e.type === 'paw') {
      for (const o of R.karts) if (o.shrink > 4.3) {
        const pts = []; let x = o.x, z = o.z; for (let y = 40; y >= o.y; y -= 4) { pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * 2, y, z + (Math.random() - 0.5) * 2)); }
        const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.35, 5), new THREE.MeshBasicMaterial({ color: '#fff36b', transparent: true, opacity: 1, fog: false }));
        this.fx.add(m); this.bolts.push({ m, t: 0.5 });
      }
    }
  }
  updateCamera(dt, focusId) {
    const R = this.R, k = R.karts[focusId == null ? 0 : focusId]; if (!k) return;
    const m = this.karts[k.id];
    const heading = R.t < 0 ? k.hd : (this.camHd == null ? k.hd : this.camHd);
    this.camHd = heading + C.wrapA(k.hd - heading) * Math.min(1, dt * (k.spin > 0 ? 1 : 4.5));
    const ch = this.camHd, fx = Math.cos(ch), fz = Math.sin(ch);
    let px, py, pz, tx, ty, tz;
    const y = m.position.y;
    if (R.t < 0) {   // 倒數時：從車子正面慢慢繞到後面
      const u = C.clamp((R.t + 3.2) / 3.0, 0, 1), a = ch + Math.PI * (1 - u) * 0.95, dist = lerp(6, 7.2, u), h = lerp(1.8, 3.0, u);
      px = k.x - Math.cos(a) * dist; pz = k.z - Math.sin(a) * dist; py = y + h;
      tx = k.x + fx * 2; ty = y + 1.2; tz = k.z + fz * 2;
    } else {
      const back = 6.4 + Math.min(1.4, k.sp / 30), up = 2.6;
      px = k.x - fx * back; pz = k.z - fz * back; py = y + up + (k.air > 0 ? k.air * 0.3 : 0);
      tx = k.x + fx * 4; ty = y + 1.15; tz = k.z + fz * 4;
    }
    if (!this.camInit || R.t < 0) { this.cam.position.set(px, py, pz); this.camInit = true; }
    else { const a = 1 - Math.exp(-dt * 10); this.cam.position.x += (px - this.cam.position.x) * a; this.cam.position.z += (pz - this.cam.position.z) * a; this.cam.position.y += (py - this.cam.position.y) * (1 - Math.exp(-dt * 6)); }
    // 不要鑽到地面下
    if (this.cam.position.y < y + 0.8) this.cam.position.y = y + 0.8;
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); const s = this.shake * 0.5; this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; }
    this.cam.lookAt(tx, ty, tz);
    const fov = 62 + (k.boost > 0 ? 9 : 0) + Math.min(4, k.sp / 10);
    this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 4); this.cam.updateProjectionMatrix();
    if (this.sky) this.sky.position.set(this.cam.position.x, 0, this.cam.position.z);
  }

  // ───── 選角色畫面：轉盤上的角色 ─────
  showcase(charId) {
    this.clear();
    const S = this.scene;
    S.background = new THREE.Color('#ffd6e7');
    S.fog = null;
    S.add(new THREE.HemisphereLight('#ffffff', '#ffb3c8', 2.2));
    const sun = new THREE.DirectionalLight('#ffffff', 2.4); sun.position.set(5, 10, 6); S.add(sun);
    const disc = mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.4, 48), toon('#ffffff'), true); disc.position.y = -0.2; S.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.08, 8, 48), basic('#ff5fa2')); ring.rotation.x = Math.PI / 2; S.add(ring);
    this.show = buildKart(charId); S.add(this.show);
    this.show.rotation.y = -0.6;
    this.cam.position.set(4.6, 2.6, 4.6); this.cam.lookAt(0, 1.0, 0); this.cam.fov = 42; this.cam.updateProjectionMatrix();
    this.mode = 'show';
  }
  renderShowcase(dt) {
    this.clock += dt;
    if (this.show) {
      this.show.rotation.y += dt * 0.7;
      const cd = this.show.userData.chr.userData; cd.tail.rotation.x = Math.sin(this.clock * 3) * 0.4; cd.head.rotation.x = Math.sin(this.clock * 1.3) * 0.1;
      this.show.userData.kart.position.y = Math.abs(Math.sin(this.clock * 2.4)) * 0.06;
    }
    this.r.render(this.scene, this.cam);
  }
  // ───── 標題畫面：賽道上空慢慢繞 ─────
  titleFly(dt) {
    this.clock += dt;
    const B = this.B, a = this.clock * 0.06;
    this.cam.position.set(B.cx + Math.cos(a) * (B.r + 40), 55, B.cz + Math.sin(a) * (B.r + 40));
    this.cam.lookAt(B.cx, 0, B.cz); this.cam.fov = 55; this.cam.updateProjectionMatrix();
    if (this.sky) this.sky.position.set(this.cam.position.x, 0, this.cam.position.z);
    if (this.padTex) this.padTex.offset.y -= dt * 1.5;
    this.r.render(this.scene, this.cam);
  }
  stats() { const i = this.r.info.render; return { calls: i.calls, tris: i.triangles }; }
}
let _yarnTex;
function yarnBallTex() {
  if (_yarnTex) return _yarnTex;
  _yarnTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ff5fa2'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 5; for (let k = -6; k < 14; k++) { g.beginPath(); g.moveTo(k * 14, 0); g.lineTo(k * 14 + 50, h); g.stroke(); } g.strokeStyle = 'rgba(120,0,60,.35)'; g.lineWidth = 3; for (let k = 0; k < 12; k++) { g.beginPath(); g.moveTo(0, k * 12); g.lineTo(w, k * 12 + 24); g.stroke(); } }, true);
  return _yarnTex;
}
export { buildKart, isMobile };
