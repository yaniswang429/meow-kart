// 喵喵卡丁車 — 線上計時賽排行榜（Firebase 即時資料庫，免費方案，用 REST，不需要登入）
// /kart/tt/<賽道>/<id> = { n 暱稱, t 毫秒, c 角色, b 改裝, d 時間 }
// /kart/gh/<賽道>/<id> = 幽靈車（壓縮成 base64 字串）
// 測試時可以用 ?db=<網址> 換成本機的假伺服器
const DEFAULT_DB = 'https://cat-adventure-1f383-default-rtdb.asia-southeast1.firebasedatabase.app';
const DB = (() => { const m = /[?&]db=([^&]+)/.exec(location.search); return m ? decodeURIComponent(m[1]).replace(/\/$/, '') : DEFAULT_DB; })();

function withTimeout(ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; }
async function req(path, opt) {
  const to = withTimeout(9000);
  try {
    const r = await fetch(DB + path, Object.assign({ signal: to.signal, cache: 'no-store' }, opt || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { to.done(); }
}

// 幽靈車：[x, y, z, 方向] 每秒 hz 筆 → 每秒 10 筆、0.1 公尺精度、存差值（Int16）→ base64
function encodeGhost(g, hz) {
  const step = Math.max(1, Math.round(hz / 10)), pts = [];
  for (let i = 0; i < g.length; i += step) pts.push(g[i]);
  const buf = new Int16Array(pts.length * 4);
  let px = 0, py = 0, pz = 0, ph = 0;
  pts.forEach((p, i) => {
    const x = Math.round(p[0] * 10), y = Math.round(p[1] * 10), z = Math.round(p[2] * 10), h = Math.round(p[3] * 1000);
    let dh = h - ph; while (dh > 3142) dh -= 6283; while (dh < -3142) dh += 6283;
    buf.set([x - px, y - py, z - pz, dh], i * 4); px = x; py = y; pz = z; ph = ph + dh;
  });
  const bytes = new Uint8Array(buf.buffer); let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
  return btoa(s);
}
function decodeGhost(str) {
  const bin = atob(str), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const buf = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2)), out = [];
  let x = 0, y = 0, z = 0, h = 0;
  for (let i = 0; i + 3 < buf.length; i += 4) { x += buf[i]; y += buf[i + 1]; z += buf[i + 2]; h += buf[i + 3]; out.push([x / 10, y / 10, z / 10, h / 1000]); }
  return out;
}

export const Board = {
  db: DB,
  async top(track) {
    const j = await req(`/kart/tt/${track}.json?orderBy=%22t%22&limitToFirst=50`) || {};
    return Object.entries(j).map(([id, v]) => Object.assign({ id }, v)).filter(e => typeof e.t === 'number').sort((a, b) => a.t - b.t || a.d - b.d);
  },
  async submit(track, entry, ghost, hz) {
    const body = { n: String(entry.n).slice(0, 10), t: Math.round(entry.t * 1000), c: entry.c, d: { '.sv': 'timestamp' } };
    if (entry.b) body.b = String(entry.b).slice(0, 40);
    const r = await req(`/kart/tt/${track}.json`, { method: 'POST', body: JSON.stringify(body) });
    const id = r && r.name;
    if (id && ghost && ghost.length) { try { await req(`/kart/gh/${track}/${id}.json`, { method: 'PUT', body: JSON.stringify(encodeGhost(ghost, hz || 20)) }); } catch (e) { /* 幽靈車傳不上去也沒關係 */ } }
    return id;
  },
  async ghost(track, id) {
    const s = await req(`/kart/gh/${track}/${id}.json`);
    return typeof s === 'string' ? decodeGhost(s) : null;
  },
  encodeGhost, decodeGhost,
};
