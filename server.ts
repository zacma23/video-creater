import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import { createRateLimiter, requireAuth } from './server/auth.ts';
import type { AuthenticatedRequest } from './server/auth.ts';
import {
  cleanupOldTempUploads,
  ensureProjectDirs,
  getStudioVisualPath,
  isValidSafeId,
  resolveSafePath,
  signMediaToken,
  STORAGE_ROOT,
  STUDIO_VISUAL_CATALOG,
  TEMP_ROOT,
  verifyMediaToken,
} from './server/config.ts';
import {
  extractAnalysisFrames,
  extractAudioMp3,
  extractThumbnail,
  generateSrtFile,
  generateSynthesizedMusic,
  probeVideo,
  renderRegeneratedVideo,
} from './server/ffmpeg.ts';
import {
  analyzeVideoContent,
  generateCreativePackage,
  generateVoiceoverWav,
  isGeminiConfigured,
  transcribeAudioFile,
} from './server/gemini.ts';
import type { StoryboardScene } from './server/gemini.ts';
import { createJob, getJobForUser, updateJob } from './server/jobs.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Periodic cleanup of stale temporary upload chunks
setInterval(() => cleanupOldTempUploads(), 30 * 60 * 1000).unref();

const ALLOWED_VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.avi']);
const ALLOWED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.webm', '.ogg']);
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024; // 250MB safety limit per file in container

const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 }, // 12MB max per chunk
});

const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB max per logo/voice/visual asset
});

const aiLimiter = createRateLimiter(25, 60_000);
const uploadLimiter = createRateLimiter(120, 60_000);

function findFirstMatchingFile(dir: string, exts: Set<string>): string | null {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const ext = path.extname(f).toLowerCase();
    if (exts.has(ext)) {
      return resolveSafePath(dir, f);
    }
  }
  return null;
}

function buildMediaLinks(ownerId: string, projectId: string) {
  const { sourceDir, assetsDir, outputDir, framesDir } = ensureProjectDirs(ownerId, projectId);
  const sourceVideo = findFirstMatchingFile(sourceDir, ALLOWED_VIDEO_EXT);
  const outputVideo = resolveSafePath(outputDir, 'regenerated.mp4');
  const outputSrt = resolveSafePath(outputDir, 'captions.srt');
  const outputThumb = resolveSafePath(outputDir, 'thumbnail.jpg');
  const sourceThumb = resolveSafePath(framesDir, 'source_thumb.jpg');
  const voiceWav = resolveSafePath(assetsDir, 'voiceover.wav');
  const customVoice = findFirstMatchingFile(assetsDir, ALLOWED_AUDIO_EXT);
  const logoFile = findFirstMatchingFile(assetsDir, ALLOWED_IMAGE_EXT);
  const customVisual = resolveSafePath(assetsDir, 'custom_visual.jpg');
  const customVisualPng = resolveSafePath(assetsDir, 'custom_visual.png');

  const activeThumb = fs.existsSync(outputThumb)
    ? outputThumb
    : fs.existsSync(sourceThumb)
      ? sourceThumb
      : null;

  const frames: string[] = [];
  if (fs.existsSync(framesDir)) {
    for (const f of fs.readdirSync(framesDir).sort()) {
      if (f.startsWith('frame_') && f.endsWith('.jpg')) {
        const fp = resolveSafePath(framesDir, f);
        frames.push(`/api/media/${signMediaToken(fp, 'image/jpeg')}`);
      }
    }
  }

  return {
    sourceUrl: sourceVideo
      ? `/api/media/${signMediaToken(sourceVideo, path.extname(sourceVideo).toLowerCase() === '.webm' ? 'video/webm' : 'video/mp4')}`
      : null,
    outputUrl: fs.existsSync(outputVideo)
      ? `/api/media/${signMediaToken(outputVideo, 'video/mp4', `zacma-${projectId}.mp4`)}`
      : null,
    outputStreamUrl: fs.existsSync(outputVideo)
      ? `/api/media/${signMediaToken(outputVideo, 'video/mp4')}`
      : null,
    outputSrtUrl: fs.existsSync(outputSrt)
      ? `/api/media/${signMediaToken(outputSrt, 'application/x-subrip', `zacma-${projectId}.srt`)}`
      : null,
    thumbnailUrl: activeThumb
      ? `/api/media/${signMediaToken(activeThumb, 'image/jpeg', `zacma-${projectId}-thumb.jpg`)}`
      : null,
    sourceThumbUrl: fs.existsSync(sourceThumb)
      ? `/api/media/${signMediaToken(sourceThumb, 'image/jpeg')}`
      : null,
    voiceoverUrl: fs.existsSync(voiceWav)
      ? `/api/media/${signMediaToken(voiceWav, 'audio/wav')}`
      : customVoice
        ? `/api/media/${signMediaToken(customVoice, 'audio/mpeg')}`
        : null,
    logoUrl: logoFile && path.basename(logoFile).startsWith('logo')
      ? `/api/media/${signMediaToken(logoFile, path.extname(logoFile).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg')}`
      : null,
    customVisualUrl: fs.existsSync(customVisual)
      ? `/api/media/${signMediaToken(customVisual, 'image/jpeg')}`
      : fs.existsSync(customVisualPng)
        ? `/api/media/${signMediaToken(customVisualPng, 'image/png')}`
        : null,
    frames,
  };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    ffmpeg: true,
    geminiConfigured: isGeminiConfigured(),
    studioVisuals: STUDIO_VISUAL_CATALOG.map((v) => ({
      key: v.key,
      label: v.label,
      aspect: v.aspect,
      url: `/src/assets/images/${v.file}`,
      licenseType: v.licenseType,
      source: v.source,
    })),
  });
});

// Safe provider status metadata (NO secret values exposed)
app.get('/api/system/providers', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    providers: [
      {
        id: 'gemini_analysis',
        category: 'video_analysis',
        providerName: 'Google Gemini',
        modelLabel: 'gemini-helium',
        envVarName: 'GEMINI_API_KEY',
        configured: isGeminiConfigured(),
      },
      {
        id: 'gemini_transcribe',
        category: 'transcription',
        providerName: 'Google Gemini Speech',
        modelLabel: 'gemini-3.5-transcribe',
        envVarName: 'GEMINI_API_KEY',
        configured: isGeminiConfigured(),
      },
      {
        id: 'gemini_tts',
        category: 'voiceover',
        providerName: 'Google Gemini TTS',
        modelLabel: 'gemini-3.8-flash-lite-tts',
        envVarName: 'GEMINI_API_KEY',
        configured: isGeminiConfigured(),
      },
      {
        id: 'ffmpeg_renderer',
        category: 'rendering',
        providerName: 'FFmpeg H.264 Engine',
        modelLabel: 'libx264 / AAC / libass',
        envVarName: 'LOCAL_RUNTIME',
        configured: true,
      },
      {
        id: 'openai_optional',
        category: 'scripting',
        providerName: 'OpenAI (Optional)',
        modelLabel: 'Modular Fallback Adapter',
        envVarName: 'OPENAI_API_KEY',
        configured: Boolean(process.env.OPENAI_API_KEY),
      },
      {
        id: 'elevenlabs_optional',
        category: 'voiceover',
        providerName: 'ElevenLabs (Optional)',
        modelLabel: 'External Voice Adapter',
        envVarName: 'ELEVENLABS_API_KEY',
        configured: Boolean(process.env.ELEVENLABS_API_KEY),
      },
      {
        id: 'cloud_storage_optional',
        category: 'storage',
        providerName: 'Cloud Object Storage',
        modelLabel: 'Private Signed URL Store',
        envVarName: 'STORAGE_BUCKET_URL',
        configured: Boolean(process.env.STORAGE_BUCKET_URL),
      },
    ],
  });
});

// Signed media delivery with HTTP Range support for video seeking
app.get('/api/media/:token', (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || '');
    const { absPath, mimeType, downloadName } = verifyMediaToken(token);
    if (!fs.existsSync(absPath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    const stat = fs.statSync(absPath);
    const total = stat.size;

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (req.query.download === '1' && downloadName) {
      const safeName = downloadName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(absPath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(absPath).pipe(res);
  } catch {
    res.status(403).json({ error: 'Invalid or expired media link.' });
  }
});

// Chunked resumable video upload
app.post(
  '/api/uploads/chunk',
  requireAuth,
  uploadLimiter,
  chunkUpload.single('chunk'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser!.uid;
      const uploadId = String(req.body.uploadId || '');
      const projectId = String(req.body.projectId || '');
      const fileName = String(req.body.fileName || 'video.mp4');
      const chunkIndex = Number(req.body.chunkIndex);
      const totalChunks = Number(req.body.totalChunks);
      const totalSize = Number(req.body.totalSize || 0);

      if (!isValidSafeId(uploadId) || !isValidSafeId(projectId)) {
        res.status(400).json({ error: 'Invalid upload or project identifier.' });
        return;
      }
      if (!req.file || !Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || chunkIndex < 0 || totalChunks < 1 || chunkIndex >= totalChunks) {
        res.status(400).json({ error: 'Invalid chunk payload.' });
        return;
      }
      if (totalSize > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'File exceeds the 250 MB upload limit.' });
        return;
      }
      const ext = path.extname(fileName).toLowerCase();
      if (!ALLOWED_VIDEO_EXT.has(ext)) {
        res.status(400).json({ error: 'Unsupported video format. Please upload MP4, MOV, WebM, M4V, MKV, or AVI.' });
        return;
      }

      const chunkDir = resolveSafePath(TEMP_ROOT, `${uid}_${uploadId}`);
      fs.mkdirSync(chunkDir, { recursive: true });
      const chunkPath = resolveSafePath(chunkDir, `chunk_${String(chunkIndex).padStart(6, '0')}`);
      fs.writeFileSync(chunkPath, req.file.buffer);

      res.json({ ok: true, uploadId, chunkIndex, totalChunks });
    } catch (err) {
      console.error('Chunk upload error:', err);
      res.status(500).json({ error: 'Failed to store video chunk.' });
    }
  },
);

// Finalize chunked upload, probe with FFmpeg, generate thumbnail + keyframes
app.post('/api/uploads/complete', requireAuth, uploadLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.authUser!.uid;
    const uploadId = String(req.body.uploadId || '');
    const projectId = String(req.body.projectId || '');
    const fileName = String(req.body.fileName || 'source.mp4');
    const totalChunks = Number(req.body.totalChunks);

    if (!isValidSafeId(uploadId) || !isValidSafeId(projectId) || !Number.isInteger(totalChunks) || totalChunks < 1) {
      res.status(400).json({ error: 'Invalid upload completion parameters.' });
      return;
    }
    const ext = path.extname(fileName).toLowerCase();
    if (!ALLOWED_VIDEO_EXT.has(ext)) {
      res.status(400).json({ error: 'Unsupported video format.' });
      return;
    }

    const chunkDir = resolveSafePath(TEMP_ROOT, `${uid}_${uploadId}`);
    if (!fs.existsSync(chunkDir)) {
      res.status(404).json({ error: 'Upload session expired or not found.' });
      return;
    }

    const { sourceDir, framesDir } = ensureProjectDirs(uid, projectId);
    // Clean any previous source video in this project
    for (const old of fs.readdirSync(sourceDir)) {
      fs.rmSync(resolveSafePath(sourceDir, old), { force: true });
    }
    for (const old of fs.readdirSync(framesDir)) {
      fs.rmSync(resolveSafePath(framesDir, old), { force: true });
    }

    const finalPath = resolveSafePath(sourceDir, `source${ext}`);
    const outStream = fs.createWriteStream(finalPath);

    let assembledBytes = 0;
    for (let i = 0; i < totalChunks; i++) {
      const chunkPath = resolveSafePath(chunkDir, `chunk_${String(i).padStart(6, '0')}`);
      if (!fs.existsSync(chunkPath)) {
        outStream.destroy();
        fs.rmSync(finalPath, { force: true });
        res.status(400).json({ error: `Missing upload chunk ${i + 1} of ${totalChunks}. Please retry upload.` });
        return;
      }
      const data = fs.readFileSync(chunkPath);
      assembledBytes += data.length;
      if (assembledBytes > MAX_UPLOAD_BYTES) {
        outStream.destroy();
        fs.rmSync(finalPath, { force: true });
        res.status(413).json({ error: 'Assembled video exceeds the 250 MB limit.' });
        return;
      }
      outStream.write(data);
    }

    await new Promise<void>((resolve, reject) => {
      outStream.on('finish', () => resolve());
      outStream.on('error', reject);
      outStream.end();
    });

    // Clean temp chunks immediately
    fs.rmSync(chunkDir, { recursive: true, force: true });

    const probe = await probeVideo(finalPath);
    const thumbPath = resolveSafePath(framesDir, 'source_thumb.jpg');
    await extractThumbnail(finalPath, thumbPath, Math.min(1.0, Math.max(0.1, probe.duration * 0.2)));
    await extractAnalysisFrames(finalPath, framesDir, probe.duration, 4);

    const links = buildMediaLinks(uid, projectId);
    res.json({
      ok: true,
      metadata: {
        fileName: path.basename(fileName).slice(0, 200),
        fileSize: probe.fileSize,
        duration: Math.round(probe.duration * 10) / 10,
        width: probe.width,
        height: probe.height,
        codec: probe.codec,
        hasAudio: probe.hasAudio,
        mimeType: ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4',
      },
      links,
    });
  } catch (err) {
    console.error('Upload complete error:', err);
    res.status(500).json({ error: 'Could not validate the uploaded video file. Please try an MP4 or WebM video.' });
  }
});

// Upload brand logo
app.post(
  '/api/projects/:projectId/upload-logo',
  requireAuth,
  assetUpload.single('file'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser!.uid;
      const projectId = String(req.params.projectId || '');
      if (!isValidSafeId(projectId) || !req.file) {
        res.status(400).json({ error: 'Missing logo image or project ID.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!ALLOWED_IMAGE_EXT.has(ext)) {
        res.status(400).json({ error: 'Logo must be a PNG, JPG, or WebP image.' });
        return;
      }
      const { assetsDir } = ensureProjectDirs(uid, projectId);
      for (const f of fs.readdirSync(assetsDir)) {
        if (f.startsWith('logo.')) fs.rmSync(resolveSafePath(assetsDir, f), { force: true });
      }
      const logoPath = resolveSafePath(assetsDir, `logo${ext}`);
      fs.writeFileSync(logoPath, req.file.buffer);
      res.json({
        ok: true,
        logoKey: `logo${ext}`,
        logoUrl: `/api/media/${signMediaToken(logoPath, ext === '.png' ? 'image/png' : 'image/jpeg')}`,
      });
    } catch {
      res.status(500).json({ error: 'Failed to save brand logo.' });
    }
  },
);

// Upload custom authorized visual image for storyboard scene
app.post(
  '/api/projects/:projectId/upload-visual',
  requireAuth,
  assetUpload.single('file'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser!.uid;
      const projectId = String(req.params.projectId || '');
      if (!isValidSafeId(projectId) || !req.file) {
        res.status(400).json({ error: 'Missing visual image or project ID.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!ALLOWED_IMAGE_EXT.has(ext)) {
        res.status(400).json({ error: 'Visual must be a PNG, JPG, or WebP image.' });
        return;
      }
      const { assetsDir } = ensureProjectDirs(uid, projectId);
      const saveExt = ext === '.png' ? '.png' : '.jpg';
      const target = resolveSafePath(assetsDir, `custom_visual${saveExt}`);
      fs.writeFileSync(target, req.file.buffer);
      res.json({
        ok: true,
        visualKey: 'custom_visual',
        visualUrl: `/api/media/${signMediaToken(target, saveExt === '.png' ? 'image/png' : 'image/jpeg')}`,
      });
    } catch {
      res.status(500).json({ error: 'Failed to save custom visual.' });
    }
  },
);

// Upload authorized custom voice recording
app.post(
  '/api/projects/:projectId/upload-voice',
  requireAuth,
  assetUpload.single('file'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser!.uid;
      const projectId = String(req.params.projectId || '');
      if (!isValidSafeId(projectId) || !req.file) {
        res.status(400).json({ error: 'Missing voice audio file or project ID.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!ALLOWED_AUDIO_EXT.has(ext)) {
        res.status(400).json({ error: 'Voice recording must be MP3, WAV, M4A, WebM, or OGG.' });
        return;
      }
      const { assetsDir } = ensureProjectDirs(uid, projectId);
      const target = resolveSafePath(assetsDir, `voiceover${ext === '.wav' ? '.wav' : ext}`);
      fs.writeFileSync(target, req.file.buffer);
      res.json({
        ok: true,
        voiceoverUrl: `/api/media/${signMediaToken(target, ext === '.wav' ? 'audio/wav' : 'audio/mpeg')}`,
      });
    } catch {
      res.status(500).json({ error: 'Failed to save voice recording.' });
    }
  },
);

// Async Step 1-4: AI Video Analysis + Transcription + Compliance Check
app.post('/api/projects/:projectId/analyze', requireAuth, aiLimiter, (req: AuthenticatedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const projectId = String(req.params.projectId || '');
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  const title = String(req.body.title || 'Untitled Project').slice(0, 160);
  const job = createJob(uid, projectId, 'analyze', 'Preparing source video for analysis');

  res.status(202).json({ jobId: job.id, status: job.status, stage: job.stage });

  void (async () => {
    try {
      updateJob(job.id, { status: 'running', progress: 15, stage: 'Extracting audio and keyframes with FFmpeg' });
      const { sourceDir, framesDir, assetsDir } = ensureProjectDirs(uid, projectId);
      const sourceVideo = findFirstMatchingFile(sourceDir, ALLOWED_VIDEO_EXT);
      if (!sourceVideo) {
        throw new Error('No source video found for this project. Please upload a video first.');
      }

      const probe = await probeVideo(sourceVideo);
      const frames = await extractAnalysisFrames(sourceVideo, framesDir, probe.duration, 4);
      const audioPath = resolveSafePath(assetsDir, 'source_audio.mp3');
      const hasAudio = probe.hasAudio ? await extractAudioMp3(sourceVideo, audioPath, 150) : false;

      let transcript = '';
      if (hasAudio) {
        updateJob(job.id, { progress: 42, stage: 'Transcribing spoken dialogue and audio cues' });
        transcript = await transcribeAudioFile(audioPath);
        fs.rmSync(audioPath, { force: true }); // Cleanup temporary extracted audio
      } else {
        transcript = 'No audio track detected in the uploaded video.';
      }

      updateJob(job.id, { progress: 70, stage: 'Analyzing scenes, topic, and compliance flags' });
      const analysis = await analyzeVideoContent({
        title,
        durationSec: probe.duration,
        width: probe.width,
        height: probe.height,
        transcript,
        framePaths: frames,
      });

      updateJob(job.id, {
        status: 'completed',
        progress: 100,
        stage: 'Analysis complete',
        result: {
          transcript,
          analysis,
          probe,
          links: buildMediaLinks(uid, projectId),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video analysis failed.';
      console.error('Analyze job error:', err);
      updateJob(job.id, { status: 'failed', progress: 0, stage: 'Analysis failed', errorMessage: msg });
    }
  })();
});

// Async Step 2-4: Generate Creative Concept, Rewritten Script, Storyboard & Social Kit
app.post('/api/projects/:projectId/regenerate', requireAuth, aiLimiter, (req: AuthenticatedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const projectId = String(req.params.projectId || '');
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }

  const job = createJob(uid, projectId, 'regenerate', 'Drafting original creative direction');
  res.status(202).json({ jobId: job.id, status: job.status, stage: job.stage });

  const body = req.body as Record<string, unknown>;

  void (async () => {
    try {
      updateJob(job.id, { status: 'running', progress: 30, stage: 'Writing original script and storyboard scenes' });
      const { assetsDir, framesDir } = ensureProjectDirs(uid, projectId);
      const availableVisualKeys: string[] = STUDIO_VISUAL_CATALOG.map((v) => v.key);
      if (fs.existsSync(resolveSafePath(assetsDir, 'custom_visual.jpg')) || fs.existsSync(resolveSafePath(assetsDir, 'custom_visual.png'))) {
        availableVisualKeys.push('custom_visual');
      }
      if (fs.existsSync(resolveSafePath(framesDir, 'frame_1.jpg'))) {
        availableVisualKeys.push('source_frame_1');
      }

      const pkg = await generateCreativePackage({
        title: String(body.title || 'Untitled Project'),
        topic: String(body.topic || ''),
        summary: String(body.summary || ''),
        transcript: String(body.transcript || ''),
        style: String(body.style || 'Social Media'),
        aspectRatio: String(body.aspectRatio || '9:16'),
        targetDuration: Math.max(15, Math.min(120, Number(body.targetDuration) || 30)),
        language: String(body.language || 'English'),
        creativePrompt: String(body.creativePrompt || ''),
        availableVisualKeys,
      });

      updateJob(job.id, {
        status: 'completed',
        progress: 100,
        stage: 'Storyboard and script ready',
        result: pkg,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Creative generation failed.';
      console.error('Regenerate job error:', err);
      updateJob(job.id, { status: 'failed', progress: 0, stage: 'Generation failed', errorMessage: msg });
    }
  })();
});

// Synthesize full voiceover WAV via Gemini TTS
app.post('/api/projects/:projectId/voiceover', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.authUser!.uid;
    const projectId = String(req.params.projectId || '');
    if (!isValidSafeId(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const text = String(req.body.text || '');
    const voiceName = String(req.body.voiceName || 'Kore');
    const accentStyle = String(req.body.accentStyle || 'Neutral professional narrator');
    const language = String(req.body.language || 'en-US');

    const wav = await generateVoiceoverWav({ text, voiceName, accentStyle, language });
    const { assetsDir } = ensureProjectDirs(uid, projectId);
    const wavPath = resolveSafePath(assetsDir, 'voiceover.wav');
    fs.writeFileSync(wavPath, wav);

    res.json({
      ok: true,
      voiceoverUrl: `/api/media/${signMediaToken(wavPath, 'audio/wav')}`,
      sizeBytes: wav.length,
    });
  } catch (err) {
    console.error('Voiceover error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate AI voiceover.',
    });
  }
});

// Quick voice preview (no disk persistence required)
app.post('/api/voice-preview', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const voiceName = String(req.body.voiceName || 'Kore');
    const accentStyle = String(req.body.accentStyle || 'Warm, clear studio narrator');
    const language = String(req.body.language || 'en-US');
    const sampleText = String(
      req.body.text || 'Welcome to Zacma AI Video Studio. Your original story starts right here.',
    ).slice(0, 240);

    const wav = await generateVoiceoverWav({ text: sampleText, voiceName, accentStyle, language });
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wav.length));
    res.send(wav);
  } catch (err) {
    console.error('Voice preview error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Voice preview failed.',
    });
  }
});

// Async Step 5-10: FFmpeg Final H.264 MP4 Composition & Export
app.post('/api/projects/:projectId/render', requireAuth, aiLimiter, (req: AuthenticatedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const projectId = String(req.params.projectId || '');
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }

  const body = req.body as {
    storyboard?: StoryboardScene[];
    aspectRatio?: '9:16' | '16:9' | '1:1';
    musicTrack?: string;
    subtitleStyle?: string;
    primaryColor?: string;
    accentColor?: string;
    animationIntensity?: 'subtle' | 'balanced' | 'dynamic';
    watermark?: boolean;
  };

  const storyboard = Array.isArray(body.storyboard) ? body.storyboard : [];
  if (storyboard.length === 0) {
    res.status(400).json({ error: 'Generate a storyboard before rendering the final video.' });
    return;
  }

  const job = createJob(uid, projectId, 'render', 'Preparing visual scenes and licensed audio');
  res.status(202).json({ jobId: job.id, status: job.status, stage: job.stage });

  const renderTempDir = resolveSafePath(TEMP_ROOT, `render_${crypto.randomBytes(6).toString('hex')}`);

  void (async () => {
    try {
      updateJob(job.id, { status: 'running', progress: 8, stage: 'Resolving authorized visual assets' });
      const { assetsDir, outputDir, framesDir } = ensureProjectDirs(uid, projectId);

      const resolvedScenes = storyboard.slice(0, 10).map((scene) => {
        let imagePath = getStudioVisualPath(scene.visualKey);
        if (scene.visualKey === 'custom_visual') {
          const jpg = resolveSafePath(assetsDir, 'custom_visual.jpg');
          const png = resolveSafePath(assetsDir, 'custom_visual.png');
          if (fs.existsSync(jpg)) imagePath = jpg;
          else if (fs.existsSync(png)) imagePath = png;
        } else if (scene.visualKey === 'source_frame_1') {
          const f1 = resolveSafePath(framesDir, 'frame_1.jpg');
          if (fs.existsSync(f1)) imagePath = f1;
        }
        return {
          imagePath,
          durationSec: Math.max(3, Math.min(20, Number(scene.durationSec) || 6)),
          headline: scene.headline || `Scene ${scene.sceneNumber}`,
          narrationLine: scene.narrationLine || '',
        };
      });

      const totalDur = resolvedScenes.reduce((acc, s) => acc + s.durationSec, 0);

      // Synthesize royalty-free Zacma music bed when selected
      const musicOut = resolveSafePath(renderTempDir, 'bg_music.wav');
      fs.mkdirSync(renderTempDir, { recursive: true });
      const musicReady = await generateSynthesizedMusic(
        musicOut,
        body.musicTrack || 'Corporate Pulse',
        totalDur + 2,
      );

      // Locate voiceover if generated/uploaded
      const wavPath = resolveSafePath(assetsDir, 'voiceover.wav');
      const customVoice = findFirstMatchingFile(assetsDir, ALLOWED_AUDIO_EXT);
      const voicePath = fs.existsSync(wavPath) ? wavPath : customVoice || undefined;

      // Locate custom brand logo if uploaded
      let logoPath: string | undefined;
      for (const f of fs.readdirSync(assetsDir)) {
        if (f.startsWith('logo.')) {
          logoPath = resolveSafePath(assetsDir, f);
          break;
        }
      }

      const outputPath = resolveSafePath(outputDir, 'regenerated.mp4');
      const srtPath = resolveSafePath(outputDir, 'captions.srt');
      const thumbPath = resolveSafePath(outputDir, 'thumbnail.jpg');

      generateSrtFile(storyboard, srtPath);

      const rendered = await renderRegeneratedVideo({
        scenes: resolvedScenes,
        aspectRatio: body.aspectRatio || '9:16',
        outputPath,
        tempDir: renderTempDir,
        voiceoverPath: voicePath,
        musicPath: musicReady ? musicOut : undefined,
        logoPath,
        watermark: Boolean(body.watermark),
        subtitleStyle: body.subtitleStyle || 'Clean Lower-Third',
        primaryColor: body.primaryColor,
        accentColor: body.accentColor,
        animationIntensity: body.animationIntensity || 'balanced',
        onProgress: (pct, stage) => updateJob(job.id, { progress: pct, stage }),
      });

      await extractThumbnail(outputPath, thumbPath, Math.min(1.5, rendered.duration * 0.25));

      updateJob(job.id, {
        status: 'completed',
        progress: 100,
        stage: 'Video export ready',
        result: {
          outputWidth: rendered.width,
          outputHeight: rendered.height,
          outputDuration: Math.round(rendered.duration * 10) / 10,
          outputFileSize: rendered.fileSize,
          links: buildMediaLinks(uid, projectId),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video rendering failed.';
      console.error('Render job error:', err);
      updateJob(job.id, { status: 'failed', progress: 0, stage: 'Render failed', errorMessage: msg });
    } finally {
      fs.rmSync(renderTempDir, { recursive: true, force: true });
    }
  })();
});

// Poll background job status
app.get('/api/jobs/:jobId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const job = getJobForUser(String(req.params.jobId || ''), req.authUser!.uid);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  res.json(job);
});

// Refresh signed media URLs for an existing project
app.get('/api/projects/:projectId/media-links', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const projectId = String(req.params.projectId || '');
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  try {
    const links = buildMediaLinks(uid, projectId);
    res.json({ links });
  } catch {
    res.status(500).json({ error: 'Could not generate media links.' });
  }
});

// Delete project server files
app.delete('/api/projects/:projectId/files', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const projectId = String(req.params.projectId || '');
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  try {
    const dir = resolveSafePath(STORAGE_ROOT, uid, projectId);
    fs.rmSync(dir, { recursive: true, force: true });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to remove project files.' });
  }
});

// Vite dev middleware or static dist serving
async function startServer(): Promise<void> {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zacma AI Video Studio listening on port ${PORT}`);
  });
}

void startServer();
