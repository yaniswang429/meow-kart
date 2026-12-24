// 喵喵卡丁車 — 3D 畫面（Three.js）：角色、卡丁車、16 條賽道場景、特效、鏡頭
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
// 畫質：high（陰影、光暈、高解析度）或 low（省電）
export const Q = { high: true };
const KART_SCALE = 0.82;   // 比賽中卡丁車的大小（車庫展示維持原尺寸）
const GLOW = [];   // 場景裡會發光的點（燈籠、路燈…），最後合成一個 Points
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
  sphereXs: new THREE.SphereGeometry(1, 7, 5),          // 大量重複的小東西（葉子、果實…）用低面數
  capsuleLo: new THREE.CapsuleGeometry(1, 1, 3, 7),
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

// ───── 卡丁車（車身 4 款、輪胎 3 款、顏色、配件） ─────
const sideTexCache = new Map();
function sideTex(num, col) {   // 側邊號碼牌
  const key = num + col; if (sideTexCache.has(key)) return sideTexCache.get(key);
  const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.fill();
    g.lineWidth = 8; g.strokeStyle = col; g.stroke();
    g.fillStyle = '#2b2d3a'; g.font = `900 70px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(num, 64, 70);
  });
  sideTexCache.set(key, t); return t;
}
function decalMesh(tex, w, h) { return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); }
function buildWheel(type, col, rimCol) {
  const g = new THREE.Group();
  if (type === 'donut') {   // 甜甜圈：麵包＋糖霜＋彩色糖粒
    const dough = part(new THREE.TorusGeometry(0.27, 0.13, 10, 22), '#d9a066', 1, 1, 1, 0, 0, 0, true); g.add(dough);
    const icing = part(new THREE.TorusGeometry(0.27, 0.1, 8, 22, Math.PI * 2), '#ff8fc8', 1, 1, 0.75, 0, 0, 0.06); g.add(icing);
    const sc = ['#ffffff', '#ffd43b', '#4dabf7', '#69db7c', '#ff6b6b'];
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; const sp = part(G.box, sc[k % 5], 0.06, 0.025, 0.025, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.15); sp.rotation.z = a * 2; g.add(sp); }
    g.userData.r = 0.4; return g;
  }
  const big = type === 'big', r = big ? 0.52 : 0.4, w = big ? 0.46 : 0.34;
  const tire = mesh(new THREE.CylinderGeometry(r, r, w, 22).rotateX(Math.PI / 2), toon('#26262e'), true); g.add(tire);
  for (const s of [-1, 1]) g.add(part(new THREE.TorusGeometry(r - 0.04, 0.05, 6, 22), '#33333d', 1, 1, 1, 0, 0, s * w / 2));
  // 胎紋
  const nT = big ? 14 : 12;
  for (let k = 0; k < nT; k++) { const a = k / nT * TAU, tr = part(G.box, '#1b1b22', 0.12, big ? 0.1 : 0.06, w * 0.95, Math.cos(a) * r, Math.sin(a) * r, 0); tr.rotation.z = a; g.add(tr); }
  // 輪框與輻條
  const rim = r * 0.58;
  for (const s of [-1, 1]) {
    g.add(part(new THREE.CylinderGeometry(rim, rim, 0.04, 18).rotateX(Math.PI / 2), rimCol, 1, 1, 1, 0, 0, s * (w / 2 + 0.005)));
    g.add(part(G.sphereLo, '#e9ecef', 0.08, 0.08, 0.05, 0, 0, s * (w / 2 + 0.03)));
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU, sp = part(G.box, '#f1f3f5', rim * 0.9, 0.05, 0.02, Math.cos(a) * rim * 0.45, Math.sin(a) * rim * 0.45, s * (w / 2 + 0.03)); sp.rotation.z = a; g.add(sp); }
  }
  g.userData.r = r; return g;
}
function addAccessory(acc, head, kart, chr) {
  if (!acc || acc === 'none') return;
  if (acc === 'bow') { for (const s of [-1, 1]) { const l = part(G.sphere, '#ff4d8d', 0.08, 0.14, 0.17, -0.05, 0.5, 0.22 + s * 0.14, true); l.rotation.x = s * 0.6; head.add(l); } head.add(part(G.sphere, '#ff4d8d', 0.08, 0.08, 0.08, -0.05, 0.5, 0.22, true)); }
  else if (acc === 'shades') { for (const s of [-1, 1]) head.add(part(G.sphere, '#16161d', 0.04, 0.11, 0.15, 0.48, 0.07, s * 0.2, true)); head.add(part(G.box, '#16161d', 0.03, 0.03, 0.18, 0.5, 0.11, 0)); head.add(part(G.box, '#ffffff', 0.01, 0.03, 0.05, 0.52, 0.12, 0.25)); }
  else if (acc === 'scarf') { const sc = part(new THREE.TorusGeometry(0.33, 0.08, 8, 18), '#ff4d5e', 1, 1, 1, -0.05, 1.18, 0, true); sc.rotation.x = Math.PI / 2; chr.add(sc); for (let k = 0; k < 4; k++) { const t = part(G.box, k % 2 ? '#ffffff' : '#ff4d5e', 0.22, 0.05, 0.16, -0.45 - k * 0.2, 1.2 + k * 0.04, 0.15, k === 0); t.rotation.z = 0.2; chr.add(t); } }
  else if (acc === 'flag') { kart.add(part(G.cylLo, '#e9ecef', 0.03, 1.6, 0.03, -1.05, 1.5, -0.45)); const f = decalMesh(pawFlagTex(), 0.7, 0.45); f.material.side = THREE.DoubleSide; f.material.depthWrite = true; f.position.set(-1.4, 2.05, -0.45); kart.add(f); kart.userData.flag = f; }
  else if (acc === 'helmet') { head.add(part(G.sphere, '#ffd43b', 0.55, 0.36, 0.56, -0.04, 0.16, 0, true)); head.add(part(G.box, '#ffd43b', 0.3, 0.05, 0.5, 0.42, 0.22, 0)); head.add(part(G.box, '#ff6b6b', 0.6, 0.06, 0.1, -0.04, 0.48, 0)); }
  else if (acc === 'antenna') { for (const s of [-1, 1]) { const st = part(G.cylLo, '#69db7c', 0.025, 0.42, 0.025, -0.05, 0.62, s * 0.14); st.rotation.x = s * 0.35; head.add(st); head.add(part(G.sphere, '#b2f2bb', 0.08, 0.08, 0.08, -0.05, 0.84, s * 0.22, true)); } }
  else if (acc === 'wings') { for (const s of [-1, 1]) { const wg = new THREE.Group(); wg.position.set(-0.5, 1.15, s * 0.3); wg.rotation.x = s * -0.5; chr.add(wg); for (let k = 0; k < 3; k++) wg.add(part(G.sphere, '#ffffff', 0.12, 0.34 - k * 0.07, 0.07, -0.15 - k * 0.14, 0.15 + k * 0.08, s * (0.18 + k * 0.1), true)); } }
  else if (acc === 'crown') { head.add(part(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 10), '#ffcf40', 1, 1, 1, -0.04, 0.5, 0, true)); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; head.add(part(G.cone3, '#ffcf40', 0.06, 0.16, 0.06, -0.04 + Math.cos(a) * 0.17, 0.63, Math.sin(a) * 0.17)); } head.add(part(G.sphereLo, '#ff4d8d', 0.05, 0.05, 0.05, 0.13, 0.52, 0)); }
}
let _pawFlag;
function pawFlagTex() { if (_pawFlag) return _pawFlag; _pawFlag = canvasTex(128, 80, (g, w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.fillStyle = (x + y) % 2 ? '#ffffff' : '#ff5fa2'; g.fillRect(x * w / 6, y * h / 4, w / 6 + 1, h / 4 + 1); } }); return _pawFlag; }
function buildKart(charId, build) {
  build = build || {};
  const ch = C.CHAR[charId], body = build.body || 'std', wtype = build.wheel || 'std';
  const gold = build.color === 'gold';
  const col = gold ? '#ffc94d' : (build.color && build.color !== 'auto' ? build.color : ch.kart);
  const colD = new THREE.Color(col).offsetHSL(0, 0, -0.14).getStyle(), colL = new THREE.Color(col).offsetHSL(0, 0, 0.12).getStyle();
  const root = new THREE.Group(), kart = new THREE.Group(); root.add(kart);
  const dark = '#2b2d3a', chrome = '#d8dde6';
  const lift = wtype === 'big' ? 0.12 : 0;
  kart.position.y = lift;
  const num = String(1 + C.CHARS.findIndex(c => c.id === charId));
  let seatX = -0.22, seatY = 0.05;
  if (body === 'tub') {   // 浴缸車：白色浴缸、金色貓爪腳、小黃鴨
    const tub = part(G.capsule, '#f8f9fa', 0.62, 1.05, 0.78, 0, 0.72, 0, true); tub.rotation.z = Math.PI / 2; kart.add(tub);
    kart.add(part(G.capsule, '#8fd3ff', 0.52, 0.9, 0.66, 0.02, 0.86, 0).rotateZ(Math.PI / 2));
    kart.add(part(G.box, col, 2.2, 0.12, 1.42, 0, 0.6, 0));            // 彩色腰帶
    for (const [x, z] of [[0.7, 0.55], [0.7, -0.55], [-0.7, 0.55], [-0.7, -0.55]]) kart.add(part(G.sphere, '#ffcf40', 0.14, 0.12, 0.14, x, 0.2, z, true));
    const duck = new THREE.Group(); duck.position.set(1.0, 1.25, 0.42); kart.add(duck);
    duck.add(part(G.sphere, '#ffd43b', 0.16, 0.13, 0.13, 0, 0, 0, true)); duck.add(part(G.sphere, '#ffd43b', 0.1, 0.1, 0.1, 0.1, 0.13, 0, true)); duck.add(part(G.cone3, '#ff922b', 0.04, 0.08, 0.05, 0.2, 0.12, 0).rotateZ(-Math.PI / 2));
    const sh = part(G.cylLo, chrome, 0.05, 1.0, 0.05, -1.0, 1.3, 0.45); kart.add(sh); kart.add(part(G.sphere, chrome, 0.16, 0.08, 0.16, -0.9, 1.82, 0.45, true));
    seatY = 0.18;
  } else if (body === 'box') {   // 紙箱車：紙箱、膠帶、蓋子翻開
    kart.add(part(G.box, '#c8955a', 2.1, 0.72, 1.36, 0, 0.66, 0, true));
    kart.add(part(G.box, '#e9d8a6', 2.12, 0.1, 0.3, 0, 1.03, 0));
    kart.add(part(G.box, col, 2.14, 0.16, 1.38, 0, 0.42, 0));
    for (const s of [-1, 1]) { const f = part(G.box, '#b5824a', 1.9, 0.05, 0.5, 0, 1.08, s * 0.9, true); f.rotation.x = s * -0.6; kart.add(f); }
    const st = decalMesh(pawTexDark(), 0.6, 0.6); st.position.set(1.06, 0.66, 0); st.rotation.y = Math.PI / 2; kart.add(st);
    for (const s of [-1, 1]) { const t = decalMesh(textTex('易碎 喵', { bg: 'rgba(0,0,0,0)', color: '#c0392b', size: 60, w: 256, h: 96 }), 0.9, 0.34); t.position.set(-0.2, 0.7, s * 0.69); t.rotation.y = s > 0 ? 0 : Math.PI; kart.add(t); }
    seatY = 0.1;
  } else {
    const sport = body === 'sport';
    // 底盤
    kart.add(part(G.box, dark, 2.5, 0.14, 1.25, 0, 0.3, 0, true));
    // 車身主體
    const bd = part(G.capsule, col, sport ? 0.36 : 0.42, sport ? 1.05 : 0.85, sport ? 0.66 : 0.72, 0, sport ? 0.56 : 0.62, 0, true); bd.rotation.z = Math.PI / 2; kart.add(bd);
    const nose = sport ? part(new THREE.ConeGeometry(0.34, 1.1, 14), colD, 1, 1, 0.75, 1.35, 0.46, 0, true) : part(G.capsule, colD, 0.3, 0.6, 0.4, 0.95, 0.42, 0, true);
    nose.rotation.z = sport ? -Math.PI / 2 : Math.PI / 2; kart.add(nose);
    kart.add(part(G.box, '#ffffff', sport ? 1.6 : 0.5, 0.06, sport ? 0.16 : 1.25, sport ? 0.3 : 0.55, sport ? 0.93 : 0.78, 0));   // 飾條
    if (sport) for (const s of [-1, 1]) kart.add(part(G.box, '#ffffff', 1.6, 0.05, 0.06, 0.3, 0.92, s * 0.14));
    // 側箱
    for (const s of [-1, 1]) {
      const sp = part(G.capsule, colL, 0.2, 0.7, 0.2, -0.15, 0.45, s * 0.6, true); sp.rotation.z = Math.PI / 2; kart.add(sp);
      const nd = decalMesh(sideTex(num, col), 0.4, 0.4); nd.position.set(-0.15, 0.5, s * 0.82); nd.rotation.y = s > 0 ? 0 : Math.PI; kart.add(nd);
    }
    // 前翼
    kart.add(part(G.box, dark, 0.3, 0.06, 1.95, sport ? 1.75 : 1.38, 0.28, 0, true));
    for (const s of [-1, 1]) kart.add(part(G.box, col, 0.36, 0.22, 0.05, sport ? 1.75 : 1.38, 0.36, s * 0.98, true));
    // 車燈
    for (const s of [-1, 1]) kart.add(part(G.sphereLo, '#fff6c8', 0.09, 0.07, 0.11, sport ? 1.55 : 1.2, 0.55, s * 0.3, false, basic('#fff6c8')));
    // 引擎、排氣管
    kart.add(part(G.box, '#5c6070', 0.45, 0.4, 0.7, -0.95, 0.62, 0, true));
    for (const s of [-1, 1]) { const e = part(G.cylLo, chrome, 0.08, 0.42, 0.08, -1.2, 0.68, s * 0.24, true); e.rotation.z = Math.PI / 2 - 0.35; kart.add(e); kart.add(part(G.sphereLo, '#3a3a44', 0.07, 0.07, 0.07, -1.39, 0.76, s * 0.24)); }
    // 尾翼
    const wy = sport ? 1.45 : 1.25;
    for (const s of [-1, 1]) kart.add(part(G.box, dark, 0.08, wy - 0.7, 0.06, -1.12, (wy + 0.7) / 2, s * 0.45));
    kart.add(part(G.box, sport ? col : dark, 0.42, 0.07, sport ? 1.5 : 1.15, -1.18, wy, 0, true));
    if (sport) for (const s of [-1, 1]) kart.add(part(G.box, colD, 0.46, 0.28, 0.05, -1.18, wy - 0.05, s * 0.76, true));
    // 保險桿
    kart.add(part(G.box, dark, 0.18, 0.22, 1.9, -1.05, 0.4, 0, true));
    // 前面的貓掌貼紙
    const decal = decalMesh(pawTex(), 0.5, 0.5);
    decal.position.set(sport ? 1.2 : 1.36, sport ? 0.62 : 0.58, 0); decal.rotation.y = Math.PI / 2; if (sport) decal.rotation.x = 0; kart.add(decal);
  }
  // 座椅、方向盤
  kart.add(part(G.box, dark, 0.5, 0.18, 0.8, -0.2, 0.78 + seatY, 0));
  kart.add(part(G.box, dark, 0.14, 0.6, 0.8, -0.48, 1.05 + seatY, 0, true));
  const sw = part(G.torus, '#222222', 0.2, 0.2, 0.2, 0.62, 1.0 + seatY, 0); sw.rotation.y = Math.PI / 2; sw.rotation.z = 0.5; kart.add(sw);
  kart.add(part(G.cylLo, '#444', 0.03, 0.4, 0.03, 0.75, 0.85 + seatY, 0).rotateZ(-0.9));
  // 輪子（每顆各自合併，才能轉）
  const wheels = [], rimCol = gold ? '#fff3bf' : col;
  const wx = body === 'sport' ? [0.95, -0.78] : [0.82, -0.72], wz = wtype === 'big' ? 0.86 : 0.8;
  for (const [x, z, front] of [[wx[0], wz, 1], [wx[0], -wz, 1], [wx[1], wz, 0], [wx[1], -wz, 0]]) {
    const piv = new THREE.Group(); piv.position.set(x, 0.4, z); kart.add(piv);
    const w = buildWheel(wtype, col, rimCol); w.position.y = (w.userData.r - 0.4); piv.add(w);
    wheels.push({ piv, w, front, r: w.userData.r });
  }
  const chr = buildCharacter(charId); chr.position.set(seatX, seatY, 0); kart.add(chr);
  addAccessory(build.acc, chr.userData.head, kart, chr);
  // 圓形影子
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  sh.position.y = 0.04; sh.scale.set(1.3, 1, 0.85); root.add(sh);
  // 紙箱護盾（印貓掌）
  const shield = new THREE.Group(); shield.visible = false; root.add(shield);
  for (let i = 0; i < 3; i++) { const b = mesh(G.box, shieldMat(), true); b.scale.set(0.55, 0.45, 0.55); b.userData.a = i * TAU / 3; shield.add(b); }
  // 魚乾火箭（用的時候出現在車尾）
  const rocket = new THREE.Group(); rocket.visible = false; rocket.position.set(-1.55, 0.95, 0); kart.add(rocket);
  const rb = mesh(fishGeo, toon('#ff9f43', { emissive: '#5a2000' }), true); rb.scale.set(1.5, 1.5, 3); rb.rotation.y = Math.PI / 2; rb.rotation.z = Math.PI / 2; rocket.add(rb);
  for (const s of [-1, 1]) { const fin = part(G.cone3, '#ff4d5e', 0.18, 0.4, 0.05, -0.35, 0, s * 0.25); fin.rotation.x = s * Math.PI / 2; rocket.add(fin); }
  rocket.userData.dyn = true;
  // 合併零件（每台車從上百個網格變成十幾個，手機比較跑得動）
  const cu = chr.userData, fronts = wheels.filter(w => w.front).map(w => w.piv), spin = wheels.map(w => w.w);
  bakeVC(cu.head); bakeVC(cu.tail); bakeVC(chr, [cu.head, cu.tail]);
  for (const w of spin) bakeVC(w);
  bakeVC(kart, [chr, rocket, ...fronts, ...spin]);
  root.userData = { kart, wheels, chr, shadow: sh, shield, rocket, spinVis: 0, flag: kart.userData.flag || null };
  root.traverse(o => { if (o.isMesh && o.material !== outlineMat && !o.material.transparent && !(o.material.isMeshBasicMaterial)) o.castShadow = true; });
  return root;
}
let _shieldMat;
function shieldMat() {
  if (_shieldMat) return _shieldMat;
  const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#c8955a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9d8a6'; g.fillRect(0, 54, w, 20); g.fillStyle = 'rgba(90,50,20,.55)'; g.beginPath(); g.ellipse(64, 34, 14, 11, 0, 0, TAU); g.fill(); for (const [x, y] of [[48, 18], [58, 12], [70, 12], [80, 18]]) { g.beginPath(); g.ellipse(x, y, 5, 6, 0, 0, TAU); g.fill(); } g.strokeStyle = '#8a5a30'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4); });
  _shieldMat = new THREE.MeshToonMaterial({ map: t, gradientMap: toonGrad }); return _shieldMat;
}
let _pawDark;
function pawTexDark() { if (_pawDark) return _pawDark; _pawDark = canvasTex(128, 128, (g) => { g.fillStyle = 'rgba(120,60,20,.75)'; g.beginPath(); g.ellipse(64, 80, 30, 26, 0, 0, TAU); g.fill(); for (const [x, y] of [[30, 44], [52, 28], [76, 28], [98, 44]]) { g.beginPath(); g.ellipse(x, y, 13, 16, 0, 0, TAU); g.fill(); } }); return _pawDark; }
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
// 跟 stripGeo 一樣，但 skip 裡的點不畫（護欄缺口）
function stripMask(T, skip, fn) {
  const N = T.N, pos = [], uv = [], idx = [];
  let prev = -1, v = 0;
  for (let n = 0; n <= N; n++) {
    const i = n % N;
    if (skip.has(i)) { prev = -1; continue; }
    const [a, b] = fn(i, n);
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); uv.push(a[3], a[4], b[3], b[4]);
    if (prev >= 0) { const o = prev * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    prev = v; v++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// 開放的帶狀網格（捷徑用）：fn(j) => [左, 右]
function stripOpen(n, fn) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < n; j++) { const [a, b] = fn(j); pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); uv.push(a[3], a[4], b[3], b[4]); if (j) { const o = (j - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const cedge = (Cu, j, d, dy) => [Cu.x[j] + Cu.nx[j] * d, Cu.y[j] + (dy || 0), Cu.z[j] + Cu.nz[j] * d];

// 路面：寬 = 整條路，長 = 20 公尺一張（上下可以無縫接）
const ROAD_M = 20;
function roadTex(color, lines) {
  const W = Q.high ? 512 : 256, H = Q.high ? 1024 : 512;
  const t = canvasTex(W, H, (g, w, h) => {
    const k = w / 512;
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const wrapY = (y, r, fn) => { fn(y); if (y < r) fn(y + h); if (y > h - r) fn(y - h); };
    // 深淺不一的大斑塊（補過的柏油）
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = (40 + Math.random() * 120) * k, dark = Math.random() < 0.6;
      wrapY(y, r, yy => { const gr = g.createRadialGradient(x, yy, 0, x, yy, r); gr.addColorStop(0, dark ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, yy - r, r * 2, r * 2); });
    }
    // 輪胎磨痕：賽車線附近比較黑、比較亮滑
    for (const cx of [0.3, 0.42, 0.58, 0.7]) { const gr = g.createLinearGradient(w * (cx - 0.05), 0, w * (cx + 0.05), 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(w * (cx - 0.05), 0, w * 0.1, h); }
    // 柏油顆粒（大小兩種）
    for (let i = 0; i < 16000 * k * k * 2; i++) { const l = Math.random() < 0.45; g.fillStyle = l ? `rgba(255,255,255,${0.05 + Math.random() * 0.1})` : `rgba(0,0,0,${0.05 + Math.random() * 0.12})`; const sz = Math.random() < 0.85 ? 1.5 * k : 3 * k; g.fillRect(Math.random() * w, Math.random() * h, sz, sz); }
    // 細裂縫
    g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1.2 * k;
    for (let i = 0; i < 7; i++) { let x = w * (0.12 + Math.random() * 0.76), y = Math.random() * (h - 120 * k); g.beginPath(); g.moveTo(x, y); for (let n = 0; n < 6; n++) { x += (Math.random() - 0.5) * 30 * k; y += (8 + Math.random() * 18) * k; g.lineTo(x, y); } g.stroke(); }
    // 白色邊線（有一點磨損）＋中間虛線（4 公尺線、6 公尺空）
    const line = (x, y, lw, lh, a) => { g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(x, y, lw, lh); g.fillStyle = color; for (let i = 0; i < lh * lw / (40 * k * k); i++) { g.globalAlpha = 0.35; g.fillRect(x + Math.random() * lw, y + Math.random() * lh, 2 * k, 2 * k); } g.globalAlpha = 1; };
    line(12 * k, 0, 12 * k, h, 0.92); line(w - 24 * k, 0, 12 * k, h, 0.92);
    if (lines) { const per = h / ROAD_M; for (const y0 of [0, h / 2]) line(w / 2 - 5 * k, y0 + per * 0.5, 10 * k, per * 4, 0.6); }
  }, true);
  t.anisotropy = Q.high ? 16 : 4;   // 斜看路面比較清楚（會自動限制在顯示卡支援的上限）
  return t;
}
// 路緣：紅白相間，每塊之間有細縫、上緣有亮邊
function curbTex(c1, c2) {
  const t = canvasTex(64, 128, (g, w, h) => {
    for (const [y, c] of [[0, c1], [h / 2, c2]]) {
      g.fillStyle = c; g.fillRect(0, y, w, h / 2);
      const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(0.35, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(0,0,0,.05)'); g.fillStyle = gr; g.fillRect(0, y, w, h / 2);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }, true);
  t.anisotropy = Q.high ? 8 : 4; return t;
}
function stripeTex(c1, c2) { return canvasTex(32, 64, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h / 2); g.fillStyle = c2; g.fillRect(0, h / 2, w, h / 2); }, true); }
function noiseTex(color, amt) {
  const S = Q.high ? 512 : 256;
  const t = canvasTex(S, S, (g, w, h) => {
    const k = w / 256;
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    // 大片深淺（不會看起來像一整片同色）
    for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h, r = (30 + Math.random() * 70) * k; for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, Math.random() < 0.5 ? `rgba(0,0,0,${amt * 0.6})` : `rgba(255,255,255,${amt * 0.5})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
    for (let i = 0; i < 2500 * k * k; i++) { const l = Math.random() < 0.5; g.fillStyle = l ? `rgba(255,255,255,${amt * Math.random()})` : `rgba(0,0,0,${amt * Math.random()})`; const s = (1 + Math.random() * 4) * k; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
    // 細短筆觸（像草或砂紋）
    g.lineWidth = k;
    for (let i = 0; i < 900 * k * k; i++) { const x = Math.random() * w, y = Math.random() * h; g.strokeStyle = Math.random() < 0.5 ? `rgba(0,0,0,${amt * 0.9})` : `rgba(255,255,255,${amt * 0.8})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3 * k, y - (2 + Math.random() * 4) * k); g.stroke(); }
  }, true);
  t.anisotropy = Q.high ? 8 : 4; return t;
}

function buildTrackMesh(T, look, grp) {
  const half = T.half, wall = T.wall, sk = look.ground === null ? 4 : null;
  const plankAt = new Set();
  if (look.scene === 'rooftop') for (const J of T.jumps) for (let o = 1; o < 22; o++) plankAt.add((J.i + o) % T.N);
  // 路面
  const road = new THREE.Mesh(stripGeo(T, (i, s) => [[...edge(T, i, half, 0.03), 0, s * T.step / ROAD_M], [...edge(T, i, -half, 0.03), 1, s * T.step / ROAD_M]]),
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
  // 路緣（紅白，外側微微隆起）
  const curbT = curbTex(look.curb[0], look.curb[1]);
  for (const s of [1, -1]) {
    grp.add(new THREE.Mesh(stripGeo(T, (i, n) => s > 0 ? [[...edge(T, i, half + 1.0, 0.13), 0, n / 4], [...edge(T, i, half, 0.04), 1, n / 4]] : [[...edge(T, i, -half, 0.04), 0, n / 4], [...edge(T, i, -half - 1.0, 0.13), 1, n / 4]]),
      new THREE.MeshLambertMaterial({ map: curbT })));
  }
  // 路肩
  const shCol = look.shoulder || (look.ground || '#9a90c0');
  if (wall - half > 1.05) {
    const shT = noiseTex(shCol, 0.12);
    for (const s of [1, -1]) grp.add(new THREE.Mesh(stripGeo(T, (i, n) => s > 0 ? [[...edge(T, i, wall, 0.02), 0, n / 12], [...edge(T, i, half + 1, 0.02), (wall - half - 1) / 12, n / 12]] : [[...edge(T, i, -half - 1, 0.02), 0, n / 12], [...edge(T, i, -wall, 0.02), (wall - half - 1) / 12, n / 12]]), new THREE.MeshLambertMaterial({ map: shT })));
  }
  // 護欄
  const wallH = look.ground === null ? 0.7 : 1.0;
  const wallMat = look.ground === null ? new THREE.MeshBasicMaterial({ color: look.wallCol || '#ffd6f5' })
    : new THREE.MeshLambertMaterial({ map: wallTex(look), side: THREE.DoubleSide });
  const gaps = { 1: new Set(), '-1': new Set() };
  for (const Cu of T.cuts) for (const i of Cu.gap) gaps[Cu.side].add(i);
  const airy = look.ground === null;
  for (const s of [1, -1]) {
    const dd = s * (wall + 0.15), gp = gaps[s];
    grp.add(new THREE.Mesh(stripMask(T, gp, (i, n) => [[...edge(T, i, dd, wallH), n / 3, 1], [...edge(T, i, dd, 0), n / 3, 0]]), wallMat));
    grp.add(new THREE.Mesh(stripMask(T, gp, (i, n) => [[...edge(T, i, dd + s * 0.35, wallH), 0, n], [...edge(T, i, dd, wallH), 1, n]]), toon(airy ? (look.rail || '#ff8fd1') : '#f1f3f5')));
    if (airy) grp.add(new THREE.Mesh(stripMask(T, gp, (i, n) => [[...edge(T, i, s * (wall + 0.3), wallH + 0.25), 0, n], [...edge(T, i, s * (wall + 0.15), wallH + 0.25), 1, n]]), basic(look.glowRail || '#ffffff')));
  }
  buildCuts(T, look, grp, wallMat, wallH);
  // 下方側壁（路堤或浮空路段的厚度）
  const floor = look.floor == null ? -0.5 : look.floor;
  const skirtCol = look.skirt || (look.ground ? new THREE.Color(look.ground).offsetHSL(0, -0.1, -0.15).getStyle() : '#a89ad8');
  // 用 Lambert＋一點自發光，背光時不會變成一整片黑色
  const skMat = new THREE.MeshLambertMaterial({ map: noiseTex(new THREE.Color(skirtCol).getStyle(), 0.16), side: THREE.DoubleSide, emissive: new THREE.Color(skirtCol).multiplyScalar(0.35) });
  for (const s of [1, -1]) {
    const dd = s * (wall + 0.5);
    grp.add(new THREE.Mesh(stripGeo(T, (i, n) => [[...edge(T, i, dd, 0), n / 4, 0], [T.x[i] + T.nx[i] * dd, sk ? T.y[i] - sk : floor, T.z[i] + T.nz[i] * dd, n / 4, Math.max(1, (T.y[i] - (sk ? T.y[i] - sk : floor)) / 4)]]), skMat));
  }
  if (sk) grp.add(new THREE.Mesh(stripGeo(T, (i) => [[...edge(T, i, wall + 0.5, -sk), 0, 0], [...edge(T, i, -wall - 0.5, -sk), 1, 0]]), toon(skirtCol, { side: THREE.DoubleSide })));
  // 起跑線（黑白格）
  const chk = canvasTex(128, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
  grp.add(new THREE.Mesh(lineGeo(T, 0, 3, half), new THREE.MeshBasicMaterial({ map: chk })));
  buildGate(T, look, grp);
}
// 捷徑：土路（或木棧道、玻璃管…）＋兩側矮欄杆＋入口指示牌
// 捷徑的泥土路／沙路：細小石子＋車輪壓出來的痕跡（沙地另外加沙紋）
function gravelTex(color, sand) {
  const S = Q.high ? 512 : 256;
  const t = canvasTex(S, S, (g, w, h) => {
    const k = w / 512;
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (const cx of [0.3, 0.7]) { const gr = g.createLinearGradient(w * (cx - 0.1), 0, w * (cx + 0.1), 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, sand ? 'rgba(120,80,20,.12)' : 'rgba(60,35,10,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(w * (cx - 0.1), 0, w * 0.2, h); }
    if (sand) { g.lineWidth = 2 * k; for (let y = 0; y < h; y += 14 * k) { g.strokeStyle = 'rgba(255,255,255,.16)'; g.beginPath(); for (let x = 0; x <= w; x += 16 * k) g.lineTo(x, y + Math.sin(x / w * TAU * 3 + y) * 4 * k); g.stroke(); g.strokeStyle = 'rgba(120,80,20,.12)'; g.beginPath(); for (let x = 0; x <= w; x += 16 * k) g.lineTo(x, y + 3 * k + Math.sin(x / w * TAU * 3 + y) * 4 * k); g.stroke(); } }
    const n = (sand ? 9000 : 5200) * k * k;
    for (let i = 0; i < n; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = (sand ? 0.6 + Math.random() * 0.8 : 0.8 + Math.random() * 2.4) * k;
      const v = Math.random();
      g.fillStyle = v < 0.45 ? `rgba(60,35,15,${0.15 + Math.random() * 0.25})` : v < 0.8 ? `rgba(255,245,220,${0.12 + Math.random() * 0.25})` : `rgba(140,130,120,${0.3 + Math.random() * 0.3})`;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
  }, true);
  t.anisotropy = Q.high ? 16 : 4; return t;
}
function buildCuts(T, look, grp, wallMat, wallH) {
  if (!T.cuts.length) return;
  const kind = look.cut || 'dirt';
  const surf = {
    dirt: () => gravelTex('#a9875a', false), sand: () => gravelTex('#e6c88a', true), plank: () => canvasTex(128, 128, (g, w, h) => { for (let y = 0; y < h; y += 16) { g.fillStyle = (y / 16) % 2 ? '#a86f3e' : '#bf8450'; g.fillRect(0, y, w, 15); g.fillStyle = '#5a3a1e'; g.fillRect(0, y + 15, w, 1); } }, true),
    candy: () => stripeTex('#ff9cc8', '#ffffff'), metal: () => canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#7a7f99'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5a5f78'; g.lineWidth = 3; for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.fillStyle = '#00e5ff'; g.fillRect(w / 2 - 3, 0, 6, h); }, true),
  }[kind] || (() => gravelTex('#a9875a', false));
  const tex = surf(); const mat = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.recv = true;
  const sk = look.ground === null ? 4 : null, floor = look.floor == null ? -0.5 : look.floor;
  const postI = new Inst(G.cylLo, toon(look.cutPost || '#8a5a3a'), 600);
  // 下方側壁：用 Lambert＋一點自發光，背光時也不會變成一整片黑色
  const skCol = new THREE.Color(look.skirt || (look.ground ? new THREE.Color(look.ground).offsetHSL(0, -0.1, -0.12).getStyle() : '#a89ad8'));
  const skirtMat = new THREE.MeshLambertMaterial({ map: noiseTex('#' + skCol.getHexString(), 0.16), side: THREE.DoubleSide, emissive: skCol.clone().multiplyScalar(0.35) });
  for (const Cu of T.cuts) {
    const hb = Cu.half;
    const road = new THREE.Mesh(stripOpen(Cu.n, j => [[...cedge(Cu, j, hb + 0.6, 0.07), 0, j / 6], [...cedge(Cu, j, -hb - 0.6, 0.07), 1, j / 6]]), mat);
    road.receiveShadow = true; grp.add(road);
    // 路邊的線
    const lineM = basic(look.cutLine || '#fff3bf');
    for (const s of [1, -1]) grp.add(new THREE.Mesh(stripOpen(Cu.n, j => [[...cedge(Cu, j, s * (hb + 0.1), 0.09), 0, 0], [...cedge(Cu, j, s * (hb - 0.25), 0.09), 1, 0]]), lineM));
    // 兩側欄杆（頭尾跟主賽道重疊的地方不放）
    const j0 = Math.ceil(Cu.run * 0.9), j1 = Cu.n - j0;
    for (const s of [1, -1]) {
      const dd = s * (hb + 0.75);
      const fence = new THREE.Mesh(stripOpen(j1 - j0, k => { const j = j0 + k; return [[...cedge(Cu, j, dd, wallH * 0.7), j / 3, 1], [...cedge(Cu, j, dd, 0), j / 3, 0]]; }), wallMat);
      grp.add(fence);
      for (let j = j0; j < j1; j += 4) { const p = cedge(Cu, j, dd, 0); postI.add(p[0], p[1] + wallH * 0.45, p[2], 0.16, wallH * 0.9, 0.16); }
      // 下方側壁（木棧道就改成木樁）
      if (look.cutPier) { for (let j = 2; j < Cu.n - 2; j += 4) { const p = cedge(Cu, j, s * (hb + 0.5), 0); postI.add(p[0], (p[1] + floor - 1) / 2, p[2], 0.22, p[1] - floor + 1, 0.22); } continue; }
      grp.add(new THREE.Mesh(stripOpen(Cu.n, j => [[...cedge(Cu, j, s * (hb + 0.8), 0), j / 4, 0], [Cu.x[j] + Cu.nx[j] * s * (hb + 0.8), sk ? Cu.y[j] - sk : floor, Cu.z[j] + Cu.nz[j] * s * (hb + 0.8), j / 4, Math.max(1, (Cu.y[j] - floor) / 4)]]), skirtMat));
    }
    if (look.cutPier) grp.add(new THREE.Mesh(stripOpen(Cu.n, j => [[...cedge(Cu, j, hb + 0.6, -0.25), 0, 0], [...cedge(Cu, j, -hb - 0.6, -0.25), 1, 0]]), toon('#7a5230', { side: THREE.DoubleSide })));
    if (sk) grp.add(new THREE.Mesh(stripOpen(Cu.n, j => [[...cedge(Cu, j, hb + 0.8, -sk), 0, 0], [...cedge(Cu, j, -hb - 0.8, -sk), 1, 0]]), toon(look.skirt || '#a89ad8', { side: THREE.DoubleSide })));
    // 入口的「捷徑」牌子
    const jn = Math.min(Cu.n - 1, Math.round(Cu.run * 0.8)), p = cedge(Cu, jn, -Cu.side * (hb + 1.6), 0);
    const sign = new THREE.Group(); sign.position.set(p[0], p[1], p[2]); sign.rotation.y = Math.atan2(-T.tx[Cu.i1], -T.tz[Cu.i1]); grp.add(sign);
    sign.add(part(G.cylLo, '#6b4a2a', 0.12, 3.2, 0.12, 0, 1.6, 0));
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), new THREE.MeshBasicMaterial({ map: textTex(Cu.side > 0 ? '⬅ 捷徑' : '捷徑 ➡', { bg: '#ffd43b', color: '#5a2a00', border: '#ff922b', size: 64, w: 320, h: 128 }), side: THREE.DoubleSide }));
    pl.position.y = 3.2; sign.add(pl);
  }
  postI.done(grp);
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
    else if (sc === 'taipei101') { g.fillStyle = '#c9ccd3'; g.fillRect(0, 0, w, h); for (let x = -h; x < w; x += 32) { g.fillStyle = '#ffd43b'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h * 0.4, h - 18); g.lineTo(x + h * 0.4, h - 18); g.fill(); } g.fillStyle = '#ff5fa2'; g.fillRect(0, 6, w, 6); }
    else if (sc === 'sunmoon' || sc === 'alishan') { g.fillStyle = '#9a6a3e'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a5230'; for (let y = 0; y < h; y += 16) g.fillRect(0, y + 13, w, 3); g.fillStyle = '#5a3a1e'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 5, h); }
    else if (sc === 'dessert') { g.fillStyle = '#e8b878'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c8945a'; g.lineWidth = 3; for (let x = 0; x < w; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.fillStyle = '#ff8fc8'; g.fillRect(0, 0, w, 8); }
    else if (sc === 'desert') { g.fillStyle = '#c8955a'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { g.fillStyle = (y / 8) % 2 ? '#b5824a' : '#d4a368'; g.fillRect(0, y, w, 4); } g.fillStyle = '#e9d8a6'; g.fillRect(0, h / 2 - 6, w, 12); }
    else if (sc === 'aquarium') { g.fillStyle = '#e7f5ff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1c7ed6'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); for (let x = 16; x < w; x += 32) { g.fillStyle = '#74c0fc'; g.beginPath(); g.ellipse(x, h / 2, 9, 5, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(x - 8, h / 2); g.lineTo(x - 15, h / 2 - 5); g.lineTo(x - 15, h / 2 + 5); g.fill(); } }
    else if (sc === 'tamsui' || sc === 'fishmarket' || sc === 'kenting') { g.fillStyle = '#f1f3f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e6fd9'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 16, h); }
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
  for (const Cu of T.cuts) { const c2 = (Cu.half + 1.5 + margin) ** 2; for (let j = 0; j < Cu.n; j += 3) { const dx = x - Cu.x[j], dz = z - Cu.z[j]; if (dx * dx + dz * dz < c2) return false; } }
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
  constructor(geo, mat, max) { this.m = new THREE.InstancedMesh(geo, mat, max); this.n = 0; this.o = new THREE.Object3D(); this.m.count = 0; this.glow = 0; }
  add(x, y, z, sx, sy, sz, ry, color) {
    if (this.n >= this.m.instanceMatrix.count) return;
    if (this.glow) GLOW.push(x, y, z, color || '#fff3b0', this.glow * Math.max(sx, 0.2) * 4);
    const o = this.o; o.position.set(x, y, z); o.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz); o.rotation.set(0, ry || 0, 0); o.updateMatrix();
    this.m.setMatrixAt(this.n, o.matrix); if (color) this.m.setColorAt(this.n, new THREE.Color(color));
    this.n++; this.m.count = this.n;
  }
  done(grp) { this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; grp.add(this.m); return this.m; }
}
// 路邊的小草叢（綠地放草、沙地放乾草）；每叢 5 片葉子，用 InstancedMesh 一次畫完
let _tuftGeo;
function tuftGeo() {
  if (_tuftGeo) return _tuftGeo;
  const pos = [];
  for (let b = 0; b < 5; b++) { const a = b / 5 * TAU + 0.3, lean = 0.25 + (b % 2) * 0.15, cx = Math.cos(a), cz = Math.sin(a), px = -cz * 0.09, pz = cx * 0.09; pos.push(px, 0, pz, -px, 0, -pz, cx * lean, 1, cz * lean); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return (_tuftGeo = g);
}
function buildTufts(T, look, grp) {
  if (!look.ground || look.indoor || look.tufts === false || grp.userData.groundY == null) return;
  const hsl = {}; new THREE.Color(look.ground).getHSL(hsl);
  const green = hsl.h > 0.17 && hsl.h < 0.45 && hsl.s > 0.2, dry = !green && hsl.h > 0.08 && hsl.h < 0.17 && hsl.l > 0.5;
  if (!green && !dry) return;
  const gy = grp.userData.groundY, base = new THREE.Color(look.ground);
  const I = new Inst(tuftGeo(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), Q.high ? 2600 : 900);
  const step = Q.high ? 2 : 4;
  for (let i = 0; i < T.N; i += step) {
    if (Math.abs(T.y[i] - gy) > 1.2) continue;   // 高架橋旁邊不放
    for (const s of [1, -1]) {
      if (rnd() < 0.35) continue;
      const d = s * (T.wall + 0.8 + Math.pow(rnd(), 1.6) * 16), x = T.x[i] + T.nx[i] * d, z = T.z[i] + T.nz[i] * d;
      if (!farFromTrack(T, x, z, 0.4)) continue;
      const c = base.clone().offsetHSL((rnd() - 0.5) * 0.04, green ? 0.05 : -0.1, green ? -0.08 - rnd() * 0.12 : -0.18 - rnd() * 0.1);
      const sc = 0.35 + rnd() * 0.45;
      I.add(x, gy, z, sc, sc * (green ? 1.3 : 1.6), sc, rnd() * TAU, '#' + c.getHexString());
    }
  }
  I.m.userData.dyn = true; I.done(grp);
}
function addGround(grp, B, look, y) {
  if (!look.ground) return;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: noiseTex(look.ground, 0.1) }));
  const S = B.r * 2 + 700; g.scale.set(S, 1, S); g.position.set(B.cx, y == null ? -0.5 : y, B.cz); grp.userData.groundY = g.position.y;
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
function lanternInst(max, glow) { const I = new Inst(G.sphereLo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), max); I.glow = glow == null ? 1 : glow; return I; }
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

// ───────────────────────── 遠景：天際線 / 山 / 沙丘…（畫在一圈布幕上，跟著鏡頭走） ─────────────────────────
function backdropTex(kind, cols, night) {
  return canvasTex(2048, 256, (g, w, h) => {
    const R = C.rng(kind.length * 977 + cols[0].length);
    const ridge = (base, amp, rough, col, step) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      let y = base, v = 0;
      for (let x = 0; x <= w; x += step) { v += (R() - 0.5) * rough; v *= 0.92; y = base - amp * (0.5 + 0.5 * Math.sin(x / w * TAU * 3 + base)) - v * amp * 0.4; g.lineTo(x, Math.max(10, y)); }
      g.lineTo(w, h); g.fill();
    };
    if (kind === 'mountains' || kind === 'forest') {
      ridge(150, 90, 3, cols[0], 16); ridge(200, 70, 4, cols[1], 12);
      if (kind === 'forest') { g.fillStyle = cols[2] || cols[1]; for (let x = 0; x < w; x += 9) { const hh = 18 + R() * 26, y = 215 + R() * 20; g.beginPath(); g.moveTo(x, y - hh); g.lineTo(x - 7, y); g.lineTo(x + 7, y); g.fill(); } g.fillRect(0, 225, w, h); }
    } else if (kind === 'city') {
      for (const [layer, top, col] of [[0, 90, cols[0]], [1, 140, cols[1]]]) {
        for (let x = 0; x < w;) {
          const bw = 30 + R() * 70, bh = (layer ? 40 : 70) + R() * (layer ? 90 : 130), y = h - bh - (layer ? 0 : 20);
          g.fillStyle = col; g.fillRect(x, y, bw, h - y);
          if (R() < 0.3) g.fillRect(x + bw / 2 - 2, y - 20, 4, 20);
          if (night) for (let wy = y + 8; wy < h - 10; wy += 12) for (let wx = x + 5; wx < x + bw - 6; wx += 10) if (R() < 0.35) { g.fillStyle = R() < 0.5 ? '#ffe08a' : '#ffd0a0'; g.fillRect(wx, wy, 5, 6); }
          g.fillStyle = col; x += bw + R() * 6; void top;
        }
      }
    } else if (kind === 'dunes') {
      for (const [base, amp, col] of [[170, 60, cols[0]], [215, 40, cols[1]]]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, base - amp * Math.abs(Math.sin(x / 260 + base))); g.lineTo(w, h); g.fill(); }
      g.fillStyle = cols[2] || cols[1]; for (let k = 0; k < 6; k++) { const x = R() * w, bw = 60 + R() * 90, bh = 50 + R() * 50; g.fillRect(x, 200 - bh, bw, bh + 60); g.fillRect(x - 10, 200 - bh, bw + 20, 10); }
    } else if (kind === 'candy') {
      ridge(190, 50, 2, cols[0], 16);
      for (let k = 0; k < 26; k++) {
        const x = R() * w, t = R();
        if (t < 0.4) { g.fillStyle = '#fff'; g.fillRect(x - 3, 120, 6, 110); g.fillStyle = ['#ff6fa8', '#ffd43b', '#74c0fc', '#b197fc'][k % 4]; g.beginPath(); g.arc(x, 110, 26 + R() * 14, 0, TAU); g.fill(); }
        else if (t < 0.75) { g.fillStyle = '#e8a87c'; g.beginPath(); g.moveTo(x - 30, 230); g.lineTo(x + 30, 230); g.lineTo(x + 38, 175); g.lineTo(x - 38, 175); g.fill(); g.fillStyle = ['#ffc9de', '#fff3bf', '#d0bfff'][k % 3]; g.beginPath(); g.arc(x, 170, 40, Math.PI, 0); g.fill(); g.fillStyle = '#ff4d5e'; g.beginPath(); g.arc(x, 128, 9, 0, TAU); g.fill(); }
        else { g.fillStyle = cols[1]; g.beginPath(); g.moveTo(x, 70); g.lineTo(x - 26, 230); g.lineTo(x + 26, 230); g.fill(); }
      }
      g.fillStyle = cols[1]; g.fillRect(0, 225, w, h);
    }
  });
}
function cloudRingTex(col) {
  return canvasTex(2048, 256, (g, w, h) => {
    const R = C.rng(7);
    for (let k = 0; k < 60; k++) { const x = R() * w, y = 70 + R() * 120, r = 30 + R() * 60; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.7, 0, 0, TAU); g.fill(); }
  });
}
function ringMesh(radius, h, y, tex, rep) {
  tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(rep, 1);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 64, 1, true), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.position.y = y + h / 2; return m;
}
let _glowT;
function glowTex() { if (_glowT) return _glowT; _glowT = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }); return _glowT; }
// 很多發光點：依大小分兩組，各一個 Points
function buildGlow(S) {
  if (!GLOW.length) return;
  const groups = {};
  for (let i = 0; i < GLOW.length; i += 5) { const sz = GLOW[i + 4] > 2.5 ? 'b' : 's'; (groups[sz] = groups[sz] || []).push(i); }
  for (const key in groups) {
    const ids = groups[key], pos = new Float32Array(ids.length * 3), col = new Float32Array(ids.length * 3), c = new THREE.Color();
    ids.forEach((i, n) => { pos.set([GLOW[i], GLOW[i + 1], GLOW[i + 2]], n * 3); c.set(GLOW[i + 3]); col.set([c.r, c.g, c.b], n * 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: key === 'b' ? 5 : 2.2, map: glowTex(), vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    S.add(p);
  }
  GLOW.length = 0;
}

// ───────────────────────── 16 個主題場景 ─────────────────────────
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
  // ───────────── 寶島盃 ─────────────
  taipei101(T, B, grp, look) {
    addGround(grp, B, { ground: '#2e2b3a' });
    stars(grp, 300, 900);
    // 101 大樓：8 節往外斜的方塊＋底座＋尖塔
    const sp = (look.spots && look.spots.tower) || [B.cx, B.cz];
    const tw = new THREE.Group(); tw.position.set(sp[0], -0.5, sp[1]); grp.add(tw);
    const wt = windowsTex(0.7, '#3f8f86'); wt.repeat.set(3, 2);
    const glass = new THREE.MeshLambertMaterial({ map: wt, emissive: '#2a6a60', emissiveMap: wt });
    tw.add(part(G.box, '#5a8f88', 34, 24, 34, 0, 12, 0, true));
    tw.add(part(new THREE.CylinderGeometry(13, 16, 22, 4, 1), '#4f8f86', 1, 1, 1, 0, 35, 0, true).rotateY(Math.PI / 4));
    for (let f = 0; f < 8; f++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(15, 11, 10, 4, 1), glass); seg.rotation.y = Math.PI / 4; seg.position.y = 51 + f * 10; tw.add(seg);
      tw.add(part(G.box, '#ffe08a', 21.5, 0.6, 21.5, 0, 46.2 + f * 10, 0, false, basic('#ffe08a')));
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) GLOW.push(sp[0] + a * 10.5, 46 + f * 10, sp[1] + b * 10.5, '#ffd76a', 6);
    }
    tw.add(part(new THREE.CylinderGeometry(6, 9, 12, 4, 1), '#4f8f86', 1, 1, 1, 0, 137, 0, true).rotateY(Math.PI / 4));
    tw.add(part(G.cylLo, '#d0d8e0', 1.2, 34, 1.2, 0, 160, 0));
    GLOW.push(sp[0], 178, sp[1], '#ff4d5e', 10);
    const banT = textTex('🎆 新年快樂 🎆', { bg: '#c2367e', border: '#ffd43b', size: 66, stroke: '#5a0a30' });
    for (const z of [17.2, -17.2]) { const ban = new THREE.Mesh(new THREE.PlaneGeometry(30, 7), new THREE.MeshBasicMaterial({ map: banT, side: THREE.DoubleSide })); ban.position.set(0, 16, z); tw.add(ban); }
    // 高架橋的橋墩
    for (let i = 0; i < T.N; i += 18) {
      if (T.y[i] < 2.5) continue;
      let under = false; for (let j = 0; j < T.N; j += 2) if (T.y[j] < T.y[i] - 3 && Math.hypot(T.x[j] - T.x[i], T.z[j] - T.z[i]) < T.wall + 5) { under = true; break; }
      if (!under) { const pl = part(G.box, '#6b6878', 3, T.y[i] + 0.5, 6, T.x[i], (T.y[i] - 0.5) / 2 - 0.4, T.z[i], true); pl.rotation.y = -Math.atan2(T.tz[i], T.tx[i]); grp.add(pl); }
    }
    // 路燈
    const lamp = lanternInst(200, 1.3);
    along(T, 22, 1.2, (x, y, z) => { grp.add(part(G.cylLo, '#556', 0.12, 6, 0.12, x, y + 3, z)); lamp.add(x, y + 6.2, z, 0.35, 0.35, 0.35, 0, '#ffe7b0'); }, [1, -1]);
    lamp.done(grp);
    // 大樓＋霓虹招牌
    const neon = ['喵～', '跨年', '新年快樂', '夜貓子', '珍奶', '雞排', '倒數', '喵喵銀行', '貓咪電影院', '魚乾', '貓旅館'].map((t, i) => textTex(t, { bg: ['#ff2d95', '#1e90ff', '#9b5de5', '#00bbf9', '#f15bb5', '#fee440'][i % 6], color: i % 6 === 5 ? '#3a1a00' : '#fff', border: '#ffffff', size: 64, w: 384, h: 128 }));
    along(T, 24, 12, (x, y, z, ang) => {
      const h = 18 + rnd() * 40, w = 12 + rnd() * 8;
      building(grp, x, -0.5, z, w, h, 10, pick(['#3a3466', '#2f2a55', '#46406e', '#2a3a5a']), 0.6, -ang);
      if (rnd() < 0.6) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.3), new THREE.MeshBasicMaterial({ map: pick(neon), side: THREE.DoubleSide })); sg.position.set(x, 6 + rnd() * (h - 10), z); sg.rotation.y = -ang + Math.PI / 2; grp.add(sg); GLOW.push(x, sg.position.y, z, '#ff9ad5', 7); }
    }, [1, -1], 10);
    scatter(T, 40, B, 30, (x, z) => building(grp, x, -0.5, z, 14 + rnd() * 10, 20 + rnd() * 50, 14 + rnd() * 8, pick(['#2a2550', '#352f60']), 0.55, rnd() * 3), 160);
    // 看煙火的貓咪（拿螢光棒）
    const cb = new Inst(G.sphereLo, toon('#ffffff'), 300), stick = new Inst(G.cylLo, basic('#ffffff'), 150); stick.glow = 0.5;
    along(T, 6, 2, (x, y, z, ang, s, i) => {
      if (i > T.N * 0.15 && i < T.N * 0.85) return;
      const c = pick(['#ffa94d', '#383846', '#ffffff', '#c08a5a', '#ffd166']);
      cb.add(x, y + 0.5, z, 0.5, 0.6, 0.5, 0, c); cb.add(x, y + 1.3, z, 0.42, 0.38, 0.42, 0, c);
      stick.add(x + 0.3, y + 1.9, z, 0.05, 0.6, 0.05, 0, pick(['#ff5fa2', '#4dabf7', '#69db7c', '#ffd43b']));
    }, [1, -1], 4);
    cb.done(grp); stick.done(grp);
  },
  kenting(T, B, grp) {
    addGround(grp, B, { ground: '#f3dca2' });
    // 海與浪花
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3200, 1300).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#2fb5e0', emissive: '#0a3a60', shininess: 100, specular: '#ffffff' }));
    sea.position.set(B.cx, -0.38, B.z0 - 690); grp.add(sea); grp.userData.water = sea;
    const shallow = new THREE.Mesh(new THREE.PlaneGeometry(3200, 30).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#7fe0e8', transparent: true, opacity: 0.85 }));
    shallow.position.set(B.cx, -0.36, B.z0 - 55); grp.add(shallow);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(3200, 2.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }));
    foam.position.set(B.cx, -0.33, B.z0 - 40); foam.userData.dyn = true; grp.add(foam);
    (grp.userData.anim = grp.userData.anim || []).push((dt, t) => { foam.position.z = B.z0 - 40 - Math.sin(t * 0.8) * 3; foam.material.opacity = 0.6 + Math.sin(t * 0.8) * 0.3; });
    // 椰子樹（彎彎的樹幹＋葉子＋椰子）
    const trunk = new Inst(G.cylLo, toon('#a0703e'), 900), frond = new Inst(G.sphereXs, toon('#3fae4a'), 1300), nut = new Inst(G.sphereXs, toon('#6b4a2a'), 500);
    const palm = (x, y, z, s) => {
      const lean = rnd() * TAU, lx = Math.cos(lean), lz = Math.sin(lean);
      for (let k = 0; k < 6; k++) { const b = k * k * 0.06 * s; trunk.add(x + lx * b, y + (k + 0.5) * 1.2 * s, z + lz * b, 0.32 * s * (1 - k * 0.06), 1.3 * s, 0.32 * s * (1 - k * 0.06), 0, k % 2 ? '#a0703e' : '#8a5e32'); }
      const tx = x + lx * 2.2 * s, ty = y + 7.3 * s, tz = z + lz * 2.2 * s;
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; frond.add(tx + Math.cos(a) * 1.9 * s, ty - 0.35 * s, tz + Math.sin(a) * 1.9 * s, 2.2 * s, 0.22 * s, 0.55 * s, -a, k % 2 ? '#3fae4a' : '#2f9a3f'); }
      for (let k = 0; k < 3; k++) nut.add(tx + Math.cos(k * 2) * 0.4 * s, ty - 0.6 * s, tz + Math.sin(k * 2) * 0.4 * s, 0.3 * s);
    };
    along(T, 18, 4, (x, y, z) => palm(x, y - 0.5, z, 0.9 + rnd() * 0.4), [1, -1], 10);
    scatter(T, 40, B, 14, (x, z) => { if (z > B.z0 - 30) palm(x, -0.5, z, 1 + rnd() * 0.5); }, 100);
    trunk.done(grp); frond.done(grp); nut.done(grp);
    // 海灘傘、毛巾、衝浪板、海灘球
    const cols = ['#ff6b6b', '#ffd43b', '#4dabf7', '#ff922b', '#69db7c', '#f783ac'];
    const umbT = cols.map(c => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: canvasTex(64, 64, (g) => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#ffffff' : c; g.beginPath(); g.moveTo(32, 32); g.arc(32, 32, 32, k * TAU / 8, (k + 1) * TAU / 8); g.fill(); } }) }));
    along(T, 26, 7, (x, y, z, ang) => {
      const r = rnd();
      if (r < 0.5) {
        const u = new THREE.Group(); u.position.set(x, y - 0.5, z); grp.add(u);
        u.add(part(G.cylLo, '#e9ecef', 0.07, 3.2, 0.07, 0, 1.6, 0));
        const top = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.9, 16, 1, true), pick(umbT)); top.position.y = 3.1; u.add(top);
        const tw = part(G.box, pick(cols), 1.6, 0.05, 0.8, 1.5, 0.03, 0.4); tw.rotation.y = rnd(); u.add(tw);
      } else if (r < 0.8) { for (let k = 0; k < 3; k++) { const b = part(G.capsule, pick(cols), 0.28, 1.6, 0.1, x + Math.cos(ang) * k * 0.9, y + 0.7, z + Math.sin(ang) * k * 0.9, true); b.rotation.y = -ang; b.rotation.x = 0.1; grp.add(b); } }
      else grp.add(part(G.sphere, '#ffffff', 0.5, 0.5, 0.5, x, y + 0.0, z, true));
    }, [1, -1], 6);
    // 衝浪板跳台兩邊的衝浪板
    for (const J of T.jumps) for (const s of [1, -1]) { const p = edge(T, J.i, s * (T.half + 0.6)); const b = part(G.capsule, pick(cols), 0.35, 2.2, 0.12, p[0], p[1] + 1.4, p[2], true); b.rotation.y = -Math.atan2(T.tz[J.i], T.tx[J.i]); grp.add(b); }
    // 燈塔
    const lh = new THREE.Group(); lh.position.set(B.x1 + 40, -0.5, B.z0 - 30); grp.add(lh);
    lh.add(part(G.sphere, '#8a7a6a', 14, 5, 12, 0, 0, 0, true));
    lh.add(part(new THREE.CylinderGeometry(3, 4.2, 26, 16), '#ffffff', 1, 1, 1, 0, 16, 0, true));
    for (const y of [9, 17]) lh.add(part(new THREE.CylinderGeometry(3.6, 3.8, 1.6, 16), '#ff6b6b', 1, 1, 1, 0, y, 0));
    lh.add(part(new THREE.CylinderGeometry(2.4, 2.4, 3, 12), '#333344', 1, 1, 1, 0, 30.5, 0, true));
    lh.add(part(G.sphere, '#fff6c0', 1.6, 1.6, 1.6, 0, 30.5, 0, false, basic('#fff6c0')));
    lh.add(part(new THREE.ConeGeometry(3, 2.4, 12), '#ff6b6b', 1, 1, 1, 0, 33.2, 0, true));
    GLOW.push(B.x1 + 40, 30, B.z0 - 30, '#fff3b0', 14);
    // 遠方的帆船
    for (let k = 0; k < 6; k++) {
      const b = new THREE.Group(); b.position.set(B.cx - 300 + k * 130 + rnd() * 40, -0.3, B.z0 - 140 - rnd() * 260); grp.add(b);
      const hull = part(G.capsule, '#ffffff', 1.4, 5, 1.4, 0, 0.6, 0, true); hull.rotation.z = Math.PI / 2; b.add(hull);
      b.add(part(G.cylLo, '#6b4a2a', 0.12, 8, 0.12, 0, 4.6, 0));
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6.5, 3, 1), toon(pick(cols))); sail.position.set(0.9, 5, 0); sail.scale.z = 0.1; b.add(sail);
      b.userData.dyn = true; grp.userData.boats = (grp.userData.boats || []).concat(b);
    }
  },
  sunmoon(T, B, grp) {
    addGround(grp, B, { ground: '#5fae5a' });
    // 湖：用賽道內側的邊緣做成一個多邊形
    let ksum = 0; for (let i = 0; i < T.N; i++) ksum += T.k[i];
    const inner = Math.sign(ksum) || 1, shape = new THREE.Shape();
    for (let i = 0; i < T.N; i += 4) { const p = edge(T, i, inner * (T.wall + 4)); i ? shape.lineTo(p[0], -p[2]) : shape.moveTo(p[0], -p[2]); }
    const lake = new THREE.Mesh(new THREE.ShapeGeometry(shape, 2).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#3aa0b8', emissive: '#0a3a48', shininess: 90, specular: '#e0ffff' }));
    lake.position.y = -0.32; grp.add(lake); grp.userData.water = lake;
    // 湖中小島
    let cx = 0, cz = 0, n = 0; for (let i = 0; i < T.N; i += 4) { const p = edge(T, i, inner * (T.wall + 4)); cx += p[0]; cz += p[2]; n++; } cx /= n; cz /= n;
    if (farFromTrack(T, cx, cz, 14)) {
      grp.add(part(G.sphere, '#6ab04c', 9, 2.2, 7, cx, -0.6, cz, true));
      grp.add(part(G.cylLo, '#7a4a32', 0.5, 6, 0.5, cx, 3, cz)); grp.add(part(G.sphere, '#3f8f3f', 3.5, 3, 3.5, cx, 7, cz, true));
    }
    // 湖上的小船（繞圈）
    const boats = [];
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Group(); b.userData = { dyn: true, a: k * TAU / 4, r: 18 + k * 9 }; grp.add(b); boats.push(b);
      const hull = part(G.capsule, pick(['#ff6b6b', '#ffffff', '#ffd43b']), 1.1, 3.6, 1.1, 0, 0.4, 0, true); hull.rotation.z = Math.PI / 2; b.add(hull);
      b.add(part(G.box, '#ffffff', 1.6, 1.2, 1.4, -0.4, 1.4, 0, true)); b.add(part(G.box, '#4dabf7', 2, 0.15, 1.8, -0.4, 2.1, 0));
    }
    (grp.userData.anim = grp.userData.anim || []).push((dt, t) => boats.forEach((b, k) => { const d = b.userData; d.a += dt * 0.05 * (k % 2 ? 1 : -1); b.position.set(cx + Math.cos(d.a) * d.r, -0.25 + Math.sin(t * 1.5 + k) * 0.08, cz + Math.sin(d.a) * d.r); b.rotation.y = -d.a + (k % 2 ? 0 : Math.PI); }));
    mountains(grp, B, 16, '#3f7a52', 170, 120);
    // 樹林
    const TI = treeInst(260, '#7a4a32', '#3f8f3f');
    along(T, 12, 4, (x, y, z, ang, s) => { if (s === inner) return; addTree(TI, x, y - 0.5, z, 0.9 + rnd() * 0.6, pick(['#3f8f3f', '#4c9a3c', '#2f7a3a', '#5aa84a'])); }, [1, -1], 12);
    scatter(T, 80, B, 16, (x, z) => { if (!pointInShape(shape, x, -z)) addTree(TI, x, -0.5, z, 1 + rnd() * 0.8, pick(['#3f8f3f', '#2f7a3a', '#4c9a3c'])); }, 150);
    TI.t.done(grp); TI.l.done(grp);
    // 寶塔（湖邊山坡上）
    const pa = new THREE.Group(); pa.position.set(B.x1 + 45, -0.5, B.cz); grp.add(pa);
    pa.add(part(G.sphere, '#4f9a4a', 22, 8, 22, 0, -1, 0, true));
    for (let f = 0; f < 9; f++) {
      const r = 4.2 - f * 0.3, y = 6 + f * 3.4;
      pa.add(part(new THREE.CylinderGeometry(r, r, 2.6, 8), '#f1e3c8', 1, 1, 1, 0, y, 0, true));
      pa.add(part(new THREE.CylinderGeometry(r * 0.6, r + 1.4, 0.9, 8), '#c0392b', 1, 1, 1, 0, y + 1.7, 0, true));
    }
    pa.add(part(G.cone3, '#ffd43b', 0.6, 4, 0.6, 0, 38, 0));
  },
  alishan(T, B, grp) {
    addGround(grp, B, { ground: '#4f7a44' });
    // 杉木林（一層一層的圓錐）
    const cone = new Inst(new THREE.ConeGeometry(1, 1, 7), toon('#2f6b3a'), 1600), tr = new Inst(G.cylLo, toon('#6b4a32'), 600);
    const cedar = (x, y, z, s) => { tr.add(x, y + 1.5 * s, z, 0.3 * s, 3 * s, 0.3 * s); for (let k = 0; k < 3; k++) cone.add(x, y + (3 + k * 2.2) * s, z, (2.6 - k * 0.6) * s, 3.2 * s, (2.6 - k * 0.6) * s, rnd() * 3, pick(['#2f6b3a', '#3a7a42', '#275e34'])); };
    along(T, 7, 3, (x, y, z) => cedar(x, y - 0.5, z, 0.9 + rnd() * 0.7), [1, -1], 14);
    scatter(T, 160, B, 14, (x, z) => cedar(x, -0.5, z, 1.2 + rnd()), 180);
    cone.done(grp); tr.done(grp);
    // 神木
    scatter(T, 7, B, 24, (x, z) => {
      const h = 34 + rnd() * 14;
      grp.add(part(new THREE.CylinderGeometry(2.6, 3.8, h, 12), '#7a5236', 1, 1, 1, x, h / 2 - 0.5, z, true));
      for (let k = 0; k < 5; k++) grp.add(part(G.sphere, pick(['#3f7a42', '#336e3a']), 7 + rnd() * 3, 5, 7 + rnd() * 3, x + (rnd() - 0.5) * 8, h - 2 + k * 2, z + (rnd() - 0.5) * 8, true));
    }, 60);
    // 雲海（遠處低低的雲）
    const puff = new Inst(G.sphereLo, toon('#ffffff'), 500);
    for (let k = 0; k < 160; k++) { const a = rnd() * TAU, r = B.r + 70 + rnd() * 320, x = B.cx + Math.cos(a) * r, z = B.cz + Math.sin(a) * r; puff.add(x, 2 + rnd() * 8, z, 14 + rnd() * 14, 5 + rnd() * 4, 14 + rnd() * 14, 0, pick(['#ffffff', '#f1f5f8', '#e8eef2'])); }
    puff.done(grp);
    // 小火車鐵道：從賽道高架處的橋下穿過
    let ic = -1, best = 0;
    for (let i = 0; i < T.N; i += 2) { if (T.y[i] > best && Math.abs(T.k[i]) < 0.012) { best = T.y[i]; ic = i; } }
    if (ic >= 0 && best >= 8) {
      const ta = Math.atan2(T.tz[ic], T.tx[ic]) + Math.PI / 2 * 0.85, dx = Math.cos(ta), dz = Math.sin(ta);
      const ok = (x, z) => { for (let i = 0; i < T.N; i += 3) if (T.y[i] < 6 && Math.hypot(x - T.x[i], z - T.z[i]) < T.wall + 5) return false; for (const Cu of T.cuts) for (let j = 0; j < Cu.n; j += 3) if (Math.hypot(x - Cu.x[j], z - Cu.z[j]) < Cu.half + 5) return false; return true; };
      let a = 0, b = 0; while (a < 220 && ok(T.x[ic] - dx * (a + 2), T.z[ic] - dz * (a + 2))) a += 2; while (b < 220 && ok(T.x[ic] + dx * (b + 2), T.z[ic] + dz * (b + 2))) b += 2;
      const x0 = T.x[ic] - dx * a, z0 = T.z[ic] - dz * a, len = a + b;
      for (const s of [-0.7, 0.7]) { const r = part(G.box, '#8a8f99', len, 0.15, 0.12, x0 + dx * len / 2 - dz * s, -0.25, z0 + dz * len / 2 + dx * s); r.rotation.y = -ta; grp.add(r); }
      const sl = new Inst(G.box, toon('#6b4a32'), 300); for (let u = 0; u < len; u += 1.6) sl.add(x0 + dx * u, -0.4, z0 + dz * u, 0.4, 0.15, 2.2, -ta); sl.done(grp);
      // 橋墩
      const tang = -Math.atan2(T.tz[ic], T.tx[ic]);
      for (const s of [-1, 1]) { const pb = part(G.box, '#8a8070', 3, T.y[ic], T.wall * 2 + 2, T.x[ic] + dx * s * 4.5, T.y[ic] / 2 - 0.5, T.z[ic] + dz * s * 4.5, true); pb.rotation.y = tang; grp.add(pb); }
      // 紅色小火車
      const train = new THREE.Group(); train.userData.dyn = true; grp.add(train);
      const car = (x, col, loco) => {
        train.add(part(G.box, col, 5, 2.4, 2.2, x, 1.6, 0, true)); train.add(part(G.box, '#f1e3c8', 4.6, 0.7, 2.25, x, 2.1, 0)); train.add(part(G.box, '#3a3a44', 5.2, 0.3, 2.4, x, 3, 0, true));
        for (const wx of [-1.6, 1.6]) for (const s of [-1, 1]) { const w = part(G.cyl, '#222', 0.45, 0.2, 0.45, x + wx, 0.45, s * 1.05); w.rotation.x = Math.PI / 2; train.add(w); }
        if (loco) { train.add(part(G.cylLo, '#333', 0.35, 1.4, 0.35, x + 1.6, 3.6, 0)); train.add(part(G.sphereLo, '#fff6c0', 0.3, 0.3, 0.3, x + 2.6, 1.8, 0, false, basic('#fff6c0'))); }
      };
      car(0, '#c0392b', true); car(-5.6, '#c0392b'); car(-11.2, '#a83224');
      let u = 0, dir = 1;
      (grp.userData.anim = grp.userData.anim || []).push((dt) => { u += dir * dt * 9; if (u > len + 20) dir = -1; if (u < -20) dir = 1; const p = Math.max(0, Math.min(len, u)); train.position.set(x0 + dx * p, -0.45, z0 + dz * p); train.rotation.y = -ta + (dir > 0 ? 0 : Math.PI); train.visible = u > 0 && u < len; });
    }
    // 車站牌子
    const st = new THREE.Group(); const p = edge(T, 30, T.wall + 3); st.position.set(p[0], p[1] - 0.5, p[2]); st.rotation.y = -Math.atan2(T.tz[30], T.tx[30]) + Math.PI / 2; grp.add(st);
    for (const s of [-1.6, 1.6]) st.add(part(G.cylLo, '#6b4a32', 0.15, 3, 0.15, s, 1.5, 0));
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.3), new THREE.MeshBasicMaterial({ map: textTex('阿里山 ⛰️', { bg: '#ffffff', color: '#2a3a2a', border: '#2f6b3a', size: 70, w: 384, h: 128 }), side: THREE.DoubleSide })); sg.position.y = 3.2; st.add(sg);
  },
  // ───────────── 喵星盃 ─────────────
  dessert(T, B, grp) {
    addGround(grp, B, { ground: '#ffd1e3' });
    const sprinkle = new Inst(G.box, toon('#ffffff'), 1500);
    for (let k = 0; k < 1500; k++) { const x = B.x0 - 40 + rnd() * (B.x1 - B.x0 + 80), z = B.z0 - 40 + rnd() * (B.z1 - B.z0 + 80); if (farFromTrack(T, x, z, 0.5)) sprinkle.add(x, -0.45, z, 0.5, 0.1, 0.15, rnd() * 3, pick(['#ff6b6b', '#ffd43b', '#4dabf7', '#69db7c', '#ffffff', '#b197fc'])); }
    sprinkle.done(grp);
    const swirl = c => canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = c; g.lineWidth = 14; g.beginPath(); for (let a = 0; a < 18; a += 0.1) { const r = a * 3.4; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); });
    const lolMats = ['#ff4d8d', '#4dabf7', '#9775fa', '#ff922b'].map(c => new THREE.MeshLambertMaterial({ map: swirl(c) }));
    const wrapTex = canvasTex(64, 32, (g, w, h) => { for (let x = 0; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? '#ffffff' : '#ff9cc8'; g.fillRect(x, 0, 8, h); } }, true); wrapTex.repeat.set(4, 1);
    const wrapT = new THREE.MeshLambertMaterial({ map: wrapTex });
    along(T, 15, 4, (x, y, z, ang) => {
      const r = rnd();
      if (r < 0.3) {   // 棒棒糖
        grp.add(part(G.cylLo, '#ffffff', 0.25, 6, 0.25, x, y + 2.5, z));
        const c = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 0.5, 24), [toon('#ffffff'), pick(lolMats), pick(lolMats)]); c.rotation.order = 'YXZ'; c.rotation.y = -ang; c.rotation.x = Math.PI / 2; c.position.set(x, y + 6.2, z); grp.add(c);
      } else if (r < 0.6) {   // 杯子蛋糕
        const cg = new THREE.Group(); cg.position.set(x, y - 0.5, z); grp.add(cg);
        const s = 1.4 + rnd() * 1.2;
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(2 * s, 1.6 * s, 2 * s, 16, 1), wrapT); cup.position.y = s; cg.add(cup);
        cg.add(part(G.sphere, pick(['#fff0f6', '#ffe3ec', '#fff3bf', '#d3f9d8', '#e5dbff']), 2.2 * s, 1.4 * s, 2.2 * s, 0, 2.3 * s, 0, true));
        cg.add(part(G.sphere, '#ffc9de', 1.5 * s, 1.1 * s, 1.5 * s, 0, 3.2 * s, 0, true));
        cg.add(part(G.sphere, '#e03131', 0.45 * s, 0.45 * s, 0.45 * s, 0, 4.3 * s, 0, true));
      } else if (r < 0.8) {   // 甜甜圈（立著）
        const dg = new THREE.Group(); dg.position.set(x, y + 2.7, z); dg.rotation.y = -ang; grp.add(dg);
        dg.add(part(new THREE.TorusGeometry(2.2, 1, 12, 24), '#d9a066', 1, 1, 1, 0, 0, 0, true));
        dg.add(part(new THREE.TorusGeometry(2.2, 0.85, 10, 24), pick(['#ff8fc8', '#7a4a3a', '#fff3bf', '#b2f2bb']), 1, 1, 0.6, 0, 0, 0.45));
      } else {   // 冰淇淋
        const cn = part(new THREE.ConeGeometry(1.3, 4, 12), '#e8a87c', 1, 1, 1, x, y + 1.5, z, true); cn.rotation.x = Math.PI; grp.add(cn);
        for (let k = 0; k < 2; k++) grp.add(part(G.sphere, pick(['#fff0f6', '#ffd8a8', '#d0bfff', '#c3fae8']), 1.5, 1.3, 1.5, x, y + 4 + k * 1.9, z, true));
      }
    }, [1, -1], 6);
    // 遠處的大蛋糕
    scatter(T, 9, B, 30, (x, z) => {
      const s = 6 + rnd() * 6, cols = pick([['#ffc9de', '#ffffff'], ['#7a4a3a', '#fff3bf'], ['#d0bfff', '#ffffff'], ['#ffe066', '#ff8fc8']]);
      for (let f = 0; f < 3; f++) { const r = s * (1 - f * 0.25), y = f * s * 0.7; grp.add(part(new THREE.CylinderGeometry(r, r, s * 0.7, 24), cols[0], 1, 1, 1, x, y + s * 0.35 - 0.5, z, true)); grp.add(part(new THREE.CylinderGeometry(r * 1.03, r * 1.03, s * 0.12, 24), cols[1], 1, 1, 1, x, y + s * 0.68 - 0.5, z)); }
      grp.add(part(G.sphere, '#e03131', s * 0.25, s * 0.25, s * 0.25, x, s * 2.15 - 0.5, z, true));
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; grp.add(part(G.cylLo, pick(['#ffffff', '#ff8fc8', '#74c0fc']), 0.25, 2.2, 0.25, x + Math.cos(a) * s * 0.3, s * 2.3, z + Math.sin(a) * s * 0.3)); GLOW.push(x + Math.cos(a) * s * 0.3, s * 2.3 + 1.4, z + Math.sin(a) * s * 0.3, '#ffd76a', 3); }
    }, 120);
    // 拐杖糖柱子
    const caneM = new THREE.MeshLambertMaterial({ map: stripeTex('#e03131', '#ffffff') }); caneM.map.repeat.set(1, 6);
    for (const f of [0.25, 0.5, 0.75]) { const i = T.at(f); for (const s of [1, -1]) { const p = edge(T, i, s * (T.wall + 1)); const cc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 9, 10), caneM); cc.position.set(p[0], p[1] + 4, p[2]); grp.add(cc); grp.add(part(G.sphere, '#e03131', 0.7, 0.7, 0.7, p[0], p[1] + 8.8, p[2], true)); } }
  },
  desert(T, B, grp) {
    addGround(grp, B, { ground: '#e8c07a' });
    const corr = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#c8955a'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { g.fillStyle = (y / 8) % 2 ? '#b5824a' : '#d4a368'; g.fillRect(0, y, w, 4); } }, true);
    const cardM = new THREE.MeshLambertMaterial({ map: corr });
    // 紙箱台地（貓抓板）
    scatter(T, 18, B, 22, (x, z) => { const w = 16 + rnd() * 20, h = 6 + rnd() * 14, d = w * (0.6 + rnd() * 0.5), ry = rnd() * 3; const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cardM); m.position.set(x, h / 2 - 0.5, z); m.rotation.y = ry; grp.add(m); const top = part(G.box, '#a8743f', w + 0.4, 0.6, d + 0.4, x, h - 0.3, z, true); top.rotation.y = ry; grp.add(top); }, 150);
    // 紙箱金字塔
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + 0.5, r = B.r + 90 + k * 30, x = B.cx + Math.cos(a) * r, z = B.cz + Math.sin(a) * r;
      for (let f = 0; f < 5; f++) for (let ix = 0; ix < 5 - f; ix++) for (let iz = 0; iz < 5 - f; iz++) { const sz = 7; const m = new THREE.Mesh(G.box, shieldMat()); m.scale.set(sz, sz, sz); m.position.set(x + (ix - (4 - f) / 2) * sz, f * sz + sz / 2 - 0.5, z + (iz - (4 - f) / 2) * sz); grp.add(m); }
    }
    // 仙人掌（尖端是粉紅色肉球）
    const cact = new Inst(G.capsuleLo, toon('#4caf50'), 900), paw = new Inst(G.sphereXs, toon('#ff9fc4'), 900);
    const cactus = (x, y, z, s) => { cact.add(x, y + 2 * s, z, 0.55 * s, 1.6 * s, 0.55 * s); paw.add(x, y + 3.8 * s, z, 0.45 * s, 0.3 * s, 0.45 * s); for (const d of [-1, 1]) { if (rnd() < 0.7) { cact.add(x + d * 0.9 * s, y + 2.2 * s, z, 0.32 * s, 0.6 * s, 0.32 * s); paw.add(x + d * 0.9 * s, y + 2.9 * s, z, 0.3 * s, 0.2 * s, 0.3 * s); } } };
    along(T, 16, 4, (x, y, z) => cactus(x, y - 0.5, z, 0.9 + rnd() * 0.6), [1, -1], 14);
    scatter(T, 60, B, 12, (x, z) => cactus(x, -0.5, z, 1 + rnd() * 0.8), 120);
    cact.done(grp); paw.done(grp);
    // 沙丘
    const dune = new Inst(G.sphereLo, toon('#e8b86a'), 120);
    scatter(T, 60, B, 25, (x, z) => dune.add(x, -2, z, 14 + rnd() * 20, 4 + rnd() * 5, 10 + rnd() * 16, rnd() * 3, pick(['#e8b86a', '#deae60', '#f0c47a'])), 200);
    dune.done(grp);
    // 坐著的大貓雕像
    const st = new THREE.Group(); st.position.set(B.cx, -0.5, B.z1 + 70); st.rotation.y = Math.PI; grp.add(st);
    const sc = '#d9b27a';
    st.add(part(G.box, '#c49a62', 30, 4, 22, 0, 2, 0, true));
    st.add(part(G.sphere, sc, 8, 11, 7, 0, 14, 0, true)); st.add(part(G.sphere, sc, 6.5, 5.8, 6.5, 0, 27, 0, true));
    for (const s of [-1, 1]) { const e = part(G.cone3, sc, 2.6, 4.4, 2.6, s * 3.6, 32.5, 0, true); e.rotation.z = -s * 0.25; st.add(e); st.add(part(G.sphere, sc, 2.4, 2, 4, s * 4, 5, 5, true)); st.add(part(G.sphere, '#3a2a1a', 0.9, 1.2, 0.4, s * 2.3, 28, 6, false)); }
    const tail = part(G.capsule, sc, 1.3, 9, 1.3, 9, 5, -2, true); tail.rotation.z = Math.PI / 2.4; st.add(tail);
    // 綠洲
    const oz = [B.x0 - 30, B.cz];
    if (farFromTrack(T, oz[0], oz[1], 24)) {
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.4, 28), new THREE.MeshPhongMaterial({ color: '#3ab0d8', shininess: 90 })).translateX(oz[0]).translateY(-0.35).translateZ(oz[1]));
      const TI = treeInst(10, '#a0703e', '#3fae4a'); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; addTree(TI, oz[0] + Math.cos(a) * 19, -0.5, oz[1] + Math.sin(a) * 19, 1.3, '#3fae4a'); } TI.t.done(grp); TI.l.done(grp);
    }
    // 滾來滾去的毛線團
    const balls = [];
    for (let k = 0; k < 8; k++) { const m = mesh(G.sphere, new THREE.MeshToonMaterial({ map: yarnBallTex(), gradientMap: toonGrad }), true); const r = 1.2 + rnd(); m.scale.setScalar(r); m.userData = { dyn: true, a: rnd() * TAU, R: B.r + 30 + rnd() * 60, sp: 0.02 + rnd() * 0.03, r }; grp.add(m); balls.push(m); }
    (grp.userData.anim = grp.userData.anim || []).push((dt) => balls.forEach(b => { const d = b.userData; d.a += dt * d.sp; b.position.set(B.cx + Math.cos(d.a) * d.R, d.r - 0.5, B.cz + Math.sin(d.a) * d.R); b.rotation.z -= dt * d.sp * d.R / d.r; b.rotation.y = -d.a; }));
  },
  aquarium(T, B, grp) {
    addGround(grp, B, { ground: '#d8c89a' });
    // 玻璃隧道（半圓拱）＋金屬肋條
    const glassM = new THREE.MeshPhongMaterial({ color: '#bff0ff', transparent: true, opacity: 0.16, shininess: 120, specular: '#ffffff', side: THREE.DoubleSide, depthWrite: false });
    const arch = (n, X, Z, Y, NX, NZ, R, step) => {
      const pos = [], idx = [], SEG = 12; let rows = 0;
      for (let j = 0; j < n; j += step) { rows++; for (let a = 0; a <= SEG; a++) { const t = a / SEG * Math.PI, d = Math.cos(t) * R, h = Math.sin(t) * R * 0.75; pos.push(X[j] + NX[j] * d, Y[j] + h, Z[j] + NZ[j] * d); } }
      for (let r = 0; r < rows - 1; r++) for (let a = 0; a < SEG; a++) { const o = r * (SEG + 1) + a, q = o + SEG + 1; idx.push(o, q, o + 1, o + 1, q, q + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const loopArr = A => { const A2 = new Float32Array(A.length + 1); A2.set(A); A2[A.length] = A[0]; return A2; };
    const gT = new THREE.Mesh(arch(T.N + 1, loopArr(T.x), loopArr(T.z), loopArr(T.y), loopArr(T.nx), loopArr(T.nz), T.wall + 0.4, 2), glassM); gT.renderOrder = 3; gT.userData.dyn = true; grp.add(gT);
    for (const Cu of T.cuts) { const g = new THREE.Mesh(arch(Cu.n, Cu.x, Cu.z, Cu.y, Cu.nx, Cu.nz, Cu.half + 1, 2), glassM); g.renderOrder = 3; g.userData.dyn = true; grp.add(g); }
    const rib = new THREE.TorusGeometry(1, 0.035, 6, 20, Math.PI);
    for (let i = 0; i < T.N; i += 12) { if (T.cuts.some(Cu => Cu.gap.has(i))) continue; const r = new THREE.Mesh(rib, toon('#dfe9f0')); const R = T.wall + 0.4; r.scale.set(R, R * 0.75, R); r.position.set(T.x[i], T.y[i], T.z[i]); r.rotation.y = -Math.atan2(T.tz[i], T.tx[i]) + Math.PI / 2; grp.add(r); }
    // 珊瑚、石頭
    const coral = new Inst(G.capsuleLo, toon('#ff6b6b'), 900), rock = new Inst(G.sphereXs, toon('#7a8a9a'), 300);
    const coralAt = (x, y, z, s) => { const c = pick(['#ff6b6b', '#ff922b', '#f783ac', '#ffd43b', '#9775fa', '#63e6be']); for (let k = 0; k < 5; k++) coral.add(x + (rnd() - 0.5) * 2 * s, y + (0.8 + rnd()) * s, z + (rnd() - 0.5) * 2 * s, 0.3 * s, (0.6 + rnd() * 0.8) * s, 0.3 * s, 0, c); };
    along(T, 6, 2.5, (x, y, z) => { if (rnd() < 0.6) coralAt(x, y - 0.5, z, 0.8 + rnd() * 0.8); else rock.add(x, y - 0.4, z, 1 + rnd() * 1.6, 0.6 + rnd(), 1 + rnd() * 1.4, rnd() * 3, pick(['#7a8a9a', '#8a9aa8', '#6a7a8a'])); }, [1, -1], 14);
    scatter(T, 120, B, 6, (x, z) => coralAt(x, -0.5, z, 1 + rnd() * 1.5), 120);
    coral.done(grp); rock.done(grp);
    // 搖擺的海草（每格更新 InstancedMesh）
    const weed = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 1, 0.12).translate(0, 0.5, 0), toon('#2f9e44'), 260); weed.userData.dyn = true; weed.frustumCulled = false;
    const wp = []; scatter(T, 260, B, 4, (x, z) => wp.push([x, z, 3 + rnd() * 6, rnd() * TAU]), 100);
    weed.count = wp.length; grp.add(weed);
    // 魚群
    const fishI = new THREE.InstancedMesh(fishGeo, toon('#ffffff'), 140); fishI.userData.dyn = true; fishI.frustumCulled = false;
    const fs = []; for (let k = 0; k < 140; k++) { const sch = k % 7; fs.push({ a: rnd() * TAU, R: B.r * 0.4 + sch * 25 + rnd() * 10, h: 6 + sch * 3 + rnd() * 4, sp: (0.04 + sch * 0.006) * (sch % 2 ? 1 : -1), off: rnd() * 0.3, s: 1.2 + rnd() }); fishI.setColorAt(k, new THREE.Color(['#ffd43b', '#4dabf7', '#ff922b', '#f783ac', '#69db7c', '#ffffff', '#9775fa'][sch])); }
    grp.add(fishI);
    // 大鯨鯊
    const whale = new THREE.Group(); whale.userData.dyn = true; grp.add(whale);
    whale.add(part(G.sphere, '#3a5a8a', 10, 3.2, 3.5, 0, 0, 0, true)); whale.add(part(G.sphere, '#e8f0f8', 8, 1.6, 2.8, 1, -1.6, 0));
    const tl = part(G.cone3, '#3a5a8a', 3, 5, 0.6, -11, 0, 0, true); tl.rotation.z = Math.PI / 2; whale.add(tl);
    for (const s of [-1, 1]) { const fn = part(G.cone3, '#3a5a8a', 2.5, 4, 0.4, 1, -1.5, s * 3); fn.rotation.x = s * 1.2; whale.add(fn); }
    for (let k = 0; k < 24; k++) { const a = rnd() * Math.PI - Math.PI / 2, s = rnd() < 0.5 ? 1 : -1; whale.add(part(G.sphereLo, '#ffffff', 0.3, 0.3, 0.3, -6 + rnd() * 12, Math.sin(a) * 2.6 + 0.6, s * Math.cos(a) * 3.2, false, basic('#ffffff'))); }
    // 水面與光束
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(B.r * 4 + 800, B.r * 4 + 800).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7fd8ff', transparent: true, opacity: 0.5, fog: false })); surf.position.set(B.cx, 70, B.cz); grp.add(surf);
    for (let k = 0; k < 10; k++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(2, 9, 70, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#bfefff', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); r.position.set(B.cx + (rnd() - 0.5) * B.r * 2, 35, B.cz + (rnd() - 0.5) * B.r * 2); r.rotation.z = 0.2; r.userData.dyn = true; grp.add(r); }
    const o = new THREE.Object3D();
    (grp.userData.anim = grp.userData.anim || []).push((dt, t) => {
      wp.forEach((w, k) => { o.position.set(w[0], -0.5, w[1]); o.rotation.set(Math.sin(t * 1.3 + w[3]) * 0.25, w[3], Math.cos(t * 1.1 + w[3]) * 0.2); o.scale.set(1, w[2], 1); o.updateMatrix(); weed.setMatrixAt(k, o.matrix); });
      weed.instanceMatrix.needsUpdate = true;
      fs.forEach((f, k) => { f.a += dt * f.sp; const a = f.a + f.off; o.position.set(B.cx + Math.cos(a) * f.R, f.h + Math.sin(t * 2 + k) * 0.4, B.cz + Math.sin(a) * f.R); o.rotation.set(0, -a + (f.sp > 0 ? -Math.PI / 2 : Math.PI / 2), 0); o.scale.setScalar(f.s); o.updateMatrix(); fishI.setMatrixAt(k, o.matrix); });
      fishI.instanceMatrix.needsUpdate = true;
      const wa = t * 0.03; whale.position.set(B.cx + Math.cos(wa) * (B.r + 50), 22 + Math.sin(t * 0.3) * 3, B.cz + Math.sin(wa) * (B.r + 50)); whale.rotation.y = -wa - Math.PI / 2; tl.rotation.y = Math.sin(t * 2) * 0.3;
    });
  },
  spacestation(T, B, grp) {
    stars(grp, 1400, 1000);
    // 大行星與光環、月亮
    const pl = new THREE.Mesh(new THREE.SphereGeometry(160, 40, 28), new THREE.MeshLambertMaterial({ map: canvasTex(256, 128, (g, w, h) => { for (let y = 0; y < h; y += 4) { g.fillStyle = `hsl(${280 + Math.sin(y / 9) * 25},60%,${55 + Math.sin(y / 5) * 10}%)`; g.fillRect(0, y, w, 4); } }), fog: false, emissive: '#2a1a4a' }));
    pl.position.set(B.cx - 420, 60, B.cz - 620); pl.userData.dyn = true; grp.add(pl);
    const ring = new THREE.Mesh(new THREE.RingGeometry(200, 290, 64), new THREE.MeshBasicMaterial({ color: '#ffd6a8', transparent: true, opacity: 0.45, side: THREE.DoubleSide, fog: false })); ring.position.copy(pl.position); ring.rotation.x = 1.25; ring.rotation.y = 0.3; grp.add(ring);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshLambertMaterial({ color: '#d8dce8', fog: false, emissive: '#30303a' })); moon.position.set(B.cx + 520, 160, B.cz + 380); grp.add(moon);
    // 賽道下方的支架與燈
    const lamp = lanternInst(300, 1.2);
    for (let i = 0; i < T.N; i += 30) { const p = edge(T, i, 0); grp.add(part(G.cylLo, '#4a4a6a', 0.6, 6, 0.6, p[0], p[1] - 7, p[2], true)); lamp.add(p[0], p[1] - 10.2, p[2], 0.6, 0.6, 0.6, 0, pick(['#00e5ff', '#ff4dd2'])); }
    for (let i = 0; i < T.N; i += 10) for (const s of [1, -1]) { if (T.cuts.some(Cu => Cu.side === s && Cu.gap.has(i))) continue; const p = edge(T, i, s * (T.wall + 0.3), 1.2); lamp.add(p[0], p[1], p[2], 0.18, 0.18, 0.18, 0, s > 0 ? '#00e5ff' : '#ff4dd2'); }
    lamp.done(grp);
    // 太空站模組（圓筒＋太陽能板）
    scatter(T, 10, B, 26, (x, z) => {
      const y = 10 + rnd() * 30, m = new THREE.Group(); m.position.set(x, y, z); m.rotation.y = rnd() * 3; grp.add(m);
      const cyl = part(G.cyl, '#e9ecef', 4, 18, 4, 0, 0, 0, true); cyl.rotation.z = Math.PI / 2; m.add(cyl);
      for (const s of [-1, 1]) { const arm = part(G.cylLo, '#adb5bd', 0.3, 8, 0.3, 0, 0, s * 7); arm.rotation.x = Math.PI / 2; m.add(arm); m.add(part(G.box, '#3b5bdb', 10, 0.2, 6, 0, 0, s * 13, true)); }
      m.add(part(G.sphere, '#ffd43b', 2.5, 2.5, 2.5, 10, 0, 0, true)); GLOW.push(x, y, z, '#a5d8ff', 6);
    }, 110);
    // 會轉的貓頭環形太空站
    const st = new THREE.Group(); st.position.set(B.cx + 150, 70, B.cz - 260); st.userData.dyn = true; grp.add(st);
    st.add(part(new THREE.TorusGeometry(60, 6, 12, 48), '#dee2e6', 1, 1, 1, 0, 0, 0, true));
    for (let k = 0; k < 4; k++) { const sp = part(G.cylLo, '#adb5bd', 1.2, 120, 1.2, 0, 0, 0); sp.rotation.z = k * Math.PI / 4; st.add(sp); }
    st.add(part(G.sphere, '#ffa94d', 14, 12, 12, 0, 0, 0, true));
    for (const s of [-1, 1]) { const e = part(G.cone3, '#ffa94d', 6, 10, 6, s * 8, 13, 0, true); e.rotation.z = -s * 0.3; st.add(e); }
    // 小行星
    const ast = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), toon('#8a7a6a'), 70); ast.userData.dyn = true; ast.frustumCulled = false; grp.add(ast);
    const as = []; for (let k = 0; k < 70; k++) { as.push({ a: rnd() * TAU, R: B.r + 40 + rnd() * 200, h: -20 + rnd() * 80, s: 3 + rnd() * 9, sp: 0.01 + rnd() * 0.02, r: rnd() * 3 }); ast.setColorAt(k, new THREE.Color(pick(['#8a7a6a', '#6a6a7a', '#9a8a7a']))); }
    const o = new THREE.Object3D();
    (grp.userData.anim = grp.userData.anim || []).push((dt, t) => {
      st.rotation.z += dt * 0.08; pl.rotation.y += dt * 0.01;
      as.forEach((a, k) => { a.a += dt * a.sp; o.position.set(B.cx + Math.cos(a.a) * a.R, a.h, B.cz + Math.sin(a.a) * a.R); o.rotation.set(t * 0.3 + a.r, t * 0.2, a.r); o.scale.setScalar(a.s); o.updateMatrix(); ast.setMatrixAt(k, o.matrix); });
      ast.instanceMatrix.needsUpdate = true;
    });
  },
};
// 點在不在多邊形裡（湖）
function pointInShape(shape, x, y) { const P = shape.getPoints(); let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i].y > y) !== (P[j].y > y) && x < (P[j].x - P[i].x) * (y - P[i].y) / (P[j].y - P[i].y) + P[i].x) c = !c; } return c; }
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

// 每個場景的遠景
const BACKDROP = {
  nightmarket: { kind: 'city', cols: ['#2a2350', '#1c1838'] }, tamsui: { kind: 'mountains', cols: ['#9a6a9a', '#6b4a7a'] },
  yangming: { kind: 'forest', cols: ['#8fb8a8', '#5f9a6a', '#3f7a4a'] }, jiufen: { kind: 'mountains', cols: ['#4a3a6a', '#2d2a48'] },
  rooftop: { kind: 'city', cols: ['#b8c8dc', '#9aaec8'] }, fishmarket: { kind: 'city', cols: ['#c8d8e4', '#a8bccb'] },
  taipei101: { kind: 'city', cols: ['#262046', '#18142e'] }, kenting: { kind: 'mountains', cols: ['#a8d8c0', '#7ab89a'], rep: 2 },
  sunmoon: { kind: 'forest', cols: ['#9cc4d8', '#6a9ab8', '#4a7a6a'] }, alishan: { kind: 'forest', cols: ['#b8ccd4', '#8aa8b0', '#5a7a68'] },
  dessert: { kind: 'candy', cols: ['#ffc2dc', '#e8a0c8'] }, desert: { kind: 'dunes', cols: ['#f0c890', '#d8a868', '#c08850'] },
};
// 場景動態特效：台北 101 的煙火
function W_FX(S, look) {
  if (look.scene !== 'taipei101') return null;
  const P = new Particles(isMobile ? 900 : 1600, 2.4, true); S.add(P.pts);
  let t = 0;
  const cols = ['#ff5fa2', '#ffd43b', '#4dabf7', '#69db7c', '#ff922b', '#e599f7', '#ffffff'];
  return (dt, ren) => {
    t -= dt;
    if (t <= 0 && ren.B) {
      t = 0.3 + Math.random() * 0.6;
      const B = ren.B, a = Math.random() * TAU, r = B.r * (0.5 + Math.random()), x = B.cx + Math.cos(a) * r, z = B.cz + Math.sin(a) * r, y = 70 + Math.random() * 60;
      const c1 = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)];
      for (let n = 0; n < 80; n++) { const u = Math.random() * 2 - 1, ph = Math.random() * TAU, q = Math.sqrt(1 - u * u), sp = 16 + Math.random() * 5; P.emit(x, y, z, Math.cos(ph) * q * sp, u * sp, Math.sin(ph) * q * sp, n % 3 ? c1 : c2, 1.3 + Math.random() * 0.6, 7); }
    }
    P.update(dt);
  };
}
// ───────────────────────── 主要的 Renderer ─────────────────────────
export class KartRenderer {
  constructor(canvas, quality) {
    Q.high = quality !== 'low';
    this.r = new THREE.WebGLRenderer({ canvas, antialias: Q.high || !isMobile, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.high ? 2 : (isMobile ? 1.25 : 1.5)));
    if (Q.high) { this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; }
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 1600);
    this.clock = 0; this.shake = 0;
    this.resize();
  }
  resize() {
    const c = this.r.domElement, w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (this.mode === 'show' && this.show) this.showCam();   // 手機轉向時，展示台鏡頭跟著換
  }
  clear() {
    this.scene.traverse(o => { if (o.geometry && !Object.values(G).includes(o.geometry) && o.geometry !== wheelGeo && o.geometry !== hubGeo && o.geometry !== fishGeo) o.geometry.dispose(); });
    this.scene = new THREE.Scene(); this.karts = []; this.R = null;
  }
  // 比賽場景
  setTrack(def, T) {
    this.clear();
    this.mode = 'track';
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
    const sd = look.sunDir || [0.5, 1, 0.3]; sun.position.set(sd[0] * 100, sd[1] * 100, sd[2] * 100); S.add(sun); S.add(sun.target);
    this.sun = sun; this.sunDir = new THREE.Vector3(...sd).normalize();
    if (Q.high) {   // 只在鏡頭附近 45 公尺內算陰影
      sun.castShadow = true; sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
      const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260; sc.updateProjectionMatrix();
      sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    }
    GLOW.length = 0;
    S.add(new THREE.AmbientLight('#ffffff', look.night ? 0.25 : 0.35));
    const grp = new THREE.Group(); S.add(grp); this.world = grp;
    buildTrackMesh(T, look, grp);
    this.padTex = buildPads(T, grp).tex;
    buildJumps(T, grp);
    (SCENES[look.scene] || (() => {}))(T, B, grp, look);
    buildTufts(T, look, grp);
    this.bake = bakeStatic(grp);
    if (Q.high) { grp.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material && !o.material.isMeshBasicMaterial && !o.material.transparent && o.material !== outlineMat && o.material !== outlineBake) o.receiveShadow = true; }); buildGlow(S); }
    else GLOW.length = 0;
    // 遠景布幕與雲（跟著天空球走）
    const bdp = look.backdrop || BACKDROP[look.scene];
    if (bdp) sky.add(ringMesh(760, 230, -30, backdropTex(bdp.kind, bdp.cols, look.night), bdp.rep || 3));
    if (look.clouds !== false && !look.indoor) { const cr = ringMesh(700, 260, 20, cloudRingTex(look.night ? 'rgba(170,150,220,.35)' : 'rgba(255,255,255,.85)'), 2); sky.add(cr); this.cloudRing = cr; } else this.cloudRing = null;
    this.fw = W_FX(S, look);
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
    for (const k of R.karts) { const m = buildKart(k.ch, k.build); m.scale.setScalar(KART_SCALE); this.scene.add(m); this.karts.push(m); }
    this.boxGroup.clear(); this.coinGroup.clear();
    // 道具箱：裡面一顆貓掌方塊＋外面一層會變色的透明殼；小魚乾：同一種東西用 InstancedMesh 一次畫完
    const bm = new THREE.MeshToonMaterial({ map: itemBoxTex(), gradientMap: toonGrad, emissive: '#553355' });
    const shellM = new THREE.MeshPhongMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, shininess: 140, specular: '#ffffff', depthWrite: false });
    const nb = Math.max(1, R.boxes.length), nc = Math.max(1, R.coins.length);
    this.boxInst = [new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.78, 0.78), bm, nb), new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 1.45, 1.45), outlineMat, nb), new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 1.45, 1.45), shellM, nb)];
    this.boxInst[2].renderOrder = 2; this.boxInst[0].castShadow = true;
    for (let i = 0; i < nb; i++) this.boxInst[2].setColorAt(i, new THREE.Color('#ffffff'));
    const fm = toon('#ffb84d', { emissive: '#5a3000' });
    this.coinInst = [new THREE.InstancedMesh(fishGeo, fm, nc), new THREE.InstancedMesh(fishGeo, outlineMat, nc)];
    for (const m of [...this.boxInst, ...this.coinInst]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.boxInst.forEach(m => this.boxGroup.add(m)); this.coinInst.forEach(m => this.coinGroup.add(m));
    this.boxScale = R.boxes.map(() => 1);
    this.camInit = false;
    this.ghost = null;
  }
  // 多人連線：別的玩家頭上顯示暱稱
  setTags(tags) {
    (this.karts || []).forEach((m, i) => {
      const u = m.userData, t = tags && tags[i];
      if (u.tag) { m.remove(u.tag); u.tag.material.map.dispose(); u.tag.material.dispose(); u.tag = null; }
      if (!t) return;
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
      g.font = '900 34px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = Math.min(250, g.measureText(t.text).width + 34);
      g.fillStyle = 'rgba(40,10,50,.72)'; g.beginPath(); g.roundRect(128 - w / 2, 6, w, 52, 26); g.fill();
      g.lineWidth = 4; g.strokeStyle = t.color || '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.fillText(t.text, 128, 33, 230);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, fog: false }));
      sp.scale.set(4.4, 1.1, 1); sp.position.set(0, 3.6, 0); sp.renderOrder = 10;
      m.add(sp); u.tag = sp;
    });
  }
  setGhost(charId, build) { if (this.ghost) this.scene.remove(this.ghost); this.ghost = buildKart(charId, build); this.ghost.scale.setScalar(KART_SCALE); this.ghost.traverse(o => { if (o.material && o.material !== outlineMat) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.38; o.material.depthWrite = false; } if (o.material === outlineMat) o.visible = false; }); this.scene.add(this.ghost); }
  moveGhost(g) { if (!this.ghost) return; if (!g) { this.ghost.visible = false; return; } this.ghost.visible = true; this.ghost.position.set(g[0], g[1], g[2]); this.ghost.rotation.y = -g[3]; }

  // 每一格：同步位置、特效、鏡頭
  update(dt, focusId) {
    const R = this.R, T = this.T; if (!R) return;
    this.clock += dt; this.focus = focusId == null ? 0 : focusId;
    for (const e of R.events) this.onEvent(e);
    // 卡丁車
    R.karts.forEach((k, i) => {
      const m = this.karts[i], u = m.userData;
      let y = k.y;
      if (k.br < 0) for (const J of T.jumps) { const o = (J.i - k.si + T.N) % T.N; if (o <= 6 && k.air <= 0) y += 0.9 * (6 - o) / 6; }
      m.position.set(k.x, y, k.z);
      m.rotation.order = 'YZX';
      const vis = k.spin > 0 ? k.hd : k.hd + (k.drift ? -k.drift * 0.32 : 0);
      u.spinVis = vis;
      m.rotation.y = -vis;
      m.rotation.z = (k.br >= 0 ? 0 : Math.atan(T.g[k.si])) + (k.air > 0 ? -k.vy * 0.015 : 0);
      u.kart.rotation.x = -(k.input.steer || 0) * 0.07 * (k.drift ? 2 : 1);
      u.kart.position.y = k.hop > 0 ? Math.sin((0.18 - k.hop) / 0.18 * Math.PI) * 0.35 : 0;
      const sc = KART_SCALE * (k.shrink > 0 ? 0.55 : 1); m.scale.lerp(new THREE.Vector3(sc, sc, sc), Math.min(1, dt * 8));
      for (const w of u.wheels) { if (w.front) w.piv.rotation.y = (k.input.steer || 0) * 0.4; w.w.rotation.z -= k.sp * dt / w.r; }
      if (u.rocket) { u.rocketT = Math.max(0, (u.rocketT || 0) - dt); u.rocket.visible = u.rocketT > 0 && k.boost > 0; if (u.rocket.visible) u.rocket.rotation.x = Math.sin(this.clock * 30) * 0.05; }
      if (u.flag) u.flag.rotation.y = Math.sin(this.clock * 9 + i) * 0.35 - Math.min(0.5, k.sp / 60);
      if (k.build && k.build.color === 'gold' && Math.random() < 0.25) this.sparks.emit(k.x + (Math.random() - 0.5) * 2, y + 0.6 + Math.random(), k.z + (Math.random() - 0.5) * 2, 0, 0.8, 0, '#fff3a0', 0.5, 0);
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
      this.boxInst[1].setMatrixAt(i, o.matrix); this.boxInst[2].setMatrixAt(i, o.matrix);
      o.rotation.set(this.clock * 1.3 + i, -this.clock * 2.2, 0.4); o.updateMatrix(); this.boxInst[0].setMatrixAt(i, o.matrix);
      this._hc = this._hc || new THREE.Color(); this._hc.setHSL((this.clock * 0.25 + i * 0.07) % 1, 0.9, 0.72); this.boxInst[2].setColorAt(i, this._hc);
    });
    R.coins.forEach((c, i) => {
      o.position.set(c.x, c.y + 1 + Math.sin(this.clock * 3 + i) * 0.12, c.z); o.rotation.set(0, this.clock * 3 + i, 0); o.scale.setScalar(c.respawn > 0 ? 0.001 : 0.9); o.updateMatrix();
      for (const m of this.coinInst) m.setMatrixAt(i, o.matrix);
    });
    for (const m of [...this.boxInst, ...this.coinInst]) m.instanceMatrix.needsUpdate = true;
    if (this.boxInst[2].instanceColor) this.boxInst[2].instanceColor.needsUpdate = true;
    // 毛線球
    while (this.projMeshes.length < R.proj.length) { const m = mesh(G.sphere, new THREE.MeshToonMaterial({ map: yarnBallTex(), gradientMap: toonGrad }), true); m.scale.setScalar(0.7); this.fx.add(m); this.projMeshes.push(m); }
    this.projMeshes.forEach((m, i) => {
      const P = R.proj[i]; m.visible = !!P; const tr = m.userData.trail;
      if (!P) { if (tr) tr.forEach(t => { t.visible = false; }); m.userData.hist = null; return; }
      const bounce = Math.abs(Math.sin(P.t * 9)) * 0.35;
      m.position.set(P.x, P.y + 0.7 + bounce, P.z); m.rotation.z = -P.roll / 0.7; m.rotation.y = -Math.atan2(T.tz[Math.floor(P.s / T.step) % T.N], T.tx[Math.floor(P.s / T.step) % T.N] || 1);
      // 後面拖著一條毛線
      if (!tr) { m.userData.trail = []; for (let n = 0; n < 8; n++) { const t = new THREE.Mesh(G.sphereLo, toon('#ff5fa2')); t.scale.setScalar(0.13); this.fx.add(t); m.userData.trail.push(t); } }
      const h = m.userData.hist = m.userData.hist || [];
      h.unshift([P.x, P.y + 0.45, P.z]); if (h.length > 24) h.pop();
      m.userData.trail.forEach((t, n) => { const q = h[Math.min(h.length - 1, n * 3 + 1)]; t.visible = true; t.position.set(q[0], q[1] - n * 0.04, q[2]); });
    });
    // 貓薄荷煙霧
    while (this.cloudMeshes.length < R.clouds.length) {
      const g = new THREE.Group();
      for (let n = 0; n < 6; n++) g.add(part(G.sphereLo, '#7be38a', 0.9 + Math.random() * 0.5, 0.8, 0.9 + Math.random() * 0.5, Math.cos(n) * 1.1, 0.6 + (n % 2) * 0.6, Math.sin(n) * 1.1, false, new THREE.MeshToonMaterial({ color: '#8cf09a', gradientMap: toonGrad, transparent: true, opacity: 0.72 })));
      for (let n = 0; n < 3; n++) { const lf = part(G.sphereLo, '#2f9e44', 0.35, 0.08, 0.18, Math.cos(n * 2) * 0.8, 1.7, Math.sin(n * 2) * 0.8); g.add(lf); }
      this.fx.add(g); this.cloudMeshes.push(g);
    }
    this.cloudMeshes.forEach((g, i) => { const Cc = R.clouds[i]; g.visible = !!Cc; if (Cc) { g.position.set(Cc.x, Cc.y, Cc.z); g.rotation.y += dt; const s = 1 + Math.sin(this.clock * 3 + i) * 0.06; g.scale.setScalar(s); } });
    // 閃電
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.t -= dt;
      if (b.paw) { b.m.position.set(b.paw.x, b.paw.y + 1 + Math.max(0, (b.t - 0.5) / 0.4) * 29, b.paw.z); b.m.material.opacity = Math.min(1, b.t / 0.3); }
      else b.m.material.opacity = Math.max(0, b.t / 0.5);
      if (b.t <= 0) { this.fx.remove(b.m); this.bolts.splice(i, 1); }
    }
    if (this.fw) this.fw(dt, this);
    if (this.cloudRing) this.cloudRing.rotation.y += dt * 0.004;
    this.sparks.update(dt); this.dust.update(dt);
    if (this.padTex) this.padTex.offset.y -= dt * 1.5;
    // 場景動畫
    const W = this.world.userData;
    if (W.boats) W.boats.forEach((b, n) => { b.position.y = -0.3 + Math.sin(this.clock * 1.2 + n) * 0.15; b.rotation.x = Math.sin(this.clock + n) * 0.04; });
    if (W.gulls) W.gulls.forEach(g => { const d = g.userData; d.a += dt * d.sp; g.position.set(this.B.cx + Math.cos(d.a) * d.r, d.h + Math.sin(d.a * 3) * 2, this.B.cz + Math.sin(d.a) * d.r); g.rotation.y = -d.a; g.children[1].rotation.x = Math.sin(this.clock * 8) * 0.5; g.children[2].rotation.x = -Math.sin(this.clock * 8) * 0.5; });
    if (W.gears) W.gears.forEach(g => { g.rotation.y += dt * 2; });
    if (W.yarns) W.yarns.forEach((y, n) => { y.rotation.y += dt * 0.1 * (n % 2 ? 1 : -1); });
    if (W.anim) for (const f of W.anim) f(dt, this.clock);
    this.updateCamera(dt, focusId);
    // 名牌：近的時候不要太大、遠的時候慢慢變小（畫面上大約固定大小）
    for (const m of this.karts) { const tg = m.userData.tag; if (!tg) continue; const h = Math.min(1.9, Math.max(0.3, this.cam.position.distanceTo(m.position) * 0.042)) / (m.scale.x || 1); tg.scale.set(h * 4, h, 1); tg.position.y = 2.6 + h * 0.9; }
    this.r.render(this.scene, this.cam);
  }
  onEvent(e) {
    const R = this.R, k = e.k != null ? R.karts[e.k] : null;
    if (e.type === 'wall' && k && k.id === this.focus) this.shake = Math.max(this.shake, 0.25 * e.power + 0.1);
    if (e.type === 'hit' && k) { for (let n = 0; n < 24; n++) this.sparks.emit(k.x, k.y + 1, k.z, (Math.random() - 0.5) * 10, Math.random() * 7, (Math.random() - 0.5) * 10, e.kind === 'cloud' ? '#7dff8a' : '#ffe066', 0.6, 14); if (k.id === this.focus) this.shake = 0.4; }
    if (e.type === 'box') for (let n = 0; n < 18; n++) this.sparks.emit(e.x, e.y + 1.3, e.z, (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, ['#ff8fd1', '#ffd166', '#6ad1ff'][n % 3], 0.5, 10);
    if (e.type === 'coin' && k) for (let n = 0; n < 8; n++) this.sparks.emit(k.x, k.y + 1.2, k.z, (Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4, '#ffd166', 0.4, 10);
    if (e.type === 'pop') for (let n = 0; n < 20; n++) this.dust.emit(e.x, e.y + 1, e.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, e.item === 'catnip' ? '#8cf09a' : '#ff8fd1', 0.7, 3);
    if (e.type === 'mt' && k) for (let n = 0; n < 14; n++) this.sparks.emit(k.x, k.y + 0.4, k.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, ['#4dc3ff', '#ff9a2e', '#d36bff'][e.tier - 1], 0.4, 8);
    if (e.type === 'land' && k) for (let n = 0; n < 10; n++) this.dust.emit(k.x, k.y + 0.3, k.z, (Math.random() - 0.5) * 5, 1, (Math.random() - 0.5) * 5, '#ffffff', 0.6, 0);
    if (e.type === 'use' && e.item === 'rocket' && k) this.karts[k.id].userData.rocketT = 1.8;
    if (e.type === 'paw') {
      for (const o of R.karts) if (e.ids ? e.ids.includes(o.id) : o.shrink > 4.3) {
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pawTex(), color: '#ffe066', transparent: true, opacity: 1, depthWrite: false, fog: false, side: THREE.DoubleSide }));
        pm.position.set(o.x, o.y + 30, o.z); this.fx.add(pm); this.bolts.push({ m: pm, t: 0.9, paw: o });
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
      const P = this.cam.aspect < 0.9 ? 1 : 0;   // 手機直放：畫面窄，鏡頭拉遠拉高，才看得到前面的彎
      const back = (6.4 + Math.min(1.4, k.sp / 30)) * (1 + 0.3 * P), up = 2.6 + 1.1 * P;
      px = k.x - fx * back; pz = k.z - fz * back; py = y + up + (k.air > 0 ? k.air * 0.3 : 0);
      tx = k.x + fx * (4 + 3 * P); ty = y + 1.15; tz = k.z + fz * (4 + 3 * P);
    }
    if (!this.camInit || R.t < 0) { this.cam.position.set(px, py, pz); this.camInit = true; }
    else { const a = 1 - Math.exp(-dt * 10); this.cam.position.x += (px - this.cam.position.x) * a; this.cam.position.z += (pz - this.cam.position.z) * a; this.cam.position.y += (py - this.cam.position.y) * (1 - Math.exp(-dt * 6)); }
    // 不要鑽到地面下
    if (this.cam.position.y < y + 0.8) this.cam.position.y = y + 0.8;
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); const s = this.shake * 0.5; this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; }
    this.cam.lookAt(tx, ty, tz);
    const fov = (this.cam.aspect < 0.9 ? 76 : 62) + (k.boost > 0 ? 9 : 0) + Math.min(4, k.sp / 10);
    this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 4); this.cam.updateProjectionMatrix();
    if (this.sky) this.sky.position.set(this.cam.position.x, 0, this.cam.position.z);
    if (this.sun && Q.high) { this.sun.target.position.set(k.x + fx * 15, k.y, k.z + fz * 15); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 120); }
  }

  // ───── 選角色畫面：轉盤上的角色 ─────
  showcase(charId, build, wide) {
    const rot = this.mode === 'show' && this.show ? this.show.rotation.y : -0.6;
    this.clear();
    const S = this.scene;
    S.background = new THREE.Color('#ffd6e7');
    S.fog = null;
    S.add(new THREE.HemisphereLight('#ffffff', '#ffb3c8', 2.2));
    const sun = new THREE.DirectionalLight('#ffffff', 2.4); sun.position.set(5, 10, 6); S.add(sun);
    const disc = mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.4, 48), toon('#ffffff'), true); disc.position.y = -0.2; S.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.08, 8, 48), basic('#ff5fa2')); ring.rotation.x = Math.PI / 2; S.add(ring);
    this.show = buildKart(charId, build); S.add(this.show);
    this.show.rotation.y = rot;
    this.showWide = !!wide; this.mode = 'show';
    this.showCam();
  }
  // wide：車庫畫面，下面有零件列表，車子要小一點、放高一點；直放時再拉遠，車子放在畫面中上方
  showCam() {
    const P = this.cam.aspect < 0.9, w = this.showWide;
    if (P) { const d = w ? 12.5 : 12; this.cam.position.set(d * 0.7, d * 0.42, d * 0.7); this.cam.lookAt(0, w ? -1.3 : -1.1, 0); }
    else if (w) { this.cam.position.set(6.1, 3.5, 6.1); this.cam.lookAt(0, -0.25, 0); }
    else { this.cam.position.set(4.6, 2.6, 4.6); this.cam.lookAt(0, 1.0, 0); }
    this.cam.fov = P ? 50 : 42; this.cam.updateProjectionMatrix();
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
