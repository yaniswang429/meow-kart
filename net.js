// 喵喵卡丁車 — 多人連線（Firebase 即時資料庫，免費方案：REST 寫入＋EventSource 即時串流，不需要登入）
// /kart/rooms/<4 位數房號> = {
//   t 建立時間, h 房主 id, st 'lobby' | 'race', hb 房主心跳,
//   set 房主在大廳的設定（字串）, cfg 這場比賽的設定（字串）, res 這場的成績（字串）,
//   pl/<玩家> 暱稱、角色、改裝（字串）, s/<玩家> 自己的車子狀態，每秒 10 次（字串）, ck/<玩家> 對時用
// }
import { Board } from './board.js';

const DB = Board.db, ROOT = '/kart/rooms';
const newId = () => (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '').slice(0, 10);

async function req(path, opt, ms) {
  const c = new AbortController(), to = setTimeout(() => c.abort(), ms || 8000);
  try {
    const r = await fetch(DB + path, Object.assign({ signal: c.signal, cache: 'no-store' }, opt || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const txt = await r.text();
    return txt ? JSON.parse(txt) : null;
  } finally { clearTimeout(to); }
}
const body = (method, v) => ({ method, body: JSON.stringify(v) });
const SV = { '.sv': 'timestamp' };

function setPath(root, path, val) {
  const ks = path.split('/').filter(Boolean);
  if (!ks.length) return val;
  if (!root || typeof root !== 'object') root = {};
  let o = root;
  for (let i = 0; i < ks.length - 1; i++) { if (!o[ks[i]] || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
  if (val == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = val;
  return root;
}

export const Net = {
  pid: null, code: null, host: false, room: null, es: null, off: 0, rtt: 0, live: false,
  onChange: null, onSnap: null, sending: false, hbT: null,
  now() { return Date.now() + this.off; },
  path(p) { return `${ROOT}/${this.code}${p ? '/' + p : ''}.json`; },

  // 對時：寫入伺服器時間，取來回最快的那一次估算時間差
  async clock() {
    let best = null;
    for (let i = 0; i < 4; i++) {
      const t0 = Date.now();
      let v = await req(this.path('ck/' + this.pid), body('PUT', SV));
      const t1 = Date.now();
      if (typeof v !== 'number') v = await req(this.path('ck/' + this.pid));
      if (typeof v === 'number' && (!best || t1 - t0 < best.rtt)) best = { rtt: t1 - t0, off: v - (t0 + t1) / 2 };
    }
    if (best) { this.off = best.off; this.rtt = best.rtt; }
  },

  async create(profile) {
    this.pid = this.pid || newId();
    for (let i = 0; i < 8; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      const t = await req(`${ROOT}/${code}/t.json`);
      if (typeof t === 'number' && Date.now() - t < 3 * 3600e3) continue;   // 這個房號還有人在用
      this.code = code; this.host = true;
      await req(this.path(), body('PUT', { t: SV, h: this.pid, st: 'lobby', hb: SV, pl: { [this.pid]: JSON.stringify(profile) } }));
      await this.clock();
      this.listen(); this.startHb(profile); this.cleanup();
      return code;
    }
    throw new Error('busy');
  },
  async join(code, profile) {
    this.pid = this.pid || newId();
    const r = await req(`${ROOT}/${code}.json`);
    if (!r || !r.h) throw new Error('notfound');
    const n = Object.keys(r.pl || {}).length;
    if (n >= 4 && !(r.pl || {})[this.pid]) throw new Error('full');
    this.code = code; this.host = r.h === this.pid;
    await this.clock();
    if (typeof r.hb === 'number' && this.now() - r.hb > 30000) { this.code = null; throw new Error('closed'); }
    await req(this.path('pl/' + this.pid), body('PUT', JSON.stringify(profile)));
    this.listen(); this.startHb(profile);
    return code;
  },
  setProfile(profile) { this.profile = profile; return this.code ? req(this.path('pl/' + this.pid), body('PUT', JSON.stringify(profile))).catch(() => {}) : null; },
  startHb(profile) {
    this.profile = profile; clearInterval(this.hbT);
    this.hbT = setInterval(() => {
      if (!this.code) return;
      this.profile.hb = Math.round(this.now());
      this.setProfile(this.profile);
      if (this.host) {
        req(this.path('hb'), body('PUT', SV)).catch(() => {});
        // 大廳裡超過 25 秒沒心跳的玩家移出房間
        const pl = (this.room && this.room.pl) || {};
        if (this.room && this.room.st === 'lobby') for (const id in pl) {
          if (id === this.pid) continue;
          let p = null; try { p = JSON.parse(pl[id]); } catch (e) { /* 壞掉的資料 */ }
          if (!p || this.now() - (p.hb || p.j || 0) > 25000) this.del('pl/' + id);
        }
      }
    }, 5000);
  },

  // 即時串流：Firebase 會先送一次整個房間，之後每次有人寫入就推過來
  listen() {
    this.stop();
    const es = this.es = new EventSource(DB + this.path());
    const onMsg = (patch) => ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m) return;
      this.live = true;
      const p = m.path || '/';
      if (patch) for (const k in m.data || {}) this.apply((p === '/' ? '' : p) + '/' + k, m.data[k]);
      else this.apply(p, m.data);
      if (this.onChange) this.onChange();
    };
    es.addEventListener('put', onMsg(false));
    es.addEventListener('patch', onMsg(true));
    es.addEventListener('cancel', () => { this.live = false; });
    es.onerror = () => { this.live = false; };
  },
  apply(path, data) {
    this.room = setPath(this.room, path, data);
    if (!this.onSnap) return;
    const ks = path.split('/').filter(Boolean);
    if (ks[0] === 's' && ks.length === 2) this.onSnap(ks[1], data);
    else if (!ks.length || (ks[0] === 's' && ks.length === 1)) { const s = ks.length ? data : (data && data.s); for (const id in s || {}) this.onSnap(id, s[id]); }
  },
  stop() { if (this.es) { this.es.close(); this.es = null; } this.live = false; },

  // 每秒 10 次的車子狀態：上一筆還沒送完就跳過（不要塞車）
  sendSnap(str) {
    if (this.sending || !this.code) return false;
    this.sending = true;
    fetch(DB + this.path('s/' + this.pid) + '?print=silent', { method: 'PUT', body: JSON.stringify(str), cache: 'no-store' })
      .catch(() => {}).finally(() => { this.sending = false; });
    return true;
  },
  get(p) { return req(this.path(p)); },
  put(p, v) { return req(this.path(p), body('PUT', v)); },
  patch(v) { return req(this.path(), body('PATCH', v)); },
  del(p) { return req(this.path(p), { method: 'DELETE' }).catch(() => {}); },

  // 離開：房主離開會關掉整個房間
  leave(beacon) {
    if (!this.code) return;
    const urls = this.host ? [this.path()] : [this.path('pl/' + this.pid), this.path('s/' + this.pid), this.path('ck/' + this.pid)];
    for (const u of urls) fetch(DB + u, { method: 'DELETE', keepalive: !!beacon, cache: 'no-store' }).catch(() => {});
    this.stop(); clearInterval(this.hbT);
    this.code = null; this.host = false; this.room = null;
  },
  // 順手清掉 3 小時以前的舊房間
  async cleanup() {
    try {
      const old = await req(`${ROOT}.json?orderBy=%22t%22&endAt=${Math.round(this.now() - 3 * 3600e3)}&limitToFirst=10`);
      for (const code in old || {}) if (code !== this.code) req(`${ROOT}/${code}.json`, { method: 'DELETE' }).catch(() => {});
    } catch (e) { /* 只是清理 */ }
  },
};
