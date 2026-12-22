import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { StoryboardScene } from './gemini.ts';

const execFileAsync = promisify(execFile);

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  codec: string;
  hasAudio: boolean;
  formatName: string;
  fileSize: number;
}

function findFontFile(): string | null {
  const candidates = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function escapeDrawText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export async function probeVideo(filePath: string): Promise<ProbeResult> {
  const stat = fs.statSync(filePath);
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ], { timeout: 25_000 });

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string; format_name?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
  const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
  const duration = Number(parsed.format?.duration || 0);

  return {
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    width: videoStream?.width || 1280,
    height: videoStream?.height || 720,
    codec: videoStream?.codec_name || 'unknown',
    hasAudio: Boolean(audioStream),
    formatName: parsed.format?.format_name || 'mp4',
    fileSize: stat.size,
  };
}

export async function extractThumbnail(
  videoPath: string,
  outPath: string,
  timestampSec = 1,
): Promise<void> {
  const ts = Math.max(0, timestampSec).toFixed(2);
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss', ts,
    '-i', videoPath,
    '-frames:v', '1',
    '-q:v', '3',
    '-vf', 'scale=960:-2',
    outPath,
  ], { timeout: 30_000 });
}

export async function extractAnalysisFrames(
  videoPath: string,
  outDir: string,
  durationSec: number,
  count = 4,
): Promise<string[]> {
  fs.mkdirSync(outDir, { recursive: true });
  const results: string[] = [];
  const safeDuration = Math.max(durationSec, 1);
  for (let i = 0; i < count; i++) {
    const ratio = (i + 0.5) / count;
    const ts = Math.min(safeDuration - 0.1, Math.max(0, safeDuration * ratio));
    const framePath = path.join(outDir, `frame_${i + 1}.jpg`);
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-ss', ts.toFixed(2),
        '-i', videoPath,
        '-frames:v', '1',
        '-q:v', '5',
        '-vf', 'scale=640:-2',
        framePath,
      ], { timeout: 20_000 });
      if (fs.existsSync(framePath)) {
        results.push(framePath);
      }
    } catch {
      // Skip unreadable trailing frame
    }
  }
  return results;
}

export async function extractAudioMp3(
  videoPath: string,
  outPath: string,
  maxSeconds = 150,
): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', videoPath,
      '-t', String(maxSeconds),
      '-vn',
      '-ac', '1',
      '-ar', '16000',
      '-b:a', '48k',
      outPath,
    ], { timeout: 45_000 });
    return fs.existsSync(outPath) && fs.statSync(outPath).size > 512;
  } catch {
    return false;
  }
}

export async function generateSynthesizedMusic(
  outPath: string,
  trackStyle: string,
  durationSec: number,
): Promise<boolean> {
  if (!trackStyle || trackStyle.toLowerCase() === 'none') {
    return false;
  }
  const dur = Math.max(4, Math.min(180, Math.ceil(durationSec)));

  // Original royalty-free ambient chord beds synthesized mathematically with FFmpeg.
  let expr = '0.07*sin(2*PI*220*t)+0.05*sin(2*PI*277.18*t)+0.04*sin(2*PI*329.63*t)';
  if (trackStyle === 'Cinematic Horizon') {
    expr = '0.08*sin(2*PI*146.83*t)*(0.7+0.3*sin(2*PI*0.18*t))+0.05*sin(2*PI*220*t)+0.04*sin(2*PI*293.66*t)';
  } else if (trackStyle === 'Upbeat Social') {
    expr = '0.06*sin(2*PI*261.63*t)*(0.6+0.4*abs(sin(2*PI*1.0*t)))+0.05*sin(2*PI*329.63*t)+0.04*sin(2*PI*392.0*t)';
  } else if (trackStyle === 'Minimal Documentary') {
    expr = '0.06*sin(2*PI*174.61*t)+0.04*sin(2*PI*261.63*t)+0.03*sin(2*PI*349.23*t)*(0.5+0.5*sin(2*PI*0.12*t))';
  } else if (trackStyle === 'Calm Acoustic Pad') {
    expr = '0.06*sin(2*PI*196*t)+0.05*sin(2*PI*246.94*t)+0.04*sin(2*PI*293.66*t)*(0.7+0.3*sin(2*PI*0.15*t))';
  }

  const fadeOutStart = Math.max(0.5, dur - 2.2);
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', `aevalsrc=${expr}:s=44100:d=${dur}`,
    '-af', `lowpass=f=1200,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=2.0`,
    '-ac', '2',
    '-ar', '44100',
    outPath,
  ], { timeout: 30_000 });
  return fs.existsSync(outPath);
}

function formatSrtTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateSrtFile(storyboard: StoryboardScene[], outPath: string): void {
  let cursor = 0;
  const blocks: string[] = [];
  storyboard.forEach((scene, idx) => {
    const dur = Math.max(2, Number(scene.durationSec) || 6);
    const start = formatSrtTime(cursor);
    const end = formatSrtTime(cursor + dur - 0.15);
    const text = (scene.narrationLine || scene.headline || '').trim();
    if (text) {
      blocks.push(`${idx + 1}\n${start} --> ${end}\n${text}\n`);
    }
    cursor += dur;
  });
  fs.writeFileSync(outPath, blocks.join('\n'), 'utf8');
}

function hexToFfmpegColor(hex: string | undefined, fallback: string): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return `0x${hex.slice(1)}`;
}

export interface RenderOptions {
  scenes: Array<{
    imagePath: string;
    durationSec: number;
    headline: string;
    narrationLine: string;
  }>;
  aspectRatio: '9:16' | '16:9' | '1:1';
  outputPath: string;
  tempDir: string;
  voiceoverPath?: string;
  musicPath?: string;
  logoPath?: string;
  watermark?: boolean;
  subtitleStyle?: string;
  primaryColor?: string;
  accentColor?: string;
  animationIntensity?: 'subtle' | 'balanced' | 'dynamic';
  onProgress?: (pct: number, stage: string) => void;
}

export async function renderRegeneratedVideo(opts: RenderOptions): Promise<{
  width: number;
  height: number;
  duration: number;
  fileSize: number;
}> {
  fs.mkdirSync(opts.tempDir, { recursive: true });
  const fps = 24;
  // Crisp HD dimensions suited for TikTok/Reels/Shorts (9:16), YouTube (16:9), or Square (1:1)
  const dims =
    opts.aspectRatio === '9:16'
      ? { width: 720, height: 1280 }
      : opts.aspectRatio === '1:1'
        ? { width: 1080, height: 1080 }
        : { width: 1280, height: 720 };

  const fontFile = findFontFile();
  const primaryHex = hexToFfmpegColor(opts.primaryColor, '0x1E40AF');
  const accentHex = hexToFfmpegColor(opts.accentColor, '0xDC2626');
  const speedStep =
    opts.animationIntensity === 'dynamic'
      ? 0.0014
      : opts.animationIntensity === 'subtle'
        ? 0.0005
        : 0.0009;

  const clipPaths: string[] = [];
  const totalScenes = Math.max(1, opts.scenes.length);

  for (let i = 0; i < opts.scenes.length; i++) {
    const scene = opts.scenes[i];
    const dur = Math.max(3, Math.min(25, Number(scene.durationSec) || 6));
    const totalFrames = Math.round(dur * fps);
    const clipOut = path.join(opts.tempDir, `scene_${i}.mp4`);

    opts.onProgress?.(
      15 + Math.round((i / totalScenes) * 55),
      `Rendering scene ${i + 1} of ${totalScenes}`,
    );

    const safeHeadline = escapeDrawText((scene.headline || '').slice(0, 48));
    const safeSubRaw = (scene.narrationLine || '').slice(0, 96);
    const wrappedSub = escapeDrawText(
      safeSubRaw.replace(/(.{1,42})(\s+|$)/g, '$1\n').trim().split('\n').slice(0, 2).join(' | '),
    );

    const fadeOutStart = Math.max(0.2, dur - 0.35);
    const filters: string[] = [
      `scale=${dims.width * 2}:${dims.height * 2}:force_original_aspect_ratio=increase`,
      `crop=${dims.width * 2}:${dims.height * 2}`,
      `zoompan=z='min(zoom+${speedStep},1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${dims.width}x${dims.height}:fps=${fps}`,
      // Measured dark lower-third scrim for legible captions
      `drawbox=x=0:y=${Math.round(dims.height * 0.72)}:w=${dims.width}:h=${Math.round(dims.height * 0.28)}:color=0x0F172A@0.72:t=fill`,
      // Clean thin brand color bar above lower-third
      `drawbox=x=40:y=${Math.round(dims.height * 0.72)}:w=64:h=5:color=${accentHex}:t=fill`,
      `drawbox=x=112:y=${Math.round(dims.height * 0.72)}:w=140:h=5:color=${primaryHex}:t=fill`,
    ];

    if (fontFile && safeHeadline) {
      const headlineSize = opts.aspectRatio === '9:16' ? 38 : 34;
      filters.push(
        `drawtext=fontfile='${fontFile}':text='${safeHeadline}':fontcolor=white:fontsize=${headlineSize}:x=40:y=${Math.round(dims.height * 0.76)}`,
      );
    }

    if (fontFile && wrappedSub && opts.subtitleStyle !== 'Off') {
      const subSize = opts.aspectRatio === '9:16' ? 23 : 22;
      filters.push(
        `drawtext=fontfile='${fontFile}':text='${wrappedSub}':fontcolor=0xE2E8F0:fontsize=${subSize}:x=40:y=${Math.round(dims.height * 0.84)}`,
      );
    }

    if (opts.watermark && fontFile) {
      filters.push(
        `drawtext=fontfile='${fontFile}':text='Zacma AI Studio':fontcolor=white@0.8:fontsize=20:x=w-tw-28:y=28:box=1:boxcolor=0x0F172A@0.45:boxborderw=8`,
      );
    }

    filters.push(
      `fade=t=in:st=0:d=0.3`,
      `fade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.3`,
      'format=yuv420p',
    );

    const args: string[] = ['-y', '-loop', '1', '-i', scene.imagePath];
    let hasLogo = false;
    if (opts.logoPath && fs.existsSync(opts.logoPath)) {
      args.push('-i', opts.logoPath);
      hasLogo = true;
    }

    if (hasLogo) {
      const complex = `[0:v]${filters.join(',')}[bg];[1:v]scale=96:-1[lg];[bg][lg]overlay=28:28[vout]`;
      args.push(
        '-filter_complex', complex,
        '-map', '[vout]',
      );
    } else {
      args.push('-vf', filters.join(','));
    }

    args.push(
      '-t', dur.toFixed(2),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-r', String(fps),
      '-an',
      clipOut,
    );

    await execFileAsync('ffmpeg', args, { timeout: 90_000 });
    clipPaths.push(clipOut);
  }

  opts.onProgress?.(74, 'Stitching scenes and mixing licensed audio');

  const concatListPath = path.join(opts.tempDir, 'concat.txt');
  const listContent = clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(concatListPath, listContent, 'utf8');

  const silentConcatPath = path.join(opts.tempDir, 'video_silent.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', concatListPath,
    '-c', 'copy',
    silentConcatPath,
  ], { timeout: 45_000 });

  const totalDur = opts.scenes.reduce((acc, s) => acc + Math.max(3, Math.min(25, Number(s.durationSec) || 6)), 0);
  const hasVoice = Boolean(opts.voiceoverPath && fs.existsSync(opts.voiceoverPath));
  const hasMusic = Boolean(opts.musicPath && fs.existsSync(opts.musicPath));

  const finalArgs: string[] = ['-y', '-i', silentConcatPath];
  if (hasVoice && opts.voiceoverPath) {
    finalArgs.push('-i', opts.voiceoverPath);
  }
  if (hasMusic && opts.musicPath) {
    finalArgs.push('-i', opts.musicPath);
  }

  if (hasVoice && hasMusic) {
    finalArgs.push(
      '-filter_complex',
      `[1:a]volume=1.0,apad=whole_dur=${totalDur.toFixed(2)}[va];[2:a]volume=0.22[ma];[va][ma]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
      '-map', '0:v',
      '-map', '[aout]',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
    );
  } else if (hasVoice) {
    finalArgs.push(
      '-filter_complex',
      `[1:a]volume=1.0,apad=whole_dur=${totalDur.toFixed(2)}[aout]`,
      '-map', '0:v',
      '-map', '[aout]',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
    );
  } else if (hasMusic) {
    finalArgs.push(
      '-map', '0:v',
      '-map', '1:a',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
    );
  } else {
    finalArgs.push(
      '-f', 'lavfi',
      '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-map', '0:v',
      '-map', '1:a',
      '-c:a', 'aac',
      '-shortest',
    );
  }

  finalArgs.push(
    '-c:v', 'copy',
    '-movflags', '+faststart',
    opts.outputPath,
  );

  await execFileAsync('ffmpeg', finalArgs, { timeout: 90_000 });

  const probed = await probeVideo(opts.outputPath);
  opts.onProgress?.(98, 'Finalizing MP4 export');

  return {
    width: probed.width,
    height: probed.height,
    duration: probed.duration || totalDur,
    fileSize: probed.fileSize,
  };
}
