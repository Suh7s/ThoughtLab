import { useCallback, useEffect, useRef, useState } from 'react';
import { postSpeechSynthesis } from '../services/tutorApi';
import { createRequestId } from '../state/labReducer';

export interface SpeechAudioPayload {
  readonly audioBase64: string;
  readonly mimeType: string;
}

export interface SpeechPlayerControls {
  readonly isMuted: boolean;
  readonly autoSpeak: boolean;
  readonly speakingEntryId: string | null;
  readonly activeSource: 'gemini' | 'browser' | null;
  readonly toggleMute: () => void;
  readonly toggleAutoSpeak: () => void;
  readonly stopSpeech: () => void;
  readonly speakEntry: (
    entryId: string,
    text: string,
    cachedAudio?: SpeechAudioPayload,
    onCacheAudio?: (audio: SpeechAudioPayload) => void,
  ) => Promise<void>;
}

function base64ToObjectUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function useSpeechPlayer(): SpeechPlayerControls {
  const [isMuted, setIsMuted] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingEntryId, setSpeakingEntryId] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<'gemini' | 'browser' | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopSpeech = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    setSpeakingEntryId(null);
    setActiveSource(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const playBrowserSpeechFallback = useCallback(
    (entryId: string, text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingEntryId(null);
        setActiveSource(null);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text.slice(0, 1150));
        utterance.rate = 1.02;
        utterance.onend = () => {
          setSpeakingEntryId((cur) => (cur === entryId ? null : cur));
          setActiveSource(null);
        };
        utterance.onerror = () => {
          setSpeakingEntryId((cur) => (cur === entryId ? null : cur));
          setActiveSource(null);
        };
        setSpeakingEntryId(entryId);
        setActiveSource('browser');
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingEntryId(null);
        setActiveSource(null);
      }
    },
    [],
  );

  const playBase64Audio = useCallback(
    async (entryId: string, payload: SpeechAudioPayload, fallbackText: string) => {
      try {
        const url = base64ToObjectUrl(payload.audioBase64, payload.mimeType);
        objectUrlRef.current = url;
        const audio = new Audio(url);
        audioElRef.current = audio;
        audio.onended = () => {
          if (objectUrlRef.current === url) {
            URL.revokeObjectURL(url);
            objectUrlRef.current = null;
          }
          setSpeakingEntryId((cur) => (cur === entryId ? null : cur));
          setActiveSource(null);
        };
        audio.onerror = () => {
          if (objectUrlRef.current === url) {
            URL.revokeObjectURL(url);
            objectUrlRef.current = null;
          }
          playBrowserSpeechFallback(entryId, fallbackText);
        };
        setSpeakingEntryId(entryId);
        setActiveSource('gemini');
        await audio.play();
      } catch {
        playBrowserSpeechFallback(entryId, fallbackText);
      }
    },
    [playBrowserSpeechFallback],
  );

  const speakEntry = useCallback(
    async (
      entryId: string,
      text: string,
      cachedAudio?: SpeechAudioPayload,
      onCacheAudio?: (audio: SpeechAudioPayload) => void,
    ) => {
      if (isMuted || !text.trim()) return;
      stopSpeech();

      if (import.meta.env.MODE === 'pages') {
        playBrowserSpeechFallback(entryId,text);
        return;
      }
      if (cachedAudio?.audioBase64) {
        await playBase64Audio(entryId, cachedAudio, text);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setSpeakingEntryId(entryId);

      try {
        const res = await postSpeechSynthesis(
          {
            requestId: createRequestId('tts'),
            text: text.trim().slice(0, 1150),
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

        if (res.available && res.audioBase64) {
          const payload: SpeechAudioPayload = {
            audioBase64: res.audioBase64,
            mimeType: res.mimeType ?? 'audio/wav',
          };
          onCacheAudio?.(payload);
          await playBase64Audio(entryId, payload, text);
        } else {
          playBrowserSpeechFallback(entryId, text);
        }
      } catch {
        if (!controller.signal.aborted) {
          playBrowserSpeechFallback(entryId, text);
        }
      }
    },
    [isMuted, stopSpeech, playBase64Audio, playBrowserSpeechFallback],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next) stopSpeech();
      return next;
    });
  }, [stopSpeech]);

  const toggleAutoSpeak = useCallback(() => {
    setAutoSpeak((prev) => !prev);
  }, []);

  return {
    isMuted,
    autoSpeak,
    speakingEntryId,
    activeSource,
    toggleMute,
    toggleAutoSpeak,
    stopSpeech,
    speakEntry,
  };
}
