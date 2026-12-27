/** Turns whatever a phone records into a small WAV that every speech service reads: one channel, 16 kHz. */
export async function toWav(blob: Blob): Promise<Blob> {
  const rate = 16_000, open = new AudioContext(), sound = await open.decodeAudioData(await blob.arrayBuffer());
  void open.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(sound.duration * rate)), rate), src = off.createBufferSource();
  src.buffer = sound; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0), out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const word = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  word(0, "RIFF"); out.setUint32(4, 36 + pcm.length * 2, true); word(8, "WAVEfmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); word(36, "data"); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i]!)) * 32767, true);
  return new Blob([out.buffer], { type: "audio/wav" });
}
