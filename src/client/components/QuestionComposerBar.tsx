import { Icon } from './LabIcons';
import { useState } from 'react';
import type { TutorTriggerKind } from '../../shared/index.js';
import type { SpeechAudioPayload, SpeechPlayerControls } from '../hooks/useSpeechPlayer';
import { useVoiceRecorder, type CapturedVoiceClip } from '../hooks/useVoiceRecorder';
import type { TutorErrorState, TutorFeedEntry } from '../state/labReducer';
import { STARTER_CURIOSITY_PROMPTS } from '../state/presets';

export type VoiceUiState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error';

export interface QuestionComposerBarProps {
  readonly local?: boolean;
  readonly nanoActive?: boolean;
  readonly feed: readonly TutorFeedEntry[];
  readonly tutorLoading: boolean;
  readonly tutorError: TutorErrorState | null;
  readonly lastModality: 'text' | 'voice';
  readonly speechPlayer: SpeechPlayerControls;
  readonly onSendQuestion: (question: string, trigger?: TutorTriggerKind) => void;
  readonly onSendVoiceClip: (clip: CapturedVoiceClip) => void;
  readonly onClearError: () => void;
  readonly onCacheSpeech: (entryId: string, audio: SpeechAudioPayload) => void;
}

function formatTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function deriveVoiceUiState(params: {
  readonly recorderStatus: 'idle' | 'requesting_permission' | 'recording';
  readonly recorderError: string | null;
  readonly tutorLoading: boolean;
  readonly lastModality: 'text' | 'voice';
  readonly speakingEntryId: string | null;
}): VoiceUiState {
  if (params.recorderError) return 'error';
  if (
    params.recorderStatus === 'recording' ||
    params.recorderStatus === 'requesting_permission'
  ) {
    return 'listening';
  }
  if (params.tutorLoading && params.lastModality === 'voice') {
    return 'processing';
  }
  if (params.speakingEntryId !== null) {
    return 'speaking';
  }
  return 'idle';
}

export function QuestionComposerBar({
  local, nanoActive,
  feed,
  tutorLoading,
  tutorError,
  lastModality,
  speechPlayer,
  onSendQuestion,
  onSendVoiceClip,
  onClearError,
  onCacheSpeech,
}: QuestionComposerBarProps) {
  const [suggest,setSuggest]=useState(false);
  const [questionDraft, setQuestionDraft] = useState('');
  const recorder = useVoiceRecorder(onSendVoiceClip);

  const voiceState = deriveVoiceUiState({
    recorderStatus: recorder.status,
    recorderError: recorder.error,
    tutorLoading,
    lastModality,
    speakingEntryId: speechPlayer.speakingEntryId,
  });

  const latestTutorTurn = [...feed].reverse().find((e) => e.role === 'tutor');
  const latestVoiceTranscript = [...feed]
    .reverse()
    .find((e) => e.recognizedTranscript)?.recognizedTranscript;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionDraft.trim();
    if (!trimmed || tutorLoading) return;
    const trigger: TutorTriggerKind = feed.length > 0 ? 'followup_question' : 'user_question';
    setQuestionDraft('');setSuggest(false);
    onSendQuestion(trimmed, trigger);
  };

  return (
    <section onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSuggest(false);}} onKeyDown={e=>{if(e.key==='Escape')setSuggest(false);}} className="top-composer-shell" aria-label="Natural Language Physics Question Composer">
      <div className="composer-caption">{local?'Quick experiments':'Explore a question'}</div>
      <div className="composer-main-row">
        {recorder.status === 'recording' || recorder.status === 'requesting_permission' ? (
          <div className="voice-listening-strip tabular" role="region" aria-label="Voice Capture Active">
            <span className="voice-state-pill state-listening">
              <span className="state-dot" />
              Voice: listening ·{' '}
              {recorder.status === 'requesting_permission'
                ? 'awaiting mic'
                : `${formatTimer(recorder.elapsedMs)} / ${formatTimer(recorder.maxDurationMs)}`}
            </span>
            <span className="listening-hint">Speak your physics question clearly</span>
            <div className="listening-actions">
              <button
                type="button"
                className="btn-ask"
                disabled={recorder.status !== 'recording'}
                onClick={recorder.stopAndSend}
              >
                Stop &amp; Send
              </button>
              <button
                type="button"
                className="btn-secondary-compact"
                onClick={recorder.cancelRecording}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <form className="top-composer-form" onSubmit={handleSubmit}>
            <label htmlFor="top-physics-question-input" className="sr-only">
              Ask any physics question or configure an experiment
            </label>
            <Icon name="spark" size={21}/>
            <input onFocus={()=>setSuggest(true)} onClick={()=>setSuggest(true)}
              id="top-physics-question-input"
              type="text"
              className="top-composer-input"
              placeholder={nanoActive ? "Ask Gemini Nano about this lab" : local ? 'Try “Mars” or “pendulum”' : "What if we launched a ball on the Moon?"}
              maxLength={1400}
              value={questionDraft}
              onChange={(e) => setQuestionDraft(e.target.value)}
            />

            <button
              type="button"
              className="btn-mic-integrated" style={local?{display:'none'}:undefined}
              disabled={!recorder.isSupported || tutorLoading}
              onClick={() => void recorder.startRecording()}
              title={
                recorder.isSupported
                  ? 'Push-to-talk / Click to record a voice question'
                  : 'Microphone recording unavailable in this browser'
              }
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="5" y="1.5" width="6" height="9" rx="3" stroke="currentColor" strokeWidth="1.5" />
                <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>Voice</span>
            </button>

            <button
              type="submit" aria-label={local?'Try experiment':'Ask question'}
              className="btn-ask"
              disabled={!questionDraft.trim() || tutorLoading}
            >
              {tutorLoading?<i className="pulse-dot"/>:<Icon name="send" size={17}/>}
            </button>
          </form>
        )}

        {/* Explicit Multimodal Voice State & Speech Playback Controls */}
        <details className="audio-options"
          onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}}
          onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}
          onToggle={e=>{if(e.currentTarget.open)setSuggest(false);}}><summary title="Audio settings" aria-label={`Audio settings, voice ${voiceState}`}><Icon name="sound" size={18}/>{voiceState!=='idle'&&<span>{voiceState}</span>}</summary>
          <div className="composer-audio-cluster tabular">
          <span
            className={`voice-state-pill state-${voiceState}`}
            title="Current voice & speech pipeline state"
          >
            <span className="state-dot" />
            Voice: {voiceState}
          </span>

          {latestTutorTurn && (
            <button
              type="button"
              className="btn-audio-mini"
              disabled={speechPlayer.isMuted}
              onClick={() =>
                speechPlayer.speakingEntryId === latestTutorTurn.id
                  ? speechPlayer.stopSpeech()
                  : void speechPlayer.speakEntry(
                      latestTutorTurn.id,
                      latestTutorTurn.text,
                      latestTutorTurn.speechAudio,
                      (audio) => onCacheSpeech(latestTutorTurn.id, audio),
                    )
              }
            >
              {speechPlayer.speakingEntryId === latestTutorTurn.id ? 'Stop' : 'Replay'}
            </button>
          )}

          {speechPlayer.speakingEntryId &&
            (!latestTutorTurn || speechPlayer.speakingEntryId !== latestTutorTurn.id) && (
              <button
                type="button"
                className="btn-audio-mini active"
                onClick={speechPlayer.stopSpeech}
              >
                Stop
              </button>
            )}

          <button
            type="button"
            className={`btn-audio-mini ${speechPlayer.autoSpeak ? 'active' : ''}`}
            onClick={speechPlayer.toggleAutoSpeak}
            title="Toggle automatic spoken tutor responses"
          >
            Auto-Speak {speechPlayer.autoSpeak ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            className={`btn-audio-mini ${speechPlayer.isMuted ? 'muted' : ''}`}
            onClick={speechPlayer.toggleMute}
            title={speechPlayer.isMuted ? 'Unmute audio output' : 'Mute audio output'}
          >
            {speechPlayer.isMuted ? 'Unmute' : 'Mute'}
          </button>
        </div>
        </details>
      </div>

      {/* Starter Curiosity Pills + Recognized Transcript / Error Feedback */}
      <div className="composer-Prompts-row" hidden={!suggest || !!questionDraft}>
        <span className="curiosity-prefix">Try asking:</span>
        <div className="curiosity-scroll">
          {STARTER_CURIOSITY_PROMPTS.slice(0, 5).map((prompt, index) => (
            <button
              key={prompt}
              type="button"
              title={prompt}
              aria-label={prompt}
              onMouseDown={(e) => e.preventDefault()}
              className="curiosity-pill"
              disabled={tutorLoading}
              onClick={() => {setSuggest(false);onSendQuestion(prompt, feed.length > 0 ? 'followup_question' : 'user_question');}}
            >
              {['30° vs 60° launches', 'Acceleration at the apex', 'Drop two spheres', 'Halve gravity', 'Launch on the Moon'][index]}
            </button>
          ))}
        </div>

        {latestVoiceTranscript && (
          <span className="transcript-chip" title={latestVoiceTranscript}>
            Transcript: &ldquo;{latestVoiceTranscript}&rdquo;
          </span>
        )}
      </div>

      {(recorder.error || tutorError) && (
        <div className="composer-status-notice" role="status">
          <span>
            {recorder.error ? (
              <>
                <strong className="tabular">[VOICE_ERROR]</strong> {recorder.error}
              </>
            ) : tutorError ? (
              <>
                <strong className="tabular">[{tutorError.code}]</strong> {tutorError.message}{' '}
                <span className="muted-inline">
                  (Local deterministic SI physics &amp; vectors remain 100% interactive.)
                </span>
              </>
            ) : null}
          </span>
          <button
            type="button"
            className="btn-audio-mini"
            onClick={() => {
              if (recorder.error) recorder.clearError();
              if (tutorError) onClearError();
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
