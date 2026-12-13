import { describe, type Level } from '../state/discovery';
import { DeviceTutor, DeviceControls } from './DeviceTutor';
import { useContext, useEffect, useRef, useState } from 'react';
import type {
  ExperimentConfig,
  ExperimentFamilyId,
  SimulationMeasurements,
  TutorTriggerKind,
  ValidatedGeminiAction,
} from '../../shared/index.js';
import type { SpeechAudioPayload, SpeechPlayerControls } from '../hooks/useSpeechPlayer';
import type { TutorErrorState, TutorFeedEntry } from '../state/labReducer';

export interface TutorDockProps {
  readonly mode?: Level;
  readonly activeConfig: ExperimentConfig;
  readonly experimentRevision: number;
  readonly measurements: SimulationMeasurements;
  readonly previousMeasurements?: SimulationMeasurements;
  readonly changedParameterSummary?: readonly string[];
  readonly feed: readonly TutorFeedEntry[];
  readonly tutorLoading: boolean;
  readonly tutorError: TutorErrorState | null;
  readonly geminiConfigured: boolean | null;
  readonly speechPlayer: SpeechPlayerControls;
  readonly onSendQuestion: (question: string, trigger?: TutorTriggerKind) => void;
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
      label: 'CONCEPTUAL ONLY · LAB PRESERVED',
      className: 'action-tag tag-conceptual',
    };
  }
  switch (action?.type) {
    case 'CREATE_EXPERIMENT':
      return { label: 'LAB CONFIGURED', className: 'action-tag tag-action' };
    case 'UPDATE_EXPERIMENT':
      return { label: 'PARAMETERS UPDATED', className: 'action-tag tag-action' };
    case 'SET_VISUALIZATION':
      return { label: 'OVERLAYS UPDATED', className: 'action-tag tag-info' };
    case 'SEEK_TIME':
      return {
        label: `SEEK t = ${action.timeSec.toFixed(2)} s`,
        className: 'action-tag tag-info',
      };
    case 'CLARIFY':
      return { label: 'CLARIFICATION', className: 'action-tag tag-info' };
    case 'EXPLAIN':
    default:
      return { label: 'GROUNDED IN SI STATE', className: 'action-tag tag-grounded' };
  }
}

function formatSignedDelta(delta: number, unit: string, digits = 2): string {
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-4) return `0.00 ${unit}`;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(digits)} ${unit}`;
}

export function TutorDock({
  mode,
  activeConfig,
  experimentRevision,
  measurements,
  previousMeasurements,
  changedParameterSummary,
  feed,
  tutorLoading,
  tutorError,
  geminiConfigured,
  speechPlayer,
  onSendQuestion,
  onSwitchFamily,
  onClearError,
  onCacheSpeech,
}: TutorDockProps) {
  const nano = useContext(DeviceTutor);
  const [followupDraft, setFollowupDraft] = useState('');
  const [predictionOpen, setPredictionOpen] = useState(false);
  const [selectedGuess, setSelectedGuess] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedGuess(null);
  }, [activeConfig.familyId, measurements.dragRegime]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [feed.length, tutorLoading]);

  const curSummary = measurements.objectSummaries[0];
  const prevSummary = previousMeasurements?.objectSummaries[0];

  const isRamp = activeConfig.familyId === 'inclined_plane';
  const predictionChallenge = isRamp ? {
    question: 'Which coefficient determines when a block released from rest starts sliding?',
    options: ['Static friction', 'Kinetic friction'], correct: 'Static friction',
    reason: 'The block starts moving once downhill gravity exceeds the maximum static friction.',
    followupPrompt: 'How do I find the critical ramp angle from static friction?',
  } :
    activeConfig.familyId === 'comparative_free_fall'
      ? measurements.dragRegime === 'vacuum'
        ? {
            question:
              'Predict: In ideal vacuum, if Body A has 25× the mass of Body B, which lands first from the same height?',
            options: ['Heavy lands first', 'Both land at the exact same instant', 'Light lands first'],
            correct: 'Both land at the exact same instant',
            reason:
              'Gravitational weight F_g = mg scales with mass, so a_y = F_g / m = −g cancels mass completely.',
            followupPrompt:
              'Explain mathematically why mass cancels out in vacuum free fall but matters when quadratic air drag is turned on.',
          }
        : {
            question:
              'Predict: With quadratic air drag enabled on equal-radius spheres, why does the heavier sphere hit the ground sooner?',
            options: [
              'Gravity pulls faster per kg',
              'Smaller drag deceleration |F_d|/m raises terminal speed',
              'Air drag pushes downward',
            ],
            correct: 'Smaller drag deceleration |F_d|/m raises terminal speed',
            reason:
              'Aerodynamic drag depends on geometry and speed, so dividing by larger mass m yields smaller upward deceleration |F_d|/m.',
            followupPrompt:
              'Compare the terminal velocities and impact times of the heavy and light spheres in this air drag experiment.',
          }
      : {
          question:
            'Predict: If you double projectile mass m in ideal vacuum while keeping v₀ and θ fixed, what happens to horizontal range Δx?',
          options: ['Doubles (2×)', 'Unchanged (exact same Δx)', 'Halves (0.5×)'],
          correct: 'Unchanged (exact same Δx)',
          reason:
            'In vacuum, trajectory kinematics depend only on v₀, θ, y₀, and g — while weight F_g = mg and energy E = K + U double!',
          followupPrompt:
            'Why do gravitational force F_g and kinetic energy double with mass while the vacuum trajectory stays identical?',
        };

  const governingPrincipleText = isRamp ? 'The block holds while tan(θ) ≤ μₛ. During sliding, a = g(sin θ − μₖ cos θ).' :
    activeConfig.familyId === 'comparative_free_fall'
      ? measurements.dragRegime === 'vacuum'
        ? 'Galilean Equivalence: a_y = −g independent of mass m; weight |F_g| = mg scales linearly with mass.'
        : 'Newton’s 2nd Law with Quadratic Drag: m a⃗ = m g⃗ − ½ ρ C_d A |v⃗| v⃗.'
      : measurements.dragRegime === 'vacuum'
        ? 'Orthogonal Kinematics: constant v_x = v_x0 paired with uniform vertical acceleration a_y = −g.'
        : 'Ballistic Motion with Quadratic Drag: F⃗_d opposes instantaneous velocity v⃗, coupling v_x and v_y.';

  const handleFollowupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = followupDraft.trim();
    if (!trimmed || tutorLoading) return;
    setFollowupDraft('');
    onSendQuestion(trimmed, feed.length > 0 ? 'followup_question' : 'user_question');
  };

  const quickExplorations = isRamp ? ['Increase the ramp angle to 35 degrees.', 'What sets the angle where sliding begins?'] :
    activeConfig.familyId === 'comparative_free_fall'
      ? [
          'What happens at terminal velocity?',
          'Compare Moon gravity (1.62 m/s²) vs Earth.',
        ]
      : [
          'At the apex, v_y = 0 — why isn’t acceleration zero?',
          'Compare 30° and 60° launch angles.',
        ];

  return (
    <aside className="tutor-dock-card" aria-label="Contextual Gemini Tutor">
      <div className="tutor-dock-header">
        <div className="tutor-title-group">
          <h2 className="panel-heading" style={{ margin: 0 }}>
            Lab tutor
          </h2>
          <span className="rev-pill tabular">rev #{experimentRevision}</span>
        </div>
        <span
          className={`tutor-conn-pill tabular ${
            geminiConfigured ? 'conn-live' : 'conn-local'
          }`}
        >
          {geminiConfigured ? 'Gemini online' : nano?.status==='active'?'On device':'Offline guide'}
        </span>
      </div>

      <DeviceControls/>
      {/* Grounded Experiment Context & Before/After Consequence Card */}
      <div className="grounded-state-card">
        <div className="grounded-title-row">
          <span className="grounded-kicker">Current experiment</span>
          <span className="grounded-mode tabular">
            {measurements.dragRegime === 'vacuum' ? 'Vacuum' : 'Air Drag'} · g=
            {measurements.gravityMpS2.toFixed(2)}
          </span>
        </div>
        <div className="grounded-exp-name">{activeConfig.title}</div>
        <p className="grounded-principle">{mode?describe(activeConfig,measurements,mode):governingPrincipleText}</p>

        {/* Measured Consequence Diff when Previous Revision Exists */}
        {!isRamp && changedParameterSummary &&
          changedParameterSummary.length > 0 &&
          curSummary &&
          prevSummary && (
            <div className="consequence-diff-box tabular">
              <div className="diff-header">
                Committed Change: {changedParameterSummary.slice(0, 2).join(', ')}
              </div>
              <div className="diff-metrics-grid">
                <span>
                  Δx: {prevSummary.horizontalRangeM.toFixed(2)} →{' '}
                  <strong>{curSummary.horizontalRangeM.toFixed(2)} m</strong> (
                  {formatSignedDelta(
                    curSummary.horizontalRangeM - prevSummary.horizontalRangeM,
                    'm',
                  )}
                  )
                </span>
                <span>
                  y_max: {prevSummary.maxHeightM.toFixed(2)} →{' '}
                  <strong>{curSummary.maxHeightM.toFixed(2)} m</strong> (
                  {formatSignedDelta(curSummary.maxHeightM - prevSummary.maxHeightM, 'm')})
                </span>
                <span>
                  t_flight: {prevSummary.impactTimeSec.toFixed(2)} →{' '}
                  <strong>{curSummary.impactTimeSec.toFixed(2)} s</strong> (
                  {formatSignedDelta(curSummary.impactTimeSec - prevSummary.impactTimeSec, 's')})
                </span>
              </div>
            </div>
          )}
      </div>

      {/* Collapsible Predict-Before-Running Intuition Check */}
      <div className="prediction-card">
        <button
          type="button"
          className="prediction-toggle-btn"
          aria-expanded={predictionOpen}
          onClick={() => setPredictionOpen((o) => !o)}
        >
          <span>Predict Before Running</span>
          <span className="tabular">{predictionOpen ? '−' : '+'}</span>
        </button>

        {predictionOpen && (
          <div className="prediction-body">
            <p className="prediction-question">{predictionChallenge.question}</p>
            <div className="prediction-options">
              {predictionChallenge.options.map((opt) => {
                const isPicked = selectedGuess === opt;
                const isCorrect = opt === predictionChallenge.correct;
                const cls = !selectedGuess
                  ? 'pred-opt-btn'
                  : isCorrect
                    ? 'pred-opt-btn correct'
                    : isPicked
                      ? 'pred-opt-btn wrong'
                      : 'pred-opt-btn';
                return (
                  <button
                    key={opt}
                    type="button"
                    className={cls}
                    onClick={() => setSelectedGuess(opt)}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {selectedGuess && (
              <div className="prediction-feedback">
                <strong>
                  {selectedGuess === predictionChallenge.correct ? 'You got it! ' : 'Here’s why. '}
                </strong>
                {predictionChallenge.reason}{' '}
                <button
                  type="button"
                  className="inline-link-btn"
                  disabled={tutorLoading}
                  onClick={() =>
                    onSendQuestion(predictionChallenge.followupPrompt, 'user_question')
                  }
                >
                  {geminiConfigured?'Ask Gemini deeper':'Explain'} →
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transparent Non-Blocking Error Notice */}
      {tutorError && (
        <div className="tutor-error-banner" role="status">
          <div className="tutor-error-content">
            <strong className="tabular">[{tutorError.code}]</strong>{' '}
            <span>{tutorError.message}</span>
          </div>
          <button type="button" className="btn-dismiss" onClick={onClearError}>
            ×
          </button>
        </div>
      )}

      {/* Conversational Tutor Feed */}
      <div className="tutor-feed-scroll" role="log" aria-live="polite">
        {feed.length === 0 && !tutorLoading && (
          <div className="tutor-empty-state">
            <p className="empty-subtext">
              {geminiConfigured===false && nano?.status!=='active'?'Try a question below or change a parameter to compare results.':'Ask about the motion you see, or change a parameter to compare the results.'}
            </p>
            <div className="suggested-prompts-row" style={{ marginTop: '0.45rem' }}>
              {quickExplorations.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="suggested-chip"
                  onClick={() => onSendQuestion(q, 'user_question')}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {feed.map((entry) => {
          if (entry.role === 'user') {
            return (
              <div key={entry.id} className="feed-bubble user-bubble">
                <div className="bubble-meta tabular">
                  <span className="role-label">
                    {entry.modality === 'voice'
                      ? 'Voice Question'
                      : entry.trigger === 'parameter_change'
                        ? 'Parameter Commit'
                        : 'Learner'}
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
                  <span className={tag.className}>{entry.source ?? tag.label}</span>
                  <span>{entry.source && (entry.action?.type==='CREATE_EXPERIMENT'||entry.action?.type==='UPDATE_EXPERIMENT')?'Updated':'rev #'+entry.baseRevision}</span>
                </div>

                <button
                  type="button"
                  className={`entry-speak-btn ${isSpeakingThis ? 'active' : ''}`}
                  disabled={!isSpeakingThis && speechPlayer.isMuted}
                  onClick={() =>
                    isSpeakingThis
                      ? speechPlayer.stopSpeech()
                      : void speechPlayer.speakEntry(
                          entry.id,
                          entry.text,
                          entry.speechAudio,
                          (audio) => onCacheSpeech(entry.id, audio),
                        )
                  }
                >
                  {isSpeakingThis ? 'Stop' : entry.speechAudio ? 'Replay' : 'Speak'}
                </button>
              </div>

              {entry.recognizedTranscript && (
                <div className="recognized-transcript">
                  &ldquo;{entry.recognizedTranscript}&rdquo;
                </div>
              )}

              {entry.action?.type === 'UNSUPPORTED_SIMULATION' && (
                <div className="unsupported-callout">
                  <div>
                    <strong>Conceptual Only ({entry.action.requestedTopic}):</strong>{' '}
                    {entry.action.reason} Active canvas experiment was preserved without
                    fabricating unsupported physics.
                  </div>
                  {entry.action.closestSupportedFamilyId && (
                      <button
                        type="button"
                        className="closest-lab-btn"
                        onClick={() =>
                          entry.action?.type === 'UNSUPPORTED_SIMULATION' &&
                          entry.action.closestSupportedFamilyId &&
                          onSwitchFamily(entry.action.closestSupportedFamilyId)
                        }
                      >
                        Switch to {entry.action.closestSupportedFamilyId.replace('_', ' ')}
                      </button>
                    )}
                </div>
              )}

              <div className="bubble-text">{entry.text}</div>

              {entry.keyInsight && (
                <div className="key-insight-box">
                  <span className="insight-label">Key Principle</span>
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
            {nano?.status==='active'?'Gemini Nano is thinking…':'Preparing an explanation…'}
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Compact Contextual Follow-Up Input */}
      <form className="tutor-followup-form" onSubmit={handleFollowupSubmit}>
        <input
          type="text"
          className="followup-input"
          placeholder={nano?.status==='active'?'Ask about this experiment…':geminiConfigured===false?'Try “Moon” or “Mars”':"Ask a follow-up about this state…"}
          maxLength={1400}
          value={followupDraft}
          onChange={(e) => setFollowupDraft(e.target.value)}
          aria-label="Follow-up tutor question"
        />
        <button
          type="submit"
          className="btn-followup-send"
          disabled={!followupDraft.trim() || tutorLoading}
        >
          Send
        </button>
      </form>
    </aside>
  );
}
