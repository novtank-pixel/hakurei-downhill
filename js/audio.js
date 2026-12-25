// 音はすべてその場で合成する（風・雪を削る音・歓声・カウベル・音楽）
import { clamp } from './noise.js';
export class Sound {
  constructor() { this.on = false; this.music = true; }
  start() {
    if (this.on) { this.ctx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const x = (this.ctx = new A()); this.on = true;
    const out = (this.out = x.createGain()), comp = x.createDynamicsCompressor(); out.gain.value = 0.85; out.connect(comp).connect(x.destination);
    const len = x.sampleRate * 3, nb = (this.nb = x.createBuffer(1, len, x.sampleRate)), d = nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const pk = (this.pb = x.createBuffer(1, len, x.sampleRate)), e = pk.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { b = (b + 0.02 * d[i]) / 1.02; e[i] = b * 3.5; }
    const loop = (buf, type, f, q, dest = out, rate = 1) => { const s = x.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; const l = x.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = x.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(dest); s.start(Math.random ? 0 : 0, Math.random() * 2); return { f: l, g, s }; };
    this.wind = loop(nb, 'bandpass', 500, 0.6); this.low = loop(pk, 'lowpass', 220, 0.3); this.snow = loop(nb, 'bandpass', 2300, 0.7); this.skid = loop(nb, 'highpass', 3000, 0.4); this.heli = loop(pk, 'lowpass', 130, 1);
    const hl = x.createOscillator(), hg = x.createGain(); hl.type = 'square'; hl.frequency.value = 13; hg.gain.value = 0.5; const hv = x.createGain(); hv.gain.value = 0.5; hl.connect(hg).connect(hv.gain); this.heli.g.disconnect(); this.heli.g.connect(hv).connect(out); hl.start();
    // 歓声：声の高さの帯を重ね、ゆらす
    this.crowd = x.createGain(); this.crowd.gain.value = 0; this.crowd.connect(out); [[620, 3, 0.9], [1050, 4, 0.7], [1500, 5, 0.35], [2600, 5, 0.18]].forEach(([f, q, g], i) => { const l = loop(nb, 'bandpass', f, q, this.crowd, 0.7 + i * 0.17); l.g.gain.value = g; const o = x.createOscillator(), og = x.createGain(); o.frequency.value = 0.7 + i * 0.63; og.gain.value = g * 0.45; o.connect(og).connect(l.g.gain); o.start(); const o2 = x.createOscillator(), g2 = x.createGain(); o2.frequency.value = 0.31 + i * 0.21; g2.gain.value = f * 0.10; o2.connect(g2).connect(l.f.frequency); o2.start(); });
    this.mus = x.createGain(); this.mus.gain.value = 0.0; this.mus.connect(out); this.next = x.currentTime + 0.1; this.bar = 0; this.bell = 0; this.wh = 0;
  }
  tone(f, t0, dur, vol, type = 'sine', dest = this.out, slide) { const x = this.ctx, o = x.createOscillator(), g = x.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g).connect(dest); o.start(t0); o.stop(t0 + dur + 0.05); }
  hit(f, dur, vol, type = 'lowpass', t0, dest = this.out) { const x = this.ctx; t0 ??= x.currentTime; const s = x.createBufferSource(), l = x.createBiquadFilter(), g = x.createGain(); s.buffer = this.nb; l.type = type; l.frequency.value = f; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); s.connect(l).connect(g).connect(dest); s.start(t0, Math.random() * 2, dur + 0.05); }
  beep(go) { if (!this.on) return; const t = this.ctx.currentTime; this.tone(go ? 1046 : 523, t, go ? 0.9 : 0.22, 0.28, 'square'); this.tone(go ? 1568 : 784, t, go ? 0.9 : 0.22, 0.12, 'sine'); }
  land(v) { if (!this.on) return; const k = clamp(v / 12, 0.1, 1); this.hit(260, 0.28, 0.9 * k); this.hit(2400, 0.22, 0.4 * k, 'bandpass'); this.tone(95, this.ctx.currentTime, 0.2, 0.5 * k, 'sine', this.out, 45); }
  crash() { if (!this.on) return; const t = this.ctx.currentTime; for (let i = 0; i < 5; i++) this.hit(300 + i * 500, 0.35, 0.8 - i * 0.12, i % 2 ? 'bandpass' : 'lowpass', t + i * 0.09); this.tone(1900, t + 0.05, 0.25, 0.10, 'triangle'); this.tone(2650, t + 0.2, 0.3, 0.07, 'triangle'); }
  net() { if (this.on) this.hit(900, 0.25, 0.5, 'bandpass'); }
  hop() { if (this.on) this.hit(1500, 0.12, 0.25, 'bandpass'); }
  trick() { if (!this.on) return; const t = this.ctx.currentTime; [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, t + i * 0.06, 0.28, 0.12, 'triangle')); this.roar = 1; }
  cp() { if (!this.on) return; const t = this.ctx.currentTime; [659, 880, 1319].forEach((f, i) => this.tone(f, t + i * 0.09, 0.4, 0.13, 'triangle')); }
  horn() { if (!this.on) return; const t = this.ctx.currentTime; for (const f of [233, 294, 349, 466]) this.tone(f, t, 1.5, 0.10, 'sawtooth'); }
  update(dt, S) {
    if (!this.on) return; const x = this.ctx, t = x.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), v = clamp(S.v / 42, 0, 1.2);
    set(this.wind.g.gain, S.quiet ? 0.05 : 0.04 + v * v * 0.50); set(this.wind.f.frequency, 320 + v * 1150 + Math.sin(t * 1.7) * 90); set(this.low.g.gain, S.quiet ? 0.12 : 0.10 + v * 0.45);
    set(this.snow.g.gain, S.air || S.v < 0.5 ? 0 : 0.03 + v * 0.13 + S.deep * 0.12, 0.03); set(this.snow.f.frequency, S.dirt > 0.5 ? 900 + v * 700 : 1700 + v * 1600); set(this.skid.g.gain, S.air ? 0 : clamp(S.skid, 0, 1) * 0.26, 0.03); set(this.heli.g.gain, S.heli * 0.5);
    this.roar = Math.max(0, (this.roar || 0) - dt * 0.5); const c = clamp(S.crowd / 190, 0, 1); set(this.crowd.gain, (c * 0.55 + this.roar * 0.5) * (S.tunnel ? 0.3 : 1), 0.15);
    if ((this.bell -= dt) < 0 && c > 0.04) { this.bell = 0.07 + Math.random() * 0.35 / (c + 0.2); const f = 620 + Math.random() * 520, g = 0.030 + c * 0.055; this.tone(f, t, 0.24, g, 'triangle'); this.tone(f * 2.76, t, 0.14, g * 0.6, 'square'); }
    if ((this.wh -= dt) < 0 && c > 0.2) { this.wh = 1 + Math.random() * 3.5; const f = 1900 + Math.random() * 900; this.tone(f, t, 0.35, 0.025, 'sine', this.out, f * 1.5); }
    // 音楽：拍を先読みして並べる
    set(this.mus.gain, this.music && S.music ? 0.36 : 0, 0.4); const sp = 60 / 138 / 4; if (this.next < t) this.next = t + 0.05;
    while (this.next < t + 0.12) { const n = this.next, s = this.bar % 16, br = Math.floor(this.bar / 16), M = this.mus, root = [45, 41, 48, 43][br % 4], hz = (m) => 440 * Math.pow(2, (m - 69) / 12), I = S.level; if (s % 4 === 0) this.tone(140, n, 0.22, 0.75, 'sine', M, 42); if (s === 4 || s === 12) { this.hit(1800, 0.16, 0.42, 'bandpass', n, M); this.tone(190, n, 0.1, 0.25, 'triangle', M, 120); } if (s % 2 === 0 || I > 0.6) this.hit(8000, 0.035, s % 4 === 2 ? 0.20 : 0.09, 'highpass', n, M); if ([0, 3, 6, 8, 11, 14].includes(s)) this.tone(hz(root - 12), n, 0.17, 0.30, 'sawtooth', M); const ar = [0, 7, 12, 16, 19, 16, 12, 7][this.bar % 8] - (br % 4 === 0 && [3, 5].includes(this.bar % 8) ? 1 : 0); if (br % 8 > 1) this.tone(hz(root + 12 + ar), n, 0.14, 0.07 + 0.05 * I, 'square', M); if (s === 0) for (const k of [0, 7, br % 4 === 0 ? 15 : 16]) this.tone(hz(root + 12 + k), n, sp * 15, 0.06, 'sawtooth', M); this.bar++; this.next += sp; }
  }
}
