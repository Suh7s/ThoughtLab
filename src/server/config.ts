import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ServerConfig {
  readonly port: number;
  readonly host: string;
  readonly nodeEnv: string;
  readonly isProduction: boolean;
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string;
  readonly geminiTtsModel: string;
  readonly geminiTtsVoice: string;
  readonly rateLimitWindowMs: number;
  readonly rateLimitMaxRequests: number;
  readonly maxConcurrentAiRequests: number;
  readonly maxOutputTokens: number;
  readonly groundingMaxOutputTokens: number;
  readonly upstreamTimeoutMs: number;
}

export interface LoadServerConfigOptions {
  /** Optional path to a `.env` file to merge under `env`, or `false` to skip file lookup. */
  readonly dotEnvPath?: string | false;
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_GEMINI_TTS_MODEL = 'gemini-2.5-flash-preview-tts';
const DEFAULT_GEMINI_TTS_VOICE = 'Kore';
const GEMINI_MODEL_PATTERN = /^gemini-[a-z0-9._-]+$/i;
const SAFE_VOICE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveDefaultDotEnvPath(): string {
  // Supports both source layout (`src/server/config.ts`) and compiled layout (`dist/server/server/config.js`)
  const candidateFromSrc = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(candidateFromSrc)) {
    return candidateFromSrc;
  }
  const candidateFromDist = path.resolve(__dirname, '../../../.env');
  if (fs.existsSync(candidateFromDist)) {
    return candidateFromDist;
  }
  return path.resolve(process.cwd(), '.env');
}

/**
 * Pure, silent `.env` line parser that never logs or prints secret values.
 */
export function parseDotEnvContent(rawContent: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  const lines = rawContent.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;

    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    } else {
      const inlineCommentIdx = value.indexOf(' #');
      if (inlineCommentIdx >= 0) {
        value = value.slice(0, inlineCommentIdx).trim();
      }
    }

    parsed[key] = value;
  }

  return parsed;
}

export function readDotEnvFile(filePath: string): Record<string, string> {
  try {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 128 * 1024) {
      return {};
    }
    const content = fs.readFileSync(filePath, 'utf8');
    return parseDotEnvContent(content);
  } catch {
    return {};
  }
}

let workspaceEnvHydrated = false;

function hydrateProcessEnvOnce(): void {
  if (workspaceEnvHydrated) {
    return;
  }
  workspaceEnvHydrated = true;

  const dotEnvPath = resolveDefaultDotEnvPath();
  const fileValues = readDotEnvFile(dotEnvPath);
  for (const [key, value] of Object.entries(fileValues)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

hydrateProcessEnvOnce();

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

function parseGeminiModel(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || !GEMINI_MODEL_PATTERN.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function loadServerConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: LoadServerConfigOptions = {},
): ServerConfig {
  let effectiveEnv: NodeJS.ProcessEnv = env;

  if (options.dotEnvPath) {
    const fromFile = readDotEnvFile(options.dotEnvPath);
    effectiveEnv = { ...fromFile, ...env };
  } else if (env === process.env && options.dotEnvPath !== false) {
    hydrateProcessEnvOnce();
    effectiveEnv = process.env;
  }

  const nodeEnv = effectiveEnv.NODE_ENV?.trim() || 'development';
  const primaryKey = effectiveEnv.GEMINI_API_KEY?.trim();
  const fallbackKey = effectiveEnv.GOOGLE_API_KEY?.trim();
  const resolvedKey =
    primaryKey && primaryKey.length > 0
      ? primaryKey
      : effectiveEnv.GEMINI_API_KEY === undefined && fallbackKey && fallbackKey.length > 0
        ? fallbackKey
        : primaryKey && primaryKey.length > 0
          ? primaryKey
          : fallbackKey && fallbackKey.length > 0 && !('GEMINI_API_KEY' in effectiveEnv)
            ? fallbackKey
            : undefined;

  // Allow GOOGLE_API_KEY fallback whenever GEMINI_API_KEY is unset or blank, unless GEMINI_API_KEY
  // was explicitly passed as '' with no GOOGLE_API_KEY.
  const finalApiKey =
    primaryKey && primaryKey.length > 0
      ? primaryKey
      : fallbackKey && fallbackKey.length > 0
        ? fallbackKey
        : undefined;
  void resolvedKey;

  const rawVoice = effectiveEnv.GEMINI_TTS_VOICE?.trim();
  const geminiTtsVoice =
    rawVoice && SAFE_VOICE_PATTERN.test(rawVoice) ? rawVoice : DEFAULT_GEMINI_TTS_VOICE;

  return {
    port: parseBoundedInt(effectiveEnv.PORT, 8080, 1, 65535),
    host: '0.0.0.0',
    nodeEnv,
    isProduction: nodeEnv === 'production',
    geminiApiKey: finalApiKey,
    geminiModel: parseGeminiModel(effectiveEnv.GEMINI_MODEL, DEFAULT_GEMINI_MODEL),
    geminiTtsModel: parseGeminiModel(effectiveEnv.GEMINI_TTS_MODEL, DEFAULT_GEMINI_TTS_MODEL),
    geminiTtsVoice,
    rateLimitWindowMs: parseBoundedInt(effectiveEnv.RATE_LIMIT_WINDOW_MS, 60_000, 1_000, 3_600_000),
    rateLimitMaxRequests: parseBoundedInt(effectiveEnv.RATE_LIMIT_MAX_REQUESTS, 30, 1, 10_000),
    maxConcurrentAiRequests: parseBoundedInt(
      effectiveEnv.MAX_CONCURRENT_AI_REQUESTS,
      8,
      1,
      100,
    ),
    maxOutputTokens: parseBoundedInt(effectiveEnv.MAX_OUTPUT_TOKENS, 1024, 128, 4096),
    groundingMaxOutputTokens: parseBoundedInt(
      effectiveEnv.GROUNDING_MAX_OUTPUT_TOKENS,
      650,
      128,
      700,
    ),
    upstreamTimeoutMs: parseBoundedInt(effectiveEnv.UPSTREAM_TIMEOUT_MS, 25_000, 500, 120_000),
  };
}
