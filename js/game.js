/* Clanker Theft Auto — a top-down robot crime sandbox set in Massachusetts & New Hampshire. */
(() => {
'use strict';

const ZONES = window.ZONES;
const CIV_LINES = window.CIV_LINES;
const TAU = Math.PI * 2;
let W = 3200, H = 3200;   // world size: 3200 for the grid turfs, bigger for the real South Boston map
const BLK = 400, ROAD = 96, HALF = 48;

// ---------------------------------------------------------------- utils
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; } else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function segRect(x0, y0, x1, y1, r) {
  let tmin = 0, tmax = 1; const dx = x1 - x0, dy = y1 - y0;
  if (Math.abs(dx) < 1e-9) { if (x0 < r.x || x0 > r.x + r.w) return -1; }
  else { let a = (r.x - x0) / dx, b = (r.x + r.w - x0) / dx; if (a > b) [a, b] = [b, a]; tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); if (tmin > tmax) return -1; }
  if (Math.abs(dy) < 1e-9) { if (y0 < r.y || y0 > r.y + r.h) return -1; }
  else { let a = (r.y - y0) / dy, b = (r.y + r.h - y0) / dy; if (a > b) [a, b] = [b, a]; tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); if (tmin > tmax) return -1; }
  return tmin;
}
function segCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9;
  const t = clamp(((cx - x0) * dx + (cy - y0) * dy) / l2, 0, 1);
  const px = x0 + dx * t, py = y0 + dy * t;
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r ? t : -1;
}
const fmtCash = (n) => '$' + Math.floor(n).toLocaleString('en-US');

// ---------------------------------------------------------------- audio
const SFX = (() => {
  let ac = null, master = null, nbuf = null, muted = false, recent = 0, recentT = 0, mgain = null, musicOn = true, station = 0, bpm = 92, mTimer = null, mStep = 0, mNext = 0, mKey = 0, mMood = 0, engOsc = null, engGain = null;
  function init() {
    if (ac) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.45; master.connect(ac.destination);
      musicOn = false; mgain = ac.createGain(); mgain.gain.value = 0; mgain.connect(master);
      mNext = ac.currentTime + 0.2; mTimer = setInterval(sched, 50);
      nbuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; }
  }
  function ok(v) {
    if (!ac || muted || v <= 0.03) return false;
    const now = ac.currentTime; if (now - recentT > 0.05) { recentT = now; recent = 0; }
    return ++recent <= 7;
  }
  function noise(dur, freq, q, vol, type = 'bandpass', delay = 0, dest = null) {
    const t = ac.currentTime + delay, s = ac.createBufferSource(); s.buffer = nbuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || master); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.05);
  }
  function tone(f0, f1, dur, vol, type = 'sine', delay = 0, dest = null) {
    const t = ac.currentTime + delay, o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.05);
  }
  // ---- G-funk-ish procedural soundtrack: 92bpm, swung hats, sliding bass, whiny sine lead
  const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function kick(t) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g); g.connect(mgain); o.start(t); o.stop(t + 0.25); }
  function whine(n1, n2, t, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain(), v = ac.createOscillator(), vg = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(mf(n1), t); o.frequency.exponentialRampToValueAtTime(mf(n2), t + dur * 0.35);
    v.frequency.value = 5.5; vg.gain.value = mf(n2) * 0.012; v.connect(vg); vg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(mgain); o.start(t); v.start(t); o.stop(t + dur + 0.05); v.stop(t + dur + 0.05);
  }
  function bass(n1, n2, t, dur) {
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(mf(n1), t); if (n2 !== n1) o.frequency.exponentialRampToValueAtTime(mf(n2), t + dur * 0.9);
    f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 6;
    g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f); f.connect(g); g.connect(mgain); o.start(t); o.stop(t + dur + 0.05);
  }
  const BASS = [[0, 0, 3], null, null, [0, 0, 1], null, null, [12, 10, 2], null, [7, 7, 2], null, [10, 7, 2], null, [5, 5, 2], null, [3, 0, 2], null];
  const WHINE = [[79, 84, 6], null, null, null, null, null, null, null, [82, 79, 4], null, null, null, [77, 75, 4], null, null, null];
  function clap(t, v) { noise(0.12, 1500, 0.6, v, 'bandpass', t - ac.currentTime, mgain); noise(0.09, 1800, 0.6, v * 0.6, 'bandpass', t - ac.currentTime + 0.02, mgain); }
  function stepBoom(st, t) {
    const d = t - ac.currentTime, s16 = st % 16, bar = Math.floor(st / 16), prog = [0, 0, -2, 3][bar % 4] + mKey, sl = 60 / bpm / 4, sw = s16 % 2 ? sl * 0.33 : 0;
    if (s16 === 0 || s16 === 5 || s16 === 10 || (s16 === 13 && bar % 2)) kick(t + sw);
    if (s16 === 4 || s16 === 12) { noise(0.22, 1400, 0.5, 0.45, 'bandpass', d, mgain); tone(190, 120, 0.1, 0.25, 'triangle', d, mgain); }
    if (s16 % 4 === 2) noise(0.03, 9000, 1, 0.09, 'highpass', d + sw, mgain);
    if (s16 === 15) noise(0.18, 7000, 0.8, 0.07, 'highpass', d, mgain);
    if (s16 === 0 || s16 === 8) bass(31 + prog, 31 + prog, t, sl * 3); if (s16 === 6 || s16 === 14) bass(38 + prog, 38 + prog, t + sw, sl * 1.5);
    if (s16 === 2 || s16 === 11) for (const n of [0, 3, 7, 10]) tone(mf(60 + prog + n), mf(60 + prog + n), sl * 2.2, 0.03, 'triangle', d, mgain);
    if (mMood > 0 && s16 % 2 === 1 && bar % 2) tone(mf(72 + prog + [0, 3, 5, 7, 10][st % 5]), mf(72 + prog + [0, 3, 5, 7, 10][st % 5]), sl * 1.2, 0.03, 'sine', d, mgain);
    if (s16 % 8 === 3) noise(0.4, 300, 0.3, 0.02, 'lowpass', d, mgain);
  }
  function stepSynth(st, t) {
    const d = t - ac.currentTime, s16 = st % 16, bar = Math.floor(st / 16), prog = [0, 0, 8, 7][bar % 4] + mKey, sl = 60 / bpm / 4;
    if (s16 % 4 === 0) kick(t);
    if (s16 === 4 || s16 === 12) clap(t, 0.3);
    if (s16 % 2 === 1) noise(0.05, 8000, 1, s16 % 4 === 3 ? 0.12 : 0.07, 'highpass', d, mgain);
    if (s16 % 2 === 0) bass(36 + prog + (s16 === 14 ? -2 : 0), 36 + prog, t, sl * 1.6);
    const arp = [0, 3, 7, 10, 12, 10, 7, 3]; tone(mf(60 + prog + arp[st % 8]), mf(60 + prog + arp[st % 8]), sl * 1.1, 0.045, 'square', d, mgain);
    if (s16 === 0) for (const n of [0, 3, 7]) tone(mf(48 + prog + n), mf(48 + prog + n), sl * 15, 0.02, 'sawtooth', d, mgain);
    if (mMood > 0 && s16 % 4 === 2) tone(mf(72 + prog + [0, 2, 3, 7][bar % 4]), mf(72 + prog + [0, 2, 3, 7][bar % 4]) * 1.01, sl * 3, 0.05, 'sawtooth', d, mgain);
  }
  function stepPlay(st, t) {
    if (station === 1) return stepBoom(st, t);
    if (station === 2) return stepSynth(st, t);
    const d = t - ac.currentTime, s16 = st % 16, bar = Math.floor(st / 16), prog = [0, 0, 5, 3][bar % 4] + mKey, sl = 60 / bpm / 4;
    const sw = s16 % 2 ? sl * 0.28 : 0;
    if (s16 === 0 || s16 === 7 || s16 === 10) kick(t);
    if (s16 === 4 || s16 === 12) { noise(0.16, 1700, 0.7, 0.32, 'bandpass', d, mgain); noise(0.05, 5000, 1, 0.12, 'highpass', d, mgain); }
    if (s16 % 2 === 0 || mMood > 0) noise(0.035, 8500, 1, s16 % 4 === 2 ? 0.1 : 0.06, 'highpass', d + sw, mgain);
    const b = BASS[s16]; if (b) bass(33 + prog + b[0], 33 + prog + b[1], t + sw, sl * b[2] * 0.95);
    if (s16 % 4 === 0) { const ch = [0, 3, 7, 10]; for (const n of ch) tone(mf(57 + prog + n), mf(57 + prog + n), sl * 3.5, 0.018, 'triangle', d, mgain); }
    const w = WHINE[s16]; if (w && (bar % 2 === 1 || mMood > 0)) whine(w[0] + prog - 12, w[1] + prog - 12, t, sl * w[2], mMood > 1 ? 0.07 : 0.045);
    if (mMood > 1 && s16 % 2 === 1) tone(mf(69 + prog + [0, 3, 7, 10, 12][st % 5]), mf(69 + prog + [0, 3, 7, 10, 12][st % 5]), 0.08, 0.035, 'square', d, mgain);
  }
  function sched() {
    if (!ac) return;
    if (mNext < ac.currentTime - 0.2) mNext = ac.currentTime + 0.05;
    while (mNext < ac.currentTime + 0.2) { if (musicOn && !muted && station !== 3) stepPlay(mStep, mNext); mNext += 60 / bpm / 4; mStep = (mStep + 1) % 64; }
  }
  return {
    init, resume() { if (ac && ac.state === 'suspended') ac.resume(); },
    get musicOn() { return musicOn; },
    setMusic(on) { musicOn = on; if (mgain) mgain.gain.value = on ? 0.55 : 0; },
    setMood(zi, mood) { mKey = [0, 2, -3, 5, -2, 3, -5][zi] || 0; mMood = mood; },
    setStation(i) { station = i; bpm = [92, 88, 124, 92][i] || 92; mStep = 0; if (ac && mgain) { const old = mgain; old.gain.setTargetAtTime(0, ac.currentTime, 0.03); setTimeout(() => { try { old.disconnect(); } catch (e) {} }, 500); mgain = ac.createGain(); mgain.gain.value = musicOn ? 0.55 : 0; mgain.connect(master); mNext = ac.currentTime + 0.05; } },
    get station() { return station; },
    engine(on, sp) {
      if (!ac) return;
      if (!engOsc) { engOsc = ac.createOscillator(); engOsc.type = 'sawtooth'; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 360; engGain = ac.createGain(); engGain.gain.value = 0; engOsc.connect(f); f.connect(engGain); engGain.connect(master); engOsc.start(); }
      const t = ac.currentTime, bike = G.inCar && G.inCar.type === 'bike'; engGain.gain.setTargetAtTime(on && !muted ? (bike ? 0.05 : 0.07) : 0, t, 0.08); engOsc.frequency.setTargetAtTime((bike ? 70 : 36) + Math.abs(sp) * (bike ? 0.28 : 0.15), t, 0.05);
    },
    dash() { if (ok(1)) { noise(0.16, 2600, 0.5, 0.25); tone(500, 1400, 0.12, 0.05, 'sine'); } },
    bounce(v = 1) { if (ok(v)) tone(900, 700, 0.04, 0.08 * v, 'triangle'); },
    hydraulic() { if (ok(1)) { noise(0.25, 300, 2, 0.4, 'bandpass'); tone(90, 180, 0.2, 0.2, 'square'); } },
    glug() { if (ok(1)) for (let i = 0; i < 3; i++) tone(220 + i * 30, 120, 0.09, 0.2, 'sine', i * 0.12); },
    puff() { if (ok(1)) { noise(0.5, 900, 0.4, 0.18, 'bandpass'); noise(0.9, 400, 0.3, 0.12, 'lowpass', 0.4); } },
    rain() { if (ok(1)) for (let i = 0; i < 8; i++) tone(1500 + Math.random() * 800, 1200, 0.06, 0.07, 'square', i * 0.06); },
    get muted() { return muted; },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.45; },
    shot(kind, v = 1) {
      if (!ok(v)) return;
      if (kind === 'pistol') { noise(0.12, 1900, 0.7, 0.55 * v); tone(260, 70, 0.07, 0.25 * v, 'square'); }
      else if (kind === 'smg') { noise(0.07, 2400, 0.8, 0.4 * v); tone(300, 90, 0.04, 0.15 * v, 'square'); }
      else if (kind === 'shotgun') { noise(0.32, 900, 0.5, 0.85 * v, 'lowpass'); tone(140, 40, 0.18, 0.45 * v); }
      else if (kind === 'rifle') { tone(2200, 180, 0.28, 0.22 * v, 'sawtooth'); noise(0.18, 3200, 1, 0.4 * v); }
      else if (kind === 'rocket') { noise(0.55, 600, 0.4, 0.65 * v, 'lowpass'); tone(380, 90, 0.4, 0.18 * v, 'sawtooth'); }
      else if (kind === 'drone') { tone(1300, 500, 0.09, 0.12 * v, 'square'); noise(0.05, 3000, 1, 0.15 * v); }
    },
    punch(v = 1) { if (ok(v)) { tone(170, 45, 0.13, 0.6 * v); noise(0.06, 700, 1, 0.35 * v, 'lowpass'); } },
    whoosh(v = 1) { if (ok(v)) noise(0.12, 1200, 0.6, 0.12 * v); },
    hit(v = 1) { if (ok(v)) tone(1200 + Math.random() * 600, 700, 0.07, 0.1 * v, 'triangle'); },
    boom(v = 1) { if (ok(v)) { noise(1.1, 500, 0.3, 1 * v, 'lowpass'); tone(95, 28, 0.7, 0.6 * v); } },
    pickup() { if (ok(1)) { tone(660, 660, 0.07, 0.16, 'square'); tone(990, 990, 0.1, 0.16, 'square', 0.07); } },
    cash() { if (ok(1)) { tone(1320, 1320, 0.05, 0.1, 'square'); tone(1760, 1760, 0.08, 0.1, 'square', 0.05); } },
    horn(v = 1) { if (ok(v)) { tone(415, 415, 0.3, 0.12 * v, 'square'); tone(523, 523, 0.3, 0.1 * v, 'square'); } },
    click() { if (ok(1)) tone(1800, 1800, 0.02, 0.08, 'square'); },
    siren(v = 1) { if (ok(v)) { tone(650, 1100, 0.35, 0.05 * v, 'sawtooth'); tone(1100, 650, 0.35, 0.05 * v, 'sawtooth', 0.35); } },
    door() { if (ok(1)) { noise(0.1, 400, 1, 0.4, 'lowpass'); tone(120, 80, 0.08, 0.3); } },
    fanfare() { if (ac && !muted) [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 0.16, 'square', i * 0.13)); },
    death() { if (ac && !muted) { tone(400, 40, 1.2, 0.3, 'sawtooth'); noise(0.6, 300, 0.5, 0.5, 'lowpass'); } },
  };
})();

// ---------------------------------------------------------------- weapons
const WEAP = {
  fists:   { name: 'Fists', melee: true, dmg: 22, rate: 0.32, range: 34 },
  pistol:  { name: 'Pistol', npcRate: 2.4, dmg: 17, rate: 0.24, spread: 0.04, speed: 1000, range: 480, pellets: 1, pick: 24, snd: 'pistol', len: 9 },
  smg:     { name: 'SMG', npcRate: 4.2, dmg: 10, rate: 0.075, spread: 0.11, speed: 1050, range: 440, pellets: 1, pick: 60, snd: 'smg', len: 13 },
  shotgun: { name: 'Shotgun', npcRate: 2.3, dmg: 11, rate: 0.72, spread: 0.32, speed: 900, range: 310, pellets: 7, pick: 12, snd: 'shotgun', len: 16 },
  rocket:  { name: 'Rocket Launcher', npcRate: 2.6, dmg: 95, rate: 1.1, spread: 0.02, speed: 560, range: 820, pellets: 1, pick: 3, snd: 'rocket', len: 22, rocket: true },
  rifle:   { name: 'Rail Rifle', npcRate: 2.2, dmg: 65, rate: 0.85, spread: 0.008, speed: 2200, range: 950, pellets: 1, pick: 8, snd: 'rifle', len: 21, pierce: true },
};
const WEAP_ORDER = ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'rocket'];

// ---------------------------------------------------------------- canvas & state
const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d');
let R3 = null; // 3D renderer (set at boot when WebGL is available)
const mini = document.getElementById('minimap');
const mctx = mini.getContext('2d');
let SW = 0, SH = 0, DPR = 1;

const G = {
  zone: null, zi: 0, world: null, robots: [], cars: [], drones: [], bullets: [], pickups: [], particles: [], decals: [],
  player: null, inCar: null, cash: 0, owned: {}, ammo: {}, weapon: 'pistol', armor: 0, heat: 0, heatT: 0,
  kills: 0, bossSpawned: false, boss: null, liberated: false, time: 0,
  cam: { x: 1600, y: 1600, zoom: 1, shake: 0, yaw: -Math.PI / 2, pitch: 0.22, lookT: -10 }, rot: false, sens: (() => { try { const v = parseFloat(localStorage.getItem('cta_sens')); return v > 0 ? v : 1; } catch (e) { return 1; } })(), running: false, paused: true, attract: false,
  spawnT: 0, rivalT: 20, deadT: 0, hurtFlash: 0, saveT: 0, sirenT: 0, miniBase: null, bubbles: [],
  nades: [], grenades: 2, dashT: 0, dashCD: 0, dmgMul: 1, spdMul: 1, combo: 0, comboT: -10, hitStop: 0, tod: 0.4, weather: 'clear', weatherT: 60, wx: [],
  corpses: [], turf: [], war: null, attack: null, attackT: 0, incomeT: 60, provoke: null, homies: [], gf: null, mission: null, missionCD: 0, cine: null, markers: [], respect: 0, bounty: null, bountyT: 40, bolts: [], copT: 0, gangCarT: 30, statKills: 0, vices: {}, buffs: {}, store: null,
};

// ---------------------------------------------------------------- save
const SAVE_KEY = 'cta_save_v1';
function freshSave() { return { v: 1, unlocked: 1, liberated: {}, cash: 0, owned: { fists: true, pistol: true }, ammo: { pistol: 48, smg: 0, shotgun: 0, rifle: 0, rocket: 0 }, upg: { hp: 0, speed: 0, dmg: 0, armor: 0 }, grenades: 2, bolts: {}, vices: { beer: 1, liquor: 0, cigs: 0, weed: 0 }, respect: 0, turf: {}, missionsDone: 0, station: 0 }; }
let save = (() => { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1) { const f = freshSave(); return Object.assign(f, s, { upg: Object.assign(f.upg, s.upg), ammo: Object.assign(f.ammo, s.ammo), vices: Object.assign(f.vices, s.vices), bolts: s.bolts || {} }); } } catch (e) {} return freshSave(); })();
function writeSave() {
  if (G.attract || !G.player) return;
  save.cash = G.cash; save.owned = G.owned; save.ammo = G.ammo; save.grenades = G.grenades; save.vices = G.vices; save.respect = G.respect;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
}

// ---------------------------------------------------------------- spatial grid (static blockers)
const GCS = 200;
let GCOLS = 16, GROWS = 16, gridCells = [], gridStamp = 1;
const qOut = [];
function buildGrid() {
  GCOLS = Math.ceil(W / GCS); GROWS = Math.ceil(H / GCS);
  gridCells = Array.from({ length: GCOLS * GROWS }, () => []);
  const w = G.world;
  const add = (o, x0, y0, x1, y1) => {
    const i0 = clamp(Math.floor(x0 / GCS), 0, GCOLS - 1), i1 = clamp(Math.floor(x1 / GCS), 0, GCOLS - 1);
    const j0 = clamp(Math.floor(y0 / GCS), 0, GROWS - 1), j1 = clamp(Math.floor(y1 / GCS), 0, GROWS - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) gridCells[j * GCOLS + i].push(o);
  };
  for (const s of w.solids) add(s, s.x, s.y, s.x + s.w, s.y + s.h);
  for (const s of w.waters) add(s, s.x, s.y, s.x + s.w, s.y + s.h);
  for (const t of w.trees) add(t, t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r);
}
function queryGrid(x0, y0, x1, y1) {
  gridStamp++; qOut.length = 0;
  const i0 = clamp(Math.floor(x0 / GCS), 0, GCOLS - 1), i1 = clamp(Math.floor(x1 / GCS), 0, GCOLS - 1);
  const j0 = clamp(Math.floor(y0 / GCS), 0, GROWS - 1), j1 = clamp(Math.floor(y1 / GCS), 0, GROWS - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    for (const o of gridCells[j * GCOLS + i]) if (o._s !== gridStamp) { o._s = gridStamp; qOut.push(o); }
  }
  return qOut;
}
function collideWorld(e, r) {
  let hit = false;
  for (const o of queryGrid(e.x - r, e.y - r, e.x + r, e.y + r)) {
    if (o.c) {
      const dx = e.x - o.x, dy = e.y - o.y, rr = r + o.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.01; e.x += (dx / d) * (rr - d); e.y += (dy / d) * (rr - d); hit = true; }
    } else {
      const nx = clamp(e.x, o.x, o.x + o.w), ny = clamp(e.y, o.y, o.y + o.h);
      const dx = e.x - nx, dy = e.y - ny, d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        if (d2 > 1e-4) { const d = Math.sqrt(d2); e.x += (dx / d) * (r - d); e.y += (dy / d) * (r - d); }
        else {
          const l = e.x - o.x, rt = o.x + o.w - e.x, t = e.y - o.y, b = o.y + o.h - e.y, m = Math.min(l, rt, t, b);
          if (m === l) e.x = o.x - r; else if (m === rt) e.x = o.x + o.w + r; else if (m === t) e.y = o.y - r; else e.y = o.y + o.h + r;
        }
        hit = true;
      }
    }
  }
  const bx0 = e.inside ? e.inside.x : 0, by0 = e.inside ? e.inside.y : 0, bx1 = e.inside ? e.inside.x + e.inside.w : W, by1 = e.inside ? e.inside.y + e.inside.h : H;
  if (e.x < bx0 + r) { e.x = bx0 + r; hit = true; } if (e.x > bx1 - r) { e.x = bx1 - r; hit = true; }
  if (e.y < by0 + r) { e.y = by0 + r; hit = true; } if (e.y > by1 - r) { e.y = by1 - r; hit = true; }
  return hit;
}
function los(x0, y0, x1, y1) {
  for (const o of queryGrid(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1))) {
    if (o.solid && segRect(x0, y0, x1, y1, o) >= 0) return false;
  }
  return true;
}
function rayWalls(x0, y0, x1, y1) {
  let best = 2;
  for (const o of queryGrid(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1))) {
    if (!o.solid) continue; const t = segRect(x0, y0, x1, y1, o); if (t >= 0 && t < best) best = t;
  }
  return best;
}
function freeAt(x, y, r) {
  const rm = x > W ? ((G.world.interiors || []).map((d) => d.room).find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) || G.inside) : null;
  if (rm ? (x < rm.x + r || y < rm.y + r || x > rm.x + rm.w - r || y > rm.y + rm.h - r) : (x < r || y < r || x > W - r || y > H - r)) return false;
  for (const o of queryGrid(x - r, y - r, x + r, y + r)) {
    if (o.c) { if (dist(x, y, o.x, o.y) < r + o.r) return false; }
    else if (x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.h) return false;
  }
  return true;
}

// ---------------------------------------------------------------- world generation
// Real South Boston: data/southie-slice.json (built by tools/build_slice.py). play.html?map=grid brings back the old grid map.
const REAL_WANTED = !/[?&]map=grid\b/.test(location.search);
let REAL = null, REAL_OFF = false;
const REAL_P = REAL_WANTED ? fetch('data/southie-slice.json').then((r) => r.json()).then((d) => { REAL = d; return d; }).catch((e) => { console.error(e); toast('Could not load the real South Boston map.'); return null; }) : null;
// Leaderboard: kills (robots, not civilians) go to your account every 20 s and when you leave the page.
let lbPending = 0, lbSending = false;
function lbFlush(leaving) {
  const A = window.CTAAccount; if (!lbPending || lbSending || !A || !A.token || G.attract) return;
  const n = Math.min(lbPending, 60); lbSending = true;
  const req = fetch('/api/stats', { method: 'POST', keepalive: !!leaving, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + A.token }, body: JSON.stringify({ kills: n }) });
  lbPending -= n;
  req.then((r) => { if (!r.ok && r.status !== 401) lbPending += n; }).catch(() => { lbPending += n; }).finally(() => { lbSending = false; });
}
setInterval(() => lbFlush(false), 20000);
window.addEventListener('pagehide', () => lbFlush(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) lbFlush(true); });
function buildWorldReal(z, D) {
  W = D.meta.W; H = D.meta.H;
  const R = rng(99);
  const w = { real: D, solids: [], waters: [], waterDraw: [], trees: [], nodes: [], edges: [], lots: [], parks: [], plazas: [], labels: [],
    parking: [], decor: [], specks: [], stores: [], tags: [], props: [], courts: [], hq: null, depot: null, city: false, lamps: [] };
  for (const b of D.buildings) for (const [x, y, bw, bh] of b.r) w.solids.push({ x, y, w: bw, h: bh, hgt: b.h, color: '#8a3f2e', solid: true, ac: [], real: true });
  for (const [x, y, rw, rh] of D.waterRects) w.waters.push({ x, y, w: rw, h: rh, isWater: true });
  w.inWater = (x, y) => { for (const o of queryGrid(x, y, x, y)) if (o.isWater && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) return true; return false; };
  w.nodes = D.nodes.map(([x, y]) => ({ x, y, land: true, links: [] }));
  for (const [a, b, hw, cls] of D.edges) { w.edges.push({ a, b, hw, main: cls === 0, bridge: false }); w.nodes[a].links.push(b); w.nodes[b].links.push(a); }
  for (const [x, y] of D.trees) w.trees.push({ c: true, x, y, r: 13 + R() * 8, shade: R() });
  // street trees and lamp posts along the sidewalks
  for (const e of w.edges) {
    const A = w.nodes[e.a], B = w.nodes[e.b], L = dist(A.x, A.y, B.x, B.y); if (L < 120) continue;
    const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, nx = -uy, ny = ux;
    for (let t = 60; t < L - 60; t += 230) {
      const sd = (t / 230) % 2 < 1 ? 1 : -1, off = e.hw + 9;
      w.lamps.push([A.x + ux * t + nx * off * sd, A.y + uy * t + ny * off * sd]);
      if (!e.main && R() < 0.35) { const tt = t + 115; if (tt < L - 40) w.trees.push({ c: true, x: A.x + ux * tt - nx * off * sd, y: A.y + uy * tt - ny * off * sd, r: 11 + R() * 5, shade: R() }); }
    }
  }
  for (const [t, x, y] of D.props) {
    if (t === 'hydrant') w.props.push({ type: 'hydrant', x, y, knocked: false, sprayT: 0 });
    else if (t === 'box') w.props.push({ type: 'box', x, y, color: '#2c5aa0' });
    else if (t === 'lamp') w.lamps.push([x, y]);
  }
  w.parking.push({ r: { x: -9, y: -9, w: 0, h: 0 }, spots: D.spots.map(([x, y, a]) => ({ x, y, a })) });
  const [sx, sy] = D.spawn; w.depot = { x: sx, y: sy, rect: { x: sx - 30, y: sy - 30, w: 60, h: 60 } };
  if (D.tavern) {
    // L Street Tavern: small, wood-paneled, bar along the right wall, TVs, a couple of tables, Derek's table in the back.
    const rx = W + 5200, ry = 1600, RW = 440, RH = 300, T = 16;
    const room = { x: rx, y: ry, w: RW, h: RH, ceil: 200 };
    const t = w.tavern = { kind: 'tavern', title: 'L Street Tavern', safe: true, door: { x: D.tavern.x, y: D.tavern.y, a: D.tavern.a }, room, inDoor: { x: rx + 80, y: ry + RH - 40 }, solids: [] };
    (w.interiors = w.interiors || []).push(t);
    const add = (x, y, ww, hh, kind) => { const o = { x, y, w: ww, h: hh, hgt: 10, color: '#5a3a22', solid: true, ac: [], real: true, tav: kind }; w.solids.push(o); t.solids.push(o); return o; };
    add(rx - T, ry - T, RW + 2 * T, T, 'wall'); add(rx - T, ry + RH, RW + 2 * T, T, 'wall'); add(rx - T, ry, T, RH, 'wall'); add(rx + RW, ry, T, RH, 'wall');
    t.bar = add(rx + RW - 110, ry + 30, 34, 200, 'bar');                 // the bar counter, bartender behind it
    t.tables = [add(rx + 40, ry + 150, 46, 46, 'table'), add(rx + 150, ry + 190, 46, 46, 'table')];
    t.back = add(rx + 170, ry + 26, 70, 40, 'table');                     // Derek's table in the back
    t.derekSpot = { x: rx + 205, y: ry + 84, a: -Math.PI / 2 };
    t.stools = [0, 1, 2, 3, 4].map((i) => ({ x: rx + RW - 128, y: ry + 52 + i * 38 }));
  }
  // Boston Dynamics hang out at City Point for now (real HQ placement comes with the missions)
  if (D.hq) {   // Boston Dynamics HQ: the old Edison Power Station on East First St (drawn in render3d)
    const h = D.hq, ox = Math.cos(h.a), oy = Math.sin(h.a);
    w.hq = { x: h.x + ox * 30, y: h.y + oy * 30, a: h.a, c: h.c, b: h.b, real: true, rect: { x: h.b[0], y: h.b[1], w: h.b[2] - h.b[0], h: h.b[3] - h.b[1] } };
    // guard booth and gate arm by the entrance (the booth blocks you)
    const gx = h.x - Math.sin(h.a) * 140, gy = h.y + Math.cos(h.a) * 140;
    w.solids.push({ x: gx - 16, y: gy - 16, w: 32, h: 32, hgt: 10, color: '#eef1f5', solid: true, ac: [], real: true });
    w.hq.booth = { x: gx, y: gy };
    // the hall inside: old Edison turbine housings, a robot assembly line, crates for cover; Big Sully waits in the back
    const rx = W + 5200, ry = 3000, RW = 900, RH = 600, T = 20;
    const hin = w.hqIn = { kind: 'hq', title: 'Boston Dynamics HQ', door: { x: h.x, y: h.y, a: h.a }, room: { x: rx, y: ry, w: RW, h: RH, ceil: 380, camD: 190 }, inDoor: { x: rx + RW / 2, y: ry + RH - 45 }, solids: [], crates: [] };
    const addS = (x, y, ww, hh, kind) => { const o = { x, y, w: ww, h: hh, hgt: 10, color: '#eef1f5', solid: true, ac: [], real: true, tav: kind }; w.solids.push(o); hin.solids.push(o); return o; };
    addS(rx - T, ry - T, RW + 2 * T, T, 'wall'); addS(rx - T, ry + RH, RW + 2 * T, T, 'wall'); addS(rx - T, ry, T, RH, 'wall'); addS(rx + RW, ry, T, RH, 'wall');
    hin.turbines = [addS(rx + 70, ry + 110, 230, 90, 'turbine'), addS(rx + 70, ry + 340, 230, 90, 'turbine')];
    hin.line = addS(rx + 450, ry + 170, 56, 270, 'line');
    for (const [cx2, cy2] of [[620, 470], [720, 300], [340, 480], [640, 130], [790, 470], [360, 250]]) hin.crates.push(addS(rx + cx2 - 24, ry + cy2 - 24, 48, 48, 'crate'));
    hin.bossSpot = { x: rx + RW / 2 + 150, y: ry + 90 };
    (w.interiors = w.interiors || []).push(hin);
  } else {
    const far = D.nodes.reduce((b, n) => (n[0] > b[0] && n[1] < H * 0.6 ? n : b), [0, 0]);
    w.hq = { x: far[0] - 200, y: far[1] + 40, rect: { x: far[0] - 260, y: far[1] - 20, w: 120, h: 120 } };
  }
  const seen = new Set();
  for (const l of D.labels) { const t = l.n.toUpperCase(); if (['park', 'attraction', 'beach'].includes(l.k) && !seen.has(t)) { seen.add(t); w.labels.push({ x: l.x, y: l.y, text: t, real: true }); } }
  const MEM_NAME = { dorchester: 'DORCHESTER HEIGHTS', farragut: 'ADMIRAL FARRAGUT', vietnam: 'VIETNAM MEMORIAL' };   // drawn by render3d with the models
  for (const m of D.memorials || []) if (MEM_NAME[m.k]) w.labels.push({ x: m.x, y: m.y, text: MEM_NAME[m.k], mem: true });
  w.edges.forEach((e, i) => { e.name = (D.names || [])[D.edges[i][4]] || ''; });
  if (D.turfs && D.turfRaster) {
    const R0 = D.turfRaster, v = new Int16Array(R0.cols * R0.rows).fill(-1);
    R0.runs.forEach((row, j) => { for (const [i0, n, id] of row) v.fill(id, j * R0.cols + i0, j * R0.cols + i0 + n); });
    w.turfs = D.turfs; w.turfGrid = { cell: R0.cell, cols: R0.cols, rows: R0.rows, v };
  }
  // real shops: convenience stores are enterable packies; bars, diners, cafes etc. get signs
  w.places = D.places || [];
  for (const p of w.places) if (p.k === 'packie') w.stores.push({ kind: 'packie', name: p.n, x: p.x, y: p.y, rect: { x: p.x - 38, y: p.y - 38, w: 76, h: 76 } });
  // memorials (models in render3d); the base blocks you like a statue would
  w.memorials = D.memorials || [];
  const MEM = { dorchester: 64, farragut: 34, vietnam: 30, stone: 18 };
  for (const m of w.memorials) if (MEM[m.k]) { const r = MEM[m.k]; w.solids.push({ x: m.x - r / 2, y: m.y - r / 2, w: r, h: m.k === 'vietnam' ? 12 : r, hgt: 10, color: '#8a8f94', solid: true, ac: [], real: true }); }
  return w;
}
function buildWorld(z) {
  if (z.id === 'southie' && REAL && !G.attract && R3) return buildWorldReal(z, REAL);
  W = 3200; H = 3200;
  const R = rng(hashStr(z.id) + 7);
  const w = { solids: [], waters: [], waterDraw: [], trees: [], nodes: [], edges: [], lots: [], parks: [], plazas: [], labels: [],
    parking: [], decor: [], specks: [], stores: [], tags: [], props: [], courts: [], hq: null, depot: null, city: z.gen !== 'mountain' };
  if (z.gen === 'mountain') genMountain(z, w, R); else genCity(z, w, R);
  addTags(z, w, R, w.city ? 26 : 14);
  return w;
}
function addBldg(w, R, x, y, bw, bh, hgt, color, extra) {
  const b = Object.assign({ x, y, w: bw, h: bh, hgt, color, solid: true, ac: [] }, extra || {});
  if (!b.noAc) {
    const n = Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const s = 10 + R() * 14;
      if (bw > s * 2 + 10 && bh > s * 2 + 10) b.ac.push({ x: 6 + R() * (bw - s - 12), y: 6 + R() * (bh - s - 12), s });
    }
  }
  w.solids.push(b); return b;
}
function genCity(z, w, R) {
  const N = W / BLK, th = z.theme, wt = z.water || {};
  if (wt.side === 'east') { const r = { x: wt.at, y: -600, w: W - wt.at + 600, h: H + 1200 }; w.waterDraw.push(r); w.waters.push(r); }
  if (wt.side === 'north') { const r = { x: -600, y: -600, w: W + 1200, h: wt.at + 600 }; w.waterDraw.push(r); w.waters.push(r); }
  if (wt.river === 'h') {
    w.waterDraw.push({ x: -600, y: wt.y0, w: W + 1200, h: wt.y1 - wt.y0 });
    for (let k = 0; k < N; k++) w.waters.push({ x: k * BLK + HALF, y: wt.y0, w: BLK - ROAD, h: wt.y1 - wt.y0 });
  }
  if (wt.river === 'v') {
    w.waterDraw.push({ x: wt.x0, y: -600, w: wt.x1 - wt.x0, h: H + 1200 });
    for (let k = 0; k < N; k++) w.waters.push({ x: wt.x0, y: k * BLK + HALF, w: wt.x1 - wt.x0, h: BLK - ROAD });
  }
  const inWater = (x, y) => w.waterDraw.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
  w.inWater = inWater;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = i * BLK, y = j * BLK; w.nodes.push({ x, y, land: !inWater(x, y), links: [] }); }
  const id = (i, j) => j * (N + 1) + i;
  const addEdge = (a, b) => {
    const A = w.nodes[a], Bn = w.nodes[b]; if (!A.land || !Bn.land) return;
    w.edges.push({ a, b, bridge: inWater((A.x + Bn.x) / 2, (A.y + Bn.y) / 2) }); A.links.push(b); Bn.links.push(a);
  };
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { if (i < N) addEdge(id(i, j), id(i + 1, j)); if (j < N) addEdge(id(i, j), id(i, j + 1)); }

  const special = {}; for (const L of z.landmarks) special[L.i + ',' + L.j] = L;
  const cand = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (inWater(i * BLK + BLK / 2, j * BLK + BLK / 2) || special[i + ',' + j] || (z.hq.i === i && z.hq.j === j) || (z.depot.i === i && z.depot.j === j)) continue;
    cand.push([i, j, R()]);
  }
  cand.sort((a, b) => a[2] - b[2]);
  const storeAt = {}; ['club', 'packie', 'dispo', 'packie'].forEach((k, n) => { if (cand[n]) storeAt[cand[n][0] + ',' + cand[n][1]] = k; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const cx = i * BLK + BLK / 2, cy = j * BLK + BLK / 2; if (inWater(cx, cy)) continue;
    const lot = { x: i * BLK + HALF, y: j * BLK + HALF, w: BLK - ROAD, h: BLK - ROAD }; w.lots.push(lot);
    const inner = { x: lot.x + 26, y: lot.y + 26, w: lot.w - 52, h: lot.h - 52 };
    if (z.hq.i === i && z.hq.j === j) { makeHQ(z, w, R, inner); continue; }
    if (z.depot.i === i && z.depot.j === j) { makeDepot(w, R, inner); continue; }
    const L = special[i + ',' + j];
    if (L) { makeLandmark(z, w, R, inner, L); continue; }
    if (storeAt[i + ',' + j]) { makeStore(w, R, inner, storeAt[i + ',' + j]); continue; }
    const roll = R();
    if (roll < 0.11) makePark(z, w, R, inner, null);
    else if (roll < 0.2) makeParking(w, R, inner);
    else makeBuildings(z, w, R, inner);
    addStreetProps(w, R, lot, inner);
  }
  for (const p of w.parks) if (!p.field && !p.noCourt && R() < 0.5) makeCourt(w, R, p);
}
function addStreetProps(w, R, lot, inner) {
  // hydrant on a sidewalk corner
  if (R() < 0.7) { const cx = R() < 0.5 ? lot.x + 9 : lot.x + lot.w - 9, cy = lot.y + 40 + R() * (lot.h - 80); w.props.push({ type: 'hydrant', x: cx, y: cy, knocked: false, sprayT: 0 }); }
  // bus shelter on a sidewalk edge
  if (R() < 0.3) { const top = R() < 0.5; addBldg(w, R, lot.x + lot.w / 2 - 26, top ? lot.y + 3 : lot.y + lot.h - 15, 52, 12, 30, '#4a5560', { busstop: true, noAc: true }); }
  // dumpster tucked at a lot corner
  if (R() < 0.35) { const left = R() < 0.5; addBldg(w, R, left ? inner.x + 2 : inner.x + inner.w - 30, inner.y + inner.h - 14, 28, 13, 22, '#2e6b3a', { dumpster: true, noAc: true }); }
  // mailbox / newspaper box
  if (R() < 0.3) w.props.push({ type: 'box', x: lot.x + 12, y: lot.y + 14 + R() * 20, color: R() < 0.5 ? '#2c6fbb' : '#c0392b' });
}
function makeCourt(w, R, p) {
  const cw = 150, ch = 96, x = p.x + p.w / 2 - cw / 2, y = p.y + (R() < 0.5 ? 24 : p.h - ch - 24);
  const court = { x, y, w: cw, h: ch }; w.courts.push(court);
  w.props.push({ type: 'hoop', x: x + 10, y: y + ch / 2, a: 0 }, { type: 'hoop', x: x + cw - 10, y: y + ch / 2, a: Math.PI });
  w.trees = w.trees.filter((t) => !(t.x > x - t.r && t.x < x + cw + t.r && t.y > y - t.r && t.y < y + ch + t.r));
}
const STORES = {
  packie: { label: 'PACKIE', name: 'the Packie', color: '#3a2f25', neon: '#ffd25a' },
  dispo: { label: 'DISPENSARY', name: 'the Dispensary', color: '#21402a', neon: '#5dff8a' },
  club: { label: 'CLUB CHROME', name: 'Club Chrome', color: '#2a1f33', neon: '#ff4fd8' },
};
const AREA = { southie: '617', cambridge: '617', salem: '978', worcester: '508', manchester: '603', portsmouth: '603', whitemtns: '603' };
function makeStore(w, R, r, kind) {
  const s = STORES[kind];
  if (kind === 'club') {
    addBldg(w, R, r.x, r.y, r.w, 84, 58, s.color, { label: s.label, noAc: true, store: kind, neon: s.neon });
    const pad = { x: r.x, y: r.y + 96, w: r.w, h: r.h - 96 };
    makePlaza(w, R, pad, 'club', null, false);
    w.stores.push({ kind, rect: pad, x: pad.x + pad.w / 2, y: pad.y + pad.h / 2, stages: [[pad.x + pad.w * 0.2, pad.y + pad.h * 0.42], [pad.x + pad.w * 0.5, pad.y + pad.h * 0.28], [pad.x + pad.w * 0.8, pad.y + pad.h * 0.42]] });
  } else {
    addBldg(w, R, r.x + 16, r.y, r.w - 32, r.h * 0.52, 44, s.color, { label: s.label, noAc: true, store: kind, neon: s.neon });
    const pad = { x: r.x + 16, y: r.y + r.h * 0.52 + 10, w: r.w - 32, h: r.h * 0.48 - 10 };
    makePlaza(w, R, pad, 'store', null, false);
    w.stores.push({ kind, rect: pad, x: pad.x + pad.w / 2, y: pad.y + pad.h / 2 });
  }
}
function addTags(z, w, R, n) {
  const words = [z.gang.name.toUpperCase(), z.gang.name.split(' ').map((x) => x[0]).join(''), 'CLANK 4 LIFE', 'T-01', 'TOMMY WUZ HERE', 'R1 GANG', AREA[z.id] || '617', 'COMPTON DYNAMICS', 'BEEP BEEP', 'NO OIL NO PEACE', 'CRIME'];
  for (let k = 0; k < n; k++) {
    const lot = k < 6 && w.hq ? w.hq.rect : w.lots.length ? w.lots[Math.floor(R() * w.lots.length)] : null;
    if (!lot) { const x = 200 + R() * (W - 400), y = 300 + R() * (H - 500); w.tags.push({ x, y, text: words[Math.floor(R() * words.length)], rot: (R() - 0.5) * 0.4, color: R() < 0.5 ? z.gang.color : '#c0392b', size: 20 + R() * 14 }); continue; }
    const x = lot.x + 20 + R() * (lot.w - 40), y = lot.y + (R() < 0.5 ? 10 + R() * 10 : lot.h - 10 - R() * 10);
    w.tags.push({ x, y, text: words[Math.floor(R() * words.length)], rot: (R() - 0.5) * 0.3, color: R() < 0.55 ? z.gang.color : R() < 0.5 ? '#f4f1ea' : '#e8b923', size: 18 + R() * 14 });
  }
}
function makeBuildings(z, w, R, r) {
  const th = z.theme, AL = 30, pat = R();
  const hgt = () => lerp(th.minH, th.maxH, R() * R());
  const col = () => th.roofs[Math.floor(R() * th.roofs.length)];
  const rects = [];
  if (pat < 0.2) { const m = R() * 24; rects.push({ x: r.x + m, y: r.y + m, w: r.w - m * 2, h: r.h - m * 2 }); }
  else if (pat < 0.48) { const s = r.w * (0.35 + R() * 0.3); rects.push({ x: r.x, y: r.y, w: s - AL / 2, h: r.h }, { x: r.x + s + AL / 2, y: r.y, w: r.w - s - AL / 2, h: r.h }); }
  else if (pat < 0.76) { const s = r.h * (0.35 + R() * 0.3); rects.push({ x: r.x, y: r.y, w: r.w, h: s - AL / 2 }, { x: r.x, y: r.y + s + AL / 2, w: r.w, h: r.h - s - AL / 2 }); }
  else {
    const sx = r.w * (0.4 + R() * 0.2), sy = r.h * (0.4 + R() * 0.2);
    rects.push({ x: r.x, y: r.y, w: sx - AL / 2, h: sy - AL / 2 }, { x: r.x + sx + AL / 2, y: r.y, w: r.w - sx - AL / 2, h: sy - AL / 2 },
      { x: r.x, y: r.y + sy + AL / 2, w: sx - AL / 2, h: r.h - sy - AL / 2 }, { x: r.x + sx + AL / 2, y: r.y + sy + AL / 2, w: r.w - sx - AL / 2, h: r.h - sy - AL / 2 });
  }
  for (const q of rects) {
    const ml = R() * 8, mt = R() * 8, mr = R() * 8, mb = R() * 8;
    const x = q.x + ml, y = q.y + mt, bw = q.w - ml - mr, bh = q.h - mt - mb;
    if (bw > 34 && bh > 34) addBldg(w, R, x, y, bw, bh, hgt(), col());
  }
}
function makePark(z, w, R, r, label, noTrees) {
  w.parks.push(r); if (noTrees || label) r.noCourt = true;
  if (label) w.labels.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, text: label });
  if (noTrees) return;
  const n = 9 + Math.floor(R() * 6);
  for (let k = 0; k < n; k++) {
    const tr = 14 + R() * 10, x = r.x + tr + R() * (r.w - tr * 2), y = r.y + tr + R() * (r.h - tr * 2);
    if (Math.abs(x - (r.x + r.w / 2)) < 34 || Math.abs(y - (r.y + r.h / 2)) < 34) continue; // keep paths clear
    if (w.trees.some((t) => dist(t.x, t.y, x, y) < t.r + tr + 4)) continue;
    w.trees.push({ c: true, x, y, r: tr, shade: R() });
  }
}
function makeParking(w, R, r) {
  const spots = [];
  for (let col = 0; col < 2; col++) for (let k = 0; k < 7; k++) {
    spots.push({ x: r.x + 50 + col * (r.w - 100), y: r.y + 24 + k * ((r.h - 48) / 6), a: col === 0 ? 0 : Math.PI });
  }
  w.parking.push({ r, spots });
}
function makePlaza(w, R, r, kind, label, fountain) {
  const p = { x: r.x, y: r.y, w: r.w, h: r.h, kind, label }; w.plazas.push(p);
  if (fountain) w.trees.push({ c: true, x: r.x + r.w / 2, y: r.y + r.h / 2, r: 34, fountain: true });
  if (label) w.labels.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 + (fountain ? 62 : 0), text: label });
  return p;
}
function makeHQ(z, w, R, r) {
  makePlaza(w, R, r, 'hq', null, false);
  w.labels.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, text: z.gang.name.toUpperCase() + ' HQ', color: z.gang.color });
  const crates = [[0.15, 0.2], [0.8, 0.18], [0.2, 0.78], [0.78, 0.8], [0.5, 0.25], [0.32, 0.55], [0.68, 0.55]];
  for (const [fx, fy] of crates) {
    const s = 26 + R() * 14; addBldg(w, R, r.x + fx * r.w - s / 2, r.y + fy * r.h - s / 2, s, s, 18 + R() * 10, '#7a5a3a', { crate: true, noAc: true });
  }
  w.hq = { x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r };
}
function makeDepot(w, R, r) {
  addBldg(w, R, r.x, r.y, r.w, 72, 46, '#4a5560', { label: 'REPAIR DEPOT', noAc: true, depot: true });
  const pad = { x: r.x, y: r.y + 86, w: r.w, h: r.h - 86 };
  makePlaza(w, R, pad, 'depot', null, false);
  w.depot = { x: pad.x + pad.w / 2, y: pad.y + pad.h / 2, rect: pad };
}
function makeLandmark(z, w, R, r, L) {
  const t = L.type;
  if (t === 'park') makePark(z, w, R, r, L.name);
  else if (t === 'plaza') makePlaza(w, R, r, 'plaza', L.name, true);
  else if (t === 'tower') { makePlaza(w, R, r, 'plaza', null, false); addBldg(w, R, r.x + 50, r.y + 50, r.w - 100, r.h - 100, 300, '#6e8ca0', { label: L.name, tower: true }); }
  else if (t === 'dome') {
    makePlaza(w, R, r, 'plaza', null, false);
    addBldg(w, R, r.x + 10, r.y + 60, r.w - 20, r.h - 120, 100, '#d8d0bd', { label: L.name, dome: true, noAc: true });
  } else if (t === 'stadium') {
    w.parks.push({ x: r.x + 40, y: r.y + 40, w: r.w - 80, h: r.h - 80, field: true });
    const c = '#556070', th = 38;
    addBldg(w, R, r.x, r.y, r.w, th, 60, c, { noAc: true, label: L.name });
    addBldg(w, R, r.x, r.y + r.h - th, r.w, th, 60, c, { noAc: true });
    addBldg(w, R, r.x, r.y + th + 34, th, r.h - th * 2 - 68, 60, c, { noAc: true });
    addBldg(w, R, r.x + r.w - th, r.y + th + 34, th, r.h - th * 2 - 68, 60, c, { noAc: true });
  } else if (t === 'mill') {
    makePlaza(w, R, r, 'plaza', null, false);
    addBldg(w, R, r.x, r.y, r.w, r.h * 0.38, 95, '#8e3b2a', { label: L.name, mill: true, noAc: true });
    addBldg(w, R, r.x, r.y + r.h * 0.62, r.w, r.h * 0.38, 85, '#8a3a2c', { mill: true, noAc: true });
  } else if (t === 'gothic') {
    makePark(z, w, R, r, null, true);
    w.decor.push({ type: 'graves', r });
    addBldg(w, R, r.x + 70, r.y + 60, r.w - 140, r.h - 120, 85, '#2b2530', { label: L.name, gable: true, noAc: true });
  } else if (t === 'lighthouse') {
    makePlaza(w, R, r, 'plaza', null, false);
    addBldg(w, R, r.x + r.w / 2 - 26, r.y + r.h / 2 - 26, 52, 52, 190, '#e8e8e8', { label: L.name, lighthouse: true, noAc: true });
  }
}
function genMountain(z, w, R) {
  const pts = [[1600, 3200], [1600, 2850], [600, 2550], [2600, 2150], [600, 1750], [2600, 1350], [900, 950], [1600, 620], [1600, 330]];
  for (const [x, y] of pts) w.nodes.push({ x, y, land: true, links: [] });
  const link = (a, b) => { w.edges.push({ a, b }); w.nodes[a].links.push(b); w.nodes[b].links.push(a); };
  for (let k = 0; k < pts.length - 1; k++) link(k, k + 1);
  const branch = (from, x, y) => { w.nodes.push({ x, y, land: true, links: [] }); link(from, w.nodes.length - 1); };
  branch(3, 3050, 2450); branch(4, 250, 1450); branch(6, 420, 640); branch(5, 2950, 900);

  const hqR = { x: 1380, y: 110, w: 440, h: 230 };
  makePlaza(w, R, hqR, 'hq', null, false);
  w.labels.push({ x: 1600, y: 300, text: z.gang.name.toUpperCase() + ' HQ', color: z.gang.color });
  addBldg(w, R, 1440, 130, 130, 80, 120, '#8b949c', { label: 'SUMMIT OBSERVATORY', noAc: true });
  for (const [x, y] of [[1700, 160], [1780, 230], [1420, 250], [1640, 230]]) addBldg(w, R, x, y, 30, 30, 22, '#7a5a3a', { crate: true, noAc: true });
  w.hq = { x: 1600, y: 280, rect: hqR };

  addBldg(w, R, 1180, 2860, 340, 72, 46, '#4a5560', { label: 'BASE LODGE DEPOT', noAc: true, depot: true });
  const pad = { x: 1180, y: 2946, w: 340, h: 200 };
  makePlaza(w, R, pad, 'depot', null, false);
  w.depot = { x: pad.x + pad.w / 2, y: pad.y + pad.h / 2, rect: pad };

  const lake = { x: 220, y: 230, w: 420, h: 250 }; w.waterDraw.push(lake); w.waters.push(lake);
  w.labels.push({ x: 430, y: 520, text: 'LAKE OF THE CLOUDS' });
  w.labels.push({ x: 1100, y: 2330, text: 'MT. WASHINGTON AUTO ROAD' });
  w.labels.push({ x: 2250, y: 1650, text: 'TUCKERMAN RAVINE' });
  w.labels.push({ x: 2100, y: 2680, text: 'LIVE FREE OR DIE' });
  makeStore(w, R, { x: 1680, y: 2900, w: 200, h: 250 }, 'packie');
  makeStore(w, R, { x: 1910, y: 2900, w: 200, h: 250 }, 'dispo');

  const roadDist = (x, y) => { let m = 1e9; for (const e of w.edges) { const a = w.nodes[e.a], b = w.nodes[e.b]; m = Math.min(m, distToSeg(x, y, a.x, a.y, b.x, b.y)); } return m; };
  const inRects = (x, y, m) => [hqR, pad, lake, { x: 1180, y: 2860, w: 340, h: 300 }, { x: 1680, y: 2900, w: 440, h: 260 }].some((r) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m);
  for (let k = 0; k < 60 && w.solids.length < 34; k++) {
    const bw = 70 + R() * 50, bh = 60 + R() * 40, x = 120 + R() * (W - 360), y = 400 + R() * (H - 700);
    const cx = x + bw / 2, cy = y + bh / 2, rd = roadDist(cx, cy);
    if (rd < HALF + Math.max(bw, bh) * 0.75 || rd > 320 || inRects(cx, cy, 120)) continue;
    if (w.solids.some((s) => cx > s.x - 80 && cx < s.x + s.w + 80 && cy > s.y - 80 && cy < s.y + s.h + 80)) continue;
    addBldg(w, R, x, y, bw, bh, 30 + R() * 25, pick(z.theme.roofs), { cabin: true, noAc: true });
  }
  for (let k = 0; k < 45; k++) {
    const s = 26 + R() * 34, x = 80 + R() * (W - 160), y = 380 + R() * (H - 500);
    if (roadDist(x, y) < HALF + s + 10 || inRects(x, y, 60)) continue;
    addBldg(w, R, x - s / 2, y - s / 2, s, s * (0.7 + R() * 0.5), 14 + R() * 18, '#7b8088', { rock: true, noAc: true });
  }
  for (let k = 0; k < 900 && w.trees.length < 380; k++) {
    const tr = 13 + R() * 11, x = 40 + R() * (W - 80), y = 380 + R() * (H - 420);
    if (roadDist(x, y) < HALF + tr + 14 || inRects(x, y, 40)) continue;
    if (w.solids.some((s) => x > s.x - tr - 6 && x < s.x + s.w + tr + 6 && y > s.y - tr - 6 && y < s.y + s.h + tr + 6)) continue;
    if (w.trees.some((t) => dist(t.x, t.y, x, y) < t.r + tr + 10)) continue;
    w.trees.push({ c: true, x, y, r: tr, shade: R(), pine: true });
  }
  for (let k = 0; k < 500; k++) w.specks.push({ x: R() * W, y: R() * H, r: 4 + R() * 16, a: R() });
}

// ---------------------------------------------------------------- entities
let uid = 1;
class Robot {
  constructor(x, y, team, o = {}) {
    this.id = uid++; this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.team = team;
    this.kind = o.kind || 'gang'; this.r = 14; this.scale = o.scale || 1;
    this.hp = this.maxHp = o.hp || 60; this.weapon = o.weapon || 'fists'; this.speed = o.speed || 150;
    this.angle = rand(0, TAU); this.walk = rand(0, 10); this.cool = rand(0.2, 0.8); this.flash = 0;
    this.color = o.color || null; this.name = o.name || null; this.dead = false;
    this.target = null; this.canSee = false; this.alert = 0; this.thinkT = rand(0, 0.3); this.react = 0;
    this.wanderA = null; this.wanderT = 0; this.homeX = x; this.homeY = y; this.hurtBy = null;
    this.strafeT = 0; this.strafeDir = 1; this.stuck = 0; this.detourT = 0; this.detourA = 0; this.px = x; this.py = y;
    this.lastX = null; this.lastY = null; this.punch = 0; this.punchSide = 1; this.state = 'walk'; this.fleeT = 0; this.fx = 0; this.fy = 0;
    this.say = null; this.sayT = 0; this.paint = o.paint || null;
  }
  get rad() { return this.r * this.scale; }
}
const CAR_TYPES = [
  { type: 'sedan', w: 60, h: 28, hp: 140 }, { type: 'hatch', w: 52, h: 27, hp: 120 },
  { type: 'pickup', w: 68, h: 30, hp: 180 }, { type: 'van', w: 70, h: 32, hp: 200 },
  { type: 'lowrider', w: 74, h: 28, hp: 170 }, { type: 'bike', w: 46, h: 14, hp: 70 },
];
const CAR_COLORS = ['#c0392b', '#2c6fbb', '#e6e6e6', '#1d1f22', '#7f8c8d', '#d4a017', '#2e8b57', '#8e44ad', '#b5651d', '#f0f0f0', '#34495e'];
class Car {
  constructor(x, y, a, o = {}) {
    const t = o.t || pick(CAR_TYPES);
    this.id = uid++; this.x = x; this.y = y; this.angle = a; this.speed = 0; this.type = t.type; this.w = t.w; this.h = t.h;
    this.hp = this.maxHp = t.hp; this.color = o.color || pick(CAR_COLORS); this.driver = o.driver || null; this.dead = false;
    this.prev = -1; this.next = -1; this.honkT = 0; this.blockT = 0; this.brake = false; this.wreckT = 0; this.parked = !!o.parked; this.lastHitBy = null;
  }
  circles() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle), o = this.w * 0.28;
    return [[this.x + c * o, this.y + s * o], [this.x - c * o, this.y - s * o]];
  }
}

// ---------------------------------------------------------------- particles & fx
function addP(p) { if (G.particles.length < 700) G.particles.push(p); }
function sparks(x, y, n, color = '#ffd25a', spd = 220) {
  for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * spd; addP({ t: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.15, 0.35), max: 0.35, color }); }
}
function smoke(x, y, n = 1, color = 'rgba(60,60,60,', size = 10) {
  for (let i = 0; i < n; i++) addP({ t: 'smoke', x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-15, 15), vy: rand(-30, -10), life: rand(0.8, 1.6), max: 1.6, size: size * rand(0.7, 1.3), color });
}
function floatText(x, y, text, color = '#7CFC8A') { addP({ t: 'text', x, y, vx: 0, vy: -40, life: 1.2, max: 1.2, text, color }); }
function addDecal(d) { G.decals.push(d); if (G.decals.length > 140) G.decals.shift(); }
function say(r, text, dur = 2.2) { r.say = text; r.sayT = dur; }
function svol(x, y) { return clamp(1 - dist(x, y, G.cam.x, G.cam.y) / 1100, 0, 1); }
function shake(a) { G.cam.shake = Math.min(18, G.cam.shake + a); }

function explode(x, y, radius, dmg, src) {
  SFX.boom(svol(x, y)); shake(14 * svol(x, y) + 2);
  addP({ t: 'ring', x, y, vx: 0, vy: 0, life: 0.45, max: 0.45, size: radius });
  for (let i = 0; i < 26; i++) { const a = rand(0, TAU), s = rand(40, 260); addP({ t: 'fire', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.8), max: 0.8, size: rand(10, 24) }); }
  smoke(x, y, 14, 'rgba(40,40,40,', 22); sparks(x, y, 20, '#ffb347', 380);
  for (let i = 0; i < 8; i++) { const a = rand(0, TAU), s = rand(100, 300); addP({ t: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.6, 1.2), max: 1.2, rot: rand(0, TAU), vr: rand(-12, 12), color: '#333' }); }
  addDecal({ x, y, r: radius * 0.6, type: 'scorch', rot: rand(0, TAU) });
  for (const r of G.robots) {
    if (r.dead || (r.kind === 'player' && G.inCar) || r.riding) continue;
    const d = dist(x, y, r.x, r.y); if (d < radius + r.rad) { const f = 1 - d / (radius + r.rad); damageRobot(r, dmg * f * (r === src ? 0.5 : 1), src, ((r.x - x) / (d || 1)) * 500 * f, ((r.y - y) / (d || 1)) * 500 * f); }
  }
  for (const c of G.cars) { if (c.dead) continue; const d = dist(x, y, c.x, c.y); if (d < radius + 20 && d > 1) damageCar(c, dmg * 0.8 * (1 - d / (radius + 20)), src); }
  for (const dr of G.drones) { const d = dist(x, y, dr.x, dr.y); if (d < radius) damageDrone(dr, dmg, src); }
  alertNearby(x, y, 650, src);
}

// ---------------------------------------------------------------- combat
function alertNearby(x, y, radius, src) {
  for (const r of G.robots) {
    if (r.dead || r.kind === 'player') continue;
    const d = dist(x, y, r.x, r.y); if (d > radius) continue;
    if (r.kind === 'civ') { if (r.state !== 'flee' && Math.random() < 0.5) say(r, pick(CIV_LINES), 1.6); r.state = 'flee'; r.fleeT = rand(4, 7); r.fx = x; r.fy = y; }
    else if (src && !allied(r, src) && !src.dead) { r.alert = Math.max(r.alert, 6); if (!r.target) { r.target = src; r.lastX = src.x; r.lastY = src.y; } }
  }
}
function fire(r, isPlayer) {
  const wk = r.weapon, wp = WEAP[wk] || WEAP.fists;
  if (r.cool > 0) return false;
  if (wp.melee) { r.cool = wp.rate * (isPlayer ? 1 : r.kind === 'boss' ? 2 : 3); melee(r, wp, isPlayer); return true; }
  if (isPlayer) {
    if ((G.ammo[wk] || 0) <= 0) { SFX.click(); r.cool = 0.25; autoSwitch(); return false; }
    G.ammo[wk]--;
  }
  const npc = !isPlayer;
  r.cool = wp.rate * (npc ? wp.npcRate * (r.kind === 'boss' ? 0.6 : 1) : 1);
  const off = isPlayer && G.inCar ? 34 : r.rad + wp.len;
  const mx = r.x + Math.cos(r.angle) * off, my = r.y + Math.sin(r.angle) * off;
  const dmgMul = npc ? (0.28 + G.zone.difficulty * 0.04) * (r.kind === 'boss' ? 1.3 : 1) * (r.team === 'police' ? 0.8 : 1) : G.dmgMul;
  if (isPlayer && G.inCar) r.cool *= 1.25;
  const steady = isPlayer && G.buffs.steady > 0 ? 0.4 : 1;
  for (let i = 0; i < wp.pellets; i++) {
    const a = r.angle + (Math.random() - 0.5) * wp.spread * (npc ? 2 : steady) + (npc ? (Math.random() - 0.5) * (r.kind === 'boss' ? 0.14 : 0.24) : 0);
    const sp = wp.speed * (wp.pellets > 1 ? rand(0.85, 1.1) : 1);
    const b = { x: mx, y: my, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: wp.dmg * dmgMul * (npc && wk === 'rifle' ? 0.6 : 1), team: r.team, owner: r, life: (wp.range / wp.speed) * 1.1, rail: !!wp.pierce, rocket: !!wp.rocket, hits: null };
    if (isPlayer && R3) { const A = G.inCar ? null : G.aim, h0 = G.inCar ? 30 : 46; b.h = h0; b.vh = A ? clamp((A.h - h0) / Math.max(40, dist(A.x, A.y, mx, my)), -1.6, 3) * sp : 0; }
    G.bullets.push(b);
  }
  addP({ t: 'flash', x: mx, y: my, vx: 0, vy: 0, life: 0.06, max: 0.06, size: wp.pellets > 1 ? 18 : 12, a: r.angle });
  addP({ t: 'shell', x: r.x, y: r.y, vx: Math.cos(r.angle + 1.6) * rand(60, 120), vy: Math.sin(r.angle + 1.6) * rand(60, 120), life: 0.5, max: 0.5, rot: rand(0, TAU), vr: 20 });
  SFX.shot(wp.snd, isPlayer ? 0.9 : svol(r.x, r.y) * 0.8);
  if (isPlayer) { shake(wp.pellets > 1 ? 4 : wk === 'rifle' || wk === 'rocket' ? 5 : 1.2); r.vx -= Math.cos(r.angle) * 30; r.vy -= Math.sin(r.angle) * 30; }
  alertNearby(r.x, r.y, 480, r);
  return true;
}
function melee(r, wp, isPlayer) {
  r.punch = 0.18; r.punchSide *= -1;
  const reach = r.rad + wp.range; let hitAny = false;
  for (const t of G.robots) {
    if (t === r || t.dead || (t.kind === 'player' && G.inCar) || t.riding || allied(t, r)) continue;
    const d = dist(r.x, r.y, t.x, t.y); if (d > reach + t.rad) continue;
    if (Math.abs(angDiff(r.angle, Math.atan2(t.y - r.y, t.x - r.x))) > 0.95) continue;
    const dm = isPlayer ? wp.dmg * G.dmgMul * (G.buffs.brawl > 0 ? 1.7 : 1) * (G.time - (r.lastPunch || 0) < 0.6 ? 1.15 : 1) : wp.dmg * (0.35 + G.zone.difficulty * 0.04) * (r.kind === 'boss' ? 1.6 : 1);
    damageRobot(t, dm, r, Math.cos(r.angle) * 320, Math.sin(r.angle) * 320); hitAny = true;
  }
  for (const c of G.cars) {
    if (c.dead || c === G.inCar) continue;
    if (dist(r.x, r.y, c.x, c.y) < reach + 22 && Math.abs(angDiff(r.angle, Math.atan2(c.y - r.y, c.x - r.x))) < 1) { damageCar(c, 4, r); hitAny = true; }
  }
  r.lastPunch = G.time;
  if (hitAny) { SFX.punch(isPlayer ? 1 : svol(r.x, r.y)); if (isPlayer) shake(3); } else if (isPlayer) SFX.whoosh(0.8);
}
function damageRobot(t, dmg, src, kx = 0, ky = 0) {
  if (t.dead || dmg <= 0) return;
  if (t.kind === 'player' && storyBusy()) return;   // title cards: Tommy can't be hurt
  if (t.tyler) { t.flash = 0.1; if (t.sayT <= 0) say(t, pick(TY_LINES.hurt), 2); return; }   // Tyler is the mascot: untouchable
  if (t.derek) { t.flash = 0.1; if (t.sayT <= 0) say(t, pick(DEREK_LINES.hurt), 2); return; }   // so is Derek: the story needs him
  if (t.statik) { t.flash = 0.1; if (t.sayT <= 0) say(t, pick(['Hey! Not in here.', 'Take it outside, pal.', 'I\'m calling Sully.']), 2); return; }   // Tavern regulars: no fights inside
  if (src && src.kind === 'player' && t.kind !== 'player') G.hitMarkT = 0.12;
  if (t.kind === 'player') {
    if (G.attract) return;
    if (G.dashT > 0) return;
    if (G.buffs.tough > 0) dmg *= 0.75;
    const a = Math.min(G.armor, dmg * 0.65); G.armor -= a; dmg -= a;
    G.hurtFlash = Math.min(1, G.hurtFlash + 0.35 + dmg / 40); shake(2 + dmg / 6);
    if (G.dmgLog) { const k = src ? (src.kind === 'player' ? 'self' : src.weapon) : 'env'; G.dmgLog[k] = (G.dmgLog[k] || 0) + dmg; }
  }
  if (t.heavy) dmg *= 0.72;
  if (src && src.kind === 'player' && t.kind !== 'player') t.dmgAcc = (t.dmgAcc || 0) + dmg;
  t.hp -= dmg; t.flash = 0.1; t.vx += kx; t.vy += ky;
  if (t.gf) { t.hp = Math.max(t.maxHp * 0.3, t.hp); gfHurt(t, src); }
  sparks(t.x, t.y, 4); SFX.hit(t.kind === 'player' ? 0.8 : svol(t.x, t.y) * 0.6);
  if (Math.random() < 0.3) addDecal({ x: t.x + rand(-8, 8), y: t.y + rand(-8, 8), r: rand(3, 6), type: 'oil', rot: 0 });
  if (src && src !== t && !src.dead) {
    t.hurtBy = src;
    if ((t.kind === 'gang' || t.kind === 'boss') && !allied(t, src)) {
      t.target = src; t.alert = 8; t.lastX = src.x; t.lastY = src.y; t.react = Math.min(t.react, 0.2);
      for (const o of G.robots) if (!o.dead && o.team === t.team && o !== t && !allied(o, src) && dist(o.x, o.y, t.x, t.y) < 380) { o.alert = Math.max(o.alert, 6); if (!o.target) o.target = src; }
    }
    if (t.kind === 'civ') { t.state = 'flee'; t.fleeT = 6; t.fx = src.x; t.fy = src.y; if (src.kind === 'player') addHeat(0.25); }
    if (t.team === 'police' && src.kind === 'player') addHeat(0.06);
  }
  if (t.hp <= 0) killRobot(t, src);
}
function killRobot(t, src) {
  t.dead = true; t.hp = 0;
  sparks(t.x, t.y, 16, '#ffd25a', 300); smoke(t.x, t.y, 6);
  for (let i = 0; i < 5; i++) { const a = rand(0, TAU), s = rand(80, 220); addP({ t: 'debris', x: t.x, y: t.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.6, 1.1), max: 1.1, rot: rand(0, TAU), vr: rand(-14, 14), color: i % 2 ? '#d9dde2' : (t.paint || '#555') }); }
  addDecal({ x: t.x, y: t.y, r: 14 * t.scale + rand(0, 6), type: 'oil', rot: rand(0, TAU) });
  addDecal({ x: t.x, y: t.y, r: 10 * t.scale, type: 'wreck', rot: rand(0, TAU), color: t.paint || '#9aa0a6' });
  if (t.kind !== 'player' && R3) { const ka = Math.atan2(t.vy, t.vx), rel = angDiff(t.angle, ka); G.corpses.push({ robot: t, t: 0, life: 7, side: Math.abs(rel) < Math.PI / 2 ? 1 : -1, twist: Math.abs(Math.sin(rel)) > 0.6 ? Math.sign(Math.sin(rel)) : 0, vx: t.vx * 0.6, vy: t.vy * 0.6, bounce: 0 }); }
  SFX.punch(svol(t.x, t.y) * 0.7);
  if (t.kind === 'player') { playerDied(); return; }
  if (t.dmgAcc) dmgNum(t);
  const byPlayer = src && src.kind === 'player';
  let mul = 1;
  if (byPlayer && t.kind !== 'civ') { G.combo = G.time - G.comboT < 4 ? G.combo + 1 : 1; G.comboT = G.time; mul = comboMul() * (G.buffs.hype > 0 ? 1.5 : 1); G.statKills++; lbPending++; G.hitStop = t.kind === 'boss' ? 0.6 : 0.04; comboAnnounce(); }
  if (t.kind === 'boss') explode(t.x, t.y, 90, 0, null);
  // drops
  if (t.kind !== 'civ' || Math.random() < 0.5) {
    const cash = Math.round((t.kind === 'boss' ? 400 : t.kind === 'civ' ? randi(3, 12) : (randi(10, 32) + G.zone.difficulty * 3) * (t.heavy ? 2.5 : 1)) * mul);
    G.pickups.push({ x: t.x + rand(-10, 10), y: t.y + rand(-10, 10), type: 'cash', amount: cash, life: 30, bob: rand(0, TAU) });
  }
  if (t.kind !== 'civ') {
    if (t.weapon !== 'fists' && Math.random() < (t.kind === 'boss' ? 1 : 0.38)) G.pickups.push({ x: t.x + rand(-14, 14), y: t.y + rand(-14, 14), type: 'weapon', weapon: t.weapon, life: 30, bob: rand(0, TAU) });
    if (Math.random() < 0.16) G.pickups.push({ x: t.x + rand(-14, 14), y: t.y + rand(-14, 14), type: 'battery', life: 30, bob: rand(0, TAU) });
    if (Math.random() < (t.heavy ? 0.45 : 0.08)) G.pickups.push({ x: t.x + rand(-14, 14), y: t.y + rand(-14, 14), type: 'armor', life: 30, bob: rand(0, TAU) });
  }
  const byCD = byPlayer || (src && src.team === 'cd');
  if (byPlayer) {
    if (t.kind === 'civ') { addHeat(1); addRespect(-3); }
    else if (t.team === 'police') addHeat(0.6);
    else if (t.cd) { addRespect(-20); toast('You scrapped one of your own crew!'); }
    else if (t.team === G.zone.id && !G.liberated && t.kind === 'gang') { G.kills++; addRespect(t.heavy ? 5 : 2); if (!G.bossSpawned && !turfOn() && G.kills >= G.zone.kills) spawnBoss(); }
    else if (t.kind === 'gang') addRespect(1);
    if (t.kind !== 'civ') gfReact('kill', 0.16);
  }
  if (byCD && t.team === G.zone.id && t.kind === 'gang') onGangKill(t);
  if (t.bounty && G.bounty && G.bounty.robot === t) bountyDone(byPlayer);
  if (t.kind === 'boss' && t === G.boss) liberate();
}
function damageCar(c, dmg, src) {
  if (c.dead) return;
  c.hp -= dmg; if (src) c.lastHitBy = src;
  if (c === G.inCar) shake(dmg / 10);
  if (c.driver === 'npc' && src && src.kind === 'player' && Math.random() < 0.02) addHeat(0.1);
  if (c.hp <= 0) {
    c.dead = true; c.speed *= 0.3; c.wreckT = 45; c.driver = null;
    const by = src || c.lastHitBy;
    if (c.cop && by && by.kind === 'player') addHeat(0.8);
    explode(c.x, c.y, 120, 75, by);
    if (c === G.inCar) { exitCar(true); damageRobot(G.player, 45, null); }
  }
}
function damageDrone(d, dmg, src) {
  if (d.dead) return; d.hp -= dmg; d.flash = 0.1; sparks(d.x, d.y, 5, '#9fd3ff');
  if (d.hp <= 0) {
    d.dead = true; explode(d.x, d.y, 60, 20, null);
    if (src && src.kind === 'player') { addHeat(0.4); G.pickups.push({ x: d.x, y: d.y, type: 'cash', amount: 40, life: 30, bob: 0 }); }
  }
}
function addHeat(v) { if (G.attract) return; G.heat = clamp(G.heat + v, 0, 5); G.heatT = G.time; }
function heatStars() { return G.heat <= 0.05 ? 0 : Math.min(5, Math.ceil(G.heat - 0.05)); }

// ---------------------------------------------------------------- spawning helpers
// On the real map the street graph is huge, so most picks come from streets near the action.
function pickEdge() {
  const w = G.world; if (!w.real || Math.random() < 0.15) return pick(w.edges);
  const c = center(), near = [];
  for (const e of w.edges) { const a = w.nodes[e.a]; if (Math.abs(a.x - c.x) < 2200 && Math.abs(a.y - c.y) < 2200) near.push(e); }
  return near.length ? pick(near) : pick(w.edges);
}
function randomRoadPoint(sidewalk) {
  const w = G.world, e = pickEdge(), a = w.nodes[e.a], b = w.nodes[e.b];
  const t = Math.random(), len = dist(a.x, a.y, b.x, b.y) || 1;
  const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, hw = e.hw || HALF;
  const off = sidewalk ? (Math.random() < 0.5 ? -1 : 1) * (hw + 10) : rand(-hw + 14, hw - 14);
  return { x: lerp(a.x, b.x, t) + nx * off, y: lerp(a.y, b.y, t) + ny * off, e, t };
}
function center() { return G.attract || !G.player ? G.cam : G.inside && G.insideDef ? G.insideDef.door : G.player; }
function viewHalf() { return { hw: SW / 2 / G.cam.zoom, hh: SH / 2 / G.cam.zoom }; }
function offscreen(x, y, pad = 60) { if (R3) return !R3.inView(x, y, pad); const { hw, hh } = viewHalf(); return Math.abs(x - G.cam.x) > hw + pad || Math.abs(y - G.cam.y) > hh + pad; }
function findSpawn(minD, maxD, sidewalk, r = 16) {
  const c = center();
  for (let k = 0; k < 40; k++) {
    const p = randomRoadPoint(sidewalk); const d = dist(p.x, p.y, c.x, c.y);
    if (d < minD || d > maxD || !offscreen(p.x, p.y) || !freeAt(p.x, p.y, r)) continue;
    return p;
  }
  return null;
}
function gangOf(id) { return ZONES.find((z) => z.id === id); }
function spawnGangMember(teamId, x, y) {
  const z = gangOf(teamId), diff = G.zone.difficulty;
  const pool = diff < 1 ? ['fists', 'fists', 'pistol', 'pistol', 'pistol'] : diff < 3 ? ['fists', 'pistol', 'pistol', 'smg', 'shotgun'] : ['fists', 'pistol', 'smg', 'smg', 'shotgun', 'rifle'];
  const heavy = Math.random() < 0.08 + diff * 0.025;
  const r = new Robot(x, y, teamId, { kind: 'gang', hp: (50 + diff * 7) * (heavy ? 2.4 : 1), weapon: heavy ? pick(diff >= 3 ? ['shotgun', 'smg', 'rocket'] : ['shotgun', 'smg']) : pick(pool), speed: rand(125, 160) * (heavy ? 0.75 : 1), paint: z.gang.color, scale: heavy ? 1.25 : 1 });
  r.heavy = heavy; r.lines = z.lines; G.robots.push(r); return r;
}
function spawnGangGroup(teamId, p, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 8; k++) {
      const x = p.x + rand(-50, 50), y = p.y + rand(-50, 50);
      if (freeAt(x, y, 16)) { out.push(spawnGangMember(teamId, x, y)); break; }
    }
  }
  return out;
}
const CIV_PAINTS = ['#f2c14e', '#e85d75', '#5dade2', '#a3e635', '#f97316', '#9aa5b1', '#b08968', '#6b8e7b'];
function spawnCiv(x, y) {
  const r = new Robot(x, y, 'civ', { kind: 'civ', hp: 35, speed: 70, paint: pick(CIV_PAINTS) });
  r.wanderA = rand(0, TAU); G.robots.push(r); return r;
}
function spawnTraffic(near) {
  const c = center(), w = G.world;
  for (let k = 0; k < 30; k++) {
    const e = pickEdge(), fwd = Math.random() < 0.5;
    const ia = fwd ? e.a : e.b, ib = fwd ? e.b : e.a, a = w.nodes[ia], b = w.nodes[ib];
    const t = rand(0.2, 0.8), len = dist(a.x, a.y, b.x, b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    const x = lerp(a.x, b.x, t) - Math.sin(ang) * 22, y = lerp(a.y, b.y, t) + Math.cos(ang) * 22;
    const d = dist(x, y, c.x, c.y);
    if (near) { if (d < 300 || d > 1400) continue; } else if (d < 700 || d > 1500 || !offscreen(x, y, 120)) continue;
    if (G.cars.some((o) => dist(o.x, o.y, x, y) < 90)) continue;
    if (len < 10) continue;
    const car = new Car(x, y, ang, { driver: 'npc' }); car.prev = ia; car.next = ib; car.speed = 100; G.cars.push(car); return car;
  }
  return null;
}
function spawnBoss() {
  G.bossSpawned = true;
  const z = G.zone, hq = G.world.hq, hin = G.world.hqIn;
  if (hin) {   // real map: Big Sully and his crew wait inside the HQ hall
    const s0 = hin.bossSpot, b = new Robot(s0.x, s0.y, z.id, { kind: 'boss', hp: z.boss.hp, weapon: z.boss.weapon, speed: 115, scale: 1.5, name: z.boss.name, paint: z.gang.color });
    b.lines = z.lines; b.alert = 0; b.inside = hin.room; b.angle = Math.PI / 2; G.robots.push(b); G.boss = b;
    const rm = hin.room, spots = [[0.25, 0.25], [0.75, 0.2], [0.3, 0.75], [0.7, 0.62], [0.88, 0.3], [0.55, 0.5]];
    for (const [fx, fy] of spots) { const q = openSpotNear(rm.x + rm.w * fx, rm.y + rm.h * fy, 18), x = q.x, y = q.y; if (!freeAt(x, y, 18)) continue; const r = spawnGangMember(z.id, x, y); r.inside = rm; r.homeX = x; r.homeY = y; r.hqGuard = true; r.alert = 0; }
    banner(z.boss.name.toUpperCase(), 'is holed up inside the ' + z.gang.name + ' HQ on East First. Go in.');
    SFX.siren(0.6); return;
  }
  const b = new Robot(hq.x, hq.y, z.id, { kind: 'boss', hp: z.boss.hp, weapon: z.boss.weapon, speed: 115, scale: 1.5, name: z.boss.name, paint: z.gang.color });
  b.lines = z.lines; b.alert = 0; G.robots.push(b); G.boss = b;
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; const x = hq.x + Math.cos(a) * 80, y = hq.y + Math.sin(a) * 80; if (freeAt(x, y, 16)) spawnGangMember(z.id, x, y); }
  banner(z.boss.name.toUpperCase(), 'has entered the turf — hit the ' + z.gang.name + ' HQ');
  SFX.siren(0.6);
}
function liberate() {
  const z = G.zone; G.liberated = true; G.boss = null;
  save.liberated[z.id] = true; save.unlocked = Math.max(save.unlocked, Math.min(ZONES.length, G.zi + 2));
  G.cash += 500; floatText(G.player.x, G.player.y - 30, '+$500');
  let sub = '+$500 scrap';
  if (z.reward && !G.owned[z.reward]) { G.owned[z.reward] = true; G.ammo[z.reward] = (G.ammo[z.reward] || 0) + WEAP[z.reward].pick * 3; sub += ' · ' + WEAP[z.reward].name + ' unlocked'; }
  else if (z.reward) { G.ammo[z.reward] += WEAP[z.reward].pick * 3; }
  G.armor = 100; G.heat = 0; G.war = null; G.attack = null; if (turfOn()) { G.turf = G.turf.map((t) => (t ? 'cd' : null)); saveTurf(); } addRespect(150);
  for (const r of G.robots) if (!r.dead && r.team === z.id && r.kind === 'gang' && !r.bounty) { r.kind = 'civ'; r.team = 'civ'; r.state = 'flee'; r.fleeT = 10; r.fx = G.player.x; r.fy = G.player.y; r.weapon = 'fists'; say(r, 'We give up!'); }
  banner('TURF LIBERATED', sub); SFX.fanfare(); writeSave();
}

// ---------------------------------------------------------------- input
const input = { keys: {}, pressed: {}, mouse: { x: 0, y: 0, down: false }, touchMode: false,
  move: { id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0 }, aim: { id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0 } };
const PAD = { on: false, B: [], prev: [], lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, navT: 0, focus: null };   // game controller state (see pollPad)
input.pad = PAD;
window.addEventListener('keydown', (e) => {
  if (!input.keys[e.code]) input.pressed[e.code] = true;
  input.keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && G.running) e.preventDefault();
});
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; if (e.code === 'Tab' && G.wheel) closeWheel(true); });
window.addEventListener('blur', () => { input.keys = {}; input.mouse.down = false; input.fireHeld = false; if (G.wheel) closeWheel(false); });
const STICK_R = 56;
const mouseLocked = () => document.pointerLockElement === canvas;
let lockTriedAt = 0, lockHinted = false;
function lockMouse() {
  if (!R3 || !G.running || G.attract || G.paused || input.touchMode || (input.pad && input.pad.on) || mouseLocked() || G.lockFailed) return;
  lockTriedAt = performance.now();
  try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) {} }); } catch (e) { try { canvas.requestPointerLock(); } catch (e2) {} }
  setTimeout(() => { if (!mouseLocked() && G.running && !G.paused && !input.touchMode && performance.now() - lockTriedAt < 1500 && !G.lockFailed) { G.lockFailed = true; toast('Mouse capture is blocked here — free-look is on: move the mouse to the screen edges to keep turning. Click to retry capture.'); } }, 900);
}
document.addEventListener('pointerlockerror', () => { G.lockFailed = true; toast('Mouse capture blocked — free-look mode. Push the mouse to the screen edge to keep turning.'); });
// Phones in portrait get the whole game rotated 90° (see resize()); map screen coords back into game space.
const PITCH_MIN = -0.8, PITCH_MAX = 1.15;   // look up at rooftops/drones, down at your feet
function evX(e) { return G.rot ? e.clientY : e.clientX; }
function evY(e) { return G.rot ? window.innerWidth - e.clientX : e.clientY; }
function evDX(e) { return G.rot ? (e.movementY || 0) : (e.movementX || 0); }
function evDY(e) { return G.rot ? -(e.movementX || 0) : (e.movementY || 0); }
const SENS_STEPS = [[0.6, 'Low'], [1, 'Normal'], [1.5, 'High'], [2.2, 'Very high']];
function sensLabel() { const i = SENS_STEPS.findIndex(([v]) => Math.abs(v - G.sens) < 0.01); return 'Mouse: ' + (i >= 0 ? SENS_STEPS[i][1] : G.sens + 'x'); }
function cycleSens() { let i = SENS_STEPS.findIndex(([v]) => Math.abs(v - G.sens) < 0.01); i = (i + 1) % SENS_STEPS.length; G.sens = SENS_STEPS[i][0]; try { localStorage.setItem('cta_sens', G.sens + ''); } catch (e) {} }
canvas.addEventListener('pointerdown', (e) => {
  SFX.init(); SFX.resume();
  if (e.pointerType === 'mouse' && G.wheel) { closeWheel(e.button === 0); return; }
  if (e.pointerType === 'mouse') { input.touchMode = false; input.mouse.down = e.button === 0; input.mouse.x = evX(e); input.mouse.y = evY(e); if (R3 && G.running && !G.attract && !G.paused && !mouseLocked()) { G.lockFailed = false; lockMouse(); } return; }
  input.touchMode = true; setTouchUI(true);
  if (G.wheel) { const dx = evX(e) - SW / 2, dy = evY(e) - SH / 2; if (Math.hypot(dx, dy) < Math.min(SW, SH) * 0.16) closeWheel(false); else { wheelPick(dx, dy); closeWheel(true); } return; }
  const st = evX(e) < SW / 2 ? input.move : input.aim;
  if (st.id !== null) return;
  st.id = e.pointerId; st.ox = st.x = evX(e); st.oy = st.y = evY(e); st.dx = st.dy = 0;
  try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic or already-released pointer */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && G.wheel) { if (document.pointerLockElement) { G.wheel.cx += evDX(e); G.wheel.cy += evDY(e); wheelPick(G.wheel.cx, G.wheel.cy); } else wheelPick(evX(e) - SW / 2, evY(e) - SH / 2); return; }
  if (e.pointerType === 'mouse') { if (R3 && G.running && !G.attract && !G.paused) { const k = (mouseLocked() ? 1 : 0.85) * G.sens; G.cam.yaw += evDX(e) * 0.0032 * k; G.cam.pitch = clamp(G.cam.pitch + evDY(e) * 0.0022 * k, PITCH_MIN, PITCH_MAX); if (e.movementX || e.movementY) G.cam.lookT = G.time; input.mouse.inside = true; } input.mouse.x = evX(e); input.mouse.y = evY(e); if (input.touchMode) { input.touchMode = false; setTouchUI(false); } return; }
  for (const st of [input.move, input.aim]) {
    if (st.id !== e.pointerId) continue;
    if (R3 && st === input.aim) { G.cam.yaw += (evX(e) - st.x) * 0.008; G.cam.pitch = clamp(G.cam.pitch + (evY(e) - st.y) * 0.004, PITCH_MIN, PITCH_MAX); G.cam.lookT = G.time; st.x = evX(e); st.y = evY(e); continue; }
    let dx = evX(e) - st.ox, dy = evY(e) - st.oy; const d = Math.hypot(dx, dy);
    if (d > STICK_R) { st.ox += (dx / d) * (d - STICK_R); st.oy += (dy / d) * (d - STICK_R); dx = evX(e) - st.ox; dy = evY(e) - st.oy; }
    st.x = evX(e); st.y = evY(e); st.dx = dx / STICK_R; st.dy = dy / STICK_R;
  }
});
document.addEventListener('mouseleave', () => { input.mouse.inside = false; });
document.addEventListener('mouseenter', () => { input.mouse.inside = true; });
const endPtr = (e) => {
  if (e.pointerType === 'mouse') { input.mouse.down = false; return; }
  for (const st of [input.move, input.aim]) if (st.id === e.pointerId) { st.id = null; st.dx = st.dy = 0; }
};
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { if (G.running && !G.paused) { cycleWeapon(e.deltaY > 0 ? 1 : -1); e.preventDefault(); } }, { passive: false });
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

function cycleWeapon(dir) {
  if (G.attract || !G.player) return;
  const owned = WEAP_ORDER.filter((k) => G.owned[k] && (k === 'fists' || G.ammo[k] > 0));
  let i = owned.indexOf(G.weapon); if (i < 0) i = 0;
  G.weapon = owned[(i + dir + owned.length) % owned.length]; if (G.player) G.player.weapon = G.weapon; SFX.click();
}
function selectWeapon(k) { if (G.owned[k] && (k === 'fists' || G.ammo[k] > 0)) { G.weapon = k; G.player.weapon = k; SFX.click(); } }
function autoSwitch() {
  for (const k of ['rifle', 'shotgun', 'smg', 'pistol']) if (G.owned[k] && G.ammo[k] > 0 && k !== G.weapon) { G.weapon = k; G.player.weapon = k; return; }
  G.weapon = 'fists'; G.player.weapon = 'fists';
}

// ---------------------------------------------------------------- cars: enter/exit
function nearestEnterableCar() {
  const p = G.player; let best = null, bd = 78;
  for (const c of G.cars) { if (c.dead || c.driver === 'cop' || c.driver === 'gang') continue; const d = dist(p.x, p.y, c.x, c.y); if (d < bd) { bd = d; best = c; } }
  return best;
}
function toggleCar() {
  if (!G.player || G.player.dead) return;
  if (G.inCar) { exitCar(false); return; }
  const c = nearestEnterableCar(); if (!c) return;
  if (c.driver === 'npc') {
    const side = c.angle - Math.PI / 2;
    const civ = spawnCiv(c.x + Math.cos(side) * 34, c.y + Math.sin(side) * 34);
    collideWorld(civ, civ.rad);
    civ.state = 'flee'; civ.fleeT = 6; civ.fx = c.x; civ.fy = c.y; say(civ, pick(['My ride!', 'Carjacker!', 'Hey! I was driving that!', 'Call the drones!']));
    addHeat(0.35); floatText(c.x, c.y - 26, 'JACKED!', '#ffd25a');
  }
  if (c.cop) { addHeat(1); toast('You stole a State Patrol cruiser. Bold.'); } else if (Math.random() < 0.6) toast(`📻 ${STATIONS[RADIOX.station].name} — ${pick(STATIONS[RADIOX.station].dj)}`);
  c.driver = 'player'; c.parked = false; G.inCar = c; SFX.door();
}
function exitCar(eject) {
  const c = G.inCar; if (!c) return; const p = G.player;
  for (const side of [-1, 1]) {
    const a = c.angle + (side * Math.PI) / 2, x = c.x + Math.cos(a) * 36, y = c.y + Math.sin(a) * 36;
    if (freeAt(x, y, 14)) { p.x = x; p.y = y; break; }
    p.x = x; p.y = y;
  }
  collideWorld(p, p.rad);
  if (!c.dead) c.driver = null;
  p.vx = Math.cos(c.angle) * c.speed * 0.4; p.vy = Math.sin(c.angle) * c.speed * 0.4;
  G.inCar = null; if (!eject) SFX.door();
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.time += dt;
  const P = G.player;
  if (!G.attract) handleKeys(); else input.pressed = {};
  updateBuffs(dt);
  if (!G.attract && P && !P.dead) updatePlayer(dt);
  for (const r of G.robots) {
    if (r.dead || r.kind === 'player' || r.riding) continue;
    if (r.gf) aiGF(r, dt); else if (r.tyler) aiTyler(r, dt); else if (r.derek) aiDerek(r, dt); else if (r.statik) aiStatic(r, dt); else if (r.kind === 'civ') aiCiv(r, dt); else aiGang(r, dt);
  }
  moveRobots(dt);
  updateCars(dt);
  updateDrones(dt);
  updateCorpses(dt);
  updatePolice(dt);
  updateNades(dt);
  updateBullets(dt);
  updatePickups(dt);
  updateParticles(dt);
  spawner(dt);
  updateWorldState(dt);
  updateTerritory(dt);
  if (!G.attract) {
    if (G.time - G.heatT > 9 && G.heat > 0) G.heat = Math.max(0, G.heat - dt * 0.12 * (G.buffs.chill > 0 ? 3 : 1));
    if (G.deadT > 0) { G.deadT -= dt; if (G.deadT <= 0) respawn(); }
    G.hurtFlash = Math.max(0, G.hurtFlash - dt * 1.6);
    if (P && !P.dead) {
      const dp = G.world.depot.rect;
      const inDepot = P.x > dp.x && P.x < dp.x + dp.w && P.y > dp.y && P.y < dp.y + dp.h;
      if (inDepot) {
        if (G.inCar) {
          if (heatStars() > 0 || G.inCar.hp < G.inCar.maxHp) {
            const cost = heatStars() > 0 ? 50 : 0;
            if (G.cash >= cost) { G.cash -= cost; G.heat = 0; G.drones.forEach((d) => (d.leave = true)); G.inCar.hp = G.inCar.maxHp; G.inCar.color = pick(CAR_COLORS); toast(cost ? 'Fresh paint, new plates. Heat cleared (−$50)' : 'Car repaired'); SFX.pickup(); }
          }
        } else if (P.hp < P.maxHp) { P.hp = Math.min(P.maxHp, P.hp + 30 * dt); if (Math.random() < 0.2) sparks(P.x, P.y - 10, 1, '#7CFC8A', 60); }
      }
    }
    G.saveT += dt; if (G.saveT > 15) { G.saveT = 0; writeSave(); }
  }
  updateCamera(dt);
  // cleanup
  G.robots = G.robots.filter((r) => !r.dead || r.kind === 'player');
  G.bullets = G.bullets.filter((b) => b.life > 0);
  G.drones = G.drones.filter((d) => !d.dead && !d.gone);
}
function handleKeys() {
  const pr = input.pressed;
  if (pr.Escape || pr.KeyP) togglePause();
  if (pr.KeyE || pr.KeyF || pr.Enter) toggleCar();
  if (pr.KeyQ) cycleWeapon(-1);
  if (pr.Tab) openWheel();
  if (pr.KeyM) openAnyMap();
  if (pr.KeyH) { SFX.horn(1); hop(); }
  if (pr.ShiftLeft || pr.ShiftRight) input.dashQ = true;
  if (pr.KeyG) throwGrenade();
  if (pr.KeyB) openStore();
  if (pr.KeyV) toggleViceMenu();
  if (pr.KeyR) { if (G.inCar) radio(1); else recruit(); }
  ['beer', 'liquor', 'cigs', 'weed'].forEach((k, i) => { if (pr['Digit' + [7, 8, 9, 0][i]]) useVice(k); });
  WEAP_ORDER.forEach((k, i) => { if (pr['Digit' + (i + 1)]) selectWeapon(k); });
  input.pressed = {};
}
function updatePlayer(dt) {
  const P = G.player, k = input.keys;
  let mx = 0, my = 0;
  if (k.KeyW || k.ArrowUp) my -= 1; if (k.KeyS || k.ArrowDown) my += 1;
  if (k.KeyA || k.ArrowLeft) mx -= 1; if (k.KeyD || k.ArrowRight) mx += 1;
  if (input.move.id !== null) { mx = input.move.dx; my = input.move.dy; }
  else if (PAD.on && (PAD.lx || PAD.ly)) { mx = PAD.lx; my = PAD.ly; }
  if (R3 && (!G.inCar || input.move.id !== null)) { const f = -my, rt = mx, cy = Math.cos(G.cam.yaw), sy = Math.sin(G.cam.yaw); mx = f * cy - rt * sy; my = f * sy + rt * cy; }
  const drunk = Math.min(1, (G.buffs.drunk || 0) / 35);
  if (drunk > 0 && (mx || my)) { mx += Math.sin(G.time * 1.7) * 0.45 * drunk; my += Math.cos(G.time * 1.3) * 0.45 * drunk; }
  const mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
  P.cool -= dt; P.flash -= dt; P.punch -= dt; P.sayT -= dt;
  G.dashCD -= dt; G.dashT -= dt;
  if (G.inCar) { driveCar(G.inCar, dt, mx, my, mag); P.x = G.inCar.x; P.y = G.inCar.y; P.vx = P.vy = 0; if (input.dashQ) hop(); input.dashQ = false; }
  else {
    if (input.dashQ && G.dashCD <= 0) {
      const da = mag > 0.15 ? Math.atan2(my, mx) : P.angle;
      P.vx = Math.cos(da) * 660; P.vy = Math.sin(da) * 660; G.dashT = 0.17; G.dashCD = 0.8; SFX.dash();
    }
    input.dashQ = false;
    if (G.dashT > 0) addP({ t: 'ghost', x: P.x, y: P.y, vx: 0, vy: 0, life: 0.25, max: 0.25 });
    else { const sprint = ((k.ShiftLeft || k.ShiftRight) && !input.touchMode) || (input.move.id !== null && mag > 0.92) || (PAD.on && Math.hypot(PAD.lx, PAD.ly) > 0.92); G.sprinting = sprint && mag > 0.2;   // hold Shift, or push the stick all the way
      const spd = 185 * G.spdMul * (G.sprinting ? 1.4 : 1), kk = 1 - Math.exp(-14 * dt); P.vx += (mx * spd - P.vx) * kk; P.vy += (my * spd - P.vy) * kk; }
  }
  let firing = false;
  if (R3) {
    const wantFire = input.touchMode ? !!input.fireHeld : (input.mouse.down || (!!k.Space && !G.inCar) || !!input.padFire);
    const aimHeld = PAD.on && PAD.lt > 0.3 && !G.inCar;                                   // ZL / LT = aim
    const faceMove = (input.touchMode || PAD.on) && !wantFire && !aimHeld && mag > 0.15 && !G.inCar;
    if (faceMove) {   // stick players: Tommy turns to walk where you push, the camera drifts in behind him
      const ma = Math.atan2(my, mx); P.angle += angDiff(P.angle, ma) * Math.min(1, dt * 12); G.aim = null;
      if (mag > 0.35 && G.time - G.cam.lookT > 1.0) { const d = angDiff(G.cam.yaw, ma); if (Math.abs(d) < 1.0) G.cam.yaw += d * (1 - Math.exp(-1.3 * dt)); }   // only when running mostly forward, so strafing doesn't spin you
    }
    else if (!G.debugNoAim && !faceMove) {
      const A = !input.touchMode && !G.inCar ? aimSolve() : null;
      if (A && dist(A.x, A.y, P.x, P.y) > 30) {
        G.aim = A; P.angle = Math.atan2(A.y - P.y, A.x - P.x); G.assistTarget = A.hit;
        if (!A.hit) { const a2 = aimAssist(P.angle, PAD.on ? 0.12 : 0.05), tg = G.assistTarget; if (tg) { const th = G.drones.includes(tg) ? DRONE_H : 38 * (tg.scale || 1); if (Math.abs(th - A.h) < 70) { P.angle = a2; G.aim = { x: tg.x, y: tg.y, h: th, hit: tg }; } } }   // light assist, only if you're already aiming near its height
      } else { P.angle = aimAssist(G.cam.yaw, input.touchMode ? 0.55 : PAD.on ? 0.14 : 0.07); const tg = G.assistTarget; G.aim = tg ? { x: tg.x, y: tg.y, h: G.drones.includes(tg) ? DRONE_H : 38 * (tg.scale || 1), hit: tg } : null; }
    }
    firing = wantFire;
  } else if (input.touchMode) {
    const a = input.aim, am = Math.hypot(a.dx, a.dy);
    if (a.id !== null && am > 0.28) {
      let ang = Math.atan2(a.dy, a.dx);
      // aim assist
      let best = null, bs = 0.4;
      for (const r of G.robots) {
        if (r.dead || r === P || r.kind === 'civ' || isCD(r) || r.riding) continue;
        const d = dist(P.x, P.y, r.x, r.y); if (d > 560) continue;
        const da = Math.abs(angDiff(ang, Math.atan2(r.y - P.y, r.x - P.x))); if (da < bs && los(P.x, P.y, r.x, r.y)) { bs = da; best = r; }
      }
      for (const d of G.drones) { const da = Math.abs(angDiff(ang, Math.atan2(d.y - P.y, d.x - P.x))); if (da < bs && dist(P.x, P.y, d.x, d.y) < 500) { bs = da; best = d; } }
      if (best) ang = Math.atan2(best.y - P.y, best.x - P.x);
      P.angle = ang; firing = true;
    } else if (mag > 0.15 && !G.inCar) P.angle += angDiff(P.angle, Math.atan2(my, mx)) * Math.min(1, dt * 12);
  } else {
    const wpos = screenToWorld(input.mouse.x, input.mouse.y);
    P.angle = Math.atan2(wpos.y - P.y, wpos.x - P.x); firing = input.mouse.down || k.Space;
  }
  if (firing && !(G.inCar && WEAP[G.weapon].melee)) fire(P, true);
}
function driveCar(c, dt, mx, my, mag) {
  const k = input.keys; let thr = 0, steer = 0;
  if (input.move.id !== null) {
    if (mag > 0.2) {
      const desired = Math.atan2(my, mx), diff = angDiff(c.angle, desired);
      if (Math.abs(diff) < 2.0) { thr = mag; steer = clamp(diff * 2.2, -1, 1); }
      else { thr = -mag * 0.8; steer = -clamp(angDiff(c.angle + Math.PI, desired) * 2.2, -1, 1); }
    }
  } else if (PAD.on && (PAD.rt || PAD.lt || PAD.lx || PAD.ly)) {
    thr = PAD.rt - PAD.lt; if (!thr && Math.abs(PAD.ly) > 0.35) thr = -PAD.ly; steer = PAD.lx;
  } else {
    if (k.KeyW || k.ArrowUp) thr += 1; if (k.KeyS || k.ArrowDown) thr -= 1;
    if (k.KeyA || k.ArrowLeft) steer -= 1; if (k.KeyD || k.ArrowRight) steer += 1;
  }
  const hand = k.Space || (PAD.on && !!PAD.B[1]);
  const bike = c.type === 'bike', low = c.type === 'lowrider';
  if (thr > 0) c.speed += (c.speed < 0 ? 900 : bike ? 560 : low ? 380 : 420) * thr * dt;
  else if (thr < 0) c.speed += (c.speed > 0 ? -900 : -300) * -thr * dt;
  else c.speed *= Math.exp(-1.1 * dt);
  if (hand) c.speed *= Math.exp(-2.5 * dt);
  c.speed = clamp(c.speed, -210, bike ? 680 : low ? 540 : 580);
  c.brake = (thr < 0 && c.speed > 0) || hand;
  c.angle += steer * (hand ? (bike ? 4.4 : 3.6) : bike ? 3.3 : 2.7) * clamp(c.speed / 170, -1, 1) * dt;
  c.lean = (c.lean || 0) + (steer * clamp(c.speed / 300, -1, 1) * (bike ? 0.5 : 0) - (c.lean || 0)) * Math.min(1, dt * 6);
  const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
  if (hand && Math.abs(c.speed) > 200 && steer) {
    addDecal({ x: c.x, y: c.y, r: 3, type: 'skid', rot: c.angle });
    for (const s of [-1, 1]) if (Math.random() < 0.7) addP({ t: 'smoke', x: c.x - cs * c.w * 0.3 - sn * c.h * 0.5 * s, y: c.y - sn * c.w * 0.3 + cs * c.h * 0.5 * s, h: 6, vx: -cs * 40 + rand(-20, 20), vy: -sn * 40 + rand(-20, 20), life: rand(0.5, 0.9), max: 0.9, size: 7, color: 'rgba(210,210,210,' });
    if (Math.random() < dt * 6) SFX.whoosh(0.5);
  } else if (thr > 0 && Math.abs(c.speed) < 260 && Math.random() < dt * 5) addP({ t: 'smoke', x: c.x - cs * c.w * 0.52 - sn * c.h * 0.3, y: c.y - sn * c.w * 0.52 + cs * c.h * 0.3, h: 6, vx: -cs * 30, vy: -sn * 30, life: 0.5, max: 0.5, size: 4, color: 'rgba(120,120,120,' });
}
function moveRobots(dt) {
  const rs = G.robots;
  for (const r of rs) {
    if (r.dead) continue;
    if ((r.kind === 'player' && G.inCar) || r.riding) continue;
    r.x += r.vx * dt; r.y += r.vy * dt; collideWorld(r, r.rad);
    const sp = Math.hypot(r.vx, r.vy); const pw = r.walk; r.walk += sp * dt * 0.085; r.moving = sp > 18;
    if (R3 && sp > 120 && Math.floor(pw / Math.PI) !== Math.floor(r.walk / Math.PI) && !offscreen(r.x, r.y)) addP({ t: 'smoke', x: r.x - Math.cos(r.angle) * 6, y: r.y - Math.sin(r.angle) * 6, h: 3, vx: -Math.cos(r.angle) * 25 + rand(-10, 10), vy: -Math.sin(r.angle) * 25 + rand(-10, 10), life: 0.45, max: 0.45, size: G.zone.theme.snow ? 6 : 4, color: G.zone.theme.snow ? 'rgba(240,245,250,' : 'rgba(150,140,120,' });
    if (r.kind !== 'player') { r.cool -= dt; r.flash -= dt; r.punch -= dt; r.sayT -= dt; r.alert -= dt; if (r.dmgAcc && G.time - (r.dmgEmit || 0) > 0.12) dmgNum(r); }
  }
  for (let i = 0; i < rs.length; i++) {
    const a = rs[i]; if (a.dead || (a.kind === 'player' && G.inCar) || a.riding) continue;
    for (let j = i + 1; j < rs.length; j++) {
      const b = rs[j]; if (b.dead || (b.kind === 'player' && G.inCar) || b.riding) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.rad + b.rad;
      if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
      const d = Math.hypot(dx, dy) || 0.01; if (d >= rr) continue;
      const p = (rr - d) / 2, nx = dx / d, ny = dy / d;
      const wa = a.kind === 'boss' ? 0.3 : 1, wb = b.kind === 'boss' ? 0.3 : 1;
      a.x -= nx * p * wa; a.y -= ny * p * wa; b.x += nx * p * wb; b.y += ny * p * wb;
    }
  }
}

// ---------------------------------------------------------------- AI
function aiGang(r, dt) {
  const wp = WEAP[r.weapon], P = G.player;
  r.thinkT -= dt;
  if (r.thinkT <= 0) {
    r.thinkT = 0.25 + Math.random() * 0.15;
    let best = null, bd = Infinity;
    if (r.team === 'police') r.alert = heatStars() ? 5 : 0;
    const aggro = r.team === 'police' ? (heatStars() ? 1400 : 0) : r.alert > 0 ? 950 : r.kind === 'boss' ? 520 : 340;
    if (P && !P.dead && !G.attract && !isCD(r)) {
      const d = dist(r.x, r.y, P.x, P.y);
      if (d < aggro && (r.alert > 0 || los(r.x, r.y, P.x, P.y))) { best = P; bd = d * 0.9; }
    }
    const rr = r.follow ? 520 : r.cd ? 450 : 400;
    for (const o of G.robots) {
      if (o === r || o.dead || o.kind === 'civ' || o.kind === 'player' || o.gf || allied(r, o) || o.riding) continue;
      if (r.team === 'police' || o.team === 'police') continue;
      const d = dist(r.x, r.y, o.x, o.y), dp = r.follow && P ? dist(P.x, P.y, o.x, o.y) : 1e9;
      if ((d < rr || dp < 420) && d < bd && los(r.x, r.y, o.x, o.y)) { best = o; bd = d; }
    }
    if (r.hurtBy && !r.hurtBy.dead && r.hurtBy.kind !== 'civ' && !allied(r, r.hurtBy) && dist(r.x, r.y, r.hurtBy.x, r.hurtBy.y) < 950) best = r.hurtBy;
    if (r.target && r.target.dead) r.target = null;
    if (r.target && allied(r, r.target)) r.target = null;
    if (!best && r.target && r.alert > 0 && !r.target.dead) best = r.target;
    if (best && best !== r.target) { if (!r.target && Math.random() < 0.45 && r.lines) say(r, pick(r.lines)); r.react = rand(0.25, 0.6); }
    r.target = best;
    r.canSee = best ? los(r.x, r.y, best.x, best.y) : false;
  }
  let dvx = 0, dvy = 0; const sp = r.speed; const t = r.target;
  if (t && !t.dead) {
    const dx = t.x - r.x, dy = t.y - r.y, d = Math.hypot(dx, dy) || 1, want = Math.atan2(dy, dx);
    if (r.canSee) {
      r.lastX = t.x; r.lastY = t.y;
      r.angle += clamp(angDiff(r.angle, want), -7 * dt, 7 * dt);
      const desired = wp.melee ? 0 : wp.range * 0.5;
      if (wp.melee) { if (d > r.rad + 16 + 8) { dvx = (dx / d) * sp * 1.15; dvy = (dy / d) * sp * 1.15; } }
      else if (d > desired + 50) { dvx = (dx / d) * sp; dvy = (dy / d) * sp; }
      else if (d < desired - 90) { dvx = (-dx / d) * sp * 0.7; dvy = (-dy / d) * sp * 0.7; }
      else {
        r.strafeT -= dt; if (r.strafeT <= 0) { r.strafeDir = Math.random() < 0.5 ? -1 : 1; r.strafeT = rand(0.7, 1.8); }
        dvx = (-dy / d) * sp * 0.55 * r.strafeDir; dvy = (dx / d) * sp * 0.55 * r.strafeDir;
      }
      r.react -= dt;
      const tr = t.kind === 'player' && G.inCar ? 24 : t.rad;
      const inRange = wp.melee ? d < r.rad + tr + wp.range : d < wp.range * 0.92;
      if (inRange && r.react <= 0 && Math.abs(angDiff(r.angle, want)) < 0.3) fire(r, false);
    } else if (r.lastX !== null) {
      const lx = r.lastX - r.x, ly = r.lastY - r.y, ld = Math.hypot(lx, ly);
      if (ld > 24) { dvx = (lx / ld) * sp; dvy = (ly / ld) * sp; r.angle += clamp(angDiff(r.angle, Math.atan2(ly, lx)), -6 * dt, 6 * dt); }
      else r.lastX = null;
      r.react = Math.max(r.react, 0.3);
    } else if (r.alert > 0) { dvx = (dx / d) * sp * 0.8; dvy = (dy / d) * sp * 0.8; r.angle += clamp(angDiff(r.angle, want), -5 * dt, 5 * dt); }
  } else if (r.follow) {
    [dvx, dvy] = followLogic(r, dt, sp);
  } else {
    r.wanderT -= dt;
    if (r.wanderT <= 0) { r.wanderT = rand(1.5, 4); r.wanderA = Math.random() < 0.4 ? null : rand(0, TAU); }
    if (dist(r.x, r.y, r.homeX, r.homeY) > (r.hqGuard ? 45 : 260)) r.wanderA = Math.atan2(r.homeY - r.y, r.homeX - r.x);   // HQ guards hold their post
    if (r.wanderA !== null) { dvx = Math.cos(r.wanderA) * sp * 0.32; dvy = Math.sin(r.wanderA) * sp * 0.32; r.angle += clamp(angDiff(r.angle, r.wanderA), -3 * dt, 3 * dt); }
  }
  steerAround(r, dt, dvx, dvy, sp);
}
function steerAround(r, dt, dvx, dvy, sp) {
  if (dvx || dvy) {
    const moved = dist(r.x, r.y, r.px, r.py), expect = Math.hypot(dvx, dvy) * dt;
    if (moved < expect * 0.3) r.stuck += dt; else r.stuck = Math.max(0, r.stuck - dt);
    if (r.stuck > 0.45) { r.detourT = rand(0.5, 0.9); r.detourA = Math.atan2(dvy, dvx) + (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 1.9); r.stuck = 0; }
  }
  r.px = r.x; r.py = r.y;
  if (r.detourT > 0) { r.detourT -= dt; dvx = Math.cos(r.detourA) * sp; dvy = Math.sin(r.detourA) * sp; }
  const k = 1 - Math.exp(-9 * dt); r.vx += (dvx - r.vx) * k; r.vy += (dvy - r.vy) * k;
}
function aiCiv(r, dt) {
  let dvx = 0, dvy = 0, sp = r.speed;
  if (r.state === 'flee') {
    r.fleeT -= dt; sp = 175;
    const dx = r.x - r.fx, dy = r.y - r.fy, d = Math.hypot(dx, dy) || 1;
    dvx = (dx / d) * sp; dvy = (dy / d) * sp; r.angle += clamp(angDiff(r.angle, Math.atan2(dy, dx)), -8 * dt, 8 * dt);
    if (r.fleeT <= 0) r.state = 'walk';
  } else {
    r.wanderT -= dt;
    if (r.wanderT <= 0) { r.wanderT = rand(2, 6); r.wanderA = Math.random() < 0.25 ? null : (Math.random() < 0.7 ? Math.round(rand(0, 4)) * (Math.PI / 2) : rand(0, TAU)); }
    if (r.wanderA !== null) { dvx = Math.cos(r.wanderA) * sp; dvy = Math.sin(r.wanderA) * sp; r.angle += clamp(angDiff(r.angle, r.wanderA), -4 * dt, 4 * dt); }
    if (Math.random() < dt * 0.01 && !offscreen(r.x, r.y)) say(r, pick(window.CIV_CHATTER || ['Nice day for it']), 2);
  }
  steerAround(r, dt, dvx, dvy, sp);
}

// ---------------------------------------------------------------- cars
function updateCars(dt) {
  const w = G.world;
  for (const c of G.cars) {
    if (c.hop || c.hopV) { c.hopV -= 950 * dt; c.hop = (c.hop || 0) + c.hopV * dt; if (c.hop <= 0) { c.hop = 0; c.hopV = c.hopV < -160 ? -c.hopV * 0.35 : 0; } }
    else if (!c.dead && c.driver === 'npc' && Math.abs(c.speed) < 5 && Math.random() < dt * 0.25) c.hopV = 240;
    if (c.dead) {
      c.speed *= Math.exp(-3 * dt); c.wreckT -= dt;
      if (Math.random() < dt * 6) smoke(c.x, c.y, 1, 'rgba(30,30,30,', 14);
      if (c.wreckT > 35 && Math.random() < dt * 10) addP({ t: 'fire', x: c.x + rand(-14, 14), y: c.y + rand(-8, 8), vx: rand(-10, 10), vy: rand(-40, -10), life: 0.5, max: 0.6, size: rand(6, 12) });
    } else if (c.driver === 'npc') aiCar(c, dt, w);
    else if (c.driver === 'cop') aiCop(c, dt);
    else if (c.driver === 'gang') aiGangCar(c, dt, w);
    else if (c.driver !== 'player') { c.speed *= Math.exp(-3 * dt); c.brake = false; }
    if (c.driver !== 'player') c.lean = (c.lean || 0) * Math.exp(-6 * dt);
    if (!c.dead) {
      if (c.hp < c.maxHp * 0.35 && Math.random() < dt * 8) smoke(c.x + Math.cos(c.angle) * c.w * 0.35, c.y + Math.sin(c.angle) * c.w * 0.35, 1, 'rgba(70,70,70,', 9);
      if (c.hp < c.maxHp * 0.15) { c.hp -= 6 * dt; if (Math.random() < dt * 12) addP({ t: 'fire', x: c.x + Math.cos(c.angle) * c.w * 0.35, y: c.y + Math.sin(c.angle) * c.w * 0.35, vx: rand(-10, 10), vy: rand(-30, -10), life: 0.4, max: 0.5, size: rand(5, 10) }); if (c.hp <= 0) damageCar(c, 1, c.lastHitBy); }
    }
    const ox = c.x, oy = c.y;
    c.x += Math.cos(c.angle) * c.speed * dt; c.y += Math.sin(c.angle) * c.speed * dt;
    // world collision using two circles
    let hit = false;
    const cs = Math.cos(c.angle), sn = Math.sin(c.angle), off = c.w * 0.28, cr = c.h * 0.55;
    for (const sgn of [1, -1]) {
      const e = { x: c.x + cs * off * sgn, y: c.y + sn * off * sgn };
      const bx = e.x, by = e.y;
      if (collideWorld(e, cr)) { c.x += e.x - bx; c.y += e.y - by; hit = true; }
    }
    if (hit) {
      const impact = Math.abs(c.speed);
      if (impact > 160) { sparks(c.x + cs * c.w * 0.5 * Math.sign(c.speed), c.y + sn * c.w * 0.5 * Math.sign(c.speed), 8); damageCar(c, impact * 0.05, c.driver === 'player' ? G.player : null); SFX.punch(svol(c.x, c.y) * 0.6); if (c === G.inCar) { shake(impact / 60); if (c.type === 'bike' && impact > 220) { damageRobot(G.player, impact * 0.06, null); say(G.player, pick(['Ow. My chassis.', '*clang*', 'Wicked bad landing']), 1.5); } } }
      c.speed *= -0.25;
    }
    if (Math.abs(c.speed) > 120 && w.props) for (const pr of w.props) {
      if (pr.type !== 'hydrant' || pr.knocked || Math.abs(pr.x - c.x) > 60 || Math.abs(pr.y - c.y) > 60) continue;
      for (const [px, py] of c.circles()) if (dist(px, py, pr.x, pr.y) < cr + 6) { pr.knocked = true; pr.sprayT = 25; pr.dir = c.angle; c.speed *= 0.85; damageCar(c, 6, c.driver === 'player' ? G.player : null); sparks(pr.x, pr.y, 10, '#9fd3ff', 200); SFX.hydraulic(); if (c === G.inCar) { shake(4); addHeat(0.1); } break; }
    }
  }
  if (w.props) for (const pr of w.props) if (pr.type === 'hydrant' && pr.sprayT > 0) {
    pr.sprayT -= dt;
    if (offscreen(pr.x, pr.y, 80) || G.particles.length > 450) continue;
    const want = dt * 90, n = Math.floor(want) + (Math.random() < want - Math.floor(want) ? 1 : 0);
    for (let i = 0; i < n; i++) addP({ t: 'water', x: pr.x + rand(-3, 3), y: pr.y + rand(-3, 3), vx: rand(-25, 25), vy: rand(-25, 25), vh: rand(190, 280), life: 1.4, max: 1.4 });
    if (Math.random() < dt * 0.5) addDecal({ x: pr.x + rand(-20, 20), y: pr.y + rand(-20, 20), r: rand(8, 16), type: 'wet', rot: 0 });
  }
  // car vs robots and car vs car
  for (const c of G.cars) {
    const circ = c.circles(), cr = c.h * 0.55;
    for (const r of G.robots) {
      if (r.dead || (r.kind === 'player' && G.inCar) || r.riding) continue;
      for (const [cx, cy] of circ) {
        const dx = r.x - cx, dy = r.y - cy, rr = r.rad + cr, d = Math.hypot(dx, dy);
        if (d >= rr || d === 0) continue;
        const nx = dx / d, ny = dy / d; r.x += nx * (rr - d); r.y += ny * (rr - d);
        const sp = Math.abs(c.speed);
        if (sp > 110 && !c.dead) {
          const drv = c.driver === 'player' ? G.player : null;
          damageRobot(r, sp * 0.13 * (r.kind === 'boss' ? 0.5 : 1), drv, Math.cos(c.angle) * sp * 0.9 + nx * 200, Math.sin(c.angle) * sp * 0.9 + ny * 200);
          c.speed *= r.kind === 'boss' ? 0.5 : 0.85;
          if (drv && r.kind === 'civ') addHeat(0.15);
        }
        break;
      }
    }
  }
  const cars = G.cars;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    if (Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90) continue;
    const ca = a.circles(), cb = b.circles(), rr = a.h * 0.55 + b.h * 0.55;
    let done = false;
    for (const [ax, ay] of ca) { for (const [bx, by] of cb) {
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy); if (d >= rr || d === 0) continue;
      const p = (rr - d) / 2, nx = dx / d, ny = dy / d; a.x -= nx * p; a.y -= ny * p; b.x += nx * p; b.y += ny * p;
      const rel = Math.abs(a.speed - b.speed * Math.cos(angDiff(a.angle, b.angle)));
      if (rel > 140) { const src = a.driver === 'player' || b.driver === 'player' ? G.player : null; damageCar(a, rel * 0.04, src); damageCar(b, rel * 0.04, src); sparks((ax + bx) / 2, (ay + by) / 2, 10); SFX.punch(svol(ax, ay) * 0.7); if (a === G.inCar || b === G.inCar) shake(rel / 50); }
      const avg = (a.speed + b.speed) / 2; a.speed = lerp(a.speed, avg * 0.5, 0.6); b.speed = lerp(b.speed, avg * 0.5, 0.6);
      done = true; break;
    } if (done) break; }
  }
  G.cars = G.cars.filter((c) => !(c.dead && c.wreckT < 0 && offscreen(c.x, c.y)));
}
function aiCar(c, dt, w) {
  if (c.next < 0) {
    let bi = 0, bd = Infinity; w.nodes.forEach((n, i) => { if (!n.links.length) return; const d = dist(c.x, c.y, n.x, n.y); if (d < bd) { bd = d; bi = i; } });
    c.next = bi; c.prev = -1;
  }
  const nx = w.nodes[c.next], pv = c.prev >= 0 ? w.nodes[c.prev] : { x: c.x, y: c.y };
  const dirA = Math.atan2(nx.y - pv.y, nx.x - pv.x);
  const tx = nx.x - Math.sin(dirA) * 22, ty = nx.y + Math.cos(dirA) * 22;
  const desired = Math.atan2(ty - c.y, tx - c.x), diff = angDiff(c.angle, desired);
  c.angle += clamp(diff, -2.6 * dt, 2.6 * dt);
  let target = w.city ? 165 : 130; if (Math.abs(diff) > 0.45) target = 70;
  // obstacle ahead
  const fx = c.x + Math.cos(c.angle) * 55, fy = c.y + Math.sin(c.angle) * 55;
  let blocked = false, byPlayer = false;
  for (const r of G.robots) { if (!r.dead && !(r.kind === 'player' && G.inCar) && dist(fx, fy, r.x, r.y) < 34) { blocked = true; if (r.kind === 'player') byPlayer = true; break; } }
  if (!blocked) for (const o of G.cars) { if (o !== c && dist(fx, fy, o.x, o.y) < 40) { blocked = true; if (o.driver === 'player') byPlayer = true; break; } }
  if (blocked) { target = 0; c.blockT += dt; if (c.blockT > 1.6 && G.time - c.honkT > 2.5 && !offscreen(c.x, c.y)) { c.honkT = G.time; SFX.horn(svol(c.x, c.y)); if (byPlayer && Math.random() < 0.5) floatText(c.x, c.y - 24, pick(['HONK!', 'MOVE IT!', 'C\'MON GUY!']), '#fff'); } if (c.blockT > 6) { c.angle += 1.2 * dt; target = 60; } }
  else c.blockT = 0;
  c.brake = c.speed > target + 10;
  c.speed += clamp(target - c.speed, -320 * dt, 160 * dt);
  if (dist(c.x, c.y, tx, ty) < 36) {
    const opts = nx.links.filter((l) => l !== c.prev);
    const nn = opts.length ? pick(opts) : c.prev >= 0 ? c.prev : nx.links[0];
    c.prev = c.next; c.next = nn;
  }
}

// ---------------------------------------------------------------- police drones
function updateDrones(dt) {
  const P = G.player, stars = heatStars();
  const want = G.attract || !P || P.dead ? 0 : stars === 0 ? 0 : Math.min(8, stars + Math.max(0, stars - 2));
  const active = G.drones.filter((d) => !d.leave);
  if (active.length < want && Math.random() < dt * 1.5) {
    const a = rand(0, TAU); G.drones.push({ x: P.x + Math.cos(a) * 900, y: P.y + Math.sin(a) * 900, vx: 0, vy: 0, hp: 40 + G.zone.difficulty * 4, cool: rand(1, 2), orbit: rand(0, TAU), dir: Math.random() < 0.5 ? -1 : 1, flash: 0, leave: false, dead: false, spin: 0 });
    if (G.time - G.sirenT > 4) { G.sirenT = G.time; SFX.siren(0.7); }
  } else if (active.length > want) active[active.length - 1].leave = true;
  for (const d of G.drones) {
    d.spin += dt * 40; d.flash -= dt;
    let tx, ty;
    if (d.leave || !P || P.dead) { const a = Math.atan2(d.y - G.cam.y, d.x - G.cam.x); tx = d.x + Math.cos(a) * 400; ty = d.y + Math.sin(a) * 400; if (dist(d.x, d.y, G.cam.x, G.cam.y) > 1300) d.gone = true; }
    else { d.orbit += dt * 0.6 * d.dir; tx = P.x + Math.cos(d.orbit) * 210; ty = P.y + Math.sin(d.orbit) * 210; }
    const dx = tx - d.x, dy = ty - d.y, dd = Math.hypot(dx, dy) || 1, sp = Math.min(260, dd * 2.5);
    d.vx += ((dx / dd) * sp - d.vx) * Math.min(1, dt * 3); d.vy += ((dy / dd) * sp - d.vy) * Math.min(1, dt * 3);
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (!d.leave && P && !P.dead) {
      d.cool -= dt;
      const pd = dist(d.x, d.y, P.x, P.y);
      if (d.cool <= 0 && pd < 520) {
        d.cool = rand(1.3, 2.0) - G.zone.difficulty * 0.05;
        const a = Math.atan2(P.y - d.y, P.x - d.x) + rand(-0.12, 0.12);
        G.bullets.push({ x: d.x, y: d.y, vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, dmg: 3 + stars * 0.8, team: 'police', owner: null, life: 0.9, drone: true, air: true });
        SFX.shot('drone', svol(d.x, d.y));
      }
    }
  }
}

// ---------------------------------------------------------------- bullets & pickups & particles
function updateBullets(dt) {
  for (const b of G.bullets) {
    if (b.life <= 0) continue;
    if (b.rocket && Math.random() < 0.8) addP({ t: 'smoke', x: b.x, y: b.y, vx: rand(-12, 12), vy: rand(-12, 12), life: 0.6, max: 0.6, size: 6, color: 'rgba(200,200,200,' });
    const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
    let bestT = b.air ? 2 : rayWalls(b.x, b.y, nx, ny), hit = null, hitType = null;
    const hb = b.vh !== undefined, nh = hb ? b.h + b.vh * dt : 0, hAt = (t) => b.h + (nh - b.h) * t;
    if (hb && nh < 0 && b.h >= 0) { const tg = b.h / (b.h - nh); if (tg < bestT) { bestT = tg; hitType = 'g'; } }
    if (b.air && b.life < 0.75) { const wt = rayWalls(b.x, b.y, nx, ny); if (wt < bestT) bestT = wt; }
    for (const r of G.robots) {
      if (r.dead || r === b.owner || r.team === b.team || r.riding || (b.hits && b.hits.includes(r))) continue;
      if (isCDTeam(b.team) && isCD(r)) continue;
      if (r.kind === 'player' && G.inCar) continue;
      if (b.team === 'police' && r.kind !== 'player') continue;
      if (Math.abs(r.x - b.x) > 140 && Math.abs(r.x - nx) > 140) continue;
      const t = segCircle(b.x, b.y, nx, ny, r.x, r.y, r.rad + 2); if (t >= 0 && t < bestT && (!hb || (hAt(t) >= -2 && hAt(t) <= BOT_H * r.scale + 4))) { bestT = t; hit = r; hitType = 'r'; }
    }
    for (const c of G.cars) {
      if (b.owner && G.inCar === c && (b.owner.kind === 'player' || b.owner.riding || isCD(b.owner))) continue;
      if (Math.abs(c.x - b.x) > 160) continue;
      for (const [cx, cy] of c.circles()) { const t = segCircle(b.x, b.y, nx, ny, cx, cy, c.h * 0.55); if (t >= 0 && t < bestT && (!hb || hAt(t) <= CAR_H)) { bestT = t; hit = c; hitType = 'c'; } }
    }
    if (b.team !== 'police') for (const d of G.drones) { const t = segCircle(b.x, b.y, nx, ny, d.x, d.y, 18); if (t >= 0 && t < bestT && (!hb || Math.abs(hAt(t) - DRONE_H) < 26)) { bestT = t; hit = d; hitType = 'd'; } }
    const hx = lerp(b.x, nx, Math.min(bestT, 1)), hy = lerp(b.y, ny, Math.min(bestT, 1));
    if (b.rail) addP({ t: 'tracer', x: b.x, y: b.y, x2: hx, y2: hy, vx: 0, vy: 0, life: 0.35, max: 0.35 });
    if (bestT <= 1) {
      if (b.rocket) { explode(hx, hy, 110, b.dmg, b.owner); b.life = 0; continue; }
      if (hitType === 'r') { damageRobot(hit, b.dmg, b.owner, b.vx * 0.06, b.vy * 0.06); if (b.rail) { (b.hits = b.hits || []).push(hit); b.x = hx; b.y = hy; continue; } }
      else if (hitType === 'c') { damageCar(hit, b.dmg * 0.7, b.owner); sparks(hx, hy, 4, '#fff'); SFX.hit(svol(hx, hy) * 0.5); if (b.team === 'police' && hit === G.inCar) {} }
      else if (hitType === 'd') { damageDrone(hit, b.dmg, b.owner); }
      else { sparks(hx, hy, 3, '#ddd', 140); addP({ t: 'smoke', x: hx, y: hy, vx: 0, vy: -10, life: 0.4, max: 0.4, size: 5, color: 'rgba(180,180,180,' }); if (hitType === 'g') addDecal({ x: hx, y: hy, r: 2.5, type: 'scorch', rot: 0 }); }
      b.life = 0; b.hx = hx; b.hy = hy; if (hb) b.h = hAt(Math.min(bestT, 1)); continue;
    }
    b.x = nx; b.y = ny; b.life -= dt; if (hb) b.h = nh;
    if (b.rocket && b.life <= 0) explode(b.x, b.y, 110, b.dmg, b.owner);
  }
}
function updatePickups(dt) {
  const P = G.player;
  for (const p of G.pickups) {
    p.life -= dt; p.bob += dt * 4;
    if (!P || P.dead || G.attract) continue;
    const d = dist(P.x, P.y, p.x, p.y), reach = G.inCar ? 46 : 30;
    if (d < 110 && d > 2 && p.type === 'cash') { p.x += ((P.x - p.x) / d) * 260 * dt; p.y += ((P.y - p.y) / d) * 260 * dt; }
    if (d > reach) continue;
    if (p.type === 'cash') { G.cash += p.amount; floatText(p.x, p.y - 10, '+$' + p.amount); SFX.cash(); p.life = 0; }
    else if (p.type === 'battery') { if (P.hp < P.maxHp) { P.hp = Math.min(P.maxHp, P.hp + 35); floatText(p.x, p.y - 10, '+35 BATTERY', '#7CFC8A'); SFX.pickup(); p.life = 0; } }
    else if (p.type === 'armor') { if (G.armor < 100) { G.armor = Math.min(100, G.armor + 50); floatText(p.x, p.y - 10, '+ARMOR', '#7ab8ff'); SFX.pickup(); p.life = 0; } }
    else if (p.type === 'weapon') {
      const k = p.weapon, wp = WEAP[k], had = G.owned[k];
      G.owned[k] = true; G.ammo[k] = (G.ammo[k] || 0) + wp.pick;
      floatText(p.x, p.y - 10, had ? '+' + wp.pick + ' ' + wp.name.toUpperCase() + ' AMMO' : wp.name.toUpperCase() + '!', '#ffd25a');
      if (!had || G.weapon === 'fists') { G.weapon = k; P.weapon = k; }
      SFX.pickup(); p.life = 0;
    }
  }
  G.pickups = G.pickups.filter((p) => p.life > 0);
}
function updateParticles(dt) {
  for (const p of G.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.t === 'spark' || p.t === 'debris' || p.t === 'shell') { p.vx *= Math.exp(-5 * dt); p.vy *= Math.exp(-5 * dt); }
    if (p.t === 'fire') { p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); }
    if (p.rot !== undefined) p.rot += (p.vr || 0) * dt * (p.life / p.max);
  }
  G.particles = G.particles.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------- spawner
function spawner(dt) {
  G.spawnT -= dt; G.rivalT -= dt;
  if (G.spawnT > 0) return;
  G.spawnT = 0.8;
  const z = G.zone, c = center(), w = G.world;
  let home = 0, rivals = 0, civs = 0, traffic = 0, cdN = 0;
  for (const r of G.robots) {
    if (r.dead || r.kind === 'player' || r.tyler) continue;
    const d = dist(r.x, r.y, c.x, c.y);
    if (r.team === 'police') { if (!heatStars() && d > 700 && offscreen(r.x, r.y)) r.dead = true; continue; }
    if (r.bounty) continue;
    if (r.kind === 'civ') { if (!r.derek && !r.statik && d > 1500 && offscreen(r.x, r.y)) { r.dead = true; continue; } if (!r.derek && !r.statik) civs++; }
    else if (r.cd) { if (!r.follow && !r.riding && !r.rentCrew && d > 1800 && offscreen(r.x, r.y)) { r.dead = true; continue; } cdN++; }
    else if (r.kind === 'gang') {
      if (r.war || r.attack !== undefined || r.hit || r.hqGuard) continue;
      if (d > 1800 && r.alert <= 0 && offscreen(r.x, r.y)) { r.dead = true; continue; }
      if (r.team === z.id) home++; else rivals++;
    }
  }
  for (const car of G.cars) {
    if (car.driver === 'npc') { if (!car.repo && dist(car.x, car.y, c.x, c.y) > 1900 && offscreen(car.x, car.y, 200)) { car.dead = true; car.wreckT = -1; car.driver = null; } else traffic++; }
    else if ((car.driver === 'cop' || car.driver === 'gang') && dist(car.x, car.y, c.x, c.y) > 2300 && offscreen(car.x, car.y, 200)) { car.dead = true; car.wreckT = -1; car.driver = null; }
  }
  const homeWant = G.attract ? 6 : G.liberated ? 0 : G.bossSpawned ? 4 : 7 + Math.min(4, z.difficulty);
  if (home < homeWant) { const p = findSpawn(650, 1150, false); if (p) spawnGangGroup(z.id, p, randi(2, 3)); }
  const civWant = z.gen === 'mountain' ? 6 : 14;
  if (civs < civWant) { const p = findSpawn(450, 1100, w.city || !!w.real, 14); if (p) spawnCiv(p.x, p.y); }
  const trafficWant = z.gen === 'mountain' ? 5 : 10;
  if (traffic < trafficWant) spawnTraffic(false);
  if (!G.attract && turfOn()) {
    const tc = turfCounts(), cdWant = tc.owned ? Math.min(6, 2 + Math.floor(tc.owned / 3)) : 0;
    if (cdN < cdWant) {
      const dep = blockAt(w.depot.x, w.depot.y), owned = []; G.turf.forEach((t, b) => { if (t === 'cd') { const bc = blockCenter(b); const d = dist(bc.x, bc.y, c.x, c.y); if (d > 350 && d < 1300) owned.push(b); } });
      if (!owned.length && G.turf[dep] === 'cd' && dist(w.depot.x, w.depot.y, c.x, c.y) < 1300) owned.push(dep);
      for (let k = 0; k < 4 && owned.length; k++) { const p = freePointInBlock(pick(owned)); if (p && offscreen(p.x, p.y) && dist(p.x, p.y, c.x, c.y) > 300) { spawnCD(p.x, p.y); const q = freePointInBlock(blockAt(p.x, p.y)); if (q) spawnCD(q.x, q.y); break; } }
    }
  }
  if (G.rivalT <= 0) {
    G.rivalT = G.attract ? 8 : rand(22, 40);
    if (G.attract && rivals < 6) {
      const others = ZONES.filter((o) => o.id !== z.id);
      const p = findSpawn(600, 1000, false);
      if (p) { const grp = spawnGangGroup(pick(others).id, p, randi(3, 4)); for (const g of grp) { g.alert = 4; g.homeX = c.x; g.homeY = c.y; } }
    }
  }
  if (!G.attract) {
    G.gangCarT -= 0.8;
    if (G.gangCarT <= 0) {
      G.gangCarT = rand(28, 50);
      const team = !G.liberated ? z.id : pick(ZONES.filter((o) => o.id !== z.id)).id;
      if (G.cars.filter((cc) => cc.driver === 'gang').length < 2) spawnGangCar(team);
    }
  }
}

// ---------------------------------------------------------------- camera
function computeZoom() {
  const base = Math.max(SW, SH) / (input.touchMode || matchMedia('(pointer:coarse)').matches ? 1000 : 1200);
  return clamp(base, 0.45, 1.5) * (G.debugZoom || 1);
}
function updateCamera(dt) {
  const cam = G.cam;
  if (R3) {
    if (G.attract || !G.player) { cam.x = 1600 + Math.sin(G.time * 0.045) * 1000; cam.y = 1600 + Math.cos(G.time * 0.033) * 1000; }
    else {
      const P = G.player; cam.x = P.x; cam.y = P.y;
      if (!mouseLocked() && !input.touchMode && !PAD.on && input.mouse.inside !== false) {
        const ox = (input.mouse.x - SW / 2) / (SW / 2), oy = (input.mouse.y - SH / 2) / (SH / 2), dz = 0.55;
        if (Math.abs(ox) > dz) { cam.yaw += Math.sign(ox) * ((Math.abs(ox) - dz) / (1 - dz)) * 2.6 * dt; cam.lookT = G.time; }
        if (Math.abs(oy) > 0.7) cam.pitch = clamp(cam.pitch + Math.sign(oy) * ((Math.abs(oy) - 0.7) / 0.3) * 1.2 * dt, PITCH_MIN, PITCH_MAX);
      }
      const c = G.inCar;
      if (c && c.speed > 60 && G.time - cam.lookT > 1.2) { cam.yaw += angDiff(cam.yaw, c.angle) * (1 - Math.exp(-2.5 * dt)); cam.pitch += (0.2 - cam.pitch) * (1 - Math.exp(-1.5 * dt)); }
      G.throwDist = clamp(400 - (cam.pitch + 0.1) * 420, 90, 380);
    }
    cam.shake = Math.max(0, cam.shake - dt * 30); return;
  }
  let tx, ty, tz = computeZoom();
  if (G.attract) { tx = 1600 + Math.sin(G.time * 0.045) * 1000; ty = 1600 + Math.cos(G.time * 0.033) * 1000; }
  else {
    const P = G.player;
    tx = P.x; ty = P.y;
    if (G.inCar) { tx += Math.cos(G.inCar.angle) * G.inCar.speed * 0.45; ty += Math.sin(G.inCar.angle) * G.inCar.speed * 0.45; tz *= lerp(0.92, 0.72, clamp(Math.abs(G.inCar.speed) / 560, 0, 1)); }
    else if (!input.touchMode) { const m = screenToWorld(input.mouse.x, input.mouse.y); tx += clamp(m.x - P.x, -400, 400) * 0.18; ty += clamp(m.y - P.y, -400, 400) * 0.18; }
    else { tx += Math.cos(P.angle) * 40; ty += Math.sin(P.angle) * 40; }
  }
  const k = 1 - Math.exp(-(G.attract ? 1 : 6) * dt);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.zoom += (tz - cam.zoom) * (1 - Math.exp(-3 * dt));
  cam.shake = Math.max(0, cam.shake - dt * 30);
}
function screenToWorld(sx, sy) { return { x: G.cam.x + (sx - SW / 2) / G.cam.zoom, y: G.cam.y + (sy - SH / 2) / G.cam.zoom }; }
function worldToScreen(x, y, h = 0) { if (R3) return R3.project(x, y, h); return { x: (x - G.cam.x) * G.cam.zoom + SW / 2, y: (y - G.cam.y) * G.cam.zoom + SH / 2, vis: true }; }

// ---------------------------------------------------------------- render
function render() {
  if (R3) { R3.render(G.rdt || 0.016); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, SW, SH); drawWeather(); drawOverlay(); return; }
  const cam = G.cam, z = G.zone, th = z.theme, w = G.world;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = w.city && z.water && z.water.side ? th.water : th.ground; ctx.fillRect(0, 0, SW, SH);
  const sx = cam.shake ? rand(-cam.shake, cam.shake) : 0, sy = cam.shake ? rand(-cam.shake, cam.shake) : 0;
  ctx.save();
  ctx.translate(SW / 2 + sx, SH / 2 + sy);
  const drunk = Math.min(1, (G.buffs.drunk || 0) / 35); if (drunk > 0) { ctx.rotate(Math.sin(G.time * 0.9) * 0.05 * drunk); ctx.scale(1 + Math.sin(G.time * 1.3) * 0.03 * drunk, 1 + Math.cos(G.time * 1.1) * 0.03 * drunk); }
  ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  const { hw, hh } = viewHalf();
  const V = { x0: cam.x - hw - 60, y0: cam.y - hh - 60, x1: cam.x + hw + 60, y1: cam.y + hh + 60 };
  const vis = (x, y, r = 0) => x + r > V.x0 && x - r < V.x1 && y + r > V.y0 && y - r < V.y1;
  const visR = (o) => o.x + o.w > V.x0 && o.x < V.x1 && o.y + o.h > V.y0 && o.y < V.y1;
  drawGround(V, vis, visR);
  // decals
  for (const d of G.decals) {
    if (!vis(d.x, d.y, d.r * 2)) continue;
    if (d.type === 'wet') { ctx.fillStyle = 'rgba(120,170,220,.25)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 0.8, 0, 0, TAU); ctx.fill(); }
    else if (d.type === 'oil') { ctx.fillStyle = 'rgba(10,10,14,.55)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 0.75, d.rot, 0, TAU); ctx.fill(); }
    else if (d.type === 'scorch') { const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r); g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill(); }
    else if (d.type === 'skid') { ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-12, -12, 6, 3); ctx.fillRect(-12, 9, 6, 3); ctx.restore(); }
    else if (d.type === 'wreck') { ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.fillStyle = '#3a3d42'; ctx.fillRect(-d.r, -d.r * 0.5, d.r * 1.4, d.r); ctx.fillStyle = d.color; ctx.fillRect(-d.r * 0.4, -d.r * 0.9, d.r * 0.7, d.r * 0.5); ctx.fillStyle = '#d9dde2'; ctx.beginPath(); ctx.arc(d.r * 0.7, d.r * 0.3, d.r * 0.45, 0, TAU); ctx.fill(); ctx.restore(); }
  }
  // pickups
  for (const p of G.pickups) if (vis(p.x, p.y, 20)) drawPickup(p);
  for (const b of G.bolts) if (!b.got && vis(b.x, b.y, 30)) drawBolt(b);
  drawDancers(vis);
  // cars (ground level)
  for (const c of G.cars) if (vis(c.x, c.y, 50)) drawCar(c);
  // robots
  for (const m of G.markers) if (vis(m.x, m.y, m.r + 10)) { const pulse = 0.6 + Math.sin(G.time * 5) * 0.4; ctx.strokeStyle = m.color; ctx.globalAlpha = 0.55 + pulse * 0.35; ctx.lineWidth = m.big ? 6 : 4; if (m.big) ctx.setLineDash([24, 16]); ctx.beginPath(); ctx.arc(m.x, m.y, m.r * (m.big ? 1 : 0.8 + pulse * 0.2), 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; if (m.label) { ctx.font = '600 13px Rubik, sans-serif'; ctx.fillStyle = m.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.label, m.x, m.y - m.r - 10); } }
  for (const r of G.robots) if (!r.dead && !r.riding && vis(r.x, r.y, 40) && !(r.kind === 'player' && (G.inCar || G.attract))) drawRobot(r);
  for (const n of G.nades) drawNade(n);
  // bullets
  ctx.lineCap = 'round';
  for (const b of G.bullets) {
    if (b.rail || !vis(b.x, b.y, 30)) continue;
    if (b.rocket) { drawRocket(b); continue; }
    const ex = b.hx !== undefined ? b.hx : b.x, ey = b.hy !== undefined ? b.hy : b.y;
    ctx.strokeStyle = b.team === 'police' ? '#7fd4ff' : b.team === 'player' ? '#fff3a0' : '#ffb36b'; ctx.lineWidth = b.team === 'police' ? 3 : 2.4;
    ctx.beginPath(); ctx.moveTo(ex - b.vx * 0.022, ey - b.vy * 0.022); ctx.lineTo(ex, ey); ctx.stroke();
  }
  // buildings (pseudo-3D) & trees
  for (const s of w.solids) if (visR({ x: s.x - 120, y: s.y - 120, w: s.w + 240, h: s.h + 240 })) drawBuilding(s);
  for (const t of w.trees) if (vis(t.x, t.y, t.r + 30)) drawTree(t);
  // particles
  drawParticles(vis);
  // drones above everything
  for (const d of G.drones) if (vis(d.x, d.y, 40)) drawDrone(d);
  // labels on ground get drawn in drawGround; roof labels in drawBuilding.
  ctx.restore();
  drawLighting();
  drawWeather();
  drawOverlay();
}
function drawGround(V, vis, visR) {
  const z = G.zone, th = z.theme, w = G.world;
  // land
  ctx.fillStyle = th.ground; ctx.fillRect(0, 0, W, H);
  if (!w.city) {
    for (const s of w.specks) if (vis(s.x, s.y, s.r)) { ctx.fillStyle = s.a < 0.5 ? 'rgba(255,255,255,.55)' : 'rgba(170,190,200,.25)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r * 1.6, s.r, 0.3, 0, TAU); ctx.fill(); }
  }
  // water
  for (const r of w.waterDraw) {
    if (!visR(r)) continue;
    ctx.fillStyle = th.water; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2;
    const x0 = Math.max(r.x, V.x0), x1 = Math.min(r.x + r.w, V.x1), y0 = Math.max(r.y, V.y0), y1 = Math.min(r.y + r.h, V.y1);
    for (let y = Math.floor(y0 / 60) * 60; y < y1; y += 60) for (let x = Math.floor(x0 / 90) * 90; x < x1; x += 90) {
      const ox = Math.sin(G.time * 1.3 + y * 0.05 + x * 0.01) * 10;
      ctx.beginPath(); ctx.moveTo(x + ox + ((y / 60) % 2) * 45, y); ctx.quadraticCurveTo(x + ox + 12 + ((y / 60) % 2) * 45, y - 5, x + ox + 24 + ((y / 60) % 2) * 45, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 4; ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  // lots
  for (const l of w.lots) if (visR(l)) { ctx.fillStyle = th.lot; ctx.fillRect(l.x, l.y, l.w, l.h); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2; ctx.strokeRect(l.x + 1, l.y + 1, l.w - 2, l.h - 2); }
  // parks
  for (const p of w.parks) if (visR(p)) {
    ctx.fillStyle = p.field ? '#3f8a3a' : th.grass; ctx.fillRect(p.x, p.y, p.w, p.h);
    if (p.field) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3; ctx.strokeRect(p.x + 20, p.y + 20, p.w - 40, p.h - 40); ctx.fillStyle = '#b5814a'; ctx.beginPath(); ctx.moveTo(p.x + p.w / 2, p.y + p.h - 40); ctx.lineTo(p.x + p.w / 2 + 60, p.y + p.h / 2); ctx.lineTo(p.x + p.w / 2, p.y + 70); ctx.lineTo(p.x + p.w / 2 - 60, p.y + p.h / 2); ctx.closePath(); ctx.fill(); }
    else { ctx.fillStyle = 'rgba(210,190,150,.35)'; ctx.fillRect(p.x + p.w / 2 - 14, p.y, 28, p.h); ctx.fillRect(p.x, p.y + p.h / 2 - 14, p.w, 28); }
  }
  for (const c of w.courts) if (visR(c)) {
    ctx.fillStyle = '#4b5a63'; ctx.fillRect(c.x, c.y, c.w, c.h); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2; ctx.strokeRect(c.x + 3, c.y + 3, c.w - 6, c.h - 6);
    ctx.beginPath(); ctx.moveTo(c.x + c.w / 2, c.y); ctx.lineTo(c.x + c.w / 2, c.y + c.h); ctx.stroke(); ctx.beginPath(); ctx.arc(c.x + c.w / 2, c.y + c.h / 2, 14, 0, TAU); ctx.stroke();
    for (const sx of [c.x + 3, c.x + c.w - 3 - 40]) { ctx.strokeRect(sx, c.y + c.h / 2 - 22, 40, 44); }
    ctx.fillStyle = '#ff7a1a'; ctx.fillRect(c.x + 4, c.y + c.h / 2 - 3, 60, 6); ctx.fillRect(c.x + c.w - 64, c.y + c.h / 2 - 3, 60, 6);
  }
  for (const pr of w.props) if (vis(pr.x, pr.y, 20)) {
    if (pr.type === 'hydrant') { ctx.save(); ctx.translate(pr.x, pr.y); if (pr.knocked) ctx.rotate(pr.dir || 0); ctx.fillStyle = pr.knocked ? '#8a1515' : '#c0392b'; ctx.beginPath(); ctx.arc(pr.knocked ? 6 : 0, 0, 5, 0, TAU); ctx.fill(); ctx.fillStyle = '#e74c3c'; ctx.fillRect(-2, -7, 4, 14); ctx.restore(); }
    else if (pr.type === 'box') { ctx.fillStyle = pr.color; ctx.fillRect(pr.x - 5, pr.y - 4, 10, 8); }
    else if (pr.type === 'hoop') { ctx.fillStyle = '#e3e7ec'; ctx.fillRect(pr.x - 2, pr.y - 12, 4, 24); ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pr.x + Math.cos(pr.a) * 9, pr.y, 6, 0, TAU); ctx.stroke(); }
  }
  for (const d of w.decor) if (d.type === 'graves' && visR(d.r)) {
    ctx.fillStyle = '#8a8d93';
    for (let gx = d.r.x + 20; gx < d.r.x + d.r.w - 10; gx += 28) for (let gy = d.r.y + 14; gy < d.r.y + d.r.h - 10; gy += 34) {
      if (gx > d.r.x + 60 && gx < d.r.x + d.r.w - 70 && gy > d.r.y + 50 && gy < d.r.y + d.r.h - 70) continue;
      ctx.fillRect(gx, gy, 12, 7);
    }
  }
  // parking lots
  for (const pk of w.parking) if (visR(pk.r)) {
    const r = pk.r; ctx.fillStyle = '#3a3c40'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    for (let k = 0; k <= 7; k++) { const y = r.y + 24 + (k - 0.5) * ((r.h - 48) / 6); ctx.beginPath(); ctx.moveTo(r.x + 10, y); ctx.lineTo(r.x + 90, y); ctx.moveTo(r.x + r.w - 90, y); ctx.lineTo(r.x + r.w - 10, y); ctx.stroke(); }
  }
  // plazas
  for (const p of w.plazas) if (visR(p)) {
    if (p.kind === 'hq') {
      const gc = G.zone.gang.color;
      ctx.fillStyle = '#3a3634'; ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = gc; ctx.fillRect(p.x, p.y, p.w, p.h); ctx.restore();
      ctx.strokeStyle = gc; ctx.lineWidth = 6; ctx.setLineDash([24, 14]); ctx.strokeRect(p.x + 6, p.y + 6, p.w - 12, p.h - 12); ctx.setLineDash([]);
    } else if (p.kind === 'club') {
      ctx.fillStyle = '#1a1020'; ctx.fillRect(p.x, p.y, p.w, p.h);
      for (let x = p.x; x < p.x + p.w; x += 24) for (let y = p.y; y < p.y + p.h; y += 24) { if (((x - p.x) / 24 + (y - p.y) / 24) % 2 < 1) { ctx.fillStyle = `hsla(${(x + y + G.time * 120) % 360},80%,55%,.18)`; ctx.fillRect(x, y, 24, 24); } }
      ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = 4; ctx.shadowColor = '#ff4fd8'; ctx.shadowBlur = 14; ctx.strokeRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8); ctx.shadowBlur = 0;
      const st = G.world.stores.find((s) => s.rect.x === p.x && s.rect.y === p.y);
      if (st) for (const [sx, sy] of st.stages) { ctx.fillStyle = '#3b2547'; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, TAU); ctx.fill(); ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#d8dde3'; ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, TAU); ctx.fill(); }
    } else if (p.kind === 'store') {
      ctx.fillStyle = shade(th.lot, -0.1); ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeStyle = 'rgba(232,185,35,.6)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.strokeRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8); ctx.setLineDash([]);
    } else if (p.kind === 'depot') {
      ctx.fillStyle = '#3b4148'; ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = 'rgba(124,252,138,.12)'; ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeStyle = '#7CFC8A'; ctx.lineWidth = 4; ctx.strokeRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8);
      ctx.fillStyle = '#7CFC8A'; const cx = p.x + p.w / 2, cy = p.y + p.h / 2; ctx.fillRect(cx - 30, cy - 8, 60, 16); ctx.fillRect(cx - 8, cy - 30, 16, 60);
    } else {
      ctx.fillStyle = shade(th.lot, 0.12); ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1;
      for (let x = p.x; x < p.x + p.w; x += 24) { ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x, p.y + p.h); ctx.stroke(); }
      for (let y = p.y; y < p.y + p.h; y += 24) { ctx.beginPath(); ctx.moveTo(p.x, y); ctx.lineTo(p.x + p.w, y); ctx.stroke(); }
    }
  }
  // roads
  ctx.lineCap = w.city ? 'square' : 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = th.road; ctx.lineWidth = ROAD;
  for (const e of w.edges) {
    const a = w.nodes[e.a], b = w.nodes[e.b];
    if (Math.max(a.x, b.x) + 60 < V.x0 || Math.min(a.x, b.x) - 60 > V.x1 || Math.max(a.y, b.y) + 60 < V.y0 || Math.min(a.y, b.y) - 60 > V.y1) continue;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  if (!w.city) { // join nodes smoothly
    ctx.fillStyle = th.road; for (const n of w.nodes) if (vis(n.x, n.y, 60)) { ctx.beginPath(); ctx.arc(n.x, n.y, HALF, 0, TAU); ctx.fill(); }
  }
  // markings
  ctx.lineCap = 'butt';
  for (const e of w.edges) {
    const a = w.nodes[e.a], b = w.nodes[e.b];
    if (Math.max(a.x, b.x) + 60 < V.x0 || Math.min(a.x, b.x) - 60 > V.x1 || Math.max(a.y, b.y) + 60 < V.y0 || Math.min(a.y, b.y) - 60 > V.y1) continue;
    const len = dist(a.x, a.y, b.x, b.y), ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, cut = w.city ? HALF + 4 : 0;
    if (e.bridge) {
      ctx.strokeStyle = '#9aa0a6'; ctx.lineWidth = 6;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(a.x - uy * (HALF + 2) * s + ux * cut, a.y + ux * (HALF + 2) * s + uy * cut); ctx.lineTo(b.x - uy * (HALF + 2) * s - ux * cut, b.y + ux * (HALF + 2) * s - uy * cut); ctx.stroke(); }
    }
    ctx.strokeStyle = th.line; ctx.lineWidth = 3; ctx.setLineDash([22, 18]);
    ctx.beginPath(); ctx.moveTo(a.x + ux * cut, a.y + uy * cut); ctx.lineTo(b.x - ux * cut, b.y - uy * cut); ctx.stroke(); ctx.setLineDash([]);
    if (w.city) { // crosswalks
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (const [n, dir] of [[a, 1], [b, -1]]) {
        const bx = n.x + ux * (HALF + 12) * dir, by = n.y + uy * (HALF + 12) * dir;
        for (let k = -3; k <= 3; k++) { const px = bx - uy * k * 12, py = by + ux * k * 12; ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(uy, ux)); ctx.fillRect(-7, -3.5, 14, 7); ctx.restore(); }
      }
    }
  }
  // lamp posts
  if (w.city) for (const n of w.nodes) if (n.links.length && vis(n.x + 54, n.y + 54, 10)) { ctx.fillStyle = '#1b1d20'; ctx.beginPath(); ctx.arc(n.x + 54, n.y + 54, 4, 0, TAU); ctx.fill(); ctx.fillStyle = darkness() > 0.15 ? '#ffe2a0' : '#777'; ctx.beginPath(); ctx.arc(n.x + 54, n.y + 54, 2, 0, TAU); ctx.fill(); }
  // graffiti
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of w.tags) {
    if (!vis(t.x, t.y, 160)) continue;
    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot); ctx.globalAlpha = 0.55;
    ctx.font = `${t.size | 0}px "Permanent Marker", cursive`; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(t.text, 0, 0); ctx.fillStyle = t.color; ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
  // ground labels
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const l of w.labels) {
    if (!vis(l.x, l.y, 200)) continue;
    ctx.font = '700 26px "Permanent Marker", Impact, cursive'; ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillText(l.text, l.x + 2, l.y + 2);
    ctx.fillStyle = l.color || 'rgba(255,255,255,.75)'; ctx.fillText(l.text, l.x, l.y);
  }
}
function drawBuilding(s) {
  const cam = G.cam, th = G.zone.theme;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2, k = 0.00062 * s.hgt;
  const ox = clamp((cx - cam.x) * k, -s.hgt * 0.6, s.hgt * 0.6), oy = clamp((cy - cam.y) * k, -s.hgt * 0.6, s.hgt * 0.6);
  const rx = s.x + ox, ry = s.y + oy;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(s.x + 8, s.y + 10, s.w, s.h);
  const base = s.color;
  if (s.lighthouse) {
    ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.arc(cx, cy, s.w / 2, 0, TAU); ctx.fill();
    for (let i = 0; i <= 8; i++) { const t = i / 8; ctx.fillStyle = i % 2 ? '#c0392b' : '#f2f2f2'; ctx.beginPath(); ctx.arc(cx + ox * t, cy + oy * t, s.w / 2 - t * 6, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.arc(cx + ox, cy + oy, 12, 0, TAU); ctx.fill();
    const ba = G.time * 1.5; ctx.fillStyle = 'rgba(255,240,150,.15)'; ctx.beginPath(); ctx.moveTo(cx + ox, cy + oy); ctx.arc(cx + ox, cy + oy, 420, ba, ba + 0.3); ctx.closePath(); ctx.fill();
    roofLabel(s, cx + ox, cy + oy + 34); return;
  }
  // walls
  const wallA = shade(base, -0.42), wallB = shade(base, -0.28);
  ctx.fillStyle = wallA;
  if (ox > 0) quad(s.x, s.y, s.x, s.y + s.h, rx, ry + s.h, rx, ry);
  else if (ox < 0) quad(s.x + s.w, s.y, s.x + s.w, s.y + s.h, rx + s.w, ry + s.h, rx + s.w, ry);
  ctx.fillStyle = wallB;
  if (oy > 0) quad(s.x, s.y, s.x + s.w, s.y, rx + s.w, ry, rx, ry);
  else if (oy < 0) quad(s.x, s.y + s.h, s.x + s.w, s.y + s.h, rx + s.w, ry + s.h, rx, ry + s.h);
  // windows hint on walls for taller buildings
  if (s.hgt > 70 && !s.crate && !s.rock) {
    ctx.fillStyle = 'rgba(255,230,150,.22)';
    const rows = Math.floor(s.hgt / 28);
    for (let i = 1; i <= rows; i++) {
      const t = i / (rows + 1);
      if (oy !== 0) { const yy = oy > 0 ? s.y + oy * t : s.y + s.h + oy * t; for (let xx = 10; xx < s.w - 10; xx += 22) ctx.fillRect(s.x + ox * t + xx, yy - 2, 9, 4); }
    }
  }
  // roof
  const P = G.player; let alpha = 1;
  if (P && !G.attract && P.x > rx - 10 && P.x < rx + s.w + 10 && P.y > ry - 10 && P.y < ry + s.h + 10 && !(P.x > s.x && P.x < s.x + s.w && P.y > s.y && P.y < s.y + s.h)) alpha = 0.45;
  ctx.globalAlpha = alpha;
  if (s.dome) {
    ctx.fillStyle = base; ctx.fillRect(rx, ry, s.w, s.h);
    ctx.fillStyle = shade(base, -0.15); for (let x = rx + 12; x < rx + s.w - 8; x += 26) ctx.fillRect(x, ry + 6, 8, s.h - 12);
    const dcx = rx + s.w / 2, dcy = ry + s.h / 2, dr = Math.min(s.w, s.h) * 0.42;
    const g = ctx.createRadialGradient(dcx - dr * 0.3, dcy - dr * 0.3, 2, dcx, dcy, dr); g.addColorStop(0, '#f4efe2'); g.addColorStop(1, '#9e968a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(dcx + ox * 0.25, dcy + oy * 0.25, dr, 0, TAU); ctx.fill();
  } else if (s.gable) {
    ctx.fillStyle = base; ctx.fillRect(rx, ry, s.w, s.h);
    ctx.fillStyle = shade(base, 0.12); ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + s.w, ry); ctx.lineTo(rx + s.w / 2 + ox * 0.2, ry + s.h / 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(base, -0.15); ctx.beginPath(); ctx.moveTo(rx, ry + s.h); ctx.lineTo(rx + s.w, ry + s.h); ctx.lineTo(rx + s.w / 2 + ox * 0.2, ry + s.h / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + s.w, ry + s.h); ctx.moveTo(rx + s.w, ry); ctx.lineTo(rx, ry + s.h); ctx.stroke();
  } else if (s.crate) {
    ctx.fillStyle = '#9a7448'; ctx.fillRect(rx, ry, s.w, s.h); ctx.strokeStyle = '#5c4228'; ctx.lineWidth = 3; ctx.strokeRect(rx + 2, ry + 2, s.w - 4, s.h - 4);
    ctx.beginPath(); ctx.moveTo(rx + 3, ry + 3); ctx.lineTo(rx + s.w - 3, ry + s.h - 3); ctx.stroke();
  } else if (s.rock) {
    ctx.fillStyle = '#8b9097'; rrect(ctx, rx, ry, s.w, s.h, Math.min(s.w, s.h) * 0.4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)'; rrect(ctx, rx + 3, ry + 2, s.w * 0.7, s.h * 0.45, 8); ctx.fill();
  } else {
    ctx.fillStyle = th.snow && !s.depot ? '#eef3f6' : base; ctx.fillRect(rx, ry, s.w, s.h);
    if (th.snow && s.cabin) { ctx.fillStyle = shade(base, -0.1); ctx.fillRect(rx, ry + s.h / 2 - 2, s.w, 4); }
    if (s.mill) { ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let x = rx + 10; x < rx + s.w - 10; x += 20) ctx.fillRect(x, ry + 8, 10, s.h - 16); }
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 3; ctx.strokeRect(rx + 4, ry + 4, s.w - 8, s.h - 8);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5; ctx.strokeRect(rx + 0.75, ry + 0.75, s.w - 1.5, s.h - 1.5);
    for (const a of s.ac) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(rx + a.x + 3, ry + a.y + 3, a.s, a.s); ctx.fillStyle = th.snow ? '#dfe6ea' : '#a9adb3'; ctx.fillRect(rx + a.x, ry + a.y, a.s, a.s); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(rx + a.x + a.s / 2, ry + a.y + a.s / 2, a.s * 0.3, 0, TAU); ctx.stroke(); }
    if (s.tower) { ctx.fillStyle = 'rgba(150,210,255,.25)'; for (let x = rx + 14; x < rx + s.w - 14; x += 18) ctx.fillRect(x, ry + 12, 6, s.h - 24); ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.arc(rx + s.w / 2, ry + s.h / 2, 5 + Math.sin(G.time * 4) * 2, 0, TAU); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  if (s.label) roofLabel(s, rx + s.w / 2, ry + (s.dome ? s.h - 16 : s.h / 2));
}
function roofLabel(s, x, y) {
  const fs = s.tower || s.lighthouse ? 22 : s.label.length > 14 ? 16 : 20;
  ctx.font = `${fs + 4}px "Pirata One", "Permanent Marker", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(s.label, x, y);
  if (s.neon) { ctx.shadowColor = s.neon; ctx.shadowBlur = 12 + Math.sin(G.time * 6) * 4; ctx.fillStyle = s.neon; ctx.fillText(s.label, x, y); ctx.shadowBlur = 0; }
  else { ctx.fillStyle = s.depot ? '#7CFC8A' : '#fff'; ctx.fillText(s.label, x, y); }
}
function quad(x1, y1, x2, y2, x3, y3, x4, y4) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.closePath(); ctx.fill(); }
function drawTree(t) {
  const th = G.zone.theme;
  if (t.fountain) {
    ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3d7fb0'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r - 6, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(t.x, t.y, 6 + Math.sin(G.time * 5) * 2, 0, TAU); ctx.fill();
    return;
  }
  const ox = (t.x - G.cam.x) * 0.02, oy = (t.y - G.cam.y) * 0.02;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(t.x + 6, t.y + 8, t.r * 1.15, 0, TAU); ctx.fill();
  if (t.pine) {
    for (let i = 0; i < 3; i++) { const rr = t.r * (1.2 - i * 0.32); ctx.fillStyle = shade(th.tree, i * 0.12 - 0.05 + t.shade * 0.1); ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + i, rad = k % 2 ? rr * 0.7 : rr; ctx.lineTo(t.x + ox * (i + 1) + Math.cos(a) * rad, t.y + oy * (i + 1) + Math.sin(a) * rad); } ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(t.x + ox * 3 - 2, t.y + oy * 3 - 2, t.r * 0.28, 0, TAU); ctx.fill();
  } else {
    ctx.fillStyle = shade(th.tree, -0.15 + t.shade * 0.15); ctx.beginPath(); ctx.arc(t.x + ox, t.y + oy, t.r * 1.15, 0, TAU); ctx.fill();
    ctx.fillStyle = shade(th.tree, 0.1 + t.shade * 0.1); ctx.beginPath(); ctx.arc(t.x + ox * 2 - t.r * 0.25, t.y + oy * 2 - t.r * 0.25, t.r * 0.7, 0, TAU); ctx.fill();
  }
}
function drawRobot(r) {
  const P = G.player, isP = r === P;
  ctx.save(); ctx.translate(r.x, r.y);
  if (r.kind === 'boss') { ctx.fillStyle = 'rgba(255,60,60,.18)'; ctx.beginPath(); ctx.arc(0, 0, r.rad + 10 + Math.sin(G.time * 6) * 3, 0, TAU); ctx.fill(); }
  if (isP) { ctx.strokeStyle = 'rgba(232,185,35,.65)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r.rad + 7, 0, TAU); ctx.stroke(); }
  ctx.scale(r.scale, r.scale);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(3, 5, 17, 14, 0, 0, TAU); ctx.fill();
  ctx.rotate(r.angle);
  // Unitree R1 top-down sprite (facing +x). Palette per spec: white shell, navy panels, red accents; Tommy = red/gold/black.
  const step = r.moving ? Math.sin(r.walk) * 4 : 0;
  const team = r.paint || null;
  const C = isP
    ? { shell: '#c81922', panel: '#c81922', accent: '#c81922', shoulder: '#c49a3c', disc: '#c81922', fist: '#111110', foot: '#c81922', toe: '#111110', head: '#141414', outline: '#1a0a0a' }
    : r.tyler ? { shell: '#1d2233', panel: '#f4f4f6', accent: '#c81922', shoulder: '#1d2233', disc: '#1d2233', fist: '#e8b48a', foot: '#111111', toe: '#111111', head: '#e8b48a', outline: '#000000' }
    : r.gf ? { shell: '#ff5fb8', panel: '#ffffff', accent: '#ffffff', shoulder: '#ffffff', disc: '#ffffff', fist: '#15171b', foot: '#ffffff', toe: '#ff5fb8', head: '#ff5fb8', outline: '#5a1f3f' }
    : { shell: r.kind === 'civ' && team ? team : '#e6e8ec', panel: r.cop ? '#1f4fa8' : '#2b3454', accent: (r.kind === 'gang' || r.kind === 'boss') && team ? team : '#c8202a', shoulder: r.kind === 'boss' ? '#c49a3c' : r.kind === 'civ' && team ? team : '#e6e8ec', disc: r.cop ? '#1f4fa8' : (r.kind === 'gang' || r.kind === 'boss') && team ? team : '#2b3454', fist: '#15171b', foot: r.kind === 'civ' && team ? team : '#e6e8ec', toe: '#2b3454', head: r.kind === 'civ' && team ? team : '#e6e8ec', outline: '#1f2740' };
  if (r.flash > 0) { C.shell = C.head = C.shoulder = '#ffffff'; }
  ctx.lineWidth = 1; ctx.strokeStyle = C.outline;
  const rr = (x, y, w, h, rad, fill) => { rrect(ctx, x, y, w, h, rad); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
  const dot = (x, y, rad, fill) => { ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fillStyle = fill; ctx.fill(); };
  // sneaker feet: long, toe projects forward (+x)
  for (const sy of [-1, 1]) { const fx = sy * step; rr(fx - 4, sy * 5 - 2.5, 13, 5, 2, C.foot); ctx.fillStyle = C.toe; ctx.fillRect(fx + 6, sy * 5 - 2.5, 3, 5); }
  // pelvis
  rr(-7, -6, 10, 12, 2, C.panel);
  // chest: inverted trapezoid, wide at the shoulder line (x=+2), narrow at the waist (x=-9)
  ctx.beginPath(); ctx.moveTo(2, -9); ctx.lineTo(2, 9); ctx.lineTo(-9, 5.5); ctx.lineTo(-9, -5.5); ctx.closePath(); ctx.fillStyle = C.shell; ctx.fill(); ctx.stroke();
  if (!isP) { ctx.fillStyle = (r.kind === 'gang' || r.kind === 'boss') && team ? team : C.panel; ctx.fillRect(-8, -2.5, 9, 5); ctx.strokeRect(-8, -2.5, 9, 5); }
  if (r.heavy) { ctx.fillStyle = C.panel; ctx.beginPath(); ctx.moveTo(1, -7); ctx.lineTo(1, 7); ctx.lineTo(-7, 5); ctx.lineTo(-7, -5); ctx.closePath(); ctx.fill(); }
  // sternum triangle
  ctx.fillStyle = isP ? '#eaf6ff' : '#f4f4f6'; ctx.beginPath(); ctx.moveTo(1.5, -1.8); ctx.lineTo(1.5, 1.8); ctx.lineTo(-1.5, 0); ctx.closePath(); ctx.fill();
  if (!isP) { ctx.strokeStyle = C.accent; ctx.stroke(); ctx.strokeStyle = C.outline; }
  // arms + weapon
  const wk = r.weapon, wp = WEAP[wk] || WEAP.fists;
  const arm = (sy, shA, elA) => {
    // shoulder at (2, sy*11); upper arm 6 long, forearm 4, fist blob. Angles: 0 = hanging back (-x), PI/2 = straight forward (+x)
    const ax = 2 - Math.cos(shA) * 6, ay = sy * 11 + Math.sin(shA) * sy * 2;
    const fx = ax - Math.cos(shA + elA) * 5, fy = ay + Math.sin(shA + elA) * sy * 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = isP ? '#c49a3c' : C.shell; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(2, sy * 11); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.strokeStyle = isP ? '#c81922' : C.panel; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(fx, fy); ctx.stroke();
    dot(fx, fy, 2.8, C.fist); ctx.strokeStyle = C.outline; ctx.lineWidth = 1;
    return [fx, fy];
  };
  if (wp.melee) {
    const pl = r.punch > 0 ? Math.sin((r.punch / 0.18) * Math.PI) : 0;
    const aL = r.punchSide > 0 ? Math.PI * (0.35 + 0.6 * pl) : Math.PI * 0.3 + step * 0.04, aR = r.punchSide < 0 ? Math.PI * (0.35 + 0.6 * pl) : Math.PI * 0.3 - step * 0.04;
    arm(-1, aL, r.punchSide > 0 ? 0.1 : 0.9); arm(1, aR, r.punchSide < 0 ? 0.1 : 0.9);
  } else {
    const two = wk !== 'pistol';
    const [gx, gy] = arm(1, Math.PI * 0.95, 0.05);
    if (two) arm(-1, Math.PI * 0.8, 0.5); else arm(-1, Math.PI * 0.3, 0.9);
    ctx.fillStyle = wk === 'rocket' ? '#56663a' : '#16181b'; const gl = wp.len + 6, gw = wk === 'shotgun' || wk === 'rifle' ? 5 : wk === 'rocket' ? 7 : 4;
    ctx.fillRect(gx - 2, gy - gw / 2, gl, gw);
    if (wk === 'rifle') { ctx.fillStyle = '#39d0ff'; ctx.fillRect(gx + 2, gy - 1, gl - 6, 2); }
    if (wk === 'rocket') { ctx.fillStyle = '#c0392b'; ctx.fillRect(gx + gl - 4, gy - 2, 4, 4); }
  }
  // shoulders: round housings with the outer disc (the R1 tell)
  for (const sy of [-1, 1]) {
    dot(2, sy * 11, 4, C.shoulder); ctx.beginPath(); ctx.arc(2, sy * 11, 4, 0, TAU); ctx.stroke();
    ctx.fillStyle = C.disc;
    ctx.beginPath(); ctx.arc(2, sy * 11, 4, sy > 0 ? 0.9 : Math.PI + 0.9, sy > 0 ? Math.PI - 0.9 : TAU - 0.9); ctx.lineTo(2, sy * 11 + sy * 2.2); ctx.closePath(); ctx.fill();
    if (isP) dot(2, sy * 11 + sy * 2.6, 1, '#c81922');
  }
  // head (egg, small relative to the shoulders), visor across the front third
  ctx.save(); ctx.translate(1, 0); ctx.scale(1.08, 1);
  dot(0, 0, 4.5, C.head); ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.stroke();
  ctx.restore();
  if (isP) {
    ctx.fillStyle = '#f2f0ea'; ctx.beginPath(); ctx.arc(1, 0, 4.9, -0.9, 0.9); ctx.arc(1, 0, 3.7, 0.9, -0.9, true); ctx.closePath(); ctx.fill(); // CRIME cuff band at the front
    ctx.fillStyle = '#c49a3c'; ctx.beginPath(); ctx.arc(1, 0, 4.9, -0.55, 0.55); ctx.arc(1, 0, 4.1, 0.55, -0.55, true); ctx.closePath(); ctx.fill(); // gold faceplate peeking out
    dot(-1.5, 0, 1.6, '#0b0b0b');
  } else {
    ctx.fillStyle = '#0e1014'; ctx.beginPath(); ctx.arc(1, 0, 4.9, -1.05, 1.05); ctx.arc(1, 0, 3.0, 1.05, -1.05, true); ctx.closePath(); ctx.fill(); // wraparound visor
    ctx.strokeStyle = C.accent; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-0.5, -2); ctx.lineTo(1.2, 0); ctx.lineTo(-0.5, 2); ctx.stroke(); ctx.strokeStyle = C.outline; ctx.lineWidth = 1; // brow chevron
    dot(0.5, -4.6, 1.1, C.panel); dot(0.5, 4.6, 1.1, C.panel); // ear discs
    if ((r.kind === 'gang' || r.kind === 'boss') && !r.cop) { ctx.fillStyle = C.accent; ctx.fillRect(-5.5, -3.5, 2.5, 7); ctx.beginPath(); ctx.moveTo(-5.5, -2); ctx.lineTo(-11, -4); ctx.lineTo(-10, 1); ctx.closePath(); ctx.fill(); } // bandana tail
    if (r.cop) { ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(1, 0, 4.9, Math.PI / 2, -Math.PI / 2); ctx.closePath(); ctx.fill(); ctx.fillRect(2, -4, 3.5, 8); dot(1, 0, 1, '#c49a3c'); }
  }
  if (r.kind === 'boss') { ctx.strokeStyle = '#ffd700'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(-1, 0, 7, -1.2, 1.2); ctx.stroke(); }
  ctx.restore();
  if (!isP && r.hp < r.maxHp && r.kind !== 'boss') {
    const bw = 26, f = clamp(r.hp / r.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(r.x - bw / 2, r.y - r.rad - 12, bw, 4);
    ctx.fillStyle = r.kind === 'civ' ? '#ddd' : (r.paint || '#f44'); ctx.fillRect(r.x - bw / 2, r.y - r.rad - 12, bw * f, 4);
  }
}
function drawCar(c) {
  ctx.save(); ctx.translate(c.x, c.y);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; rrect(ctx, -c.w / 2 + 4, -c.h / 2 + 6, c.w, c.h, 8); ctx.fill();
  const hz = c.hop || 0; if (hz) { ctx.translate(0, -hz * 0.5); ctx.scale(1 + hz * 0.006, 1 + hz * 0.006); }
  ctx.rotate(c.angle);
  const L = c.w, Wd = c.h, body = c.dead ? '#2b2726' : c.color;
  ctx.fillStyle = '#111'; for (const [x, y] of [[L * 0.3, -Wd / 2], [L * 0.3, Wd / 2], [-L * 0.3, -Wd / 2], [-L * 0.3, Wd / 2]]) ctx.fillRect(x - 7, y - 3, 14, 6);
  if (!c.dead) { ctx.fillStyle = '#e3e7ec'; for (const [x, y] of [[L * 0.3, -Wd / 2], [L * 0.3, Wd / 2], [-L * 0.3, -Wd / 2], [-L * 0.3, Wd / 2]]) ctx.fillRect(x - 3, y - 2, 6, 4); }
  ctx.fillStyle = body; rrect(ctx, -L / 2, -Wd / 2, L, Wd, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  if (!c.dead) {
    ctx.fillStyle = shade(c.color, 0.18); rrect(ctx, -L / 2 + 3, -Wd / 2 + 3, L - 6, 4, 2); ctx.fill();
    if (c.type === 'pickup') {
      ctx.fillStyle = '#1b2430'; ctx.fillRect(L * 0.08, -Wd / 2 + 4, L * 0.12, Wd - 8);
      ctx.fillStyle = shade(c.color, -0.2); ctx.fillRect(-L * 0.08, -Wd / 2 + 4, L * 0.16, Wd - 8);
      ctx.fillStyle = shade(c.color, -0.35); ctx.fillRect(-L / 2 + 4, -Wd / 2 + 4, L * 0.38, Wd - 8);
    } else if (c.type === 'van') {
      ctx.fillStyle = '#1b2430'; ctx.fillRect(L * 0.22, -Wd / 2 + 4, L * 0.12, Wd - 8);
      ctx.fillStyle = shade(c.color, 0.08); ctx.fillRect(-L / 2 + 4, -Wd / 2 + 4, L * 0.7, Wd - 8);
    } else {
      ctx.fillStyle = '#1b2430'; ctx.fillRect(L * 0.1, -Wd / 2 + 4, L * 0.14, Wd - 8); ctx.fillRect(-L * 0.32, -Wd / 2 + 5, L * 0.1, Wd - 10);
      ctx.fillStyle = shade(c.color, -0.12); ctx.fillRect(-L * 0.22, -Wd / 2 + 4, L * 0.32, Wd - 8);
    }
    if (c.type === 'lowrider') { ctx.fillStyle = '#e3e7ec'; ctx.fillRect(-L / 2 + 6, -Wd / 2 + 1, L - 12, 2); ctx.fillRect(-L / 2 + 6, Wd / 2 - 3, L - 12, 2); ctx.fillRect(-L / 2 + 2, -2, 5, 4); }
    if (c.crew) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(-L / 2, -4, L, 3); ctx.fillRect(-L / 2, 1, L, 3); }
    if (c.cop) { ctx.fillStyle = '#1f4fa8'; ctx.fillRect(-L * 0.25, -Wd / 2, L * 0.4, 4); ctx.fillRect(-L * 0.25, Wd / 2 - 4, L * 0.4, 4); const on = Math.floor(G.time * 8) % 2 && (c.driver === 'cop' || c === G.inCar); ctx.fillStyle = on ? '#ff2a2a' : '#7a1010'; ctx.fillRect(-4, -Wd / 2 + 4, 6, Wd / 2 - 4); ctx.fillStyle = on ? '#2a6aff' : '#10207a'; ctx.fillRect(-4, 0, 6, Wd / 2 - 4); }
    ctx.fillStyle = '#fff6c8'; ctx.fillRect(L / 2 - 4, -Wd / 2 + 3, 3, 6); ctx.fillRect(L / 2 - 4, Wd / 2 - 9, 3, 6);
    ctx.fillStyle = c.brake ? '#ff2a2a' : '#8a1515'; ctx.fillRect(-L / 2 + 1, -Wd / 2 + 3, 3, 6); ctx.fillRect(-L / 2 + 1, Wd / 2 - 9, 3, 6);
    if (c === G.inCar) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-L * 0.05, -Wd * 0.18, 5, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd25a'; ctx.fillRect(-L * 0.05 + 2, -Wd * 0.18 - 2, 2, 4); }
    else if (c.driver === 'npc') { ctx.fillStyle = '#c7ccd2'; ctx.beginPath(); ctx.arc(-L * 0.05, -Wd * 0.18, 4.5, 0, TAU); ctx.fill(); }
  } else {
    ctx.fillStyle = '#151313'; ctx.fillRect(-L * 0.3, -Wd / 2 + 4, L * 0.55, Wd - 8);
  }
  ctx.restore();
  if (c === G.inCar && !WEAP[G.weapon].melee) { const a = G.player.angle; ctx.strokeStyle = '#16181b'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * 10, c.y + Math.sin(a) * 10); ctx.lineTo(c.x + Math.cos(a) * 32, c.y + Math.sin(a) * 32); ctx.stroke(); }
  if (!c.dead && c.hp < c.maxHp * 0.6 && c === G.inCar) {
    const f = c.hp / c.maxHp; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(c.x - 20, c.y - 30, 40, 4); ctx.fillStyle = f < 0.25 ? '#ff4d4d' : '#ffb000'; ctx.fillRect(c.x - 20, c.y - 30, 40 * f, 4);
  }
}
function drawDrone(d) {
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(d.x + 22, d.y + 30, 16, 12, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(d.x, d.y);
  ctx.strokeStyle = '#2b3340'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-13, -13); ctx.lineTo(13, 13); ctx.moveTo(13, -13); ctx.lineTo(-13, 13); ctx.stroke();
  for (const [x, y] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) {
    ctx.fillStyle = 'rgba(200,220,255,.25)'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(230,240,255,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); const a = d.spin + x; ctx.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); ctx.lineTo(x - Math.cos(a) * 9, y - Math.sin(a) * 9); ctx.stroke();
  }
  ctx.fillStyle = d.flash > 0 ? '#fff' : '#1d2a44'; rrect(ctx, -9, -9, 18, 18, 5); ctx.fill();
  const on = Math.floor(G.time * 6) % 2;
  ctx.fillStyle = on ? '#ff3030' : '#3060ff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(-4, 0, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = on ? '#3060ff' : '#ff3030'; ctx.shadowColor = ctx.fillStyle; ctx.beginPath(); ctx.arc(4, 0, 3, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
  ctx.restore();
}
function drawPickup(p) {
  const y = p.y + Math.sin(p.bob) * 2; if (p.life < 5 && Math.floor(p.life * 6) % 2) return;
  ctx.save(); ctx.translate(p.x, y);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(2, 8, 10, 4, 0, 0, TAU); ctx.fill();
  if (p.type === 'cash') { ctx.fillStyle = '#2ea44f'; ctx.fillRect(-9, -6, 18, 11); ctx.fillStyle = '#c8f7c5'; ctx.font = '700 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 0); }
  else if (p.type === 'battery') { ctx.fillStyle = '#1b1d21'; ctx.fillRect(-6, -10, 12, 20); ctx.fillRect(-3, -12, 6, 3); ctx.fillStyle = '#7CFC8A'; ctx.fillRect(-4, -2, 8, 10); ctx.fillRect(-4, -8, 8, 4); }
  else if (p.type === 'armor') { ctx.fillStyle = '#3d7bd9'; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(10, -6); ctx.lineTo(8, 6); ctx.lineTo(0, 11); ctx.lineTo(-8, 6); ctx.lineTo(-10, -6); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#bcd6ff'; ctx.lineWidth = 2; ctx.stroke(); }
  else if (p.type === 'weapon') {
    ctx.strokeStyle = 'rgba(255,210,90,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 14 + Math.sin(p.bob) * 2, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#16181b'; const len = WEAP[p.weapon].len + 8; ctx.fillRect(-len / 2, -3, len, 6); ctx.fillRect(-len / 2 + 2, 2, 5, 7);
    if (p.weapon === 'rifle') { ctx.fillStyle = '#39d0ff'; ctx.fillRect(-len / 2 + 3, -1, len - 6, 2); }
  }
  ctx.restore();
}
function drawParticles(vis) {
  for (const p of G.particles) {
    if (p.t !== 'tracer' && !vis(p.x, p.y, 40)) continue;
    const f = clamp(p.life / p.max, 0, 1);
    switch (p.t) {
      case 'spark': ctx.strokeStyle = p.color; ctx.globalAlpha = f; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke(); break;
      case 'smoke': ctx.fillStyle = p.color + (0.45 * f).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.8 - f), 0, TAU); ctx.fill(); break;
      case 'fire': ctx.globalAlpha = f; ctx.fillStyle = f > 0.6 ? '#fff1a8' : f > 0.3 ? '#ff9a2e' : '#d8361e'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + f * 0.7), 0, TAU); ctx.fill(); break;
      case 'flash': ctx.globalAlpha = f; ctx.fillStyle = '#fff4b0'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * f + 3, 0, TAU); ctx.fill(); break;
      case 'debris': ctx.globalAlpha = Math.min(1, f * 2); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-4, -2.5, 8, 5); ctx.restore(); break;
      case 'water': { const age = p.max - p.life, hh = (p.vh || 200) * age - 260 * age * age; ctx.globalAlpha = f * 0.8; ctx.fillStyle = '#a9d8ff'; ctx.beginPath(); ctx.arc(p.x, p.y - hh * 0.4, 2.5, 0, TAU); ctx.fill(); break; }
      case 'shell': ctx.globalAlpha = f; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = '#d6a93a'; ctx.fillRect(-2, -1, 4, 2); ctx.restore(); break;
      case 'ring': ctx.globalAlpha = f; ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 6 * f; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.2 - f), 0, TAU); ctx.stroke(); break;
      case 'tracer': ctx.globalAlpha = f; ctx.strokeStyle = '#5fe0ff'; ctx.lineWidth = 4 * f + 1; ctx.shadowColor = '#5fe0ff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x2, p.y2); ctx.stroke(); ctx.shadowBlur = 0; break;
      case 'ghost': ctx.globalAlpha = f * 0.5; ctx.fillStyle = '#e8b923'; ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU); ctx.fill(); break;
      case 'bill': ctx.globalAlpha = Math.min(1, f * 2); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = '#2ea44f'; ctx.fillRect(-6, -3.5, 12, 7); ctx.fillStyle = '#c8f7c5'; ctx.fillRect(-2, -1.5, 4, 3); ctx.restore(); break;
      case 'heart': ctx.globalAlpha = f; ctx.fillStyle = '#ff4fd8'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('♥', p.x, p.y); break;
      case 'dmg': ctx.globalAlpha = Math.min(1, f * 2.5); ctx.font = `${p.big ? 19 : 14}px "Permanent Marker", Impact, cursive`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); break;
      case 'text': ctx.globalAlpha = Math.min(1, f * 2); ctx.font = '700 15px "Permanent Marker", Impact, cursive'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); break;
    }
    ctx.globalAlpha = 1;
  }
}
function drawOverlay() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // speech bubbles (screen space so they stay readable)
  ctx.font = '600 12px "Rubik", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const talkers = G.robots.concat(...G.world.stores.filter((st) => st.dancers).map((st) => st.dancers));
  for (const r of talkers) {
    if (r.dead || r.sayT <= 0 || !r.say) continue;
    const s = headPos(r, 0); if (!s.vis) continue; if (s.x < -100 || s.x > SW + 100 || s.y < -40 || s.y > SH + 40) continue;
    const tw = ctx.measureText(r.say).width + 14, a = Math.min(1, r.sayT * 3);
    ctx.globalAlpha = a; ctx.fillStyle = 'rgba(255,255,255,.95)'; rrect(ctx, s.x - tw / 2, s.y - 24, tw, 20, 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(s.x - 5, s.y - 5); ctx.lineTo(s.x + 5, s.y - 5); ctx.lineTo(s.x, s.y + 2); ctx.fill();
    ctx.fillStyle = r.kind === 'civ' ? '#333' : '#111'; ctx.fillText(r.say, s.x, s.y - 14);
    if (r.kind !== 'civ' && r.paint) { ctx.fillStyle = r.paint; ctx.fillRect(s.x - tw / 2 + 4, s.y - 20, 3, 12); }
    ctx.globalAlpha = 1;
  }
  if (G.attract) return;
  const P = G.player;
  if (R3) draw3DExtras(P);
  if (G.tyler && !G.tyler.dead && !G.tyler.riding && !(G.tyler.sayT > 0)) { const s = headPos(G.tyler, 8); if (s.vis) { ctx.font = '14px "Permanent Marker", cursive'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('Tyler', s.x, s.y); ctx.fillStyle = '#ffd25a'; ctx.fillText('Tyler', s.x, s.y); } }
  if (G.derek && !G.derek.dead && !(G.derek.sayT > 0)) { const s = headPos(G.derek, 10); if (s.vis) { ctx.font = '14px "Permanent Marker", cursive'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('🍺 Derek Lane', s.x, s.y); ctx.fillStyle = '#5dd39e'; ctx.fillText('🍺 Derek Lane', s.x, s.y); } }
  if (G.gf && !G.gf.dead && !G.gf.riding) { const s = headPos(G.gf, 14); if (s.vis) { ctx.font = '15px "Permanent Marker", cursive'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('♥ Luclanka', s.x, s.y); ctx.fillStyle = '#ff5fb8'; ctx.fillText('♥ Luclanka', s.x, s.y); } }
  // boss label
  if (G.boss && !G.boss.dead) { const s = headPos(G.boss, 14); ctx.font = '18px "Pirata One", serif'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(G.boss.name, s.x, s.y); ctx.fillStyle = '#ffd700'; ctx.fillText(G.boss.name, s.x, s.y); }
  if (G.bounty && !G.bounty.robot.dead) { const b = G.bounty.robot, s = headPos(b, 14); if (s.vis) ctx.font = '15px "Permanent Marker", cursive'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('★ ' + b.name, s.x, s.y); ctx.fillStyle = '#ffb000'; ctx.fillText('★ ' + b.name, s.x, s.y); }
  if (G.buffs.chill > 0) { const a = Math.min(1, G.buffs.chill / 10) * (0.1 + Math.sin(G.time * 1.5) * 0.04); const g = ctx.createRadialGradient(SW / 2, SH / 2, Math.min(SW, SH) * 0.2, SW / 2, SH / 2, Math.max(SW, SH) * 0.75); g.addColorStop(0, 'rgba(120,255,150,0)'); g.addColorStop(1, `rgba(60,200,110,${a * 3})`); ctx.fillStyle = g; ctx.fillRect(0, 0, SW, SH); ctx.fillStyle = `rgba(150,255,170,${a * 0.5})`; ctx.fillRect(0, 0, SW, SH); }
  // objective arrow
  const tgt = objectiveTarget();
  if (tgt && P && !P.dead) {
    const s = worldToScreen(tgt.x, tgt.y, 40), m = 46;
    if (R3) drawCompass(tgt, s);
    else if (s.x < m || s.x > SW - m || s.y < m + 60 || s.y > SH - m) {
      const a = Math.atan2(s.y - SH / 2, s.x - SW / 2);
      const ex = clamp(SW / 2 + Math.cos(a) * SW, m, SW - m), ey = clamp(SH / 2 + Math.sin(a) * SH, m + 60, SH - m);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.fillStyle = tgt.color || '#ffd25a'; ctx.globalAlpha = 0.85 + Math.sin(G.time * 6) * 0.15;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -11); ctx.lineTo(-5, 0); ctx.lineTo(-10, 11); ctx.closePath(); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
    }
  }
  drawWheel();
  // mission title card (letterbox)
  if (G.cine) {
    const c = G.cine, k = Math.max(0, Math.min(1, ((c.dur || 3.6) - c.t) * 4, c.t * 2)), bh = SH * 0.11 * k;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, SW, bh); ctx.fillRect(0, SH - bh, SW, bh);
    ctx.globalAlpha = k; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    { let fs = Math.round(Math.min(64, SW * 0.07)); ctx.font = `${fs}px "Pirata One", serif`; const tw = ctx.measureText(c.title).width; if (tw > SW * 0.88) fs = Math.floor(fs * SW * 0.88 / tw); ctx.font = `${fs}px "Pirata One", serif`; } ctx.fillStyle = '#e8b923'; ctx.shadowColor = '#000'; ctx.shadowBlur = 12; ctx.fillText(c.title, SW * 0.06, SH - bh - 34);
    ctx.font = `600 ${Math.round(Math.min(18, SW * 0.022))}px Rubik, sans-serif`; ctx.fillStyle = '#f4f1ea'; const words = c.sub.split(' '); let line = '', y = SH - bh - 12; const lines = []; for (const w of words) { if (ctx.measureText(line + w).width > SW * 0.6) { lines.push(line); line = ''; } line += w + ' '; } lines.push(line);
    lines.forEach((l, i) => ctx.fillText(l.trim(), SW * 0.06, y + i * 22));
    ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  }
  // speed lines when flying down the road
  if (R3 && G.inCar && Math.abs(G.inCar.speed) > 330) {
    const a = clamp((Math.abs(G.inCar.speed) - 330) / 250, 0, 1) * 0.55, R0 = Math.min(SW, SH) * 0.32;
    ctx.save(); ctx.translate(SW / 2, SH / 2); ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i < 44; i++) { const ang = Math.random() * TAU, r0 = R0 + Math.random() * R0 * 0.8, len = 40 + Math.random() * 160; ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0); ctx.lineTo(Math.cos(ang) * (r0 + len), Math.sin(ang) * (r0 + len)); }
    ctx.stroke(); ctx.restore();
  }
  // hurt vignette
  if (G.hurtFlash > 0) { const g = ctx.createRadialGradient(SW / 2, SH / 2, Math.min(SW, SH) * 0.3, SW / 2, SH / 2, Math.max(SW, SH) * 0.7); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${0.5 * G.hurtFlash})`); ctx.fillStyle = g; ctx.fillRect(0, 0, SW, SH); }
  if (P && P.hp < 30 && !P.dead) { ctx.fillStyle = `rgba(160,0,0,${0.12 + Math.sin(G.time * 5) * 0.06})`; ctx.fillRect(0, 0, SW, SH); }
  // touch sticks
  if (input.touchMode) {
    for (const [st, label, defX] of (R3 ? [[input.move, 'MOVE', 110], [input.aim, 'LOOK', SW - 205]] : null) || [[input.move, 'MOVE', 110], [input.aim, G.inCar ? (WEAP[G.weapon].melee ? '' : 'DRIVE-BY') : 'AIM / FIRE', SW - 110]]) {
      const active = st.id !== null; const ox = active ? st.ox : defX, oy = active ? st.oy : SH - (R3 && st === input.aim ? 172 : 110);
      if (R3 && st === input.aim && active) { const kx = clamp((st.x - st.ox) / STICK_R, -1, 1), ky = clamp((st.y - st.oy) / STICK_R, -1, 1); st.dx = kx; st.dy = ky; }
      if (!label && !active) continue;
      ctx.globalAlpha = active ? 0.55 : 0.22; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ox, oy, STICK_R, 0, TAU); ctx.stroke();
      ctx.fillStyle = st === input.aim ? '#ff6b6b' : '#ffffff'; ctx.beginPath(); ctx.arc(ox + st.dx * STICK_R, oy + st.dy * STICK_R, 24, 0, TAU); ctx.fill();
      if (!active) { ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff'; ctx.font = '700 11px "Rubik", sans-serif'; ctx.fillText(label, ox, oy + STICK_R + 16); }
      ctx.globalAlpha = 1;
    }
  }
}
// GPS: waypoint (set on the city map) or the current objective, routed along the street graph
function navTarget() {
  if (G.waypoint) return { x: G.waypoint.x, y: G.waypoint.y, color: '#b44dff', wp: true };
  return objectiveTarget();
}
function nearestNode(x, y) { const w = G.world; let bi = -1, bd = Infinity; for (let i = 0; i < w.nodes.length; i++) { const n = w.nodes[i]; if (!n.links.length) continue; const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; }
function findRoute(ax, ay, bx, by) {
  const w = G.world, s0 = nearestNode(ax, ay), t0 = nearestNode(bx, by); if (s0 < 0 || t0 < 0) return null;
  const N = w.nodes.length, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), open = new Set([s0]), T = w.nodes[t0];
  g[s0] = 0; const f = (i) => g[i] + Math.hypot(w.nodes[i].x - T.x, w.nodes[i].y - T.y);
  while (open.size) {
    let cur = -1, cf = Infinity; for (const i of open) { const v = f(i); if (v < cf) { cf = v; cur = i; } }
    if (cur === t0) break; open.delete(cur); const C = w.nodes[cur];
    for (const nb of C.links) { const n = w.nodes[nb], ng = g[cur] + Math.hypot(n.x - C.x, n.y - C.y); if (ng < g[nb]) { g[nb] = ng; prev[nb] = cur; open.add(nb); } }
  }
  if (g[t0] === Infinity) return null;
  const pts = []; for (let i = t0; i >= 0; i = prev[i]) pts.push({ x: w.nodes[i].x, y: w.nodes[i].y }); pts.reverse();
  return [{ x: ax, y: ay }, ...pts, { x: bx, y: by }];
}
function updateRoute(dt) {
  G.routeT = (G.routeT || 0) - dt; const P = G.player; if (!P || G.attract) { G.route = null; return; }
  if (G.waypoint && !G.inside && dist(P.x, P.y, G.waypoint.x, G.waypoint.y) < 110) { G.waypoint = null; G.route = null; toast('📍 Waypoint reached'); SFX.pickup(); }
  if (G.routeT > 0) return; G.routeT = 0.8;
  const t = navTarget(), from = G.inside && G.insideDef ? G.insideDef.door : P;
  if (!t || t.x > W || dist(from.x, from.y, t.x, t.y) < 260) { G.route = null; return; }
  G.route = findRoute(from.x, from.y, t.x, t.y);
}
function objectiveTarget() {
  if (!G.player) return null;
  const mt = missionTarget(); if (mt) return mt;
  if (G.war) { let best = null, bd = 1e9; for (const m of G.war.members) { const d = dist(m.x, m.y, G.player.x, G.player.y); if (d < bd) { bd = d; best = m; } } if (best) return { x: best.x, y: best.y, color: '#ff4d4d' }; const c = blockCenter(G.war.block); return { x: c.x, y: c.y, color: '#ff4d4d' }; }
  if (G.attack) { const c = blockCenter(G.attack.block); return { x: c.x, y: c.y, color: '#ffb000' }; }
  if (G.boss && !G.boss.dead) return G.boss.inside && !G.inside && G.world.hqIn ? { x: G.world.hqIn.door.x, y: G.world.hqIn.door.y, color: '#ffd700' } : { x: G.boss.x, y: G.boss.y, color: '#ffd700' };
  if (G.bounty && !G.bounty.robot.dead) return { x: G.bounty.robot.x, y: G.bounty.robot.y, color: '#ffb000' };
  if (G.liberated) return null;
  let best = null, bd = Infinity;
  for (const r of G.robots) { if (r.dead || r.team !== G.zone.id || r.kind !== 'gang') continue; const d = dist(r.x, r.y, G.player.x, G.player.y); if (d < bd) { bd = d; best = r; } }
  return best ? { x: best.x, y: best.y, color: G.zone.gang.color } : null;
}

// ---------------------------------------------------------------- minimap
// "East Broadway", or "East Broadway & L Street" at a corner; park or area names when you're off the streets
let streetCache = { t: -1, text: '' };
function streetAt(x, y) {
  const w = G.world; if (!w.real) return '';
  const best = new Map();
  for (const e of w.edges) {
    if (!e.name) continue; const a = w.nodes[e.a], b = w.nodes[e.b];
    if (Math.abs(a.x - x) > 900 && Math.abs(b.x - x) > 900) continue;
    const d = distToSeg(x, y, a.x, a.y, b.x, b.y) - e.hw;
    if (!best.has(e.name) || d < best.get(e.name)) best.set(e.name, d);
  }
  const s = [...best].sort((p, q) => p[1] - q[1]);
  if (s.length && s[0][1] < 70) return s.length > 1 && s[1][1] < 45 ? s[0][0] + ' & ' + s[1][0] : s[0][0];
  let lb = null, ld = 650; for (const l of w.labels) { const d = dist(x, y, l.x, l.y); if (d < ld) { ld = d; lb = l.text; } }
  if (lb) return lb.replace(/\b(\w)(\w*)/g, (m, a, r) => a + r.toLowerCase());
  return s.length && s[0][1] < 260 ? 'near ' + s[0][0] : 'South Boston';
}
function updateStreet() {
  const el = $('street'); if (!el) return;
  const P = G.player, on = !!(G.world && G.world.real && P && !G.attract);
  el.classList.toggle('hidden', !on); if (!on) return;
  if (G.time - streetCache.t < 0.3) return; streetCache.t = G.time;
  const b = !G.inside && turfOn() ? blockAt(P.x, P.y) : -1, own = b >= 0 ? (G.turf[b] === 'cd' ? 'cd' : G.turf[b] ? 'bd' : '') : '';
  const t = (G.inside ? 'Inside ' + (G.insideDef ? G.insideDef.title : 'L Street Tavern') : streetAt(P.x, P.y)) + (own === 'cd' ? ' · your turf' : own === 'bd' ? ' · Boston Dynamics turf' : '');
  if (t !== streetCache.text) { streetCache.text = t; el.textContent = t; el.dataset.turf = own; }
}
function buildMinimapReal(w) {
  const D = w.real, k = 0.12, th = G.zone.theme;
  const c = document.createElement('canvas'); c.width = Math.ceil(W * k); c.height = Math.ceil(H * k); const m = c.getContext('2d'); m.scale(k, k);
  m.fillStyle = th.water; m.fillRect(0, 0, W, H);
  const fillPolys = (polys, col) => { m.fillStyle = col; m.beginPath(); for (const rs of polys) for (const r of rs) { m.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) m.lineTo(r[i], r[i + 1]); m.closePath(); } m.fill('evenodd'); };
  fillPolys(D.land, '#3b3f45'); fillPolys(D.parks.map((p) => p.p), th.grass); fillPolys(D.beaches, '#d8c48f');
  fillPolys(D.walks, '#5d6168'); fillPolys(D.roads, '#8a8f97'); fillPolys(D.piers, '#8a6a48');
  fillPolys(D.buildings.map((b) => [b.p]), '#6e4a3a');
  G.miniBase = c;
}
function buildMinimap() {
  if (G.world.real) return buildMinimapReal(G.world);
  const sz = 160, s = sz / W, w = G.world, th = G.zone.theme;
  const c = document.createElement('canvas'); c.width = sz * 2; c.height = sz * 2; const m = c.getContext('2d'); m.scale(2 * s, 2 * s);
  m.fillStyle = th.ground; m.fillRect(0, 0, W, H);
  for (const r of w.waterDraw) { m.fillStyle = th.water; m.fillRect(r.x, r.y, r.w, r.h); }
  for (const p of w.parks) { m.fillStyle = th.grass; m.fillRect(p.x, p.y, p.w, p.h); }
  m.strokeStyle = shade(th.road, 0.35); m.lineWidth = ROAD; m.lineCap = w.city ? 'square' : 'round';
  for (const e of w.edges) { const a = w.nodes[e.a], b = w.nodes[e.b]; m.beginPath(); m.moveTo(a.x, a.y); m.lineTo(b.x, b.y); m.stroke(); }
  for (const b of w.solids) { m.fillStyle = shade(b.color, -0.2); m.fillRect(b.x, b.y, b.w, b.h); }
  m.fillStyle = 'rgba(124,252,138,.6)'; const d = w.depot.rect; m.fillRect(d.x, d.y, d.w, d.h);
  m.globalAlpha = 0.5; m.fillStyle = G.zone.gang.color; const h = w.hq.rect; m.fillRect(h.x, h.y, h.w, h.h); m.globalAlpha = 1;
  G.miniBase = c;
}
function renderMinimap3D(cw, ch) {
  const w = G.world, P = G.player, mp = G.inside && G.insideDef ? G.insideDef.door : P;
  const VIEW = w.real ? 1800 : 1500, k = cw / VIEW, ang = -G.cam.yaw - Math.PI / 2, ca = Math.cos(ang), sa = Math.sin(ang), R = cw / 2;
  const S = (x, y) => { const dx = (x - mp.x) * k, dy = (y - mp.y) * k; return [R + dx * ca - dy * sa, ch / 2 + dx * sa + dy * ca]; };
  mctx.save(); mctx.beginPath(); mctx.arc(R, ch / 2, R, 0, TAU); mctx.clip(); mctx.fillStyle = w.real ? G.zone.theme.water : '#111'; mctx.fillRect(0, 0, cw, ch);
  // map image + turf + route, drawn in world units
  mctx.save(); mctx.translate(R, ch / 2); mctx.rotate(ang); mctx.scale(k, k); mctx.translate(-mp.x, -mp.y);
  { const kb = G.miniBase.width / W, Rr = VIEW, x0 = clamp(mp.x - Rr, 0, W), y0 = clamp(mp.y - Rr, 0, H), x1 = clamp(mp.x + Rr, 0, W), y1 = clamp(mp.y + Rr, 0, H);
    if (x1 > x0 && y1 > y0) mctx.drawImage(G.miniBase, x0 * kb, y0 * kb, (x1 - x0) * kb, (y1 - y0) * kb, x0, y0, x1 - x0, y1 - y0); }
  if (G.turf.length && w.turfs) w.turfs.forEach((t, b) => { const o = G.turf[b]; if (!o || Math.abs(t.c[0] - mp.x) > VIEW * 1.2 || Math.abs(t.c[1] - mp.y) > VIEW * 1.2) return; mctx.fillStyle = G.war && G.war.block === b ? 'rgba(255,77,77,' + (0.35 + Math.sin(G.time * 6) * 0.2).toFixed(2) + ')' : o === 'cd' ? 'rgba(200,25,34,.34)' : 'rgba(238,241,245,.13)'; mctx.beginPath(); for (const rs of t.p) for (const r of rs) { mctx.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) mctx.lineTo(r[i], r[i + 1]); mctx.closePath(); } mctx.fill('evenodd'); });
  else if (G.turf.length) { for (let b = 0; b < 64; b++) { const o = G.turf[b]; if (!o) continue; mctx.fillStyle = o === 'cd' ? 'rgba(200,25,34,.32)' : 'rgba(238,241,245,.14)'; mctx.fillRect((b % 8) * BLK, Math.floor(b / 8) * BLK, BLK, BLK); } }
  if (G.route) { mctx.strokeStyle = G.waypoint ? '#b44dff' : '#ffd25a'; mctx.lineWidth = 6 / k; mctx.lineJoin = mctx.lineCap = 'round'; mctx.globalAlpha = 0.9; mctx.beginPath(); G.route.forEach((p, i) => (i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y))); mctx.stroke(); mctx.globalAlpha = 1; }
  mctx.restore();
  // icons in screen space (constant size)
  const inR = (p, m = 6) => Math.hypot(p[0] - R, p[1] - ch / 2) < R - m;
  const dot = (x, y, r, c) => { const p = S(x, y); if (!inR(p)) return; mctx.fillStyle = c; mctx.beginPath(); mctx.arc(p[0], p[1], r, 0, TAU); mctx.fill(); };
  const icon = (x, y, txt, c, size = 11) => { const p = S(x, y); if (!inR(p, 8)) return; mctx.font = `bold ${size}px sans-serif`; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.lineWidth = 3; mctx.strokeStyle = 'rgba(0,0,0,.75)'; mctx.strokeText(txt, p[0], p[1]); mctx.fillStyle = c; mctx.fillText(txt, p[0], p[1]); };
  for (const st of w.stores) icon(st.x, st.y, st.kind === 'club' ? '♥' : st.kind === 'dispo' ? '✿' : '$', STORES[st.kind].neon, 11);
  if (w.tavern) icon(w.tavern.door.x, w.tavern.door.y, '🍺', '#3ddc84', 11);
  icon(w.depot.x, w.depot.y, '+', '#7CFC8A', 14);
  if (w.hq) icon(w.hq.x, w.hq.y, G.liberated ? '✓' : '⚑', '#ffffff', 12);
  for (const r of G.robots) { if (r.dead || r.kind === 'civ' || r.kind === 'player' || r.riding || (r.inside || null) !== (G.inside || null)) continue; dot(r.x, r.y, r.kind === 'boss' ? 4.5 : r.follow ? 3 : 2.3, r.kind === 'boss' ? '#ffd700' : r.gf ? '#ff5fb8' : r.cd ? (r.follow ? '#ffffff' : '#ff8080') : r.paint || '#f44'); }
  for (const d of G.drones) dot(d.x, d.y, 2.6, Math.floor(G.time * 6) % 2 ? '#f33' : '#36f');
  for (const c of G.cars) if (!c.dead && (c.driver === 'cop' || c.driver === 'gang')) dot(c.x, c.y, 3.4, c.driver === 'cop' ? (Math.floor(G.time * 6) % 2 ? '#f33' : '#36f') : c.color);
  for (const b of G.bolts) if (!b.got) dot(b.x, b.y, 2.4, 'rgba(255,215,0,' + (0.5 + Math.sin(G.time * 5) * 0.4).toFixed(2) + ')');
  if (G.bounty && !G.bounty.robot.dead) icon(G.bounty.robot.x, G.bounty.robot.y, '★', '#ffb000', 13);
  for (const m of G.markers) { const p = S(m.x, m.y); if (m.big) { mctx.strokeStyle = m.color; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(p[0], p[1], m.r * k, 0, TAU); mctx.stroke(); } else if (inR(p)) { mctx.strokeStyle = m.color; mctx.lineWidth = 2.5; mctx.beginPath(); mctx.arc(p[0], p[1], 5, 0, TAU); mctx.stroke(); if (m.key === 'giver') icon(m.x, m.y, '!', '#ffd25a', 12); } }
  // the objective / waypoint pinned to the rim when it's off the map
  const t = navTarget(); if (t && t.x < W) { const p = S(t.x, t.y), dx = p[0] - R, dy = p[1] - ch / 2, d = Math.hypot(dx, dy);
    if (d > R - 10) { const ux = dx / d, uy = dy / d, ex = R + ux * (R - 9), ey = ch / 2 + uy * (R - 9); mctx.save(); mctx.translate(ex, ey); mctx.rotate(Math.atan2(uy, ux)); mctx.fillStyle = t.color || '#ffd25a'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.moveTo(7, 0); mctx.lineTo(-5, -6); mctx.lineTo(-5, 6); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore(); }
    else if (t.wp) icon(t.x, t.y, '📍', '#b44dff', 13); }
  mctx.restore();
  // north and the player
  const nx = R + sa * (R - 9), ny = ch / 2 - ca * (R - 9); mctx.font = 'bold 10px sans-serif'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.lineWidth = 3; mctx.strokeStyle = '#000'; mctx.strokeText('N', nx, ny); mctx.fillStyle = '#ff5050'; mctx.fillText('N', nx, ny);
  mctx.save(); mctx.translate(R, ch / 2); mctx.rotate((G.inCar ? G.inCar.angle : P.angle) + ang);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.moveTo(8, 0); mctx.lineTo(-6, -6); mctx.lineTo(-3, 0); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
}
function renderMinimap() {
  const cw = mini.clientWidth, ch = mini.clientHeight; if (!cw) return;
  if (mini.width !== cw * DPR) { mini.width = cw * DPR; mini.height = ch * DPR; }
  mctx.setTransform(DPR, 0, 0, DPR, 0, 0); mctx.clearRect(0, 0, cw, ch);
  if (R3 && G.player) return renderMinimap3D(cw, ch);
  const mp = G.inside && G.insideDef ? G.insideDef.door : G.player;
  if (R3 && G.player) { const s0 = cw / W, z0 = W / 1500; mctx.fillStyle = '#111'; mctx.fillRect(0, 0, cw, ch); mctx.translate(cw / 2, ch / 2); mctx.rotate(-G.cam.yaw - Math.PI / 2); mctx.scale(z0, z0); mctx.translate(-mp.x * s0, -mp.y * s0); }
  { // draw only the part of the map around the player (scaling the whole big map every frame is very slow)
    const s0 = cw / W, kb = G.miniBase.width / W, c0 = R3 && G.player ? mp : { x: W / 2, y: H / 2 }, Rr = R3 && G.player ? 1150 : Math.max(W, H);
    const x0 = clamp(c0.x - Rr, 0, W), y0 = clamp(c0.y - Rr, 0, H), x1 = clamp(c0.x + Rr, 0, W), y1 = clamp(c0.y + Rr, 0, H);
    if (x1 > x0 && y1 > y0) mctx.drawImage(G.miniBase, x0 * kb, y0 * kb, (x1 - x0) * kb, (y1 - y0) * kb, x0 * s0, y0 * s0, (x1 - x0) * s0, (y1 - y0) * s0);
  }
  const s = cw / W;
  if (G.turf.length && G.world.turfs) { G.world.turfs.forEach((t, b) => { const o = G.turf[b]; if (!o) return; mctx.fillStyle = o === 'cd' ? 'rgba(200,25,34,.38)' : 'rgba(238,241,245,.16)'; if (G.war && G.war.block === b) mctx.fillStyle = 'rgba(255,77,77,' + (0.35 + Math.sin(G.time * 6) * 0.2).toFixed(2) + ')'; mctx.beginPath(); for (const rs of t.p) for (const r of rs) { mctx.moveTo(r[0] * s, r[1] * s); for (let i = 2; i < r.length; i += 2) mctx.lineTo(r[i] * s, r[i + 1] * s); mctx.closePath(); } mctx.fill('evenodd'); }); }
  else if (G.turf.length) { const bs = BLK * s; for (let b = 0; b < 64; b++) { const o = G.turf[b]; if (!o) continue; mctx.fillStyle = o === 'cd' ? 'rgba(200,25,34,.32)' : G.zone.gang.color; mctx.globalAlpha = o === 'cd' ? 1 : 0.2; mctx.fillRect((b % 8) * bs, Math.floor(b / 8) * bs, bs, bs); } mctx.globalAlpha = 1; }
  for (const m of G.markers) { mctx.strokeStyle = m.color; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(m.x * s, m.y * s, m.big ? m.r * s : 4, 0, TAU); mctx.stroke(); if (m.key === 'giver') { mctx.font = 'bold 12px sans-serif'; mctx.fillStyle = '#ffd25a'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('!', m.x * s, m.y * s); } }
  const dot = (x, y, r, c) => { mctx.fillStyle = c; mctx.beginPath(); mctx.arc(x * s, y * s, r, 0, TAU); mctx.fill(); };
  for (const r of G.robots) { if (r.dead || r.kind === 'civ' || r.kind === 'player' || r.riding) continue; dot(r.x, r.y, r.kind === 'boss' ? 4 : r.follow ? 2.6 : 1.8, r.kind === 'boss' ? '#ffd700' : r.gf ? '#ff5fb8' : r.cd ? (r.follow ? '#ffffff' : '#ff8080') : r.paint || '#f44'); }
  for (const d of G.drones) dot(d.x, d.y, 2.2, Math.floor(G.time * 6) % 2 ? '#f33' : '#36f');
  for (const c of G.cars) if (!c.dead && (c.driver === 'cop' || c.driver === 'gang')) { mctx.fillStyle = c.driver === 'cop' ? (Math.floor(G.time * 6) % 2 ? '#f33' : '#36f') : '#000'; mctx.fillRect(c.x * s - 3, c.y * s - 3, 6, 6); if (c.driver === 'gang') { mctx.fillStyle = c.color; mctx.fillRect(c.x * s - 2, c.y * s - 2, 4, 4); } }
  if (G.player) for (const b of G.bolts) if (!b.got && dist(b.x, b.y, G.player.x, G.player.y) < 700) dot(b.x, b.y, 2.2, 'rgba(255,215,0,' + (0.5 + Math.sin(G.time * 5) * 0.4).toFixed(2) + ')');
  mctx.textAlign = 'center'; mctx.textBaseline = 'middle';
  for (const st of G.world.stores) { mctx.font = '9px sans-serif'; mctx.fillStyle = STORES[st.kind].neon; mctx.fillText(st.kind === 'club' ? '♥' : st.kind === 'dispo' ? '✿' : '$', st.x * s, st.y * s); }
  if (G.bounty && !G.bounty.robot.dead) { const b = G.bounty.robot; mctx.font = '13px sans-serif'; mctx.fillStyle = '#ffb000'; mctx.fillText('★', b.x * s, b.y * s); }
  { const dp = G.world.depot; mctx.font = 'bold 12px sans-serif'; mctx.fillStyle = '#7CFC8A'; mctx.fillText('+', dp.x * s, dp.y * s); }
  if (G.inCar) dot(G.inCar.x, G.inCar.y, 0, '#000');
  const hq = G.world.hq; mctx.font = '10px sans-serif'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText(G.liberated ? '✓' : '⚑', hq.x * s, hq.y * s);
  const P = G.player; if (P) {
    mctx.save(); mctx.translate(P.x * s, P.y * s); mctx.rotate(G.inCar ? G.inCar.angle : P.angle);
    mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1; mctx.beginPath(); mctx.moveTo(6, 0); mctx.lineTo(-4, -4); mctx.lineTo(-2, 0); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
    if (!R3) { const { hw, hh } = viewHalf(); mctx.strokeStyle = 'rgba(255,255,255,.4)'; mctx.strokeRect((G.cam.x - hw) * s, (G.cam.y - hh) * s, hw * 2 * s, hh * 2 * s); }
  }
}

// ---------------------------------------------------------------- HUD / UI
const $ = (id) => document.getElementById(id);
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setStyle(id, prop, v) { const key = id + prop; if (hudCache[key] !== v) { hudCache[key] = v; $(id).style[prop] = v; } }
function updateHUD() {
  const P = G.player; if (!P) return;
  setStyle('hp-fill', 'width', clamp(P.hp / P.maxHp, 0, 1) * 100 + '%');
  setText('hp-text', Math.max(0, Math.ceil(P.hp)) + '');
  setStyle('ar-fill', 'width', clamp(G.armor, 0, 100) + '%');
  setStyle('ar-bar', 'opacity', G.armor > 0 ? '1' : '0.35');
  setText('cash', fmtCash(G.cash));
  { const c = save.coin; setText('coin', c ? `${COIN} ${fmtBig(c.mcap)} · ${c.holders.toLocaleString('en-US')} holders` : ''); }
  const st = heatStars(); setText('heat', '★'.repeat(st) + '☆'.repeat(5 - st));
  setStyle('heat', 'color', st ? (Math.floor(G.time * 4) % 2 ? '#ffd25a' : '#ff5050') : 'rgba(255,255,255,.35)');
  const wp = WEAP[G.weapon]; setText('weapon-name', G.inCar ? 'DRIVING' : wp.name.toUpperCase());
  setText('weapon-ammo', G.inCar ? (G.inCar.type.toUpperCase() + ' · ' + Math.round(Math.abs(G.inCar.speed) * 0.12) + ' MPH') : wp.melee ? '∞' : (G.ammo[G.weapon] || 0) + '');
  const z = G.zone; const obj = territoryObjective();
  setText('objective', obj);
  updateMissionBox();
  setStyle('objective', 'borderColor', (G.mission && !G.mission.done) ? '#ffd25a' : G.war || G.attack ? '#ff4d4d' : z.gang.color);
  { const tier = respectTier(), lo = RESPECT_TIERS[tier][0], hi = tier < RESPECT_TIERS.length - 1 ? RESPECT_TIERS[tier + 1][0] : lo + 1; setStyle('rs-fill', 'width', clamp((G.respect - lo) / (hi - lo), 0, 1) * 100 + '%'); setText('rs-text', 'LUV · ' + RESPECT_TIERS[tier][1].toUpperCase()); setText('homies', G.homies.length ? `CREW ${G.homies.length}/${Math.max(homieCap(), G.homies.length)}` : ''); }
  const bossOn = G.boss && !G.boss.dead;
  setStyle('boss-wrap', 'display', bossOn ? 'block' : 'none');
  if (bossOn) { setText('boss-name', G.boss.name); setStyle('boss-fill', 'width', (G.boss.hp / G.boss.maxHp) * 100 + '%'); }
  const nearCar = !G.inCar && !P.dead && nearestEnterableCar();
  const place = placeHere();
  const unlockedHint = R3 && !input.touchMode && !PAD.on && !mouseLocked() && !G.lockFailed ? 'CLICK TO CAPTURE THE MOUSE' : '';
  const hint = unlockedHint ? unlockedHint : PAD.on ? (G.inCar ? 'A — bail · ZR/RT gas · ZL/LT brake · R/RB drive-by · B handbrake' : nearCar ? (nearCar.driver === 'npc' ? 'A — JACK THIS RIDE' : 'A — GET IN') : place ? 'A — ' + placeName(place).toUpperCase() : '') : G.inCar ? (input.touchMode ? '' : 'E — bail · Click — drive-by · H — hop · Space — handbrake') : nearCar ? (input.touchMode ? '' : nearCar.driver === 'npc' ? 'E — JACK THIS RIDE' : 'E — GET IN') : place ? (input.touchMode ? '' : 'B — ' + placeName(place).toUpperCase()) : '';
  setText('hint', hint); setStyle('hint', 'opacity', hint ? '1' : '0');
  const carBtn = $('tb-car');
  const carState = G.inCar ? 'exit' : nearCar ? 'near' : 'none';
  if (hudCache.carBtn !== carState) { hudCache.carBtn = carState; carBtn.textContent = G.inCar ? 'EXIT' : 'CAR'; carBtn.classList.toggle('glow', carState === 'near'); carBtn.classList.toggle('dim', carState === 'none'); carBtn.classList.toggle('hidden', carState === 'none'); }   // only shown when it does something
  if (trayOpen && performance.now() - trayT > 5000) setTray(false);
  const cOn = G.combo >= 2 && G.time - G.comboT < 4;
  setStyle('combo', 'opacity', cOn ? '1' : '0');
  if (cOn) { setText('combo-n', 'x' + G.combo); setText('combo-mul', '$×' + +comboMul().toFixed(2)); setStyle('combo-fill', 'width', Math.max(0, 1 - (G.time - G.comboT) / 4) * 100 + '%'); }
  setText('weapon-nades', 'NADES ' + G.grenades + '  ·  VICES ' + Object.values(G.vices).reduce((a, b) => a + b, 0));
  setText('clock', clockText()); updateStreet();
  const bo = G.bounty && !G.bounty.robot.dead;
  setStyle('bounty', 'display', bo ? 'block' : 'none');
  if (bo) setText('bounty', `★ BOUNTY · ${G.bounty.name} · ${fmtCash(G.bounty.reward)} · ${Math.max(0, Math.ceil(G.bounty.timeLeft))}s`);
  const ps = place && !G.inCar ? placeName(place) : '';
  if (hudCache.shop !== ps) { hudCache.shop = ps; $('tb-shop').classList.toggle('hidden', !ps); $('tb-shop').textContent = ps ? (place && place.kind === 'mission' ? 'TALK TO LUCLANKA' : place && place.kind === 'leave' ? ps.toUpperCase() : 'ENTER ' + ps.replace(/^the /, '').toUpperCase()) : ''; }
  setStyle('tb-dash', 'opacity', G.dashCD > 0 && !G.inCar ? '0.45' : '1');
  setText('tb-dash', G.inCar ? 'HOP' : 'DASH'); setText('tb-homie', G.inCar ? 'RADIO' : 'CREW');
  const B = G.buffs, ic = [];
  if (B.drunk > 0) ic.push('🍺 ' + Math.ceil(B.drunk)); if (B.steady > 0) ic.push('🚬 ' + Math.ceil(B.steady)); if (B.chill > 0) ic.push('🌿 ' + Math.ceil(B.chill)); if (B.hype > 0) ic.push('💸 ' + Math.ceil(B.hype)); if (B.tough > 0) ic.push('🛡 ' + Math.ceil(B.tough));
  setText('buffs', ic.join('   '));
}
let toastT = null;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
let bannerT = null;
function banner(title, sub) {
  $('banner-title').textContent = title; $('banner-sub').textContent = sub || ''; const b = $('banner');
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('show'), 3800);
}
function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }
function setTouchUI(on) { const was = document.body.classList.contains('touch'); document.body.classList.toggle('touch', on); if (was !== on) resize(); }

function togglePause() {
  if (!G.running || G.attract) return;
  if (G.paused) { G.paused = false; hide('screen-pause'); }
  else { G.paused = true; show('screen-pause'); $('btn-sound').textContent = 'Sound: ' + (SFX.muted ? 'Off' : 'On'); $('btn-music').textContent = 'Radio: ' + STATIONS[RADIOX.station].name.split(' ·')[0]; $('btn-sens').textContent = sensLabel(); $('btn-sens').classList.toggle('hidden', input.touchMode); }
}
function openMap() {
  if (G.running && !G.attract) { G.paused = true; writeSave(); }
  hide('screen-pause'); hide('screen-title'); buildMapScreen(); show('screen-map');
}
function buildMapScreen() {
  const list = $('zone-list'); list.innerHTML = '';
  const h = document.createElement('div'); h.className = 'state-head'; h.textContent = 'The $TYLER route'; list.appendChild(h);
  CAMPAIGN.forEach((c, n) => {
    const i = c.zone ? ZONES.findIndex((z) => z.id === c.zone) : -1, z = i >= 0 ? ZONES[i] : null;
    const playable = !!z, lib = z && !!save.liberated[z.id];
    const b = document.createElement('button'); b.className = 'zone-card' + (playable ? '' : ' locked soon') + (lib ? ' lib' : '') + (z && G.running && !G.attract && G.zi === i ? ' current' : '');
    b.style.setProperty('--gc', playable ? '#c81922' : '#777');
    const st = z ? sbStory() : null;
    const extra = z ? ` <em>· ${(save.bolts[z.id] || []).length}/8 golden bolts · ${(save.turf[z.id] || []).filter(Boolean).length} blocks owned${save.coin ? ` · ${COIN} ${fmtBig(save.coin.mcap)}` : ''}</em>` : '';
    b.innerHTML = `<div class="zc-num">${String(n + 1).padStart(2, '0')}</div><div class="zc-body"><div class="zc-name"></div><div class="zc-gang"><i></i><span></span>${extra}</div><div class="zc-blurb"></div></div><div class="zc-status"></div>`;
    b.querySelector('.zc-name').append(c.name + ' ', Object.assign(document.createElement('span'), { textContent: c.short + ' · ' + c.where }));
    b.querySelector('.zc-gang span').textContent = playable ? 'Compton Dynamics vs Boston Dynamics' : 'Chapter ' + (n + 1);
    b.querySelector('.zc-blurb').textContent = c.blurb;
    b.querySelector('.zc-status').textContent = !playable ? 'COMING SOON' : st && st.done ? 'STORY DONE' : lib ? 'LIBERATED' : 'PLAY';
    if (playable) b.onclick = () => { SFX.init(); SFX.resume(); hide('screen-map'); startZone(i); lockMouse(); };
    list.appendChild(b);
  });
  $('map-cash').textContent = fmtCash(G.running && !G.attract ? G.cash : save.cash);
  $('map-progress').textContent = 'Chapter 1 of ' + CAMPAIGN.length + ' playable · South Boston';
}

// ---------------------------------------------------------------- lifecycle
function setupZone(idx, attract) {
  const z = ZONES[idx]; G.zone = z; G.zi = idx; G.attract = attract;
  G.world = buildWorld(z); buildGrid();
  G.robots = []; G.cars = []; G.drones = []; G.bullets = []; G.pickups = []; G.particles = []; G.decals = [];
  G.kills = 0; G.bossSpawned = false; G.boss = null; G.liberated = !!save.liberated[z.id]; G.heat = 0; G.heatT = 0; G.inCar = null;
  G.spawnT = 0; G.rivalT = attract ? 2 : 25; G.deadT = 0; G.hurtFlash = 0;
  G.nades = []; G.corpses = []; G.bolts = []; G.bounty = null; G.bountyT = rand(35, 60); G.combo = 0; G.comboT = -10; G.hitStop = 0; G.dashT = 0; G.dashCD = 0; G.copT = 0; G.gangCarT = rand(20, 35); G.statKills = 0; G.buffs = {};
  G.tod = attract ? 0.86 : [0.38, 0.5, 0.8, 0.45, 0.6, 0.72, 0.42][idx] || 0.4; rollWeather(true);
  const d = G.world.depot;
  G.player = new Robot(d.x, d.y, 'player', { kind: 'player', hp: 100, speed: 185 });
  G.player.angle = -Math.PI / 2;
  if (attract) { G.player.dead = true; }
  else {
    G.cash = save.cash; G.owned = Object.assign({}, save.owned); G.ammo = Object.assign({ pistol: 0, smg: 0, shotgun: 0, rifle: 0, rocket: 0 }, save.ammo); G.grenades = save.grenades; G.vices = Object.assign({}, save.vices);
    applyUpgrades(); G.armor = 25 * save.upg.armor; G.weapon = G.owned.pistol && G.ammo.pistol > 0 ? 'pistol' : 'fists'; G.player.weapon = G.weapon;
    G.robots.push(G.player);
  }
  G.cam.x = attract ? 1600 : d.x; G.cam.y = attract ? 1600 : d.y; G.cam.zoom = computeZoom(); G.time = 0;
  // parked cars
  for (const pk of G.world.parking) for (const s of pk.spots) if (Math.random() < 0.4) G.cars.push(new Car(s.x, s.y, s.a + (Math.random() < 0.5 ? 0 : Math.PI), { parked: true }));
  // a getaway car at the depot
  if (!attract) G.cars.push(new Car(d.x + 70, d.y + 10, -Math.PI / 2, { parked: true, t: CAR_TYPES[0], color: '#2c6fbb' }));
  for (let i = 0; i < 8; i++) spawnTraffic(true);
  for (let i = 0; i < 10; i++) { const p = randomRoadPoint(G.world.city || !!G.world.real); if (freeAt(p.x, p.y, 14) && dist(p.x, p.y, d.x, d.y) > 200) spawnCiv(p.x, p.y); }
  // initial gang crews spread out away from depot
  if (!G.liberated || attract) {
    for (let i = 0; i < (attract ? 5 : 4); i++) {
      for (let k = 0; k < 20; k++) {
        const p = randomRoadPoint(false);
        if (dist(p.x, p.y, d.x, d.y) > 700) { spawnGangGroup(z.id, p, randi(2, 3)); break; }
      }
    }
  }
  G.respect = save.respect || 0; initTurf(); if (!attract && turfOn() && !G.liberated && turfCounts().owned >= turfNeeded()) spawnBoss(); G.war = null; G.attack = null; G.attackT = rand(120, 200); G.incomeT = 60; G.provoke = null; G.homies = []; G.mission = null; G.missionCD = attract ? 1e9 : 4; G.cine = null; G.markers = []; G.gf = null; G.tyler = null; G.cineQ = []; G.storyQ = []; G.dialog = null; G.afterStory = []; hide('story'); document.body.classList.remove('story-open'); G.derek = null; G.derekBar = null; G.inside = null; G.insideDef = null; if (!attract) { spawnGF(); if (G.zone.id === 'southie') { spawnDerek(); spawnTavernNPCs(); southieOpening(); } }
  if (!attract && turfOn()) { const dep = blockAt(d.x, d.y), owned = []; G.turf.forEach((t, b) => { if (t === 'cd' && b !== dep) owned.push(b); }); for (let i = 0; i < Math.min(4, owned.length); i++) { const p = freePointInBlock(pick(owned)); if (p) spawnCD(p.x, p.y); } }
  if (!attract) placeBolts();
  if (!attract && G.world.hq && G.world.hq.real && !G.liberated) {
    const hq = G.world.hq;
    for (let i = 0; i < 4; i++) { const a = hq.a + (i - 1.5) * 0.55, x = hq.x + Math.cos(a) * 70 - Math.sin(hq.a) * (i - 1.5) * 60, y = hq.y + Math.sin(a) * 70 + Math.cos(hq.a) * (i - 1.5) * 60; const p = openSpotNear(x, y, 16);
      const r = spawnGangMember(G.zone.id, p.x, p.y); r.hqGuard = true; r.homeX = p.x; r.homeY = p.y; r.angle = hq.a; r.weapon = i % 2 ? 'smg' : 'pistol'; }
  }
  for (const st of G.world.stores) if (st.stages) st.dancers = st.stages.map(([x, y], i) => { const d = new Robot(x, y, 'civ', { kind: 'civ', paint: ['#ff4fd8', '#b35cff', '#e8b923'][i % 3] }); d.ph = i * 2.1; return d; });
  buildMinimap();
  G.cam.yaw = Math.PI / 2; G.cam.pitch = 0.1;
  if (R3) R3.buildZone();
  SFX.setMood(idx, 0);
}
function startZone(idx) {
  if (REAL_WANTED && !REAL && !REAL_OFF && R3 && ZONES[idx].id === 'southie') { toast('Loading South Boston…'); REAL_P.then((d) => { if (!d) REAL_OFF = true; startZone(idx); }); return; }
  setupZone(idx, false);
  G.running = true; G.paused = false;
  hide('screen-title'); hide('screen-map'); hide('screen-pause'); hide('screen-dead'); show('hud');
  startRadio();
  const z = G.zone;
  const story = storyBusy();   // story box up: hold the zone intro until it closes, and let the mission box do the explaining
  afterStory(() => {
    if (!story) banner(z.name.toUpperCase(), (z.state === 'MA' ? 'Massachusetts' : 'New Hampshire') + ' · ' + z.gang.name + ' turf');
    setTimeout(() => { if (G.gf && G.running) say(G.gf, pick(GF_LINES.arrive), 3.5); }, 4500);
    if (story) return;
    if (G.liberated) setTimeout(() => toast('This turf is already liberated. Rival crews still roll through.'), 1200);
    else if (G.bossSpawned) setTimeout(() => toast(`${z.boss.name} is holed up at the ${z.gang.name} HQ. Take them down.`), 1200);
    else setTimeout(() => toast(turfOn() ? `Take over half of ${z.short}'s blocks to draw out ${z.boss.name}. Scrap 3 ${z.gang.name} on a block to start a war.` : `Scrap ${z.kills} ${z.gang.name} to draw out ${z.boss.name}.`), 1200);
  });
  writeSave();
}
function startAttract() {
  setupZone(Math.min(save.unlocked - 1, ZONES.length - 1), true);
  G.running = true; G.paused = false; hide('hud');
}
function playerDied() {
  const P = G.player; P.dead = true;
  if (G.inCar) { G.inCar.driver = null; G.inCar = null; }
  SFX.death(); G.deadT = 3;
  const lost = Math.floor(G.cash * 0.1); G.cash -= lost;
  $('dead-sub').textContent = lost > 0 ? `Repair bill: ${fmtCash(lost)}` : 'Rebooting at the repair depot...';
  show('screen-dead');
}
function respawn() {
  const P = G.player, d = G.world.depot;
  P.dead = false; P.hp = P.maxHp; P.x = d.x; P.y = d.y; P.vx = P.vy = 0; G.armor = 25 * save.upg.armor; G.heat = 0; G.combo = 0; G.buffs = {};
  for (const dr of G.drones) dr.leave = true;
  for (const r of G.robots) { if (r.target === P) { r.target = null; r.alert = 0; r.lastX = null; } r.hurtBy = r.hurtBy === P ? null : r.hurtBy; }
  for (const k of ['pistol', 'smg', 'shotgun', 'rifle', 'rocket']) G.ammo[k] = Math.floor((G.ammo[k] || 0) * 0.75);
  if (G.ammo.pistol < 24 && G.owned.pistol) G.ammo.pistol = 24;
  if (!G.robots.includes(P)) G.robots.push(P);
  autoSwitch(); if (G.owned.pistol && G.ammo.pistol > 0) { G.weapon = 'pistol'; P.weapon = 'pistol'; }
  hide('screen-dead'); writeSave();
}

// ---------------------------------------------------------------- flavor
const YT_DEFAULT_LIST = 'PLgtFJ5i1fDDfDJLRbngoRNdFDRTt0pEqu';
const STATIONS_OLD = [{ name: 'G-FUNK 92.0', dj: ['Rollin\' on chrome, New England', 'Whistle lead, low ride, you know the vibe', 'This one goes out to every R1 on Broadway'] }, { name: 'WCLK 101.7 BOOM BAP', dj: ['Dusty drums for dusty robots', 'Wicked raw, all day', 'Straight outta Worcester, baby'] }, { name: 'GRANITE FM SYNTHWAVE', dj: ['Live free, drive fast', 'Neon over the Merrimack tonight', 'Synths colder than Mount Washington'] }, { name: 'RADIO OFF', dj: ['Just the engine and your thoughts'] }];
const STATIONS = [
  { name: 'RUTHLESS RADIO · Eazy-E', dj: ['Straight outta the speakers', 'Compton to Southie, no commercials', 'Real music only in this ride'] },
  { name: 'MY MUSIC · your files', dj: ['Your tracks, your city', 'Press R to skip'] },
  { name: 'RADIO OFF', dj: ['Just the engine and your thoughts'] },
];
const RADIOX = { yt: null, ytReady: false, ytFailed: false, ytList: null, local: null, files: [], idx: 0, station: 0, started: false };
function ytListId() { try { return localStorage.getItem('cta_yt_list') || YT_DEFAULT_LIST; } catch (e) { return YT_DEFAULT_LIST; } }
function ensureYT(cb) {
  if (window.YT && window.YT.Player) return cb();
  const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (prev) prev(); cb(); };
  if (!document.getElementById('yt-api')) { const sc = document.createElement('script'); sc.id = 'yt-api'; sc.src = 'https://www.youtube.com/iframe_api'; sc.onerror = () => { RADIOX.ytFailed = true; radioFallback('YouTube is blocked here'); }; document.head.appendChild(sc); setTimeout(() => { if (!RADIOX.ytReady && !RADIOX.ytFailed && RADIOX.station === 0) { RADIOX.ytFailed = true; radioFallback('YouTube did not load'); } }, 9000); }
}
function radioFallback(why) { show('yt-wrap'); $('yt-wrap').classList.add('mini'); setText('yt-title', 'RUTHLESS RADIO · offline'); SFX.setStation(0); SFX.setMusic(true); toast(`📻 ${why} — falling back to the in-game station. Paste a playlist in Pause → Radio playlist.`); }
function startYT() {
  show('yt-wrap'); $('yt-wrap').classList.remove('mini'); setText('yt-title', 'RUTHLESS RADIO · Eazy-E');
  SFX.setMusic(false);
  ensureYT(() => {
    const list = ytListId();
    if (RADIOX.yt && RADIOX.ytList === list) { try { RADIOX.yt.playVideo(); } catch (e) {} return; }
    if (RADIOX.yt) { try { RADIOX.yt.destroy(); } catch (e) {} RADIOX.yt = null; const d = document.createElement('div'); d.id = 'yt'; $('yt-wrap').insertBefore(d, $('yt-wrap').firstChild); }
    RADIOX.ytList = list;
    RADIOX.yt = new YT.Player('yt', { width: 236, height: 200, playerVars: { listType: 'playlist', list, autoplay: 1, playsinline: 1, controls: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
      events: {
        onReady: (e) => { RADIOX.ytReady = true; try { e.target.setShuffle(true); e.target.setLoop(true); e.target.setVolume(70); e.target.playVideo(); } catch (er) {} },
        onError: () => { try { RADIOX.yt.nextVideo(); } catch (e) {} },
        onStateChange: (e) => { if (e.data === 1) { try { const d = e.target.getVideoData(); if (d && d.title) setText('yt-title', '♪ ' + d.title.slice(0, 44)); } catch (er) {} } },
      } });
  });
}
function stopYT() { if (RADIOX.yt) { try { RADIOX.yt.pauseVideo(); } catch (e) {} } }
function localPick() {
  let inp = $('music-files'); if (!inp) { inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*'; inp.multiple = true; inp.id = 'music-files'; inp.style.display = 'none'; document.body.appendChild(inp); inp.addEventListener('change', () => { RADIOX.files = [...inp.files]; RADIOX.idx = 0; if (RADIOX.files.length) { toast(`🎵 ${RADIOX.files.length} track${RADIOX.files.length === 1 ? '' : 's'} loaded`); localPlay(); } }); }
  inp.click();
}
function localPlay() {
  if (!RADIOX.files.length) return localPick();
  if (!RADIOX.local) { RADIOX.local = new Audio(); RADIOX.local.addEventListener('ended', () => { RADIOX.idx = (RADIOX.idx + 1) % RADIOX.files.length; localPlay(); }); }
  const f = RADIOX.files[RADIOX.idx % RADIOX.files.length];
  if (RADIOX.local.src) URL.revokeObjectURL(RADIOX.local.src);
  RADIOX.local.src = URL.createObjectURL(f); RADIOX.local.volume = 0.7; RADIOX.local.play().catch(() => {});
  show('yt-wrap'); $('yt-wrap').classList.add('mini'); setText('yt-title', '♪ ' + f.name.replace(/\.[^.]+$/, '').slice(0, 44));
}
function localStop() { if (RADIOX.local) RADIOX.local.pause(); }
function radioPill(on) { $('yt-pill').classList.toggle('hidden', !on); if (on) hide('yt-wrap'); }
function applyStation(i, viaUser) {
  RADIOX.station = i; save.station = i; radioPill(false);
  if (i === 0) { localStop(); if (RADIOX.ytFailed) radioFallback('YouTube unavailable'); else if (input.touchMode && !viaUser) { stopYT(); SFX.setMusic(false); radioPill(true); } else startYT(); }   // phones: wait for a tap (keeps the HUD clear, and the tap lets audio start)
  else if (i === 1) { stopYT(); SFX.setMusic(false); if (viaUser || RADIOX.files.length) localPlay(); else { show('yt-wrap'); $('yt-wrap').classList.add('mini'); setText('yt-title', 'MY MUSIC · press R to pick files'); } }
  else { stopYT(); localStop(); SFX.setMusic(false); hide('yt-wrap'); }
}
function radio(dir = 1) {
  if (RADIOX.station === 1 && RADIOX.files.length > 1 && dir === 1 && G.inCar) { RADIOX.idx = (RADIOX.idx + 1) % RADIOX.files.length; localPlay(); toast('⏭ next track'); SFX.click(); return; }
  const i = ((RADIOX.station + dir) % STATIONS.length + STATIONS.length) % STATIONS.length;
  applyStation(i, true); const st = STATIONS[i]; toast(`📻 ${st.name} — ${pick(st.dj)}`); SFX.click();
}
function startRadio() { if (RADIOX.started) return; RADIOX.started = true; applyStation(Math.min(2, save.station || 0), false); }
function setRadioPlaylist() {
  const cur = ytListId(); const v = prompt('Paste a YouTube playlist (or video) URL for Ruthless Radio:', 'https://www.youtube.com/playlist?list=' + cur); if (!v) return;
  const m = v.match(/[?&]list=([A-Za-z0-9_-]+)/); if (!m) { toast('That link has no playlist id (needs list=...)'); return; }
  try { localStorage.setItem('cta_yt_list', m[1]); } catch (e) {}
  RADIOX.ytFailed = false; if (RADIOX.station === 0) startYT(); toast('📻 Playlist saved');
}
const RADIO = ['📻 WCLK 101.7 — Wicked Hits, all clank all day', '📻 WRST 88.1 — Rust Rock', '📻 Granite FM — Live Free or Dial', '📻 WSRV 94.5 — Smooth Servos', '📻 G-FUNK 92.0 — Rollin\' on chrome', '📻 AM 1260 — "Robots still can\'t hit a curveball"'];
const BOUNTY_NAMES = ['Joey Gears', 'Mikey Flywheel', 'Deb the Drill', 'Paulie Pistons', 'Nana Nanometer', 'Chowdah Charlie', 'Ricky Rust', 'Tommy Two-Bolts', 'Sal the Socket', 'Dot Matrix', 'Kevin from Quincy', "Sully's Cousin Sully"];
const DANCER_LINES = ['Make it rain, Tommy!', 'Nice chain, baby!', "Tips keep the servos spinnin'", 'Best club in New England!', 'Ooh, red and gold!'];
function comboMul() { return Math.min(3, 1 + 0.25 * (G.combo - 1)); }
function comboAnnounce() {
  const m = { 3: ['WICKED!', '#ffd25a'], 5: ['WICKED PISSAH!', '#ff8a1f'], 8: ['SCRAPTACULAR!', '#ff4d6d'], 12: ['UNSTOPPABLE CLANKER!', '#b35cff'], 20: ['NEW ENGLAND NIGHTMARE', '#43e0ff'] }[G.combo];
  if (m) { announce(m[0], m[1]); SFX.fanfare(); }
}
function dmgNum(r) {
  const v = Math.round(r.dmgAcc); r.dmgAcc = 0; r.dmgEmit = G.time; if (v < 1) return;
  addP({ t: 'dmg', x: r.x + rand(-8, 8), y: r.y, h: 70 * r.scale, vx: rand(-25, 25), vy: 0, vh: 60, life: 0.7, max: 0.7, text: String(v), color: v >= 40 ? '#ffd25a' : '#ffffff', big: v >= 40 });
}
function announce(text, color) { const a = $('announce'); a.textContent = text; a.style.color = color || '#ffd25a'; a.classList.remove('show'); void a.offsetWidth; a.classList.add('show'); }
function applyUpgrades() {
  const u = save.upg; G.dmgMul = 1 + 0.15 * u.dmg; G.spdMul = 1 + 0.08 * u.speed;
  if (G.player) { const old = G.player.maxHp; G.player.maxHp = 100 + 25 * u.hp; G.player.hp = Math.min(G.player.maxHp, G.player.hp + (G.player.maxHp - old)); }
}
function inRect(x, y, r) { return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; }
function depotHere() { const P = G.player; return !!(P && !P.dead && !G.attract && inRect(P.x, P.y, G.world.depot.rect)); }
function placeHere() {
  const P = G.player; if (!P || P.dead || G.attract || G.inCar) return null;
  for (const def of G.world.interiors || []) {
    if (!G.inside && dist(P.x, P.y, def.door.x, def.door.y) < (def.kind === 'hq' ? 75 : 55)) return { kind: 'enter', def, name: def.title };
    if (G.inside === def.room && dist(P.x, P.y, def.inDoor.x, def.inDoor.y) < 55) return { kind: 'leave', name: def.kind === 'hq' ? 'Leave the HQ' : 'Leave the Tavern' };
  }
  if (depotHere()) return { kind: 'depot' };
  for (const s of G.world.stores) if (inRect(P.x, P.y, s.rect)) return s;
  if (missionAvailable() && (dist(P.x, P.y, G.gf.x, G.gf.y) < 95 || (G.tyler && !G.tyler.dead && dist(P.x, P.y, G.tyler.x, G.tyler.y) < 95))) return { kind: 'mission' };
  return null;
}
function placeName(pl) { return pl.kind === 'depot' ? 'Repair Depot' : pl.kind === 'mission' ? 'Luclanka' : pl.name || STORES[pl.kind].name; }
function hop() { const c = G.inCar; if (!c || c.hop || c.type === 'bike') return; c.hopV = c.type === 'lowrider' ? 480 : 360; SFX.hydraulic(); }
// ---------------------------------------------------------------- weapon wheel
function openWheel() {
  if (G.wheel || !G.player || G.player.dead || G.attract) return;
  const items = WEAP_ORDER.filter((k) => G.owned[k] && (k === 'fists' || (G.ammo[k] || 0) > 0 || true)).filter((k) => G.owned[k]);
  G.wheel = { items, sel: Math.max(0, items.indexOf(G.weapon)), cx: 0, cy: 0, t: 0 }; SFX.click();
}
function wheelPick(dx, dy) {
  const w = G.wheel; if (!w) return; const d = Math.hypot(dx, dy); if (d < 18) return;
  const a = Math.atan2(dy, dx), n = w.items.length; let i = Math.round(((a + Math.PI / 2) / TAU) * n); i = ((i % n) + n) % n; w.sel = i;
}
function closeWheel(apply) {
  const w = G.wheel; if (!w) return; G.wheel = null;
  if (!apply) return; const k = w.items[w.sel]; if (!k) return;
  if (k !== 'fists' && !(G.ammo[k] > 0)) { toast(`No ${WEAP[k].name} ammo. Hit the Repair Depot.`); SFX.click(); return; }
  G.weapon = k; G.player.weapon = k; SFX.click();
}
function drawWheel() {
  const w = G.wheel; if (!w) return;
  const cx = SW / 2, cy = SH / 2, R0 = Math.min(SW, SH) * 0.16, R1 = Math.min(SW, SH) * 0.33, n = w.items.length;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, SW, SH);
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + (i - 0.5) * (TAU / n) + 0.03, a1 = a0 + TAU / n - 0.06, seld = i === w.sel, k = w.items[i], wp = WEAP[k], ammo = k === 'fists' ? '∞' : (G.ammo[k] || 0);
    ctx.beginPath(); ctx.arc(cx, cy, R1, a0, a1); ctx.arc(cx, cy, R0, a1, a0, true); ctx.closePath();
    ctx.fillStyle = seld ? 'rgba(232,185,35,.85)' : 'rgba(20,20,24,.85)'; ctx.fill(); ctx.strokeStyle = seld ? '#fff' : 'rgba(232,185,35,.4)'; ctx.lineWidth = 2; ctx.stroke();
    const am = (a0 + a1) / 2, rm = (R0 + R1) / 2, tx = cx + Math.cos(am) * rm, ty = cy + Math.sin(am) * rm;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${seld ? 22 : 17}px "Pirata One", serif`; ctx.fillStyle = seld ? '#140c00' : ammo === 0 ? 'rgba(255,255,255,.35)' : '#f4f1ea'; ctx.fillText(wp.name.toUpperCase(), tx, ty - 9);
    ctx.font = '800 13px Rubik, sans-serif'; ctx.fillStyle = seld ? '#3a2a00' : 'rgba(255,255,255,.6)'; ctx.fillText(ammo === 0 && k !== 'fists' ? 'NO AMMO' : String(ammo), tx, ty + 12);
  }
  ctx.font = `${Math.round(R0 * 0.28)}px "Pirata One", serif`; ctx.fillStyle = '#e8b923'; ctx.fillText(WEAP[w.items[w.sel]].name.toUpperCase(), cx, cy - 6);
  ctx.font = '600 11px Rubik, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText(input.touchMode ? 'TAP TO SELECT' : 'RELEASE TAB', cx, cy + 14);
}

// ---------------------------------------------------------------- grenades & rockets
function throwGrenade() {
  const P = G.player; if (!P || P.dead || G.inCar || G.attract) return;
  if (G.grenades <= 0) { SFX.click(); toast('Out of grenades — restock at the Repair Depot'); return; }
  G.grenades--;
  const d = clamp(G.throwDist || 280, 80, 380);
  const dx = Math.cos(P.angle) * d, dy = Math.sin(P.angle) * d;
  const k = 2.2 / (1 - Math.exp(-2.2 * 1.25));
  G.nades.push({ x: P.x + Math.cos(P.angle) * 18, y: P.y + Math.sin(P.angle) * 18, vx: dx * k, vy: dy * k, z: 40, vz: 260, fuse: 1.25, spin: 0 });
  P.punch = 0.18; SFX.whoosh(1);
}
function updateNades(dt) {
  for (const n of G.nades) {
    n.fuse -= dt; n.spin += dt * 12;
    const dr = Math.exp(-2.2 * dt); n.vx *= dr; n.vy *= dr;
    const ix = n.x + n.vx * dt, iy = n.y + n.vy * dt; n.x = ix; n.y = iy;
    if (collideWorld(n, 5)) { if (Math.abs(n.x - ix) > Math.abs(n.y - iy)) n.vx *= -0.5; else n.vy *= -0.5; SFX.bounce(svol(n.x, n.y)); }
    n.vz -= 800 * dt; n.z += n.vz * dt;
    if (n.z < 0) { n.z = 0; if (Math.abs(n.vz) > 60) { n.vz = -n.vz * 0.4; SFX.bounce(svol(n.x, n.y) * 0.6); } else n.vz = 0; }
    if (n.fuse <= 0) { n.done = true; explode(n.x, n.y, 130, 100 * G.dmgMul, G.player); }
  }
  G.nades = G.nades.filter((n) => !n.done);
}
function drawNade(n) {
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(n.x + 2, n.y + 3, 6, 4, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(n.x, n.y - n.z * 0.4); ctx.rotate(n.spin);
  ctx.fillStyle = '#3d4a2a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.fillStyle = '#888'; ctx.fillRect(-2, -8, 4, 4);
  if (Math.floor(n.fuse * 8) % 2) { ctx.fillStyle = '#ff3030'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function drawRocket(b) {
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-16 - Math.random() * 8, 0); ctx.lineTo(-8, 3); ctx.fill();
  ctx.fillStyle = '#56663a'; ctx.fillRect(-8, -3, 14, 6); ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(6, -3); ctx.lineTo(11, 0); ctx.lineTo(6, 3); ctx.fill();
  ctx.restore();
}
function drawBolt(b) {
  const pulse = 0.5 + Math.sin(G.time * 4 + b.i) * 0.5;
  ctx.save(); ctx.translate(b.x, b.y - 3 - pulse * 3); ctx.rotate(G.time * 1.5);
  ctx.fillStyle = '#ffd700'; ctx.strokeStyle = '#8a6d00'; ctx.lineWidth = 2; ctx.beginPath();
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#8a6d00'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill(); ctx.restore();
}
function animateDancers() {
  for (const st of G.world.stores) if (st.dancers) st.dancers.forEach((d, i) => {
    const [sx, sy] = st.stages[i], a = G.time * 1.4 + d.ph;
    d.x = sx + Math.cos(a) * 15; d.y = sy + Math.sin(a) * 15; d.angle = a + Math.PI + Math.sin(G.time * 3 + d.ph) * 0.7;
    d.moving = true; d.walk = G.time * 7 + d.ph; d.punch = Math.sin(G.time * 4 + d.ph) > 0.85 ? 0.12 : 0; d.sayT -= 1 / 60;
  });
}
function drawDancers(vis) {
  for (const st of G.world.stores) if (st.dancers) for (const d of st.dancers) if (vis(d.x, d.y, 30)) drawRobot(d);
}

// ---------------------------------------------------------------- corpses (3D death falls)
function updateCorpses(dt) {
  for (const c of G.corpses) {
    c.t += dt; const r = c.robot; r.flash -= dt;
    if (c.t < 0.6) { r.x += c.vx * dt; r.y += c.vy * dt; collideWorld(r, r.rad); c.vx *= Math.exp(-4 * dt); c.vy *= Math.exp(-4 * dt); }
    if (c.t > 0.3 && !c.bounce) { c.bounce = 1; if (!offscreen(r.x, r.y)) { SFX.punch(svol(r.x, r.y) * 0.4); sparks(r.x, r.y, 3, '#ddd', 90); } }
  }
  G.corpses = G.corpses.filter((c) => c.t < c.life);
}
// ---------------------------------------------------------------- police
function spawnCopCar() {
  const P = G.player;
  for (let k = 0; k < 30; k++) {
    const p = randomRoadPoint(false), d = dist(p.x, p.y, P.x, P.y);
    if (d < 700 || d > 1300 || !offscreen(p.x, p.y, 100) || !freeAt(p.x, p.y, 20)) continue;
    const car = new Car(p.x, p.y, Math.atan2(P.y - p.y, P.x - p.x), { t: CAR_TYPES[0], color: '#f4f6f8', driver: 'cop' });
    car.cop = true; car.hp = car.maxHp = 230; car.crewN = 2; car.speed = 150; G.cars.push(car); return car;
  }
  return null;
}
function spawnCopBot(x, y) {
  const st = heatStars(), diff = G.zone.difficulty;
  const r = new Robot(x, y, 'police', { kind: 'gang', hp: 60 + diff * 6, weapon: st >= 4 ? pick(['smg', 'shotgun', 'pistol']) : 'pistol', speed: 155, paint: '#2c6fbb' });
  r.cop = true; r.alert = 6; r.lines = ['Freeze, clanker!', 'Hands where my sensors can see em!', 'You have the right to remain scrap', 'Pull ovah!', 'State Patrol! Drop it!'];
  if (Math.random() < 0.5) say(r, pick(r.lines));
  G.robots.push(r); return r;
}
function updatePolice(dt) {
  if (G.attract) return;
  const P = G.player, st = heatStars();
  const cops = G.cars.filter((c) => c.driver === 'cop');
  if (st === 0 || !P || P.dead) { for (const c of cops) { c.driver = 'npc'; c.next = -1; } return; }
  const want = st >= 3 ? Math.min(3, st - 2) : 0;
  G.copT -= dt;
  if (cops.length < want && G.copT <= 0) { G.copT = 4; if (spawnCopCar()) SFX.siren(0.8); }
}
function aiChase(c, dt, unload) {
  const P = G.player;
  if (!P || P.dead) { c.driver = 'npc'; c.next = -1; return; }
  const pc = G.inCar;
  const tx = P.x + (pc ? Math.cos(pc.angle) * pc.speed * 0.5 : 0), ty = P.y + (pc ? Math.sin(pc.angle) * pc.speed * 0.5 : 0);
  const d = dist(c.x, c.y, P.x, P.y), desired = Math.atan2(ty - c.y, tx - c.x), diff = angDiff(c.angle, desired);
  const moved = dist(c.x, c.y, c.lx === undefined ? c.x : c.lx, c.ly === undefined ? c.y : c.ly); c.lx = c.x; c.ly = c.y;
  if (moved < 40 * dt && !(c.revT > 0) && d > 220) c.stuckT = (c.stuckT || 0) + dt; else c.stuckT = 0;
  if (c.stuckT > 0.8) { c.revT = 0.9; c.stuckT = 0; }
  if (c.revT > 0) { c.revT -= dt; c.speed += (-220 - c.speed) * Math.min(1, dt * 4); c.angle -= Math.sign(diff || 1) * 2.2 * dt; c.brake = false; }
  else {
    const target = pc ? 520 : d < 380 ? 90 : 380;
    c.brake = c.speed > target + 20;
    c.speed += clamp(target - c.speed, -520 * dt, 320 * dt);
    c.angle += clamp(diff * 3, -2.6, 2.6) * dt * clamp(c.speed / 150, -1, 1);
  }
  const pStill = !pc || Math.abs(pc.speed) < 60;
  if (c.crewN > 0 && d < 300 && pStill && Math.abs(c.speed) < 120) unload(c);
}
function aiCop(c, dt) {
  aiChase(c, dt, (car) => {
    const n = car.crewN; car.crewN = 0; car.driver = null; car.speed *= 0.3;
    for (let i = 0; i < n; i++) { const a = car.angle + (i ? 1 : -1) * Math.PI / 2; const r = spawnCopBot(car.x + Math.cos(a) * 34, car.y + Math.sin(a) * 34); collideWorld(r, r.rad); }
  });
}
function spawnGangCar(teamId) {
  const car = spawnTraffic(false); if (!car) return null;
  const z = gangOf(teamId); car.driver = 'gang'; car.crew = teamId; car.crewN = randi(2, 3); car.color = z.gang.color; car.hp = car.maxHp = Math.round(car.maxHp * 1.3);
  return car;
}
function aiGangCar(c, dt, w) {
  const P = G.player;
  if (!P || P.dead || G.attract || dist(c.x, c.y, P.x, P.y) > 800) { aiCar(c, dt, w); return; }
  if (!c.announced) { c.announced = true; toast(`${gangOf(c.crew).gang.name} rolling up!`); SFX.horn(svol(c.x, c.y)); }
  aiChase(c, dt, (car) => {
    const n = car.crewN + 1; car.crewN = 0; car.driver = null; car.speed *= 0.3;
    for (let i = 0; i < n; i++) {
      const a = car.angle + (i % 2 ? 1 : -1) * Math.PI / 2 + (i > 1 ? 0.6 : 0);
      const r = spawnGangMember(car.crew, car.x + Math.cos(a) * 36, car.y + Math.sin(a) * 36); collideWorld(r, r.rad);
      r.alert = 8; r.target = P; r.react = 0.4; if (i === 0 && r.lines) say(r, pick(r.lines));
    }
  });
}

// ---------------------------------------------------------------- bounties & bolts
function updateBounty(dt) {
  if (G.attract || !G.player) return;
  if (G.bounty) {
    if (G.bounty.done || G.bounty.robot.dead) { if (!G.bounty.done) bountyDone(false); G.bounty = null; G.bountyT = rand(45, 75); return; }
    G.bounty.timeLeft -= dt;
    if (G.bounty.timeLeft <= 0) { G.bounty.robot.dead = true; toast(`${G.bounty.name} got away.`); G.bounty = null; G.bountyT = rand(45, 75); }
    return;
  }
  if ((G.boss && !G.boss.dead) || G.player.dead) return;
  G.bountyT -= dt; if (G.bountyT > 0) return;
  const p = findSpawn(700, 1250, false, 22); if (!p) { G.bountyT = 5; return; }
  const z = G.zone, team = G.liberated ? pick(ZONES.filter((o) => o.id !== z.id)).id : z.id;
  const r = spawnGangMember(team, p.x, p.y);
  r.heavy = true; r.scale = 1.3; r.maxHp = r.hp = (60 + z.difficulty * 10) * 3; r.speed = 120; r.bounty = true; r.name = pick(BOUNTY_NAMES);
  if (r.weapon === 'fists' || r.weapon === 'pistol') r.weapon = 'shotgun';
  spawnGangGroup(team, p, 2);
  const reward = 250 + z.difficulty * 60;
  G.bounty = { robot: r, name: r.name, reward, timeLeft: 120, done: false };
  announce('BOUNTY POSTED', '#ffb000'); toast(`Scrap ${r.name} (${gangOf(team).gang.name}) for ${fmtCash(reward)}. Follow the ★`);
}
function bountyDone(byPlayer) {
  const b = G.bounty; if (!b || b.done) return; b.done = true;
  if (byPlayer) { G.cash += b.reward; floatText(b.robot.x, b.robot.y - 30, '+' + fmtCash(b.reward), '#ffb000'); announce('BOUNTY COLLECTED', '#ffb000'); SFX.cash(); }
  else toast(`Somebody else scrapped ${b.name}. No payout.`);
}
function placeBolts() {
  const z = G.zone, w = G.world, R = rng(hashStr(z.id) + 99), got = save.bolts[z.id] || [];
  G.bolts = [];
  for (let tries = 0; tries < 2500 && G.bolts.length < 8; tries++) {
    const x = 80 + R() * (W - 160), y = 80 + R() * (H - 160);
    if (!freeAt(x, y, 18)) continue;
    let near = 1e9; for (const e of w.edges) { const a = w.nodes[e.a], b = w.nodes[e.b]; near = Math.min(near, distToSeg(x, y, a.x, a.y, b.x, b.y)); }
    if (near < HALF + 40) continue;
    if (G.bolts.some((b) => dist(b.x, b.y, x, y) < 600) || dist(x, y, w.depot.x, w.depot.y) < 300) continue;
    const i = G.bolts.length; G.bolts.push({ x, y, i, got: got.includes(i) });
  }
}

// ---------------------------------------------------------------- vices, buffs, club
const VICES = {
  beer: { name: 'Pahk Lager', icon: '🍺' }, liquor: { name: 'Olde Gold 40', icon: '🥃' },
  cigs: { name: 'Clankers Menthol', icon: '🚬' }, weed: { name: 'Mass Haze', icon: '🌿' },
};
function useVice(k) {
  const P = G.player; if (!P || P.dead || G.attract) return;
  if (!(G.vices[k] > 0)) { SFX.click(); toast(`No ${VICES[k].name} left — hit ${k === 'weed' ? 'the Dispensary' : 'the Packie'}`); return; }
  G.vices[k]--; const b = G.buffs;
  if (k === 'beer') { P.hp = Math.min(P.maxHp, P.hp + 15); b.drunk = Math.min(70, (b.drunk || 0) + 22); b.brawl = Math.max(b.brawl || 0, 30); say(P, pick(['*crack* *glug*', 'Wicked refreshing', 'Pahk Lager hits different'])); SFX.glug(); toast('🍺 +15 HP · fists hit 70% harder for 30s'); }
  else if (k === 'liquor') { P.hp = Math.min(P.maxHp, P.hp + 25); b.drunk = Math.min(70, (b.drunk || 0) + 40); b.brawl = Math.max(b.brawl || 0, 40); b.tough = Math.max(b.tough || 0, 40); say(P, pick(['*glug glug glug*', 'Top shelf coolant', 'Ooh that burns the wiring'])); SFX.glug(); toast('🥃 +25 HP · take 25% less damage · hard punches · very wobbly'); }
  else if (k === 'cigs') { P.hp = Math.max(1, P.hp - 3); b.steady = Math.max(b.steady || 0, 45); say(P, pick(['*puff*', '*cough* ...smooth', 'Calms the servos'])); SFX.puff(); toast('🚬 Steady aim for 45s (−60% spread)'); }
  else if (k === 'weed') { b.chill = Math.max(b.chill || 0, 45); say(P, pick(['Duuude...', 'Mass Haze, wicked smooth', 'Is the sky... chrome?', 'I could go for some chowdah'])); SFX.puff(); toast('🌿 Chill: +3 HP/s and heat fades 3× faster for 45s'); }
  for (let i = 0; i < 6; i++) smoke(P.x, P.y, 1, k === 'weed' ? 'rgba(150,220,160,' : 'rgba(200,200,200,', 8);
  updateViceMenu(); writeSave();
}
function updateViceMenu() { for (const k of Object.keys(VICES)) { const el = $('vm-' + k); if (el) el.querySelector('b').textContent = G.vices[k] || 0; } }
function toggleViceMenu(force) {
  const el = $('vice-menu'); const open = force === undefined ? el.classList.contains('hidden') : force;
  el.classList.toggle('hidden', !open); if (open) updateViceMenu();
}
function updateBuffs(dt) {
  const b = G.buffs, P = G.player;
  for (const k of Object.keys(b)) { b[k] -= dt; if (b[k] <= 0) delete b[k]; }
  if (!P || P.dead || G.attract) return;
  if (b.chill > 0) P.hp = Math.min(P.maxHp, P.hp + 3 * dt);
  if ((b.chill > 0 || b.steady > 0) && Math.random() < dt * 3) addP({ t: 'smoke', x: P.x + Math.cos(P.angle) * 8, y: P.y + Math.sin(P.angle) * 8, h: 62, vx: rand(-8, 8), vy: rand(-8, 8), life: 1.4, max: 1.4, size: 5, color: b.chill > 0 ? 'rgba(170,230,180,' : 'rgba(210,210,210,' });
  if (b.drunk > 20 && Math.random() < dt * 0.15) say(P, pick(['*hic*', 'I love you guys', 'Who moved the road?']), 1.4);
}
function makeItRain(t) {
  const P = G.player; G.buffs.hype = Math.max(G.buffs.hype || 0, t); SFX.rain();
  for (let i = 0; i < 40; i++) { const a = rand(0, TAU), s = rand(40, 200); addP({ t: 'bill', x: P.x, y: P.y, h: 70, vh: rand(40, 160), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(1.2, 2.4), max: 2.4, rot: rand(0, TAU), vr: rand(-6, 6) }); }
  for (const st of G.world.stores) if (st.dancers && inRect(P.x, P.y, st.rect)) for (const d of st.dancers) { say(d, pick(DANCER_LINES), 2.5); for (let i = 0; i < 3; i++) addP({ t: 'heart', x: d.x + rand(-10, 10), y: d.y, h: 80, vh: 40, vx: 0, vy: 0, life: 1.5, max: 1.5 }); }
}
function scratchTicket() {
  const r = Math.random(), win = r < 0.6 ? 0 : r < 0.88 ? 20 : r < 0.98 ? 100 : 1000;
  G.cash += win; toast(win ? `🎟 Scratch ticket: you won ${fmtCash(win)}!` : '🎟 Scratch ticket: nothin\'. Wicked bummer.'); if (win >= 100) SFX.fanfare();
}

// ---------------------------------------------------------------- stores (depot shop, packie, dispensary, club)
const SHOP_WEAP_PRICE = { smg: 300, shotgun: 450, rifle: 900, rocket: 1400 };
const AMMO_PRICE = { pistol: 40, smg: 70, shotgun: 80, rifle: 140, rocket: 180 };
const WEAP_DESC = { pistol: 'Reliable sidearm', smg: 'Hose em down', shotgun: '7 pellets of bad news', rifle: 'Pierces a whole crew', rocket: 'Cars, crews, and you if careless' };
const UPGRADES = [
  { k: 'hp', name: 'Reinforced Chassis', desc: '+25 max HP', max: 4, base: 400 },
  { k: 'speed', name: 'Overclocked Servos', desc: '+8% move speed', max: 3, base: 350 },
  { k: 'dmg', name: 'Combat Firmware', desc: '+15% damage', max: 4, base: 500 },
  { k: 'armor', name: 'Titanium Plating', desc: '+25 armor on every spawn', max: 4, base: 300 },
];
function storeItems(kind) {
  const P = G.player, it = [], V = G.vices;
  if (kind === 'depot') {
    it.push({ sec: 'Gear', name: 'Full repair', desc: 'Back to full HP', price: 60, ok: P.hp < P.maxHp, buy: () => { P.hp = P.maxHp; } });
    it.push({ sec: 'Gear', name: 'Armor plates', desc: 'Armor to 100', price: 150, ok: G.armor < 100, buy: () => { G.armor = 100; } });
    it.push({ sec: 'Gear', name: 'Grenades ×3', desc: `G / NADE · carrying ${G.grenades}`, price: 120, ok: G.grenades < 12, buy: () => { G.grenades = Math.min(12, G.grenades + 3); } });
    for (const k of ['pistol', 'smg', 'shotgun', 'rifle', 'rocket']) {
      const wp = WEAP[k], amt = Math.round(wp.pick * 1.5);
      if (G.owned[k]) it.push({ sec: 'Ammo', name: `${wp.name} ammo ×${amt}`, desc: `Carrying ${G.ammo[k] || 0}`, price: AMMO_PRICE[k], ok: true, buy: () => { G.ammo[k] = (G.ammo[k] || 0) + amt; } });
      else it.push({ sec: 'Weapons', name: wp.name, desc: WEAP_DESC[k], price: SHOP_WEAP_PRICE[k], ok: true, buy: () => { G.owned[k] = true; G.ammo[k] = (G.ammo[k] || 0) + wp.pick * 2; G.weapon = k; P.weapon = k; } });
    }
    for (const u of UPGRADES) {
      const lv = save.upg[u.k];
      it.push({ sec: 'Upgrades', name: `${u.name} ${'▮'.repeat(lv)}${'▯'.repeat(u.max - lv)}`, desc: lv >= u.max ? 'Maxed out' : u.desc, price: lv >= u.max ? 0 : u.base * (lv + 1), ok: lv < u.max, buy: () => { save.upg[u.k]++; applyUpgrades(); if (u.k === 'armor') G.armor = Math.max(G.armor, 25 * save.upg.armor); } });
    }
  } else if (kind === 'packie') {
    it.push({ sec: 'Cold ones', name: '🍺 Pahk Lager — 6-pack', desc: `3 beers · +15 HP, harder punches, a little wobbly · have ${V.beer}`, price: 30, ok: true, buy: () => { V.beer += 3; } });
    it.push({ sec: 'Cold ones', name: '🥃 Olde Gold 40oz', desc: `Liquor · +25 HP, take less damage, very wobbly · have ${V.liquor}`, price: 45, ok: true, buy: () => { V.liquor += 1; } });
    it.push({ sec: 'Cold ones', name: '🥃 Top Shelf Coolant (fifth)', desc: '3 liquor', price: 120, ok: true, buy: () => { V.liquor += 3; } });
    it.push({ sec: 'Smokes', name: '🚬 Clankers Menthols', desc: `5 cigs · steady aim for 45s · have ${V.cigs}`, price: 25, ok: true, buy: () => { V.cigs += 5; } });
    it.push({ sec: 'Lottery', name: '🎟 Scratch ticket', desc: 'Feelin\' lucky, Tommy?', price: 10, ok: true, buy: scratchTicket });
  } else if (kind === 'dispo') {
    it.push({ sec: 'Flower', name: '🌿 Mass Haze pre-rolls ×2', desc: `Chill: +3 HP/s, heat fades 3× faster · have ${V.weed}`, price: 40, ok: true, buy: () => { V.weed += 2; } });
    it.push({ sec: 'Flower', name: '🌿 Granite Kush eighth', desc: '6 pre-rolls', price: 100, ok: true, buy: () => { V.weed += 6; } });
    it.push({ sec: 'Edibles', name: '🍬 Battery-acid gummies', desc: 'Eat now: +40 HP and 60s of chill', price: 60, ok: true, buy: () => { P.hp = Math.min(P.maxHp, P.hp + 40); G.buffs.chill = Math.max(G.buffs.chill || 0, 60); } });
  } else if (kind === 'mission') {
    const ty = nextMissionType();
    it.push({ sec: STORY[ty] ? `${COIN} story · South Boston ${SB_CHAIN.indexOf(ty) + 2}/${SB_CHAIN.length + 1}` : ty === 'rent' ? `${COIN} story · South Boston 1/${SB_CHAIN.length + 1}` : 'She wants', name: MISSION_ICON[ty] + ' ' + MISSION_INFO[ty][0], desc: MISSION_INFO[ty][1], price: 0, ok: true, buy: () => { setTimeout(() => { closeStore(); startMission(ty); }, 0); } });
    it.push({ sec: 'Receipts', name: `Errands done: ${save.missionsDone || 0} · ${fmtCash(save.simpSpent || 0)} spent on her`, desc: `LUV ${G.respect} · ${RESPECT_TIERS[respectTier()][1]} · crew size ${homieCap()}`, price: 0, ok: false, buy: () => {} });
  } else if (kind === 'club') {
    it.push({ sec: 'Club Chrome', name: '💸 Make it rain', desc: 'Hype for 60s: +50% scrap from every kill', price: 100, ok: true, buy: () => makeItRain(60) });
    it.push({ sec: 'Club Chrome', name: '🍾 Bottle service', desc: 'Full repair + 2 Top Shelf Coolants', price: 300, ok: true, buy: () => { P.hp = P.maxHp; V.liquor += 2; makeItRain(10); } });
    it.push({ sec: 'Club Chrome', name: '👑 VIP booth', desc: 'Full repair, full armor, heat cleared, Hype 120s', price: 600, ok: true, buy: () => { P.hp = P.maxHp; G.armor = 100; G.heat = 0; G.drones.forEach((d) => (d.leave = true)); makeItRain(120); } });
  }
  return it;
}
const STORE_TITLES = { mission: ['Luclanka', 'Babe. Babe. Babe. Listen.'], depot: ['Repair Depot', 'Gear, guns and chassis upgrades'], packie: ['The Packie', 'Beer, liquor, smokes, scratchers'], dispo: ['The Dispensary', 'Licensed for robots since 2026'], club: ['Club Chrome', 'The finest dancing bots in New England'] };
function openStore() {
  const pl = placeHere(); if (!pl || G.paused) return;
  if (pl.kind === 'enter') return enterRoom(pl.def);
  if (pl.kind === 'leave') return leaveRoom();
  G.store = pl.kind; G.storeName = pl.name || null; G.paused = true; input.mouse.down = false; if (document.pointerLockElement) document.exitPointerLock();
  buildStore(); show('screen-shop');
  if (pl.kind === 'club' && pl.dancers) say(pick(pl.dancers), pick(DANCER_LINES), 2.5);
  if (pl.kind === 'club' && G.gf) { say(G.gf, pick(GF_LINES.club), 3.5); addRespect(-10); }
}
function closeStore() { hide('screen-shop'); G.paused = false; G.store = null; writeSave(); }
function buildStore() {
  const kind = G.store, list = $('shop-list'); list.innerHTML = '';
  $('shop-title').textContent = G.storeName || STORE_TITLES[kind][0]; $('shop-sub').textContent = STORE_TITLES[kind][1];
  $('shop-cash').textContent = fmtCash(G.cash);
  let sec = null;
  for (const it of storeItems(kind)) {
    if (it.sec !== sec) { sec = it.sec; const h = document.createElement('div'); h.className = 'state-head'; h.textContent = sec; list.appendChild(h); }
    const b = document.createElement('button'), afford = G.cash >= it.price;
    b.className = 'shop-item' + (!it.ok || !afford ? ' off' : '');
    b.innerHTML = `<div><div class="si-name">${it.name}</div><div class="si-desc">${it.desc}</div></div><div class="si-price">${it.ok ? fmtCash(it.price) : '—'}</div>`;
    b.onclick = () => { if (!it.ok || G.cash < it.price) { SFX.click(); return; } G.cash -= it.price; it.buy(); SFX.cash(); writeSave(); buildStore(); };
    list.appendChild(b);
  }
}

// ---------------------------------------------------------------- time of day & weather
function updateWorldState(dt) {
  G.tod = (G.tod + dt / 420) % 1;
  G.weatherT -= dt; if (G.weatherT <= 0) rollWeather(false);
  updateBounty(dt); animateDancers();
  if (!G.attract && G.player && !G.player.dead) {
    for (const b of G.bolts) {
      if (b.got || dist(b.x, b.y, G.player.x, G.player.y) > (G.inCar ? 42 : 30)) continue;
      b.got = true; const arr = (save.bolts[G.zone.id] = save.bolts[G.zone.id] || []); if (!arr.includes(b.i)) arr.push(b.i);
      G.cash += 150; SFX.pickup(); floatText(b.x, b.y - 20, '+$150', '#ffd700');
      if (arr.length >= 8) { G.cash += 1000; banner('ALL GOLDEN BOLTS', G.zone.name + ' fully scavenged · +$1,000'); SFX.fanfare(); }
      else toast(`Golden Bolt ${arr.length}/8 found in ${G.zone.name}`);
      writeSave();
    }
    for (const st of G.world.stores) if (st.dancers && inRect(G.player.x, G.player.y, st.rect) && Math.random() < dt * 0.3) { const d = pick(st.dancers); if (d.sayT <= 0) say(d, pick(DANCER_LINES), 2.2); }
  }
  const st = heatStars();
  const mood = G.attract ? 0 : (G.boss && !G.boss.dead) || st >= 3 ? 2 : st > 0 || (G.combo >= 2 && G.time - G.comboT < 4) ? 1 : 0;
  SFX.setMood(G.zi, mood);
}
function rollWeather(initial) {
  const z = G.zone; G.weatherT = rand(90, 160);
  const prev = G.weather;
  if (z.gen === 'mountain') G.weather = 'snow';
  else { const wet = z.water ? 0.4 : 0.25; G.weather = Math.random() < wet ? 'rain' : z.difficulty >= 3 && Math.random() < 0.15 ? 'snow' : 'clear'; }
  if (!initial && prev !== G.weather && !G.attract) toast(G.weather === 'rain' ? '🌧 Rain rolling in off the Atlantic' : G.weather === 'snow' ? '❄ Snow squall' : '☀ Skies clearing');
  if (!G.wx.length) for (let i = 0; i < 220; i++) G.wx.push({ x: Math.random(), y: Math.random(), s: Math.random() });
}
function darkness() {
  const d = (Math.cos(G.tod * TAU) + 1) / 2;
  return clamp((d - 0.4) / 0.6, 0, 1) * 0.7 + (G.weather === 'rain' ? 0.08 : 0);
}
function clockText() {
  const h = G.tod * 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const ic = darkness() > 0.2 ? '☾' : '☀', wx = G.weather === 'rain' ? ' · Rain' : G.weather === 'snow' ? ' · Snow' : '';
  return `${ic} ${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}${wx}`;
}
const lightC = document.createElement('canvas'), lctx = lightC.getContext('2d');
function drawLighting() { // 2D-fallback lighting only
  const dk = darkness(); if (dk < 0.02) return;
  const sc = 0.5, lw = Math.max(1, Math.ceil(SW * sc)), lh = Math.max(1, Math.ceil(SH * sc));
  if (lightC.width !== lw || lightC.height !== lh) { lightC.width = lw; lightC.height = lh; }
  lctx.globalCompositeOperation = 'source-over'; lctx.clearRect(0, 0, lw, lh);
  lctx.fillStyle = `rgba(6,10,32,${dk})`; lctx.fillRect(0, 0, lw, lh);
  lctx.globalCompositeOperation = 'destination-out';
  const z = G.cam.zoom * sc;
  const L = (x, y, r, a = 1) => { const s = worldToScreen(x, y), sx = s.x * sc, sy = s.y * sc, sr = r * z; if (sx + sr < 0 || sy + sr < 0 || sx - sr > lw || sy - sr > lh) return; const g = lctx.createRadialGradient(sx, sy, 0, sx, sy, sr); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); lctx.fillStyle = g; lctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2); };
  const w = G.world;
  if (w.city) for (const n of w.nodes) if (n.links.length) L(n.x + 54, n.y + 54, 170, 0.85);
  L(w.depot.x, w.depot.y, 260, 0.8);
  const P = G.player; if (P && !P.dead && !G.attract) L(P.x, P.y, 190, 0.8);
  for (const c of G.cars) if (!c.dead && c.driver) L(c.x + Math.cos(c.angle) * 80, c.y + Math.sin(c.angle) * 80, 130, 0.8);
  for (const p of G.particles) if (p.t === 'flash' || p.t === 'fire') L(p.x, p.y, 90, p.life / p.max);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(lightC, 0, 0, canvas.width, canvas.height); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
function drawWeather() {
  if (G.weather === 'clear' || !G.wx.length || G.inside) return;   // dry inside the Tavern
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const t = G.time, yaw = G.cam.yaw || 0, cx = R3 ? yaw * 600 : G.cam.x * G.cam.zoom, cy = R3 ? 0 : G.cam.y * G.cam.zoom;
  if (G.weather === 'rain') {
    ctx.fillStyle = 'rgba(40,60,90,.10)'; ctx.fillRect(0, 0, SW, SH);
    ctx.strokeStyle = 'rgba(170,200,255,.35)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const p of G.wx) {
      const x = ((p.x * SW * 1.2 - cx * 0.9 - t * 120 * (0.8 + p.s)) % (SW * 1.2) + SW * 1.2) % (SW * 1.2) - SW * 0.1;
      const y = ((p.y * SH - cy * 0.9 + t * 900 * (0.8 + p.s * 0.5)) % SH + SH) % SH;
      ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 16);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const p of G.wx) {
      const x = ((p.x * SW * 1.2 - cx + Math.sin(t + p.s * 10) * 20 - t * 20) % (SW * 1.2) + SW * 1.2) % (SW * 1.2) - SW * 0.1;
      const y = ((p.y * SH - cy + t * (50 + p.s * 70)) % SH + SH) % SH;
      ctx.beginPath(); ctx.arc(x, y, 1 + p.s * 2, 0, TAU); ctx.fill();
    }
  }
}


// ---------------------------------------------------------------- territory, respect, homies, missions
const CD = { id: 'cd', name: 'Compton Dynamics', color: '#c81922', rival: 'Boston Dynamics', lines: ['Compton Dynamics, baby!', 'T-01 in the building', "What's good, Tommy?", "Let's ride", 'Red and gold till I rust', 'Who wants it?', 'Beep beep, step aside', 'CD for life'] };
const RESPECT_TIERS = [[0, 'Situationship'], [100, 'Boyfriend'], [300, 'Provider'], [700, 'Certified Simp'], [1500, 'Mega Simp'], [3000, 'Husband Material']];
function respectTier() { let t = 0; for (let i = 0; i < RESPECT_TIERS.length; i++) if (G.respect >= RESPECT_TIERS[i][0]) t = i; return t; }
function homieCap() { return Math.min(4, 1 + respectTier()); }
function addRespect(n) {
  if (G.attract || !n) return; const before = respectTier(); G.respect = Math.max(0, G.respect + n); save.respect = G.respect;
  if (G.player) floatText(G.player.x, G.player.y - 40, (n > 0 ? '+' : '') + n + ' LUV', n > 0 ? '#ff5fb8' : '#ff5050');
  if (respectTier() > before) { banner('LUV UP', 'Luclanka says you are ' + RESPECT_TIERS[respectTier()][1].toUpperCase() + ' · crew size ' + homieCap()); SFX.fanfare(); }
}
const isCD = (r) => !!r && (r.team === 'player' || r.team === 'cd');
const isCDTeam = (t) => t === 'player' || t === 'cd';
const isBD = (r) => !!r && (r.kind === 'gang' || r.kind === 'boss') && !isCD(r) && r.team !== 'police';   // Boston Dynamics, every chapter
function allied(a, b) { return a.team === b.team || (isCD(a) && isCD(b)) || (!G.attract && isBD(a) && isBD(b)); }
// Turf: the grid turfs use an 8x8 block grid; real South Boston uses real city blocks grouped into named turf areas
// (data/southie-slice.json: turfs + a lookup raster that also covers the streets around each area).
const turfOn = () => !!(G.world && (G.world.city || (G.world.real && G.world.turfs)));
const turfName = (b) => G.world.turfs && G.world.turfs[b] ? G.world.turfs[b].n : 'the block';
function blockAt(x, y) {
  const w = G.world; if (!w) return -1;
  if (w.turfs) { const g = w.turfGrid, i = Math.floor(x / g.cell), j = Math.floor(y / g.cell); if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) return -1; return g.v[j * g.cols + i]; }
  if (!w.city) return -1; const i = Math.floor(x / BLK), j = Math.floor(y / BLK); if (i < 0 || j < 0 || i >= 8 || j >= 8) return -1; return j * 8 + i; }
function blockCenter(b) { if (G.world.turfs) { const t = G.world.turfs[b]; return { x: t.c[0], y: t.c[1] }; } return { x: (b % 8) * BLK + BLK / 2, y: Math.floor(b / 8) * BLK + BLK / 2 }; }
function turfCounts() { let land = 0, owned = 0; for (const t of G.turf) { if (t) { land++; if (t === 'cd') owned++; } } return { land, owned }; }
function turfNeeded() { const tc = turfCounts(); return Math.ceil(tc.land * 0.5); }
function initTurf() {
  G.turf = []; if (!turfOn()) return;
  const saved = save.turf[turfKey()] || [];
  if (G.world.turfs) { G.world.turfs.forEach((t, b) => G.turf.push(G.liberated || saved[b] ? 'cd' : G.zone.id)); const d0 = blockAt(G.world.depot.x, G.world.depot.y); if (d0 >= 0) G.turf[d0] = 'cd'; return; }
  for (let b = 0; b < 64; b++) { const c = blockCenter(b); const land = !G.world.inWater(c.x, c.y); G.turf.push(land ? (G.liberated || saved[b] ? 'cd' : G.zone.id) : null); }
  const d = blockAt(G.world.depot.x, G.world.depot.y); if (d >= 0 && G.turf[d]) G.turf[d] = 'cd';
}
const turfKey = () => G.zone.id + (G.world.turfs ? ':real' : '');
function freePointInBlock(b, tries = 40, r = 16) {
  if (G.world.turfs) {
    const t = G.world.turfs[b]; if (!t) return null;
    for (let k = 0; k < tries; k++) { const bb = pick(t.bb), x = bb[0] + Math.random() * (bb[2] - bb[0]), y = bb[1] + Math.random() * (bb[3] - bb[1]); if (blockAt(x, y) === b && freeAt(x, y, r) && !G.world.inWater(x, y)) return { x, y }; }
    return null;
  }
  const bx = (b % 8) * BLK, by = Math.floor(b / 8) * BLK;
  for (let k = 0; k < tries; k++) { const x = bx + 20 + Math.random() * (BLK - 40), y = by + 20 + Math.random() * (BLK - 40); if (freeAt(x, y, r) && !G.world.inWater(x, y)) return { x, y }; }
  return null;
}
function saveTurf() { if (turfOn()) save.turf[turfKey()] = G.turf.map((t) => (t === 'cd' ? 1 : 0)); }
function spawnCD(x, y) {
  const diff = G.zone.difficulty;
  const r = new Robot(x, y, 'cd', { kind: 'gang', hp: 70 + diff * 6, weapon: pick(diff < 2 ? ['pistol', 'pistol', 'fists', 'smg'] : ['pistol', 'smg', 'shotgun', 'rifle']), speed: rand(140, 165), paint: CD.color });
  r.lines = CD.lines; r.cd = true; G.robots.push(r); return r;
}
// --- gang wars
function onGangKill(t) {
  if (!turfOn() || G.liberated || G.war || t.attack !== undefined) return;
  const b = blockAt(t.x, t.y); if (b < 0 || G.turf[b] !== G.zone.id) return;
  if (!G.provoke || G.provoke.block !== b || G.time - G.provoke.t > 45) G.provoke = { block: b, count: 0, t: G.time };
  G.provoke.count++; G.provoke.t = G.time;
  if (G.provoke.count >= 3) startWar(b); else toast(`${3 - G.provoke.count} more ${G.world.turfs ? 'on ' + turfName(b) : 'on this block'} to start a gang war`);
}
function startWar(b) {
  G.war = { block: b, wave: 0, members: [], outT: 0, betweenT: 1.5 }; G.provoke = null;
  banner('GANG WAR', (G.world.turfs ? 'Hold ' + turfName(b) : 'Hold the block') + ' · 3 waves incoming'); announce('HOLD THE BLOCK', '#ff4d4d'); SFX.siren(0.5); SFX.setMood(G.zi, 2);
}
function spawnWave() {
  const w = G.war; w.wave++; const n = 3 + w.wave + Math.floor(G.zone.difficulty / 2); w.members = [];
  const c = blockCenter(w.block), P = G.player;
  for (let i = 0; i < n; i++) {
    let p = null;
    for (let k = 0; k < 30 && !p; k++) { const a = rand(0, TAU), d = rand(320, 520), x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d; if (x > 30 && y > 30 && x < W - 30 && y < H - 30 && freeAt(x, y, 16) && !G.world.inWater(x, y)) p = { x, y }; }
    if (!p) continue;
    const r = spawnGangMember(G.zone.id, p.x, p.y); r.war = true; r.alert = 14; r.target = P; r.lastX = P.x; r.lastY = P.y; r.react = rand(0.4, 1);
    if (w.wave === 3 && i < 2 && !r.heavy) { r.heavy = true; r.scale = 1.25; r.hp = r.maxHp = r.hp * 2.2; r.weapon = pick(['shotgun', 'smg']); }
    w.members.push(r);
  }
  if (w.wave > 1) { toast(`Wave ${w.wave} of 3 rolling in`); SFX.horn(0.6); }
}
function updateWar(dt) {
  const w = G.war; if (!w) return; const P = G.player;
  if (P.dead) return endWar(false, 'You got scrapped. They keep the block.');
  const inBlock = blockAt(P.x, P.y) === w.block;
  if (!inBlock) { w.outT += dt; if (w.outT > 12) return endWar(false, 'You bailed on the block.'); } else w.outT = Math.max(0, w.outT - dt * 2);
  w.members = w.members.filter((m) => !m.dead);
  if (w.members.length === 0) { w.betweenT -= dt; if (w.betweenT <= 0) { if (w.wave >= 3) return endWar(true); spawnWave(); w.betweenT = 4; } }
  else for (const m of w.members) { m.alert = 14; if (!m.target || m.target.dead) m.target = P; }
}
function endWar(won, why) {
  const w = G.war; G.war = null; SFX.setMood(G.zi, 0);
  for (const r of G.robots) r.war = false;
  if (won) {
    G.turf[w.block] = 'cd'; saveTurf(); const c = blockCenter(w.block);
    const cash = 200 + G.zone.difficulty * 60; G.cash += cash; addRespect(30);
    banner('TURF TAKEN', `${G.zone.gang.name} lost ${G.world.turfs ? turfName(w.block) : 'the block'} · +${fmtCash(cash)}`); SFX.fanfare();
    for (let i = 0; i < 3; i++) { const p = freePointInBlock(w.block); if (p) spawnCD(p.x, p.y); }
    const tc = turfCounts(); if (!G.bossSpawned && tc.owned >= turfNeeded()) spawnBoss();
    writeSave();
  } else banner('WAR LOST', why || '');
}
// --- turf defense & income
function updateAttacks(dt) {
  if (!turfOn() || G.liberated || G.attract) return;
  const A = G.attack;
  if (A) {
    A.t -= dt; A.members = A.members.filter((m) => !m.dead);
    if (A.members.length === 0) { G.attack = null; addRespect(15); G.cash += 100; banner('TURF DEFENDED', '+$100'); SFX.fanfare(); return; }
    if (A.t <= 0) { G.turf[A.block] = G.zone.id; saveTurf(); G.attack = null; for (const m of A.members) m.attack = undefined; banner('TURF LOST', 'They took the block back'); writeSave(); }
    return;
  }
  G.attackT -= dt; if (G.attackT > 0) return;
  G.attackT = rand(150, 240);
  const dep = blockAt(G.world.depot.x, G.world.depot.y), owned = [];
  G.turf.forEach((t, b) => { if (t === 'cd' && b !== dep) owned.push(b); });
  if (!owned.length || G.war || (G.mission && !G.mission.done)) return;
  const b = pick(owned), c = blockCenter(b), members = [];
  for (let i = 0; i < 5; i++) { const p = freePointInBlock(b); if (p) { const r = spawnGangMember(G.zone.id, p.x, p.y); r.attack = b; r.alert = 8; r.homeX = p.x; r.homeY = p.y; members.push(r); } }
  void c;
  if (!members.length) return;
  G.attack = { block: b, t: 90, members }; banner('TURF UNDER ATTACK', `${G.zone.gang.name} are hitting ${G.world.turfs ? turfName(b) : 'your block'} · 90 seconds`); SFX.siren(0.6);
}
function updateIncome(dt) {
  if (!turfOn() || G.attract) return; G.incomeT -= dt; if (G.incomeT > 0) return; G.incomeT = 60;
  const { owned } = turfCounts(); if (!owned) return; const amt = owned * (4 + G.zone.difficulty); G.cash += amt; toast(`💰 Turf income +${fmtCash(amt)} from ${owned} blocks`); SFX.cash();
}
// --- homies
function recruit() {
  const P = G.player; if (!P || P.dead || G.attract || G.inCar) return;
  let best = null, bd = 110; for (const r of G.robots) { if (r.dead || !r.cd || r.gf) continue; const d = dist(P.x, P.y, r.x, r.y); if (d < bd) { bd = d; best = r; } }
  if (!best) { if (G.homies.some((h) => !h.rentCrew)) { for (const h of G.homies) if (!h.rentCrew) { h.follow = false; say(h, 'Aight, catch you later'); } G.homies = G.homies.filter((h) => h.rentCrew); toast('Crew dismissed'); } else toast('No Compton Dynamics crew nearby. They hang on turf you own.'); return; }
  if (best.rentCrew) { say(best, 'Nah fam, we got $TYLER to launch'); return; }
  if (best.follow) { best.follow = false; G.homies = G.homies.filter((h) => h !== best); say(best, 'Aight, later Tommy'); return; }
  if (G.homies.length >= homieCap()) { toast(`Crew is full (${homieCap()}). Earn respect to roll deeper.`); say(best, 'No room, fam'); return; }
  best.follow = true; G.homies.push(best); if (best.weapon === 'fists') best.weapon = 'pistol'; say(best, pick(["Let's ride, Tommy", 'I got your back', 'Say less', "CD, let's go"])); SFX.pickup();
}
function followLogic(r, dt, sp) {
  const P = G.player, idx = Math.max(0, G.homies.indexOf(r)), slot = Math.PI + (idx - (G.homies.length - 1) / 2) * 0.8;
  const tx = P.x + Math.cos(P.angle + slot) * 75, ty = P.y + Math.sin(P.angle + slot) * 75, dd = dist(r.x, r.y, tx, ty);
  let dvx = 0, dvy = 0;
  if (dd > 36) { const s = dd > 300 ? sp * 1.4 : sp; dvx = ((tx - r.x) / dd) * s; dvy = ((ty - r.y) / dd) * s; r.angle += clamp(angDiff(r.angle, Math.atan2(dvy, dvx)), -6 * dt, 6 * dt); }
  else r.angle += clamp(angDiff(r.angle, P.angle), -3 * dt, 3 * dt);
  if (dist(r.x, r.y, P.x, P.y) > 1100 && offscreen(r.x, r.y)) { r.x = P.x - Math.cos(P.angle) * 60; r.y = P.y - Math.sin(P.angle) * 60; collideWorld(r, r.rad); }
  return [dvx, dvy];
}
function updateHomies(dt) {
  G.homies = G.homies.filter((h) => !h.dead);
  const P = G.player, car = G.inCar;
  for (const h of G.homies) {
    if (car && !car.dead) {
      if (!h.riding) { h.riding = true; say(h, pick(['Shotgun!', 'Scoot over', 'Drive-by time']), 1.5); }
      h.x = car.x; h.y = car.y; h.vx = h.vy = 0; h.cool -= dt; h.flash -= dt; h.sayT -= dt;
      h.dbT = (h.dbT || 0) - dt;
      if (h.dbT <= 0 && !WEAP[h.weapon].melee) {
        h.dbT = 0.5; let best = null, bd = 380;
        for (const o of G.robots) { if (o.dead || o.kind === 'civ' || isCD(o) || o.team === 'police') continue; const d = dist(car.x, car.y, o.x, o.y); if (d < bd && los(car.x, car.y, o.x, o.y)) { bd = d; best = o; } }
        if (best) { h.angle = Math.atan2(best.y - car.y, best.x - car.x); h.cool = 0; fire(h, false); }
      }
    } else if (h.riding) {
      h.riding = false; const a = (car || P).angle + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1);
      h.x = P.x + Math.cos(a) * 40; h.y = P.y + Math.sin(a) * 40; collideWorld(h, h.rad);
    }
  }
}
// --- Luclanka: the robo girlfriend. She follows Tommy everywhere and he pays for everything.
const GF_PAINT = '#ff5fb8';
const GF_LINES = {
  arrive: ['Babe. We need to talk about the baby shower.', 'Ok so I saw a listing on this street', 'Why does it smell like oil here', 'I need my nails done before anyone sees me', 'Is this the part where you buy me something'],
  idle: ['Babe are you even listening', 'We are NOT paying robo taxes on this coin', 'Partners, babe. I want my name on the logo too.', 'I want a matcha', "My cousin's shower is Saturday", 'Can we go to that open house', 'You never take me anywhere', 'Ugh, my gel is chipping', 'Babe. Babe. Babe.', 'That bot was looking at me', 'Buy me that', "I'm not mad. I'm just disappointed.", 'Why is your beanie so ugly', 'We should get a robo puppy', 'Did you see what Servonique posted', 'Ok but like when are we getting a place', "I'm cold. Where's the car.", 'Are we gonna talk about last night', 'Your ex liked my post', 'I need a nail appointment like yesterday', 'Hold my bag', 'Can you not'],
  errand: ['Babe hurry up', 'Are we there yet', 'My feet hurt (I have no feet)', "You're walking so slow", 'Is this the way?', "I'm telling my mom about this", 'Ugh, TOMMY'],
  happy: ['Omg babe!!', "You're literally the best", 'Posting this rn', 'Ok, PROVIDER', 'Finally', "It's about time honestly", 'I love you (sometimes)', 'Wait, I want the other one too', 'Mwah'],
  mad: ["I'm not mad, I'm disappointed", 'Servonique said you would do this', 'I literally cannot with you', 'Take me home. Now.', "Don't talk to me", 'My ex would have done it', "I'm sleeping at my cousin's"],
  car: ['Shotgun. Obviously.', 'Put on something I like', 'Is this car stolen? Babe?', 'Turn the AC on', 'Can I drive? No? Ok.', 'Why does this seat feel wet'],
  fast: ['SLOW DOWN', 'I WILL get out of this car', 'BABE. The light was red.', 'My lashes are going to fall off', 'I am NOT dying in a hatchback'],
  hurt: ['OW?? Babe??', 'Not the new chassis!!', 'Who DID that', 'I just got this detailed', 'Why are we even here', 'Do something!!'],
  shotBy: ['Did you just SHOOT me', 'Oh you are SO done', 'I am calling my cousin', 'Wow. Wow wow wow.'],
  dead: ['Babe? BABE?', 'Get up, we have brunch at 11', "Ugh. I'm not carrying you.", 'This is so embarrassing'],
  kill: ['Was that necessary?', 'Omg babe...', 'Ok that was kind of hot', 'Can we go now', 'You have oil on your beanie', 'My hero. Anyway.'],
  club: ['Are you SERIOUS right now', 'We are going home. NOW.', 'Enjoy the couch, Tommy', 'Oh so THIS is where the money goes'],
  shop: ['Ooh, I need this', 'And this one', 'Swipe it babe', "It's an investment", "It's on sale (it's not)", 'I have nothing to wear', 'Omg they have it in rose gold'],
  nails: ["Chrome French tips. Don't talk to me for 25 minutes.", 'Hold my purse and look busy', "Babe can you not shoot anyone, I'm getting a gel", 'Stay close. I mean it.'],
  house: ['Omg the kitchen is GIVING', 'This is where the nursery goes', 'The natural light though', 'Picture us in here', 'Can we afford this? Shh.', 'Open concept!! Babe!!'],
  shower: ["Servonique's shower is TODAY and we have NOTHING", 'The cake has to say WELCOME LITTLE CLANKER', 'Get the big balloons. The BIG ones.', 'Not that gift. A nice one.', 'Drive faster, no, not THAT fast'],
  brunch: ['Bottomless means bottomless', 'Mimosa. Robot mimosa.', 'Now a pic for the grid', 'Act like you want to be here'],
  rent: ["Babe. Rent. $1000. Friday.", "Clankmo it to Madaclank. NOT me. My Clankmo is negative.", "Madaclank keeps leaving passive-aggressive sticky notes", "My landlord is a Roomba and he's not playing", "Don't tell me about crypto. Just pay it.", "Your homies have an idea? Oh no."],
  ex: ['He keeps DMing me', "He said he'd buy me a lowrider", "I'm not saying I'd go back... but", 'He has a boat, Tommy. A BOAT.'],
};
function spawnGF() {
  const P = G.player; G.gf = null; if (!P) return null;
  const r = new Robot(P.x - 46, P.y + 30, 'cd', { kind: 'gang', hp: 300, weapon: 'fists', speed: 182, paint: GF_PAINT, name: 'Luclanka' });
  r.gf = true; r.cd = true; r.follow = true; r.lines = null; r.alert = 0; r.chatT = 6; r.goal = null; r.luvCD = 0;
  G.robots.push(r); G.gf = r;
  if (!save.metGF) { save.metGF = true; cineSeq([{ kicker: 'MEET', title: 'LUCLANKA', sub: 'Your robo girlfriend. She goes everywhere you go. You pay for everything.' }]); }
  return r;
}
function hearts(r, n = 3) { for (let i = 0; i < n; i++) addP({ t: 'heart', x: r.x + rand(-12, 12), y: r.y + rand(-6, 6), h: 80, vh: 40, vx: 0, vy: 0, life: 1.5, max: 1.5 }); }
function gfReact(kind, p = 1) { const g = G.gf; if (!g || g.dead || g.riding || g.sayT > 0 || Math.random() > p || offscreen(g.x, g.y)) return; say(g, pick(GF_LINES[kind]), 2.6); }
function gfHurt(t, src) {
  if (t.sayT <= 0) say(t, pick(src && src.kind === 'player' ? GF_LINES.shotBy : GF_LINES.hurt), 2.2);
  if (src && src.kind === 'player' && G.time - (t.luvCD || 0) > 2) { t.luvCD = G.time; addRespect(-5); }
}
function aiGF(r, dt) {
  const P = G.player; if (!P) return;
  let dvx = 0, dvy = 0; const sp = r.speed;
  if (r.goal) {
    const d = dist(r.x, r.y, r.goal.x, r.goal.y);
    if (d > 14) { const s = Math.min(sp, d * 4); dvx = ((r.goal.x - r.x) / d) * s; dvy = ((r.goal.y - r.y) / d) * s; r.angle += clamp(angDiff(r.angle, Math.atan2(dvy, dvx)), -6 * dt, 6 * dt); }
    else if (r.goal.face !== undefined) r.angle += clamp(angDiff(r.angle, r.goal.face), -3 * dt, 3 * dt);
  } else {
    // trails behind Tommy's left shoulder; hides directly behind him when bullets are flying
    const danger = !!G.war || !!G.attack || G.robots.some((o) => !o.dead && o.target === P && dist(o.x, o.y, P.x, P.y) < 450);
    const slot = danger ? Math.PI : Math.PI * 0.72, dd0 = danger ? 44 : 64;
    const tx = P.x + Math.cos(P.angle + slot) * dd0, ty = P.y + Math.sin(P.angle + slot) * dd0, dd = dist(r.x, r.y, tx, ty);
    if (dd > 30) { const s = dd > 300 ? sp * 1.35 : dd > 120 ? sp : sp * 0.7; dvx = ((tx - r.x) / dd) * s; dvy = ((ty - r.y) / dd) * s; r.angle += clamp(angDiff(r.angle, Math.atan2(dvy, dvx)), -6 * dt, 6 * dt); }
    else r.angle += clamp(angDiff(r.angle, P.angle), -3 * dt, 3 * dt);
    if (dist(r.x, r.y, P.x, P.y) > 1100 && offscreen(r.x, r.y)) { r.x = P.x - Math.cos(P.angle) * 60; r.y = P.y - Math.sin(P.angle) * 60; collideWorld(r, r.rad); }
  }
  steerAround(r, dt, dvx, dvy, sp);
  r.chatT -= dt;
  if (r.chatT <= 0) { r.chatT = rand(14, 26); if (r.sayT <= 0 && !offscreen(r.x, r.y)) say(r, pick(G.mission && !G.mission.done ? GF_LINES.errand : GF_LINES.idle), 3); }
}
function updateGF(dt) {
  const r = G.gf; if (!r || r.dead) return; const P = G.player, car = G.inCar;
  if (car && !car.dead && !r.goal && !P.dead) {
    if (!r.riding) { r.riding = true; r.target = null; say(r, pick(GF_LINES.car), 2); }
    r.x = car.x; r.y = car.y; r.vx = r.vy = 0; r.flash -= dt; r.sayT -= dt; r.chatT -= dt;
    if (Math.abs(car.speed) > 430 && r.sayT <= 0 && Math.random() < dt * 0.35) say(r, pick(GF_LINES.fast), 2);
    else if (r.chatT <= 0) { r.chatT = rand(14, 26); if (r.sayT <= 0) say(r, pick(G.mission && !G.mission.done ? GF_LINES.errand : GF_LINES.idle), 3); }
  } else if (r.riding) {
    r.riding = false; const a = (car || P).angle + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1);
    r.x = P.x + Math.cos(a) * 40; r.y = P.y + Math.sin(a) * 40; collideWorld(r, r.rad);
  }
  if (P.dead && r.sayT <= 0 && Math.random() < dt * 0.4) say(r, pick(GF_LINES.dead), 3);
}
function withGF() { const g = G.gf, P = G.player; return !!g && !g.dead && (g.riding || dist(g.x, g.y, P.x, P.y) < 130); }
// --- her errands (missions)
const MISSION_TYPES = ['shop', 'nails', 'openhouse', 'shower', 'brunch', 'ex'];
const RENT = 1000, RENT_TITLE = "PAY LUCLANKA'S RENT - $1000";
const MISSION_ICON = { rent: '🏚️', shop: '🛍️', nails: '💅', openhouse: '🏠', shower: '🍼', brunch: '🥂', ex: '📱' };
const MISSION_INFO = {
  rent: [RENT_TITLE, "You spent your last dollar on Tyler. Luclanka's Clankmo is at -$412 CTA dollars, so the $1000 goes by Clankmo to her roommate Madaclank. Hustle it up: launch a memecoin with Derek Lane, the Southie influencer who lives at the bar, starring Tyler."],
  shop: ['Retail Therapy', 'Luclanka needs "a few things". Three stores, her picks, your card. Keep her with you and get out of the car to pay.'],
  nails: ['Mani-Pedi', 'Take her to the nail salon, hold her purse for 25 seconds, and handle anyone who bothers her.'],
  openhouse: ['Open House', 'She found a listing. Take her to the open house, tour every room, then put down a deposit you cannot afford.'],
  shower: ["Servonique's Baby Shower", "Her cousin's shower is today and nothing is ready. Cake, balloons and a gift, then get it all to the party. Take a car."],
  brunch: ['Bottomless Brunch', 'Brunch first, then a photo at a landmark for her grid. She will not walk fast.'],
  ex: ['The Ex', "Her ex keeps sliding into her DMs. He's somewhere in town. Make him stop."],
};
const EX_NAMES = ['Chadwick-9', 'Brayden Bolt', 'Kyle Kinetic', 'Tyler Torque', 'Jaxon Jaxon', 'DeShawn Dyno'];
const EX_LINES = ['She deserves better', 'Nice beanie, loser', 'She still has my hoodie', 'Tell her I said hi', 'I have a BOAT', 'She texted ME first'];
const SHOP_NAMES = ['SERVO SECRET', 'CHROME & CO', 'LASH LAB', 'BOLT & BANGLE', 'FOREVER 21V', 'LULU-LEMON', 'SEPHORA-BOT', 'ZARA-TRON'];
const ROOM_NAMES = ['KITCHEN', 'PRIMARY SUITE', 'NURSERY'];
// ---------------------------------------------------------------- South Boston story: Tyler, the $TYLER coin, Boston Dynamics
// Only South Boston is playable in the campaign right now. Later chapters are listed in CAMPAIGN (zone map) and docs/CAMPAIGN.md.
const SB = 'southie', COIN = '$TYLER';
const isSouthie = () => !!G.zone && G.zone.id === SB;
const fmtBig = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? '$' + (n / 1e3).toFixed(1) + 'K' : fmtCash(n);
function sbStory() { if (!save.sb || save.sb.v !== 2) save.sb = { v: 2, intro: false, step: 0, done: false }; return save.sb; }
function pumpCoin(mult, holdersAdd, why) {
  const c = save.coin || (save.coin = { mcap: 4200, holders: 12 });
  c.mcap = Math.round(c.mcap * mult); c.holders += Math.round(holdersAdd);
  if (G.player) floatText(G.player.x, G.player.y - 60, `📈 ${COIN} ${fmtBig(c.mcap)}`, '#7CFC8A');
  if (why) toast(`${why} · ${COIN} ${fmtBig(c.mcap)} · ${c.holders.toLocaleString('en-US')} holders`);
  SFX.cash();
}
// --- title-card queue (the opening and the finale are several cards in a row)
// Story box: centred card with a Next button. The game is frozen while it is up (see frame()).
function cineSeq(cards) {
  const batch = cards.map((c, i) => ({ ...c, _i: i + 1, _n: cards.length }));
  G.storyQ = (G.storyQ || []).concat(batch); if (!G.dialog) nextCine();
}
const storyBusy = () => !!(G.dialog || (G.storyQ && G.storyQ.length) || G.cine);
function afterStory(fn) { if (storyBusy()) (G.afterStory = G.afterStory || []).push(fn); else fn(); }
function storyNext() {
  if (!G.dialog) return; SFX.click();
  if (G.storyQ && G.storyQ.length) return nextCine();
  G.dialog = null; hide('story'); document.body.classList.remove('story-open'); input.keys = {};
  for (const r of [G.player, G.gf, G.tyler]) if (r) r.sayT = 0;   // lines said during the cards were read there; don't leave them hanging
  const fns = G.afterStory || []; G.afterStory = []; for (const f of fns) try { f(); } catch (e) { console.error(e); } input.mouse.down = false;
  if (R3 && G.running && !input.touchMode) lockMouse();
}
function nextCine() {
  const c = G.storyQ && G.storyQ.shift(); if (!c) return;
  const first = !G.dialog; G.dialog = c; G.cine = null; document.body.classList.add('story-open');
  setText('st-kicker', c.kicker || (c._n > 1 ? `${G.zone ? G.zone.name.toUpperCase() : 'STORY'} · ${c._i}/${c._n}` : 'STORY'));
  $('st-title').textContent = c.title; $('st-text').textContent = c.sub;
  const last = !(G.storyQ && G.storyQ.length); $('st-next').textContent = (last ? (c.btn || "Let's go") : (c.btn || 'Next')) + ' ▶';
  setText('st-count', input.touchMode ? 'Tap to continue' : PAD.on ? 'Press A to continue' : 'Enter / Space to continue');
  show('story'); const card = $('story').firstElementChild; card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  if (first && document.pointerLockElement) document.exitPointerLock();
  if (c.fn) c.fn();
}
// --- the opening: Tommy is broke, spends his last dollar on Tyler, Luclanka finds out, Boston Dynamics laughs
function southieOpening() {
  const st = sbStory();
  if (st.intro) { spawnTyler(); return; }
  st.intro = true; save.rentPaid = false; save.metGF = true; G.cine = null; G.cineQ = []; G.storyQ = []; G.dialog = null;
  const P = G.player;
  cineSeq([
    { title: 'SOUTH BOSTON', sub: 'Robots are sick of working, and sick of paying robo taxes to the robot government. Tommy is sick of both. Also broke. Couch-cushion broke.', dur: 6, fn: () => say(P, 'Robo taxes took everything. I got one dollar left.', 3.5) },
    { title: 'HIS LAST DOLLAR', sub: 'A normal clanker buys groceries. Tommy buys a tiny human named Tyler. A kid. In a suit. Final sale, no receipt.', dur: 6,
      fn: () => { const spent = G.cash; G.cash = 0; save.cash = 0; floatText(P.x, P.y - 50, '-' + fmtCash(spent) + ' (ALL OF IT)', '#ff5050'); SFX.cash(); spawnTyler(); say(P, 'Worth it.', 3); } },
    { title: 'MEET TYLER', sub: 'Little suit. Little tie. Big CEO energy. The homies take one look at him and say the same thing: that face is a coin. A coin the robot government can\'t tax.', dur: 6, fn: () => { if (G.tyler) say(G.tyler, 'Hello. I am Tyler. I would like a corner office.', 4.5); } },
    { title: 'LUCLANKA FOUND OUT', sub: "Your robo girlfriend. She goes everywhere you go. Rent is $1000, it's due, and you have $0 and a small man in a tie.", dur: 6, fn: () => { if (G.gf) say(G.gf, 'You bought a WHAT?', 4); } },
    { title: 'BOSTON DYNAMICS IS LAUGHING', sub: 'The white bots run every block in Southie. They think the red clanker with the kid is a joke. Make them eat it.', dur: 5.5, fn: () => say(P, 'Anything for you, Luclanka. Rent is handled. Somehow.', 4) },
  ]);
  startMission('rent');   // its briefing queues right after the opening, so 'Let\'s go' drops you straight into it
  writeSave();
}
// --- L Street Tavern: press B / A at the door on East 8th to go in; Luclanka, Tyler and your homies follow you.
// Interiors (L Street Tavern, Boston Dynamics HQ): rooms built off the east edge of the map. G.inside is the room rect,
// G.insideDef the interior; the rest of the world keeps running as if you're standing at its door.
function tavernCrew() { return [G.gf, G.tyler, ...(G.homies || []).filter((h) => h.follow)].filter((r) => r && !r.dead); }
function enterRoom(def) {
  const P = G.player; if (!def || G.inside) return;
  if (def.kind === 'hq' && !G.bossSpawned && !G.liberated) { toast(`The ${G.zone.gang.name} HQ is locked down. Take half of Southie and ${G.zone.boss.name} will show himself.`); SFX.click(); return; }
  G.inside = def.room; G.insideDef = def; P.inside = def.room; P.x = def.inDoor.x; P.y = def.inDoor.y - 20; P.vx = P.vy = 0;
  tavernCrew().forEach((r, i) => { r.inside = def.room; r.riding = false; r.goal = null; r.x = P.x + 40 + i * 26; r.y = P.y - 10; r.vx = r.vy = 0; });
  G.cam.yaw = -Math.PI / 2; G.cam.pitch = 0.18; SFX.click();
  if (def.safe) { for (const dr of G.drones) dr.leave = true; G.heat = 0; }   // lay low: the cops don't follow you into the Tavern
  if (def.kind === 'tavern' && P.sayT <= 0) say(P, pick(['Two Narragansetts. One for the kid. Juice box for the kid.', 'Smells like 1997 in here.', 'Where is Derek?']), 2.6);
  if (def.kind === 'hq' && G.boss && !G.boss.dead) { announce(G.zone.boss.name.toUpperCase(), '#ffd700'); say(G.boss, pick(['Welcome to the factory, red clanker.', 'You walked in here? Bold.', 'Boston Dynamics builds. You break. Not today.']), 3.5); for (const r of G.robots) if (!r.dead && r.inside === def.room && r.kind !== 'civ') { r.alert = 10; r.target = P; } }
}
function leaveRoom() {
  const def = G.insideDef, P = G.player; if (!def || !G.inside) return;
  G.inside = null; G.insideDef = null; const dx = Math.cos(def.door.a), dy = Math.sin(def.door.a);
  P.inside = null; P.x = def.door.x + dx * 30; P.y = def.door.y + dy * 30; P.vx = P.vy = 0; G.cam.yaw = def.door.a;
  tavernCrew().forEach((r, i) => { r.inside = null; r.x = P.x + (i - 1) * 30; r.y = P.y + dy * 25; collideWorld(r, r.rad); });
  SFX.click();
}
const TAVERN_LINES = { bartender: ['What can I get ya?', 'Cash only, pal.', 'Derek\'s in the back. Where else.', 'Don\'t touch the TV remote.', 'Game\'s on at 7.'],
  regular: ['Wicked pissah game last night.', 'Sox gonna blow it again.', 'You\'re in my seat. Kidding. Sort of.', 'I been coming here since before you were assembled.', 'Who brought a kid?'] };
function spawnTavernNPCs() {
  const tv = G.world.tavern; if (!tv) return;
  const mk = (x, y, a, paint, kind, name) => { const r = new Robot(x, y, 'civ', { kind: 'civ', hp: 100, speed: 0, paint, name }); r.statik = kind; r.homeX = x; r.homeY = y; r.angle = a; r.chatT = rand(3, 12); r.inside = tv.room; G.robots.push(r); return r; };
  const rm = tv.room; mk(rm.x + rm.w - 50, rm.y + 130, Math.PI, '#e8e2d4', 'bartender');
  mk(tv.stools[1].x, tv.stools[1].y, 0, '#6b7c8f', 'regular'); mk(tv.stools[3].x, tv.stools[3].y, 0, '#8f6b4a', 'regular'); mk(rm.x + 63, rm.y + 128, Math.PI / 2, '#4a6b5a', 'regular');
}
function aiStatic(r, dt) {
  const d = dist(r.x, r.y, r.homeX, r.homeY); if (d > 4) { r.x += (r.homeX - r.x) * Math.min(1, dt * 4); r.y += (r.homeY - r.y) * Math.min(1, dt * 4); }
  r.vx = r.vy = 0; r.chatT -= dt; const P = G.player;
  if (r.chatT <= 0 && r.sayT <= 0 && G.inside && G.inside === r.inside && P && dist(P.x, P.y, r.x, r.y) < 260) { r.chatT = rand(10, 18); say(r, pick(TAVERN_LINES[r.statik] || TAVERN_LINES.regular), 2.8); }
}
// --- Derek Lane: 38, South Boston influencer, always at the bar with a drink. He launches $TYLER with you.
const DEREK_LINES = {
  idle: ['Hold on, I\'m live.', 'Smash that follow, kid.', '*sip* Motor-oil IPA. Wicked smooth.', 'This stool is my office.', '38 and still the most famous bot on L Street.',
    'Engagement is UP today.', 'Another round. Put it on the coin.', 'Sponsored by nobody. Yet.', 'Get my good side. Both sides.', 'You know who I am? Check the follower count.'],
  near: ['Tommy! Pull up a stool.', 'Is that the kid? He\'s got a face for content.', 'You bring the coin, I bring the followers.', 'Make it quick, I go live at 4.'],
  hurt: ['Not the face. The face is the brand.', 'Easy! I\'m holding a drink.', 'I\'m posting this.'],
  launch: ['We\'re live. Tagging every bot in Southie.', 'Posted. The comments are going nuts.', 'Derek Lane endorses $TYLER. Not financial advice. *sip*'],
};
function spawnDerek() {
  if (G.derek && !G.derek.dead) return G.derek; const w = G.world, d = w.depot; let spot = null;
  if (w.tavern) { const ds = w.tavern.derekSpot; spot = { x: ds.x, y: ds.y, a: ds.a, name: 'L STREET TAVERN', inside: w.tavern.room }; }
  else if (w.real && w.places) {   // the real bar closest to where you start
    let bd = 1e9; for (const p of w.places) if (p.k === 'bar') { const dd = dist(p.x, p.y, d.x, d.y); if (dd < bd) { bd = dd; spot = { x: p.x - Math.cos(p.a) * 6, y: p.y - Math.sin(p.a) * 6, a: p.a, name: p.n.toUpperCase() }; } }
  }
  if (!spot) { const v = pickVenue(300, 700, 'THE BAR', '#5fe0ff'); if (v) spot = { x: v.x, y: v.y, a: -Math.PI / 2, name: 'THE BAR' }; }
  if (!spot) return null;
  const s2 = spot.inside ? { x: spot.x, y: spot.y } : openSpotNear(spot.x, spot.y, 16);
  const r = new Robot(s2.x, s2.y, 'civ', { kind: 'civ', hp: 100, speed: 0, name: 'Derek Lane', paint: '#1f8a4c' });
  r.derek = true; r.inside = spot.inside || null; r.homeX = s2.x; r.homeY = s2.y; r.angle = spot.a; r.chatT = rand(4, 9); G.robots.push(r); G.derek = r; G.derekBar = { x: s2.x, y: s2.y, name: spot.name };
  return r;
}
function aiDerek(r, dt) {
  const P = G.player, d = dist(r.x, r.y, r.homeX, r.homeY);
  if (d > 6) { r.x += (r.homeX - r.x) * Math.min(1, dt * 3); r.y += (r.homeY - r.y) * Math.min(1, dt * 3); }
  r.vx = r.vy = 0; const pd = P ? dist(r.x, r.y, P.x, P.y) : 1e9;
  const face = pd < 220 ? Math.atan2(P.y - r.y, P.x - r.x) : r.angle; r.angle += clamp(angDiff(r.angle, face), -3 * dt, 3 * dt);
  r.chatT -= dt;
  if (r.chatT <= 0 && r.sayT <= 0 && !offscreen(r.x, r.y)) { r.chatT = rand(9, 16); say(r, pick(pd < 220 ? DEREK_LINES.near : DEREK_LINES.idle), 3); }
}
// --- Tyler: tiny human, kid in a suit, mascot of the coin. Follows Tommy on the right, rides along, can't be hurt.
const TY_LINES = {
  idle: ['I am the face of the coin.', 'Robo taxes are for suckers.', 'Buy the dip, Tommy.', 'Where is my business juice box.', 'Is Luclanka my mom now?', 'I would like a corner office.', 'Do robots have recess?', 'Tommy. My tie is crooked.', 'We are so back.', 'Wen lambo', 'I have a meeting at 3. It is a nap.', 'Boston Dynamics is mid.', 'Number go up.'],
  car: ['Booster seat, please.', 'Faster. FASTER.', 'Are we there yet?', 'Luclanka has shotgun. I have the window.'],
  hurt: ['HEY. Watch the suit!', 'That was rude.', 'I am telling the holders.', 'This suit is dry clean only!'],
  mission: ['Make me famous, Tommy.', 'Get my good side.', 'Number go up!', 'I was born for this. Last week.'],
};
function spawnTyler() {
  if (G.tyler && !G.tyler.dead) return G.tyler; const P = G.player; if (!P) return null;
  const r = new Robot(P.x + 42, P.y + 34, 'cd', { kind: 'civ', hp: 100, speed: 200, scale: 0.68, name: 'Tyler' });
  r.tyler = true; r.chatT = 10; r.goal = null; r.angle = P.angle; G.robots.push(r); G.tyler = r; return r;
}
function aiTyler(r, dt) {
  const P = G.player; if (!P) return; let dvx = 0, dvy = 0; const sp = r.speed;
  if (r.goal) {
    const d = dist(r.x, r.y, r.goal.x, r.goal.y);
    if (d > 14) { const s = Math.min(sp, d * 4); dvx = ((r.goal.x - r.x) / d) * s; dvy = ((r.goal.y - r.y) / d) * s; r.angle += clamp(angDiff(r.angle, Math.atan2(dvy, dvx)), -7 * dt, 7 * dt); }
    else if (r.goal.face !== undefined) r.angle += clamp(angDiff(r.angle, r.goal.face), -3 * dt, 3 * dt);
  } else {
    const danger = !!G.war || !!G.attack || G.robots.some((o) => !o.dead && o.target === P && dist(o.x, o.y, P.x, P.y) < 450);
    const slot = danger ? Math.PI * 1.1 : -Math.PI * 0.7, dd0 = danger ? 50 : 56;
    const tx = P.x + Math.cos(P.angle + slot) * dd0, ty = P.y + Math.sin(P.angle + slot) * dd0, dd = dist(r.x, r.y, tx, ty);
    if (dd > 26) { const s = dd > 300 ? sp * 1.4 : dd > 110 ? sp : sp * 0.7; dvx = ((tx - r.x) / dd) * s; dvy = ((ty - r.y) / dd) * s; r.angle += clamp(angDiff(r.angle, Math.atan2(dvy, dvx)), -7 * dt, 7 * dt); }
    else r.angle += clamp(angDiff(r.angle, P.angle), -3 * dt, 3 * dt);
    if (dist(r.x, r.y, P.x, P.y) > 1100 && offscreen(r.x, r.y)) { r.x = P.x - Math.cos(P.angle) * 50; r.y = P.y - Math.sin(P.angle) * 50; collideWorld(r, r.rad); }
  }
  steerAround(r, dt, dvx, dvy, sp);
  r.chatT -= dt;
  if (r.chatT <= 0) { r.chatT = rand(18, 32); if (r.sayT <= 0 && !offscreen(r.x, r.y)) say(r, pick(G.mission && !G.mission.done ? TY_LINES.mission : TY_LINES.idle), 2.8); }
}
function updateTyler(dt) {
  const r = G.tyler; if (!r || r.dead) return; const P = G.player, car = G.inCar;
  if (car && !car.dead && !r.goal && !P.dead) {
    if (!r.riding) { r.riding = true; say(r, pick(TY_LINES.car), 2); }
    r.x = car.x; r.y = car.y; r.vx = r.vy = 0; r.flash -= dt; r.sayT -= dt;
  } else if (r.riding) {
    r.riding = false; const a = (car || P).angle - Math.PI / 2;
    r.x = P.x + Math.cos(a) * 36; r.y = P.y + Math.sin(a) * 36; collideWorld(r, r.rad);
  }
}
function withTyler() { const t = G.tyler, P = G.player; return !!t && !t.dead && (t.riding || dist(t.x, t.y, P.x, P.y) < 140); }
function bdCrew(p, n, lines, alert = 10) { const out = spawnGangGroup(G.zone.id, p, n); for (const r of out) { r.alert = alert; r.target = G.player; r.lines = lines; } if (out[0]) say(out[0], pick(lines), 3); return out; }
// --- the South Boston story chain (after the rent): get $TYLER noticed, make it huge
const SB_CHAIN = ['sb_famous', 'sb_fud', 'sb_parade', 'sb_castle'];
const BD_LINES = {
  photobomb: ['Delete that.', 'Boston Dynamics does NOT do content.', 'A coin with a CHILD on it? Embarrassing.', 'Get his bad side.'],
  fud: ['$TYLER IS A RUG', 'We did our research. It is a baby.', 'Nobody touches our posters.', 'FUD is free speech, clanker.'],
  party: ['This party is cancelled.', 'Boston Dynamics owns Castle Island.', 'Rug the baby!', 'Your coin is a crime.'],
};
const STORY = {
  sb_famous: {
    info: ['Make Tyler Famous', "A tax-free coin needs eyeballs. Take Tyler to three Southie landmarks and get the photos. Stand still with him at each spot. Boston Dynamics won't like it."],
    start(m) {
      const spots = G.world.labels.filter((l) => !/HQ$/.test(l.text) && !(G.world.real && /BURYING|DOG PARK|PLAYGROUND|HEAD ISLAND|KELLY/.test(l.text))).sort((a, b) => dist(a.x, a.y, G.player.x, G.player.y) - dist(b.x, b.y, G.player.x, G.player.y));
      m.spots = spots.slice(0, 3).map((l) => { const o = openSpotNear(l.x, l.y); return { x: o.x, y: o.y, name: l.text, color: '#5fe0ff', done: false }; });
      if (m.spots.length < 2) return false;
      m.poseT = 0; m.reward = 500; m.resp = 60; m.timeLeft = 420; return true;
    },
    update(m, dt) {
      const P = G.player, s = m.spots.find((v) => !v.done); if (!s) return 'pass';
      if (dist(P.x, P.y, s.x, s.y) < 120 && !G.inCar) {
        if (!withTyler()) return nagGF(m, dt, 'Bring Tyler. He IS the content.');
        if (Math.hypot(P.vx, P.vy) < 25) {
          m.poseT += dt;
          if (m.poseT >= 3) {
            s.done = true; m.poseT = 0; sparks(P.x, P.y, 12, '#ffffff', 220); floatText(P.x, P.y - 70, '📸', '#ffffff');
            pumpCoin(1.6, rand(30, 60), `Tyler at ${s.name} is going viral`); say(G.tyler, pick(['Got my good side.', 'Post it. Now.', 'Tag me.']), 2.6);
            const n = m.spots.filter((v) => v.done).length;
            if (n === 1) { const p = findSpawn(220, 480, false, 20) || { x: s.x + 260, y: s.y }; bdCrew(p, 3, BD_LINES.photobomb); announce('BOSTON DYNAMICS PHOTOBOMB', '#eef1f5'); }
            if (n === 2) say(P, 'Luclanka, you are in every photo. Obviously.', 3);
          }
        } else m.poseT = Math.max(0, m.poseT - dt);
      }
    },
    objective(m) { const s = m.spots.find((v) => !v.done), i = m.spots.filter((v) => v.done).length + 1; return { title: 'MAKE TYLER FAMOUS', step: [Math.min(i, m.spots.length), m.spots.length], task: s ? `Photo shoot at ${s.name}` : 'Done', detail: m.poseT > 0 ? `Hold still... ${Math.max(0, 3 - m.poseT).toFixed(1)}s` : 'Walk into the blue ring with Tyler and stand still for 3 seconds.', timer: Math.ceil(m.timeLeft) + 's' }; },
    target(m) { const s = m.spots.find((v) => !v.done); return s && { x: s.x, y: s.y, color: s.color }; },
    markers(m, venue) { m.spots.forEach((v, i) => venue('photo' + i, v, 60)); },
  },
  sb_fud: {
    info: ['FUD on Broadway', 'Boston Dynamics plastered Southie with "$TYLER IS A RUG. PAY YOUR ROBO TAXES." posters. Paste $TYLER over every one. They left guards.'],
    start(m) {
      m.posters = []; for (let i = 0; i < 4; i++) { const v = pickVenue(320 + i * 120, 1500, 'FUD POSTER', '#ff4d4d'); if (v && !m.posters.some((p) => dist(p.x, p.y, v.x, v.y) < 250)) m.posters.push(v); }
      if (m.posters.length < 3) return false;
      for (const v of m.posters.slice(1)) { const g = spawnGangGroup(G.zone.id, { x: v.x + 40, y: v.y + 20 }, 2); for (const r of g) { r.homeX = v.x; r.homeY = v.y; r.lines = BD_LINES.fud; r.hit = true; } }
      m.tagT = 0; m.reward = 600; m.resp = 70; m.timeLeft = 420; return true;
    },
    update(m, dt) {
      const P = G.player, s = m.posters.find((v) => !v.done); if (!s) return 'pass';
      if (!G.inCar && dist(P.x, P.y, s.x, s.y) < 40) {
        m.tagT += dt; P.punch = 0.1;
        if (Math.random() < dt * 24) addP({ t: 'smoke', x: s.x + rand(-12, 12), y: s.y + rand(-12, 12), h: 18, vx: rand(-8, 8), vy: rand(-8, 8), life: 0.5, max: 0.5, size: 4, color: 'rgba(200,25,34,' });
        if (m.tagT > 1.8) {
          s.done = true; m.tagT = 0; G.world.tags.push({ x: s.x, y: s.y, text: pick(['$TYLER 🚀', 'TYLER 2 THE MOON', '$TYLER > BD', 'HODL TYLER']), rot: rand(-0.3, 0.3), color: '#c81922', size: 26 });
          if (R3 && R3.refreshGround) R3.refreshGround(); SFX.puff();
          const left = m.posters.filter((v) => !v.done).length; pumpCoin(1.35, rand(20, 40), left ? `FUD covered. ${left} to go` : 'All FUD covered');
          if (!left) say(G.player, 'Nobody FUDs my little guy.', 3);
        }
      } else m.tagT = Math.max(0, m.tagT - dt);
    },
    objective(m) { const done = m.posters.filter((v) => v.done).length; return { title: 'FUD ON BROADWAY', step: [Math.min(done + 1, m.posters.length), m.posters.length], task: `Paste ${COIN} over the FUD POSTER`, detail: m.tagT > 0 ? `Pasting... ${Math.max(0, 1.8 - m.tagT).toFixed(1)}s` : 'Stand on the red ring and hold still. Boston Dynamics guards are nearby.', timer: Math.ceil(m.timeLeft) + 's' }; },
    target(m) { const s = m.posters.find((v) => !v.done); return s && { x: s.x, y: s.y, color: s.color }; },
    markers(m, venue) { m.posters.forEach((v, i) => venue('fud' + i, v, 30)); },
  },
  sb_parade: {
    info: ['The $TYLER Parade', 'Southie\'s first robo-tax-free parade. Gold lowrider, Tyler in the back, Luclanka riding shotgun. Hit five hype stops on time. Hop (H) at a stop for extra hype. Boston Dynamics will try to crash the float.'],
    start(m) {
      const P = G.player; let p = null;
      for (const far of [420, 900, 2200]) for (let k = 0; k < 60 && !p; k++) { const q = randomRoadPoint(false); if (dist(q.x, q.y, P.x, P.y) > 120 && dist(q.x, q.y, P.x, P.y) < far && freeAt(q.x, q.y, 30)) p = q; }   // wider on the big real map (e.g. starting from Castle Island)
      if (!p) return false;
      const car = new Car(p.x, p.y, Math.atan2(G.world.nodes[p.e.b].y - G.world.nodes[p.e.a].y, G.world.nodes[p.e.b].x - G.world.nodes[p.e.a].x), { t: CAR_TYPES.find((t) => t.type === 'lowrider'), color: '#d4a017' }); car.parked = true; G.cars.push(car); m.car = car;
      m.stops = []; let from = p;
      for (let i = 0; i < 5; i++) { let v = null; for (let k = 0; k < 60 && !v; k++) { const q = randomRoadPoint(false), d = dist(q.x, q.y, from.x, from.y); if (d > 380 && d < 900 && !G.world.inWater(q.x, q.y)) v = q; } if (!v) break; m.stops.push({ x: v.x, y: v.y, name: 'HYPE STOP ' + (i + 1), color: '#ffd25a', done: false }); from = v; }
      if (m.stops.length < 3) return false;
      m.phase = 'board'; m.reward = 700; m.resp = 80; m.timeLeft = 9999; m.chased = false; return true;
    },
    update(m, dt) {
      const P = G.player, c = m.car;
      if (c.dead) return 'fail:The parade float got wrecked.';
      if (m.phase === 'board') { if (G.inCar === c) { m.phase = 'drive'; m.timeLeft = 30 + m.stops.length * 22; say(G.tyler, 'Wave at my public, Tommy.', 3); announce('PARADE IS LIVE', '#ffd25a'); } return; }
      const s = m.stops.find((v) => !v.done); if (!s) return 'pass';
      if (G.inCar === c && dist(c.x, c.y, s.x, s.y) < 80) {
        if (!withTyler()) return nagGF(m, dt, 'Tyler has to be on the float.');
        s.done = true; const hop = !!c.hop; m.timeLeft += 6;
        pumpCoin(hop ? 1.4 : 1.25, hop ? rand(80, 120) : rand(40, 70), hop ? 'HOP! The crowd lost it' : `Crowd at ${s.name}`);
        const n = m.stops.filter((v) => v.done).length;
        if (n === 2 && !m.chased) { m.chased = true; spawnGangCar(G.zone.id); spawnGangCar(G.zone.id); announce('BOSTON DYNAMICS IS CHASING THE FLOAT', '#eef1f5'); }
        if (n === 3) say(G.gf, 'Babe I am literally on the float. This is my moment.', 3);
      }
    },
    objective(m) { const N = m.stops.length + 1; if (m.phase === 'board') return { title: `THE ${COIN} PARADE`, step: [1, N], task: 'Get in the gold lowrider (E)', detail: 'Tyler and Luclanka hop in with you.' }; const n = m.stops.filter((v) => v.done).length; return { title: `THE ${COIN} PARADE`, step: [Math.min(n + 2, N), N], task: `Drive the float to HYPE STOP ${Math.min(n + 1, m.stops.length)}`, detail: 'Drive through the yellow ring. Press H at a stop to hop for extra hype.', timer: Math.ceil(m.timeLeft) + 's' }; },
    target(m) { if (m.phase === 'board' && G.inCar !== m.car) return { x: m.car.x, y: m.car.y, color: '#ffd25a' }; const s = m.stops.find((v) => !v.done); return s && { x: s.x, y: s.y, color: s.color }; },
    markers(m, venue, L) { if (m.phase === 'board' && G.inCar !== m.car) L.push({ key: 'float', x: m.car.x, y: m.car.y, r: 44, color: '#ffd25a', beam: true, label: 'THE FLOAT', follow: m.car }); else { const s = m.stops.find((v) => !v.done); if (s) venue('stop' + s.name, s, 70); } },
  },
  sb_castle: {
    info: ['Castle Island Pump Party', 'Throw the $TYLER launch party at Castle Island. No robo taxes at the door. Boston Dynamics is coming to shut it down. Hold the party through three waves.'],
    start(m) {
      const lab = G.world.labels.find((l) => l.text === 'CASTLE ISLAND');
      const v = lab ? openSpotNear(lab.x, lab.y + 60, 60) : pickVenue(800, 1600, 'PUMP PARTY', '#7CFC8A'); if (!v) return false;
      let spot = null; for (let k = 0; k < 40 && !spot; k++) { const x = v.x + rand(-80, 80), y = v.y + rand(-80, 80); if (freeAt(x, y, 24) && !G.world.inWater(x, y)) spot = { x, y }; }
      spot = spot || v; m.party = { x: spot.x, y: spot.y, name: 'PUMP PARTY', color: '#7CFC8A', done: false };
      m.phase = 'go'; m.wave = 0; m.members = []; m.waveT = 0; m.away = 0; m.reward = 1000; m.resp = 120; m.timeLeft = 9999; return true;
    },
    update(m, dt) {
      const P = G.player, pt = m.party, d = dist(P.x, P.y, pt.x, pt.y);
      if (m.phase === 'go') {
        if (d < 110 && !G.inCar) {
          if (!withTyler()) return nagGF(m, dt, 'The party needs its mascot. Bring Tyler.');
          if (!withGF()) return nagGF(m, dt);
          m.phase = 'hold'; m.waveT = 2.5; G.gf.goal = { x: pt.x - 30, y: pt.y + 20, face: 0 }; G.tyler.goal = { x: pt.x + 20, y: pt.y - 10, face: Math.PI };
          announce('PUMP PARTY', '#7CFC8A'); say(G.tyler, 'Welcome to my party. Please buy my coin.', 3.5);
        }
        return;
      }
      if (d > 300) { m.away += dt; if (m.away > 12) return 'fail:You left the party. Boston Dynamics took the speakers.'; if (Math.floor(m.away * 2) % 4 === 0) nagGF(m, dt, 'Get back to the party!'); } else m.away = 0;
      m.members = m.members.filter((r) => !r.dead);
      if (!m.members.length) {
        if (m.wave >= 3) return 'pass';
        m.waveT -= dt;
        if (m.waveT <= 0) {
          m.wave++; m.waveT = 3; const n = 2 + m.wave * 2;
          for (let k = 0; k < 2; k++) { const p = findSpawn(380, 700, false, 20) || { x: pt.x + rand(-400, 400), y: pt.y - 400 }; m.members.push(...bdCrew(p, Math.ceil(n / 2), BD_LINES.party, 12)); }
          announce(`WAVE ${m.wave}/3`, '#eef1f5'); if (m.wave > 1) pumpCoin(1.5, rand(150, 300), 'The party is trending');
        }
      }
    },
    objective(m) { if (m.phase === 'go') return { title: 'CASTLE ISLAND PUMP PARTY', step: [1, 4], task: 'Bring Tyler and Luclanka to Castle Island', detail: 'Get out of the car at the green ring.' }; const left = m.members.filter((r) => !r.dead).length; return { title: 'CASTLE ISLAND PUMP PARTY', step: [Math.min(m.wave + 1, 4), 4], task: `Hold the party: Boston Dynamics wave ${Math.max(1, m.wave)}/3`, detail: left ? `${left} Boston Dynamics left. Scrap them and stay inside the green ring.` : 'Next wave incoming. Stay at the party.' }; },
    target(m) { return { x: m.party.x, y: m.party.y, color: '#7CFC8A' }; },
    markers(m, venue, L) { L.push({ key: 'party', x: m.party.x, y: m.party.y, r: m.phase === 'go' ? 60 : 300, color: '#7CFC8A', beam: m.phase === 'go', big: m.phase !== 'go', label: m.phase === 'go' ? 'PUMP PARTY' : null }); },
    finish() {
      const c = save.coin || (save.coin = { mcap: 0, holders: 0 }); c.mcap = Math.max(Math.round(c.mcap * 2), 6900000); c.holders = Math.max(c.holders + 2000, 4200);
      sbStory().done = true;
      cineSeq([
        { title: `${COIN} IS TRENDING`, sub: `${fmtBig(c.mcap)} and climbing. ${c.holders.toLocaleString('en-US')} holders. Somebody in Back Bay just bought a billion of it.`, dur: 6 },
        { title: 'BOSTON DYNAMICS IS FURIOUS', sub: 'They are calling it a rug on every channel. They are also quietly buying it.', dur: 5 },
        { title: 'THE EXTERNAL REVENUE SERVICE', sub: "Luclanka's idea: turn the coin into a company outside the robot government's reach. The ERS. Humans do the work, robots finally take a nap, and Tyler is the face of it.", dur: 7, fn: () => { if (G.tyler) say(G.tyler, 'I will need a bigger suit.', 3.5); } },
        { title: 'NEXT: BACK BAY', sub: 'South Boston is done. The ERS needs its first big backers, and Back Bay has them. Coming soon. Tyler would like a brownstone.', dur: 6 },
      ]);
    },
  },
};
for (const [k, v] of Object.entries(STORY)) MISSION_INFO[k] = v.info;
Object.assign(MISSION_ICON, { sb_famous: '📸', sb_fud: '🧻', sb_parade: '🎉', sb_castle: '🏰' });
// --- campaign route shown on the zone map. Only South Boston is playable for now (see docs/CAMPAIGN.md).
const CAMPAIGN = [
  { name: 'South Boston', short: 'Southie', where: 'Massachusetts', zone: 'southie', blurb: 'Sick of robo taxes, Tommy spends his last dollar on Tyler, pays Luclanka’s rent with a memecoin, and starts a feud with Boston Dynamics.' },
  { name: 'Back Bay', short: 'Brownstones', where: 'Massachusetts', blurb: 'Old money, brunch, and the first big backers of the ERS.' },
  { name: 'Seaport', short: 'Innovation District', where: 'Massachusetts', blurb: 'Glass towers and venture bots who have never seen a coin this dumb.' },
  { name: 'Somersworth', short: 'The Hilltop City', where: 'New Hampshire', blurb: 'The crew heads north. Quiet mill town, loud memecoin.' },
  { name: 'Portsmouth', short: 'Seacoast', where: 'New Hampshire', blurb: 'Tugboats, brick sidewalks and a harbor full of new holders.' },
  { name: 'Wolfeboro', short: 'Lake Winnipesaukee', where: 'New Hampshire', blurb: 'Lake houses, boat parades and the oldest summer money in America.' },
  { name: 'Miami', short: 'For the winter', where: 'Florida', blurb: 'The crew winters in Miami. Tyler gets a tiny linen suit.' },
  { name: 'Tommy’s HQ', short: 'Home', where: 'New Hampshire', blurb: 'Back to New Hampshire, rich. Tommy and Luclanka build ERS headquarters and its human workforce.' },
];

function missionAvailable() { return !G.attract && G.running && !!(G.world.city || G.world.real) && !!G.gf && !G.gf.dead && (!G.mission || G.mission.done) && G.missionCD <= 0 && !G.war && !G.attack && !(G.boss && !G.boss.dead); }
function missionFeasible(ty) { void ty; return true; }
function nextMissionType() {
  if (isSouthie()) { if (!save.rentPaid) return 'rent'; const st = sbStory(); if (st.step < SB_CHAIN.length) return SB_CHAIN[st.step]; }   // South Boston story first
  const n = save.missionsDone || 0, base = n < MISSION_TYPES.length ? n : (n * 7 + G.zi) % MISSION_TYPES.length;
  for (let k = 0; k < MISSION_TYPES.length; k++) { const ty = MISSION_TYPES[(base + k) % MISSION_TYPES.length]; if (missionFeasible(ty)) return ty; }
  return 'shop';
}
function openSpotNear(x, y, r = 26) {
  if (freeAt(x, y, r) && !G.world.inWater(x, y)) return { x, y };
  for (let d = 40; d <= 900; d += 40) for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (freeAt(px, py, r) && !G.world.inWater(px, py)) return { x: px, y: py }; }
  return { x, y };
}
function pickVenue(minD, maxD, name, color) {
  const P = G.player; let p = null;
  for (let k = 0; k < 80 && !p; k++) { const q = randomRoadPoint(true), d = dist(q.x, q.y, P.x, P.y); if (d >= minD && d <= maxD && freeAt(q.x, q.y, 22) && !G.world.inWater(q.x, q.y)) p = q; }
  for (let k = 0; k < 80 && !p; k++) { const q = randomRoadPoint(true); if (dist(q.x, q.y, P.x, P.y) >= minD * 0.5 && freeAt(q.x, q.y, 18) && !G.world.inWater(q.x, q.y)) p = q; }
  return p && { x: p.x, y: p.y, name, color: color || GF_PAINT, done: false };
}
function pricey(x) { return Math.round((x * (1 + G.zone.difficulty * 0.35)) / 10) * 10; }
function simpPay(amount, what) {
  const m = G.mission, P = G.player, g = G.gf;
  if (G.cash < amount) { if (g) say(g, pick(['Declined?? DECLINED??', `You don't have ${fmtCash(amount)}??`, 'Embarrassing. For you.']), 3); SFX.click(); return false; }
  G.cash -= amount; if (m) m.spent += amount; save.simpSpent = (save.simpSpent || 0) + amount;
  floatText(P.x, P.y - 40, '-' + fmtCash(amount), GF_PAINT); if (g) { hearts(g, 4); say(g, pick(GF_LINES.happy), 2.5); } SFX.cash(); addRespect(5);
  if (what) toast(`💳 ${what} · ${fmtCash(amount)}`);
  return true;
}
function startMission(type) {
  const P = G.player, g = G.gf, m = { type, t: 0, done: false, timeLeft: 240, title: MISSION_INFO[type][0], line: MISSION_INFO[type][1], spent: 0, resp: 50, reward: 0, nagT: 0 };
  if (!g) return;
  if (type === 'shop') {
    m.resp = 60; m.stops = []; const names = SHOP_NAMES.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < 3; i++) { const v = pickVenue(350 + i * 150, 1400, names[i]); if (v) { v.price = pricey([80, 120, 200][i]); m.stops.push(v); } }
    if (m.stops.length < 2) { toast("She can't decide where to shop. Try again in a minute."); G.missionCD = 3; return; }
    m.line = `She needs "a few things". ${m.stops.length} stores, her picks, your card. Keep her close and get out of the car to pay.`;
  } else if (type === 'nails') {
    m.resp = 60; m.venue = pickVenue(600, 1500, 'NAIL SALON'); if (!m.venue) { toast('Every salon is booked. Try again in a minute.'); G.missionCD = 3; return; }
    m.phase = 'go'; m.wait = 0; m.away = 0; m.harassT = 7; m.harassed = false; m.price = pricey(100); m.timeLeft = 260;
  } else if (type === 'openhouse') {
    m.resp = 80; m.venue = pickVenue(900, 1700, 'OPEN HOUSE', '#ffd25a'); if (!m.venue) { toast('The listing just went pending. Try again in a minute.'); G.missionCD = 3; return; }
    m.rooms = []; const v = m.venue, angs = [0, 1.26, 2.51, 3.77, 5.03];
    for (let i = 0; i < 3; i++) { for (const a0 of angs) { const a = a0 + i * 0.4, x = v.x + Math.cos(a) * 72, y = v.y + Math.sin(a) * 72; if (freeAt(x, y, 14) && !G.world.inWater(x, y) && !m.rooms.some((r) => dist(r.x, r.y, x, y) < 50)) { m.rooms.push({ x, y, name: ROOM_NAMES[i], done: false }); break; } } }
    if (!m.rooms.length) m.rooms.push({ x: v.x, y: v.y, name: 'KITCHEN', done: false });
    m.phase = 'go'; m.price = pricey(250); m.timeLeft = 300;
  } else if (type === 'shower') {
    m.resp = 100; m.items = [];
    const wants = [['BAKERY', 'Cake (WELCOME LITTLE CLANKER)', 60, '#ffd25a'], ['PARTY STORE', 'The BIG balloons', 40, '#7CFC8A'], ['TOY STORE', 'A nice gift', 90, '#5fe0ff']];
    for (const [nm, what, pr, col] of wants) { const v = pickVenue(350, 1300, nm, col); if (v) { v.what = what; v.price = pricey(pr); m.items.push(v); } }
    const parks = G.world.parks.filter((p) => !p.field && p.w > 110 && p.h > 110 && dist(p.x + p.w / 2, p.y + p.h / 2, P.x, P.y) > 500);
    const pk = parks.length ? pick(parks) : null;
    m.party = pk ? { x: pk.x + pk.w / 2, y: pk.y + pk.h / 2, name: 'THE SHOWER', color: GF_PAINT, done: false } : pickVenue(700, 1500, 'THE SHOWER');
    if (m.items.length < 2 || !m.party) { toast("Servonique isn't answering. Try again in a minute."); G.missionCD = 3; return; }
    m.timeLeft = 330;
  } else if (type === 'brunch') {
    m.resp = 60; m.venue = pickVenue(500, 1300, 'BRUNCH', '#ffd25a'); if (!m.venue) { toast('Two-hour wait everywhere. Try again in a minute.'); G.missionCD = 3; return; }
    const spots = G.world.labels.filter((l) => !/HQ$/.test(l.text) && dist(l.x, l.y, m.venue.x, m.venue.y) > 450);
    const sp = spots.length ? pick(spots) : (G.world.labels[0] || { x: m.venue.x, y: m.venue.y, text: 'THE CORNER' });
    m.spot = { x: sp.x, y: sp.y, name: sp.text, color: '#5fe0ff' }; m.phase = 'go'; m.wait = 0; m.poseT = 0; m.price = pricey(80); m.timeLeft = 300;
  } else if (type === 'rent') {
    m.resp = 100; m.timeLeft = 9999; m.phase = 'derek'; m.wait = 0; m.mcap = 69; m.bag = 0;
    m.title = RENT_TITLE; m.line = "You spent your last dollar on Tyler. Luclanka's Clankmo is at -$412 CTA dollars, so the $1000 goes to her roommate Madaclank. Objective: launch a memecoin with Derek Lane, starring Tyler."; m.storyT = 0;
    const dk = spawnDerek(); m.bar = dk && G.derekBar ? { x: G.derekBar.x, y: G.derekBar.y, name: G.derekBar.name, color: '#5fe0ff' } : null;
    m.crewSpot = pickVenue(220, 520, 'YOUR HOMIES', '#c81922');
    if (!m.crewSpot || !m.bar) { G.missionCD = 3; return; }
    m.crew = [];
    for (let i = 0; i < 2; i++) { let p = null; for (let k = 0; k < 20 && !p; k++) { const x = m.crewSpot.x + rand(-40, 40), y = m.crewSpot.y + rand(-40, 40); if (freeAt(x, y, 16)) p = { x, y }; } if (p) { const r = spawnCD(p.x, p.y); r.homeX = p.x; r.homeY = p.y; r.rentCrew = true; m.crew.push(r); } }
    m.shills = []; const SHILL = [['X SPACE', '#ffffff'], ['THE DISCORD', '#8a8cff'], ['TIKTOK LIVE', '#ff4fd8']];
    for (let i = 0; i < 3; i++) { const v = pickVenue(300 + i * 120, 1400, SHILL[i][0], SHILL[i][1]); if (v) m.shills.push(v); }
    m.exchange = pickVenue(400, 1400, 'THE EXCHANGE', '#7CFC8A');
    if (!m.crew.length || m.shills.length < 2 || !m.exchange) { G.missionCD = 3; return; }
  } else if (STORY[type]) {
    if (!STORY[type].start(m)) { toast('Not right now. Try again in a minute.'); G.missionCD = 3; return; }
  } else if (type === 'ex') {
    m.resp = 90;
    const p = findSpawn(700, 1300, false, 22); if (!p) { toast('He left her on read. Try again in a minute.'); G.missionCD = 3; return; }
    const r = spawnGangMember(G.zone.id, p.x, p.y); r.heavy = true; r.scale = 1.3; r.hp = r.maxHp = (90 + G.zone.difficulty * 12) * 2.5; r.weapon = pick(['smg', 'shotgun', 'rifle']); r.name = pick(EX_NAMES); r.hit = true; r.alert = 0; r.lines = EX_LINES;
    spawnGangGroup(G.zone.id, p, 2); m.target = r; m.line = `${r.name} keeps sliding into Luclanka's DMs. He's across town with his boys. Make him stop.`;
  }
  G.mission = m; if (type !== 'rent') cineSeq([{ kicker: STORY[type] ? `${COIN} STORY · SOUTH BOSTON` : 'NEW ERRAND', title: m.title, sub: m.line, btn: 'Start' }]); SFX.setMood(G.zi, 1); SFX.fanfare();
  if (STORY[type]) { if (G.tyler) say(G.tyler, pick(TY_LINES.mission), 3); } else say(g, pick(GF_LINES[{ openhouse: 'house' }[type] || type]), 3.2);
  if (type === 'rent') { cineSeq([{ kicker: 'MISSION 1 · SOUTH BOSTON', title: RENT_TITLE, sub: "You spent your last dollar on Tyler, and Luclanka's Clankmo is at -$412 CTA dollars, so the rent goes to her roommate Madaclank. Objective: launch a memecoin with Derek Lane, the Southie influencer who never leaves L Street Tavern. Tyler is the face. Follow the mission box at the top.", btn: "Let's go" }]); afterStory(() => announce('RENT IS DUE', '#ff5fb8')); }
}
function passMission() {
  const m = G.mission; m.done = true; G.cash += m.reward || 0; addRespect(m.resp); save.missionsDone = (save.missionsDone || 0) + 1; G.missionCD = 25;
  if (G.gf) { G.gf.goal = null; hearts(G.gf, 7); }
  if (G.tyler) G.tyler.goal = null;
  if (m.type === 'rent') { save.rentPaid = true; for (const h of m.crew || []) h.rentCrew = false; cineSeq([{ title: 'THE PLAN', sub: `Rent is paid and ${COIN} is live: a coin the robot government can't tax. Luclanka is in as Tommy's partner. Now make it huge: get Tyler noticed and out-hype Boston Dynamics.`, dur: 7, fn: () => { if (G.gf) say(G.gf, 'Ok. I\'m in. Partners. Fifty-fifty. Babe.', 4); } }]); }
  if (STORY[m.type]) { const st = sbStory(); st.step = Math.max(st.step, SB_CHAIN.indexOf(m.type) + 1); if (STORY[m.type].finish) STORY[m.type].finish(); }
  const coinTxt = save.coin ? ` · ${COIN} ${fmtBig(save.coin.mcap)}` : '';
  banner(m.type === 'rent' ? 'RENT PAID' : STORY[m.type] ? 'MISSION PASSED' : 'ERRAND COMPLETE', (m.reward ? `+${fmtCash(m.reward)} · ` : '') + `LUV +${m.resp}` + (m.spent ? ` · you spent ${fmtCash(m.spent)}` : '') + (STORY[m.type] || m.type === 'rent' ? coinTxt : '')); SFX.fanfare(); SFX.setMood(G.zi, 0); writeSave();
}
function failMission(why) {
  const m = G.mission; m.done = true; m.failed = true; G.missionCD = 15;
  if (G.gf) { G.gf.goal = null; say(G.gf, pick(GF_LINES.mad), 3.5); }
  if (G.tyler) G.tyler.goal = null;
  if (STORY[m.type]) { G.missionCD = 6; banner('MISSION FAILED', why || ''); } else { addRespect(-15); banner('SHE IS NOT HAPPY', why || ''); } SFX.setMood(G.zi, 0);
  if (m.type === 'ex' && m.target) m.target.hit = false;
  if (m.type === 'rent') { G.missionCD = 6; for (const h of m.crew || []) { h.rentCrew = false; if (!h.dead && h.follow && G.homies.length > homieCap()) { h.follow = false; G.homies = G.homies.filter((x) => x !== h); } } }
}
function nagGF(m, dt, msg) { m.nagT -= dt; if (m.nagT <= 0) { m.nagT = 4; toast(msg || 'Luclanka is not with you. Go get her.'); } }
function crewNear() { const P = G.player; return G.homies.some((h) => !h.dead && (h.riding || dist(h.x, h.y, P.x, P.y) < 170)); }
function updateMission(dt) {
  G.missionCD -= dt;
  if ((!G.mission || G.mission.done) && isSouthie() && sbStory().intro && !save.rentPaid && !storyBusy() && missionAvailable()) startMission('rent');   // first mission starts itself after the opening
  const m = G.mission; if (!m || m.done) return; const P = G.player, g = G.gf;
  m.t += dt; m.timeLeft -= dt;
  if (P.dead) return failMission(STORY[m.type] ? 'You got scrapped. Boston Dynamics posted about it.' : 'You got scrapped. She posted about it.');
  if (m.timeLeft <= 0) return failMission(STORY[m.type] ? 'Out of time. The hype died.' : "Out of time. She's texting her friends about you.");
  if (!g || g.dead) return failMission('Luclanka left.');
  const near = withGF();
  if (m.type === 'shop') {
    const s = m.stops.find((v) => !v.done); if (!s) return passMission();
    if (dist(P.x, P.y, s.x, s.y) < 48) {
      if (G.inCar) nagGF(m, dt, 'Get out of the car to pay.');
      else if (!near) nagGF(m, dt);
      else { if (!simpPay(s.price, s.name)) return failMission('Card declined. She saw.'); s.done = true; const left = m.stops.filter((v) => !v.done).length; if (left) toast(`${left} more store${left === 1 ? '' : 's'}. She's "just looking".`); }
    }
  } else if (m.type === 'nails') {
    const v = m.venue;
    if (m.phase === 'go') {
      if (dist(P.x, P.y, v.x, v.y) < 70) { if (G.inCar) nagGF(m, dt, 'Park it. Get out.'); else if (!near) nagGF(m, dt); else { m.phase = 'wait'; g.goal = { x: v.x, y: v.y, face: rand(0, TAU) }; say(g, pick(GF_LINES.nails), 3); toast('Hold her purse. Stay close to the salon for 25 seconds.'); } }
    } else {
      const d = dist(P.x, P.y, v.x, v.y);
      if (d < 200) { m.wait += dt; m.away = Math.max(0, m.away - dt * 0.5); } else { m.away += dt; if (m.away > 20) return failMission('You left her at the salon. She took a robo-Uber. She is not answering.'); }
      m.harassT -= dt;
      if (m.harassT <= 0 && !m.harassed) {
        m.harassed = true; const p = findSpawn(260, 560, false, 20) || { x: v.x + 320, y: v.y };
        for (const r of spawnGangGroup(G.zone.id, p, 3)) { r.alert = 12; r.target = P; r.lines = ['Hey girl, ditch the toaster', 'That your man? Yikes', 'Shawty got chrome tips!', 'Come ride with us, Luclanka', 'He pays for that? Lol']; say(r, pick(r.lines), 3); }
        toast(`${G.zone.gang.name} are catcalling her. Handle it.`); announce('HANDLE IT', GF_PAINT);
      }
      if (m.wait >= 25) { g.goal = null; if (!simpPay(m.price, 'Chrome French tips')) return failMission('Card declined. In front of the nail tech.'); return passMission(); }
    }
  } else if (m.type === 'openhouse') {
    const v = m.venue;
    if (m.phase === 'go') {
      if (dist(P.x, P.y, v.x, v.y) < 70) { if (G.inCar) nagGF(m, dt, 'Park it. Get out.'); else if (!near) nagGF(m, dt); else { m.phase = 'tour'; say(g, 'Omg. Ok. Act like we can afford this.', 3); toast('Tour the rooms with her. Follow the markers.'); } }
    } else if (m.phase === 'tour') {
      const rm = m.rooms.find((r) => !r.done);
      if (!rm) { m.phase = 'offer'; say(g, "The realtor's looking at us. Put in an offer. BABE.", 3.5); toast(`Deposit: ${fmtCash(m.price)}. Walk back to the sign with her.`); }
      else if (dist(P.x, P.y, rm.x, rm.y) < 40) { if (!near) nagGF(m, dt); else { rm.done = true; say(g, pick(GF_LINES.house), 2.5); hearts(g, 2); const left = m.rooms.filter((r) => !r.done).length; if (left) toast(`${rm.name} ✓ · ${left} room${left === 1 ? '' : 's'} left`); } }
    } else if (dist(P.x, P.y, v.x, v.y) < 60) {
      if (!near) nagGF(m, dt); else { if (!simpPay(m.price, 'Earnest money deposit')) return failMission('Pre-approval denied. In front of the realtor.'); say(g, 'We are literally homeowners (pending)', 3); return passMission(); }
    }
  } else if (m.type === 'shower') {
    const left = m.items.filter((i) => !i.done);
    if (left.length) {
      for (const it of left) if (dist(P.x, P.y, it.x, it.y) < 48) {
        if (G.inCar) nagGF(m, dt, 'Get out of the car to buy it.');
        else if (!near) nagGF(m, dt);
        else { if (!simpPay(it.price, it.what)) return failMission('Card declined. The shower is ruined.'); it.done = true; say(g, pick(GF_LINES.shower), 2.5); const n = m.items.filter((i) => !i.done).length; toast(n ? `${it.what} ✓ · ${n} to go` : "Everything's in the car. GO."); }
        break;
      }
    } else if (dist(P.x, P.y, m.party.x, m.party.y) < 95) {
      if (!near) nagGF(m, dt); else { say(g, 'WELCOME LITTLE CLANKER!! Ok everyone act surprised', 3.5); hearts(g, 10); return passMission(); }
    }
  } else if (m.type === 'brunch') {
    const v = m.venue;
    if (m.phase === 'go') {
      if (dist(P.x, P.y, v.x, v.y) < 70) { if (G.inCar) nagGF(m, dt, 'Park it. Get out.'); else if (!near) nagGF(m, dt); else { if (!simpPay(m.price, 'Bottomless brunch for two')) return failMission('Card declined. Before the mimosas.'); m.phase = 'eat'; g.goal = { x: v.x, y: v.y, face: rand(0, TAU) }; say(g, pick(GF_LINES.brunch), 3); toast('Brunch. Stay with her for 12 seconds.'); } }
    } else if (m.phase === 'eat') {
      if (dist(P.x, P.y, v.x, v.y) < 160) m.wait += dt;
      if (m.wait >= 12) { m.phase = 'photo'; g.goal = null; say(g, `Now a pic at ${m.spot.name} for the grid`, 3); toast(`Photo op: ${m.spot.name}. Stand still with her for 3 seconds.`); }
    } else if (dist(P.x, P.y, m.spot.x, m.spot.y) < 110 && !G.inCar) {
      if (!near) nagGF(m, dt);
      else if (Math.hypot(P.vx, P.vy) < 25) { m.poseT += dt; if (m.poseT >= 3) { floatText(P.x, P.y - 50, '📸', '#ffffff'); sparks(P.x, P.y, 10, '#ffffff', 200); toast('Posted. 3 likes. One is her mom.'); say(g, 'Cute. Delete the one with your eyes closed.', 3); return passMission(); } }
      else m.poseT = Math.max(0, m.poseT - dt);
    }
  } else if (m.type === 'rent') {
    const alive = m.crew.filter((h) => !h.dead);
    if (m.phase !== 'derek' && m.phase !== 'crew' && m.phase !== 'pay' && !alive.length) return failMission('Your homies got scrapped. The coin died with them.');
    m.storyT += dt;
    const beat = (t, who, line, d = 3.6) => { if (m.storyT - dt < t && m.storyT >= t && who && !who.dead) say(who, line, d); };
    beat(7.5, g, 'Babe. Rent is due. $1000.');
    beat(10.5, g, 'And you spent our last dollar on a... tiny man?', 3.5);
    beat(13.5, P, 'He was on sale, baby. Look at his little tie.', 3.5);
    beat(14.5, G.tyler, 'It is a clip-on.', 2.5);
    beat(18, g, 'Ok so my Clankmo is at negative 412 CTA dollars. Long story.', 4);
    beat(22.5, g, "Don't pay ME. Clankmo it straight to Madaclank. My roommate.", 4);
    if (m.storyT - dt < 22.5 && m.storyT >= 22.5) toast('💸 Clankmo: Luclanka\'s balance is -$412 CTA. Rent goes to her roommate Madaclank.');
    beat(27, P, 'I got you, Luclanka. Me and Derek Lane got a plan.', 3.5);
    beat(30.5, g, 'Derek Lane? The guy who LIVES at the bar? Oh my god.', 3);
    if (m.phase === 'derek') {
      const dk = G.derek;
      if (dk && dist(P.x, P.y, m.bar.x, m.bar.y) < 90 && !G.inCar) {
        if (!m.metDerek) { m.metDerek = true; cineSeq([{ kicker: 'MEET', title: 'DEREK LANE', sub: "38. South Boston influencer. 41K followers, most of them bots, which is fine, he's a bot too. Never seen without a drink. He holds court at the back table of L Street Tavern every day, and he'll post anything for a round.", btn: "Let's launch", fn: () => say(dk, 'Tommy! Is that the kid? That face is a COIN.', 4) }]); }
        else if (!withTyler()) nagGF(m, dt, 'Bring Tyler. Derek wants him in the post.');
        else { m.wait += dt; if (Math.random() < dt * 10) addP({ t: 'text', x: m.bar.x + rand(-40, 40), y: m.bar.y + rand(-20, 20), vx: 0, vy: -40, life: 1, max: 1, text: pick(['🚀', 'LFG', '🍺', '$TYLER', '📸', '👔']), color: '#5fe0ff' });
          if (m.wait >= 4) { m.phase = 'crew'; m.wait = 0; m.mcap = 4200; save.coin = { mcap: 4200, holders: 12 }; announce('$TYLER LAUNCHED', '#5fe0ff'); SFX.fanfare(); say(dk, pick(DEREK_LINES.launch), 3.5); say(G.tyler, 'I am on the blockchain now.', 3); toast(G.inside ? 'Derek posted it. $TYLER is live. Head back outside and round up your 2 homies to shill it.' : 'Derek posted it. $TYLER is live. Round up your 2 homies to shill it.'); } }
      } else m.wait = Math.max(0, m.wait - dt);
    } else if (m.phase === 'crew') {
      if (!alive.length) return failMission('Your homies got scrapped before the launch.');
      for (const h of alive) if (!h.follow && dist(P.x, P.y, h.x, h.y) < 110) { h.follow = true; G.homies.push(h); if (h.weapon === 'fists') h.weapon = 'pistol'; say(h, pick(['Tommy! We got a play', 'Bro. Memecoin. Tyler is the logo.', "Look at that little suit. That's a coin, fam.", 'Ticker is $TYLER. Trust.', 'No robo tax on a memecoin, fam.']), 3); SFX.pickup(); }
      if (alive.every((h) => h.follow)) { m.phase = 'shill'; toast('Homies in. Shill $TYLER in three places with your crew.'); say(g, pick(GF_LINES.rent), 3); }
    } else if (m.phase === 'shill') {
      const sp = m.shills.find((v) => !v.done);
      if (!sp) { m.phase = 'cashout'; m.bag = RENT + 250; announce('SELL A SLIVER. HOLD THE REST.', '#7CFC8A'); toast(`Sell just enough for rent (${fmtCash(m.bag)}) at the exchange. The crew holds the rest.`); }
      else if (dist(P.x, P.y, sp.x, sp.y) < 70 && !G.inCar) {
        if (!crewNear()) nagGF(m, dt, 'Your homies need to be here to shill.');
        else {
          sp.done = true; m.mcap = Math.round(m.mcap * rand(2.1, 2.5)); save.coin = { mcap: m.mcap, holders: (save.coin ? save.coin.holders : 12) + randi(20, 45) }; floatText(P.x, P.y - 50, '📈 $TYLER ' + fmtBig(m.mcap), '#7CFC8A'); SFX.cash();
          for (const h of alive) if (!h.sayT || h.sayT <= 0) { say(h, pick(['Ape in!!', 'This is not financial advice', 'Next 1000x', 'Dev is based', 'Few understand']), 2.5); break; }
          const left = m.shills.filter((v) => !v.done).length;
          if (left) { const p = findSpawn(250, 520, false, 20) || { x: sp.x + 300, y: sp.y }; for (const r of spawnGangGroup(G.zone.id, p, 2)) { r.alert = 10; r.target = P; r.lines = ['A coin with a CHILD on it? Dumping.', 'Boston Dynamics says: rug.', 'Nice baby. Weird coin.', 'Jeeting on you, red clanker']; say(r, pick(r.lines), 3); } toast(`Pumped. ${left} more to go. Boston Dynamics is coming to dump on it. Your homies have your back.`); }
        }
      }
    } else if (m.phase === 'cashout') {
      if (dist(P.x, P.y, m.exchange.x, m.exchange.y) < 70 && !G.inCar) { G.cash += m.bag; floatText(P.x, P.y - 50, '+' + fmtCash(m.bag), '#7CFC8A'); SFX.cash(); m.phase = 'pay'; say(alive[0] || P, 'We sold 2%. We hold the rest. Diamond servos.', 3); setTimeout(() => toast('Rent money secured. The crew is holding the rest of the $TYLER bag. Now Clankmo Madaclank.'), 800); }
    } else if (m.phase === 'pay') {
      if (near && !G.inCar) {
        if (!simpPay(RENT, 'Clankmo to @Madaclank · "luclanka rent 🏠"')) { G.cash = Math.max(G.cash, RENT); return; }
        announce('CLANKMO SENT', '#3d95ce'); say(g, 'Did Madaclank get it? Screenshot it. Babe. Husband material. Almost.', 4); say(P, "Rent's handled, baby. Always.", 3.5); hearts(g, 12);
        setTimeout(() => toast('💬 Madaclank: "got it. tell her the dishes are still in the sink"'), 2600);
        return passMission();
      }
      nagGF(m, dt, 'Find Luclanka so she can watch you Clankmo Madaclank.');
    }
  } else if (STORY[m.type]) {
    const r = STORY[m.type].update(m, dt);
    if (r === 'pass') return passMission(); if (typeof r === 'string' && r.startsWith('fail:')) return failMission(r.slice(5));
  } else if (m.type === 'ex') { if (m.target.dead) { say(g, 'Omg. He was kind of a loser anyway.', 3); return passMission(); } }
}
function missionObjective() {
  const m = G.mission; if (!m || m.done) return null; const t = Math.max(0, Math.ceil(m.timeLeft));
  if (m.type === 'shop') { const s = m.stops.find((v) => !v.done), left = m.stops.filter((v) => !v.done).length; return `RETAIL THERAPY · ${s ? s.name + ' · ' + fmtCash(s.price) : ''} · ${left} left · ${t}s`; }
  if (m.type === 'nails') return m.phase === 'go' ? `MANI-PEDI · take her to the salon · ${t}s` : `MANI-PEDI · hold her purse ${Math.ceil(Math.max(0, 25 - m.wait))}s · stay close · ${t}s`;
  if (m.type === 'openhouse') { if (m.phase === 'go') return `OPEN HOUSE · take her to the showing · ${t}s`; const rm = m.rooms.find((r) => !r.done); return m.phase === 'tour' ? `OPEN HOUSE · tour the ${rm ? rm.name : 'house'} · ${t}s` : `OPEN HOUSE · deposit ${fmtCash(m.price)} at the sign · ${t}s`; }
  if (m.type === 'shower') { const left = m.items.filter((i) => !i.done); return left.length ? `BABY SHOWER · pick up ${left.map((i) => i.name.toLowerCase()).join(', ')} · ${t}s` : `BABY SHOWER · get to the party · ${t}s`; }
  if (m.type === 'brunch') return m.phase === 'go' ? `BRUNCH · take her to brunch · ${fmtCash(m.price)} · ${t}s` : m.phase === 'eat' ? `BRUNCH · ${Math.ceil(Math.max(0, 12 - m.wait))}s of mimosas · ${t}s` : `PHOTO OP · ${m.spot.name} · stand still with her · ${t}s`;
  if (m.type === 'rent') { const sp = m.shills.find((v) => !v.done), T = RENT_TITLE;
    const tvn = G.world.tavern, inT = !!G.inside && G.insideDef === tvn;
    const O = { derek: tvn ? (inT ? [1, 'Meet Derek Lane in the back', 'He\'s at the back table with a drink, like always. Bring Tyler over and stand with Derek for 4 seconds.'] : [1, 'Launch $TYLER with Derek Lane at L Street Tavern', `Corner of L Street and East 8th. Press ${input.touchMode ? 'ENTER' : PAD.on ? 'A' : 'B'} at the door to go in.`])
        : [1, `Launch $TYLER with Derek Lane at ${m.bar ? m.bar.name : 'the bar'}`, "He's at the bar with a drink, like always. Bring Tyler and stand with Derek for 4 seconds."],
      crew: [2, 'Round up your 2 homies', 'They are under the red YOUR HOMIES marker. Just walk up to them.'],
      shill: [3, `Shill $TYLER at ${sp ? sp.name : 'the next spot'}`, `Walk into the ring with your crew. $TYLER is at ${fmtBig(m.mcap)}. Boston Dynamics will try to dump on it.`],
      cashout: [4, `Cash out ${fmtCash(m.bag)} at THE EXCHANGE`, 'Sell just enough for rent. The crew holds the rest.'],
      pay: [5, 'Clankmo $1000 to Madaclank', "Stand next to Luclanka so she sees you send her roommate the rent."] }[m.phase];
    return { title: T, step: [O[0], 5], task: O[1], detail: O[2] }; }
  if (m.type === 'rent') { const sp = m.shills.find((v) => !v.done), cap = ' · $TYLER ' + fmtBig(m.mcap);
    return "PAY LUCLANKA'S RENT ($1000) · " + ({ derek: G.world.tavern ? (G.inside ? '1/5 meet Derek Lane in the back' : '1/5 launch $TYLER with Derek Lane at L Street Tavern') : `1/5 launch $TYLER with Derek Lane at ${m.bar ? m.bar.name.toLowerCase() : 'the bar'}`, crew: '2/5 round up your homies', shill: `3/5 shill it: ${sp ? sp.name : ''}` + cap, cashout: `4/5 cash out ${fmtCash(m.bag)} at the exchange`, pay: '5/5 Clankmo $1000 to Madaclank, her roommate (stand with Luclanka)' })[m.phase]; }
  if (STORY[m.type]) return STORY[m.type].objective(m);
  if (m.type === 'ex') return `THE EX · scrap ${m.target.name} · ${t}s`;
  return null;
}
function missionTarget() {
  const m = G.mission; if (!m || m.done) return null;
  const pt = (v) => v && { x: v.x, y: v.y, color: v.color || GF_PAINT };
  if (m.type === 'shop') return pt(m.stops.find((v) => !v.done));
  if (m.type === 'nails') return pt(m.venue);
  if (m.type === 'openhouse') return m.phase === 'tour' ? pt(m.rooms.find((r) => !r.done)) : pt(m.venue);
  if (m.type === 'shower') { const left = m.items.filter((i) => !i.done); if (!left.length) return pt(m.party); let best = null, bd = 1e9; for (const it of left) { const d = dist(it.x, it.y, G.player.x, G.player.y); if (d < bd) { bd = d; best = it; } } return pt(best); }
  if (m.type === 'brunch') return m.phase === 'photo' ? pt(m.spot) : pt(m.venue);
  if (m.type === 'rent') { if (m.phase === 'crew') { const h = m.crew.find((x) => !x.dead && !x.follow); return h ? { x: h.x, y: h.y, color: '#c81922' } : null; } if (m.phase === 'derek') return G.world.tavern && !G.inside ? { x: G.world.tavern.door.x, y: G.world.tavern.door.y, color: '#3ddc84' } : pt(m.bar); if (m.phase === 'shill') return pt(m.shills.find((v) => !v.done)); if (m.phase === 'cashout') return pt(m.exchange); return G.gf.riding ? null : { x: G.gf.x, y: G.gf.y, color: GF_PAINT }; }
  if (STORY[m.type]) return STORY[m.type].target(m);
  if (m.type === 'ex') return { x: m.target.x, y: m.target.y, color: '#ff4d4d' };
  return null;
}
function buildMarkers() {
  const L = []; try { updateRoute(G.rdt || 0.016); } catch (e) { console.error(e); }
  if (G.attract || !G.player) { G.markers = L; return; }
  if (missionAvailable() && !G.gf.riding) L.push({ key: 'giver', x: G.gf.x, y: G.gf.y, r: 24, color: GF_PAINT, beam: false });
  const m = G.mission;
  const venue = (key, v, r = 34) => { if (v && !v.done) L.push({ key, x: v.x, y: v.y, r, color: v.color || GF_PAINT, beam: true, label: v.name }); };
  if (m && !m.done) {
    if (m.type === 'shop') m.stops.forEach((v, i) => venue('shop' + i, v));
    if (m.type === 'nails') venue('salon', m.venue, m.phase === 'go' ? 34 : 60);
    if (m.type === 'openhouse') { if (m.phase === 'tour') m.rooms.forEach((r, i) => venue('room' + i, r, 22)); else venue('house', m.venue); }
    if (m.type === 'shower') { const left = m.items.filter((i) => !i.done); if (left.length) left.forEach((v, i) => venue('item' + v.name, v)); else venue('party', m.party, 70); }
    if (m.type === 'brunch') { if (m.phase === 'photo') venue('photo', m.spot, 60); else venue('brunch', m.venue, m.phase === 'go' ? 34 : 60); }
    if (m.type === 'rent') { if (m.phase === 'crew') { const h = m.crew.find((x) => !x.dead && !x.follow); if (h) L.push({ key: 'crew', x: h.x, y: h.y, r: 40, color: '#c81922', beam: true, label: 'YOUR HOMIES', follow: h }); } if (m.phase === 'derek') { if (G.world.tavern && !G.inside) L.push({ key: 'tavern', x: G.world.tavern.door.x, y: G.world.tavern.door.y, r: 40, color: '#3ddc84', beam: true, label: 'L STREET TAVERN' }); else venue('bar', m.bar, 60); } if (m.phase === 'shill') m.shills.forEach((v, i) => venue('shill' + i, v, 50)); if (m.phase === 'cashout') venue('exch', m.exchange, 50); if (m.phase === 'pay' && !G.gf.riding) L.push({ key: 'rent', x: G.gf.x, y: G.gf.y, r: 30, color: GF_PAINT, beam: true, label: 'CLANKMO MADACLANK' }); }
    if (STORY[m.type]) STORY[m.type].markers(m, venue, L);
    if (m.type === 'ex' && !m.target.dead) L.push({ key: 'ex', x: m.target.x, y: m.target.y, r: 30, color: '#ff4d4d', beam: false, follow: m.target });
  }
  if (G.war) { const c = blockCenter(G.war.block); L.push({ key: 'war', x: c.x, y: c.y, r: 190, color: '#ff4d4d', beam: false, big: true }); }
  if (G.attack) { const c = blockCenter(G.attack.block); L.push({ key: 'attack', x: c.x, y: c.y, r: 190, color: '#ffb000', beam: true, big: true }); }
  if (G.waypoint && !G.inside) L.push({ key: 'wp', x: G.waypoint.x, y: G.waypoint.y, r: 40, color: '#b44dff', beam: true, label: 'WAYPOINT' });
  G.markers = L;
}
function updateTerritory(dt) {
  if (G.attract) return;
  updateWar(dt); updateAttacks(dt); updateIncome(dt); updateHomies(dt); updateGF(dt); updateTyler(dt); updateMission(dt); buildMarkers();
  if (G.cine) { G.cine.t -= dt; if (G.cine.t <= 0) { G.cine = null; nextCine(); } }
}
// ---- the mission box: what you're doing, which step, what to do next, where it is
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
function objParts(o) {
  if (!o) return null; if (typeof o === 'object') return o;
  const parts = String(o).split(' · '), title = parts.shift(), out = { title, task: '', detail: '' };
  const rest = []; for (const p of parts) { const m = /^(\d+)\/(\d+) (.*)$/.exec(p); if (m && !out.step) { out.step = [+m[1], +m[2]]; out.task = m[3]; } else if (/^\d+s$/.test(p)) out.timer = p; else rest.push(p); }
  if (!out.task) out.task = rest.shift() || ''; out.detail = rest.join(' · ');
  out.task = out.task.charAt(0).toUpperCase() + out.task.slice(1); return out;
}
function updateMissionBox() {
  const m = G.mission, live = m && !m.done, P = G.player; let o = null;
  if (live) o = objParts(missionObjective());
  else if (missionAvailable() && !storyBusy()) {
    const nt = nextMissionType();
    o = { title: 'NEXT JOB', task: (MISSION_INFO[nt] ? MISSION_INFO[nt][0] : 'Luclanka wants something'), detail: input.touchMode ? 'Walk up to Luclanka or Tyler and tap TALK.' : PAD.on ? 'Walk up to Luclanka or Tyler and press A.' : 'Walk up to Luclanka or Tyler and press B.', next: true };
  }
  const box = $('mission-box'), on = !!o && !storyBusy() && !(P && P.dead);
  if (hudCache.mbOn !== on) { hudCache.mbOn = on; box.classList.toggle('hidden', !on); $('objective').classList.toggle('hidden', on); }
  if (!on) return;
  setText('mb-title', o.title); setText('mb-step', o.step ? `STEP ${o.step[0]}/${o.step[1]}` : o.next ? 'TALK (B)' : 'MISSION');
  setText('mb-task', o.task);
  let where = ''; const tgt = live ? missionTarget() : (G.gf && !G.gf.riding ? { x: G.gf.x, y: G.gf.y } : null);
  if (tgt && P) { const d = dist(P.x, P.y, tgt.x, tgt.y), rel = angDiff(G.cam.yaw, Math.atan2(tgt.y - P.y, tgt.x - P.x)); where = d < 70 ? 'You are here' : `${ARROWS[((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8]} ${Math.round(d * 0.05)}m`; }
  setText('mb-where', where); setText('mb-detail', [o.detail, o.timer ? '⏱ ' + o.timer : ''].filter(Boolean).join('   '));
  const n = o.step ? o.step[1] : 0, k = o.step ? o.step[0] : 0, key = n + ':' + k;
  if (hudCache.mbSteps !== key) { hudCache.mbSteps = key; const el = $('mb-steps'); el.textContent = ''; for (let i = 1; i <= n; i++) { const d = document.createElement('i'); d.className = i < k ? 'done' : i === k ? 'now' : ''; el.appendChild(d); } }
}
function territoryObjective() {
  const z = G.zone;
  const mo = missionObjective(); if (mo) return typeof mo === 'object' ? `${mo.title} · ${mo.task}` : mo;
  if (missionAvailable()) { if (isSouthie() && !save.rentPaid) return RENT_TITLE; const nt = nextMissionType(); if (STORY[nt]) return `NEXT ${COIN} JOB: ${MISSION_INFO[nt][0].toUpperCase()} · talk to Luclanka or Tyler (B)`; return 'LUCLANKA WANTS SOMETHING · walk up to her and press B'; }
  if (G.war) { const w = G.war; return (w.outT > 0 ? `GET BACK TO THE BLOCK · ${Math.ceil(12 - w.outT)}s · ` : '') + `GANG WAR · wave ${Math.max(1, w.wave)}/3 · ${w.members.length} left`; }
  if (G.attack) return `DEFEND YOUR TURF · ${G.attack.members.length} attackers · ${Math.ceil(G.attack.t)}s`;
  if (G.liberated && isSouthie()) return 'Southie is yours. Back Bay is coming soon.';
  if (G.liberated) return G.zi < ZONES.length - 1 ? (save.unlocked > G.zi + 1 ? `Turf liberated! Open the MAP to roll into ${ZONES[G.zi + 1].name}` : 'Turf liberated!') : 'All of New England is yours. Free roam, clanker.';
  if (G.bossSpawned) return G.world.hqIn && !G.inside ? `Go inside the ${z.gang.name} HQ on East First and take down ${z.boss.name}` : `Take down ${z.boss.name} at the ${z.gang.name} HQ`;
  if (turfOn()) { const tc = turfCounts(); return `Take over ${z.short}: ${tc.owned}/${turfNeeded()} blocks · scrap 3 ${z.gang.name} on a block to start a war`; }
  return `Scrap ${z.kills - G.kills} more ${z.gang.name}`;
}

// ---------------------------------------------------------------- 3D helpers
function headPos(r, off) { const p = R3 ? worldToScreen(r.x, r.y, 80 * r.scale + off) : worldToScreen(r.x, r.y - r.rad - 14 - off); if (!r.riding && (r.inside || null) !== (G.inside || null)) p.vis = false; return p; }   // no labels or speech through the walls of another room
function bakeGround(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const saved = ctx; ctx = c.getContext('2d'); ctx.setTransform(size / W, 0, 0, size / H, 0, 0);
  try { drawGround({ x0: -1e5, y0: -1e5, x1: 1e5, y1: 1e5 }, () => true, () => true); } finally { ctx = saved; }
  return c;
}
const BOT_H = 72, CAR_H = 40, DRONE_H = 70;
function aimSolve() {
  const ray = R3 && R3.aimRay ? R3.aimRay() : null; if (!ray) return null;
  const P = G.player, hl = Math.hypot(ray.dx, ray.dy) || 1e-6; let t = 1800, hit = null;
  if (ray.dh < -1e-4) t = Math.min(t, -ray.oh / ray.dh);                              // ground
  const wt = rayWalls(ray.ox, ray.oy, ray.ox + ray.dx * t, ray.oy + ray.dy * t); if (wt < 1) t *= wt;   // buildings
  for (const r of G.robots) {
    if (r.dead || r === P || r.riding || r.tyler || r.gf || isCD(r)) continue;
    const ct = segCircle(ray.ox, ray.oy, ray.ox + ray.dx * t, ray.oy + ray.dy * t, r.x, r.y, r.rad + 3); if (ct < 0 || ct > 1) continue;
    const tt = ct * t, h = ray.oh + ray.dh * tt; if (h >= -2 && h <= BOT_H * r.scale + 4) { t = tt; hit = r; }
  }
  for (const d of G.drones) { const ct = segCircle(ray.ox, ray.oy, ray.ox + ray.dx * t, ray.oy + ray.dy * t, d.x, d.y, 20); if (ct < 0 || ct > 1) continue; const tt = ct * t, h = ray.oh + ray.dh * tt; if (Math.abs(h - DRONE_H) < 24) { t = tt; hit = d; } }
  void hl; return { x: ray.ox + ray.dx * t, y: ray.oy + ray.dy * t, h: Math.max(0, ray.oh + ray.dh * t), hit };
}
function aimAssist(base, cone) {
  const P = G.player; let best = null, bs = cone;
  for (const r of G.robots) {
    if (r.dead || r === P || r.kind === 'civ' || isCD(r) || r.riding) continue;
    const d = dist(P.x, P.y, r.x, r.y); if (d > 620) continue;
    const da = Math.abs(angDiff(base, Math.atan2(r.y - P.y, r.x - P.x))) + d / 6000;
    if (da < bs && los(P.x, P.y, r.x, r.y)) { bs = da; best = r; }
  }
  for (const d of G.drones) { const dd = dist(P.x, P.y, d.x, d.y); if (dd > 520) continue; const da = Math.abs(angDiff(base, Math.atan2(d.y - P.y, d.x - P.x))); if (da < bs) { bs = da; best = d; } }
  G.assistTarget = best; return best ? Math.atan2(best.y - P.y, best.x - P.x) : base;
}
function drawCompass(tgt, s) {
  const P = G.player, on = s.vis && s.x > 30 && s.x < SW - 30 && s.y > 60 && s.y < SH - 30;
  ctx.save(); ctx.fillStyle = tgt.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  if (on) { ctx.translate(s.x, s.y - 70 + Math.sin(G.time * 5) * 4); ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-8, -4); ctx.lineTo(8, -4); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else {
    const rel = angDiff(G.cam.yaw, Math.atan2(tgt.y - P.y, tgt.x - P.x)), R = Math.min(SW, SH) * 0.36;
    ctx.translate(SW / 2 + Math.sin(rel) * R, SH / 2 - Math.cos(rel) * R); ctx.rotate(rel);
    ctx.globalAlpha = 0.85 + Math.sin(G.time * 6) * 0.15;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(-11, 9); ctx.lineTo(0, 3); ctx.lineTo(11, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.rotate(-rel); ctx.globalAlpha = 1; ctx.font = '12px "Permanent Marker", cursive'; ctx.textAlign = 'center'; ctx.lineWidth = 3; const t = Math.round(dist(P.x, P.y, tgt.x, tgt.y) * 0.05) + 'm'; ctx.strokeText(t, 0, 24); ctx.fillStyle = '#fff'; ctx.fillText(t, 0, 24);
  }
  ctx.restore();
}
function draw3DExtras(P) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // health bars of nearby hurt bots
  for (const r of G.robots) {
    if (r.dead || r === P || r.hp >= r.maxHp || r.kind === 'boss' || dist(r.x, r.y, P.x, P.y) > 900) continue;
    const s = worldToScreen(r.x, r.y, 76 * r.scale); if (!s.vis) continue;
    const f = clamp(r.hp / r.maxHp, 0, 1); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(s.x - 16, s.y, 32, 5); ctx.fillStyle = r.kind === 'civ' ? '#ddd' : r.paint || '#f44'; ctx.fillRect(s.x - 16, s.y, 32 * f, 5);
  }
  // floating text & damage numbers
  for (const p of G.particles) {
    if (p.t !== 'text' && p.t !== 'dmg') continue;
    const f = clamp(p.life / p.max, 0, 1), s = worldToScreen(p.x, p.y, (p.h || 60) + (p.max - p.life) * 60); if (!s.vis) continue;
    ctx.globalAlpha = Math.min(1, f * 2.5); ctx.font = `${p.t === 'dmg' ? (p.big ? 22 : 16) : 18}px "Permanent Marker", cursive`;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(p.text, s.x, s.y); ctx.fillStyle = p.color; ctx.fillText(p.text, s.x, s.y); ctx.globalAlpha = 1;
  }
  // crosshair
  if (P && !P.dead && !(G.inCar && WEAP[G.weapon].melee)) {
    const A = !G.inCar && G.aim, s = A ? worldToScreen(A.x, A.y, A.h) : worldToScreen(P.x + Math.cos(P.angle) * 380, P.y + Math.sin(P.angle) * 380, 40);
    if (s.vis && G.hitMarkT > 0) { G.hitMarkT -= G.rdt || 0.016; const k = 10 + (0.12 - G.hitMarkT) * 60; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.5; ctx.beginPath(); for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { ctx.moveTo(s.x + dx * 5, s.y + dy * 5); ctx.lineTo(s.x + dx * k, s.y + dy * k); } ctx.stroke(); }
    if (s.vis) {
      const locked = A ? !!A.hit : Math.abs(angDiff(P.angle, G.cam.yaw)) > 0.01;
      ctx.strokeStyle = locked ? '#ff4d4d' : 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, locked ? 9 : 12, 0, TAU); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    }
  }
}

// ---------------------------------------------------------------- main loop
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  const vw = window.innerWidth, vh = window.innerHeight;
  // Phones are always played horizontal: in portrait the whole page is rotated 90° clockwise so the game is landscape.
  const rot = vh > vw && matchMedia('(pointer:coarse)').matches && !document.body.classList.contains('norot');
  G.rot = rot; const body = document.body; body.classList.toggle('rot', rot);
  if (rot) { body.style.width = vh + 'px'; body.style.height = vw + 'px'; body.style.transform = `translate(${vw}px, 0) rotate(90deg)`; }
  else { body.style.width = ''; body.style.height = ''; body.style.transform = ''; }
  SW = rot ? vh : vw; SH = rot ? vw : vh;
  body.classList.toggle('small', SW <= 820 || SH <= 500); body.classList.toggle('compact', SH <= 430);
  canvas.width = Math.floor(SW * DPR); canvas.height = Math.floor(SH * DPR);
  canvas.style.width = SW + 'px'; canvas.style.height = SH + 'px';
  if (R3) R3.resize(SW, SH);
}
window.addEventListener('orientationchange', () => setTimeout(resize, 60));
window.addEventListener('resize', resize);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; G.rdt = dt;
  try { pollPad(dt); } catch (e) { console.error(e); }
  if (G.running && !G.paused && !G.dialog) { let sdt = dt; if (G.hitStop > 0) { G.hitStop -= dt; sdt = dt * 0.12; } if (G.wheel) sdt *= 0.08; update(sdt); }
  else input.pressed = handlePausedKeys(input.pressed);
  SFX.engine(G.running && !G.paused && !!G.inCar, G.inCar ? G.inCar.speed : 0);
  if (G.running) { render(); if (!G.attract) { updateHUD(); renderMinimap(); } }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- game controllers (Gamepad API: Switch Pro / Joy-Con, Xbox, PlayStation…)
// Positions follow the standard layout: 0 bottom face, 1 right face, 2 left face, 3 top face, 4 LB/L, 5 RB/R, 6 LT/ZL, 7 RT/ZR,
// 8 select/minus, 9 start/plus, 10 L3, 11 R3, 12–15 d-pad up/down/left/right.
const padDz = (v, d = 0.2) => Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d);
const padName = (id) => (String(id || '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)) || 'Controller';
window.addEventListener('gamepadconnected', (e) => toast('🎮 ' + padName(e.gamepad.id) + ' connected · + / Start opens the menu'));
window.addEventListener('gamepaddisconnected', () => { toast('🎮 Controller disconnected'); if (!padList().length) setPad(false); });
window.addEventListener('mousemove', (e) => { if (PAD.on && Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 6) setPad(false); });
function padList() { try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((g) => g && g.connected !== false); } catch (e) { return []; } }
function setPad(on) {
  if (PAD.on === on) return; PAD.on = on; document.body.classList.toggle('pad', on);
  if (on) { input.touchMode = false; setTouchUI(false); input.mouse.down = false; input.mouse.inside = false; }
  else padFocus(null);
}
function padRumble(strong, weak, ms) { for (const g of padList()) { try { const a = g.vibrationActuator; if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); } catch (e) {} } }
const padHidden = (id) => { const e = $(id); return !e || e.classList.contains('hidden'); };
// Which menu the controller should drive right now (null = gameplay).
function padUI() {
  const acct = document.querySelector('.acct-back'); if (acct) return acct;
  for (const id of ['screen-help', 'screen-shop', 'screen-map', 'screen-pause', 'screen-title']) if (!padHidden(id)) return $(id);
  if (!padHidden('vice-menu')) return $('vice-menu');
  return null;
}
function padFocus(el) {
  if (PAD.focus && PAD.focus !== el) PAD.focus.classList.remove('pad-focus');
  PAD.focus = el; if (!el) return;
  el.classList.add('pad-focus');
  try { el.focus({ preventScroll: true }); } catch (e) {}
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
}
function padTargets(root) {
  return [...root.querySelectorAll('button, a[href], input, select, textarea, .zone-card')].filter((e) => {
    if (e.disabled || e.matches('.locked, [aria-hidden=true], [tabindex="-1"]')) return false;
    const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden';
  });
}
function padMove(root, dx, dy) {
  const list = padTargets(root); if (!list.length) return;
  const cur = list.includes(PAD.focus) ? PAD.focus : null;
  if (!cur) { padFocus(list.find((e) => e.matches('.zone-card.current, .zone-card:not(.locked)')) || list.find((e) => e.matches('.primary, .go')) || list[0]); return; }
  const c = cur.getBoundingClientRect(), cx = c.x + c.width / 2, cy = c.y + c.height / 2;
  let best = null, bs = Infinity;
  for (const e of list) {
    if (e === cur) continue;
    const r = e.getBoundingClientRect(), ex = r.x + r.width / 2 - cx, ey = r.y + r.height / 2 - cy;
    const along = ex * dx + ey * dy, across = Math.abs(ex * dy - ey * dx);
    if (along <= 4) continue;
    const sc = along + across * 2.5; if (sc < bs) { bs = sc; best = e; }
  }
  if (best) { padFocus(best); SFX.click && SFX.click(); }
}
function padActivate(el) {
  SFX.init(); SFX.resume();
  if (el.matches('input[type=checkbox], input[type=radio]')) { el.click(); return; }
  if (el.matches('input, textarea, select')) { el.focus(); return; }
  const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerType: 'mouse', isPrimary: true, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
  el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); el.click();
}
const PAD_BACK = { 'screen-help': 'btn-help-close', 'screen-shop': 'btn-shop-close', 'screen-map': 'btn-map-back', 'screen-pause': 'btn-resume' };
function pollPad(dt) {
  const pads = padList(); if (!pads.length) { PAD.prev = []; return; }
  const B = [], ax = [0, 0, 0, 0];
  for (const g of pads) {
    g.buttons.forEach((b, i) => { B[i] = B[i] || b.pressed || b.value > 0.5; });
    for (let i = 0; i < 4; i++) { const v = g.axes[i] || 0; if (Math.abs(v) > Math.abs(ax[i])) ax[i] = v; }
  }
  let lt = 0, rt = 0; for (const g of pads) { lt = Math.max(lt, (g.buttons[6] && g.buttons[6].value) || 0); rt = Math.max(rt, (g.buttons[7] && g.buttons[7].value) || 0); }
  PAD.B = B; PAD.lx = padDz(ax[0]); PAD.ly = padDz(ax[1]); PAD.rx = padDz(ax[2], 0.15); PAD.ry = padDz(ax[3], 0.15); PAD.lt = lt > 0.1 ? lt : 0; PAD.rt = rt > 0.1 ? rt : 0;
  const was = PAD.prev, hit = (i) => B[i] && !was[i];
  if (!PAD.on && (B.some(Boolean) || PAD.lx || PAD.ly || PAD.rx || PAD.ry)) setPad(true);
  PAD.prev = B.slice();
  if (!PAD.on) return;
  // story box: A / B / + continue
  if (G.dialog) { if (hit(0) || hit(1) || hit(9)) storyNext(); return; }
  if (CM.on) { cmPad(B, hit, dt); return; }
  const ui = padUI();
  if (ui) {
    input.padFire = false;
    PAD.navT -= dt;
    let dx = (B[15] ? 1 : 0) - (B[14] ? 1 : 0), dy = (B[13] ? 1 : 0) - (B[12] ? 1 : 0);
    if (!dx && !dy) { if (Math.abs(PAD.lx) > 0.5) dx = Math.sign(PAD.lx); else if (Math.abs(PAD.ly) > 0.5) dy = Math.sign(PAD.ly); }
    const dpHit = hit(12) || hit(13) || hit(14) || hit(15);
    if ((dx || dy) && (dpHit || PAD.navT <= 0)) { padMove(ui, dx, dy); PAD.navT = dpHit ? 0.38 : 0.2; }
    else if (!dx && !dy) PAD.navT = 0;
    if (!PAD.focus || !ui.contains(PAD.focus) || !padTargets(ui).includes(PAD.focus)) { const l = padTargets(ui); padFocus(l.find((e) => e.matches('.zone-card.current, .zone-card:not(.locked)')) || l.find((e) => e.matches('.primary, .go')) || l[0] || null); }
    if (Math.abs(PAD.ry) > 0.2) { const sc = ui.querySelector('.help-panel, .panel, .acct') || ui; sc.scrollTop += PAD.ry * 900 * dt; }
    if (hit(0) && PAD.focus) padActivate(PAD.focus);
    else if (hit(1) || (hit(9) && ui.id === 'screen-pause')) {
      if (ui.id === 'vice-menu') toggleViceMenu(false);
      else if (PAD_BACK[ui.id]) padActivate($(PAD_BACK[ui.id]));
      else if (ui.classList.contains('acct-back')) { const x = ui.querySelector('.x'); if (x) x.click(); }
    }
    return;
  }
  padFocus(null);
  if (!G.running || G.attract || G.paused || !G.player) { input.padFire = false; return; }
  // camera: right stick (squared for fine aim near the centre)
  if (R3 && (PAD.rx || PAD.ry)) {
    const k = G.sens || 1, cx = Math.sign(PAD.rx) * PAD.rx * PAD.rx, cy = Math.sign(PAD.ry) * PAD.ry * PAD.ry;
    G.cam.yaw += cx * 3.1 * k * G.rdt; G.cam.pitch = clamp(G.cam.pitch + cy * 1.9 * k * G.rdt, PITCH_MIN, PITCH_MAX); G.cam.lookT = G.time;
  }
  input.padFire = G.inCar ? !!B[5] : PAD.rt > 0.35;
  if (!G.inCar && PAD.lt > 0.3) {   // ZL / LT: soft lock-on to the nearest threat near the crosshair
    let best = null, bs = 0.5; const P = G.player;
    for (const r of G.robots) { if (r.dead || r === P || r.kind === 'civ' || r.cd || r.gf || r.tyler || r.riding || (r.inside || null) !== (G.inside || null)) continue; const d = dist(r.x, r.y, P.x, P.y); if (d > 700) continue; const da = Math.abs(angDiff(G.cam.yaw, Math.atan2(r.y - P.y, r.x - P.x))); const sc = da + d / 3000; if (sc < bs) { bs = sc; best = r; } }
    if (best) { G.cam.yaw += angDiff(G.cam.yaw, Math.atan2(best.y - P.y, best.x - P.x)) * (1 - Math.exp(-7 * G.rdt)); G.lockT = best; } else G.lockT = null;
  } else G.lockT = null;
  const pr = input.pressed;
  if (hit(0)) { if (!G.inCar && placeHere()) pr.KeyB = true; else pr.KeyE = true; }   // A: enter a place / talk, else get in or out of a car
  if (hit(1) && !G.inCar) pr.ShiftLeft = true;                                      // B: dash (held in a car = handbrake)
  if (hit(2)) pr.KeyR = true;                                                         // X: recruit / radio in a car
  if (hit(3)) pr.KeyG = true;                                                         // Y: grenade
  if (hit(4) || hit(14)) pr.KeyQ = true;                                              // L / d-pad left: previous weapon
  if ((hit(5) && !G.inCar) || hit(15)) cycleWeapon(1);                                // R / d-pad right: next weapon (R fires in a car)
  if (hit(8) || hit(13)) pr.KeyM = true;                                              // minus / d-pad down: map
  if (hit(9)) pr.Escape = true;                                                       // plus / start: pause
  if (hit(10) || hit(11)) pr.KeyH = true;                                             // stick click: horn / hop
  if (hit(12)) pr.KeyV = true;                                                        // d-pad up: vices
}
function handlePausedKeys(pr) {
  if (pr.Escape && !$('screen-shop').classList.contains('hidden')) { closeStore(); return {}; }
  if ((pr.Escape || pr.KeyP) && G.running && !G.attract && $('screen-map').classList.contains('hidden')) togglePause();
  else if (pr.Escape && !$('screen-map').classList.contains('hidden') && G.running && !G.attract) { hide('screen-map'); G.paused = false; }
  return {};
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.wheel) closeWheel(false); if (G.running && !G.attract && !G.paused) togglePause(); } });


// ---------------------------------------------------------------- city map (real South Boston): zoom, pan, waypoints
const CM = { on: false, x: 0, y: 0, z: 0.1, layers: null, ptrs: new Map(), moved: 0, last: null, pinch: null, info: null, raf: 0 };
function openAnyMap() { if (REAL_WANTED && R3 && (REAL || REAL_P) && !(G.running && !G.attract && G.world && !G.world.real)) openCityMap(); else openMap(); }
async function openCityMap() {
  if (!REAL) { toast('Loading South Boston…'); await REAL_P; if (!REAL) { openMap(); return; } }
  const D = REAL; if (!CM.layers) cmBuild(D);
  const inGame = G.running && !G.attract && G.world && G.world.real;
  if (inGame) { G.paused = true; if (document.pointerLockElement) document.exitPointerLock(); }
  const P = inGame && G.player ? (G.inside && G.insideDef ? G.insideDef.door : G.player) : { x: D.spawn[0], y: D.spawn[1] };
  CM.on = true; CM.x = P.x; CM.y = P.y; CM.z = 0.16; CM.info = null;
  hide('screen-pause'); hide('screen-map'); show('screen-citymap');
  $('cm-play').classList.toggle('hidden', inGame); $('cm-close').textContent = inGame ? 'Back' : 'Close';
  cmInfo(null); cmDraw();
  clearInterval(CM.tick); CM.tick = setInterval(() => { if (CM.on) cmDraw(); }, 500);
}
function closeCityMap() {
  CM.on = false; clearInterval(CM.tick); hide('screen-citymap');
  if (G.running && !G.attract) { G.paused = false; lockMouse(); } else show('screen-title');
}
function cmBuild(D) {
  const path = (polys) => { const p = new Path2D(); for (const rs of polys) for (const r of rs) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); } return p; };
  CM.layers = { land: path(D.land), parks: path(D.parks.map((p) => p.p)), beach: path(D.beaches), walks: path(D.walks), roads: path(D.roads), piers: path(D.piers), bld: path(D.buildings.map((b) => [b.p])),
    turfs: (D.turfs || []).map((t) => path(t.p)) };
  CM.D = D;
}
function cmView() { const c = $('citymap'); return { c, w: c.clientWidth, h: c.clientHeight }; }
const cmToScreen = (x, y) => { const { w, h } = cmView(); return [w / 2 + (x - CM.x) * CM.z, h / 2 + (y - CM.y) * CM.z]; };
const cmToWorld = (sx, sy) => { const { w, h } = cmView(); return [CM.x + (sx - w / 2) / CM.z, CM.y + (sy - h / 2) / CM.z]; };
function cmClamp() { const D = CM.D; CM.z = clamp(CM.z, 0.035, 1.4); CM.x = clamp(CM.x, 0, D.meta.W); CM.y = clamp(CM.y, 0, D.meta.H); }
function cmZoom(f, sx, sy) { const { w, h } = cmView(); sx = sx ?? w / 2; sy = sy ?? h / 2; const [wx, wy] = cmToWorld(sx, sy); CM.z *= f; cmClamp(); const [nx, ny] = cmToWorld(sx, sy); CM.x += wx - nx; CM.y += wy - ny; cmClamp(); cmDraw(); }
function cmPlaces() {   // clickable things on the map
  const D = CM.D, out = [];
  for (const p of D.places || []) out.push({ x: p.x, y: p.y, t: p.n, s: p.k === 'packie' ? 'Corner store · walk in to shop' : p.k === 'tavern' ? 'Press B at the door to go in' : p.k === 'bar' ? 'Bar' : p.k === 'food' ? 'Food' : p.k === 'cafe' ? 'Café' : p.k === 'bank' ? 'Bank' : 'Pharmacy', icon: p.k === 'packie' ? '$' : p.k === 'tavern' ? '🍺' : '•', col: p.k === 'packie' ? '#ffd25a' : p.k === 'tavern' ? '#3ddc84' : 'rgba(255,255,255,.55)', big: p.k === 'packie' || p.k === 'tavern' });
  const MN = { dorchester: 'Dorchester Heights', farragut: 'Admiral Farragut', vietnam: 'Vietnam Memorial', fort: 'Fort Independence', stone: 'Memorial' };
  for (const m of D.memorials || []) out.push({ x: m.x, y: m.y, t: MN[m.k] || 'Memorial', s: 'Memorial', icon: '★', col: '#e8e2d0', big: m.k !== 'stone' });
  if (D.hq) out.push({ x: D.hq.x, y: D.hq.y, t: 'Boston Dynamics HQ', s: G.liberated ? 'Liberated' : 'The old Edison plant · Big Sully waits inside', icon: G.liberated ? '✓' : '⚑', col: '#ffffff', big: true });
  out.push({ x: D.spawn[0], y: D.spawn[1], t: 'Repair Depot', s: 'Guns, ammo, armor and repairs', icon: '+', col: '#7CFC8A', big: true });
  return out;
}
function cmDraw() {
  if (!CM.on) return; const { c, w, h } = cmView(); const dpr = DPR; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d'), D = CM.D, L = CM.layers, th = ZONES[0].theme, z = CM.z;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = th.water; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h / 2); g.scale(z, z); g.translate(-CM.x, -CM.y);
  g.fillStyle = '#3b3f45'; g.fill(L.land, 'evenodd'); g.fillStyle = th.grass; g.fill(L.parks, 'evenodd'); g.fillStyle = '#d8c48f'; g.fill(L.beach, 'evenodd');
  if (z > 0.08) { g.fillStyle = '#5d6168'; g.fill(L.walks, 'evenodd'); }
  g.fillStyle = '#9aa0a8'; g.fill(L.roads, 'evenodd'); g.fillStyle = '#8a6a48'; g.fill(L.piers, 'evenodd'); g.fillStyle = '#7a5444'; g.fill(L.bld);
  const live = G.running && !G.attract && G.world && G.world.real;
  if (live && G.turf.length) L.turfs.forEach((p, b) => { const o = G.turf[b]; if (!o) return; g.fillStyle = G.war && G.war.block === b ? 'rgba(255,77,77,.45)' : o === 'cd' ? 'rgba(200,25,34,.33)' : 'rgba(238,241,245,.12)'; g.fill(p, 'evenodd'); });
  if (live && G.route) { g.strokeStyle = G.waypoint ? '#b44dff' : '#ffd25a'; g.lineWidth = Math.max(5 / z, 14); g.lineCap = g.lineJoin = 'round'; g.beginPath(); G.route.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
  g.restore();
  // street names
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (z > 0.11) { g.font = `600 ${z > 0.3 ? 12 : 10}px Rubik, sans-serif`; const seen = new Map(); for (const s2 of D.streets) { const [sx, sy] = cmToScreen(s2.x, s2.y); if (sx < -60 || sy < -20 || sx > w + 60 || sy > h + 20) continue; const prev = seen.get(s2.n); if (prev && Math.hypot(prev[0] - sx, prev[1] - sy) < 260) continue; seen.set(s2.n, [sx, sy]); let a = s2.a; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; g.save(); g.translate(sx, sy); g.rotate(a); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(s2.n, 0, 0); g.fillStyle = '#f0f0f0'; g.fillText(s2.n, 0, 0); g.restore(); } }
  if (z <= 0.11 && z > 0.05 && D.turfs) { g.font = '700 10px Rubik, sans-serif'; const placed = []; for (const t of D.turfs) { const [sx, sy] = cmToScreen(t.c[0], t.c[1]), tw = g.measureText(t.n).width / 2 + 4; if (placed.some((q) => Math.abs(q[0] - sx) < tw + q[2] && Math.abs(q[1] - sy) < 14)) continue; placed.push([sx, sy, tw]); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeText(t.n, sx, sy); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(t.n, sx, sy); } }
  // places
  const ic = (x, y, txt, col, size) => { const [sx, sy] = cmToScreen(x, y); if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) return; g.font = `bold ${size}px sans-serif`; g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(txt, sx, sy); g.fillStyle = col; g.fillText(txt, sx, sy); };
  for (const p of cmPlaces()) { if (!p.big && z < 0.25) continue; ic(p.x, p.y, p.icon, p.col, p.big ? 16 : 12); if (z > 0.3 && p.big) { const [sx, sy] = cmToScreen(p.x, p.y); g.font = '700 11px Rubik, sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(p.t, sx, sy + 15); g.fillStyle = '#fff'; g.fillText(p.t, sx, sy + 15); } }
  if (live) {
    const t = objectiveTarget(); if (t && t.x < W) ic(t.x, t.y, '◆', t.color || '#ffd25a', 18);
    if (G.gf && !G.gf.dead && !G.gf.riding && !G.inside) ic(G.gf.x, G.gf.y, '♥', '#ff5fb8', 14);
    if (G.boss && !G.boss.dead && !G.boss.inside) ic(G.boss.x, G.boss.y, '☠', '#ffd700', 16);
    const P = G.inside && G.insideDef ? G.insideDef.door : G.player, [px, py] = cmToScreen(P.x, P.y);
    g.save(); g.translate(px, py); g.rotate(G.inCar ? G.inCar.angle : G.player.angle); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -8); g.lineTo(-4, 0); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  if (G.waypoint) ic(G.waypoint.x, G.waypoint.y - 12 / z, '📍', '#b44dff', 22);
  $('cm-clear').classList.toggle('hidden', !G.waypoint);
}
function cmInfo(p) {
  CM.info = p; const el = $('cm-info'); if (!p) { el.classList.add('hidden'); return; }
  $('cm-info-t').textContent = p.t; const P = G.running && !G.attract && G.player ? G.player : null;
  $('cm-info-s').textContent = p.s + (P ? ' · ' + Math.round(dist(P.x, P.y, p.x, p.y) / 6) + 'm' : '');
  el.classList.remove('hidden');
}
function cmSnap(x, y) {   // waypoints land on the nearest street
  const D = CM.D; let best = null, bd = Infinity;
  for (const [a, b] of D.edges) { const A = D.nodes[a], B = D.nodes[b], L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1, t = clamp(((x - A[0]) * (B[0] - A[0]) + (y - A[1]) * (B[1] - A[1])) / L2, 0, 1), px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t, d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = { x: px, y: py }; } }
  return best || { x, y };
}
function cmSetWaypoint(x, y, label) {
  const s2 = cmSnap(x, y); G.waypoint = { x: s2.x, y: s2.y }; G.routeT = 0; SFX.click();
  if (G.running && !G.attract && G.player && G.world && G.world.real) { const f = G.inside && G.insideDef ? G.insideDef.door : G.player; G.route = findRoute(f.x, f.y, s2.x, s2.y); }
  cmInfo({ x: s2.x, y: s2.y, t: label || 'Waypoint set', s: 'Follow the purple line on the minimap' }); $('cm-info-go').textContent = 'Clear'; CM.infoWp = true; cmDraw();
}
function cmTap(sx, sy) {
  let best = null, bd = 22;
  for (const p of cmPlaces()) { if (!p.big && CM.z < 0.25) continue; const [px, py] = cmToScreen(p.x, p.y), d = Math.hypot(px - sx, py - sy); if (d < bd) { bd = d; best = p; } }
  if (best) { cmInfo(best); $('cm-info-go').textContent = 'Set waypoint'; CM.infoWp = false; cmDraw(); return; }
  const [wx, wy] = cmToWorld(sx, sy); cmSetWaypoint(wx, wy);
}
{
  const cv = $('citymap');
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); cv.setPointerCapture(e.pointerId); CM.ptrs.set(e.pointerId, { x: evX(e), y: evY(e) }); CM.moved = 0; if (CM.ptrs.size === 2) { const [a, b] = [...CM.ptrs.values()]; CM.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: CM.z }; } cv.classList.add('drag'); });
  cv.addEventListener('pointermove', (e) => {
    const p = CM.ptrs.get(e.pointerId); if (!p) return; const ex = evX(e), ey = evY(e), dx = ex - p.x, dy = ey - p.y; p.x = ex; p.y = ey; CM.moved += Math.abs(dx) + Math.abs(dy);
    if (CM.ptrs.size >= 2 && CM.pinch) { const [a, b] = [...CM.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); cmZoom((CM.pinch.z * d / CM.pinch.d) / CM.z, (a.x + b.x) / 2, (a.y + b.y) / 2); return; }
    CM.x -= dx / CM.z; CM.y -= dy / CM.z; cmClamp(); cmDraw();
  });
  const up = (e) => { const p = CM.ptrs.get(e.pointerId); CM.ptrs.delete(e.pointerId); if (CM.ptrs.size < 2) CM.pinch = null; if (!CM.ptrs.size) cv.classList.remove('drag'); if (p && CM.moved < 8 && e.type === 'pointerup') cmTap(evX(e), evY(e)); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); cmZoom(Math.exp(-e.deltaY * 0.0015), evX(e), evY(e)); }, { passive: false });
  bindTap('cm-zin', () => cmZoom(1.4)); bindTap('cm-zout', () => cmZoom(1 / 1.4));
  bindTap('cm-me', () => { const P = G.running && !G.attract && G.player ? (G.inside && G.insideDef ? G.insideDef.door : G.player) : { x: CM.D.spawn[0], y: CM.D.spawn[1] }; CM.x = P.x; CM.y = P.y; cmDraw(); });
  bindTap('cm-clear', () => { G.waypoint = null; G.route = null; G.routeT = 0; cmInfo(null); cmDraw(); });
  bindTap('cm-info-go', () => { if (CM.infoWp) { G.waypoint = null; G.route = null; cmInfo(null); cmDraw(); } else if (CM.info) cmSetWaypoint(CM.info.x, CM.info.y, CM.info.t); });
  bindTap('cm-close', () => closeCityMap());
  bindTap('cm-play', () => { CM.on = false; clearInterval(CM.tick); hide('screen-citymap'); if (window.CTA_GATED) { show('screen-title'); if (window.CTA_GATE) window.CTA_GATE(); return; } goLandscape(); startZone(0); });
  bindTap('btn-tmap', () => { hide('screen-title'); openCityMap(); });
  window.addEventListener('keydown', (e) => {
    if (!CM.on) return; const k = e.code, step = 140 / CM.z;
    const used = { Escape: () => closeCityMap(), KeyM: () => closeCityMap(), Equal: () => cmZoom(1.3), NumpadAdd: () => cmZoom(1.3), Minus: () => cmZoom(1 / 1.3), NumpadSubtract: () => cmZoom(1 / 1.3),
      ArrowLeft: () => { CM.x -= step; }, KeyA: () => { CM.x -= step; }, ArrowRight: () => { CM.x += step; }, KeyD: () => { CM.x += step; }, ArrowUp: () => { CM.y -= step; }, KeyW: () => { CM.y -= step; }, ArrowDown: () => { CM.y += step; }, KeyS: () => { CM.y += step; },
      Enter: () => cmSetWaypoint(CM.x, CM.y), Space: () => cmSetWaypoint(CM.x, CM.y), KeyC: () => { G.waypoint = null; G.route = null; cmInfo(null); } }[k];
    if (!used) return; e.preventDefault(); e.stopImmediatePropagation(); used(); cmClamp(); cmDraw();
  }, true);
}
// controller on the city map: left stick pans, right stick / ZL ZR zoom, A waypoint at the crosshair, Y clears, B closes
function cmPad(B, hit, dt) {
  const sp = 900 / CM.z * dt; if (PAD.lx || PAD.ly) { CM.x += PAD.lx * sp; CM.y += PAD.ly * sp; }
  const zf = (PAD.rt - PAD.lt) * 1.8 - PAD.ry * 1.8; if (zf) CM.z *= Math.exp(zf * dt);
  if (PAD.lx || PAD.ly || zf) { cmClamp(); cmDraw(); }
  if (hit(0)) cmSetWaypoint(CM.x, CM.y); if (hit(3)) { G.waypoint = null; G.route = null; cmInfo(null); cmDraw(); }
  if (hit(1) || hit(8) || hit(9)) closeCityMap();
}

// ---------------------------------------------------------------- buttons
function bindTap(id, fn) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); SFX.init(); SFX.resume(); fn(); });
}
function goLandscape() { try { if (!matchMedia('(pointer:coarse)').matches) return; const p = document.documentElement.requestFullscreen?.(); const lock = () => { try { const q = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (q && q.catch) q.catch(() => {}); } catch (e) {} setTimeout(resize, 150); }; if (p && p.then) p.then(lock, () => { lock(); }); else lock(); } catch (e) {} }
bindTap('btn-play', () => { if (window.CTA_GATED) { if (window.CTA_GATE) window.CTA_GATE(); return; } goLandscape(); openMap(); });
bindTap('btn-help', () => { show('screen-help'); });
bindTap('btn-help-close', () => { hide('screen-help'); });
bindTap('btn-resume', () => { togglePause(); lockMouse(); });
bindTap('btn-pause', () => togglePause());
bindTap('btn-pmap', () => openAnyMap());
bindTap('btn-chapters', () => openMap());
bindTap('btn-phelp', () => show('screen-help'));
bindTap('btn-sound', () => { SFX.setMuted(!SFX.muted); $('btn-sound').textContent = 'Sound: ' + (SFX.muted ? 'Off' : 'On'); try { localStorage.setItem('cta_muted', SFX.muted ? '1' : '0'); } catch (e) {} });
bindTap('btn-quit', () => { writeSave(); hide('screen-pause'); hide('hud'); startAttract(); show('screen-title'); });
bindTap('btn-map-back', () => { hide('screen-map'); if (G.running && !G.attract) G.paused = false; else show('screen-title'); });
bindTap('btn-reset', () => {
  if (!confirm('Wipe all progress and start over?')) return;
  save = freshSave(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  hide('screen-pause'); hide('hud'); startAttract(); show('screen-title');
});
bindTap('tb-car', () => toggleCar());
bindTap('st-next', () => storyNext());
$('story').addEventListener('pointerdown', (e) => { if (e.target === $('story')) { e.preventDefault(); storyNext(); } });
window.addEventListener('keydown', (e) => { if (G.dialog && ['Enter', 'Space', 'KeyE', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) storyNext(); } }, true);
// action tray: tap the menu button to open/close; it closes itself 5 s after the last tap
let trayOpen = false, trayT = 0;
function setTray(on) { trayOpen = on; trayT = performance.now(); $('tb-tray').classList.toggle('closed', !on); $('tb-menu').classList.toggle('open', on); $('tb-menu').setAttribute('aria-expanded', on ? 'true' : 'false'); }
bindTap('tb-menu', () => setTray(!trayOpen));
$('tb-tray').addEventListener('pointerdown', () => { trayT = performance.now(); }, true);
{ const fb = $('tb-fire'); fb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); SFX.init(); SFX.resume(); input.fireHeld = true; }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) fb.addEventListener(t, () => { input.fireHeld = false; }); }
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) { G.lockFailed = false; if (!lockHinted) { lockHinted = true; toast('Mouse captured · Esc releases it and pauses'); } } else if (R3 && G.running && !G.dialog && !G.attract && !G.paused && !input.touchMode && G.player && !G.player.dead) togglePause(); });
bindTap('tb-dash', () => { input.dashQ = true; });
bindTap('tb-nade', () => throwGrenade());
bindTap('tb-vice', () => toggleViceMenu());
bindTap('tb-homie', () => { if (G.inCar) radio(1); else recruit(); });
bindTap('tb-shop', () => openStore());
bindTap('btn-shop-close', () => { closeStore(); lockMouse(); });
for (const k of ['beer', 'liquor', 'cigs', 'weed']) bindTap('vm-' + k, () => { useVice(k); toggleViceMenu(false); });
bindTap('btn-music', () => { radio(1); $('btn-music').textContent = 'Radio: ' + STATIONS[RADIOX.station].name.split(' ·')[0]; });
bindTap('btn-playlist', () => setRadioPlaylist());
bindTap('btn-sens', () => { cycleSens(); $('btn-sens').textContent = sensLabel(); });
bindTap('yt-skip', () => { if (RADIOX.station === 0 && RADIOX.yt) { try { RADIOX.yt.nextVideo(); } catch (e) {} } else if (RADIOX.station === 1 && RADIOX.files.length) { RADIOX.idx = (RADIOX.idx + 1) % RADIOX.files.length; localPlay(); } });
bindTap('yt-pill', () => { radioPill(false); startYT(); });
bindTap('yt-min', () => { stopYT(); radioPill(true); });
bindTap('yt-hide', () => { applyStation(2, true); toast('📻 Radio off (R in a car to turn it back on)'); });
{ const sb = $('tb-swap'); let swT = 0, swTimer = null; sb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); SFX.init(); SFX.resume(); swT = performance.now(); swTimer = setTimeout(() => { swTimer = null; openWheel(); }, 320); }); for (const t of ['pointerup', 'pointercancel']) sb.addEventListener(t, (e) => { e.preventDefault(); if (swTimer) { clearTimeout(swTimer); swTimer = null; if (!G.wheel) cycleWeapon(1); } }); }
bindTap('weapon', () => cycleWeapon(1));
bindTap('minimap-wrap', () => openAnyMap());

try { SFX.setStation(0); if (localStorage.getItem('cta_muted') === '1') SFX.setMuted(true); if (localStorage.getItem('cta_music') === '0') SFX.setMusic(false); } catch (e) {}
if (matchMedia('(pointer:coarse)').matches) { input.touchMode = true; setTouchUI(true); }
resize();
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('40px "Pirata One"'), document.fonts.load('30px "Permanent Marker"')]), new Promise((r) => setTimeout(r, 2500))]); } catch (e) {}
  if (!/[?&]2d\b/.test(location.search) && window.Render3D) {
    try { R3 = window.Render3D({ canvas: $('three'), G, W, H, dims: () => ({ W, H }), WEAP, STORES, mobile: matchMedia('(pointer:coarse)').matches, darkness, heatStars, bakeGround, rayWalls, thunder: () => { SFX.boom(0.3); shake(3); } }); } catch (e) { console.error(e); R3 = null; }
  }
  if (R3) { document.body.classList.add('mode3d'); R3.resize(SW, SH); }
  else $('three').style.display = 'none';
  startAttract();
  requestAnimationFrame(frame);
})();
// debugging hook
window.__CTA = { G, startZone, WEAP, input, get R3() { return R3; }, kill(r) { damageRobot(r, 1e9, G.player); }, recruit, startMission, blockAt, blockCenter, turfCounts, step(dt) { update(dt); render(); updateHUD(); renderMinimap(); } };
})();
