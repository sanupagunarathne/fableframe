/** Optional page-turn sound, synthesized (no audio asset files): a short filtered noise swish. */
let ctx: AudioContext | null = null;

export function playPageTurn() {
  ctx ??= new AudioContext();
  const len = Math.floor(ctx.sampleRate * 0.32);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / len;
    d[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * t), 2) * (1 - t * 0.6);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 2200;
  band.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.value = 0.18;
  src.connect(band).connect(gain).connect(ctx.destination);
  src.start();
}
