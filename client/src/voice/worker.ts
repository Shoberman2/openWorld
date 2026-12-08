/// <reference lib="webworker" />
// Speech to text, on this computer. Whisper runs here through Transformers.js and ONNX Runtime, and both are
// served by the app itself (scripts/fetch-speech.mjs pins them by checksum): no speech code comes from another
// site, and what you say never leaves this machine. Only the model's weights are downloaded, once, from
// Hugging Face, and the browser keeps them.

export type ToWorker = { kind: 'load'; base: string; /** Leave the graphics card alone (?speech=cpu). */ cpu?: boolean } | { kind: 'hear'; id: number; audio: Float32Array };
export type FromWorker =
  | { kind: 'progress'; part: number }
  | { kind: 'ready'; model: string; device: 'gpu' | 'cpu' }
  | { kind: 'heard'; id: number; text: string; ms: number }
  | { kind: 'failed'; id?: number; message: string };

type Hear = (audio: Float32Array) => Promise<{ text: string } | { text: string }[]>;
interface Lib {
  env: { allowLocalModels: boolean; backends: { onnx: { wasm: { wasmPaths: unknown } } } };
  pipeline(task: string, model: string, options: Record<string, unknown>): Promise<Hear>;
}
interface Way { model: string; device: unknown; dtype: unknown; on: 'gpu' | 'cpu'; bytes: number }

/**
 * With a graphics card to lean on: the better model, its heavy half (the part that listens) on the card and
 * its light half (the part that writes) on the processor, where the small files run. Without one: the
 * smallest model, which a processor alone turns around in about a second.
 */
const WAYS: Way[] = [
  { model: 'onnx-community/whisper-base.en', device: { encoder_model: 'webgpu', decoder_model_merged: 'wasm' }, dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' }, on: 'gpu', bytes: 136e6 },
  { model: 'onnx-community/whisper-tiny.en', device: 'wasm', dtype: 'q8', on: 'cpu', bytes: 41e6 },
];

const post = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);
let ready: Promise<Hear> | null = null;

async function hasGpu() {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch { return false; }
}

async function load(base: string, cpu = false): Promise<Hear> {
  const lib = await import(/* @vite-ignore */ `${base}transformers.min.js`) as Lib;
  lib.env.allowLocalModels = false;
  lib.env.backends.onnx.wasm.wasmPaths = { mjs: `${base}ort-wasm-simd-threaded.asyncify.mjs`, wasm: `${base}ort-wasm-simd-threaded.asyncify.wasm` };
  const gpu = !cpu && await hasGpu();
  let last: unknown = null;
  for (const way of WAYS) {
    if (way.on === 'gpu' && !gpu) continue;
    try {
      const got = new Map<string, number>();
      let sent = -1;
      const hear = await lib.pipeline('automatic-speech-recognition', way.model, {
        device: way.device, dtype: way.dtype,
        progress_callback: (p: { status?: string; file?: string; loaded?: number }) => {
          if (p.status !== 'progress' || !p.file || !p.file.endsWith('.onnx')) return;
          got.set(p.file, p.loaded ?? 0);
          let sum = 0;
          for (const n of got.values()) sum += n;
          const part = Math.min(0.99, sum / way.bytes);
          if (part - sent >= 0.01) { sent = part; post({ kind: 'progress', part }); }
        },
      });
      // The first run is the slow one (it sets the model up): spend it on a second of silence, not on you.
      await hear(new Float32Array(16000));
      post({ kind: 'ready', model: way.model, device: way.on });
      return hear;
    } catch (e) { last = e; }
  }
  throw last ?? new Error('No speech model could start.');
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  if (m.kind === 'load') {
    ready ??= load(m.base, m.cpu);
    ready.catch((e) => { ready = null; post({ kind: 'failed', message: String((e as Error)?.message ?? e) }); });
    return;
  }
  const { id, audio } = m;
  if (!ready) { post({ kind: 'failed', id, message: 'The speech model is not loaded.' }); return; }
  void ready.then(async (hear) => {
    const t0 = performance.now();
    const out = await hear(audio);
    post({ kind: 'heard', id, text: (Array.isArray(out) ? out[0]?.text ?? '' : out.text).trim(), ms: Math.round(performance.now() - t0) });
  }).catch((e) => post({ kind: 'failed', id, message: String((e as Error)?.message ?? e) }));
};
