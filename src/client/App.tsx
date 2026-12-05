import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  COORDINATE_CONVENTION,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  evaluateExperimentAtTime,
  generateExperimentTrajectory,
  type CapabilitiesResponse,
  type ExperimentConfig,
  type ExperimentFamilyId,
  type TutorScientificContext,
  type TutorTriggerKind,
} from '../shared/index.js';
import { ParameterControls } from './components/ParameterControls';
import { PhysicsStage } from './components/PhysicsStage';
import { QuestionComposerBar } from './components/QuestionComposerBar';
import { TelemetryAndPlots } from './components/TelemetryAndPlots';
import { TutorDock } from './components/TutorDock';
import { useSpeechPlayer } from './hooks/useSpeechPlayer';
import type { CapturedVoiceClip } from './hooks/useVoiceRecorder';
import {
  TutorClientError,
  postTextTutorTurn,
  postVoiceTutorTurn,
} from './services/tutorApi';
import {
  computeChangedParameterSummary,
  createInitialLabState,
  createRequestId,
  labReducer,
  sanitizeExperimentConfig,
  shouldAcceptTutorResponse,
} from './state/labReducer';
import { EXPERIMENT_PRESETS, type ExperimentPreset } from './state/presets';

const PARAMETER_COMMIT_DEBOUNCE_MS = 650;

export type MobileWorkspaceTab = 'stage' | 'parameters' | 'tutor' | 'analysis';

export function App() {
  const [state, dispatch] = useReducer(labReducer, undefined, () => createInitialLabState());
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [lastModality, setLastModality] = useState<'text' | 'voice'>('text');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileWorkspaceTab>('stage');
  const speechPlayer = useSpeechPlayer();

  // Live mutable refs for async callbacks, stale-revision guard, and 60fps RAF loop
  const stateRef = useRef(state);
  stateRef.current = state;

  const speechRef = useRef(speechPlayer);
  speechRef.current = speechPlayer;

  const tutorAbortRef = useRef<AbortController | null>(null);
  const commitDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function probeBackend() {
      try {
        const [healthRes, capRes] = await Promise.all([
          fetch('/api/health', { signal: controller.signal }),
          fetch('/api/capabilities', { signal: controller.signal }),
        ]);
        if (healthRes.ok) {
          const healthJson = (await healthRes.json()) as { status?: string };
          setHealthOk(healthJson.status === 'ok');
        } else {
          setHealthOk(false);
        }
        if (capRes.ok) {
          const capJson = (await capRes.json()) as CapabilitiesResponse;
          setCapabilities(capJson);
        }
      } catch {
        if (!controller.signal.aborted) {
          setHealthOk(false);
        }
      }
    }

    void probeBackend();
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      tutorAbortRef.current?.abort();
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
      }
    };
  }, []);

  // Authoritative local deterministic physics evaluation (60fps, zero network latency)
  const measurements = useMemo(
    () => evaluateExperimentAtTime(state.activeConfig, state.simulationTimeSec),
    [state.activeConfig, state.simulationTimeSec],
  );

  const previousMeasurements = useMemo(() => {
    if (
      !state.previousCommittedConfig ||
      state.previousCommittedConfig.familyId !== state.activeConfig.familyId
    ) {
      return undefined;
    }
    return evaluateExperimentAtTime(state.previousCommittedConfig, 0);
  }, [state.previousCommittedConfig, state.activeConfig.familyId]);

  const trajectory = useMemo(
    () => generateExperimentTrajectory(state.activeConfig, 160),
    [state.activeConfig],
  );

  const original = useMemo(() => {
    if (state.originalConfig.familyId !== state.activeConfig.familyId ||
        JSON.stringify(state.originalConfig.params) === JSON.stringify(state.activeConfig.params)) {
      return undefined;
    }
    return state.originalConfig;
  }, [state.originalConfig, state.activeConfig]);
  const comparisonChanges = useMemo(
    () => original ? computeChangedParameterSummary(original, state.activeConfig).filter(change => !change.startsWith('scenario:')) : [],
    [original, state.activeConfig],
  );
  const originalTrajectory = useMemo(
    () => original && generateExperimentTrajectory(original, 160),
    [original],
  );
  const originalMeasurements = useMemo(
    () => original && evaluateExperimentAtTime(original, state.simulationTimeSec),
    [original, state.simulationTimeSec],
  );

  const playbackDuration = Math.max(trajectory.totalDurationSec, originalTrajectory?.totalDurationSec ?? 0);
  const totalDurationRef = useRef(playbackDuration);
  totalDurationRef.current = playbackDuration;

  // Smooth requestAnimationFrame playback loop
  useEffect(() => {
    if (!state.isPlaying) return;
    let rafId = 0;
    let lastTs: number | null = null;

    const stepFrame = (now: number) => {
      if (lastTs !== null) {
        const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
        const cur = stateRef.current;
        const maxDur = Math.max(0, totalDurationRef.current);
        const nextTime = cur.simulationTimeSec + rawDt * cur.visualization.playbackRate;

        if (nextTime >= maxDur) {
          dispatch({ type: 'SET_SIMULATION_TIME', timeSec: maxDur, stopPlaying: true });
          return;
        }
        dispatch({ type: 'SET_SIMULATION_TIME', timeSec: nextTime });
      }
      lastTs = now;
      rafId = window.requestAnimationFrame(stepFrame);
    };

    rafId = window.requestAnimationFrame(stepFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [state.isPlaying]);

  const cancelInFlightTutorRequest = useCallback(() => {
    if (tutorAbortRef.current) {
      tutorAbortRef.current.abort();
      tutorAbortRef.current = null;
    }
    const prevReqId = stateRef.current.activeRequestId;
    if (prevReqId) {
      dispatch({ type: 'TUTOR_REQUEST_ABORTED', requestId: prevReqId });
    }
  }, []);

  const executeTextTutorTurn = useCallback(
    async (params: {
      message: string;
      trigger: TutorTriggerKind;
      context: TutorScientificContext;
      showUserBubble: boolean;
    }) => {
      cancelInFlightTutorRequest();
      setLastModality('text');

      const requestId = createRequestId('turn');
      const timestampIso = new Date().toISOString();
      const controller = new AbortController();
      tutorAbortRef.current = controller;

      dispatch({
        type: 'TUTOR_REQUEST_STARTED',
        requestId,
        userEntry: params.showUserBubble
          ? {
              text: params.message,
              modality: 'text',
              trigger: params.trigger,
              timestampIso,
            }
          : undefined,
      });

      const wantSpeech = speechRef.current.autoSpeak && !speechRef.current.isMuted;

      try {
        const response = await postTextTutorTurn(
          {
            requestId,
            trigger: params.trigger,
            message: params.message,
            context: params.context,
            history: stateRef.current.history,
            ...(wantSpeech ? { wantSpeech: true } : {}),
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        if (
          !shouldAcceptTutorResponse(
            response,
            stateRef.current.experimentRevision,
            stateRef.current.activeRequestId,
          )
        ) {
          return;
        }

        dispatch({
          type: 'TUTOR_RESPONSE_RECEIVED',
          response,
          modality: 'text',
          trigger: params.trigger,
          timestampIso: new Date().toISOString(),
        });

        if (speechRef.current.autoSpeak && !speechRef.current.isMuted) {
          const entryId = `tutor-${response.requestId}`;
          void speechRef.current.speakEntry(
            entryId,
            response.explanation,
            response.speechAudio,
            (audio) => dispatch({ type: 'CACHE_ENTRY_SPEECH', entryId, speechAudio: audio }),
          );
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        const errorState =
          err instanceof TutorClientError
            ? { code: err.code, message: err.message, requestId: err.requestId }
            : {
                code: 'NETWORK_ERROR',
                message:
                  'Could not reach /api/tutor/turn. Local deterministic physics simulation remains fully interactive.',
              };
        dispatch({
          type: 'TUTOR_REQUEST_FAILED',
          requestId,
          error: errorState,
        });
      }
    },
    [cancelInFlightTutorRequest],
  );

  const commitConfigAndExplain = useCallback(
    (candidateConfig: ExperimentConfig, resetPlayback = false) => {
      const safeNext = sanitizeExperimentConfig(candidateConfig);
      const current = stateRef.current;
      const changes = computeChangedParameterSummary(current.committedConfig, safeNext);
      if (changes.length === 0) {
        return;
      }

      cancelInFlightTutorRequest();

      const nextRevision = current.experimentRevision + 1;
      const previousCommittedConfig = current.committedConfig;

      dispatch({
        type: 'COMMIT_CONFIG',
        config: safeNext,
        resetPlayback,
      });

      if (safeNext.familyId === 'inclined_plane' && resetPlayback) {
        const canSlide = evaluateExperimentAtTime(safeNext, 0).totalDurationSec > 0;
        if (canSlide) setMobileTab('stage');
        dispatch({ type: 'SET_PLAYING', isPlaying: canSlide });
      }
      const nextSimTime = resetPlayback ? 0 : current.simulationTimeSec;

      const context: TutorScientificContext = {
        experimentRevision: nextRevision,
        currentConfig: safeNext,
        previousCommittedConfig,
        changedParameterSummary: changes,
        selectedObjectId: current.selectedObjectId,
        simulationTimeSec: Math.max(0, Math.min(10_000_000, nextSimTime)),
        visualization: current.visualization,
      };

      void executeTextTutorTurn({
        message: `Explain the physical effect of changing ${changes.join(', ')}.`,
        trigger: 'parameter_change',
        context,
        showUserBubble: true,
      });
    },
    [cancelInFlightTutorRequest, executeTextTutorTurn],
  );

  const handlePreviewConfig = useCallback((nextConfig: ExperimentConfig) => {
    dispatch({ type: 'PREVIEW_CONFIG', config: nextConfig });
  }, []);

  const handleScheduleCommit = useCallback(
    (nextConfig: ExperimentConfig, immediate = false) => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }
      if (immediate) {
        commitConfigAndExplain(nextConfig, true);
        return;
      }
      commitDebounceRef.current = window.setTimeout(() => {
        commitDebounceRef.current = null;
        commitConfigAndExplain(nextConfig, false);
      }, PARAMETER_COMMIT_DEBOUNCE_MS);
    },
    [commitConfigAndExplain],
  );

  const handleSwitchFamily = useCallback(
    (familyId: ExperimentFamilyId) => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }
      cancelInFlightTutorRequest();
      dispatch({ type: 'SWITCH_FAMILY', familyId });
    },
    [cancelInFlightTutorRequest],
  );

  const handleApplyPreset = useCallback(
    (preset: ExperimentPreset) => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }
      dispatch({ type: 'PREVIEW_CONFIG', config: preset.config, resetPlayback: true });
      commitConfigAndExplain(preset.config, true);
      dispatch({ type: 'SET_PLAYING', isPlaying: true });
    },
    [commitConfigAndExplain],
  );

  const handleSendQuestion = useCallback(
    (question: string, trigger: TutorTriggerKind = 'user_question') => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }

      let cur = stateRef.current;
      const uncommittedDiff = computeChangedParameterSummary(cur.committedConfig, cur.activeConfig);
      let activeRev = cur.experimentRevision;
      let prevCommitted = cur.previousCommittedConfig;
      let changedSummary = cur.changedParameterSummary;

      if (uncommittedDiff.length > 0) {
        activeRev = cur.experimentRevision + 1;
        prevCommitted = cur.committedConfig;
        changedSummary = uncommittedDiff;
        dispatch({ type: 'COMMIT_CONFIG', config: cur.activeConfig });
        cur = {
          ...cur,
          committedConfig: cur.activeConfig,
          previousCommittedConfig: prevCommitted,
          changedParameterSummary: changedSummary,
          experimentRevision: activeRev,
        };
      }

      const context: TutorScientificContext = {
        experimentRevision: activeRev,
        currentConfig: cur.activeConfig,
        ...(prevCommitted ? { previousCommittedConfig: prevCommitted } : {}),
        ...(changedSummary && changedSummary.length > 0
          ? { changedParameterSummary: changedSummary }
          : {}),
        selectedObjectId: cur.selectedObjectId,
        simulationTimeSec: Math.max(0, Math.min(10_000_000, cur.simulationTimeSec)),
        visualization: cur.visualization,
      };

      void executeTextTutorTurn({
        message: question,
        trigger,
        context,
        showUserBubble: true,
      });
    },
    [executeTextTutorTurn],
  );

  const handleSendVoiceClip = useCallback(
    async (clip: CapturedVoiceClip) => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }
      cancelInFlightTutorRequest();
      setLastModality('voice');

      const cur = stateRef.current;
      const requestId = createRequestId('voice');
      const timestampIso = new Date().toISOString();
      const trigger: 'user_question' | 'followup_question' =
        cur.feed.length > 0 ? 'followup_question' : 'user_question';

      const controller = new AbortController();
      tutorAbortRef.current = controller;

      dispatch({
        type: 'TUTOR_REQUEST_STARTED',
        requestId,
        userEntry: {
          text: 'Spoken physics question (transcribing…)',
          modality: 'voice',
          trigger,
          timestampIso,
        },
      });

      const context: TutorScientificContext = {
        experimentRevision: cur.experimentRevision,
        currentConfig: cur.activeConfig,
        ...(cur.previousCommittedConfig
          ? { previousCommittedConfig: cur.previousCommittedConfig }
          : {}),
        ...(cur.changedParameterSummary && cur.changedParameterSummary.length > 0
          ? { changedParameterSummary: cur.changedParameterSummary }
          : {}),
        selectedObjectId: cur.selectedObjectId,
        simulationTimeSec: Math.max(0, Math.min(10_000_000, cur.simulationTimeSec)),
        visualization: cur.visualization,
      };

      const wantSpeech = speechRef.current.autoSpeak && !speechRef.current.isMuted;

      try {
        const response = await postVoiceTutorTurn(
          {
            requestId,
            trigger,
            audioBase64: clip.audioBase64,
            mimeType: clip.mimeType,
            durationMs: clip.durationMs,
            context,
            history: cur.history,
            ...(wantSpeech ? { wantSpeech: true } : {}),
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        if (
          !shouldAcceptTutorResponse(
            response,
            stateRef.current.experimentRevision,
            stateRef.current.activeRequestId,
          )
        ) {
          return;
        }

        dispatch({
          type: 'TUTOR_RESPONSE_RECEIVED',
          response,
          modality: 'voice',
          trigger,
          timestampIso: new Date().toISOString(),
        });

        if (speechRef.current.autoSpeak && !speechRef.current.isMuted) {
          const entryId = `tutor-${response.requestId}`;
          void speechRef.current.speakEntry(
            entryId,
            response.explanation,
            response.speechAudio,
            (audio) => dispatch({ type: 'CACHE_ENTRY_SPEECH', entryId, speechAudio: audio }),
          );
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        const errorState =
          err instanceof TutorClientError
            ? { code: err.code, message: err.message, requestId: err.requestId }
            : {
                code: 'NETWORK_ERROR',
                message:
                  'Could not reach /api/tutor/voice. Local deterministic physics simulation remains fully interactive.',
              };
        dispatch({
          type: 'TUTOR_REQUEST_FAILED',
          requestId,
          error: errorState,
        });
      }
    },
    [cancelInFlightTutorRequest],
  );

  const handleTogglePlay = useCallback(() => {
    const cur = stateRef.current;
    if (cur.isPlaying) {
      dispatch({ type: 'SET_PLAYING', isPlaying: false });
      return;
    }
    const maxDur = Math.max(0, totalDurationRef.current);
    if (maxDur > 0 && cur.simulationTimeSec >= maxDur - 1e-3) {
      dispatch({ type: 'RESTART_PLAYBACK', autoPlay: true });
    } else {
      dispatch({ type: 'SET_PLAYING', isPlaying: true });
    }
  }, []);

  const experiments = capabilities?.experiments ?? SUPPORTED_EXPERIMENT_CAPABILITIES;
  const activeCapability = experiments.find((e) => e.id === state.activeConfig.familyId);

  return (
    <div className="workstation-shell">
      {/* 1. Compact Product Header */}
      <header className="workstation-header">
        <div className="header-top-row">
          <div className="brand-group">
            <svg className="brand-orbit" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <ellipse cx="16" cy="16" rx="15" ry="6.5" transform="rotate(-41 16 16)" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="16" cy="16" r="7" fill="currentColor" />
              <path d="M5 24c4 1 12-4 18-10" stroke="var(--bg-main)" strokeWidth="1.8" />
            </svg>
            <h1 className="brand-title">ThoughtLab</h1>
            <span className="brand-tagline">Physics lab</span>
          </div>

          <div className="family-switcher" role="tablist" aria-label="Experiment Family">
            <button
              type="button"
              role="tab"
              aria-selected={state.activeConfig.familyId === 'projectile_motion'}
              className={`family-tab ${
                state.activeConfig.familyId === 'projectile_motion' ? 'active' : ''
              }`}
              onClick={() => handleSwitchFamily('projectile_motion')}
            >
              Projectile Motion
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={state.activeConfig.familyId === 'comparative_free_fall'}
              className={`family-tab ${
                state.activeConfig.familyId === 'comparative_free_fall' ? 'active' : ''
              }`}
              onClick={() => handleSwitchFamily('comparative_free_fall')}
            >
              Comparative Free Fall
            </button>
            <button type="button" role="tab" aria-selected={state.activeConfig.familyId === 'inclined_plane'}
              className={`family-tab ${state.activeConfig.familyId === 'inclined_plane' ? 'active' : ''}`}
              onClick={() => handleSwitchFamily('inclined_plane')}>Friction ramp</button>
          </div>

          <div className="header-tools">
            <span className="lab-status" title={`Engine: ${healthOk ? 'online' : 'local'} · Gemini: ${capabilities?.configuredModel ?? 'checking'} · +x right, +y up · ${COORDINATE_CONVENTION.unitSystem}`}>
              <i className={`dot ${capabilities?.geminiConfigured ? 'dot-ok' : 'dot-warn'}`} />
              {capabilities?.geminiConfigured ? 'Tutor online' : healthOk === null ? 'Connecting' : 'Local lab'}
            </span>
            <button className="library-trigger" aria-expanded={libraryOpen} aria-controls="experiment-library" onClick={() => setLibraryOpen(!libraryOpen)}>
              <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="3" width="4" height="14" rx="1"/><path d="M9 3v14m3-14 4 14"/></svg>
              Experiments <span aria-hidden="true">{libraryOpen ? '−' : '+'}</span>
            </button>
          </div>
        </div>

        {/* Discovery Scenario Presets Strip */}
        <div className="presets-bar" id="experiment-library" hidden={!libraryOpen} aria-label="Quick Discovery Scenarios">
          <span className="presets-label">Presets:</span>
          <div className="preset-pills">
            {EXPERIMENT_PRESETS.map((preset) => {
              const isCurrentTitle = state.activeConfig.title === preset.config.title;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-pill ${isCurrentTitle ? 'active' : ''}`}
                  title={preset.description}
                  onClick={() => { handleApplyPreset(preset); setLibraryOpen(false); setMobileTab('stage'); }}
                >
                  <span className="preset-badge">{preset.badge}</span>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* 2. Prominent Natural-Language Question Composer Bar */}
      <QuestionComposerBar
        feed={state.feed}
        tutorLoading={state.tutorLoading}
        tutorError={state.tutorError}
        lastModality={lastModality}
        speechPlayer={speechPlayer}
        onSendQuestion={handleSendQuestion}
        onSendVoiceClip={(clip) => void handleSendVoiceClip(clip)}
        onClearError={() => dispatch({ type: 'CLEAR_TUTOR_ERROR' })}
        onCacheSpeech={(entryId, speechAudio) =>
          dispatch({ type: 'CACHE_ENTRY_SPEECH', entryId, speechAudio })
        }
      />

      {/* Mobile / Tablet Workspace View Switcher (visible <= 1024px) */}
      <nav className="mobile-workspace-tabs" aria-label="Mobile Workspace Sections">
        {(
          [
            { id: 'stage', label: 'Stage' },
            { id: 'parameters', label: 'Parameters' },
            { id: 'tutor', label: `Tutor${state.feed.length > 0 ? ` (${state.feed.length})` : ''}` },
            { id: 'analysis', label: 'Analysis' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`mobile-tab-btn ${mobileTab === tab.id ? 'active' : ''}`}
            onClick={() => setMobileTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* 3. Main 3-Column Scientific Workbench + Bottom Analysis Region */}
      <main className="workstation-body">
        <div className="workbench-three-col">
          {/* Left Column (~252px): Precision Parameter Controls */}
          <div
            className={`col-parameters ${mobileTab === 'parameters' ? 'mob-active' : 'mob-hidden'}`}
          >
            <ParameterControls
              config={state.activeConfig}
              selectedObjectId={state.selectedObjectId}
              experimentRevision={state.experimentRevision}
              changedParameterSummary={state.changedParameterSummary}
              onSelectObject={(id) => dispatch({ type: 'SELECT_OBJECT', objectId: id })}
              onPreviewConfig={handlePreviewConfig}
              onScheduleCommit={handleScheduleCommit}
            />
          </div>

          {/* Center Dominant Column: Interactive Scientific Simulation Canvas */}
          <div className={`col-stage ${mobileTab === 'stage' ? 'mob-active' : 'mob-hidden'}`}>
            <PhysicsStage
              title={state.activeConfig.title}
              measurements={measurements}
              trajectory={trajectory}
              originalTrajectory={originalTrajectory}
              originalMeasurements={originalMeasurements}
              comparisonChanges={comparisonChanges}
              onSetOriginal={() => dispatch({ type: 'SET_ORIGINAL' })}
              simulationTimeSec={state.simulationTimeSec}
              isPlaying={state.isPlaying}
              selectedObjectId={state.selectedObjectId}
              visualization={state.visualization}
              onSelectObject={(id) => dispatch({ type: 'SELECT_OBJECT', objectId: id })}
              onReleaseRamp={angle => {
                const config = state.activeConfig;
                if (config.familyId === 'inclined_plane') {
                  handleScheduleCommit({ ...config, params: { ...config.params, inclineAngleDeg: angle } }, true);
                }
              }}
              onTogglePlay={handleTogglePlay}
              onRestart={() => dispatch({ type: 'RESTART_PLAYBACK', autoPlay: false })}
              onStepTime={(dt) =>
                dispatch({
                  type: 'STEP_TIME',
                  deltaSec: dt,
                  maxDurationSec: playbackDuration,
                })
              }
              onScrubTime={(t) =>
                dispatch({ type: 'SET_SIMULATION_TIME', timeSec: t, stopPlaying: true })
              }
              onPatchVisualization={(patch) =>
                dispatch({ type: 'PATCH_VISUALIZATION', patch })
              }
            />
          </div>

          {/* Right Column (~332px): Grounded Contextual Gemini Tutor */}
          <div className={`col-tutor ${mobileTab === 'tutor' ? 'mob-active' : 'mob-hidden'}`}>
            <TutorDock
              activeConfig={state.activeConfig}
              experimentRevision={state.experimentRevision}
              measurements={measurements}
              previousMeasurements={previousMeasurements}
              changedParameterSummary={state.changedParameterSummary}
              feed={state.feed}
              tutorLoading={state.tutorLoading}
              tutorError={state.tutorError}
              geminiConfigured={capabilities ? capabilities.geminiConfigured : null}
              speechPlayer={speechPlayer}
              onSendQuestion={handleSendQuestion}
              onSwitchFamily={handleSwitchFamily}
              onClearError={() => dispatch({ type: 'CLEAR_TUTOR_ERROR' })}
              onCacheSpeech={(entryId, speechAudio) =>
                dispatch({ type: 'CACHE_ENTRY_SPEECH', entryId, speechAudio })
              }
            />
          </div>
        </div>

        {/* 4. Bottom Scientific Analysis Region (Measurements + Deltas, Equations, Plots) */}
        <div className={`region-analysis ${mobileTab === 'analysis' ? 'mob-active' : 'mob-hidden'}`}>
          <TelemetryAndPlots
            measurements={measurements}
            previousMeasurements={originalMeasurements}
            trajectory={trajectory}
            previousTrajectory={originalTrajectory}
            simulationTimeSec={state.simulationTimeSec}
            selectedObjectId={state.selectedObjectId}
            activeGraph={state.visualization.activeGraph}
            activeCapability={activeCapability}
            onSelectObject={(id) => dispatch({ type: 'SELECT_OBJECT', objectId: id })}
            onSelectGraph={(graph) =>
              dispatch({ type: 'PATCH_VISUALIZATION', patch: { activeGraph: graph } })
            }
            onScrubTime={(t) =>
              dispatch({ type: 'SET_SIMULATION_TIME', timeSec: t, stopPlaying: true })
            }
          />
        </div>
      </main>
    </div>
  );
}
