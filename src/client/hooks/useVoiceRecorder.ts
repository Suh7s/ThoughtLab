import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedAudioMimeType } from '../../shared/index.js';

export interface CapturedVoiceClip {
  readonly audioBase64: string;
  readonly mimeType: SupportedAudioMimeType;
  readonly durationMs: number;
}

export interface VoiceRecorderState {
  readonly status: 'idle' | 'requesting_permission' | 'recording';
  readonly elapsedMs: number;
  readonly maxDurationMs: number;
  readonly error: string | null;
  readonly isSupported: boolean;
  readonly startRecording: () => Promise<void>;
  readonly stopAndSend: () => void;
  readonly cancelRecording: () => void;
  readonly clearError: () => void;
}

const MAX_RECORDING_DURATION_MS = 24_000;

function detectSupportedAudioMime(): {
  readonly recorderMimeType?: string;
  readonly normalizedMime: SupportedAudioMimeType;
} {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { normalizedMime: 'audio/webm' };
  }
  const candidates: readonly {
    readonly raw: string;
    readonly normalized: SupportedAudioMimeType;
  }[] = [
    { raw: 'audio/webm;codecs=opus', normalized: 'audio/webm' },
    { raw: 'audio/webm', normalized: 'audio/webm' },
    { raw: 'audio/mp4', normalized: 'audio/mp4' },
    { raw: 'audio/ogg;codecs=opus', normalized: 'audio/ogg' },
    { raw: 'audio/ogg', normalized: 'audio/ogg' },
    { raw: 'audio/wav', normalized: 'audio/wav' },
  ];

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.raw)) {
      return { recorderMimeType: c.raw, normalizedMime: c.normalized };
    }
  }
  return { normalizedMime: 'audio/webm' };
}

function normalizeBlobMime(
  blobType: string,
  fallback: SupportedAudioMimeType,
): SupportedAudioMimeType {
  const lower = blobType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('aac')) return 'audio/mp4';
  if (lower.includes('ogg')) return 'audio/ogg';
  if (lower.includes('wav')) return 'audio/wav';
  if (lower.includes('webm')) return 'audio/webm';
  return fallback;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function stopAllMediaStreamTracks(
  stream: Pick<MediaStream, 'getTracks'> | null | undefined,
): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore track stop errors during teardown
    }
  }
}

/**
 * Ensures a newly resolved getUserMedia stream is immediately stopped and discarded
 * if the user cancelled or the component unmounted while awaiting microphone permission.
 */
export function guardAcquiredMediaStream<T extends Pick<MediaStream, 'getTracks'>>(
  stream: T,
  isCancelledOrUnmounted: boolean,
): T | null {
  if (isCancelledOrUnmounted) {
    stopAllMediaStreamTracks(stream);
    return null;
  }
  return stream;
}

export function useVoiceRecorder(
  onClipReady: (clip: CapturedVoiceClip) => void,
): VoiceRecorderState {
  const [status, setStatus] = useState<'idle' | 'requesting_permission' | 'recording'>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const unmountedRef = useRef(false);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const onClipReadyRef = useRef(onClipReady);
  onClipReadyRef.current = onClipReady;

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  /** Unconditionally stops all MediaStreamTracks and clears timers. */
  const releaseHardwareAndTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    if (streamRef.current) {
      stopAllMediaStreamTracks(streamRef.current);
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      recorderRef.current = null;
      chunksRef.current = [];
      releaseHardwareAndTimers();
    };
  }, [releaseHardwareAndTimers]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError('Browser audio recording is not supported in this environment.');
      return;
    }
    if (status !== 'idle') return;

    setError(null);
    setStatus('requesting_permission');
    cancelledRef.current = false;
    chunksRef.current = [];

    try {
      const rawStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const stream = guardAcquiredMediaStream(
        rawStream,
        cancelledRef.current || unmountedRef.current,
      );
      if (!stream) {
        if (!unmountedRef.current) {
          setStatus('idle');
          setElapsedMs(0);
        }
        return;
      }
      streamRef.current = stream;

      const { recorderMimeType, normalizedMime } = detectSupportedAudioMime();
      const recorder = recorderMimeType
        ? new MediaRecorder(stream, { mimeType: recorderMimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0 && !cancelledRef.current) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cancelledRef.current = true;
        chunksRef.current = [];
        releaseHardwareAndTimers();
        recorderRef.current = null;
        setStatus('idle');
        setElapsedMs(0);
        setError('Microphone recording encountered an error and was safely stopped.');
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const durationMs = Math.min(
          30_000,
          Math.max(150, Date.now() - startedAtRef.current),
        );
        const collectedChunks = [...chunksRef.current];
        chunksRef.current = [];
        releaseHardwareAndTimers();
        recorderRef.current = null;
        setStatus('idle');
        setElapsedMs(0);

        if (wasCancelled || collectedChunks.length === 0) {
          return;
        }

        const mimeType = normalizeBlobMime(recorder.mimeType || '', normalizedMime);
        const blob = new Blob(collectedChunks, { type: mimeType });
        if (blob.size < 32) {
          setError('Recorded clip was empty. Hold or speak briefly before sending.');
          return;
        }
        if (blob.size > 2_600_000) {
          setError('Audio clip exceeded maximum size limit. Please record a shorter question.');
          return;
        }

        void blobToBase64(blob)
          .then((audioBase64) => {
            onClipReadyRef.current({
              audioBase64,
              mimeType,
              durationMs,
            });
          })
          .catch(() => {
            setError('Failed to encode recorded audio clip.');
          });
      };

      startedAtRef.current = Date.now();
      setElapsedMs(0);
      recorder.start(250);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 100);

      autoStopRef.current = window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          recorderRef.current.stop();
        }
      }, MAX_RECORDING_DURATION_MS);
    } catch {
      releaseHardwareAndTimers();
      recorderRef.current = null;
      chunksRef.current = [];
      setStatus('idle');
      setElapsedMs(0);
      setError('Microphone access was denied or unavailable.');
    }
  }, [isSupported, status, releaseHardwareAndTimers]);

  const stopAndSend = useCallback(() => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      releaseHardwareAndTimers();
      setStatus('idle');
    }
  }, [releaseHardwareAndTimers]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    chunksRef.current = [];
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    releaseHardwareAndTimers();
    recorderRef.current = null;
    setStatus('idle');
    setElapsedMs(0);
  }, [releaseHardwareAndTimers]);

  const clearError = useCallback(() => setError(null), []);

  return {
    status,
    elapsedMs,
    maxDurationMs: MAX_RECORDING_DURATION_MS,
    error,
    isSupported,
    startRecording,
    stopAndSend,
    cancelRecording,
    clearError,
  };
}
