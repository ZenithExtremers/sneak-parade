'use strict';
// BGM と効果音はその場で合成する（素材ファイルなし）
const Audio2 = (() => {
  let ctx = null, master = null, bgmGain = null, noiseBuf = null;
  let playing = false, step = 0, nextT = 0, tempo = 96, fast = false, alert = 0, timer = null;
  let muted = false;
  try { muted = localStorage.getItem('sp_mute') === '1'; } catch (e) {}

  // Dm7 - G7 - Cm7 - A7 のウォーキングベース（1拍1音）
  const BASS = [38, 41, 45, 48, 43, 47, 50, 53, 36, 39, 43, 46, 45, 49, 52, 44];
  const BASS_FAST = [38, 45, 38, 41, 43, 50, 43, 47, 36, 43, 36, 39, 45, 52, 45, 49];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0.55; bgmGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function tone(type, f, t, peak, dec, dest, f2) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dec);
    env(g, t, 0.005, peak, dec);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dec + 0.05);
  }
  function noise(t, peak, dec, ftype, freq, q, dest) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = ftype; f.frequency.value = freq; f.Q.value = q || 1;
    env(g, t, 0.002, peak, dec);
    s.connect(f); f.connect(g); g.connect(dest || master);
    s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }
  function bass(m, t, dur) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m);
    f.type = 'lowpass'; f.frequency.value = 520;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(bgmGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function playStep(s, t, beatLen) {
    const beat = Math.floor(s / 2), half = s % 2, inBar = beat % 4;
    const seq = fast ? BASS_FAST : BASS;
    if (!half) {
      bass(seq[beat % seq.length], t, beatLen * 0.9);
      if (inBar === 1 || inBar === 3) { // 指パッチン
        noise(t, 0.35, 0.05, 'bandpass', 2600, 2, bgmGain);
        tone('sine', 1800, t, 0.05, 0.02, bgmGain);
      }
      if ((alert >= 45 || fast) && (inBar === 0 || inBar === 2)) tone('sine', 110, t, 0.6, 0.18, bgmGain, 40);
      if ((alert >= 70 || fast) && (inBar === 1 || inBar === 3)) noise(t, 0.18, 0.16, 'bandpass', 1700, 0.8, bgmGain);
    }
    if (alert >= 20 || fast) noise(t, half ? 0.05 : 0.08, 0.03, 'highpass', 7500, 1, bgmGain);
    if (alert >= 85 && half) tone('square', 900, t, 0.02, 0.03, bgmGain);
  }

  function schedule() {
    if (!ctx || !playing) return;
    const beatLen = 60 / tempo;
    while (nextT < ctx.currentTime + 0.15) {
      const swing = (step % 2) ? beatLen * 0.16 : 0;
      playStep(step, nextT + swing, beatLen);
      nextT += beatLen / 2; step++;
    }
  }

  return {
    init,
    startBgm(isFast) {
      init(); if (!ctx) return;
      fast = !!isFast; tempo = fast ? 132 : 96;
      if (!playing) { playing = true; step = 0; nextT = ctx.currentTime + 0.08; timer = setInterval(schedule, 30); }
    },
    setFast(v) { fast = v; tempo = v ? 132 : 96; },
    setAlert(v) { alert = v; },
    stopBgm() { playing = false; if (timer) clearInterval(timer); timer = null; },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('sp_mute', muted ? '1' : '0'); } catch (e) {}
      if (master) master.gain.value = muted ? 0 : 0.8;
      return muted;
    },
    sfx(name) {
      if (!ctx) return;
      const t = ctx.currentTime + 0.01;
      switch (name) {
        case 'click': tone('sine', 1400, t, 0.15, 0.05); break;
        case 'tap': tone('sine', 900, t, 0.1, 0.04); break;
        case 'stop': tone('sine', 160, t, 0.35, 0.12, null, 90); break;
        case 'go': tone('sine', 220, t, 0.25, 0.08, null, 330); break;
        case 'alarm':
          for (let i = 0; i < 3; i++) { tone('square', 880, t + i * 0.18, 0.12, 0.08); tone('square', 660, t + i * 0.18 + 0.09, 0.12, 0.08); }
          break;
        case 'caught': tone('sawtooth', 500, t, 0.18, 0.5, null, 90); noise(t, 0.2, 0.4, 'lowpass', 900); break;
        case 'pickup': [72, 76, 79, 84].forEach((m, i) => tone('sine', hz(m), t + i * 0.07, 0.22, 0.4)); break;
        case 'skill': noise(t, 0.25, 0.25, 'bandpass', 1200, 0.7); tone('sine', 600, t, 0.12, 0.2, null, 1200); break;
        case 'unlock': tone('square', 1200, t, 0.08, 0.04); tone('square', 800, t + 0.08, 0.08, 0.06); break;
        case 'reveal': tone('sine', 300, t, 0.2, 0.35, null, 200); break;
        case 'bark': noise(t, 0.4, 0.12, 'bandpass', 700, 1.5); noise(t + 0.15, 0.4, 0.12, 'bandpass', 650, 1.5); break;
        case 'exit': tone('sine', hz(67), t, 0.15, 0.25); tone('sine', hz(74), t + 0.06, 0.15, 0.3); break;
        case 'win': [62, 65, 69, 72, 76].forEach((m, i) => tone('triangle', hz(m), t + i * 0.1, 0.25, 0.6)); break;
        case 'lose': [57, 53, 50, 45].forEach((m, i) => tone('triangle', hz(m), t + i * 0.16, 0.25, 0.5)); break;
      }
    },
  };
})();
