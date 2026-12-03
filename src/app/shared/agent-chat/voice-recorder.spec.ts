import { extensionFor, microphoneError, pickMimeType, voiceSupported, PERMISSION_MESSAGE, NO_DEVICE_MESSAGE } from './voice-recorder';

describe('Voice recorder helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });

  const withApis = (isTypeSupported: (type: string) => boolean) => {
    vi.stubGlobal('MediaRecorder', Object.assign(function () { /* unused */ }, { isTypeSupported }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
  };

  it('is supported only with both getUserMedia and MediaRecorder', () => {
    expect(voiceSupported()).toBe(false);
    withApis(() => true);
    expect(voiceSupported()).toBe(true);
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    expect(voiceSupported()).toBe(false);
  });

  it('prefers webm/opus, then ogg/opus, then mp4 for Safari', () => {
    withApis(() => true);
    expect(pickMimeType()).toBe('audio/webm;codecs=opus');
    withApis((type) => type !== 'audio/webm;codecs=opus');
    expect(pickMimeType()).toBe('audio/ogg;codecs=opus');
    withApis((type) => type === 'audio/mp4');
    expect(pickMimeType()).toBe('audio/mp4');
    withApis(() => false);
    expect(pickMimeType()).toBeNull();
  });

  it('names the file after the container', () => {
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionFor('audio/mp4')).toBe('mp4');
    expect(extensionFor('audio/x-m4a')).toBe('mp4');
  });

  it('explains why the microphone could not be opened', () => {
    expect(microphoneError(new DOMException('no', 'NotAllowedError'))).toBe(PERMISSION_MESSAGE);
    expect(microphoneError(new DOMException('no', 'NotFoundError'))).toBe(NO_DEVICE_MESSAGE);
    expect(microphoneError(new Error('boom'))).toContain('No pudimos grabar');
  });
});
