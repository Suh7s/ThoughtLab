import { z } from 'zod';
import {
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  ExperimentConfigSchema,
  PHYSICAL_CONSTANTS,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  ValidatedGeminiActionSchema,
  VisualizationPreferencesSchema,
  type ExperimentConfig,
  type ExperimentFamilyId,
  type FreeFallBodyConfig,
  type ObjectColorToken,
  type ProjectileBodyConfig,
  type SimulationMeasurements,
  type ValidatedGeminiAction,
  type VisualizationPreferences,
} from '../../shared/index.js';

const COLOR_TOKENS: readonly ObjectColorToken[] = [
  'primary',
  'secondary',
  'tertiary',
  'quaternary',
];

const finiteAnyNumber = z
  .number({ invalid_type_error: 'Must be a finite number' })
  .finite({ message: 'Must be finite' });

const ProposedObjectZodSchema = z
  .object({
    id: z.string().trim().min(1).max(40).optional(),
    label: z.string().trim().min(1).max(60).optional(),
    colorToken: z.enum(['primary', 'secondary', 'tertiary', 'quaternary']).optional(),
    massKg: finiteAnyNumber.optional(),
    x0M: finiteAnyNumber.optional(),
    y0M: finiteAnyNumber.optional(),
    launchSpeedMpS: finiteAnyNumber.optional(),
    launchAngleDeg: finiteAnyNumber.optional(),
    velocityMode: z.enum(['polar', 'components']).optional(),
    vx0MpS: finiteAnyNumber.optional(),
    vy0MpS: finiteAnyNumber.optional(),
    radiusM: finiteAnyNumber.optional(),
    dragCoeff: finiteAnyNumber.optional(),
  })
  .strict();

const ProposedExperimentZodSchema = z
  .object({
    familyId: z
      .enum(['projectile_motion', 'comparative_free_fall', 'inclined_plane'])
      .optional(),
    title: z.string().trim().min(1).transform((title) => title.slice(0, 120)).optional(),
    params: z
      .object({
        gravityMpS2: finiteAnyNumber.optional(),
        groundHeightM: finiteAnyNumber.optional(),
        dragRegime: z.enum(['vacuum', 'quadratic_air_drag']).optional(),
        airDensityKgM3: finiteAnyNumber.optional(),
        objects: z.array(ProposedObjectZodSchema).optional(),
        inclineAngleDeg: finiteAnyNumber.optional(),
        rampLengthM: finiteAnyNumber.optional(),
        massKg: finiteAnyNumber.optional(),
        staticFrictionCoeff: finiteAnyNumber.optional(),
        kineticFrictionCoeff: finiteAnyNumber.optional(),
        initialSpeedAlongRampMpS: finiteAnyNumber.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const VisualizationPatchZodSchema = VisualizationPreferencesSchema.partial().strict();

const UnsupportedSimulationZodSchema = z
  .object({
    requestedTopic: z.string().trim().min(1).max(160),
    reason: z.string().trim().min(1).max(500),
    closestSupportedFamilyId: z
      .enum(['projectile_motion', 'comparative_free_fall', 'inclined_plane'])
      .optional(),
  })
  .strict();

export const PrimaryModelTurnZodSchema = z
  .object({
    actionType: z.enum([
      'CREATE_EXPERIMENT',
      'UPDATE_EXPERIMENT',
      'EXPLAIN',
      'SET_VISUALIZATION',
      'SEEK_TIME',
      'CLARIFY',
      'UNSUPPORTED_SIMULATION',
    ]),
    recognizedTranscript: z.string().trim().max(1500).optional(),
    explanation: z.string().trim().min(1).max(4000),
    keyInsight: z.string().trim().max(400).optional(),
    suggestedPrompts: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
    resetPlayback: z.boolean().optional(),
    proposedExperiment: ProposedExperimentZodSchema.nullish(),
    visualizationPatch: VisualizationPatchZodSchema.optional(),
    seekTimeSec: finiteAnyNumber.optional(),
    autoPlay: z.boolean().optional(),
    clarifyingQuestion: z.string().trim().max(400).optional(),
    unsupportedSimulation: UnsupportedSimulationZodSchema.optional(),
  })
  .strict();

export type PrimaryModelTurn = z.infer<typeof PrimaryModelTurnZodSchema>;

export const GroundingModelTurnZodSchema = z
  .object({
    explanation: z.string().trim().min(1).max(4000),
    keyInsight: z.string().trim().max(400).optional(),
    suggestedPrompts: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
  })
  .strict();

export type GroundingModelTurn = z.infer<typeof GroundingModelTurnZodSchema>;

/**
 * Checks whether an experiment family is runnable in the live simulation engine.
 * P0 families (`projectile_motion`, `comparative_free_fall`) are always runnable;
 * P1+ families (`inclined_plane`) are runnable only once marked `'implemented'`.
 */
export function isExperimentFamilyRunnable(familyId: ExperimentFamilyId): boolean {
  if (familyId === 'projectile_motion' || familyId === 'comparative_free_fall') {
    return true;
  }
  const capability = SUPPORTED_EXPERIMENT_CAPABILITIES.find((cap) => cap.id === familyId);
  return capability?.status === 'implemented';
}

export function normalizeSuggestedPrompts(
  rawPrompts: readonly string[] | undefined,
  familyId: ExperimentFamilyId,
): readonly string[] {
  const cleaned = (rawPrompts ?? [])
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 4);

  if (cleaned.length > 0) {
    return cleaned;
  }

  if (familyId === 'inclined_plane') return ['Increase the ramp angle to 35 degrees.', 'What sets the angle where sliding begins?'];
  if (familyId === 'comparative_free_fall') {
    return [
      'Enable quadratic air drag and compare when each sphere lands.',
      'What happens to gravitational force vs. acceleration if mass increases 10x?',
    ];
  }

  return [
    'Compare trajectories launched at 30 degrees and 60 degrees with the same speed.',
    'Switch gravity to the Moon (1.62 m/s^2) and observe how range and apex scale.',
  ];
}

function buildProjectileObjectCandidate(
  raw: z.infer<typeof ProposedObjectZodSchema>,
  index: number,
  groundHeightM: number,
  base?: ProjectileBodyConfig,
): Record<string, unknown> {
  const colorToken =
    raw.colorToken ?? base?.colorToken ?? COLOR_TOKENS[index % COLOR_TOKENS.length] ?? 'primary';
  const defaultLabel = `Projectile ${String.fromCharCode(65 + (index % 4))}`;
  const defaultY0 = Number.isFinite(groundHeightM) ? Math.max(0, groundHeightM) : 0;

  const candidate: Record<string, unknown> = {
    id: raw.id ?? base?.id ?? `projectile-${index + 1}`,
    label: raw.label ?? base?.label ?? defaultLabel,
    colorToken,
    massKg: raw.massKg ?? base?.massKg ?? 2,
    x0M: raw.x0M ?? base?.x0M ?? 0,
    y0M: raw.y0M ?? base?.y0M ?? defaultY0,
    launchSpeedMpS: raw.launchSpeedMpS ?? base?.launchSpeedMpS ?? 20,
    launchAngleDeg: raw.launchAngleDeg ?? base?.launchAngleDeg ?? 45,
  };

  const velocityMode = raw.velocityMode ?? base?.velocityMode;
  if (velocityMode !== undefined) {
    candidate.velocityMode = velocityMode;
  }
  const vx0MpS = raw.vx0MpS ?? base?.vx0MpS;
  if (vx0MpS !== undefined) {
    candidate.vx0MpS = vx0MpS;
  }
  const vy0MpS = raw.vy0MpS ?? base?.vy0MpS;
  if (vy0MpS !== undefined) {
    candidate.vy0MpS = vy0MpS;
  }
  const radiusM = raw.radiusM ?? base?.radiusM ?? 0.1;
  candidate.radiusM = radiusM;
  const dragCoeff = raw.dragCoeff ?? base?.dragCoeff ?? 0.47;
  candidate.dragCoeff = dragCoeff;

  return candidate;
}

function buildFreeFallObjectCandidate(
  raw: z.infer<typeof ProposedObjectZodSchema>,
  index: number,
  groundHeightM: number,
  base?: FreeFallBodyConfig,
): Record<string, unknown> {
  const defaultMasses = [5, 0.2, 1, 10] as const;
  const defaultXOffsets = [-2, 2, -6, 6] as const;
  const colorToken =
    raw.colorToken ?? base?.colorToken ?? COLOR_TOKENS[index % COLOR_TOKENS.length] ?? 'primary';
  const defaultHeight = Number.isFinite(groundHeightM) ? Math.max(25, groundHeightM + 20) : 25;

  const candidate: Record<string, unknown> = {
    id: raw.id ?? base?.id ?? `body-${index + 1}`,
    label: raw.label ?? base?.label ?? `Body ${String.fromCharCode(65 + (index % 4))}`,
    colorToken,
    massKg: raw.massKg ?? base?.massKg ?? defaultMasses[index % defaultMasses.length] ?? 1,
    x0M: raw.x0M ?? base?.x0M ?? defaultXOffsets[index % defaultXOffsets.length] ?? 0,
    y0M: raw.y0M ?? base?.y0M ?? defaultHeight,
    vy0MpS: raw.vy0MpS ?? base?.vy0MpS ?? 0,
    radiusM: raw.radiusM ?? base?.radiusM ?? 0.12,
    dragCoeff: raw.dragCoeff ?? base?.dragCoeff ?? 0.47,
  };

  const vx0MpS = raw.vx0MpS ?? base?.vx0MpS ?? 0;
  candidate.vx0MpS = vx0MpS;

  return candidate;
}

// For a direct setup command, explicit literal inputs outrank inferred model defaults.
// Leave comparisons with mixed conditions, relative edits and conceptual questions to Gemini.
function explicitSetupInputs(message: string) {
  const text = message.trim();
  if (!/^(?:(?:please|can you|could you)\s+)*(?:launch|throw|fire|drop|compare|simulate|run|set up)\b/i.test(text)
    || /\b(?:not|never|instead|except|versus|vs|then|if|increase|decrease|reduce|double|halve)\b|n't\b/i.test(text)) {
    return {};
  }
  const speeds = [...text.matchAll(/(?<![\w.+-])(\d+(?:\.\d+)?)\s*m\/s\b(?!\s*(?:\^|²|\/|squared))/gi)];
  const speed = speeds.length === 1 ? speeds[0] : undefined;
  const launchSpeed = speed && /\b(?:launch|throw|fire)\b/i.test(text)
    && /(?:\bat|\bspeed(?:\s+of)?)\s*$/i.test(text.slice(0, speed.index))
    ? Number(speed[1]) : undefined;
  const angles = [...text.matchAll(/(?<![\w.+-])(-?\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/gi)];
  const launchAngle = angles.length === 1 && angles[0] && /\b(?:launch|throw|fire)\b/i.test(text)
    ? Number(angles[0][1]) : undefined;
  const heights = [...text.matchAll(/\bfrom\s+(?:a\s+)?(?:height\s+of\s+)?(\d+(?:\.\d+)?)\s*(?:m\b|met(?:er|re)s?\b)(?!\/)/gi)];
  const height = heights.length === 1 && heights[0] ? Number(heights[0][1]) : undefined;
  const sharedDrop = /\b(?:both|all)\b.*\bfrom\b|\band\b[^,;]*\b(?:dropped|released) from\b/i.test(text);
  const dragOn = /\bwith (?:quadratic |air )?(?:drag|resistance)(?: enabled| on)?\b|\b(?:enable|turn on) (?:quadratic |air )?(?:drag|resistance)\b/i.test(text);
  const dragOff = /\b(?:vacuum|without (?:air )?(?:drag|resistance)|(?:drag|resistance) (?:off|disabled))\b/i.test(text);
  return {
    launchSpeed, launchAngle, height, sharedDrop,
    dragRegime: dragOn === dragOff ? undefined : dragOn ? 'quadratic_air_drag' as const : 'vacuum' as const,
  };
}

function resolveCandidateExperimentConfig(
  mode: 'create' | 'update',
  proposed: z.infer<typeof ProposedExperimentZodSchema>,
  currentConfig: ExperimentConfig,
  message: string,
):
  | { readonly status: 'valid'; readonly config: ExperimentConfig }
  | {
      readonly status: 'unsupported_family';
      readonly requestedFamilyId: ExperimentFamilyId;
      readonly title?: string;
    }
  | { readonly status: 'invalid'; readonly reason: string } {
  const targetFamilyId: ExperimentFamilyId =
    proposed.familyId ?? (mode === 'update' ? currentConfig.familyId : 'projectile_motion');

  if (!isExperimentFamilyRunnable(targetFamilyId)) {
    return {
      status: 'unsupported_family',
      requestedFamilyId: targetFamilyId,
      title: proposed.title,
    };
  }

  const explicit = explicitSetupInputs(message);
  const rawParams = proposed.params ?? {};

  if (targetFamilyId === 'projectile_motion') {
    const baseProjectile =
      mode === 'update' && currentConfig.familyId === 'projectile_motion'
        ? currentConfig
        : undefined;

    const groundHeightM =
      rawParams.groundHeightM ??
      baseProjectile?.params.groundHeightM ??
      DEFAULT_PROJECTILE_CONFIG.params.groundHeightM;

    let objectCandidates: unknown[];
    if (rawParams.objects === undefined) {
      objectCandidates = baseProjectile
        ? [...baseProjectile.params.objects]
        : DEFAULT_PROJECTILE_CONFIG.params.objects.map((obj, idx) =>
            buildProjectileObjectCandidate({}, idx, groundHeightM, obj),
          );
    } else {
      objectCandidates = rawParams.objects.map((patchObj, idx) => {
        const matchedBase = baseProjectile
          ? (patchObj.id
              ? baseProjectile.params.objects.find((existing) => existing.id === patchObj.id)
              : undefined) ?? baseProjectile.params.objects[idx]
          : undefined;
        return buildProjectileObjectCandidate(patchObj, idx, groundHeightM, matchedBase);
      });
    }

    if (objectCandidates.length === 1 && (explicit.launchSpeed !== undefined ||
        explicit.launchAngle !== undefined || explicit.height !== undefined)) {
      const polar = explicit.launchSpeed !== undefined || explicit.launchAngle !== undefined;
      objectCandidates = [{
        ...(objectCandidates[0] as Partial<ProjectileBodyConfig>),
        ...(polar && { velocityMode: 'polar' }),
        ...(explicit.launchSpeed !== undefined && { launchSpeedMpS: explicit.launchSpeed }),
        ...(explicit.launchAngle !== undefined && { launchAngleDeg: explicit.launchAngle }),
        ...(explicit.height !== undefined && { y0M: explicit.height + groundHeightM }),
      }];
    }

    const candidate = {
      familyId: 'projectile_motion' as const,
      title:
        proposed.title ?? baseProjectile?.title ?? DEFAULT_PROJECTILE_CONFIG.title,
      params: {
        gravityMpS2:
          rawParams.gravityMpS2 ??
          baseProjectile?.params.gravityMpS2 ??
          PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        groundHeightM,
        dragRegime:
          explicit.dragRegime ?? rawParams.dragRegime ??
          baseProjectile?.params.dragRegime ??
          DEFAULT_PROJECTILE_CONFIG.params.dragRegime,
        airDensityKgM3:
          rawParams.airDensityKgM3 ??
          baseProjectile?.params.airDensityKgM3 ??
          PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
        objects: objectCandidates,
      },
    };

    const checked = ExperimentConfigSchema.safeParse(candidate);
    if (!checked.success) {
      return {
        status: 'invalid',
        reason: checked.error.issues[0]?.message ?? 'Invalid projectile motion parameters.',
      };
    }
    return { status: 'valid', config: checked.data };
  }

  if (targetFamilyId === 'comparative_free_fall') {
    const baseFreeFall =
      mode === 'update' && currentConfig.familyId === 'comparative_free_fall'
        ? currentConfig
        : undefined;

    const groundHeightM =
      rawParams.groundHeightM ??
      baseFreeFall?.params.groundHeightM ??
      DEFAULT_FREE_FALL_CONFIG.params.groundHeightM;

    let objectCandidates: unknown[];
    if (rawParams.objects === undefined) {
      objectCandidates = baseFreeFall
        ? [...baseFreeFall.params.objects]
        : DEFAULT_FREE_FALL_CONFIG.params.objects.map((obj, idx) =>
            buildFreeFallObjectCandidate({}, idx, groundHeightM, obj),
          );
    } else {
      objectCandidates = rawParams.objects.map((patchObj, idx) => {
        const matchedBase = baseFreeFall
          ? (patchObj.id
              ? baseFreeFall.params.objects.find((existing) => existing.id === patchObj.id)
              : undefined) ?? baseFreeFall.params.objects[idx]
          : undefined;
        return buildFreeFallObjectCandidate(patchObj, idx, groundHeightM, matchedBase);
      });
    }

    if (explicit.height !== undefined && explicit.sharedDrop) {
      const y0M = groundHeightM + explicit.height;
      objectCandidates = objectCandidates.map((body) => ({ ...(body as Partial<FreeFallBodyConfig>), y0M }));
    }

    const candidate = {
      familyId: 'comparative_free_fall' as const,
      title:
        proposed.title ?? baseFreeFall?.title ?? DEFAULT_FREE_FALL_CONFIG.title,
      params: {
        gravityMpS2:
          rawParams.gravityMpS2 ??
          baseFreeFall?.params.gravityMpS2 ??
          PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        groundHeightM,
        dragRegime:
          explicit.dragRegime ?? rawParams.dragRegime ??
          baseFreeFall?.params.dragRegime ??
          DEFAULT_FREE_FALL_CONFIG.params.dragRegime,
        airDensityKgM3:
          rawParams.airDensityKgM3 ??
          baseFreeFall?.params.airDensityKgM3 ??
          PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
        objects: objectCandidates,
      },
    };

    const checked = ExperimentConfigSchema.safeParse(candidate);
    if (!checked.success) {
      return {
        status: 'invalid',
        reason: checked.error.issues[0]?.message ?? 'Invalid comparative free-fall parameters.',
      };
    }
    return { status: 'valid', config: checked.data };
  }

  // Inclined plane (only reachable when status === 'implemented')
  const baseInclined =
    mode === 'update' && currentConfig.familyId === 'inclined_plane'
      ? currentConfig
      : undefined;

  const candidateInclined = {
    familyId: 'inclined_plane' as const,
    title: proposed.title ?? baseInclined?.title ?? 'Inclined Plane Dynamics',
    params: {
      inclineAngleDeg: rawParams.inclineAngleDeg ?? baseInclined?.params.inclineAngleDeg ?? 30,
      rampLengthM: rawParams.rampLengthM ?? baseInclined?.params.rampLengthM ?? 10,
      groundHeightM: rawParams.groundHeightM ?? baseInclined?.params.groundHeightM ?? 0,
      massKg: rawParams.massKg ?? baseInclined?.params.massKg ?? 2,
      staticFrictionCoeff:
        rawParams.staticFrictionCoeff ?? baseInclined?.params.staticFrictionCoeff ?? 0.35,
      kineticFrictionCoeff:
        rawParams.kineticFrictionCoeff ?? baseInclined?.params.kineticFrictionCoeff ?? 0.25,
      initialSpeedAlongRampMpS:
        rawParams.initialSpeedAlongRampMpS ??
        baseInclined?.params.initialSpeedAlongRampMpS ??
        0,
      gravityMpS2:
        rawParams.gravityMpS2 ??
        baseInclined?.params.gravityMpS2 ??
        PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
    },
  };

  if (candidateInclined.params.initialSpeedAlongRampMpS !== 0) {
    return { status: 'invalid', reason: 'The friction ramp supports release from rest only.' };
  }
  const checkedInclined = ExperimentConfigSchema.safeParse(candidateInclined);
  if (!checkedInclined.success) {
    return {
      status: 'invalid',
      reason: checkedInclined.error.issues[0]?.message ?? 'Invalid inclined plane parameters.',
    };
  }
  return { status: 'valid', config: checkedInclined.data };
}

/**
 * Computes human-readable field paths and value deltas between two validated ExperimentConfigs.
 */
export function computeExperimentDiff(
  before: ExperimentConfig,
  after: ExperimentConfig,
): { readonly changedFields: readonly string[]; readonly humanSummary: readonly string[] } {
  const changedFields: string[] = [];
  const humanSummary: string[] = [];

  if (before.familyId !== after.familyId) {
    changedFields.push('familyId');
    humanSummary.push(`familyId: ${before.familyId} -> ${after.familyId}`);
    return { changedFields, humanSummary };
  }

  if (before.title !== after.title) {
    changedFields.push('title');
  }

  const beforeParams = before.params as unknown as Record<string, unknown>;
  const afterParams = after.params as unknown as Record<string, unknown>;

  for (const key of Object.keys(afterParams)) {
    if (key === 'objects') {
      continue;
    }
    const prevVal = beforeParams[key];
    const nextVal = afterParams[key];
    if (prevVal !== nextVal) {
      changedFields.push(`params.${key}`);
      humanSummary.push(`${key}: ${String(prevVal)} -> ${String(nextVal)}`);
    }
  }

  if ('objects' in before.params && 'objects' in after.params) {
    const prevObjs = before.params.objects;
    const nextObjs = after.params.objects;
    const maxLen = Math.max(prevObjs.length, nextObjs.length);

    if (prevObjs.length !== nextObjs.length) {
      changedFields.push('params.objects.length');
      humanSummary.push(`objects count: ${prevObjs.length} -> ${nextObjs.length}`);
    }

    for (let i = 0; i < maxLen; i += 1) {
      const pObj = prevObjs[i] as unknown as Record<string, unknown> | undefined;
      const nObj = nextObjs[i] as unknown as Record<string, unknown> | undefined;
      if (!pObj || !nObj) {
        changedFields.push(`params.objects[${i}]`);
        continue;
      }
      const allKeys = new Set([...Object.keys(pObj), ...Object.keys(nObj)]);
      for (const field of allKeys) {
        if (pObj[field] !== nObj[field]) {
          changedFields.push(`params.objects[${i}].${field}`);
          humanSummary.push(
            `${String(nObj.label ?? nObj.id ?? `object[${i}]`)}.${field}: ${String(pObj[field])} -> ${String(nObj[field])}`,
          );
        }
      }
    }
  }

  return {
    changedFields: changedFields.map((f) => f.slice(0, 120)).slice(0, 32),
    humanSummary,
  };
}

export interface ValidatedPrimaryResolution {
  readonly malformedOutput?: boolean;
  readonly kind: 'single_pass' | 'needs_grounding_pass';
  readonly action: ValidatedGeminiAction;
  readonly nextConfig: ExperimentConfig;
  readonly simulationCoverage: 'simulated' | 'conceptual_only';
  readonly recognizedTranscript?: string;
  readonly draftExplanation: string;
  readonly draftKeyInsight?: string;
  readonly draftSuggestedPrompts: readonly string[];
  readonly changeSummaryLines?: readonly string[];
}

export function buildSafeValidationFallback(options: {
  readonly currentConfig: ExperimentConfig;
  readonly reason: string;
  readonly recognizedTranscript?: string;
}): ValidatedPrimaryResolution {
  const clarifyingQuestion =
    'Could you specify parameters within supported SI bounds (for example, launch speed 0–250 m/s, angle -90° to 90°, mass 0.001–5000 kg, gravity 0.1–100 m/s², and initial height at or above ground)?';
  return {
    kind: 'single_pass',
    action: {
      type: 'CLARIFY',
      clarifyingQuestion,
    },
    nextConfig: options.currentConfig,
    simulationCoverage: 'simulated',
    recognizedTranscript: options.recognizedTranscript,
    draftExplanation: `I kept your current simulation unchanged because the proposed model output could not be validated safely (${options.reason}). ${clarifyingQuestion}`,
    draftKeyInsight:
      'ThoughtLab validates all physical parameters in strict SI bounds before updating the simulation.',
    draftSuggestedPrompts: normalizeSuggestedPrompts(undefined, options.currentConfig.familyId),
  };
}

/**
 * Parses and strictly validates raw JSON emitted by Gemini Call #1 into an allowlisted
 * `ValidatedGeminiAction` without ever throwing or mutating state with out-of-range numbers.
 */
export function parseAndValidatePrimaryTurn(options: {
  readonly learnerMessage?: string;
  readonly rawText: string | undefined;
  readonly trigger: 'user_question' | 'parameter_change' | 'followup_question';
  readonly currentConfig: ExperimentConfig;
  readonly currentMeasurements: SimulationMeasurements;
}): ValidatedPrimaryResolution {
  const resolution = parseAndValidatePrimaryTurnInner(options);
  const actionCheck = ValidatedGeminiActionSchema.safeParse(resolution.action);
  if (!actionCheck.success) {
    return buildSafeValidationFallback({
      currentConfig: options.currentConfig,
      reason: actionCheck.error.issues[0]?.message ?? 'Action failed contract schema check',
      recognizedTranscript: resolution.recognizedTranscript,
    });
  }
  return {
    ...resolution,
    action: actionCheck.data,
  };
}

function parseAndValidatePrimaryTurnInner(options: {
  readonly learnerMessage?: string;
  readonly rawText: string | undefined;
  readonly trigger: 'user_question' | 'parameter_change' | 'followup_question';
  readonly currentConfig: ExperimentConfig;
  readonly currentMeasurements: SimulationMeasurements;
}): ValidatedPrimaryResolution {
  const { rawText, trigger, currentConfig, currentMeasurements } = options;

  if (!rawText || !rawText.trim()) {
    return buildSafeValidationFallback({
      currentConfig,
      reason: 'empty model response',
    });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ...buildSafeValidationFallback({ currentConfig, reason: 'malformed JSON output from model' }),
      malformedOutput: true,
    };
  }

  const schemaCheck = PrimaryModelTurnZodSchema.safeParse(parsedJson);
  if (!schemaCheck.success) {
    const issue = schemaCheck.error.issues[0];
    return buildSafeValidationFallback({
      currentConfig,
      reason: issue ? `${issue.path.join('.') || 'schema'}: ${issue.message}` : 'invalid schema',
    });
  }

  const turn = schemaCheck.data;
  const recognizedTranscript =
    turn.recognizedTranscript && turn.recognizedTranscript.length > 0
      ? turn.recognizedTranscript
      : undefined;
  const suggestedPrompts = normalizeSuggestedPrompts(
    turn.suggestedPrompts,
    currentConfig.familyId,
  );

  // On manual slider/input parameter_change, never mutate the user's just-committed config.
  if (
    trigger === 'parameter_change' &&
    (turn.actionType === 'CREATE_EXPERIMENT' || turn.actionType === 'UPDATE_EXPERIMENT')
  ) {
    return {
      kind: 'single_pass',
      action: { type: 'EXPLAIN' },
      nextConfig: currentConfig,
      simulationCoverage: 'simulated',
      recognizedTranscript,
      draftExplanation: turn.explanation,
      draftKeyInsight: turn.keyInsight,
      draftSuggestedPrompts: suggestedPrompts,
    };
  }

  switch (turn.actionType) {
    case 'EXPLAIN': {
      return {
        kind: 'single_pass',
        action: { type: 'EXPLAIN' },
        nextConfig: currentConfig,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: suggestedPrompts,
      };
    }

    case 'CLARIFY': {
      const clarifyingQuestion = (
        turn.clarifyingQuestion && turn.clarifyingQuestion.length > 0
          ? turn.clarifyingQuestion
          : turn.explanation
      ).slice(0, 500);
      return {
        kind: 'single_pass',
        action: {
          type: 'CLARIFY',
          clarifyingQuestion,
        },
        nextConfig: currentConfig,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: suggestedPrompts,
      };
    }

    case 'UNSUPPORTED_SIMULATION': {
      const requestedTopic =
        turn.unsupportedSimulation?.requestedTopic ?? 'Unsupported physical phenomenon';
      const reason =
        turn.unsupportedSimulation?.reason ??
        'This phenomenon is outside ThoughtLab’s currently implemented deterministic simulation models, so the canvas was kept unchanged while providing a theoretical explanation.';
      const closest = turn.unsupportedSimulation?.closestSupportedFamilyId;
      const validClosest =
        closest && isExperimentFamilyRunnable(closest) ? closest : 'projectile_motion';

      return {
        kind: 'single_pass',
        action: {
          type: 'UNSUPPORTED_SIMULATION',
          requestedTopic,
          reason,
          closestSupportedFamilyId: validClosest,
        },
        nextConfig: currentConfig,
        simulationCoverage: 'conceptual_only',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: suggestedPrompts,
      };
    }

    case 'SET_VISUALIZATION': {
      const patch = turn.visualizationPatch as Partial<VisualizationPreferences> | undefined;
      if (!patch || Object.keys(patch).length === 0) {
        return {
          kind: 'single_pass',
          action: { type: 'EXPLAIN' },
          nextConfig: currentConfig,
          simulationCoverage: 'simulated',
          recognizedTranscript,
          draftExplanation: turn.explanation,
          draftKeyInsight: turn.keyInsight,
          draftSuggestedPrompts: suggestedPrompts,
        };
      }
      return {
        kind: 'single_pass',
        action: {
          type: 'SET_VISUALIZATION',
          visualizationPatch: patch,
        },
        nextConfig: currentConfig,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: suggestedPrompts,
      };
    }

    case 'SEEK_TIME': {
      const maxAllowedSeekSec = Math.max(10_000_000, currentMeasurements.totalDurationSec);
      if (
        turn.seekTimeSec === undefined ||
        turn.seekTimeSec < 0 ||
        turn.seekTimeSec > maxAllowedSeekSec
      ) {
        return buildSafeValidationFallback({
          currentConfig,
          reason: 'seekTimeSec must be a non-negative finite timestamp within trajectory bounds',
          recognizedTranscript,
        });
      }
      const upperBound =
        currentMeasurements.totalDurationSec > 0 ? currentMeasurements.totalDurationSec : 3600;
      const clampedSeekSec = Math.min(Math.max(0, turn.seekTimeSec), upperBound);

      return {
        kind: 'single_pass',
        action: {
          type: 'SEEK_TIME',
          timeSec: clampedSeekSec,
          ...(turn.autoPlay !== undefined ? { autoPlay: turn.autoPlay } : {}),
        },
        nextConfig: currentConfig,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: suggestedPrompts,
      };
    }

    case 'CREATE_EXPERIMENT': {
      if (!turn.proposedExperiment) {
        return buildSafeValidationFallback({
          currentConfig,
          reason: 'missing proposedExperiment for CREATE_EXPERIMENT',
          recognizedTranscript,
        });
      }
      const resolved = resolveCandidateExperimentConfig(
        'create',
        turn.proposedExperiment,
        currentConfig,
        options.learnerMessage ?? recognizedTranscript ?? '',
      );
      if (resolved.status === 'unsupported_family') {
        const reason = `The '${resolved.requestedFamilyId}' simulation module is planned for a subsequent milestone and is not yet active in the deterministic physics engine; keeping your current canvas intact while explaining the physics conceptually.`;
        return {
          kind: 'single_pass',
          action: {
            type: 'UNSUPPORTED_SIMULATION',
            requestedTopic: resolved.title ?? resolved.requestedFamilyId,
            reason,
            closestSupportedFamilyId: 'projectile_motion',
          },
          nextConfig: currentConfig,
          simulationCoverage: 'conceptual_only',
          recognizedTranscript,
          draftExplanation: `${turn.explanation}\n\nNote: ${reason}`,
          draftKeyInsight: turn.keyInsight,
          draftSuggestedPrompts: suggestedPrompts,
        };
      }
      if (resolved.status === 'invalid') {
        return buildSafeValidationFallback({
          currentConfig,
          reason: resolved.reason,
          recognizedTranscript,
        });
      }

      const resetPlayback = turn.resetPlayback ?? true;
      return {
        kind: 'needs_grounding_pass',
        action: {
          type: 'CREATE_EXPERIMENT',
          config: resolved.config,
          resetPlayback,
        },
        nextConfig: resolved.config,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: normalizeSuggestedPrompts(
          turn.suggestedPrompts,
          resolved.config.familyId,
        ),
        changeSummaryLines: [`Created experiment: ${resolved.config.title} (${resolved.config.familyId})`],
      };
    }

    case 'UPDATE_EXPERIMENT': {
      if (!turn.proposedExperiment) {
        return buildSafeValidationFallback({
          currentConfig,
          reason: 'missing proposedExperiment for UPDATE_EXPERIMENT',
          recognizedTranscript,
        });
      }
      const resolved = resolveCandidateExperimentConfig(
        'update',
        turn.proposedExperiment,
        currentConfig,
        options.learnerMessage ?? recognizedTranscript ?? '',
      );
      if (resolved.status === 'unsupported_family') {
        const reason = `The '${resolved.requestedFamilyId}' simulation module is planned for a subsequent milestone and is not yet active in the deterministic physics engine; keeping your current canvas intact while explaining the physics conceptually.`;
        return {
          kind: 'single_pass',
          action: {
            type: 'UNSUPPORTED_SIMULATION',
            requestedTopic: resolved.title ?? resolved.requestedFamilyId,
            reason,
            closestSupportedFamilyId: 'projectile_motion',
          },
          nextConfig: currentConfig,
          simulationCoverage: 'conceptual_only',
          recognizedTranscript,
          draftExplanation: `${turn.explanation}\n\nNote: ${reason}`,
          draftKeyInsight: turn.keyInsight,
          draftSuggestedPrompts: suggestedPrompts,
        };
      }
      if (resolved.status === 'invalid') {
        return buildSafeValidationFallback({
          currentConfig,
          reason: resolved.reason,
          recognizedTranscript,
        });
      }

      const diff = computeExperimentDiff(currentConfig, resolved.config);
      const resetPlayback = turn.resetPlayback ?? true;
      return {
        kind: 'needs_grounding_pass',
        action: {
          type: 'UPDATE_EXPERIMENT',
          config: resolved.config,
          changedFields: diff.changedFields,
          resetPlayback,
        },
        nextConfig: resolved.config,
        simulationCoverage: 'simulated',
        recognizedTranscript,
        draftExplanation: turn.explanation,
        draftKeyInsight: turn.keyInsight,
        draftSuggestedPrompts: normalizeSuggestedPrompts(
          turn.suggestedPrompts,
          resolved.config.familyId,
        ),
        changeSummaryLines:
          diff.humanSummary.length > 0
            ? diff.humanSummary
            : ['Re-validated current experiment parameters'],
      };
    }
  }
}

/**
 * Deterministically builds a numerically exact fallback summary from `SimulationMeasurements`
 * if the bounded second Gemini grounding call returns invalid JSON.
 */
export function buildDeterministicGroundedFallback(
  config: ExperimentConfig,
  measurements: SimulationMeasurements,
): { readonly explanation: string; readonly keyInsight: string } {
  if (config.familyId === 'inclined_plane') {
    return {
      explanation: measurements.totalDurationSec > 0
        ? `The block slides down the ramp in ${measurements.totalDurationSec.toFixed(2)} s.`
        : 'Static friction holds the block at rest.',
      keyInsight: 'Sliding begins when the downhill component of gravity exceeds the maximum static friction.',
    };
  }
  const summaries = measurements.objectSummaries;
  if (summaries.length > 0) {
    const lines = summaries.map(
      (s) =>
        `${s.label} (m = ${s.massKg.toFixed(2)} kg): flight time = ${s.impactTimeSec.toFixed(2)} s, max elevation = ${s.maxElevationAboveGroundM.toFixed(2)} m, horizontal range = ${s.horizontalRangeM.toFixed(2)} m, pre-impact speed = ${s.impactSpeedMpS.toFixed(2)} m/s, weight = ${s.weightMagnitudeN.toFixed(2)} N.`,
    );
    return {
      explanation: `Configured "${config.title}" (${config.familyId}, ${measurements.dragRegime}, g = ${measurements.gravityMpS2.toFixed(2)} m/s²). Authoritative results: ${lines.join(' ')}`,
      keyInsight:
        measurements.dragRegime === 'vacuum'
          ? 'In uniform vacuum gravity, acceleration is -g regardless of mass, while gravitational force and energy scale linearly with mass.'
          : 'With quadratic air drag, aerodynamic deceleration depends on the area-to-mass ratio, breaking vacuum mass equivalence.',
    };
  }

  return {
    explanation: `Configured "${config.title}" (${config.familyId}) under g = ${measurements.gravityMpS2.toFixed(2)} m/s² in ${measurements.dragRegime} mode.`,
    keyInsight: 'All trajectories and vectors are computed deterministically in SI units.',
  };
}
