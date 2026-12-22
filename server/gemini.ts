import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini transcription and TTS
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.length > 10 && key !== 'MY_GEMINI_API_KEY');
}

function assertGeminiKey(): void {
  if (!isGeminiConfigured()) {
    throw new Error('AI processing key is not configured. Check Settings -> Secrets for GEMINI_API_KEY.');
  }
}

export async function transcribeAudioFile(audioPath: string): Promise<string> {
  assertGeminiKey();
  if (!fs.existsSync(audioPath)) {
    return '';
  }
  const stat = fs.statSync(audioPath);
  if (stat.size < 1024) {
    return '';
  }
  // Keep inline audio comfortably under request payload limits (~12MB max)
  if (stat.size > 12 * 1024 * 1024) {
    throw new Error('Extracted audio exceeds the inline transcription size limit.');
  }
  const base64Audio = fs.readFileSync(audioPath).toString('base64');
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: 'audio/mp3',
      },
      {
        type: 'text',
        text: 'Transcribe the spoken words accurately. Label speaker turns as Speaker 1, Speaker 2 if multiple voices are heard. Note "[background music]" or "[sound effect]" briefly where audible. If there is no speech, reply "No spoken dialogue detected."',
      },
    ],
    store: false,
  });
  return (interaction.output_text || '').trim();
}

export interface VideoAnalysisResult {
  topic: string;
  summary: string;
  structureNotes: string;
  detectedObjects: string[];
  copyrightFlags: Array<{
    category: 'music' | 'visual' | 'voice_rights' | 'source_ownership';
    severity: 'low' | 'medium' | 'high';
    reason: string;
    recommendation: string;
  }>;
  complianceStatus: 'pending' | 'review_needed' | 'cleared';
  scenesDetected: Array<{ timestamp: string; description: string }>;
}

export async function analyzeVideoContent(params: {
  title: string;
  durationSec: number;
  width: number;
  height: number;
  transcript: string;
  framePaths: string[];
}): Promise<VideoAnalysisResult> {
  assertGeminiKey();

  const contentBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  for (const fp of params.framePaths.slice(0, 4)) {
    if (fs.existsSync(fp)) {
      const data = fs.readFileSync(fp).toString('base64');
      contentBlocks.push({ type: 'image', mime_type: 'image/jpeg', data });
    }
  }

  contentBlocks.push({
    type: 'text',
    text: [
      `Analyze this uploaded source video for Zacma AI Video Studio.`,
      `Title: "${params.title}"`,
      `Technical info: ${params.width}x${params.height}, ${params.durationSec.toFixed(1)} seconds.`,
      `Transcript:\n${params.transcript || 'No spoken dialogue detected.'}`,
      ``,
      `Identify the core educational/factual message, topic, visual objects seen in the keyframes, scene structure, and any potential copyright or licensing items that the creator should review (for example audible background music, logos, stock clips, or third-party footage). Never guarantee the video is copyright-free; instead give concrete licensing recommendations.`,
    ].join('\n'),
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: contentBlocks,
    system_instruction:
      'You are a senior video producer and copyright compliance reviewer for Zacma Technology Group. Return concise, practical, accurate JSON matching the requested schema.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          summary: { type: 'string' },
          structureNotes: { type: 'string' },
          detectedObjects: { type: 'array', items: { type: 'string' } },
          scenesDetected: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                timestamp: { type: 'string' },
                description: { type: 'string' },
              },
              required: ['timestamp', 'description'],
            },
          },
          copyrightFlags: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                category: {
                  type: 'string',
                  enum: ['music', 'visual', 'voice_rights', 'source_ownership'],
                },
                severity: { type: 'string', enum: ['low', 'medium', 'high'] },
                reason: { type: 'string' },
                recommendation: { type: 'string' },
              },
              required: ['category', 'severity', 'reason', 'recommendation'],
            },
          },
          complianceStatus: {
            type: 'string',
            enum: ['review_needed', 'cleared'],
          },
        },
        required: [
          'topic',
          'summary',
          'structureNotes',
          'detectedObjects',
          'scenesDetected',
          'copyrightFlags',
          'complianceStatus',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('AI analysis returned an empty response.');
  }
  const parsed = JSON.parse(raw) as VideoAnalysisResult;
  return {
    topic: parsed.topic || 'General Video Topic',
    summary: parsed.summary || '',
    structureNotes: parsed.structureNotes || '',
    detectedObjects: Array.isArray(parsed.detectedObjects) ? parsed.detectedObjects.slice(0, 20) : [],
    scenesDetected: Array.isArray(parsed.scenesDetected) ? parsed.scenesDetected.slice(0, 12) : [],
    copyrightFlags: Array.isArray(parsed.copyrightFlags) ? parsed.copyrightFlags.slice(0, 10) : [],
    complianceStatus: parsed.complianceStatus === 'cleared' ? 'cleared' : 'review_needed',
  };
}

export interface StoryboardScene {
  sceneNumber: number;
  durationSec: number;
  visualKey: string;
  headline: string;
  narrationLine: string;
  transition: string;
  animationNote: string;
}

export interface RegenerationPackage {
  creativeConcept: string;
  rewrittenScript: string;
  storyboard: StoryboardScene[];
  socialTitle: string;
  socialCaption: string;
  hashtags: string[];
}

export async function generateCreativePackage(params: {
  title: string;
  topic: string;
  summary: string;
  transcript: string;
  style: string;
  aspectRatio: string;
  targetDuration: number;
  language: string;
  creativePrompt: string;
  availableVisualKeys: string[];
}): Promise<RegenerationPackage> {
  assertGeminiKey();

  const sceneCount = params.targetDuration <= 20 ? 3 : params.targetDuration <= 45 ? 4 : params.targetDuration <= 75 ? 5 : 6;
  const visualKeysStr = params.availableVisualKeys.join(', ');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      `Create a completely original regenerated video concept, narration script, storyboard, and social media publishing kit.`,
      `Keep the factual/educational value of the source material, while rewriting narration and replacing structure/visuals with fresh original storytelling. Do not propose copyright evasion techniques (no mirroring, pitch shifting, speed distortion, or disguised copying).`,
      ``,
      `Project Title: ${params.title}`,
      `Source Topic: ${params.topic}`,
      `Source Summary: ${params.summary}`,
      `Source Transcript Excerpt:\n${(params.transcript || '').slice(0, 2500)}`,
      `Target Style: ${params.style}`,
      `Aspect Ratio: ${params.aspectRatio}`,
      `Target Duration: ${params.targetDuration} seconds (${sceneCount} scenes totaling roughly ${params.targetDuration} seconds)`,
      `Output Language: ${params.language}`,
      `Custom User Direction: ${params.creativePrompt || 'Clean, engaging, modern editorial storytelling.'}`,
      `Available licensed visual keys for visualKey field: ${visualKeysStr}`,
      `Assign each scene the single most fitting visualKey from that exact list.`,
      `Keep each scene headline concise (3-6 words) so it looks crisp on screen. Keep total narration word count comfortable for ${params.targetDuration} seconds (~${Math.round(params.targetDuration * 2.2)} words total).`,
    ].join('\n'),
    system_instruction:
      'You are an executive creative director at Zacma AI Video Studio. Write compelling, original, brand-safe scripts and tight visual storyboards in the requested JSON format.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          creativeConcept: { type: 'string' },
          rewrittenScript: { type: 'string' },
          storyboard: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sceneNumber: { type: 'integer' },
                durationSec: { type: 'number' },
                visualKey: { type: 'string' },
                headline: { type: 'string' },
                narrationLine: { type: 'string' },
                transition: { type: 'string' },
                animationNote: { type: 'string' },
              },
              required: [
                'sceneNumber',
                'durationSec',
                'visualKey',
                'headline',
                'narrationLine',
                'transition',
                'animationNote',
              ],
            },
          },
          socialTitle: { type: 'string' },
          socialCaption: { type: 'string' },
          hashtags: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'creativeConcept',
          'rewrittenScript',
          'storyboard',
          'socialTitle',
          'socialCaption',
          'hashtags',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Creative generation returned an empty response.');
  }
  const parsed = JSON.parse(raw) as RegenerationPackage;
  const fallbackKey = params.availableVisualKeys[0] || 'hero_studio';
  const storyboard = (Array.isArray(parsed.storyboard) ? parsed.storyboard : []).slice(0, 12).map((s, idx) => ({
    sceneNumber: idx + 1,
    durationSec: Math.max(3, Math.min(30, Number(s.durationSec) || Math.round(params.targetDuration / sceneCount))),
    visualKey: params.availableVisualKeys.includes(s.visualKey) ? s.visualKey : fallbackKey,
    headline: String(s.headline || `Scene ${idx + 1}`).slice(0, 64),
    narrationLine: String(s.narrationLine || '').slice(0, 500),
    transition: String(s.transition || 'crossfade').slice(0, 40),
    animationNote: String(s.animationNote || 'Subtle Ken Burns drift').slice(0, 120),
  }));

  return {
    creativeConcept: String(parsed.creativeConcept || '').slice(0, 1800),
    rewrittenScript: String(parsed.rewrittenScript || '').slice(0, 5500),
    storyboard,
    socialTitle: String(parsed.socialTitle || params.title).slice(0, 180),
    socialCaption: String(parsed.socialCaption || '').slice(0, 1800),
    hashtags: (Array.isArray(parsed.hashtags) ? parsed.hashtags : [])
      .slice(0, 15)
      .map((h) => (String(h).startsWith('#') ? String(h) : `#${String(h).replace(/\s+/g, '')}`)),
  };
}

export async function generateVoiceoverWav(params: {
  text: string;
  voiceName: string;
  accentStyle: string;
  language: string;
}): Promise<Buffer> {
  assertGeminiKey();
  const safeVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(params.voiceName)
    ? params.voiceName
    : 'Kore';
  const cleanText = params.text.trim().slice(0, 3500);
  if (!cleanText) {
    throw new Error('Add narration script text before generating a voiceover.');
  }

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: params.accentStyle || 'Clear, warm, professional video narrator',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: params.language || 'en-US',
          voice: safeVoice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Voiceover synthesis returned no audio data.');
  }
  return Buffer.from(audio.data, 'base64');
}
