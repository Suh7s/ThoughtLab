import { displayMeasurements } from './visualization/bodyNames';
import { Icon } from './components/LabIcons';
import { lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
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
import { MobilePreview } from './components/MobilePreview';
import { ToolLoader } from './components/ToolLoader';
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

import type { Tool } from './components/Discovery';
import { entry, type Entry, parseRun, levels, VERSION, describe, csv, download, series, type Level, type Run } from './state/discovery';
import { findSimulation, curveFromHash } from './state/simulationLinks';
import { DeviceTutor, useDeviceTutor } from './components/DeviceTutor';
import { snapshot } from './state/nano';
import { localTurn } from './state/localGuide';

const staticEdition = import.meta.env.MODE === 'pages';
const notesKey = 'thoughtlab.notes.v1';
const TelemetryAndPlots=lazy(async()=>({default:(await import('./components/TelemetryAndPlots')).TelemetryAndPlots}));
const Discovery=lazy(async()=>({default:(await import('./components/Discovery')).Discovery}));
const GuidedLabs = lazy(()=>import('./lessons/GuidedLabs'));
const guidedLink = /^#guided(?:=([a-z0-9-]{1,60}))?$/.exec(globalThis.location?.hash ?? '');
const sharedRun = parseRun((globalThis.location?.hash ?? ''));
const initialCurve = curveFromHash((globalThis.location?.hash ?? ''));
function readNotes():Entry[] {
  if(typeof window==='undefined')return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(notesKey) || '[]');
    if(Array.isArray(saved)) return saved.slice(0,50).filter(n=>n && parseRun(JSON.stringify(n.run)) &&
      typeof n.note==='string' && typeof n.result==='string' && (!n.explanation || typeof n.explanation==='string'));
  } catch { /* Storage may be disabled. */ }
  return [];
}
const PARAMETER_COMMIT_DEBOUNCE_MS = 650;

export type MobileWorkspaceTab = 'stage' | 'parameters' | 'tutor' | 'analysis';

export function App() {
  const [state, dispatch] = useReducer(labReducer, undefined, () => {
    const base=createInitialLabState(sharedRun?.config);
    return {...base,originalConfig:sharedRun?.original ?? base.activeConfig};
  });
  const [mode,setMode]=useState<Level>(sharedRun?.mode ?? 'Learn');
  const [language,setLanguage]=useState('Match my question');
  const [tool,setTool]=useState<Tool|null>(initialCurve?'More labs':null);
  const [libraryStart,setLibraryStart]=useState(initialCurve);
  const [libraryKey,setLibraryKey]=useState(0);
  const [guided,setGuided]=useState(guidedLink ? guidedLink[1] || 'all' : undefined);
  const [task,setTask]=useState(sharedRun?.task || '');
  const [notice,setNotice]=useState((globalThis.location?.hash ?? '') && !sharedRun && !initialCurve && !guidedLink ? 'This link could not be opened. Showing the default experiment.' : '');
  const [log,setLog]=useState<Entry[]>([]);
  const [notes,setNotes]=useState(readNotes);
  const [storageError,setStorageError]=useState(false);
  const run: Run = {version:VERSION,config:state.activeConfig,mode,task,
    original:state.originalConfig.familyId===state.activeConfig.familyId?state.originalConfig:state.activeConfig};
  const updateNotes=(items:Entry[])=>{
    setNotes(items);
    try {localStorage.setItem(notesKey,JSON.stringify(items));setStorageError(false);} catch {setStorageError(true);}
  };
  const save=(item:Entry)=>updateNotes([item,...notes].slice(0,50));
  const lastRevision=useRef(0);
  useEffect(()=>{
    if(lastRevision.current===state.experimentRevision)return;
    lastRevision.current=state.experimentRevision;
    const item=entry({...run,config:state.committedConfig},state.changedParameterSummary?.join(' · '));
    setLog(prev=>[item,...prev].slice(0,30));
  },[state.experimentRevision]);
  useEffect(()=>{
    const refresh=()=>location.reload();
    window.addEventListener('hashchange',refresh);
    return ()=>window.removeEventListener('hashchange',refresh);
  },[]);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [lastModality, setLastModality] = useState<'text' | 'voice'>('text');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [analysisOpen,setAnalysisOpen]=useState(false);
  const jumpToEquations=useRef(false);
  const showEquations=useCallback(()=>{
    const target=document.querySelector('.equation-list');
    if(target&&jumpToEquations.current){
      jumpToEquations.current=false;
      target.scrollIntoView({block:'center'});
    }
  },[]);
  const menu=useRef<HTMLDetailsElement>(null);
  const guide=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    function outside(e:Event){
      if(menu.current && !menu.current.contains(e.target as Node))menu.current.open=false;
    }
    function escape(e:KeyboardEvent){
      if(e.key==='Escape' && menu.current?.open){menu.current.open=false;menu.current.querySelector('summary')?.focus();}
    }
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
    };
  },[]);
  const [mobileTab, setMobileTab] = useState<MobileWorkspaceTab>('stage');
  useEffect(()=>{
    if(mobileTab==='tutor' && window.innerWidth<1100){
      guide.current?.scrollIntoView({block:'nearest'});
    }
  },[mobileTab]);
  const speechPlayer = useSpeechPlayer();
  const local = staticEdition || capabilities?.geminiConfigured === false || healthOk===false;
  const nano = useDeviceTutor(staticEdition);
  const preferences=useRef({mode,language,local,nano});
  preferences.current={mode,language,local,nano};
  function tutorHistory(){
    const pref=preferences.current;
    return [...stateRef.current.history.slice(-9),{
      role:'user' as const, text:'My learning preference is '+pref.mode+'. '+levels[pref.mode]+' Answer language preference — '+pref.language+'.',
      modality:'text' as const,experimentRevision:stateRef.current.experimentRevision,timestampIso:new Date().toISOString(),
    }];
  }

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

    if(!staticEdition) void probeBackend();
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
    () => displayMeasurements(evaluateExperimentAtTime(state.activeConfig, state.simulationTimeSec)),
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
    () => original && displayMeasurements(evaluateExperimentAtTime(original, state.simulationTimeSec)),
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
        const {local, mode, nano} = preferences.current;
        let source = local ? 'Offline guide' : undefined;
        let response = local
          ? localTurn(requestId,params.message,params.context,mode,params.trigger==='parameter_change')
          : await postTextTutorTurn(
          {
            requestId,
            trigger: params.trigger,
            message: params.message,
            context: params.context,
            history: tutorHistory(),
            ...(wantSpeech ? { wantSpeech: true } : {}),
          },
          controller.signal,
        );

        // Edits are always applied locally and immediately. Nano only writes prose.
        if (nano?.status === 'active' && params.trigger !== 'parameter_change' &&
            response.action.type === 'EXPLAIN') {
          const text = await nano.ask({
            level:mode, question:params.message, facts:snapshot(params.context,response),
            previous:stateRef.current.history.filter(turn=>turn.role==='user' && turn.experimentRevision===params.context.experimentRevision)
              .slice(-4).map(turn=>turn.role+' — '+turn.text),
          },controller.signal);
          if (text) {
            source='Gemini Nano';
            response={...response,explanation:text};
          }
        }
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
          source,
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
      setNotice('');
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
    if (stateRef.current.tutorLoading && preferences.current.local) cancelInFlightTutorRequest();
    dispatch({ type: 'PREVIEW_CONFIG', config: nextConfig });
  }, [cancelInFlightTutorRequest]);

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
      setNotice('');setTask('');setMobileTab('stage');
      dispatch({ type: 'SWITCH_FAMILY', familyId });
    },
    [cancelInFlightTutorRequest],
  );

  const handleApplyPreset = useCallback(
    (preset: ExperimentPreset) => {
      setNotice('');setTask('');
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

      const simulation=findSimulation(question);
      if(simulation){
        cancelInFlightTutorRequest();
        if (stateRef.current.activeConfig!==stateRef.current.committedConfig) {
          dispatch({type:'COMMIT_CONFIG',config:stateRef.current.activeConfig});
        }
        setLibraryStart(simulation);
        setTool('More labs');
        dispatch({type:'SET_PLAYING',isPlaying:false});
        return;
      }
      setMobileTab('tutor');setNotice('');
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
    [executeTextTutorTurn,cancelInFlightTutorRequest],
  );

  const handleSendVoiceClip = useCallback(
    async (clip: CapturedVoiceClip) => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
        commitDebounceRef.current = null;
      }
      cancelInFlightTutorRequest();
      setLastModality('voice');
      setMobileTab('tutor');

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
            history: tutorHistory(),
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

  function loadRun(next:Run,play=false,feedback=''){
    if(commitDebounceRef.current!==null) window.clearTimeout(commitDebounceRef.current);
    cancelInFlightTutorRequest();
    speechPlayer.stopSpeech();
    dispatch({type:'LOAD_RUN',config:next.config,original:next.original,play});
    setTask(next.task);setMode(next.mode);setNotice(feedback);setTool(null);
    setMobileTab('stage');setLibraryOpen(false);
  }
  function openGuided(start:string){
    cancelInFlightTutorRequest();
    if(commitDebounceRef.current!==null){
      window.clearTimeout(commitDebounceRef.current);
      commitDebounceRef.current=null;
      commitConfigAndExplain(stateRef.current.activeConfig);
    }
    speechPlayer.stopSpeech();
    dispatch({type:'SET_PLAYING',isPlaying:false});
    setLibraryOpen(false);
    setGuided(start);
  }
  function closeGuided(){
    setGuided(undefined);
    if(location.hash.startsWith('#guided')) window.history.replaceState(null,'',location.pathname+location.search);
  }
  function openTool(next:Tool){
    if(menu.current?.open){menu.current.open=false;menu.current.querySelector('summary')?.focus();}
    if(next==='More labs')setLibraryStart(undefined);
    if(commitDebounceRef.current!==null){
      window.clearTimeout(commitDebounceRef.current);
      commitDebounceRef.current=null;
      commitConfigAndExplain(stateRef.current.activeConfig);
    }
    setTool(next);
    setLibraryOpen(false);
    dispatch({type:'SET_PLAYING',isPlaying:false});
  }
  const experiments = capabilities?.experiments ?? SUPPORTED_EXPERIMENT_CAPABILITIES;
  const activeCapability = experiments.find((e) => e.id === state.activeConfig.familyId);

  return (
    <DeviceTutor.Provider value={nano}>
    <div className="workstation-shell" data-level={mode} data-guide={mobileTab==='tutor'}>
      {guided&&<ToolLoader name="guided labs" dismiss={closeGuided}>
        <GuidedLabs start={guided} insideLibrary={tool==='More labs'} close={closeGuided}
          onMotion={(config,original,focusId)=>{
            closeGuided();
            loadRun({...run,config,original,task:''}, !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            dispatch({type:'SELECT_OBJECT',objectId:focusId});
          }}
          onScene={scene=>{
            closeGuided();
            setLibraryStart(scene);
            setLibraryKey(v=>v+1);
            setTool('More labs');
          }}/>
      </ToolLoader>}
      {tool && <ToolLoader name={tool} key={tool+libraryKey} dismiss={()=>setTool(null)}><Discovery onGuided={openGuided} tool={tool} open={openTool} close={()=>setTool(null)} run={run} trajectory={trajectory}
        load={loadRun} notes={notes} history={log} save={save} forget={()=>updateNotes([])}
        language={language} setLanguage={setLanguage} online={!local} initialCurve={libraryStart}
        explanation={[...state.feed].reverse().find(f=>f.role==='tutor' && f.baseRevision===state.experimentRevision)?.text}/></ToolLoader>}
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
            <select className="level-switch" aria-label="Learning level" value={mode} onChange={e=>{
              setMode(e.target.value as Level);setNotice('');
            }}>{Object.keys(levels).map(l=><option key={l}>{l}</option>)}</select>
          </div>

          <div className="family-switcher">
            <div className="core-labs" role="tablist" aria-label="Experiment Family">
              {([
                ['projectile_motion','projectile','Projectile Motion','Projectile'],
                ['comparative_free_fall','drop','Comparative Free Fall','Free fall'],
                ['inclined_plane','ramp','Friction ramp','Friction ramp'],
              ] as const).map(([id,icon,label,short])=><button key={id} type="button" role="tab" aria-label={label}
                className={'family-tab'+(state.activeConfig.familyId===id?' active':'')}
                aria-selected={state.activeConfig.familyId===id} onClick={()=>handleSwitchFamily(id)}>
                <Icon name={icon}/>{short}
              </button>)}
            </div>
            <button className="all-labs" onClick={()=>openTool('More labs')}><Icon name="library" size={16}/>More labs</button>
          </div>
          <div className="header-tools">
            <button aria-label="Notebook" title="Notebook" onClick={()=>openTool('Notebook')}><Icon name="notebook"/><span>Notebook</span></button>
            <button aria-label="Share" title="Share experiment" onClick={()=>openTool('Share')}><Icon name="share"/><span>Share</span></button>
            <details className="work-menu" ref={menu}>
              <summary aria-label="Lab tools" title="Lab tools"><Icon name="more" size={20}/></summary>
              <div className="work-menu-list">
                <button onClick={()=>openTool('Research')}><Icon name="plot"/>Research</button>
                <button onClick={()=>openTool('Measure')}><Icon name="measure"/>Measure</button>
                <button onClick={()=>openTool('Tutor settings')}><Icon name="guide"/>Tutor settings</button>
                <a className="tour-link" href="?tour" target="_blank" rel="noopener" aria-label="Watch tour (opens in a new tab)">
                  <Icon name="play" />Watch tour
                </a>
                <span className="lab-status" title={COORDINATE_CONVENTION.unitSystem}>
                  <i className={'dot '+(local?'dot-warn':'dot-ok')}/>
                  {local?(nano?.status==='active'?'Gemini Nano · On device':'Offline guide'):healthOk===null?'Connecting':'Gemini online'}
                </span>
              </div>
            </details>
          </div>
        </div>
      </header>

      {(task || notice || storageError) && <div className="lab-banner" role="status">
        <div>{task && <p><strong>Shared question · </strong>{task}</p>}{notice && <p>{notice}</p>}
        {storageError && <p>Browser storage unavailable. Export notes before leaving this page.</p>}</div>
        <button aria-label="Dismiss notice" onClick={()=>{setNotice('');setTask('');setStorageError(false);}}>×</button>
      </div>}
      {mode!=='Learn' && <div className="level-intro">
        {mode==='Explore' ? <>
          <span>{describe(state.activeConfig,measurements,mode)}</span>
          <button onClick={()=>openTool('Challenge')}>Make a guess →</button>
        </> : mode==='Advanced'? <>
          <span>{describe(state.activeConfig,measurements,mode)}</span>
          <button onClick={()=>{jumpToEquations.current=true;setAnalysisOpen(true);showEquations();}}>See equations ↓</button>
        </> : <>
          <span>{describe(state.activeConfig,measurements,mode)}</span>
          <button onClick={()=>openTool('Research')}>Sweep inputs</button>
          <button onClick={()=>download('trajectory.csv',csv(series(trajectory)),'text/csv')}>Export CSV</button>
        </>}
      </div>}
      <div className="question-strip">
      <QuestionComposerBar local={local} nanoActive={nano?.status==='active'}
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

        <nav className="quick-actions" aria-label="Lab shortcuts">
          <button aria-label="Presets" title="Presets" aria-expanded={libraryOpen} aria-controls="experiment-library" onClick={()=>setLibraryOpen(!libraryOpen)}><Icon name="presets" size={16}/><span>Presets</span></button>
          <button aria-label="Challenge" title="Challenge" onClick={()=>openTool('Challenge')}><Icon name="challenge"/><span>Challenge</span></button>
          <button className="guided-entry" aria-label="Guided labs" title="Guided labs" onClick={()=>openGuided('all')}><Icon name="compass"/><span>Guided labs</span></button>
          <button aria-label="Lab guide" title="Lab guide" aria-pressed={mobileTab==='tutor'} onClick={()=>setMobileTab(mobileTab==='tutor'?'stage':'tutor')}><Icon name="guide"/><span>Lab guide</span>{state.tutorLoading&&<i className="pulse-dot"/>}</button>
        </nav>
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
      <main className="workstation-body">
        <div className="workbench-three-col">
          <div className="col-parameters">
            {mobileTab==='stage'&&!tool&&!guided&&<MobilePreview run={trajectory} original={originalTrajectory} selected={state.selectedObjectId}/>}
            <ParameterControls simple={mode==='Explore'}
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
          <div className="col-stage">
            <PhysicsStage
              title={({projectile_motion:'Projectile motion',comparative_free_fall:'Free fall',inclined_plane:'Friction ramp'})[state.activeConfig.familyId]}
              scenario={state.activeConfig.title}
              measurements={measurements}
              trajectory={trajectory}
              originalTrajectory={originalTrajectory}
              originalMeasurements={originalMeasurements}
              comparisonChanges={comparisonChanges}
              onGuided={()=>openGuided(({projectile_motion:'two-throws',comparative_free_fall:'falling-through-air',inclined_plane:'first-slip'})[state.activeConfig.familyId])}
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
          <div ref={guide} className="col-tutor" hidden={mobileTab!=='tutor'}>
            <button className="hide-guide" onClick={()=>setMobileTab('stage')} aria-label="Close lab guide"><Icon name="close"/></button>
            <TutorDock mode={mode}
              activeConfig={state.activeConfig}
              experimentRevision={state.experimentRevision}
              measurements={measurements}
              previousMeasurements={previousMeasurements}
              changedParameterSummary={state.changedParameterSummary}
              feed={state.feed}
              tutorLoading={state.tutorLoading}
              tutorError={state.tutorError}
              geminiConfigured={local ? false : capabilities ? capabilities.geminiConfigured : null}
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
        <div className="analysis-actions">
          <button aria-expanded={analysisOpen} aria-controls="science-detail" onClick={()=>{jumpToEquations.current=false;setAnalysisOpen(!analysisOpen)}}><Icon name="plot"/>Measurements, equations &amp; graphs <Icon name="down" size={16}/></button>
          <button onClick={()=>openTool('Measure')}><Icon name="measure"/>Measure</button>
          <button onClick={()=>openTool('Research')}><Icon name="plot"/>Research</button>
        </div>
        <section id="science-detail" aria-label="Governing Equations, measurements and graphs" className="region-analysis" hidden={!analysisOpen}>
          {analysisOpen&&<ToolLoader name="measurements" dismiss={()=>setAnalysisOpen(false)}>
          <TelemetryAndPlots onReady={showEquations}
            reveal={(patch)=>{
              dispatch({type:'PATCH_VISUALIZATION',patch});
              setMobileTab('stage');
              requestAnimationFrame(()=>document.querySelector('.stage-card')?.scrollIntoView({block:'nearest'}));
            }}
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
          </ToolLoader>}
        </section>
      </main>
    </div>
    </DeviceTutor.Provider>
  );
}
