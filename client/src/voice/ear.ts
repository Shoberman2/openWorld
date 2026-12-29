// The microphone: it stays closed until you ask, hears one thing you say (it starts when you start and ends
// when you pause), and hands that over as plain samples at the rate the speech model wants.

/** What Whisper listens at. */
const RATE = 16000;
const BLOCK = 2048;

// Runs on the audio thread: gathers the samples into blocks and passes them on.
const TAP = `registerProcessor('ow-ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${BLOCK}); this.n = 0; }
  process(inputs) {
    const c = inputs[0] && inputs[0][0];
    if (c) for (let i = 0; i < c.length; i++) {
      this.buf[this.n++] = c[i];
      if (this.n === ${BLOCK}) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
});`;

export interface TakeOptions {
  /** How loud it is right now, 0..1, for the button to show. */
  level?(v: number): void;
  /** You started talking. */
  speaking?(): void;
  /** Give up after this long with nothing said (seconds). 0 waits for as long as it takes. */
  patience?: number;
  /** A pause this long ends it (seconds). */
  pause?: number;
}
export interface Take {
  /** What was said, at 16 kHz; null when nothing was. */
  readonly done: Promise<Float32Array | null>;
  /** Enough: take what was said so far. */
  finish(): void;
  /** Throw it away. */
  cancel(): void;
}

/** Why the microphone could not be opened, in words for a person. */
export function micProblem(e: unknown): string {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked for OpenWorld. Allow it in System Settings, under Privacy & Security, Microphone, then press the microphone again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on this computer.';
  if (name === 'NotReadableError') return 'Another app is holding the microphone. Close it and press the microphone again.';
  return 'The microphone could not be opened.';
}

export class Ear {
  private sink: ((block: Float32Array) => void) | null = null;
  private gone: (() => void) | null = null;
  /** The microphone went away (unplugged, or taken back by the system). */
  onLost: (() => void) | null = null;
  private constructor(private stream: MediaStream, private ctx: AudioContext, private node: AudioWorkletNode) {
    node.port.onmessage = (ev: MessageEvent<Float32Array>) => this.sink?.(ev.data);
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => { this.gone?.(); this.onLost?.(); });
  }

  static supported() {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined' && typeof Worker !== 'undefined';
  }

  static async open(): Promise<Ear> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const node = new AudioWorkletNode(ctx, 'ow-ear', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1 });
      ctx.createMediaStreamSource(stream).connect(node);
      if (ctx.state === 'suspended') await ctx.resume();
      return new Ear(stream, ctx, node);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
      throw e;
    }
  }

  close() {
    this.onLost = null;
    this.gone?.();
    this.sink = null;
    this.node.port.onmessage = null;
    this.node.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    void this.ctx.close().catch(() => {});
  }

  /** Hear one thing: from the first word to the pause after the last. One at a time. */
  take(o: TakeOptions = {}): Take {
    const rate = this.ctx.sampleRate, seconds = BLOCK / rate;
    const pause = o.pause ?? 0.9, patience = o.patience ?? 7;
    const blocks: Float32Array[] = [];
    // The room's own noise, learned as it goes: speech is whatever stands well clear of it.
    let floor = 0.004, loudRun = 0, started = -1, lastLoud = -1, waited = 0, over = false;
    let settle!: (v: Float32Array | null) => void;
    const done = new Promise<Float32Array | null>((r) => { settle = r; });

    // The clock on the wall backs up the count of blocks: a microphone that stops sending must not hold a take open.
    const t0 = performance.now();
    let spokeAt = 0;
    const watch = setInterval(() => {
      const now = performance.now();
      if (started < 0 ? patience > 0 && now - t0 > (patience + 1.5) * 1000 : now - spokeAt > 30000) end(started >= 0);
    }, 500);
    const end = (keep: boolean) => {
      if (over) return;
      over = true;
      clearInterval(watch);
      this.gone = null;
      this.sink = null;
      o.level?.(0);
      if (!keep || started < 0) { settle(null); return; }
      // A little before the first word and after the last: clipped edges cost words.
      const from = Math.max(0, started - Math.ceil(0.35 / seconds)), to = Math.min(blocks.length, lastLoud + 1 + Math.ceil(0.4 / seconds));
      const all = new Float32Array((to - from) * BLOCK);
      for (let i = from; i < to; i++) all.set(blocks[i], (i - from) * BLOCK);
      void resample(all, rate).then(settle, () => settle(null));
    };

    this.sink = (block) => {
      if (over) return;
      let sum = 0;
      for (let i = 0; i < block.length; i++) sum += block[i] * block[i];
      const rms = Math.sqrt(sum / block.length);
      const line = Math.max(0.014, floor * 3.2);
      const loud = rms > (started < 0 ? line : line * 0.7);
      if (!loud) floor += (Math.min(rms, 0.05) - floor) * 0.08;
      o.level?.(Math.min(1, rms / 0.12));
      blocks.push(block);
      const at = blocks.length - 1;
      if (loud) { loudRun++; lastLoud = at; } else loudRun = 0;
      if (started < 0) {
        // Two loud blocks in a row is a voice; one is a door, a key, a cough.
        if (loudRun >= 2) { started = at - 1; spokeAt = performance.now(); o.speaking?.(); }
        else {
          waited += seconds;
          // Nothing said yet: keep only the last second, so a long wait costs no memory.
          const keep = Math.ceil(1 / seconds);
          if (!loudRun && blocks.length > keep) blocks.splice(0, blocks.length - keep);
          if (patience && waited > patience) end(false);
        }
        return;
      }
      // One model window at most (30 seconds), and a pause ends it.
      if ((at - lastLoud) * seconds >= pause || (at - started) * seconds >= 27) end(true);
    };

    this.gone = () => end(false);
    return { done, finish: () => end(true), cancel: () => end(false) };
  }
}

async function resample(samples: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === RATE) return samples;
  try {
    const off = new OfflineAudioContext(1, Math.ceil((samples.length * RATE) / rate), RATE);
    const buf = off.createBuffer(1, samples.length, rate);
    buf.getChannelData(0).set(samples);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0).slice(0);
  } catch {
    // A browser that will not render at 16 kHz: average each stretch of samples into one.
    const step = rate / RATE, out = new Float32Array(Math.floor(samples.length / step));
    for (let i = 0; i < out.length; i++) {
      const a = Math.floor(i * step), b = Math.min(samples.length, Math.floor((i + 1) * step));
      let s = 0;
      for (let j = a; j < b; j++) s += samples[j];
      out[i] = s / Math.max(1, b - a);
    }
    return out;
  }
}
