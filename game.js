// 喵喵卡丁車 — 主程式：選單、操作、HUD、音效、大獎賽流程、計時賽幽靈車、車庫、線上排行榜
import { KartRenderer, isMobile } from './render.js';
import { Board } from './board.js';
import { Net } from './net.js';

const C = window.KartCore, { TRACKS, CUPS, mirrorDef } = window.KartTracks;
const $ = id => document.getElementById(id);
const DT = 1 / 60;
const TRACK = Object.fromEntries(TRACKS.map(t => [t.id, t]));
const BUILT = {}, MDEF = {};
const defOf = (id, mir) => mir ? (MDEF[id] || (MDEF[id] = mirrorDef(TRACK[id]))) : TRACK[id];
const built = (id, mir) => { const key = id + (mir ? '~m' : ''); return BUILT[key] || (BUILT[key] = C.buildTrack(defOf(id, mir))); };
const PLAYABLE = C.CHARS.filter(c => !c.cpuOnly);
const fmt = t => { if (t == null || !isFinite(t)) return '--:--.--'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ───────────────────────── 存檔 ─────────────────────────
const Save = {
  d: (() => { try { return JSON.parse(localStorage.getItem('mk-save') || '{}'); } catch (e) { return {}; } })(),
  put() { try { localStorage.setItem('mk-save', JSON.stringify(this.d)); } catch (e) { /* 空間不足就算了 */ } },
};
Save.d.tt = Save.d.tt || {}; Save.d.cups = Save.d.cups || {};
Save.d.set = Object.assign({ sfx: true, music: true, ch: 'mochi', diff: 'normal', q: 'high', name: '', mirror: false }, Save.d.set || {});
Save.d.fish = Save.d.fish || 0;                     // 錢包裡的小魚乾
Save.d.own = Object.assign({ body: ['std'], wheel: ['std'], color: ['auto'], acc: ['none'] }, Save.d.own || {});
Save.d.build = Object.assign({ body: 'std', wheel: 'std', color: 'auto', acc: 'none' }, Save.d.build || {});
Save.d.mine = Save.d.mine || {};                    // 排行榜上自己上傳的紀錄 id

// ───────────────────────── 改裝零件 ─────────────────────────
const PARTS = { body: C.BODIES, wheel: C.WHEELS, color: C.COLORS, acc: C.ACCS };
const PART_TAB = [['body', '🏎️ 車身'], ['wheel', '🛞 輪胎'], ['color', '🎨 顏色'], ['acc', '🎀 配件']];
const partOf = (kind, id) => PARTS[kind].find(p => p.id === id) || PARTS[kind][0];
const buildStr = b => [b.body, b.wheel, b.color, b.acc].join('.');
function parseBuild(s) {
  const a = String(s || '').split('.'), b = {};
  PART_TAB.forEach(([kind], i) => { b[kind] = PARTS[kind].some(p => p.id === a[i]) ? a[i] : PARTS[kind][0].id; });
  return b;
}
function randomBuild() {   // 電腦對手隨機改裝（顏色維持角色色，比較好認）
  const pick = (arr, keep) => Math.random() < keep ? arr[0].id : arr[1 + Math.floor(Math.random() * (arr.length - 1))].id;
  return { body: pick(C.BODIES, 0.45), wheel: pick(C.WHEELS, 0.5), color: 'auto', acc: pick(C.ACCS, 0.4) };
}

// ───────────────────────── 音效（即時合成，不用音檔） ─────────────────────────
const Snd = {
  ac: null,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC();
    this.master = ac.createGain(); this.master.gain.value = 0.7; this.master.connect(ac.destination);
    this.sfx = ac.createGain(); this.sfx.gain.value = Save.d.set.sfx ? 1 : 0; this.sfx.connect(this.master);
    this.mus = ac.createGain(); this.mus.gain.value = Save.d.set.music ? 0.32 : 0; this.mus.connect(this.master);
    const len = ac.sampleRate * 1.5, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // 引擎
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lp = ac.createBiquadFilter(), eg = ac.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 700; eg.gain.value = 0;
    o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(this.sfx); o1.start(); o2.start();
    this.eng = { o1, o2, lp, g: eg };
    // 甩尾摩擦聲
    const ns = ac.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 4;
    const dg = ac.createGain(); dg.gain.value = 0; ns.connect(bp); bp.connect(dg); dg.connect(this.sfx); ns.start();
    this.drift = { bp, g: dg };
  },
  set(kind, on) { Save.d.set[kind] = on; Save.put(); if (!this.ac) return; if (kind === 'sfx') this.sfx.gain.value = on ? 1 : 0; else this.mus.gain.value = on ? 0.32 : 0; },
  tone(f, dur, type, vol, slide, when) {
    if (!this.ac) return; const ac = this.ac, t = ac.currentTime + (when || 0);
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.02);
  },
  hiss(dur, f0, f1, vol, when) {
    if (!this.ac) return; const ac = this.ac, t = ac.currentTime + (when || 0);
    const s = ac.createBufferSource(); s.buffer = this.noise; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol || 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t); s.stop(t + dur);
  },
  play(name, arg) {
    if (!this.ac) return;
    switch (name) {
      case 'count': this.tone(523, 0.18, 'square', 0.18); break;
      case 'go': this.tone(1046, 0.45, 'square', 0.2); this.tone(784, 0.45, 'triangle', 0.15); break;
      case 'coin': this.tone(1318, 0.07, 'square', 0.08); this.tone(1760, 0.12, 'square', 0.08, null, 0.06); break;
      case 'box': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.08, 'triangle', 0.1, null, i * 0.05)); break;
      case 'got': this.tone(1568, 0.12, 'triangle', 0.12); break;
      case 'hit': this.tone(320, 0.5, 'sawtooth', 0.18, 60); this.hiss(0.3, 800, 200, 0.25); break;
      case 'cloud': this.tone(600, 0.6, 'sine', 0.15, 200); this.tone(900, 0.6, 'sine', 0.08, 300); break;
      case 'wall': this.hiss(0.15, 300, 120, 0.35 * Math.min(1, (arg || 0.5) + 0.3)); this.tone(90, 0.15, 'sine', 0.25); break;
      case 'bump': this.tone(140, 0.1, 'sine', 0.2); break;
      case 'mt': this.tone(400 + arg * 150, 0.25, 'sawtooth', 0.12, 1200 + arg * 300); this.hiss(0.4, 1500, 4000, 0.15); break;
      case 'tier': this.tone(900 + arg * 300, 0.06, 'square', 0.06); break;
      case 'pad': this.hiss(0.5, 600, 3000, 0.25); break;
      case 'rocket': this.hiss(0.9, 300, 3000, 0.3); this.tone(200, 0.6, 'sawtooth', 0.1, 900); break;
      case 'yarn': this.tone(500, 0.12, 'triangle', 0.14, 300); break;
      case 'catnip': this.hiss(0.4, 2000, 600, 0.2); break;
      case 'shield': this.tone(660, 0.1, 'square', 0.1); this.tone(880, 0.15, 'square', 0.1, null, 0.08); break;
      case 'block': this.tone(1200, 0.2, 'triangle', 0.15, 600); break;
      case 'paw': this.hiss(0.6, 5000, 300, 0.4); this.tone(1500, 0.5, 'sawtooth', 0.12, 80); break;
      case 'jump': this.tone(300, 0.25, 'triangle', 0.12, 700); break;
      case 'land': this.tone(110, 0.12, 'sine', 0.2); break;
      case 'lap': [659, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'square', 0.12, null, i * 0.1)); break;
      case 'final': [784, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.16, 'square', 0.13, null, i * 0.12)); break;
      case 'finish': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'square', 0.13, null, i * 0.13)); break;
      case 'click': this.tone(880, 0.05, 'square', 0.08); break;
      case 'meow': this.tone(700, 0.12, 'triangle', 0.14, 1100); this.tone(1100, 0.25, 'triangle', 0.12, 600, 0.11); break;
    }
  },
  engine(k, racing) {
    if (!this.ac) return; const t = this.ac.currentTime;
    const sp = k ? Math.max(0, k.sp) : 0, f = 55 + sp * 4.2 + (k && k.boost > 0 ? 40 : 0);
    this.eng.o1.frequency.setTargetAtTime(f, t, 0.05); this.eng.o2.frequency.setTargetAtTime(f * 0.501, t, 0.05);
    this.eng.lp.frequency.setTargetAtTime(500 + sp * 40, t, 0.05);
    this.eng.g.gain.setTargetAtTime(racing ? 0.035 + sp * 0.0012 : 0, t, 0.08);
    this.drift.g.gain.setTargetAtTime(racing && k && k.drift && k.air <= 0 ? 0.05 + k.tier * 0.015 : (racing && k && k.offroad && k.sp > 6 ? 0.03 : 0), t, 0.05);
    this.drift.bp.frequency.setTargetAtTime(k && k.offroad ? 500 : 1800 + (k ? k.tier : 0) * 300, t, 0.05);
  },
  // ───── 背景音樂：簡單的步進音序器 ─────
  song: null, next: 0, step: 0,
  music(id) {
    if (!this.ac) return;
    this.song = id ? SONGS[id] : null; this.step = 0; this.next = this.ac.currentTime + 0.1;
  },
  tick() {
    if (!this.ac || !this.song) return;
    const S = this.song, spb = 60 / S.bpm / 4;
    while (this.next < this.ac.currentTime + 0.15) {
      const i = this.step % (S.lead.length);
      const n = S.lead[i], b = S.bass[Math.floor(i / 2) % S.bass.length];
      if (n) this.note(n, spb * 0.9, S.leadType || 'square', 0.08, this.next);
      if (i % 2 === 0 && b) this.note(b, spb * 1.8, 'triangle', 0.16, this.next);
      if (i % 4 === 0) this.kick(this.next); if (i % 8 === 4) this.snare(this.next);
      if (i % 2 === 1) this.hat(this.next);
      this.next += spb; this.step++;
    }
  },
  note(m, dur, type, vol, t) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + 0.02); },
  kick(t) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.16); },
  snare(t) { const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; const g = ac.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); s.connect(f); f.connect(g); g.connect(this.mus); s.start(t); s.stop(t + 0.13); },
  hat(t) { const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ac.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); s.connect(f); f.connect(g); g.connect(this.mus); s.start(t); s.stop(t + 0.05); },
};
const SONGS = {   // MIDI 音高；0 = 休止
  title: { bpm: 118, leadType: 'triangle', lead: [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 69, 72, 0, 74, 76, 0, 77, 0, 76, 74, 0, 72, 74, 0, 76, 0, 72, 69, 0, 67, 69, 0], bass: [48, 48, 45, 45, 41, 41, 43, 43] },
  taiwan: { bpm: 142, lead: [76, 79, 81, 0, 79, 76, 74, 0, 72, 74, 76, 0, 79, 0, 76, 0, 81, 84, 81, 79, 76, 0, 74, 76, 79, 0, 76, 74, 72, 0, 74, 0], bass: [45, 45, 52, 52, 50, 50, 52, 52] },
  cat: { bpm: 150, lead: [72, 0, 75, 77, 79, 0, 77, 75, 72, 0, 70, 72, 75, 0, 72, 0, 79, 0, 82, 79, 77, 0, 75, 77, 79, 0, 77, 75, 72, 0, 70, 0], bass: [48, 48, 51, 51, 46, 46, 43, 43] },
  island: { bpm: 136, leadType: 'triangle', lead: [74, 0, 78, 81, 0, 78, 81, 83, 0, 81, 78, 0, 76, 78, 74, 0, 79, 0, 83, 86, 0, 83, 81, 79, 0, 78, 76, 0, 74, 76, 78, 0], bass: [50, 50, 55, 55, 47, 47, 45, 45] },
  star: { bpm: 156, lead: [77, 81, 84, 0, 81, 77, 0, 79, 82, 86, 0, 82, 79, 0, 76, 79, 81, 0, 84, 0, 81, 77, 0, 74, 77, 0, 79, 81, 0, 77, 76, 0], bass: [41, 41, 46, 46, 43, 43, 48, 48] },
  win: { bpm: 120, leadType: 'triangle', lead: [72, 76, 79, 84, 0, 79, 84, 0, 86, 84, 79, 76, 79, 0, 0, 0], bass: [48, 52, 55, 53] },
};

// ───────────────────────── 操作 ─────────────────────────
const Keys = {};
const Touch = { left: false, right: false, drift: false, item: false, brake: false };
window.addEventListener('keydown', e => {
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  Keys[e.code] = true; Snd.init();
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if ((e.code === 'Escape' || e.code === 'KeyP') && App.scene === 'race') togglePause();
});
window.addEventListener('keyup', e => { Keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in Keys) Keys[k] = false; for (const k in Touch) Touch[k] = false; });
function bindTouch(el, key) {
  const on = e => { e.preventDefault(); Snd.init(); Touch[key] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } };
  const off = e => { e.preventDefault(); Touch[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
let steerSm = 0;
function readInput(k, dt) {
  const L = Keys.ArrowLeft || Keys.KeyA || Touch.left, Rr = Keys.ArrowRight || Keys.KeyD || Touch.right;
  const want = (L ? 1 : 0) - (Rr ? 1 : 0);   // 左 = 正
  const rate = want === 0 ? 10 : (Math.sign(want) !== Math.sign(steerSm) ? 14 : 7);
  steerSm += C.clamp(want - steerSm, -rate * dt, rate * dt);
  k.input.steer = steerSm;
  k.input.drift = !!(Keys.Space || Keys.ShiftLeft || Keys.ShiftRight || Touch.drift);
  k.input.item = !!(Keys.KeyX || Keys.KeyZ || Keys.KeyE || Keys.Enter || Touch.item);
  k.input.brake = !!(Keys.ArrowDown || Keys.KeyS || Touch.brake);
}

// ───────────────────────── 畫面切換 ─────────────────────────
const App = { scene: 'title', mode: 'race', ch: Save.d.set.ch, diff: Save.d.set.diff, mirror: false, cup: null, cupIdx: 0, cupPts: null, cpuB: {}, trackId: null, R: null, paused: false, acc: 0, doneShown: false, ghostRec: null, ghostPlay: null, ghostVs: null, hud: {}, me: 0, net: null };
let RND;
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id);
  document.body.dataset.scene = id;
}
function goTitle() {
  App.scene = 'title'; App.R = null; App.ghostVs = null; App.me = 0; App.net = null; show('title');
  const t = TRACKS[Math.floor(Math.random() * TRACKS.length)];
  RND.setTrack(t, built(t.id));
  Snd.music('title');
  syncFish();
}
function syncFish() { for (const el of document.querySelectorAll('.fishTag')) el.textContent = `🐟 小魚乾 ${Save.d.fish}`; }
function goChars(mode) {
  if (mode) App.mode = mode;
  App.scene = 'chars'; show('chars');
  $('diffRow').classList.toggle('hidden', App.mode === 'tt');
  renderChars();
  RND.showcase(App.ch, Save.d.build);
}
function renderChars() {
  const box = $('charList'); box.innerHTML = '';
  for (const c of PLAYABLE) {
    const b = document.createElement('button'); b.className = 'char' + (c.id === App.ch ? ' sel' : '');
    b.innerHTML = `<span class="dot" style="background:${c.kart}"></span><b>${c.name}</b>`;
    b.onclick = () => { Snd.play('meow'); App.ch = c.id; Save.d.set.ch = c.id; Save.put(); renderChars(); RND.showcase(c.id, Save.d.build); };
    box.appendChild(b);
  }
  const c = C.CHAR[App.ch];
  // 能力條：用 6 位角色的最小～最大值換算成 25%～100%
  const bar = (label, key) => { const vs = PLAYABLE.map(p => p[key]), lo = Math.min(...vs), hi = Math.max(...vs); return `<div class="stat"><span>${label}</span><i><em style="width:${Math.round(25 + 75 * (c[key] - lo) / ((hi - lo) || 1))}%"></em></i></div>`; };
  const bd = Save.d.build;
  $('charInfo').innerHTML = `<h3>${c.name}</h3><p>${c.desc}</p>${bar('極速', 'spd')}${bar('加速', 'acc')}${bar('操控', 'hdl')}${bar('重量', 'wt')}<p class="buildLine">🔧 ${partOf('body', bd.body).name}・${partOf('wheel', bd.wheel).name}${bd.acc !== 'none' ? '・' + partOf('acc', bd.acc).name : ''}</p>`;
  for (const b of document.querySelectorAll('#diffRow button')) b.classList.toggle('sel', b.dataset.d === App.diff);
}
const medalKey = () => App.diff + (App.mirror ? 'M' : '');
function syncMirror() {
  const b = $('mirBtn'), ok = !!Save.d.mirrorOK;
  b.classList.toggle('hidden', App.mode === 'tt');
  b.disabled = !ok;
  b.textContent = ok ? (App.mirror ? '🪞 鏡像模式：開' : '🪞 鏡像模式：關') : '🔒 鏡像模式（拿到任一大獎賽冠軍解鎖）';
  b.classList.toggle('on', ok && App.mirror);
}
function goTracks() {
  App.scene = 'tracks'; App.ghostVs = null; show('tracks');
  App.mirror = !!(Save.d.mirrorOK && Save.d.set.mirror && App.mode !== 'tt');
  syncMirror();
  const box = $('trackList'); box.innerHTML = '';
  if (App.mode === 'cup') {
    $('tracksTitle').textContent = '選擇大獎賽';
    for (const cup of CUPS) {
      const medal = (Save.d.cups[cup.id] || {})[medalKey()];
      const b = document.createElement('button'); b.className = 'cup';
      b.innerHTML = `<div class="em">${cup.emoji}</div><b>${cup.name}</b><small>${cup.tracks.map(id => TRACK[id].name).join('・')}</small>${medal ? `<div class="medal">${['🥇', '🥈', '🥉'][medal - 1]}</div>` : ''}`;
      b.onclick = () => { Snd.play('click'); startCup(cup); };
      box.appendChild(b);
    }
    return;
  }
  $('tracksTitle').textContent = App.mode === 'tt' ? '計時賽：選擇賽道' : '單場比賽：選擇賽道';
  for (const cup of CUPS) {
    const h = document.createElement('div'); h.className = 'cupHead'; h.textContent = `${cup.emoji} ${cup.name}`; box.appendChild(h);
    for (const id of cup.tracks) {
      const t = TRACK[id], best = Save.d.tt[id];
      const b = document.createElement('button'); b.className = 'trk';
      b.innerHTML = `<div class="em">${t.emoji}</div><b>${t.name}</b><small>${t.sub}</small>${App.mode === 'tt' ? `<div class="best">${best ? '最佳 ' + fmt(best.time) : '還沒有紀錄'}</div>` : ''}`;
      b.onclick = () => { Snd.play('click'); startRace(id); };
      box.appendChild(b);
    }
  }
}

// ───────────────────────── 比賽 ─────────────────────────
function rivals(n) {   // 其他 7 位對手（固定順序）
  return C.CHARS.map(c => c.id).filter(id => id !== App.ch).slice(0, n);
}
function newCpuBuilds() { App.cpuB = {}; for (const c of C.CHARS) App.cpuB[c.id] = randomBuild(); }
function startCup(cup) {
  App.cup = cup; App.cupIdx = 0;
  const all = [App.ch, ...rivals(7)];
  App.cupPts = all.map(id => ({ ch: id, pts: 0, human: id === App.ch }));
  newCpuBuilds();
  startRace(cup.tracks[0]);
}
function startRace(trackId) {
  App.me = 0; App.net = null;
  App.trackId = trackId; App.scene = 'race'; App.paused = false; App.doneShown = false; App.acc = 0;
  if (App.mode === 'tt') App.mirror = false;
  if (App.mode === 'race') newCpuBuilds();
  const def = defOf(trackId, App.mirror), T = built(trackId, App.mirror);
  let chars, humanSlot;
  if (App.mode === 'tt') { chars = [App.ch]; humanSlot = 0; }
  else if (App.mode === 'cup' && App.cupIdx > 0) {
    // 大獎賽第二場起：積分高的排後面
    const order = App.cupPts.slice().sort((a, b) => a.pts - b.pts);
    chars = order.map(o => o.ch); humanSlot = undefined;
    const hi = chars.indexOf(App.ch); chars.splice(hi, 1); chars.unshift(App.ch);
    // 人類放在陣列第 0 個；格位依積分由低到高（積分最高的排最後面）
    humanSlot = order.findIndex(o => o.human);
  } else { chars = [App.ch, ...rivals(7)]; humanSlot = 7; }
  const builds = chars.map((c, i) => i === 0 ? Save.d.build : (App.cpuB[c] || randomBuild()));
  const R = C.createRace({ track: T, chars, builds, human: 0, humanSlot, diff: App.mode === 'tt' ? 'normal' : App.diff, mode: App.mode === 'tt' ? 'tt' : 'race', seed: (Date.now() & 0xffff) + 7, countdown: 4 });
  App.R = R; App.hud = {};
  if (App.mode === 'cup') App.cupPts.forEach(p => { p.pts0 = p.pts; });
  RND.setTrack(def, T); RND.attachRace(R);
  // 計時賽：幽靈車（線上下載的優先，沒有就用自己的最佳紀錄）
  App.ghostRec = []; App.ghostPlay = null;
  let vsName = '';
  if (App.mode === 'tt') {
    const g = App.ghostVs && App.ghostVs.track === trackId ? App.ghostVs : localGhost(trackId);
    if (g) { App.ghostPlay = g; RND.setGhost(g.ch || App.ch, g.build); vsName = g.name ? `👻 ${g.name}` : '👻 自己的最佳紀錄'; }
  }
  show('hud'); buildMinimap(T);
  $('hudTrack').textContent = `${def.emoji} ${def.name}${App.mirror ? '（鏡像）' : ''}${vsName ? '　' + vsName : ''}`;
  $('bigMsg').textContent = ''; $('subMsg').textContent = ''; $('hudNet').textContent = '';
  $('startHint').classList.remove('hidden');
  Snd.music(App.mode === 'tt' ? null : ['taiwan', 'cat', 'island', 'star'][def.cup] || 'cat');
  App.lastCount = 99;
}
// 自己的最佳紀錄幽靈車：新版存壓縮字串（每秒 10 筆），舊版存陣列（每秒 20 筆）
function localGhost(trackId) {
  const s = Save.d.tt[trackId]; if (!s) return null;
  let pts = null, hz = 20;
  try { if (s.gh) { pts = Board.decodeGhost(s.gh); hz = 10; } else if (s.ghost) pts = s.ghost; } catch (e) { pts = null; }
  return pts && pts.length > 1 ? { track: trackId, pts, hz, ch: s.ch, build: s.b ? parseBuild(s.b) : null } : null;
}
function ghostAt(G, t) {   // 兩筆之間內插，看起來比較順
  const p = G.pts, f = Math.max(0, t) * G.hz, i = Math.floor(f);
  if (i >= p.length - 1) return p[p.length - 1];
  const a = p[i], b = p[i + 1], u = f - i, dh = Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3]));
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + dh * u];
}
function togglePause(force) {
  if (App.scene !== 'race' || (App.R && App.R.phase === 'done' && App.doneShown)) return;
  App.paused = force != null ? force : !App.paused;
  $('pause').classList.toggle('hidden', !App.paused);
  // 多人連線：比賽不會停（只是打開選單）
  $('pause').querySelector('h2').textContent = App.net ? '⏸ 選單（比賽還在進行）' : '⏸ 暫停中';
  $('pause').querySelector('[data-a=restart]').classList.toggle('hidden', !!App.net);
  $('pause').querySelector('[data-a=title]').textContent = App.net ? '離開房間回標題' : '離開回標題';
  if (Snd.ac && !App.net) { if (App.paused) Snd.ac.suspend(); else Snd.ac.resume(); }
}
function handleEvents(R) {
  const H = R.karts[App.me];
  for (const e of R.events) {
    const mine = e.k === App.me;
    switch (e.type) {
      case 'go': Snd.play('go'); flash('出發！', ''); $('startHint').classList.add('hidden'); break;
      case 'rocketStart': if (mine) { Snd.play('rocket'); flash('起步衝刺！', '', 1.2); } break;
      case 'stall': if (mine) flash('太早踩了…', '', 1); break;
      case 'coin': if (mine) Snd.play('coin'); break;
      case 'box': if (mine) Snd.play('box'); break;
      case 'got': if (mine) Snd.play('got'); break;
      case 'hit': if (mine) { Snd.play(e.kind === 'cloud' ? 'cloud' : 'hit'); if (e.lost) popText(`-${e.lost} 🐟`); } break;
      case 'block': if (mine) { Snd.play('block'); popText('擋住了！'); } break;
      case 'wall': if (mine) Snd.play('wall', e.power); break;
      case 'bump': if (mine) Snd.play('bump'); break;
      case 'mt': if (mine) { Snd.play('mt', e.tier); popText(['', '藍色加速！', '橘色加速！', '紫色超級加速！'][e.tier]); } break;
      case 'tier': if (mine) Snd.play('tier', e.tier); break;
      case 'pad': if (mine) Snd.play('pad'); break;
      case 'jump': if (mine) Snd.play('jump'); break;
      case 'land': if (mine) Snd.play('land'); break;
      case 'use': if (mine) Snd.play(e.item === 'rocket' ? 'rocket' : e.item); else if (e.item === 'paw') Snd.play('paw'); break;
      case 'paw': if (!mine) flash('⚡ 貓爪閃電！', '', 1); break;
      case 'lap':
        if (mine) {
          const left = R.laps - e.lap + 1;
          if (e.lap === R.laps) { Snd.play('final'); flash('最後一圈！', `上一圈 ${fmt(e.time)}`, 1.6); }
          else if (left > 0) { Snd.play('lap'); flash(`第 ${e.lap} 圈`, `上一圈 ${fmt(e.time)}`, 1.3); }
        }
        break;
      case 'finish': if (mine && !e.remote) { Snd.play('finish'); Snd.music(null); flash(App.mode === 'tt' ? '完成！' : `第 ${H.rank + 1} 名！`, fmt(e.time), 3); } break;
    }
  }
}
let msgT = 0;
function flash(big, sub, dur) { $('bigMsg').textContent = big; $('subMsg').textContent = sub || ''; msgT = dur || 0.9; $('bigMsg').classList.remove('pop'); void $('bigMsg').offsetWidth; $('bigMsg').classList.add('pop'); }
function popText(t) { const el = document.createElement('div'); el.className = 'popTxt'; el.textContent = t; $('hud').appendChild(el); setTimeout(() => el.remove(), 1100); }

// ───────────────────────── HUD ─────────────────────────
let mini = null;
function buildMinimap(T) {
  const cv = $('mini'), g = cv.getContext('2d'), S = cv.width;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
  const sc = (S - 24) / Math.max(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const P = (x, z) => [S / 2 + (x - mx) * sc, S / 2 + (z - mz) * sc];
  const bg = document.createElement('canvas'); bg.width = bg.height = S; const b = bg.getContext('2d');
  b.lineCap = b.lineJoin = 'round';
  for (const [w, c] of [[T.wall * 2 * sc + 6, 'rgba(0,0,0,.45)'], [T.half * 2 * sc + 2, 'rgba(255,255,255,.9)']]) {
    b.strokeStyle = c; b.lineWidth = Math.max(3, w); b.beginPath();
    for (let i = 0; i <= T.N; i += 3) { const [x, y] = P(T.x[i % T.N], T.z[i % T.N]); i ? b.lineTo(x, y) : b.moveTo(x, y); }
    b.closePath(); b.stroke();
  }
  // 捷徑（橘色虛線）
  for (const Cu of T.cuts || []) {
    for (const [w, c, dash] of [[Cu.half * 2 * sc + 4, 'rgba(0,0,0,.4)', []], [Math.max(2, Cu.half * 2 * sc - 1), '#ffb35c', [5, 4]]]) {
      b.strokeStyle = c; b.lineWidth = Math.max(2, w); b.setLineDash(dash); b.beginPath();
      for (let i = 0; i < Cu.n; i += 2) { const [x, y] = P(Cu.x[i], Cu.z[i]); i ? b.lineTo(x, y) : b.moveTo(x, y); }
      b.stroke();
    }
    b.setLineDash([]);
  }
  const [sx, sy] = P(T.x[0], T.z[0]); b.fillStyle = '#ff5fa2'; b.fillRect(sx - 4, sy - 4, 8, 8);
  mini = { g, bg, P, S };
}
function drawMinimap(R) {
  if (!mini) return;
  const { g, bg, P, S } = mini;
  g.clearRect(0, 0, S, S); g.drawImage(bg, 0, 0);
  for (let i = R.karts.length - 1; i >= 0; i--) {
    const k = R.karts[(i + App.me + 1) % R.karts.length], [x, y] = P(k.x, k.z), me = k.id === App.me;   // 自己最後畫（在最上面）
    g.fillStyle = C.CHAR[k.ch].kart; g.strokeStyle = k.human || me ? '#fff' : '#222'; g.lineWidth = me ? 3 : k.human ? 2.2 : 1.5;
    g.beginPath(); g.arc(x, y, me ? 7 : k.human ? 6 : 5, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  if (App.ghostPlay && RND.ghost && RND.ghost.visible) { const [x, y] = P(RND.ghost.position.x, RND.ghost.position.z); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
}
const ROLL = Object.keys(C.ITEMS);
function updateHud(R, fdt) {
  const k = R.karts[App.me], h = App.hud;
  if (App.net) mpHud(R, k);
  if (R.t > 0.5 && !h.hintOff) { h.hintOff = true; $('startHint').classList.add('hidden'); }
  const rank = k.rank + 1;
  if (h.rank !== rank || h.n !== R.karts.length) {
    h.rank = rank; h.n = R.karts.length;
    $('hudRank').innerHTML = App.mode === 'tt' ? '' : `<b>${rank}</b><small>/${R.karts.length}</small>`;
    $('hudRank').className = 'r' + Math.min(rank, 4);
  }
  const lap = C.clamp(k.lap, 1, R.laps);
  const time = k.finished ? k.finishT : Math.max(0, R.t);
  $('hudLap').textContent = `圈數 ${lap}/${R.laps}`;
  $('hudTime').textContent = fmt(time);
  $('hudCoins').textContent = `🐟 × ${k.coins}`;
  let icon = '';
  if (k.roll > 0) icon = C.ITEMS[ROLL[Math.floor(R.t * 14) % ROLL.length]].icon;
  else if (k.item) icon = C.ITEMS[k.item].icon + (k.stock > 1 ? `<sub>×${k.stock}</sub>` : '');
  if (h.icon !== icon) { h.icon = icon; $('hudItem').innerHTML = icon; $('hudItem').classList.toggle('rolling', k.roll > 0); $('tItem').classList.toggle('ready', !!k.item && k.roll <= 0); }
  $('hudSpeed').textContent = `${Math.round(Math.max(0, k.sp) * 3.6)} km/h`;
  // 倒數
  if (R.t < 0) {
    const n = Math.ceil(-R.t);
    if (n <= 3 && n !== App.lastCount) { App.lastCount = n; Snd.play('count'); flash(String(n), '', 1); }
  }
  if (msgT > 0) { msgT -= fdt; if (msgT <= 0) { $('bigMsg').textContent = ''; $('subMsg').textContent = ''; } }
  // 甩尾集氣條
  const dm = $('driftMeter');
  if (k.drift) { dm.classList.remove('hidden'); dm.dataset.tier = k.tier; dm.firstElementChild.style.width = Math.min(100, k.charge / 2.5 * 100) + '%'; } else dm.classList.add('hidden');
  drawMinimap(R);
}

// ───────────────────────── 結果 ─────────────────────────
function showResults() {
  if (App.net) return mpResults();
  const R = App.R, rows = C.results(R);
  App.scene = 'results'; App.doneShown = true; show('results');
  Snd.music('win');
  const T = R.T, def = TRACK[App.trackId];
  let html = '', title = '', btns = '';
  const me = R.karts[0];
  let gain = 0;
  if (App.mode === 'tt') {
    const k = me, prev = Save.d.tt[App.trackId], time = k.finishT;
    const isBest = !prev || time < prev.time;
    let gh = null; try { gh = Board.encodeGhost(App.ghostRec, 20); } catch (e) { gh = null; }
    if (isBest) { Save.d.tt[App.trackId] = { time, ch: App.ch, laps: k.lapTimes.slice(), gh, b: buildStr(Save.d.build) }; gain = prev ? 3 : 2; }
    App.lastRun = { track: App.trackId, time, ch: App.ch, b: buildStr(Save.d.build), ghost: App.ghostRec.slice(), sent: false };
    title = isBest ? '🏆 新紀錄！' : '計時賽結果';
    const vs = App.ghostPlay && App.ghostPlay.name ? `<div class="prev">👻 對手 ${esc(App.ghostPlay.name)}：${fmt(App.ghostPlay.t)}（${time < App.ghostPlay.t ? `你贏了 ${(App.ghostPlay.t - time).toFixed(2)} 秒！` : `差 ${(time - App.ghostPlay.t).toFixed(2)} 秒`}）</div>` : '';
    html = `<div class="ttBox"><div class="big">${fmt(time)}</div>${k.lapTimes.map((t, i) => `<div>第 ${i + 1} 圈　${fmt(t)}</div>`).join('')}<div class="prev">${prev ? (isBest ? `舊紀錄 ${fmt(prev.time)}（快了 ${(prev.time - time).toFixed(2)} 秒）` : `最佳紀錄 ${fmt(prev.time)}（差 ${(time - prev.time).toFixed(2)} 秒）`) : '第一筆紀錄！下次會有幽靈車陪你跑'}</div>${vs}</div><div id="upMsg" class="upMsg"></div>`;
    btns = `<button class="btn" data-a="again">再跑一次</button><button class="btn green" data-a="upload">🌐 上傳排行榜</button><button class="btn blue" data-a="tracks">換賽道</button><button class="btn gray" data-a="title">回標題</button>`;
  } else {
    title = `${def.emoji} ${def.name}`;
    if (App.mode === 'cup') for (const r of rows) { const e = App.cupPts.find(p => p.ch === r.ch); e.pts += r.pts; }
    html = '<table class="res">' + rows.map(r => `<tr class="${r.human ? 'me' : ''}"><td class="p">${r.pos + 1}</td><td><span class="dot" style="background:${C.CHAR[r.ch].kart}"></span>${C.CHAR[r.ch].name}</td><td>${r.finished ? fmt(r.time) : '≈ ' + fmt(r.time)}</td>${App.mode === 'cup' ? `<td class="pts">+${r.pts}</td>` : ''}</tr>`).join('') + '</table>';
    if (App.mode === 'cup') {
      const last = App.cupIdx >= App.cup.tracks.length - 1;
      btns = last ? `<button class="btn" data-a="cupEnd">看總成績</button>` : `<button class="btn" data-a="cupNext">下一場：${TRACK[App.cup.tracks[App.cupIdx + 1]].name}</button>`;
      btns += `<button class="btn gray" data-a="title">放棄回標題</button>`;
    } else btns = `<button class="btn" data-a="again">再比一次</button><button class="btn blue" data-a="tracks">換賽道</button><button class="btn gray" data-a="title">回標題</button>`;
    // 小魚乾：撿到的 + 名次獎勵
    gain = me.coins + ([5, 3, 2, 1][me.rank] || 0);
  }
  if (gain) { Save.d.fish += gain; }
  Save.put();
  const fishLine = gain ? `<div class="fishGain">🐟 +${gain} 小魚乾（現在有 ${Save.d.fish}）</div>` : '';
  $('resTitle').textContent = title; $('resBody').innerHTML = html + fishLine; $('resBtns').innerHTML = btns;
  void T;
}
function showCupEnd() {
  App.scene = 'cupEnd'; show('results');
  const st = App.cupPts.slice().sort((a, b) => b.pts - a.pts);
  const pos = st.findIndex(s => s.human) + 1;
  let extra = '';
  if (pos <= 3) {
    const c = Save.d.cups[App.cup.id] = Save.d.cups[App.cup.id] || {}, key = medalKey();
    if (!c[key] || pos < c[key]) c[key] = pos;
    const bonus = [20, 10, 5][pos - 1]; Save.d.fish += bonus;
    extra += `<div class="fishGain">🐟 大獎賽獎金 +${bonus}（現在有 ${Save.d.fish}）</div>`;
    if (pos === 1 && !Save.d.mirrorOK) { Save.d.mirrorOK = true; extra += '<div class="unlock">🪞 解鎖「鏡像模式」！賽道左右相反，在選賽道畫面打開</div>'; }
    Save.put();
  }
  $('resTitle').textContent = `${App.cup.emoji} ${App.cup.name} 總成績（${C.DIFFS.find(d => d.id === App.diff).name}${App.mirror ? '・鏡像' : ''}）`;
  const trophy = pos <= 3 ? `<div class="trophy">${['🥇', '🥈', '🥉'][pos - 1]}</div><div class="trophyTxt">${['冠軍！太厲害了！', '亞軍！很棒喔！', '季軍！再接再厲！'][pos - 1]}</div>` : `<div class="trophyTxt">第 ${pos} 名，再挑戰一次吧！</div>`;
  $('resBody').innerHTML = trophy + extra + '<table class="res">' + st.map((s, i) => `<tr class="${s.human ? 'me' : ''}"><td class="p">${i + 1}</td><td><span class="dot" style="background:${C.CHAR[s.ch].kart}"></span>${C.CHAR[s.ch].name}</td><td class="pts">${s.pts} 分</td></tr>`).join('') + '</table>';
  $('resBtns').innerHTML = `<button class="btn" data-a="cupAgain">再挑戰一次</button><button class="btn blue" data-a="tracks">選其他大獎賽</button><button class="btn gray" data-a="title">回標題</button>`;
  Snd.play('finish');
}
// ───────────────────────── 車庫（用小魚乾買零件） ─────────────────────────
const GR = { tab: 'body', prev: null };
const STAT_KEYS = [['spd', '極速'], ['acc', '加速'], ['hdl', '操控'], ['wt', '重量'], ['off', '越野']];
const STAT_RANGE = (() => {   // 所有角色 × 車身 × 輪胎的最小～最大值，換算成能力條
  const r = {}; for (const [k] of STAT_KEYS) r[k] = [1e9, -1e9];
  for (const c of PLAYABLE) for (const bo of C.BODIES) for (const w of C.WHEELS) { const s = C.kartStats(c.id, { body: bo.id, wheel: w.id }); for (const [k] of STAT_KEYS) { r[k][0] = Math.min(r[k][0], s[k]); r[k][1] = Math.max(r[k][1], s[k]); } }
  return r;
})();
const statPct = (k, v) => Math.round(15 + 85 * (v - STAT_RANGE[k][0]) / ((STAT_RANGE[k][1] - STAT_RANGE[k][0]) || 1));
function goGarage() {
  App.garageFrom = App.scene === 'chars' ? 'chars' : 'title';
  App.scene = 'garage'; show('garage'); GR.prev = null;
  renderGarage(true);
}
function previewBuild() { const b = Object.assign({}, Save.d.build); if (GR.prev) b[GR.prev.kind] = GR.prev.id; return b; }
function swatch(id) { return id === 'auto' ? C.CHAR[App.ch].kart : id === 'gold' ? 'linear-gradient(135deg,#fff3a0,#ffb020 50%,#fff3a0)' : id; }
function renderGarage(reshow) {
  syncFish();
  $('gChar').textContent = `車手：${C.CHAR[App.ch].name}`;
  $('gTabs').innerHTML = PART_TAB.map(([k, n]) => `<button class="gtab${k === GR.tab ? ' sel' : ''}" data-g-tab="${k}">${n}</button>`).join('');
  const own = Save.d.own[GR.tab];
  $('gList').innerHTML = PARTS[GR.tab].map(p => {
    const owned = own.includes(p.id), eq = Save.d.build[GR.tab] === p.id, pv = GR.prev && GR.prev.kind === GR.tab && GR.prev.id === p.id;
    const icon = GR.tab === 'color' ? `<span class="sw" style="background:${swatch(p.id)}"></span>` : `<span class="ic">${p.icon || ''}</span>`;
    return `<button class="part${eq ? ' eq' : ''}${pv ? ' pv' : ''}${owned ? '' : ' lock'}" data-g-part="${esc(p.id)}">${icon}<b>${p.name}</b><small>${eq ? '✅ 使用中' : owned ? '已擁有' : `🐟 ${p.price}`}</small></button>`;
  }).join('');
  // 右邊：零件說明＋能力比較
  const kind = GR.prev ? GR.prev.kind : GR.tab, p = partOf(kind, GR.prev ? GR.prev.id : Save.d.build[kind]);
  const now = C.kartStats(App.ch, Save.d.build), nb = C.kartStats(App.ch, previewBuild());
  const bars = STAT_KEYS.map(([k, n]) => {
    const a = statPct(k, now[k]), b = statPct(k, nb[k]), d = b - a;
    return `<div class="stat"><span>${n}</span><i><em style="width:${b}%"></em></i><span class="delta ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : ''}</span></div>`;
  }).join('');
  let act = '';
  if (GR.prev) {
    const can = Save.d.fish >= p.price;
    act = `<button class="btn${can ? ' green' : ' gray'}" data-a="buy"${can ? '' : ' disabled'}>購買 🐟 ${p.price}</button>${can ? '' : `<div class="need">還差 ${p.price - Save.d.fish} 隻小魚乾，去比賽賺吧！</div>`}`;
  }
  $('gInfo').innerHTML = `<h3>${GR.tab === 'color' || kind === 'color' ? '' : (p.icon || '') + ' '}${p.name}</h3><p>${p.desc || (kind === 'color' ? '換一個車身顏色' : kind === 'acc' ? '戴在車手身上的小裝飾' : '')}</p>${bars}<div class="gAct">${act}</div>`;
  if (reshow) RND.showcase(App.ch, previewBuild(), true);
}
function buyPart() {
  if (!GR.prev) return;
  const p = partOf(GR.prev.kind, GR.prev.id);
  if (Save.d.fish < p.price) return;
  Save.d.fish -= p.price; Save.d.own[GR.prev.kind].push(p.id); Save.d.build[GR.prev.kind] = p.id; GR.prev = null; Save.put();
  Snd.play('box'); renderGarage(true);
}
$('garage').addEventListener('click', e => {
  const t = e.target.closest('[data-g-tab]'), p = e.target.closest('[data-g-part]');
  if (t) { Snd.play('click'); GR.tab = t.dataset.gTab; renderGarage(false); }
  else if (p) {
    Snd.play('click');
    const id = p.dataset.gPart;
    if (Save.d.own[GR.tab].includes(id)) { Save.d.build[GR.tab] = id; GR.prev = null; Save.put(); }
    else GR.prev = { kind: GR.tab, id };
    renderGarage(true);
  }
});

// ───────────────────────── 線上排行榜 ─────────────────────────
const BD = { track: TRACKS[0].id, rows: null, err: null, busy: false, seq: 0 };
function goBoard(track) {
  App.scene = 'board'; show('board'); if (track) BD.track = track;
  $('bTracks').innerHTML = CUPS.map(cup => cup.tracks.map(id => `<button class="chip${id === BD.track ? ' sel' : ''}" data-b-track="${id}">${TRACK[id].emoji} ${TRACK[id].name}</button>`).join('')).join('');
  loadBoard();
}
async function loadBoard() {
  const seq = ++BD.seq; BD.rows = null; BD.err = null; renderBoard();
  try { const rows = await Board.top(BD.track); if (seq === BD.seq) BD.rows = rows; }
  catch (e) { if (seq === BD.seq) BD.err = e; }
  if (seq === BD.seq) renderBoard();
}
function renderBoard() {
  for (const c of document.querySelectorAll('#bTracks .chip')) c.classList.toggle('sel', c.dataset.bTrack === BD.track);
  const def = TRACK[BD.track], mine = Save.d.mine[BD.track] || [], my = Save.d.tt[BD.track];
  let html = `<div class="bHead"><b>${def.emoji} ${def.name}</b><span>我的最佳：${my ? fmt(my.time) : '還沒有紀錄'}</span></div>`;
  if (BD.err) html += '<div class="bNote">😿 連不上排行榜。請檢查網路，或排行榜還沒開放。</div>';
  else if (!BD.rows) html += '<div class="bNote">讀取中…</div>';
  else if (!BD.rows.length) html += '<div class="bNote">還沒有人上傳，去計時賽搶第一名吧！</div>';
  else html += '<table class="res">' + BD.rows.map((r, i) => { const ch = C.CHAR[r.c]; return `<tr class="${mine.includes(r.id) ? 'me' : ''}"><td class="p">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</td><td class="nm">${esc(r.n)}</td><td><span class="dot" style="background:${ch ? ch.kart : '#999'}"></span>${ch ? ch.name : '?'}</td><td>${fmt(r.t / 1000)}</td><td class="vs"><button class="btn small blue" data-a="vs" data-i="${i}">👻 比賽</button></td></tr>`; }).join('') + '</table>';
  $('bList').innerHTML = html;
  $('bTop').classList.toggle('hidden', !(BD.rows && BD.rows.length));
  $('bMsg').textContent = '';
}
$('bTracks').addEventListener('click', e => { const c = e.target.closest('[data-b-track]'); if (!c || c.dataset.bTrack === BD.track) return; Snd.play('click'); BD.track = c.dataset.bTrack; loadBoard(); });
async function raceVs(i) {
  const r = BD.rows && BD.rows[i]; if (!r || BD.busy) return;
  BD.busy = true; $('bMsg').textContent = '下載幽靈車中…';
  try {
    const pts = await Board.ghost(BD.track, r.id);
    if (!pts || pts.length < 2) { $('bMsg').textContent = '這筆紀錄沒有幽靈車資料'; return; }
    if (App.scene !== 'board') return;
    App.mode = 'tt'; App.mirror = false;
    App.ghostVs = { track: BD.track, pts, hz: 10, ch: C.CHAR[r.c] ? r.c : 'mochi', build: parseBuild(r.b), name: r.n, t: r.t / 1000 };
    startRace(BD.track);
  } catch (e) { $('bMsg').textContent = '下載失敗，請稍後再試'; }
  finally { BD.busy = false; }
}
// 計時賽結果 → 輸入暱稱 → 上傳
function openNameDlg() {
  if (!App.lastRun || App.lastRun.sent) return;
  $('nameIn').value = Save.d.set.name || ''; $('nameMsg').textContent = '';
  $('nameDlg').classList.remove('hidden'); setTimeout(() => $('nameIn').focus(), 60);
}
function upMsg(t) { const el = $('upMsg'); if (el) el.textContent = t; }
async function doUpload() {
  const L = App.lastRun; if (!L || L.sent) return;
  const n = $('nameIn').value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 10);
  if (!n) { $('nameMsg').textContent = '請輸入暱稱（最多 10 個字）'; return; }
  Save.d.set.name = n; Save.put(); $('nameDlg').classList.add('hidden');
  L.sent = true;
  const btn = document.querySelector('#resBtns [data-a=upload]');
  if (btn) { btn.disabled = true; btn.textContent = '上傳中…'; }
  upMsg('');
  try {
    const id = await Board.submit(L.track, { n, t: L.time, c: L.ch, b: L.b }, L.ghost, 20);
    if (!id) throw new Error('no id');
    const list = Save.d.mine[L.track] = Save.d.mine[L.track] || []; list.push(id); if (list.length > 30) list.shift(); Save.put();
    let rank = '';
    try { const rows = await Board.top(L.track); const i = rows.findIndex(r => r.id === id); rank = i >= 0 ? `目前排第 ${i + 1} 名！` : '這次沒進前 50 名，再加油！'; } catch (e) { /* 只是查名次 */ }
    upMsg('✅ 上傳成功！' + rank);
    if (btn) btn.textContent = '✅ 已上傳';
  } catch (e) {
    L.sent = false; upMsg('❌ 上傳失敗（網路不穩，或排行榜還沒開放）');
    if (btn) { btn.disabled = false; btn.textContent = '🌐 再試一次'; }
  }
}
$('nameIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doUpload(); } });
$('lbCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); mpJoin(); } });
$('lbName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  Snd.init(); Snd.play('click');
  const a = b.dataset.a;
  if (a === 'cup' || a === 'race' || a === 'tt') goChars(a);
  else if (a === 'next') goTracks();
  else if (a === 'title') { togglePause(false); if (Net.code) mpLeave(); goTitle(); }
  else if (a.startsWith('lb')) mpAction(a, b);
  else if (a === 'back') { if (App.scene === 'tracks' || (App.scene === 'garage' && App.garageFrom === 'chars')) goChars(App.mode); else goTitle(); }
  else if (a === 'garage') goGarage();
  else if (a === 'buy') buyPart();
  else if (a === 'board') goBoard(App.trackId && TRACK[App.trackId] ? App.trackId : null);
  else if (a === 'vs') raceVs(+b.dataset.i || 0);
  else if (a === 'upload') openNameDlg();
  else if (a === 'nameOk') doUpload();
  else if (a === 'nameCancel') $('nameDlg').classList.add('hidden');
  else if (a === 'mirror') { if (Save.d.mirrorOK) { Save.d.set.mirror = !App.mirror; Save.put(); goTracks(); } }
  else if (a === 'quality') { Save.d.set.q = Save.d.set.q === 'low' ? 'high' : 'low'; Save.put(); syncToggles(); setTimeout(() => location.reload(), 150); }
  else if (a === 'again') startRace(App.trackId);
  else if (a === 'tracks') goTracks();
  else if (a === 'cupNext') { App.cupIdx++; startRace(App.cup.tracks[App.cupIdx]); }
  else if (a === 'cupEnd') showCupEnd();
  else if (a === 'cupAgain') startCup(App.cup);
  else if (a === 'resume') togglePause(false);
  else if (a === 'restart') { togglePause(false); if (App.mode === 'cup') { App.cupPts.forEach(p => p.pts = p.pts0 == null ? p.pts : p.pts0); } startRace(App.trackId); }
  else if (a === 'help') $('help').classList.remove('hidden');
  else if (a === 'closeHelp') $('help').classList.add('hidden');
  else if (a === 'sfx') { Snd.set('sfx', !Save.d.set.sfx); syncToggles(); }
  else if (a === 'music') { Snd.set('music', !Save.d.set.music); syncToggles(); }
  else if (a === 'pause') togglePause(true);
});
for (const b of document.querySelectorAll('#diffRow button')) b.addEventListener('click', () => { App.diff = b.dataset.d; Save.d.set.diff = App.diff; Save.put(); renderChars(); });
function syncToggles() { for (const el of document.querySelectorAll('[data-a=sfx]')) el.textContent = Save.d.set.sfx ? '🔊 音效：開' : '🔇 音效：關'; for (const el of document.querySelectorAll('[data-a=music]')) el.textContent = Save.d.set.music ? '🎵 音樂：開' : '🎵 音樂：關'; for (const el of document.querySelectorAll('[data-a=quality]')) el.textContent = Save.d.set.q === 'low' ? '🔋 畫質：省電' : '✨ 畫質：高'; }

// ───────────────────────── 多人連線（第三階段） ─────────────────────────
// 每支手機模擬自己的車；房主另外負責電腦車、斷線接手、判定比賽結束
// 別人的車：照收到的狀態往回 0.1～0.7 秒內插顯示（網路慢就自動拉長）
const MP = { code: '', msg: '', busy: false, set: { mode: 'race', track: TRACKS[0].id, cup: CUPS[0].id, diff: 'normal' }, joinT: 0,
  rid: -1, cfg: null, res: null, bufs: {}, seen: {}, lastRecv: {}, evq: [], log: [], seq: 0, delay: 0.15, lags: [], tk: [], paid: {}, cupPaid: -1, cupBonus: 0,
  startPerf: 0, lastSend: -99, lastFrame: 0, hostPid: '', wait: false, resOk: true, resT: 0, html: {} };
const GRACE = 30;   // 第一位玩家衝線後，其他人最多再跑 30 秒
const mpParse = s => { try { return typeof s === 'string' ? JSON.parse(s) : null; } catch (e) { return null; } };
const setHtml = (id, h) => { if (MP.html[id] !== h) { MP.html[id] = h; $(id).innerHTML = h; } };
function mpProfile() { return { n: Save.d.set.name || '玩家', c: App.ch, b: buildStr(Save.d.build), j: MP.joinT, hb: Math.round(Net.now()) }; }
function mpPlayers() {
  const pl = (Net.room && Net.room.pl) || {}, h = Net.room && Net.room.h, out = [];
  for (const id in pl) { const p = mpParse(pl[id]); if (p) out.push(Object.assign({ id }, p)); }
  return out.sort((a, b) => (b.id === h) - (a.id === h) || (a.j || 0) - (b.j || 0) || (a.id < b.id ? -1 : 1));
}
function mpSetText(S) {
  const cup = CUPS.find(c => c.id === S.cup) || CUPS[0], t = TRACK[S.track] || TRACKS[0], d = C.DIFFS.find(x => x.id === S.diff) || C.DIFFS[1];
  return `${S.mode === 'cup' ? `🏆 大獎賽・${cup.emoji} ${cup.name}` : `🏁 單場比賽・${t.emoji} ${t.name}`}・電腦 ${d.name}`;
}
function mpReset() {
  Object.assign(MP, { rid: -1, cfg: null, res: null, bufs: {}, seen: {}, lastRecv: {}, evq: [], log: [], seq: 0, lags: [], tk: [], wait: false, html: {} });
}
function goLobby(msg) {
  if (App.R || App.scene === 'race' || App.scene === 'results' || App.scene === 'cupEnd') { const t = TRACKS[Math.floor(Math.random() * TRACKS.length)]; RND.setTrack(t, built(t.id)); }
  App.scene = 'lobby'; App.R = null; App.net = null; App.me = 0; App.paused = false;
  $('pause').classList.add('hidden'); show('lobby');
  if (msg != null) MP.msg = msg;
  MP.html = {};
  Snd.music('title');
  renderLobby();
}
function renderLobby() {
  const inRoom = !!Net.code;
  $('lbEntry').classList.toggle('hidden', inRoom); $('lbRoom').classList.toggle('hidden', !inRoom);
  $('lbMsg').textContent = MP.msg || '';
  if (!inRoom) {
    if (document.activeElement !== $('lbName') && !$('lbName').value) $('lbName').value = Save.d.set.name || '';
    if (MP.code && document.activeElement !== $('lbCode') && !$('lbCode').value) $('lbCode').value = MP.code;
    return;
  }
  const r = Net.room || {}, pls = mpPlayers(), racing = r.st === 'race';
  $('lbCodeShow').textContent = Net.code;
  setHtml('lbPlayers', pls.map(p => { const c = C.CHAR[p.c] || PLAYABLE[0]; return `<div class="lbP${p.id === Net.pid ? ' me' : ''}"><span class="dot" style="background:${c.kart}"></span><div class="lbPn"><b>${esc(p.n)}</b><small>${esc(c.name)}${p.id === r.h ? '<i>👑房主</i>' : ''}${p.id === Net.pid ? '<i>你</i>' : ''}</small></div></div>`; }).join('')
    + (pls.length < 4 ? `<div class="lbP empty">還可以再加入 ${4 - pls.length} 人・空位由電腦補滿 8 台</div>` : ''));
  setHtml('lbChars', PLAYABLE.map(c => `<button class="chip${c.id === App.ch ? ' sel' : ''}" data-a="lbChar" data-c="${c.id}"><span class="dot" style="background:${c.kart}"></span>${c.name}</button>`).join(''));
  const S = Net.host ? MP.set : (mpParse(r.set) || MP.set);
  if (Net.host) {
    const sel = S.mode === 'race'
      ? CUPS.map(cup => `<optgroup label="${cup.emoji} ${cup.name}">${cup.tracks.map(id => `<option value="${id}"${id === S.track ? ' selected' : ''}>${TRACK[id].emoji} ${TRACK[id].name}</option>`).join('')}</optgroup>`).join('')
      : CUPS.map(cup => `<option value="${cup.id}"${cup.id === S.cup ? ' selected' : ''}>${cup.emoji} ${cup.name}（${cup.tracks.map(id => TRACK[id].name).join('・')}）</option>`).join('');
    setHtml('lbSet', `<div class="lbSub">比賽設定</div>
      <div class="lbChips"><button class="chip${S.mode === 'race' ? ' sel' : ''}" data-a="lbMode" data-m="race">🏁 單場比賽</button><button class="chip${S.mode === 'cup' ? ' sel' : ''}" data-a="lbMode" data-m="cup">🏆 大獎賽（4 場）</button></div>
      <select id="lbSel">${sel}</select>
      <div class="lbChips"><span>電腦強度</span>${C.DIFFS.map(d => `<button class="chip${d.id === S.diff ? ' sel' : ''}" data-a="lbDiff" data-d="${d.id}">${d.name}</button>`).join('')}</div>`);
  } else setHtml('lbSet', `<div class="lbSub">比賽設定（房主決定）</div><div class="lbInfo">${esc(mpSetText(S))}<small>${racing ? '⏳ 比賽進行中，這場結束後就能一起玩' : '⏳ 等房主按「開始比賽」…'}</small></div>`);
  $('lbStart').classList.toggle('hidden', !Net.host);
  $('lbStart').disabled = racing || MP.busy;
}
document.addEventListener('change', e => {
  if (e.target.id !== 'lbSel' || !Net.host) return;
  if (MP.set.mode === 'race') MP.set.track = e.target.value; else MP.set.cup = e.target.value;
  mpPushSet();
});
function mpPushSet() { if (Net.host) Net.put('set', JSON.stringify(MP.set)).catch(() => {}); renderLobby(); }
function mpName() {
  const n = $('lbName').value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 10);
  if (!n) { MP.msg = '請先輸入暱稱（最多 10 個字）'; renderLobby(); $('lbName').focus(); return null; }
  Save.d.set.name = n; Save.put(); return n;
}
async function mpCreate() {
  if (MP.busy || !mpName()) return;
  MP.busy = true; MP.msg = '建立房間中…'; renderLobby();
  mpReset(); MP.joinT = Date.now(); Net.onChange = mpRoom; Net.onSnap = mpSnap;
  try { await Net.create(mpProfile()); MP.msg = ''; Net.put('set', JSON.stringify(MP.set)).catch(() => {}); }
  catch (e) { Net.leave(); MP.msg = '😿 建立房間失敗，請檢查網路（或連線功能還沒開放）'; }
  MP.busy = false; renderLobby();
}
async function mpJoin() {
  if (MP.busy || !mpName()) return;
  const code = $('lbCode').value.replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) { MP.msg = '請輸入 4 位數的房號'; renderLobby(); return; }
  MP.busy = true; MP.msg = '加入房間中…'; renderLobby();
  mpReset(); MP.joinT = Date.now(); Net.onChange = mpRoom; Net.onSnap = mpSnap;
  try { await Net.join(code, mpProfile()); MP.msg = ''; MP.code = code; }
  catch (e) {
    Net.leave();
    MP.msg = { notfound: '找不到這個房間，請確認房號', full: '這個房間已經滿了（最多 4 人）', closed: '這個房間已經關閉了' }[e.message] || '😿 連不上，請檢查網路（或連線功能還沒開放）';
  }
  MP.busy = false; renderLobby();
}
function mpShare() {
  const url = location.origin + location.pathname + '?room=' + Net.code, text = `一起來玩喵喵卡丁車！房號 ${Net.code}`;
  const say = m => { MP.msg = m; renderLobby(); };
  if (navigator.share) navigator.share({ title: '喵喵卡丁車', text, url }).catch(() => {});
  else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text + ' ' + url).then(() => say('✅ 已複製邀請連結，貼給朋友就能加入'), () => say(url));
  else say(url);
}
function mpLeave() { Net.leave(); mpReset(); App.net = null; MP.msg = ''; }
function mpClosed(msg) { Net.leave(); mpReset(); App.net = null; goLobby(msg); }
function mpAction(a, b) {
  if (a === 'lbGo') { if (!Net.code) MP.msg = ''; goLobby(); }
  else if (a === 'lbExit') { if (Net.code) mpLeave(); MP.msg = ''; goTitle(); }
  else if (a === 'lbCreate') mpCreate();
  else if (a === 'lbJoin') mpJoin();
  else if (a === 'lbShare') mpShare();
  else if (a === 'lbChar') { App.ch = b.dataset.c; Save.d.set.ch = App.ch; Save.put(); Snd.play('meow'); Net.setProfile(mpProfile()); renderLobby(); }
  else if (a === 'lbMode') { MP.set.mode = b.dataset.m; mpPushSet(); }
  else if (a === 'lbDiff') { MP.set.diff = b.dataset.d; mpPushSet(); }
  else if (a === 'lbStart' || a === 'lbAgain') hostStart();
  else if (a === 'lbNext') hostNext();
  else if (a === 'lbLobby') { if (Net.host) Net.patch({ st: 'lobby', res: null }).catch(() => {}); App.net = null; goLobby(''); }
  else if (a === 'lbLeave') { mpLeave(); goTitle(); }
  else if (a === 'lbCupEnd') mpCupEnd();
}
// 房間資料有變動
function mpRoom() {
  if (!Net.code) return;
  const r = Net.room;
  if (!r || !r.h) { mpClosed('房主離開了，房間已經關閉'); return; }
  MP.hostPid = r.h;
  if (!Net.host && r.pl && !r.pl[Net.pid] && App.scene === 'lobby') { mpClosed('你已經離開房間（太久沒有連線）'); return; }
  const cfg = mpParse(r.cfg);
  if (r.st === 'race' && cfg && cfg.rid > MP.rid) mpStart(cfg);
  else if (r.st === 'lobby' && App.net) { goLobby(''); return; }
  if (App.net && !MP.res && r.res) { const res = mpParse(r.res); if (res && res.rid === MP.rid) mpGotRes(res); }
  if (App.scene === 'lobby') renderLobby();
}
const mpOwner = i => { const g = MP.cfg.grid[i]; return g && g.p && !MP.tk.includes(i) ? g.p : MP.hostPid; };
const mpOwns = i => mpOwner(i) === Net.pid;
function mpTags() { RND.setTags(MP.cfg.grid.map((g, i) => g.p && i !== App.me ? { text: (MP.tk.includes(i) ? '🤖 ' : '') + g.n, color: (C.CHAR[g.c] || PLAYABLE[0]).kart } : null)); }
function mpStart(cfg) {
  Object.assign(MP, { rid: cfg.rid, cfg, res: null, bufs: {}, seen: {}, lastRecv: {}, evq: [], log: [], seq: 0, lags: [], delay: 0.15, tk: (cfg.tk || []).slice(), lastSend: -99, resOk: true });
  const me = cfg.grid.findIndex(g => g.p === Net.pid);
  if (me < 0) { MP.wait = true; if (App.scene === 'lobby') renderLobby(); return; }   // 比賽開始後才加入：等下一場
  MP.wait = false;
  $('pause').classList.add('hidden'); $('help').classList.add('hidden'); $('nameDlg').classList.add('hidden');
  const T = built(cfg.track), def = defOf(cfg.track, false);
  const humans = cfg.grid.map((g, i) => (g.p && !MP.tk.includes(i) ? i : -1)).filter(i => i >= 0);
  const R = C.createRace({ track: T, chars: cfg.grid.map(g => (C.CHAR[g.c] ? g.c : PLAYABLE[0].id)), builds: cfg.grid.map(g => parseBuild(g.b)), humans, slots: cfg.slots,
    diff: cfg.diff, mode: 'race', seed: cfg.seed, laps: cfg.laps, countdown: Math.max(0.05, (cfg.go - Net.now()) / 1000), net: { host: Net.host, grace: GRACE } });
  for (const k of R.karts) k.remote = !mpOwns(k.id);
  App.net = { cfg }; App.me = me; App.mode = cfg.mode === 'cup' ? 'cup' : 'race'; App.mirror = false; App.trackId = cfg.track;
  App.scene = 'race'; App.paused = false; App.doneShown = false; App.acc = 0; App.ghostPlay = null; App.ghostRec = []; App.ghostVs = null; App.R = R; App.hud = {};
  RND.setTrack(def, T); RND.attachRace(R); mpTags();
  show('hud'); buildMinimap(T);
  $('hudTrack').textContent = `${def.emoji} ${def.name}　🌐 ${cfg.mode === 'cup' ? `第 ${cfg.idx + 1}/4 場・` : ''}房號 ${Net.code}`;
  $('bigMsg').textContent = ''; $('subMsg').textContent = ''; $('hudNet').textContent = ''; $('startHint').classList.remove('hidden');
  Snd.music(['taiwan', 'cat', 'island', 'star'][def.cup] || 'cat');
  App.lastCount = 99; MP.startPerf = MP.lastFrame = performance.now();
}
// 收到別人的車子狀態
function mpSnap(pid, str) {
  if (!App.net || pid === Net.pid || typeof str !== 'string') return;
  const o = mpParse(str), R = App.R;
  if (!o || o.r !== MP.rid || !R) return;
  MP.lastRecv[pid] = performance.now();
  MP.lags.push(R.t - o.t); if (MP.lags.length > 40) MP.lags.shift();
  if (pid === MP.hostPid && Array.isArray(o.tk)) for (const id of o.tk) if (!MP.tk.includes(id) && R.karts[id]) mpTaken(R, id);
  for (const id in o.k || {}) {
    const i = +id, k = R.karts[i];
    if (!k || !k.remote || mpOwner(i) !== pid || !Array.isArray(o.k[id])) continue;
    const B = MP.bufs[i] || (MP.bufs[i] = []);
    if (B.length && o.t <= B[B.length - 1].t) continue;
    B.push({ t: o.t, s: C.unpackKart(o.k[id]) }); if (B.length > 20) B.shift();
  }
  const seen = MP.seen[pid] || 0; let mx = seen;
  for (const it of o.e || []) {
    const [q, ev] = it || [];
    if (!(q > seen) || !ev) continue;
    mx = Math.max(mx, q);
    if (ev.type === 'use' && mpOwner(ev.k) !== pid) continue;
    MP.evq.push(ev);
  }
  MP.seen[pid] = mx;
}
// 每一步模擬之前：把別人的車放到內插的位置、處理收到的道具事件
function mpBefore(R) {
  const rt = R.t - MP.delay;
  for (const k of R.karts) {
    if (!k.remote) continue;
    const B = MP.bufs[k.id]; if (!B || !B.length) continue;
    let st;
    if (rt <= B[0].t) st = B[0].s;
    else if (rt >= B[B.length - 1].t) {   // 資料還沒到：照最後的速度往前推一點點
      const L = B[B.length - 1].s, e = Math.min(0.25, rt - B[B.length - 1].t);
      st = Object.assign({}, L, { x: L.x + Math.cos(L.hd) * L.sp * e, z: L.z + Math.sin(L.hd) * L.sp * e, prog: L.prog + L.sp * e });
    } else {
      let j = B.length - 2; while (j > 0 && B[j].t > rt) j--;
      const a = B[j], b = B[j + 1]; st = C.lerpKart(a.s, b.s, (rt - a.t) / Math.max(1e-6, b.t - a.t));
    }
    C.setRemote(R, k, st);
  }
  for (const e of MP.evq) C.netEvent(R, e);
  MP.evq.length = 0;
}
function mpAfter(R) {
  for (const ev of R.out) MP.log.push({ q: ++MP.seq, t: R.t, ev });
  R.out.length = 0;
}
function mpSend(R) {
  if (R.t - MP.lastSend < 0.095) return;
  const ks = {}; let n = 0;
  for (const k of R.karts) if (!k.remote) { ks[k.id] = C.packKart(k); n++; }
  if (!n && !Net.host) return;
  MP.log = MP.log.filter(L => R.t - L.t < 3).slice(-40);
  const o = { r: MP.rid, t: +R.t.toFixed(3), k: ks, e: MP.log.map(L => [L.q, L.ev]) };
  if (Net.host) o.tk = MP.tk;
  if (Net.sendSnap(JSON.stringify(o))) MP.lastSend = R.t;
}
// 斷線的玩家：房主接手開；自己被接手就變成觀戰
function mpTaken(R, id) {
  if (MP.tk.includes(id)) return;
  MP.tk.push(id); MP.bufs[id] = [];
  const k = R.karts[id];
  if (Net.host) { if (k.remote) C.takeover(R, k); }
  else if (id === App.me) { k.remote = true; flash('連線中斷', '這場由電腦幫你跑完', 2.5); }
  mpTags();
}
function mpGotRes(res) {
  MP.res = res; const R = App.R;
  if (R && R.phase !== 'done') { R.phase = 'done'; R.doneT = R.t; }
}
// 每一格畫面：送資料、檢查斷線、房主判定成績
function mpFrame(R) {
  const now = performance.now();
  if (now - MP.lastFrame > 1000) { for (const id in MP.lastRecv) MP.lastRecv[id] = now; MP.startPerf = Math.max(MP.startPerf, now - 2000); }   // 剛從背景回來：多給一點時間
  MP.lastFrame = now;
  const lag = MP.lags.slice().sort((a, b) => a - b), p90 = lag.length ? lag[Math.floor(lag.length * 0.9)] : 0.1;
  const want = C.clamp(p90 + 0.05, 0.1, 0.7);
  MP.delay += C.clamp(want - MP.delay, -0.002, 0.01);
  mpSend(R);
  if (Net.host) {
    const pl = (Net.room && Net.room.pl) || {};
    if (R.t > 0 && R.phase !== 'done') MP.cfg.grid.forEach((g, i) => {
      if (!g.p || g.p === Net.pid || MP.tk.includes(i)) return;
      if (!pl[g.p] || now - (MP.lastRecv[g.p] || MP.startPerf) > 3000) mpTaken(R, i);
    });
    if (R.phase === 'done' && !MP.res) {
      const rows = C.results(R), cfg = MP.cfg, pts = (cfg.pts || cfg.grid.map(() => 0)).slice();
      if (cfg.mode === 'cup') rows.forEach(r => { pts[r.id] += r.pts; });
      mpGotRes({ rid: MP.rid, rows: rows.map(r => [r.id, +r.time.toFixed(3), r.finished ? 1 : 0]), pts, tk: MP.tk.slice() });
      MP.resOk = false; MP.resT = 0;
    }
    if (MP.res && !MP.resOk && now - MP.resT > 2500) {   // 成績送不出去就再試
      MP.resT = now;
      Net.put('res', JSON.stringify(MP.res)).then(() => { MP.resOk = true; }, () => {});
    }
  } else {
    if (R.t > 0 && !MP.res && now - (MP.lastRecv[MP.hostPid] || MP.startPerf) > 6000) { mpClosed('房主連線中斷，比賽結束了'); return false; }
  }
  return true;
}
function mpHud(R, k) {
  let t = '';
  if (R.t < -3.2) t = '⏳ 等大家準備好…';
  else if (MP.tk.includes(App.me)) t = '🤖 連線中斷，由電腦代跑';
  else if (!k.finished) {
    let ff = null; for (const o of R.karts) if (o.human && o.finished && (ff == null || o.finishT < ff)) ff = o.finishT;
    if (ff != null) t = `⏳ ${Math.max(0, Math.ceil(GRACE - (R.t - ff)))} 秒後結束`;
  } else if (R.phase !== 'done') t = '等其他玩家衝線…';
  if (App.hud.net !== t) { App.hud.net = t; $('hudNet').textContent = t; }
}
function mpName2(i, tk) { const g = MP.cfg.grid[i]; return g.p ? `🎮 ${esc(g.n)}${(tk || MP.tk).includes(i) ? ' 🤖' : ''}` : esc((C.CHAR[g.c] || PLAYABLE[0]).name); }
function mpResults() {
  const R = App.R, res = MP.res, cfg = MP.cfg;
  App.scene = 'results'; App.doneShown = true; App.paused = false; $('pause').classList.add('hidden'); show('results');
  Snd.music('win');
  const def = TRACK[cfg.track], cup = cfg.mode === 'cup', last = cup && cfg.idx >= 3, C2 = CUPS.find(c => c.id === cfg.cup) || CUPS[0];
  let html = '<table class="res">' + res.rows.map(([id, time, fin], pos) => `<tr class="${id === App.me ? 'me' : ''}"><td class="p">${pos + 1}</td><td><span class="dot" style="background:${(C.CHAR[cfg.grid[id].c] || PLAYABLE[0]).kart}"></span>${mpName2(id, res.tk)}</td><td>${fin ? fmt(time) : '≈ ' + fmt(time)}</td>${cup ? `<td class="pts">+${C.POINTS[pos] || 0}</td>` : ''}</tr>`).join('') + '</table>';
  const pos = res.rows.findIndex(r => r[0] === App.me), me = R.karts[App.me];
  if (MP.paid[MP.rid] == null) { MP.paid[MP.rid] = me.coins + ([5, 3, 2, 1][pos] || 0); Save.d.fish += MP.paid[MP.rid]; Save.put(); }
  const gain = MP.paid[MP.rid];
  if (gain) html += `<div class="fishGain">🐟 +${gain} 小魚乾（現在有 ${Save.d.fish}）</div>`;
  let btns = '';
  if (Net.host) btns = cup ? (last ? '<button class="btn" data-a="lbCupEnd">看總成績</button>' : `<button class="btn" data-a="lbNext">下一場：${TRACK[C2.tracks[cfg.idx + 1]].name}</button>`) : '<button class="btn" data-a="lbAgain">再比一次</button>';
  else btns = (last ? '<button class="btn" data-a="lbCupEnd">看總成績</button>' : '') + '<div class="lbWait">⏳ 等房主決定下一步…</div>';
  btns += Net.host ? '<button class="btn blue" data-a="lbLobby">回大廳</button><button class="btn gray" data-a="lbLeave">關閉房間</button>' : '<button class="btn gray" data-a="lbLeave">離開房間</button>';
  $('resTitle').textContent = `${def.emoji} ${def.name}${cup ? `（${C2.name} 第 ${cfg.idx + 1}/4 場）` : ''}`;
  $('resBody').innerHTML = html; $('resBtns').innerHTML = btns;
}
function mpCupEnd() {
  const cfg = MP.cfg, res = MP.res; if (!cfg || !res) return;
  const cup = CUPS.find(c => c.id === cfg.cup) || CUPS[0];
  App.scene = 'cupEnd'; show('results');
  const st = cfg.grid.map((g, i) => ({ i, pts: res.pts[i] || 0 })).sort((a, b) => b.pts - a.pts);
  const pos = st.findIndex(s => s.i === App.me) + 1;
  let extra = '';
  if (pos <= 3) {
    if (MP.cupPaid !== MP.rid) { MP.cupPaid = MP.rid; MP.cupBonus = [20, 10, 5][pos - 1]; Save.d.fish += MP.cupBonus; Save.put(); }
    extra = `<div class="fishGain">🐟 大獎賽獎金 +${MP.cupBonus}（現在有 ${Save.d.fish}）</div>`;
  }
  const trophy = pos <= 3 ? `<div class="trophy">${['🥇', '🥈', '🥉'][pos - 1]}</div><div class="trophyTxt">${['冠軍！太厲害了！', '亞軍！很棒喔！', '季軍！再接再厲！'][pos - 1]}</div>` : `<div class="trophyTxt">第 ${pos} 名，下次再挑戰！</div>`;
  $('resTitle').textContent = `${cup.emoji} ${cup.name} 總成績（多人連線）`;
  $('resBody').innerHTML = trophy + extra + '<table class="res">' + st.map((s, n) => `<tr class="${s.i === App.me ? 'me' : ''}"><td class="p">${n + 1}</td><td><span class="dot" style="background:${(C.CHAR[cfg.grid[s.i].c] || PLAYABLE[0]).kart}"></span>${mpName2(s.i, res.tk)}</td><td class="pts">${s.pts} 分</td></tr>`).join('') + '</table>';
  $('resBtns').innerHTML = Net.host ? '<button class="btn blue" data-a="lbLobby">回大廳</button><button class="btn gray" data-a="lbLeave">關閉房間</button>' : '<div class="lbWait">⏳ 等房主決定下一步…</div><button class="btn gray" data-a="lbLeave">離開房間</button>';
  Snd.play('finish');
}
// 房主：開始比賽（玩家依加入順序，空位由電腦補滿 8 台；玩家排在後面起跑）
function hostStart() {
  if (!Net.host || MP.busy) return;
  const pls = mpPlayers().slice(0, 4), S = MP.set;
  const grid = pls.map(p => ({ p: p.id, c: C.CHAR[p.c] && !C.CHAR[p.c].cpuOnly ? p.c : PLAYABLE[0].id, b: buildStr(parseBuild(p.b)), n: String(p.n || '玩家').slice(0, 10) }));
  const used = new Set(grid.map(g => g.c));
  for (const c of C.CHARS) if (grid.length < 8 && !used.has(c.id)) grid.push({ p: '', c: c.id, b: buildStr(randomBuild()), n: '' });
  const nh = pls.length, nk = grid.length;
  const cup = CUPS.find(c => c.id === S.cup) || CUPS[0];
  const cfg = { rid: MP.rid + 1, mode: S.mode, cup: cup.id, idx: 0, track: S.mode === 'cup' ? cup.tracks[0] : S.track, diff: S.diff, seed: (Math.random() * 1e9) | 0,
    go: Math.round(Net.now() + 5500), grid, slots: grid.map((g, i) => (i < nh ? nk - nh + i : i - nh)), tk: [], pts: grid.map(() => 0) };
  if (S.laps) cfg.laps = S.laps;
  mpSendCfg(cfg, { st: 'race' });
}
// 房主：大獎賽下一場（積分低的排前面）
function hostNext() {
  const cfg = MP.cfg, res = MP.res; if (!Net.host || !res || MP.busy) return;
  const cup = CUPS.find(c => c.id === cfg.cup) || CUPS[0], pts = res.pts.slice(), pl = (Net.room && Net.room.pl) || {};
  const order = cfg.grid.map((g, i) => i).sort((a, b) => pts[a] - pts[b] || cfg.slots[a] - cfg.slots[b]), slots = [];
  order.forEach((id, s) => { slots[id] = s; });
  const tk = cfg.grid.map((g, i) => (g.p && !pl[g.p] ? i : -1)).filter(i => i >= 0);
  mpSendCfg(Object.assign({}, cfg, { rid: MP.rid + 1, idx: cfg.idx + 1, track: cup.tracks[cfg.idx + 1], seed: (Math.random() * 1e9) | 0, go: Math.round(Net.now() + 5500), slots, tk, pts }), {});
}
function mpSendCfg(cfg, extra) {
  MP.busy = true;
  for (const b of document.querySelectorAll('[data-a=lbStart],[data-a=lbAgain],[data-a=lbNext]')) b.disabled = true;
  Net.patch(Object.assign({ cfg: JSON.stringify(cfg), res: null }, extra))
    .catch(() => { MP.msg = '😿 開始失敗，請再按一次'; for (const b of document.querySelectorAll('[data-a=lbStart],[data-a=lbAgain],[data-a=lbNext]')) b.disabled = false; if (App.scene === 'lobby') renderLobby(); })
    .finally(() => { MP.busy = false; });
}

// ───────────────────────── 主迴圈 ─────────────────────────
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  Snd.tick();
  if (App.scene === 'race' && App.R) {
    const R = App.R, k = R.karts[App.me];
    if (!App.paused || App.net) {
      // 物理用固定 1/60 秒一步；畫面每格只畫一次
      // 多人連線：照伺服器時間跑，大家的比賽時間一樣（落後就一次多跑幾步追上）
      if (App.net) App.acc = (Net.now() - App.net.cfg.go) / 1000 - R.t; else App.acc += dt;
      const maxN = App.net ? 40 : 6;
      let n = 0; const evs = [];
      while (App.acc >= DT && n < maxN) {
        if (!k.auto && !k.remote) { if (App.paused) { k.input.steer = 0; k.input.drift = k.input.item = k.input.brake = false; } else readInput(k, DT); }
        if (App.net) mpBefore(R);
        C.stepRace(R, DT);
        if (App.net) mpAfter(R);
        if (App.mode === 'tt' && R.t >= 0 && !k.finished && R.frame % 3 === 0) App.ghostRec.push([+k.x.toFixed(2), +k.y.toFixed(2), +k.z.toFixed(2), +k.hd.toFixed(3)]);
        handleEvents(R);
        for (const e of R.events) evs.push(e);
        R.events.length = 0;
        App.acc -= DT; n++;
      }
      if (n >= maxN && !App.net) App.acc = 0;
      if (App.net && mpFrame(R) === false) return;
      R.events = evs;
      updateHud(R, n * DT);
      RND.update(Math.max(n * DT, 1e-4), App.me);
      R.events = [];
      if (App.ghostPlay) RND.moveGhost(ghostAt(App.ghostPlay, R.t));
      Snd.engine(k, R.t > -4 && !App.paused);
      if (R.phase === 'done' && !App.doneShown && R.t - R.doneT > 3 && (!App.net || MP.res)) showResults();
    }
  } else {
    Snd.engine(null, false);
    if (App.scene === 'chars' || App.scene === 'garage') RND.renderShowcase(dt);
    else if (RND.T) RND.titleFly(dt);
  }
}

// ───────────────────────── 啟動 ─────────────────────────
function boot() {
  RND = new KartRenderer($('cv'), Save.d.set.q);
  window.addEventListener('resize', () => RND.resize());
  for (const [id, key] of [['tL', 'left'], ['tR', 'right'], ['tDrift', 'drift'], ['tItem', 'item'], ['tBrake', 'brake']]) bindTouch($(id), key);
  document.documentElement.classList.toggle('touch', isMobile || matchMedia('(pointer: coarse)').matches);
  syncToggles();
  goTitle();
  requestAnimationFrame(frame);
  // 分享連結 ?room=1234：直接打開多人連線畫面、填好房號
  const rm = /[?&]room=(\d{4})/.exec(location.search);
  if (rm) { MP.code = rm[1]; goLobby(); }
  window.addEventListener('pagehide', () => { if (Net.code) Net.leave(true); });
  // 大廳裡房主超過 30 秒沒有心跳（手機沒電、斷網）→ 房間當作關閉
  // （先重新讀一次，免得是自己剛從背景回來、資料還沒更新）
  setInterval(async () => {
    const r = Net.room, code = Net.code;
    if (!code || Net.host || App.net || MP.chk || !r || typeof r.hb !== 'number' || Net.now() - r.hb < 30000) return;
    MP.chk = true;
    try { const hb = await Net.get('hb'); if (Net.code === code && !App.net && (hb == null || Net.now() - hb > 30000)) mpClosed('房主好像離線了，房間已經關閉'); else if (Net.room && typeof hb === 'number') Net.room.hb = hb; }
    catch (e) { /* 自己沒網路：先不要關 */ }
    MP.chk = false;
  }, 3000);
  document.addEventListener('pointerdown', () => Snd.init(), { once: false });
}
boot();
window.MK = { App, C, RND: () => RND, startRace, goChars, goTracks, startCup, showResults, showCupEnd, goGarage, goBoard, Board, Save, Keys, Touch, built, Net, MP, goLobby };
