/**
 * Audio normalization and RIFF/WAVE framing utilities.
 *
 * Gemini TTS (`gemini-2.5-flash-preview-tts`) returns signed 16-bit little-endian PCM
 * (`audio/L16;codec=pcm;rate=24000`). Wrapping raw PCM into a standard 44-byte RIFF/WAVE
 * container allows native playback in HTMLAudioElement across Chrome, Safari, and Firefox
 * without custom WebAudio decoding on the client.
 */

const WAV_HEADER_BYTES = 44;
const DEFAULT_PCM_SAMPLE_RATE_HZ = 24_000;
const DEFAULT_PCM_CHANNELS = 1;
const BITS_PER_SAMPLE_16 = 16;

export interface NormalizedAudioPayload {
  readonly audioBase64: string;
  readonly mimeType: string;
}

export function isAlreadyRiffWav(buffer: Buffer): boolean {
  if (buffer.byteLength < WAV_HEADER_BYTES) {
    return false;
  }
  return (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WAVE'
  );
}

export function parseSampleRateFromMime(mimeType: string | undefined): number {
  if (!mimeType) {
    return DEFAULT_PCM_SAMPLE_RATE_HZ;
  }
  const rateMatch = mimeType.match(/(?:rate|samplerate)\s*=\s*(\d+)/i);
  if (!rateMatch?.[1]) {
    return DEFAULT_PCM_SAMPLE_RATE_HZ;
  }
  const parsed = Number.parseInt(rateMatch[1], 10);
  if (!Number.isInteger(parsed) || parsed < 8_000 || parsed > 96_000) {
    return DEFAULT_PCM_SAMPLE_RATE_HZ;
  }
  return parsed;
}

export function parseChannelCountFromMime(mimeType: string | undefined): number {
  if (!mimeType) {
    return DEFAULT_PCM_CHANNELS;
  }
  const channelMatch = mimeType.match(/channels\s*=\s*(\d+)/i);
  if (!channelMatch?.[1]) {
    return DEFAULT_PCM_CHANNELS;
  }
  const parsed = Number.parseInt(channelMatch[1], 10);
  if (parsed === 1 || parsed === 2) {
    return parsed;
  }
  return DEFAULT_PCM_CHANNELS;
}

/**
 * Wraps raw 16-bit signed little-endian PCM bytes in a canonical 44-byte RIFF/WAVE header.
 */
export function wrapPcm16LeToWav(
  pcmBuffer: Buffer,
  sampleRateHz = DEFAULT_PCM_SAMPLE_RATE_HZ,
  numChannels = DEFAULT_PCM_CHANNELS,
): Buffer {
  const bytesPerSample = BITS_PER_SAMPLE_16 / 8;
  const frameSize = numChannels * bytesPerSample;
  const alignedDataLength = pcmBuffer.byteLength - (pcmBuffer.byteLength % frameSize);
  const dataSlice =
    alignedDataLength === pcmBuffer.byteLength
      ? pcmBuffer
      : pcmBuffer.subarray(0, alignedDataLength);

  const header = Buffer.alloc(WAV_HEADER_BYTES);
  const byteRate = sampleRateHz * frameSize;

  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + dataSlice.byteLength, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16); // Linear PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRateHz, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(frameSize, 32); // BlockAlign
  header.writeUInt16LE(BITS_PER_SAMPLE_16, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(dataSlice.byteLength, 40);

  return Buffer.concat([header, dataSlice]);
}

/**
 * Normalizes Gemini inline audio output into a browser-playable payload (`audio/wav` for PCM).
 * Returns `null` if the base64 payload is empty or invalid.
 */
export function normalizeSynthesizedAudio(
  rawBase64: string,
  rawMimeType?: string,
): NormalizedAudioPayload | null {
  const compactBase64 = rawBase64.replace(/\s+/g, '');
  if (!compactBase64 || !/^[A-Za-z0-9+/=]+$/.test(compactBase64)) {
    return null;
  }

  const audioBytes = Buffer.from(compactBase64, 'base64');
  if (audioBytes.byteLength < 4) {
    return null;
  }

  const lowerMime = (rawMimeType ?? '').trim().toLowerCase();

  if (isAlreadyRiffWav(audioBytes)) {
    return {
      audioBase64: audioBytes.toString('base64'),
      mimeType: 'audio/wav',
    };
  }

  if (
    lowerMime.startsWith('audio/mpeg') ||
    lowerMime.startsWith('audio/mp3') ||
    lowerMime.startsWith('audio/ogg') ||
    lowerMime.startsWith('audio/webm') ||
    lowerMime.startsWith('audio/mp4')
  ) {
    return {
      audioBase64: audioBytes.toString('base64'),
      mimeType: lowerMime.split(';')[0] ?? 'audio/mpeg',
    };
  }

  // Raw PCM (`audio/L16;codec=pcm;rate=24000`, `audio/pcm`, or unspecified raw TTS stream)
  const sampleRateHz = parseSampleRateFromMime(rawMimeType);
  const channels = parseChannelCountFromMime(rawMimeType);
  const wavBytes = wrapPcm16LeToWav(audioBytes, sampleRateHz, channels);
  if (wavBytes.byteLength <= WAV_HEADER_BYTES) {
    return null;
  }

  return {
    audioBase64: wavBytes.toString('base64'),
    mimeType: 'audio/wav',
  };
}

/**
 * Validates and normalizes incoming base64 user audio without retaining buffers or logging.
 */
export function validateIncomingAudioBase64(
  rawBase64: string,
  maxDecodedBytes = 2_800_000,
): { readonly ok: true; readonly cleanBase64: string } | { readonly ok: false; readonly reason: string } {
  const cleanBase64 = rawBase64.replace(/\s+/g, '');
  if (cleanBase64.length < 16) {
    return { ok: false, reason: 'Audio clip is too short or empty.' };
  }
  if (cleanBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return { ok: false, reason: 'Malformed base64 audio encoding.' };
  }
  const estimatedBytes =
    Math.floor((cleanBase64.length * 3) / 4) -
    (cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0);
  if (estimatedBytes < 12) {
    return { ok: false, reason: 'Decoded audio clip is empty.' };
  }
  if (estimatedBytes > maxDecodedBytes) {
    return { ok: false, reason: 'Audio clip exceeds maximum allowed duration/size.' };
  }
  return { ok: true, cleanBase64 };
}
