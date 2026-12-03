/** Microphone recording for the assistant. Loaded on demand, the first time somebody holds a voice button. */

/** A recording is finished by itself after this long. */
export const MAX_RECORDING_MS = 60_000;
/** Anything shorter is a tap, not a message. */
export const MIN_RECORDING_MS = 300;

/** In order of preference: Chrome and Firefox, then Safari. */
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

export const PERMISSION_MESSAGE = 'Permite el acceso al micrófono para hablarle al asistente.';
export const NO_DEVICE_MESSAGE = 'No encontramos un micrófono. Conecta uno e inténtalo de nuevo.';
export const BUSY_DEVICE_MESSAGE = 'No pudimos usar el micrófono. Revisa que otra aplicación no lo esté usando.';
export const RECORDING_FAILED_MESSAGE = 'No pudimos grabar el audio. Inténtalo de nuevo.';

/** Without both APIs there is nothing to record with, and the voice buttons are not shown. */
export function voiceSupported(): boolean {
  return typeof globalThis.MediaRecorder === 'function'
    && typeof globalThis.navigator?.mediaDevices?.getUserMedia === 'function';
}

/** The first container the browser can record, or `null` to let it choose. */
export function pickMimeType(): string | null {
  const check = globalThis.MediaRecorder?.isTypeSupported;
  if (typeof check !== 'function') return null;
  return MIME_TYPES.find((type) => check.call(globalThis.MediaRecorder, type)) ?? null;
}

/** `audio/webm;codecs=opus` -> `audio/webm`. */
export function baseType(mimeType: string): string {
  return mimeType.split(';')[0].trim().toLowerCase();
}

/** The file name extension the server uses to recognise the format. */
export function extensionFor(mimeType: string): string {
  const base = baseType(mimeType);
  if (base.includes('ogg')) return 'ogg';
  if (base.includes('mp4') || base.includes('m4a') || base.includes('aac')) return 'mp4';
  if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
  if (base.includes('wav')) return 'wav';
  return 'webm';
}

/** The text the user sees when the microphone could not be opened. */
export function microphoneError(error: unknown): string {
  switch ((error as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return PERMISSION_MESSAGE;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return NO_DEVICE_MESSAGE;
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return BUSY_DEVICE_MESSAGE;
    default:
      return RECORDING_FAILED_MESSAGE;
  }
}

export interface Recording {
  blob: Blob;
  /** Container without parameters, for example `audio/webm`. */
  mimeType: string;
  durationMs: number;
}

/** One recording. It always lets the microphone go, whichever way it ends. */
export class VoiceRecorder {
  private readonly chunks: Blob[] = [];
  private startedAt = 0;
  private done = false;
  private context?: AudioContext;
  private analyser?: AnalyserNode;
  private samples?: Uint8Array<ArrayBuffer>;

  private constructor(private readonly stream: MediaStream, private readonly recorder: MediaRecorder) {
    recorder.ondataavailable = (event) => {
      if (event.data?.size) this.chunks.push(event.data);
    };
    try {
      const Context = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context) {
        this.context = new Context();
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 512;
        this.samples = new Uint8Array(this.analyser.fftSize);
        this.context.createMediaStreamSource(stream).connect(this.analyser);
      }
    } catch {
      // The level indicator is a nicety; recording works without it.
      this.analyser = undefined;
    }
  }

  /** Asks for the microphone. Rejects with an error whose name `microphoneError` understands. */
  static async open(): Promise<VoiceRecorder> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const type = pickMimeType();
      return new VoiceRecorder(stream, type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream));
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  start(): void {
    this.startedAt = Date.now();
    this.recorder.start();
  }

  /** Volume between 0 and 1 (root mean square of the latest samples). */
  level(): number {
    if (!this.analyser || !this.samples) return 0;
    this.analyser.getByteTimeDomainData(this.samples);
    let sum = 0;
    for (const sample of this.samples) {
      const centered = (sample - 128) / 128;
      sum += centered * centered;
    }
    return Math.min(1, Math.sqrt(sum / this.samples.length) * 3);
  }

  /** Ends the recording and resolves with what was captured. */
  stop(): Promise<Recording> {
    return new Promise<Recording>((resolve, reject) => {
      if (this.done) {
        reject(new Error('finished'));
        return;
      }
      const durationMs = Date.now() - this.startedAt;
      const finish = () => {
        const mimeType = baseType(this.recorder.mimeType || this.chunks[0]?.type || 'audio/webm');
        this.release();
        resolve({ blob: new Blob(this.chunks, { type: mimeType }), mimeType, durationMs });
      };
      this.recorder.onstop = finish;
      this.recorder.onerror = () => {
        this.release();
        reject(new Error('recorder'));
      };
      try {
        if (this.recorder.state === 'inactive') finish();
        else this.recorder.stop();
      } catch (error) {
        this.release();
        reject(error);
      }
    });
  }

  /** Throws the recording away. */
  discard(): void {
    this.recorder.ondataavailable = null;
    this.recorder.onstop = null;
    this.recorder.onerror = null;
    try {
      if (this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {
      // Already stopped.
    }
    this.release();
  }

  /** Turns the microphone off. */
  private release(): void {
    this.done = true;
    this.stream.getTracks().forEach((track) => track.stop());
    void this.context?.close().catch(() => undefined);
  }
}
