import type { SpeechSynthesisResponse } from '../../shared/index.js';
import type { ServerConfig } from '../config.js';
import { normalizeSynthesizedAudio, type NormalizedAudioPayload } from './audioWav.js';
import { Modality, type GenAIModelsClient } from './genaiClient.js';

const MAX_TTS_CHARACTERS = 950;

/**
 * Strips heavy markdown/LaTeX delimiters so TTS reads formulas naturally.
 */
export function prepareTextForSpeech(rawText: string): string {
  return rawText
    .replace(/\$\$(.*?)\$\$/gs, '$1')
    .replace(/\$(.*?)\$/g, '$1')
    .replace(/\\vec\{([^}]+)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
    .replace(/[`*_#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TTS_CHARACTERS);
}

export async function synthesizeGeminiSpeech(options: {
  readonly genaiClient: GenAIModelsClient | undefined;
  readonly config: ServerConfig;
  readonly text: string;
  readonly abortSignal: AbortSignal;
}): Promise<NormalizedAudioPayload | null> {
  const { genaiClient, config, text, abortSignal } = options;
  if (!genaiClient) {
    return null;
  }

  const spokenText = prepareTextForSpeech(text);
  if (!spokenText) {
    return null;
  }

  try {
    const response = await genaiClient.generateContent({
      model: config.geminiTtsModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Read this physics explanation clearly, calmly, and naturally: ${spokenText}`,
            },
          ],
        },
      ],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: config.geminiTtsVoice,
            },
          },
        },
        abortSignal,
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      const inlineData = part.inlineData;
      if (inlineData?.data) {
        const normalized = normalizeSynthesizedAudio(inlineData.data, inlineData.mimeType);
        if (normalized) {
          return normalized;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function handleSpeechSynthesisRequest(options: {
  readonly requestId: string;
  readonly text: string;
  readonly genaiClient: GenAIModelsClient | undefined;
  readonly config: ServerConfig;
  readonly abortSignal: AbortSignal;
}): Promise<SpeechSynthesisResponse> {
  const audio = await synthesizeGeminiSpeech({
    genaiClient: options.genaiClient,
    config: options.config,
    text: options.text,
    abortSignal: options.abortSignal,
  });

  if (!audio) {
    return {
      requestId: options.requestId,
      available: false,
      fallbackToBrowserSpeech: true,
    };
  }

  return {
    requestId: options.requestId,
    available: true,
    audioBase64: audio.audioBase64,
    mimeType: audio.mimeType,
    fallbackToBrowserSpeech: false,
  };
}
