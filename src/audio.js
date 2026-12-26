import { CAPTIONS, HITS, END, span } from './story.js';

// Semua suara dibangkitkan dengan Web Audio dari kejadian di scene, tanpa file rekaman.
// Di ruang hampa bunyi tidak merambat, jadi yang terdengar hanya lewat helm, radio, dan getaran badan (diredam lowpass).
const curve = (t, k) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const [a, x] = k[i - 1], [b, y] = k[i]; return x + ((y - x) * (t - a)) / (b - a); }
  return k[k.length - 1][1];
};

const BREATH = [[0, 0.24], [100, 0.26], [112, 0.36], [117.5, 0.8], [124, 0.95], [127, 0.3]];          // napas per detik
const BREATH_AMP = [[0, 0.42], [40, 0.3], [104, 0.36], [117, 0.6], [126, 0.62], [127, 0.3]];
const SCORE = [[0, 0.12], [8, 0.26], [30, 0.34], [44, 0.5], [53, 0.72], [60, 0.5], [70, 0.42], [84, 0.5], [97, 0.42], [105, 0.5], [116, 0.62], [122, 0.7], [125.3, 0.5], [126.6, 0.04]];
const BRIGHT = [[0, 380], [30, 460], [44, 620], [53, 1000], [62, 640], [100, 620], [110, 800], [117, 1500], [124, 1900], [126, 260]];
// Nada latar: [frekuensi, kurva volume]. Nada sumbang masuk saat puing datang.
const NOTES = [
  [36.7, [[0, 1]]], [55, [[0, 0.8]]], [73.4, [[0, 0.6]]], [110, [[0, 0.4], [20, 0.5], [50, 0.7]]],
  [146.8, [[10, 0], [26, 0.3], [54, 0.55], [70, 0.3], [110, 0.45]]], [174.6, [[44, 0], [54, 0.4], [70, 0.2], [104, 0.25]]],
  [77.8, [[104, 0], [116, 0.8]]], [155.6, [[108, 0], [118, 0.5]]], [207.7, [[112, 0], [120, 0.35]]],
];

export function createAudio(ctx = new AudioContext()) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), sr = ctx.sampleRate;
  const buf = (sec, ch, f) => {
    const b = ctx.createBuffer(ch, sec * sr, sr);
    for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = f(i / sr); }
    return b;
  };
  const noise = buf(5, 2, () => rnd() * 2 - 1);
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filt = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const hiss = (to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, rnd() * 4); };
  const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const set = (p, v, w, tc = 0.05) => p.setTargetAtTime(v, w, tc);

  // Jalur keluar: volume utama -> limiter -> pembatas halus tanh (puncak tidak pernah pecah). Gema ruang dari impuls noise yang meluruh.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.ratio.value = 14; limiter.attack.value = 0.004; limiter.release.value = 0.22;
  const soft = ctx.createWaveShaper(); soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.5) * 0.95); soft.connect(ctx.destination); limiter.connect(gain(0.72, soft));
  const master = gain(0, limiter), hall = ctx.createConvolver();
  hall.buffer = buf(3.6, 2, (t) => (rnd() * 2 - 1) * Math.exp(-t * 1.7)); hall.connect(gain(0.5, master));
  const body = filt('lowpass', 1100, 0.6, master); body.connect(gain(0.35, hall));

  // Lapisan yang selalu menyala; volumenya diatur tiap frame.
  const score = gain(0, master), tone = filt('lowpass', 200, 0.9, score); score.connect(gain(0.6, hall));
  const notes = NOTES.map(([f, k]) => { const g = gain(0, tone); osc('sawtooth', f * 0.9965, g); osc('sawtooth', f * 1.0035, g); return [g, k]; });
  const fan = gain(0.09, master); hiss(filt('bandpass', 340, 0.7, fan)); osc('sine', 118, gain(0.12, fan));
  const inhale = gain(0, master), exhale = gain(0, master); hiss(filt('bandpass', 1900, 1.4, inhale)); hiss(filt('bandpass', 880, 1.1, exhale), 0.8);
  const radio = gain(0, master); hiss(filt('bandpass', 1900, 0.9, filt('highpass', 500, 0.7, radio)));
  const jetG = gain(0, master), jetF = filt('lowpass', 500, 0.8, jetG); hiss(jetF, 0.6);
  const motor = gain(0, body), motorA = osc('sawtooth', 84, motor), motorB = osc('triangle', 420, gain(0.18, motor));
  const riser = gain(0, master), riserF = filt('bandpass', 200, 2.2, riser); hiss(riserF); riser.connect(gain(0.5, hall));

  // Musik latar dari file (opsional). Bila filenya tidak ada, musik latar buatan kode di atas yang dipakai.
  let music = null, song = null;
  if (ctx.resume && !(ctx instanceof OfflineAudioContext)) fetch('assets/audio/latar.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => b && ctx.decodeAudioData(b)).then((b) => { music = b; });
  const playMusic = (t, w, on) => {
    const want = music && on && t < music.duration;
    if (song && (!want || Math.abs(w - t - song.zero) > 0.2)) { set(song.g.gain, 0, w, 0.03); song.s.stop(w + 0.2); song = null; }     // berhenti, atau waktu film bergeser
    if (!want || song) return;
    const g = gain(0, master), s = ctx.createBufferSource(); s.buffer = music; s.connect(g); s.start(w, t); set(g.gain, 1, w, 0.03);
    song = { s, g, zero: w - t };
  };

  // Bunyi sekali: nada meluruh (ping) dan semburan noise (burst).
  const decay = (g, w, v, dur, soft) => { g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(v, w + soft); g.gain.exponentialRampToValueAtTime(1e-4, w + dur); };
  const ping = (w, f, v, dur, to, f2 = f) => {
    const g = ctx.createGain(), o = ctx.createOscillator();
    o.frequency.setValueAtTime(f, w); o.frequency.exponentialRampToValueAtTime(f2, w + dur); decay(g, w, v, dur, 0.006);
    o.connect(g).connect(to); o.start(w); o.stop(w + dur + 0.05);
  };
  const burst = (w, f, q, v, dur, to, f2 = f, pan = 0, soft = 0.004) => {
    const g = ctx.createGain(), n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), p = ctx.createStereoPanner();
    n.buffer = noise; n.loop = true; b.type = 'bandpass'; b.Q.value = q;
    b.frequency.setValueAtTime(f, w); b.frequency.exponentialRampToValueAtTime(f2, w + dur);
    p.pan.setValueAtTime(pan, w); p.pan.linearRampToValueAtTime(-pan, w + dur); decay(g, w, v, dur, soft);
    n.connect(b).connect(g).connect(p).connect(to); n.start(w, rnd() * 4); n.stop(w + dur + 0.05);
  };
  const metal = (w, f, v, dur) => [1, 2.76, 5.4, 8.93].forEach((m, i) => ping(w, Math.min(9000, f * m * (0.98 + rnd() * 0.04)), v / (i + 1.3), dur / (1 + i * 0.6), body));
  const boom = (w, v) => { ping(w, 95, v, 1.5, master, 26); burst(w, 260, 0.6, v * 0.9, 0.7, body, 70); metal(w + 0.02, 74 + rnd() * 50, v * 0.45, 2.6); };
  const thud = (w, v) => { ping(w, 120, v, 0.35, master, 42); burst(w, 420, 0.8, v * 0.6, 0.18, body, 160); metal(w, 180 + rnd() * 90, v * 0.16, 0.9); };
  const ratchet = (w) => { for (let i = 0; i < 7; i++) { burst(w + i * 0.085, 1300 + rnd() * 500, 5, 1.1, 0.03, body); ping(w + i * 0.085, 330, 0.16, 0.05, body); } };

  // Jadwal: kejadian yang sama dengan yang menggerakkan gambar di story.js.
  const events = [];
  for (const [a, b] of CAPTIONS) events.push([a - 0.1, (w) => ping(w, 2525, 0.1, 0.22, master)], [b, (w) => ping(w, 2475, 0.09, 0.22, master)]);
  for (const [t] of HITS) events.push([t, (w) => boom(w, t < 117 ? 0.75 : 0.95)]);
  for (const t of [11, 16.5, 22, 30.5, 36, 41.5]) events.push([t, ratchet]);                         // perkakas di panel
  for (const [t, v] of [[39.3, 0.35], [42.2, 0.3], [66.2, 0.45], [67.2, 0.35], [74, 0.4], [74.6, 0.35], [84.5, 0.3]]) events.push([t, (w) => thud(w, v)]);   // tangan memegang rangka
  for (const [t, p] of [[117.2, 0.9], [119.6, -0.9], [121.6, 0.9], [124.5, -0.9]]) events.push([t - 0.7, (w) => burst(w, 240, 1.2, 0.5, 1.5, master, 900, p, 0.6)]);     // satelit melintas
  for (let t = 115.2; t < 126; t += 0.1 + rnd() * 0.5) { const f = 500 + rnd() * 1500, v = 0.03 + rnd() * 0.09; events.push([t, (w) => metal(w, f, v, 0.5)]); }          // serpihan kecil
  for (let t = 105; t < 125.6; t += curve(t, [[105, 1.05], [117, 0.62], [125, 0.5]])) events.push([t, (w) => { ping(w, 62, 0.4, 0.16, master, 40); ping(w + 0.17, 54, 0.28, 0.16, master, 36); }]);   // detak jantung

  let phase = 0, prev = 0, armed = 0;
  // t: waktu film, w: waktu audio, dt: detik sejak panggilan lalu, level: volume utama 0..1.
  function update(t, w, dt, { level = 1, jet = 0, hit = '', playing = false } = {}) {
    playMusic(t, w, playing);
    const mix = music ? 0.5 : 1;                                                                      // beri ruang untuk musik dari file
    if (t > prev && t - prev < 0.5) for (const e of events) if (e[0] > prev && e[0] <= t) e[1](w);     // lompatan waktu tidak memicu bunyi
    prev = t;
    const talk = Math.max(0, ...CAPTIONS.map(([a, b]) => span(t, a, b, 0.25))), end = t >= END;
    phase = (phase + dt * (end ? 0.2 : curve(t, BREATH))) % 1;
    const amp = mix * curve(t, BREATH_AMP) * (1 - 0.5 * talk), bump = (a, b) => (phase > a && phase < b ? Math.sin((Math.PI * (phase - a)) / (b - a)) ** 1.3 : 0);
    set(inhale.gain, amp * bump(0, 0.4), w, 0.03); set(exhale.gain, amp * 1.5 * bump(0.47, 0.95), w, 0.03);
    set(score.gain, end ? 0.3 : music ? 0 : curve(t, SCORE), w, 0.2); set(tone.frequency, curve(t, BRIGHT), w, 0.2);
    for (const [g, k] of notes) set(g.gain, curve(t, k) * 0.13, w, 0.3);
    set(radio.gain, mix * talk * 0.15 * (0.75 + 0.25 * Math.sin(t * 23) * Math.sin(t * 7.1)), w, 0.02);
    set(jetG.gain, jet * 0.5, w, 0.08); set(jetF.frequency, 300 + 700 * jet, w, 0.1);
    const run = span(t, 70, 87, 2);
    set(motor.gain, run * 0.1, w, 0.2); set(motorA.frequency, 84 + 20 * run, w, 0.3); set(motorB.frequency, 420 + 110 * run, w, 0.3);
    set(riser.gain, 0.42 * span(t, 106, 117.6, 0.4) * curve(t, [[106, 0], [117.4, 1]]) ** 2, w, 0.06); set(riserF.frequency, curve(t, [[106, 180], [117.4, 2600]]), w, 0.1);
    if (hit && !armed) thud(w, 0.8);                                                                  // kamera menabrak benda
    armed = hit ? 0.4 : Math.max(0, armed - dt);
    set(master.gain, level, w, 0.12);
  }
  return { ctx, out: soft, update, song: () => song };
}
