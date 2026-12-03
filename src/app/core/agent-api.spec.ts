import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgentApi, TRANSCRIBE_TIMEOUT_MESSAGE, transcribeError } from './agent-api';
import { API_URL } from './api';

describe('Agent API transcription', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('posts the audio as multipart under `audio` with the given file name', () => {
    let result: unknown;
    TestBed.inject(AgentApi).transcribe(new Blob(['x'], { type: 'audio/mp4' }), 'voz.mp4').subscribe((r) => (result = r));
    const request = http.expectOne(`${TestBed.inject(API_URL)}/agent/transcribe`);
    expect(request.request.method).toBe('POST');
    const file = (request.request.body as FormData).get('audio') as File;
    expect(file.name).toBe('voz.mp4');
    expect(file.type).toBe('audio/mp4');
    request.flush({ transcript: 'hola', language: 'es', durationMs: null });
    expect(result).toEqual({ transcript: 'hola', language: 'es', durationMs: null });
  });

  it('shows the message the server sends and falls back to a fixed text', () => {
    const failure = (status: number, error?: unknown) => new HttpErrorResponse({ status, error });
    expect(transcribeError(failure(400, { message: 'Audio vacío.' }))).toBe('Audio vacío.');
    expect(transcribeError(failure(503, { message: 'La transcripción por voz no está disponible en este momento.' })))
      .toBe('La transcripción por voz no está disponible en este momento.');
    expect(transcribeError(failure(429))).toContain('muchas solicitudes');
    expect(transcribeError(failure(413))).toContain('demasiado largo');
    expect(transcribeError(failure(0))).toContain('No pudimos conectar');
    expect(transcribeError({ name: 'TimeoutError' })).toBe(TRANSCRIBE_TIMEOUT_MESSAGE);
  });
});
