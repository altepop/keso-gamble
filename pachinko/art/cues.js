// Original synthesized cues for offline audition. The preview never imports them.
export const CUES = Object.freeze({
  shutter: Object.freeze({durationMs: 340, startHz: 176, endHz: 82, overtone: 1.9}),
  generator: Object.freeze({durationMs: 550, startHz: 110, endHz: 165, overtone: 2.04}),
  lamp: Object.freeze({durationMs: 430, startHz: 392, endHz: 438, overtone: 1.5}),
});

export function renderCue(name) {
  if (!Object.hasOwn(CUES, name)) throw new RangeError('Unknown cue');
  const {durationMs, startHz, endHz, overtone} = CUES[name];
  const rate = 24000;
  const length = durationMs * rate / 1000;
  const bytes = new Uint8Array(44 + length * 2);
  const wav = new DataView(bytes.buffer);
  const tag = (offset, text) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  tag(0, 'RIFF'); wav.setUint32(4, bytes.length - 8, true); tag(8, 'WAVE');
  tag(12, 'fmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
  tag(36, 'data'); wav.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    const elapsed = i / rate;
    const t = i / (length - 1);
    const phase = 2 * Math.PI * elapsed * (startHz + (endHz - startHz) * t / 2);
    const envelope = Math.min(1, t * 12, (1 - t) * 5) * (1 - 0.5 * t);
    const sample = 0.16 * envelope * (0.75 * Math.sin(phase) + 0.25 * Math.sin(phase * overtone));
    wav.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return bytes;
}
