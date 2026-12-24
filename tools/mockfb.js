// 測試用的假 Firebase 即時資料庫（記憶體）＋靜態檔案伺服器
// 支援 GET / PUT / PATCH / POST / DELETE、{".sv":"timestamp"}、orderBy+endAt/limitToFirst、print=silent，
// 以及 EventSource 串流（Accept: text/event-stream → put / patch 事件）
// lat：每次寫入、每個串流事件都延遲幾毫秒（模擬網路）；jit：再加上 0～jit 毫秒的隨機抖動
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function start(port, root, opt) {
  opt = opt || {};
  const DB = { v: {} }, streams = new Set();
  let seq = 0;
  const keys = p => p.split('/').filter(Boolean);
  const getAt = p => keys(p).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), DB.v);
  const clean = v => { if (v && typeof v === 'object') { for (const k in v) { v[k] = clean(v[k]); if (v[k] == null) delete v[k]; } if (!Object.keys(v).length) return null; } return v; };
  const setAt = (p, v) => {
    const ks = keys(p); if (!ks.length) { DB.v = v || {}; return; }
    let o = DB.v; ks.slice(0, -1).forEach(k => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    if (v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
    DB.v = clean(DB.v) || {};
  };
  const sv = v => { if (v && typeof v === 'object') { if (v['.sv'] === 'timestamp') return Date.now() + (opt.skew || 0); for (const k in v) v[k] = sv(v[k]); } return v; };
  const delay = () => (opt.lat || 0) + Math.random() * (opt.jit || 0);
  const stats = { writes: 0, events: 0, bytesOut: 0 };
  // 寫入後通知串流
  function notify(p, kind, val) {
    for (const S of streams) {
      const sp = S.path;
      let ev = null;
      if ((p + '/').startsWith(sp + '/') || sp === '') ev = { kind, path: '/' + keys(p).slice(keys(sp).length).join('/'), data: val };
      else if ((sp + '/').startsWith(p + '/') || p === '') ev = { kind: 'put', path: '/', data: getAt(sp) == null ? null : JSON.parse(JSON.stringify(getAt(sp))) };
      if (!ev) continue;
      const msg = `event: ${ev.kind}\ndata: ${JSON.stringify({ path: ev.path, data: ev.data })}\n\n`;
      // 每個串流依序送出（延遲也照順序）
      const at = Math.max(S.last, Date.now() + delay()); S.last = at;
      setTimeout(() => { if (!S.closed) { S.res.write(msg); stats.events++; stats.bytesOut += msg.length; } }, at - Date.now());
    }
  }
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/fb/') || u.pathname === '/fb.json') {
      const p = u.pathname.replace(/^\/fb/, '').replace(/\.json$/, '');
      const cors = { 'Access-Control-Allow-Origin': '*' };
      if (req.method === 'GET' && /text\/event-stream/.test(req.headers.accept || '')) {
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' }, cors));
        const S = { path: keys(p).join('/'), res, last: 0, closed: false };
        const v = getAt(p);
        res.write(`event: put\ndata: ${JSON.stringify({ path: '/', data: v == null ? null : v })}\n\n`);
        streams.add(S);
        const ka = setInterval(() => res.write('event: keep-alive\ndata: null\n\n'), 15000);
        req.on('close', () => { S.closed = true; streams.delete(S); clearInterval(ka); });
        return;
      }
      let body = ''; req.on('data', c => body += c);
      req.on('end', () => setTimeout(() => {
        const silent = u.searchParams.get('print') === 'silent';
        const send = v => { if (silent) { res.writeHead(204, cors); return res.end(); } res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(JSON.stringify(v == null ? null : v)); };
        if (opt.down) { res.writeHead(503, cors); return res.end(); }
        if (req.method === 'GET') {
          let v = getAt(p);
          const ob = u.searchParams.get('orderBy');
          if (v && ob) {
            const key = JSON.parse(ob), endAt = u.searchParams.get('endAt'), lim = +u.searchParams.get('limitToFirst') || 1e9;
            let ents = Object.entries(v).filter(([, x]) => x && typeof x === 'object' && x[key] != null);
            if (endAt != null) ents = ents.filter(([, x]) => x[key] <= +endAt);
            v = Object.fromEntries(ents.sort((a, b) => a[1][key] - b[1][key]).slice(0, lim));
          }
          return send(v);
        }
        stats.writes++;
        let val = body ? JSON.parse(body) : null; val = sv(val);
        // 跟正式規則一樣：房間裡面的東西，只有房間本身（有 t 和 h）還在時才能寫
        const rm = /^\/kart\/rooms\/(\d{4})\/(.+)$/.exec(p);
        if (rm && req.method !== 'DELETE') { const room = getAt('/kart/rooms/' + rm[1]); if (!room || room.t == null || room.h == null) { stats.denied = (stats.denied || 0) + 1; res.writeHead(401, cors); return res.end('{"error":"Permission denied"}'); } }
        if (req.method === 'DELETE') { setAt(p, null); notify(keys(p).join('/'), 'put', null); return send(null); }
        if (req.method === 'POST') { const id = '-T' + String(++seq).padStart(5, '0'); setAt(p + '/' + id, val); notify(keys(p + '/' + id).join('/'), 'put', val); return send({ name: id }); }
        if (req.method === 'PATCH') { for (const k in val) setAt(p + '/' + k, val[k]); notify(keys(p).join('/'), 'patch', val); return send(val); }
        setAt(p, val); notify(keys(p).join('/'), 'put', val); send(val);
      }, delay()));
      return;
    }
    const f = path.join(root, decodeURIComponent(u.pathname).slice(1) || 'index.html');
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  }).listen(port);
  return { srv, DB, getAt, setAt, stats, opt, streams, close: () => { for (const S of streams) { S.closed = true; S.res.end(); } srv.close(); } };
}
module.exports = { start };
