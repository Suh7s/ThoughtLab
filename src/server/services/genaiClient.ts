import {
  GoogleGenAI,
  Modality,
  Type,
  createPartFromBase64,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
  type Schema,
} from '@google/genai';
import type { SupportedAudioMimeType } from '../../shared/index.js';

export interface GenAIClientResponse {
  readonly text?: string;
  readonly candidates?: GenerateContentResponse['candidates'];
  readonly usageMetadata?: GenerateContentResponse['usageMetadata'];
}

/**
 * Minimal injectable interface wrapping `@google/genai`'s `ai.models.generateContent`.
 * Production binds `new GoogleGenAI({ apiKey }).models`; tests inject deterministic mocks
 * while still exercising `createPartFromBase64`, `responseSchema`, and WAV framing.
 */
export interface GenAIModelsClient {
  generateContent(params: GenerateContentParameters): Promise<GenAIClientResponse>;
}

export function createOfficialGenAIClient(apiKey: string): GenAIModelsClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    generateContent: (params: GenerateContentParameters) => ai.models.generateContent(params),
  };
}

export function buildUserContentParts(options: {
  readonly promptText: string;
  readonly audio?: {
    readonly base64: string;
    readonly mimeType: SupportedAudioMimeType;
  };
}): Part[] {
  const parts: Part[] = [];
  if (options.audio) {
    parts.push(createPartFromBase64(options.audio.base64, options.audio.mimeType));
  }
  parts.push({ text: options.promptText });
  return parts;
}

export { Modality };

const PROPOSED_OBJECT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING, description: 'Stable object identifier such as projectile-a or body-a' },
    label: { type: Type.STRING, description: 'Human-readable body label with optional mass/angle note' },
    colorToken: {
      type: Type.STRING,
      enum: ['primary', 'secondary', 'tertiary', 'quaternary'],
    },
    massKg: { type: Type.NUMBER, description: 'Body mass in kg (0.001 to 5000)' },
    x0M: { type: Type.NUMBER, description: 'Initial horizontal coordinate x0 in meters (-500 to 500)' },
    y0M: {
      type: Type.NUMBER,
      description: 'Initial vertical coordinate y0 in meters (>= groundHeightM, up to 1000)',
    },
    launchSpeedMpS: {
      type: Type.NUMBER,
      description: 'Projectile launch speed magnitude v0 in m/s (0 to 250)',
    },
    launchAngleDeg: {
      type: Type.NUMBER,
      description: 'Projectile launch angle in degrees (-90 to 90, 0 = +x right, 90 = +y straight up)',
    },
    velocityMode: {
      type: Type.STRING,
      enum: ['polar', 'components'],
    },
    vx0MpS: { type: Type.NUMBER, description: 'Initial horizontal velocity vx0 in m/s (-250 to 250)' },
    vy0MpS: { type: Type.NUMBER, description: 'Initial vertical velocity vy0 in m/s (-250 to 250)' },
    radiusM: { type: Type.NUMBER, description: 'Sphere radius in meters (0.005 to 5)' },
    dragCoeff: { type: Type.NUMBER, description: 'Aerodynamic drag coefficient Cd (0.05 to 2.5)' },
  },
};

const PROPOSED_EXPERIMENT_SCHEMA: Schema = {
  type: Type.OBJECT,
  nullable: true,
  description:
    'Supply the experiment for CREATE_EXPERIMENT or just the changed fields for UPDATE_EXPERIMENT. Use null for other actions.',
  properties: {
    familyId: {
      type: Type.STRING,
      enum: ['projectile_motion', 'comparative_free_fall', 'inclined_plane'],
    },
    title: { type: Type.STRING, description: 'Optional title, at most 120 characters; omit unless needed.' },
    params: {
      type: Type.OBJECT,
      properties: {
        gravityMpS2: {
          type: Type.NUMBER,
          description: 'Downward gravitational acceleration magnitude g in m/s^2 (0.1 to 100)',
        },
        groundHeightM: {
          type: Type.NUMBER,
          description: 'Horizontal ground plane elevation in meters (-50 to 500)',
        },
        dragRegime: {
          type: Type.STRING,
          enum: ['vacuum', 'quadratic_air_drag'],
        },
        airDensityKgM3: {
          type: Type.NUMBER,
          description: 'Fluid/air density rho in kg/m^3 (0 to 20, Earth sea level = 1.225)',
        },
        objects: {
          type: Type.ARRAY,
          items: PROPOSED_OBJECT_SCHEMA,
          description:
            '1-4 bodies for projectile_motion, or 2-4 bodies for comparative_free_fall.',
        },
        inclineAngleDeg: { type: Type.NUMBER },
        rampLengthM: { type: Type.NUMBER },
        massKg: { type: Type.NUMBER },
        staticFrictionCoeff: { type: Type.NUMBER },
        kineticFrictionCoeff: { type: Type.NUMBER },
        initialSpeedAlongRampMpS: { type: Type.NUMBER },
      },
    },
  },
};

const VISUALIZATION_PATCH_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Allowlisted visualization toggles, playback speed, or active scientific plot.',
  properties: {
    showVelocityVectors: { type: Type.BOOLEAN },
    showAccelerationVectors: { type: Type.BOOLEAN },
    showForceVectors: { type: Type.BOOLEAN },
    showVectorComponents: { type: Type.BOOLEAN },
    showTrajectoryTrail: { type: Type.BOOLEAN },
    showGrid: { type: Type.BOOLEAN },
    playbackRate: { type: Type.NUMBER, description: 'Playback speed multiplier (0.1 to 4)' },
    activeGraph: {
      type: Type.STRING,
      enum: [
        'height_vs_time',
        'vertical_velocity_vs_time',
        'speed_vs_time',
        'energy_vs_time',
      ],
    },
  },
};

const UNSUPPORTED_SIMULATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  description:
    'Required when actionType is UNSUPPORTED_SIMULATION because the requested physics lies outside implemented models.',
  properties: {
    requestedTopic: { type: Type.STRING },
    reason: { type: Type.STRING },
    closestSupportedFamilyId: {
      type: Type.STRING,
      enum: ['projectile_motion', 'comparative_free_fall', 'inclined_plane'],
    },
  },
  required: ['requestedTopic', 'reason'],
};

/**
 * Primary Gemini JSON schema supporting all 7 allowlisted ThoughtLab actions plus voice transcript.
 */
export const GEMINI_PRIMARY_TURN_SCHEMA: Schema = {
  type: Type.OBJECT,
  propertyOrdering: ['actionType', 'proposedExperiment', 'recognizedTranscript', 'explanation', 'suggestedPrompts'],
  properties: {
    actionType: {
      type: Type.STRING,
      enum: [
        'CREATE_EXPERIMENT',
        'UPDATE_EXPERIMENT',
        'EXPLAIN',
        'SET_VISUALIZATION',
        'SEEK_TIME',
        'CLARIFY',
        'UNSUPPORTED_SIMULATION',
      ],
    },
    recognizedTranscript: {
      type: Type.STRING,
      description: 'Verbatim speech transcript when audio input is provided.',
    },
    explanation: {
      type: Type.STRING,
      description:
        'Clear, intuition-building scientific explanation grounded strictly in SI measurements.',
    },
    keyInsight: {
      type: Type.STRING,
      description: 'One-sentence physical takeaway highlighting the core invariant or scaling law.',
    },
    suggestedPrompts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 4 concise follow-up experiments or questions.',
    },
    resetPlayback: {
      type: Type.BOOLEAN,
      description: 'Whether playback should reset to t = 0 s on CREATE_EXPERIMENT or UPDATE_EXPERIMENT.',
    },
    proposedExperiment: PROPOSED_EXPERIMENT_SCHEMA,
    visualizationPatch: VISUALIZATION_PATCH_SCHEMA,
    seekTimeSec: {
      type: Type.NUMBER,
      description: 'Target simulation timestamp in seconds (>= 0) when actionType is SEEK_TIME.',
    },
    autoPlay: {
      type: Type.BOOLEAN,
      description: 'Optional playback state when actionType is SEEK_TIME.',
    },
    clarifyingQuestion: {
      type: Type.STRING,
      description: 'Focused question to disambiguate user intent when actionType is CLARIFY.',
    },
    unsupportedSimulation: UNSUPPORTED_SIMULATION_SCHEMA,
  },
  required: ['actionType', 'proposedExperiment', 'explanation', 'suggestedPrompts'],
};

/**
 * Bounded second-pass grounding schema used after server-side authoritative physics recomputation
 * on CREATE_EXPERIMENT and UPDATE_EXPERIMENT (`maxOutputTokens <= 700`).
 */
export const GEMINI_GROUNDING_TURN_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    explanation: {
      type: Type.STRING,
      description:
        'Grounded explanation whose numerical claims match the exact server-computed SI measurements.',
    },
    keyInsight: {
      type: Type.STRING,
      description: 'Concise physical takeaway grounded in the computed simulation results.',
    },
    suggestedPrompts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 4 follow-up discovery questions or parameter tweaks.',
    },
  },
  required: ['explanation', 'keyInsight', 'suggestedPrompts'],
};
