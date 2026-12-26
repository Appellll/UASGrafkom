// Satu-satunya suara: rekaman assets/audio/film.wav, diputar utuh tanpa diolah. Scene sendiri bisu.
// Bila filenya tidak ada, film tetap jalan tanpa suara.
export const ready = fetch('assets/audio/film.wav').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => b && new OfflineAudioContext(2, 1, 48000).decodeAudioData(b)).catch(() => null);

export function createAudio(wav) {
  const ctx = new AudioContext(), out = ctx.createGain(); out.connect(ctx.destination);
  let song = null;
  // Mengembalikan selisih waktu suara terhadap film (detik). Film yang menyesuaikan, jadi suara tidak pernah terputus.
  const update = (t, on, mute) => {
    out.gain.value = mute ? 0 : 1;
    const late = song ? ctx.currentTime - song.zero - t : 0;
    if (song && (!on || Math.abs(late) > 0.5)) { song.s.stop(); song = null; }        // dijeda, atau waktu film digeser
    if (song) return ctx.state === 'running' ? late : 0;
    if (wav && on && t < wav.duration) {
      const s = ctx.createBufferSource(); s.buffer = wav; s.connect(out); s.start(0, t);
      song = { s, zero: ctx.currentTime - t };
    }
    return 0;
  };
  return { ctx, out, update, song: () => song };
}
