import type {
  ApiErrorEnvelope,
  AudioTutorRequest,
  SpeechSynthesisRequest,
  SpeechSynthesisResponse,
  TextTutorRequest,
  TutorResponse,
} from '../../shared/index.js';

export class TutorClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId?: string;

  constructor(code: string, message: string, status: number, requestId?: string) {
    super(message);
    this.name = 'TutorClientError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

async function parseJsonOrError<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const maybeErr = body as Partial<ApiErrorEnvelope> | null;
    const code =
      maybeErr?.error?.code ??
      (res.status === 503
        ? 'AI_UNCONFIGURED'
        : res.status === 429
          ? 'RATE_LIMITED'
          : 'UPSTREAM_AI_ERROR');
    const message =
      maybeErr?.error?.message ??
      (res.status === 503
        ? 'Gemini tutor is not configured on the server (GEMINI_API_KEY unset). Local physics simulation remains fully interactive.'
        : `Tutor request failed with HTTP ${res.status}.`);
    throw new TutorClientError(code, message, res.status, maybeErr?.error?.requestId);
  }

  if (!body || typeof body !== 'object') {
    throw new TutorClientError(
      'INTERNAL_ERROR',
      'Received malformed response from tutor endpoint.',
      res.status,
    );
  }

  return body as T;
}

export async function postTextTutorTurn(
  payload: TextTutorRequest,
  signal?: AbortSignal,
): Promise<TutorResponse> {
  const res = await fetch('/api/tutor/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonOrError<TutorResponse>(res);
}

export async function postVoiceTutorTurn(
  payload: AudioTutorRequest,
  signal?: AbortSignal,
): Promise<TutorResponse> {
  const res = await fetch('/api/tutor/voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonOrError<TutorResponse>(res);
}

export async function postSpeechSynthesis(
  payload: SpeechSynthesisRequest,
  signal?: AbortSignal,
): Promise<SpeechSynthesisResponse> {
  const res = await fetch('/api/tutor/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonOrError<SpeechSynthesisResponse>(res);
}
