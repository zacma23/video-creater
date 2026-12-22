import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const APP_ROOT = process.cwd();
export const DATA_ROOT = path.resolve(APP_ROOT, 'data');
export const STORAGE_ROOT = path.resolve(DATA_ROOT, 'storage');
export const TEMP_ROOT = path.resolve(DATA_ROOT, 'tmp');
export const STUDIO_ASSETS_ROOT = path.resolve(APP_ROOT, 'src', 'assets', 'images');

fs.mkdirSync(STORAGE_ROOT, { recursive: true });
fs.mkdirSync(TEMP_ROOT, { recursive: true });

// Keep signing secret in env when provided; otherwise generate an ephemeral in-memory key per boot.
const SIGNING_SECRET =
  process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.length >= 16
    ? process.env.MEDIA_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidSafeId(id: string): boolean {
  return ID_PATTERN.test(id);
}

export function resolveSafePath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, ...segments);
  if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid file path');
  }
  return candidate;
}

export function ensureProjectDirs(ownerId: string, projectId: string): {
  projectDir: string;
  sourceDir: string;
  assetsDir: string;
  outputDir: string;
  framesDir: string;
} {
  if (!isValidSafeId(ownerId) || !isValidSafeId(projectId)) {
    throw new Error('Invalid owner or project identifier');
  }
  const projectDir = resolveSafePath(STORAGE_ROOT, ownerId, projectId);
  const sourceDir = resolveSafePath(projectDir, 'source');
  const assetsDir = resolveSafePath(projectDir, 'assets');
  const outputDir = resolveSafePath(projectDir, 'output');
  const framesDir = resolveSafePath(projectDir, 'frames');

  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(framesDir, { recursive: true });

  return { projectDir, sourceDir, assetsDir, outputDir, framesDir };
}

export interface MediaTokenPayload {
  relPath: string;
  mimeType: string;
  downloadName?: string;
  exp: number;
}

export function signMediaToken(
  absPath: string,
  mimeType: string,
  downloadName?: string,
  ttlSeconds = 3600,
): string {
  const safeAbs = resolveSafePath(STORAGE_ROOT, path.relative(STORAGE_ROOT, absPath));
  const relPath = path.relative(STORAGE_ROOT, safeAbs).split(path.sep).join('/');
  const payload: MediaTokenPayload = {
    relPath,
    mimeType,
    downloadName,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyMediaToken(token: string): {
  absPath: string;
  mimeType: string;
  downloadName?: string;
} {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('Malformed media token');
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error('Invalid media signature');
  }
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as MediaTokenPayload;
  if (!payload.relPath || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Media link expired');
  }
  const absPath = resolveSafePath(STORAGE_ROOT, payload.relPath);
  return {
    absPath,
    mimeType: payload.mimeType || 'application/octet-stream',
    downloadName: payload.downloadName,
  };
}

export const STUDIO_VISUAL_CATALOG = [
  {
    key: 'hero_studio',
    label: 'Production Suite',
    aspect: '16:9',
    file: 'zacma_hero_studio_1797953738714.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
  {
    key: 'corporate_hq',
    label: 'Corporate Headquarters',
    aspect: '16:9',
    file: 'scene_corporate_hq_1797953738048.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
  {
    key: 'tech_abstract',
    label: 'Architectural Tech',
    aspect: '16:9',
    file: 'scene_tech_abstract_1797953739530.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
  {
    key: 'documentary_lab',
    label: 'Documentary Daylight Set',
    aspect: '16:9',
    file: 'scene_documentary_lab_1797953738676.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
  {
    key: 'product_stage',
    label: 'Product Showcase Stage',
    aspect: '9:16',
    file: 'scene_product_stage_1797953739820.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
  {
    key: 'social_creator',
    label: 'Creator Desk Studio',
    aspect: '9:16',
    file: 'scene_social_creator_1797953741710.jpg',
    licenseType: 'Zacma Original AI Visual',
    source: 'Zacma Studio Visual Library',
  },
] as const;

export function getStudioVisualPath(key: string): string {
  const entry = STUDIO_VISUAL_CATALOG.find((v) => v.key === key) || STUDIO_VISUAL_CATALOG[0];
  return resolveSafePath(STUDIO_ASSETS_ROOT, entry.file);
}

export function cleanupOldTempUploads(maxAgeMs = 1000 * 60 * 60 * 6): void {
  try {
    const entries = fs.readdirSync(TEMP_ROOT);
    const now = Date.now();
    for (const name of entries) {
      const target = resolveSafePath(TEMP_ROOT, name);
      const stat = fs.statSync(target);
      if (now - stat.mtimeMs > maxAgeMs) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  } catch {
    // ignore cleanup errors
  }
}
