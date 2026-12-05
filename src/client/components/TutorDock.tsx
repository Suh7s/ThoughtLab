import { useEffect, useRef, useState } from 'react';
import type {
  ExperimentFamilyId,
  TutorTriggerKind,
  ValidatedGeminiAction,
} from '../../shared/index.js';
import type { SpeechAudioPayload, SpeechPlayerControls } from '../hooks/useSpeechPlayer';
import { useVoiceRecorder, type CapturedVoiceClip } from '../hooks/useVoiceRecorder';
import type { TutorErrorState, TutorFeedEntry } from '../state/labReducer';
import { STARTER_CURIOSITY_PROMPTS } from '../state/presets';

export interface TutorDockProps {
  readonly feed: readonly TutorFeedEntry[];
  readonly tutorLoading: boolean;
  readonly tutorError: TutorErrorState | null;
  readonly geminiConfigured: boolean | null;
  readonly speechPlayer: SpeechPlayerControls;
  readonly onSendQuestion: (question: string, trigger?: TutorTriggerKind) => void;
  readonly onSendVoiceClip: (clip: CapturedVoiceClip) => void;
  readonly onSwitchFamily: (familyId: ExperimentFamilyId) => void;
  readonly onClearError: () => void;
  readonly onCacheSpeech: (entryId: string, audio: SpeechAudioPayload) => void;
}

function formatActionTag(
  action: ValidatedGeminiAction | undefined,
  coverage: 'simulated' | 'conceptual_only' | undefined,
): { readonly label: string; readonly className: string } {
  if (coverage === 'conceptual_only' || action?.type === 'UNSUPPORTED_SIMULATION') {
    return {
      label: 'CONCEPTUAL ONLY · SIMULATION PRESERVED',
      className: 'action-tag tag-conceptual',
    };
  }
  switch (action?.type) {
    case 'CREATE_EXPERIMENT':
      return { label: 'EXPERIMENT CONFIGURED', className: 'action-tag tag-action' };
    case 'UPDATE_EXPERIMENT':
      return { label: 'PARAMETERS UPDATED', className: 'action-tag tag-action' };
    case 'SET_VISUALIZATION':
      return { label: 'VIEW OVERLAYS UPDATED', className: 'action-tag tag-info' };
    case 'SEEK_TIME':
      return {
        label: `SEEK t = ${action.timeSec.toFixed(2)} s`,
        className: 'action-tag tag-info',
      };
    case 'CLARIFY':
      return { label: 'CLARIFICATION', className: 'action-tag tag-info' };
    case 'EXPLAIN':
    default:
      return { label: 'GROUNDED EXPLANATION', className: 'action-tag tag-grounded' };
  }
}

function formatTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function TutorDock({
  feed,
  tutorLoading,
  tutorError,
  geminiConfigured,
  speechPlayer,
  onSendQuestion,
  onSendVoiceClip,
  onSwitchFamily,
  onClearError,
  onCacheSpeech,
}: TutorDockProps) {
  const [questionDraft, setQuestionDraft] = useState('');
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const recorder = useVoiceRecorder(onSendVoiceClip);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [feed.length, tutorLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionDraft.trim();
    if (!trimmed || tutorLoading) return;
    const trigger: TutorTriggerKind = feed.length > 0 ? 'followup_question' : 'user_question';
    setQuestionDraft('');
    onSendQuestion(trimmed, trigger);
  };

  return (
    <section className="tutor-dock-card" aria-label="Multimodal Gemini Physics Tutor">
      {/* Tutor Header & Spoken Audio Controls */}
      <div className="tutor-dock-header">
        <div className="tutor-title-group">
          <h2 className="panel-heading" style={{ margin: 0 }}>
            Gemini Scientific Tutor
          </h2>
          <span className="tutor-sub-badge tabular">
            {geminiConfigured === false
              ? 'Local Lab Mode (API Key Unset)'
              : 'State-Grounded · Text + Voice'}
          </span>
        </div>

        <div className="speech-toolbar">
          {speechPlayer.speakingEntryId && (
            <button
              type="button"
              className="speech-btn active-stop"
              onClick={speechPlayer.stopSpeech}
            >
              Stop ({speechPlayer.activeSource === 'gemini' ? 'Gemini TTS' : 'Browser TTS'})
            </button>
          )}
          <button
            type="button"
            className={`speech-btn ${speechPlayer.autoSpeak ? 'active' : ''}`}
            onClick={speechPlayer.toggleAutoSpeak}
            title="Automatically speak new tutor explanations"
          >
            Auto-Speak: {speechPlayer.autoSpeak ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className={`speech-btn ${speechPlayer.isMuted ? 'muted' : ''}`}
            onClick={speechPlayer.toggleMute}
            title={speechPlayer.isMuted ? 'Unmute spoken explanations' : 'Mute spoken explanations'}
          >
            {speechPlayer.isMuted ? 'Muted' : 'Audio On'}
          </button>
        </div>
      </div>

      {/* Starter Curiosity Prompts */}
      <div className="starter-prompts-bar">
        <span className="starter-label">Discover:</span>
        <div className="starter-chips">
          {STARTER_CURIOSITY_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="curiosity-chip"
              disabled={tutorLoading}
              onClick={() =>
                onSendQuestion(
                  prompt,
                  feed.length > 0 ? 'followup_question' : 'user_question',
                )
              }
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Transparent Error / Unconfigured Notice (Never Substitutes Fake AI) */}
      {tutorError && (
        <div className="tutor-error-banner" role="status">
          <div className="tutor-error-content">
            <strong className="tabular">[{tutorError.code}]</strong>{' '}
            <span>{tutorError.message}</span>
            <span className="local-guarantee-inline">
              Local deterministic SI physics, vectors, graphs, and controls remain 100% active.
            </span>
          </div>
          <button type="button" className="btn-dismiss" onClick={onClearError}>
            Dismiss
          </button>
        </div>
      )}

      {recorder.error && (
        <div className="tutor-error-banner" role="alert">
          <span>{recorder.error}</span>
          <button type="button" className="btn-dismiss" onClick={recorder.clearError}>
            Dismiss
          </button>
        </div>
      )}

      {/* Conversation Thread */}
      <div className="tutor-feed-scroll" role="log" aria-live="polite">
        {feed.length === 0 && !tutorLoading && (
          <div className="tutor-empty-state">
            <p className="empty-headline">
              Ask any physics question by text or voice — or drag a parameter slider to test a
              hypothesis.
            </p>
            <p className="empty-subtext">
              When you commit a parameter change, ThoughtLab recomputes authoritative SI kinematics,
              forces, and energy and explains the physical consequence. Questions beyond P0
              simulations receive transparent theoretical explanations without fabricated motion.
            </p>
          </div>
        )}

        {feed.map((entry) => {
          if (entry.role === 'user') {
            return (
              <div key={entry.id} className="feed-bubble user-bubble">
                <div className="bubble-meta tabular">
                  <span className="role-label">
                    {entry.modality === 'voice'
                      ? 'Learner · Voice'
                      : entry.trigger === 'parameter_change'
                        ? 'Committed Parameter Change'
                        : 'Learner · Text'}
                  </span>
                  <span>rev #{entry.baseRevision}</span>
                </div>
                <div className="bubble-text">{entry.text}</div>
              </div>
            );
          }

          const tag = formatActionTag(entry.action, entry.simulationCoverage);
          const isSpeakingThis = speechPlayer.speakingEntryId === entry.id;

          return (
            <div
              key={entry.id}
              className={`feed-bubble tutor-bubble ${
                entry.simulationCoverage === 'conceptual_only' ? 'conceptual-border' : ''
              }`}
            >
              <div className="bubble-meta tabular">
                <div className="meta-left-cluster">
                  <span className="role-label tutor-role">ThoughtLab Tutor</span>
                  <span className={tag.className}>{tag.label}</span>
                  <span>rev #{entry.baseRevision}</span>
                </div>

                <div className="entry-audio-actions">
                  {isSpeakingThis ? (
                    <button
                      type="button"
                      className="entry-speak-btn active"
                      onClick={speechPlayer.stopSpeech}
                    >
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="entry-speak-btn"
                      disabled={speechPlayer.isMuted}
                      onClick={() =>
                        void speechPlayer.speakEntry(
                          entry.id,
                          entry.text,
                          entry.speechAudio,
                          (audio) => onCacheSpeech(entry.id, audio),
                        )
                      }
                    >
                      {entry.speechAudio ? 'Replay Voice' : 'Speak'}
                    </button>
                  )}
                </div>
              </div>

              {entry.recognizedTranscript && (
                <div className="recognized-transcript">
                  Heard: &ldquo;{entry.recognizedTranscript}&rdquo;
                </div>
              )}

              {/* Explicit Unsupported Simulation Transparency Notice */}
              {entry.action?.type === 'UNSUPPORTED_SIMULATION' && (
                <div className="unsupported-callout">
                  <div>
                    <strong>Theoretical Explanation ({entry.action.requestedTopic}):</strong>{' '}
                    {entry.action.reason} Current stage simulation was kept unchanged rather than
                    fabricating unsupported physics.
                  </div>
                  {entry.action.closestSupportedFamilyId &&
                    entry.action.closestSupportedFamilyId !== 'inclined_plane' && (
                      <button
                        type="button"
                        className="closest-lab-btn"
                        onClick={() =>
                          entry.action?.type === 'UNSUPPORTED_SIMULATION' &&
                          entry.action.closestSupportedFamilyId &&
                          onSwitchFamily(entry.action.closestSupportedFamilyId)
                        }
                      >
                        Load Closest Supported Lab ({entry.action.closestSupportedFamilyId.replace('_', ' ')})
                      </button>
                    )}
                </div>
              )}

              <div className="bubble-text">{entry.text}</div>

              {entry.keyInsight && (
                <div className="key-insight-box">
                  <span className="insight-label">Key Intuition</span>
                  <span>{entry.keyInsight}</span>
                </div>
              )}

              {entry.suggestedPrompts && entry.suggestedPrompts.length > 0 && (
                <div className="suggested-prompts-row">
                  {entry.suggestedPrompts.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className="suggested-chip"
                      disabled={tutorLoading}
                      onClick={() => onSendQuestion(sp, 'followup_question')}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {tutorLoading && (
          <div className="tutor-loading-row tabular">
            <span className="pulse-dot" />
            Computing authoritative SI state &amp; consulting Gemini...
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Multimodal Question Composer + Push-to-Talk Microphone Bar */}
      {recorder.status === 'recording' || recorder.status === 'requesting_permission' ? (
        <div className="voice-recording-bar tabular" role="region" aria-label="Voice Recording Active">
          <div className="recording-indicator">
            <span className="rec-dot" />
            <span>
              {recorder.status === 'requesting_permission'
                ? 'Requesting microphone permission...'
                : `Recording physics question · ${formatTimer(recorder.elapsedMs)} / ${formatTimer(recorder.maxDurationMs)}`}
            </span>
          </div>
          <div className="recording-actions">
            <button
              type="button"
              className="btn-rec-send"
              disabled={recorder.status !== 'recording'}
              onClick={recorder.stopAndSend}
            >
              Stop &amp; Send
            </button>
            <button
              type="button"
              className="btn-rec-cancel"
              onClick={recorder.cancelRecording}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <form className="composer-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="composer-input"
            placeholder="Ask a physics question or describe an experiment (e.g., 'Launch at 30 m/s at 60 deg on Mars')..."
            maxLength={1400}
            value={questionDraft}
            onChange={(e) => setQuestionDraft(e.target.value)}
            aria-label="Physics question or experiment prompt"
          />
          <button
            type="button"
            className="btn-mic"
            disabled={!recorder.isSupported || tutorLoading}
            onClick={() => void recorder.startRecording()}
            title={
              recorder.isSupported
                ? 'Click to record a spoken physics question'
                : 'Microphone recording unavailable in this browser'
            }
          >
            Mic
          </button>
          <button
            type="submit"
            className="btn-ask"
            disabled={!questionDraft.trim() || tutorLoading}
          >
            Ask Tutor
          </button>
        </form>
      )}
    </section>
  );
}
