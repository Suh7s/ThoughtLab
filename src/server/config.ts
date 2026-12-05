export interface ServerConfig {
  readonly port: number;
  readonly host: string;
  readonly nodeEnv: string;
  readonly isProduction: boolean;
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string;
  readonly geminiTtsModel: string;
  readonly rateLimitWindowMs: number;
  readonly rateLimitMaxRequests: number;
  readonly maxConcurrentAiRequests: number;
  readonly maxOutputTokens: number;
  readonly upstreamTimeoutMs: number;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return fallback;
  }
  return parsed;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const rawKey = env.GEMINI_API_KEY?.trim();

  return {
    port: parsePort(env.PORT, 8080),
    host: '0.0.0.0',
    nodeEnv,
    isProduction: nodeEnv === 'production',
    geminiApiKey: rawKey && rawKey.length > 0 ? rawKey : undefined,
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    geminiTtsModel: env.GEMINI_TTS_MODEL?.trim() || 'gemini-2.5-flash-preview-tts',
    rateLimitWindowMs: 60_000,
    rateLimitMaxRequests: 30,
    maxConcurrentAiRequests: 8,
    maxOutputTokens: 1024,
    upstreamTimeoutMs: 25_000,
  };
}
