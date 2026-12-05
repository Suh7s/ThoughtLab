import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadServerConfig, parseDotEnvContent } from '../../src/server/config.js';
import {
  isAlreadyRiffWav,
  normalizeSynthesizedAudio,
  validateIncomingAudioBase64,
  wrapPcm16LeToWav,
} from '../../src/server/services/audioWav.js';

describe('Server Config & .env Loader', () => {
  it('parses .env lines safely including comments, export prefix, and quotes', () => {
    const raw = [
      '# Comment line',
      'PORT=9090 # inline comment',
      'export GEMINI_MODEL="gemini-2.5-flash"',
      "GEMINI_TTS_MODEL='gemini-2.5-flash-preview-tts'",
      'INVALID KEY=ignored',
      'GOOGLE_API_KEY=google-fallback-secret',
    ].join('\n');

    const parsed = parseDotEnvContent(raw);
    expect(parsed).toEqual({
      PORT: '9090',
      GEMINI_MODEL: 'gemini-2.5-flash',
      GEMINI_TTS_MODEL: 'gemini-2.5-flash-preview-tts',
      GOOGLE_API_KEY: 'google-fallback-secret',
    });
  });

  it('loads .env file with GOOGLE_API_KEY fallback without overriding explicit env vars', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thoughtlab-env-test-'));
    const envFilePath = path.join(tmpDir, '.env');
    try {
      fs.writeFileSync(
        envFilePath,
        [
          'GOOGLE_API_KEY=from-dotenv-google-key',
          'PORT=8181',
          'GROUNDING_MAX_OUTPUT_TOKENS=680',
        ].join('\n'),
        'utf8',
      );

      const fromDotEnv = loadServerConfig(
        { NODE_ENV: 'test', PORT: '8282' },
        { dotEnvPath: envFilePath },
      );
      expect(fromDotEnv.geminiApiKey).toBe('from-dotenv-google-key');
      // Explicit env takes precedence over .env file
      expect(fromDotEnv.port).toBe(8282);
      expect(fromDotEnv.groundingMaxOutputTokens).toBe(680);

      // GEMINI_API_KEY takes precedence over GOOGLE_API_KEY
      const primaryWins = loadServerConfig(
        { GEMINI_API_KEY: 'primary-gemini-key' },
        { dotEnvPath: envFilePath },
      );
      expect(primaryWins.geminiApiKey).toBe('primary-gemini-key');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces Gemini-family model allowlist and grounding token cap <= 700', () => {
    const cfg = loadServerConfig(
      {
        NODE_ENV: 'production',
        GEMINI_MODEL: 'non-approved-model-xyz',
        GEMINI_TTS_MODEL: 'external-tts-v1',
        GROUNDING_MAX_OUTPUT_TOKENS: '9999',
        PORT: '999999',
      },
      { dotEnvPath: false },
    );

    expect(cfg.geminiModel).toBe('gemini-2.5-flash');
    expect(cfg.geminiTtsModel).toBe('gemini-2.5-flash-preview-tts');
    // Out-of-bounds grounding tokens fall back to 650 (<= 700)
    expect(cfg.groundingMaxOutputTokens).toBeLessThanOrEqual(700);
    expect(cfg.port).toBe(8080);
  });
});

describe('PCM-to-WAV Framing & Incoming Audio Validation', () => {
  it('wraps raw 16-bit PCM (audio/L16;codec=pcm;rate=24000) into a valid RIFF WAVE payload', () => {
    const rawSamples = Buffer.alloc(160);
    for (let i = 0; i < rawSamples.byteLength; i += 2) {
      rawSamples.writeInt16LE((i * 123) % 16000, i);
    }

    const normalized = normalizeSynthesizedAudio(
      rawSamples.toString('base64'),
      'audio/L16;codec=pcm;rate=24000',
    );
    expect(normalized).not.toBeNull();
    expect(normalized?.mimeType).toBe('audio/wav');

    const wavBytes = Buffer.from(normalized!.audioBase64, 'base64');
    expect(isAlreadyRiffWav(wavBytes)).toBe(true);
    expect(wavBytes.byteLength).toBe(44 + rawSamples.byteLength);
    expect(wavBytes.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wavBytes.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wavBytes.toString('ascii', 12, 16)).toBe('fmt ');
    expect(wavBytes.readUInt16LE(20)).toBe(1); // Linear PCM
    expect(wavBytes.readUInt16LE(22)).toBe(1); // Mono
    expect(wavBytes.readUInt32LE(24)).toBe(24_000); // 24 kHz sample rate
    expect(wavBytes.readUInt16LE(34)).toBe(16); // 16 bits/sample
    expect(wavBytes.toString('ascii', 36, 40)).toBe('data');
    expect(wavBytes.readUInt32LE(40)).toBe(rawSamples.byteLength);
    expect(wavBytes.subarray(44).equals(rawSamples)).toBe(true);
  });

  it('passes through already-framed RIFF WAV buffers without double-wrapping', () => {
    const pcm = Buffer.alloc(64, 7);
    const wav = wrapPcm16LeToWav(pcm, 24_000, 1);
    const normalized = normalizeSynthesizedAudio(wav.toString('base64'), 'audio/wav');
    expect(normalized?.mimeType).toBe('audio/wav');
    const decoded = Buffer.from(normalized!.audioBase64, 'base64');
    expect(decoded.byteLength).toBe(wav.byteLength);
  });

  it('validates incoming base64 audio padding and size bounds', () => {
    const valid = Buffer.alloc(48, 0x2a).toString('base64');
    expect(validateIncomingAudioBase64(valid)).toEqual({ ok: true, cleanBase64: valid });
    expect(validateIncomingAudioBase64('abc').ok).toBe(false);
    expect(validateIncomingAudioBase64('not-valid-base64!!!').ok).toBe(false);
  });
});
