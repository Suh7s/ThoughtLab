import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { availability, explain, startNano, type Lesson, type NanoSession } from '../state/nano';
import { Icon } from './LabIcons';

type Status = Awaited<ReturnType<typeof availability>> | 'checking' | 'starting' | 'active' | 'failed';
export function useDeviceTutor(enabled: boolean) {
  const [status, setStatus] = useState<Status>('checking');
  const [progress, setProgress] = useState(0);
  const active = useRef<{ controller: AbortController; session?: NanoSession } | undefined>(undefined);
  const version = useRef(0);
  const release = useCallback(() => {
    ++version.current;
    const current = active.current;
    active.current = undefined;
    // Aborting the create signal also closes the root language model session.
    current?.controller.abort();
    current?.session?.destroy();
  }, []);
  const check = useCallback(async () => {
    release();
    const id = version.current;
    setStatus('checking');
    const result = await availability();
    if (id === version.current) setStatus(result);
  }, [release]);
  useEffect(() => {
    if (enabled) void check();
    return release;
  }, [check, enabled, release]);

  async function enable() {
    release();
    const id = version.current;
    const controller = new AbortController();
    active.current = { controller };
    setProgress(0);
    setStatus('starting');
    try {
      const session = await startNano(controller.signal, (f) => {
        if (id === version.current && Number.isFinite(f))
          setProgress(Math.min(100, Math.max(0, Math.round(f * 100))));
      });
      if (id !== version.current) {
        session.destroy();
        return;
      }
      active.current = { controller, session };
      setStatus('active');
    } catch {
      if (id === version.current) {
        release();
        setStatus('failed');
      }
    }
  }
  const ask = useCallback(async (lesson: Lesson, signal: AbortSignal) => {
    const current = active.current;
    if (current?.session) return explain(current.session, lesson, signal, current.controller.signal);
  }, []);
  return enabled ? { status, progress, enable, check, ask } : undefined;
}

export const DeviceTutor = createContext<ReturnType<typeof useDeviceTutor>>(undefined);

export function DeviceControls({ settings = false }: { settings?: boolean }) {
  const nano = useContext(DeviceTutor);
  if (!nano) return null;
  const { status, progress, enable, check } = nano;
  const active = status === 'active',
    loading = status === 'starting';
  const download = status === 'downloadable' || status === 'downloading';
  const unavailable = status === 'unavailable' || status === 'failed';
  if (!settings && status === 'checking') return null;
  if (!settings && status === 'unavailable')
    return (
      <details className="nano-support">
        <summary>Gemini Nano unavailable</summary>
        <p>This browser can’t run the on-device model right now. You can still use the offline guide.</p>
        <button type="button" onClick={check}>
          Check again
        </button>
      </details>
    );
  return (
    <div className="device-controls">
      <div className="device-title">
        <Icon name="spark" size={16} />
        <span role="status">
          {active
            ? 'Gemini Nano on'
            : loading
              ? progress === 100
                ? 'Starting Nano…'
                : 'Preparing Nano · ' + progress + '%'
              : status === 'checking'
                ? 'Checking this browser…'
                : 'Gemini Nano'}
        </span>
        {status !== 'checking' && (
          <button type="button" onClick={active || loading || unavailable ? check : enable}>
            {active
              ? 'Turn off'
              : loading
                ? 'Cancel'
                : unavailable
                  ? 'Check again'
                  : download
                    ? 'Download & use'
                    : 'Turn on'}
          </button>
        )}
      </div>
      {loading && <progress value={progress} max={100} aria-label="Preparing Gemini Nano" />}
      <small>
        {status === 'unavailable'
          ? 'This browser can’t run Nano right now. Try a supported desktop Chrome device. The offline guide still works.'
          : status === 'failed'
            ? 'Nano couldn’t start. The offline guide is ready.'
            : active
              ? 'Answers stay on this device. Check AI explanations against the measurements.'
              : download
                ? 'Optional on-device answers. Chrome may download several GB. The guide works without it.'
                : loading
                  ? 'Keep experimenting while Chrome prepares the model.'
                  : 'Optional AI explanations in English, on this device for this tab.'}
      </small>
    </div>
  );
}
